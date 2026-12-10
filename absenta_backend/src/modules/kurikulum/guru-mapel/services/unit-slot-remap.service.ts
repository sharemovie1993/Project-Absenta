import { prisma } from '@/utils/prisma';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { activityLogService } from '@/modules/activity/services/activity-log.service';
import { NilaiCrudService } from '@/modules/rapor/services/sub/nilai-crud.service';
import { RaporService } from '@/modules/rapor/services/rapor.service';
import { STRUKTUR_CODES } from '@/config/organization-structure';
import { KurikulumPolicyError } from './unit-pengajaran.service';

export type SlotField =
  | 'sumatif_1'
  | 'sumatif_2'
  | 'sumatif_3'
  | 'sumatif_4'
  | 'sumatif_5'
  | 'sumatif_6';

const ALL_SLOTS: SlotField[] = [
  'sumatif_1',
  'sumatif_2',
  'sumatif_3',
  'sumatif_4',
  'sumatif_5',
  'sumatif_6',
];

const KAPROG_REMAP_POLICY_KEY = 'kurikulum_kaprog_slot_remap_enabled';

export interface SlotRemapActor {
  userId?: string;
  roleName?: string;
}

export interface SlotRemapParams {
  kelas_id: string;
  mapel_id: string;
  tahun_pelajaran_id: string;
  semester_id: string;
}

export interface SlotRemapInput extends SlotRemapParams {
  assignments: Array<{ unit_id: string; slot: string }>;
  /**
   * RELABEL_ONLY       : hanya ubah label slot unit; nilai siswa & tugas Classroom TIDAK dipindah
   *                      (nilai sudah berada di kolom milik penginput aslinya).
   * RELABEL_AND_MOVE   : ubah label sekaligus memindahkan nilai & tugas Classroom mengikuti label lama→baru.
   * Wajib dipilih eksplisit oleh eksekutor (tidak ada default diam-diam).
   */
  mode?: SlotRemapMode;
  apply_to_siblings?: boolean;
  dry_run?: boolean;
  reason?: string;
}

export type SlotRemapMode = 'RELABEL_ONLY' | 'RELABEL_AND_MOVE';

export interface SlotEvidence {
  /** Jumlah tugas Classroom per slot, dikelompokkan per guru (bukti kepemilikan slot oleh penginput asli). */
  classroom_by_slot: Record<string, Array<{ guru_id: string; nama_guru: string; jumlah: number }>>;
  /** Guru yang bukti Classroom-nya berada di slot lain dari label slotnya saat ini (indikasi label tertanam salah). */
  mismatches: Array<{
    unit_id: string;
    guru_id: string;
    nama_guru: string;
    label_slot: SlotField;
    bukti_slot: SlotField[];
  }>;
  /** Riwayat penyimpanan nilai kelas+mapel ini dari log audit (siapa, berapa kali, kapan terakhir). */
  recent_savers: Array<{ nama: string; jumlah_simpan: number; terakhir: string }>;
}

interface ActorScope {
  full_access: boolean;
  via: 'ADMIN' | 'KURIKULUM' | 'KAPROG';
  jurusan_id: string | null;
}

interface UnitMove {
  unit_id: string;
  nama_unit: string;
  nama_guru: string;
  guru_id: string;
  from: SlotField;
  to: SlotField;
}

interface KelasPlan {
  kelas_id: string;
  nama_kelas: string;
  jurusan_id: string | null;
  via: 'TARGET' | 'SIBLING' | 'SHARED_UNIT';
  moves: UnitMove[];
  /** Pemetaan akhir seluruh unit efektif kelas (unit_id -> slot) */
  final_slots: Map<string, SlotField>;
}

function isSlotField(v: unknown): v is SlotField {
  return typeof v === 'string' && (ALL_SLOTS as string[]).includes(v);
}

function slotNumber(f: SlotField): number {
  return Number(f.replace('sumatif_', ''));
}

export class UnitSlotRemapService {
  // ───────────────────────── Kebijakan & Otorisasi ─────────────────────────

  async getKaprogPolicy(tenantId: string): Promise<{ kaprog_slot_remap_enabled: boolean }> {
    const row = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: KAPROG_REMAP_POLICY_KEY },
      select: { value: true },
    });
    // Default: aktif (Kajur boleh memetakan slot) sampai Kurikulum menonaktifkan.
    return { kaprog_slot_remap_enabled: row ? String(row.value).toLowerCase() !== 'false' : true };
  }

  async setKaprogPolicy(tenantId: string, enabled: boolean, userId?: string) {
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: KAPROG_REMAP_POLICY_KEY },
      select: { id: true },
    });
    if (existing) {
      await prisma.config.update({ where: { id: existing.id }, data: { value: String(enabled) } });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: KAPROG_REMAP_POLICY_KEY,
          value: String(enabled),
          description: 'Izinkan Kepala Jurusan memetakan ulang slot sumatif unit pengajaran',
        },
      });
    }
    activityLogService.logEvent({
      event_type: 'ACADEMIC_UNIT_SLOT_POLICY_CHANGED',
      tenant_id: tenantId,
      user_id: userId ?? null,
      entity: 'Config',
      entity_id: KAPROG_REMAP_POLICY_KEY,
      metadata: { kaprog_slot_remap_enabled: enabled },
    });
    return { kaprog_slot_remap_enabled: enabled };
  }

  private async resolveActorScope(tenantId: string, actor: SlotRemapActor): Promise<ActorScope> {
    const role = String(actor.roleName || '').toUpperCase();
    if (role === 'ADMIN' || role === 'SUPERADMIN') {
      return { full_access: true, via: 'ADMIN', jurusan_id: null };
    }
    if (!actor.userId) {
      throw new KurikulumPolicyError('Pengguna tidak terautentikasi.', 'UNAUTHORIZED', 401);
    }

    const now = new Date();
    const assignments = await prisma.organizationalAssignment.findMany({
      where: {
        tenant_id: tenantId,
        user_id: actor.userId,
        is_active: true,
        AND: [
          { OR: [{ start_date: null }, { start_date: { lte: now } }] },
          { OR: [{ end_date: null }, { end_date: { gte: now } }] },
        ],
      },
      select: { unit_id: true, Position: { select: { code: true } } },
    });

    if (assignments.some((a) => a.Position?.code === STRUKTUR_CODES.KURIKULUM)) {
      return { full_access: true, via: 'KURIKULUM', jurusan_id: null };
    }

    const kaprog = assignments.find((a) => a.Position?.code === STRUKTUR_CODES.KAPROG && a.unit_id);
    if (kaprog?.unit_id) {
      const policy = await this.getKaprogPolicy(tenantId);
      if (!policy.kaprog_slot_remap_enabled) {
        throw new KurikulumPolicyError(
          'Hak pemetaan slot oleh Kepala Jurusan sedang dinonaktifkan oleh Kurikulum.',
          'KAPROG_REMAP_DISABLED',
          403
        );
      }
      return { full_access: false, via: 'KAPROG', jurusan_id: kaprog.unit_id };
    }

    throw new KurikulumPolicyError(
      'Hanya Kepala Jurusan (untuk jurusannya), Kurikulum, atau Admin yang dapat memetakan ulang slot.',
      'FORBIDDEN',
      403
    );
  }

  // ───────────────────────── Util Pembacaan Konteks ─────────────────────────

  private async getKelasInfo(tenantId: string, kelasId: string) {
    const kelas = await prisma.kelas.findFirst({
      where: { id: kelasId, tenant_id: tenantId },
      select: { id: true, nama_kelas: true, tingkat: true, jurusan_id: true },
    });
    if (!kelas) {
      throw new KurikulumPolicyError('Rombel tidak ditemukan.', 'KELAS_NOT_FOUND', 404);
    }
    return kelas;
  }

  private async getStudentIds(tenantId: string, p: SlotRemapParams, kelasId: string): Promise<string[]> {
    const roster = await prisma.siswaAkademik.findMany({
      where: {
        kelas_id: kelasId,
        tahun_pelajaran_id: p.tahun_pelajaran_id,
        semester_id: p.semester_id,
      },
      select: { siswa_id: true },
    });
    if (roster.length > 0) return roster.map((r) => r.siswa_id);
    const direct = await prisma.siswa.findMany({
      where: { tenant_id: tenantId, kelas_id: kelasId, status: 'AKTIF' },
      select: { id: true },
    });
    return direct.map((s) => s.id);
  }

  private async getEffectiveUnits(tenantId: string, p: SlotRemapParams, kelasId: string) {
    const ctx = await NilaiCrudService.getTeamTeachingContext(tenantId, {
      kelas_id: kelasId,
      mapel_id: p.mapel_id,
      tahun_pelajaran_id: p.tahun_pelajaran_id,
      semester_id: p.semester_id,
    });
    const unitIds = ctx.units.map((u) => u.id);
    const meta = unitIds.length
      ? await prisma.unitPengajaran.findMany({
          where: { id: { in: unitIds }, tenant_id: tenantId },
          select: { id: true, kelas_id: true, jurusan_id: true },
        })
      : [];
    const metaMap = new Map(meta.map((m) => [m.id, m]));
    return ctx.units
      .filter((u) => u.slot_field)
      .map((u) => ({
        id: u.id,
        nama_unit: u.nama_unit,
        guru_id: u.guru_id,
        nama_guru: u.nama_guru,
        slot: u.slot_field as SlotField,
        kelas_id: metaMap.get(u.id)?.kelas_id ?? null,
        jurusan_id: metaMap.get(u.id)?.jurusan_id ?? null,
      }));
  }

  private async assertPeriodOpen(
    tenantId: string,
    p: SlotRemapParams,
    kelasList: Array<{ id: string; nama_kelas: string }>
  ) {
    const [tp, sem] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { id: p.tahun_pelajaran_id, tenant_id: tenantId },
        select: { is_active: true, tahun: true },
      }),
      prisma.semester.findFirst({
        where: { id: p.semester_id, tenant_id: tenantId, tahun_pelajaran_id: p.tahun_pelajaran_id },
        select: { is_active: true, nama_semester: true },
      }),
    ]);
    if (!tp || !sem) {
      throw new KurikulumPolicyError('Tahun Pelajaran / Semester tidak valid.', 'PERIOD_INVALID', 400);
    }
    if (!tp.is_active || !sem.is_active) {
      throw new KurikulumPolicyError(
        `Periode ${tp.tahun} ${sem.nama_semester} sudah tidak aktif. Pemetaan slot hanya untuk periode berjalan.`,
        'PERIOD_CLOSED',
        409
      );
    }
    for (const k of kelasList) {
      const pub = await RaporService.getParentPublishConfig(tenantId, {
        kelas_id: k.id,
        tahun_pelajaran_id: p.tahun_pelajaran_id,
        semester_id: p.semester_id,
      });
      if (pub.is_published) {
        throw new KurikulumPolicyError(
          `Rapor kelas ${k.nama_kelas} sudah dipublikasikan ke orang tua. Tarik publikasi (buka kunci) terlebih dahulu sebelum memetakan ulang slot.`,
          'RAPOR_PUBLISHED',
          409
        );
      }
    }
  }

  // ───────────────────────── Bukti Kepemilikan Nilai per Slot ─────────────────────────

  /** Peta guru_id -> himpunan nomor slot pada tugas Classroom (bukti penginput asli per slot). */
  private async classroomSlotsByGuru(
    tenantId: string,
    p: SlotRemapParams,
    kelasId: string
  ): Promise<Map<string, Map<number, number>>> {
    const grouped = await prisma.classroomItem.groupBy({
      by: ['guru_id', 'target_sumatif_slot'],
      where: {
        tenant_id: tenantId,
        kelas_id: kelasId,
        mapel_id: p.mapel_id,
        tahun_pelajaran_id: p.tahun_pelajaran_id,
        semester_id: p.semester_id,
        target_sumatif_slot: { not: null },
      },
      _count: { _all: true },
    });
    const result = new Map<string, Map<number, number>>();
    for (const g of grouped) {
      if (g.target_sumatif_slot === null) continue;
      const perGuru = result.get(g.guru_id) || new Map<number, number>();
      perGuru.set(g.target_sumatif_slot, g._count._all);
      result.set(g.guru_id, perGuru);
    }
    return result;
  }

  private async loadSlotEvidence(
    tenantId: string,
    p: SlotRemapParams,
    kelasId: string,
    units: Array<{ id: string; guru_id: string; nama_guru: string; slot: SlotField }>
  ): Promise<SlotEvidence> {
    const bySlot: SlotEvidence['classroom_by_slot'] = {};
    for (const s of ALL_SLOTS) bySlot[s] = [];
    const guruSlots = await this.classroomSlotsByGuru(tenantId, p, kelasId);
    const guruName = new Map(units.map((u) => [u.guru_id, u.nama_guru]));

    for (const [guruId, slots] of guruSlots.entries()) {
      for (const [slotN, jumlah] of slots.entries()) {
        const field = `sumatif_${slotN}` as SlotField;
        if (!bySlot[field]) continue;
        bySlot[field].push({ guru_id: guruId, nama_guru: guruName.get(guruId) || 'Guru', jumlah });
      }
    }

    const mismatches: SlotEvidence['mismatches'] = [];
    for (const u of units) {
      const slots = guruSlots.get(u.guru_id);
      if (!slots || slots.size === 0) continue;
      if (slots.has(slotNumber(u.slot))) continue; // bukti sejalan dengan label
      mismatches.push({
        unit_id: u.id,
        guru_id: u.guru_id,
        nama_guru: u.nama_guru,
        label_slot: u.slot,
        bukti_slot: [...slots.keys()].sort((a, b) => a - b).map((n) => `sumatif_${n}` as SlotField),
      });
    }

    const logs = await prisma.activityLog.findMany({
      where: {
        tenant_id: tenantId,
        entity_id: kelasId,
        action: { in: ['ACADEMIC_NILAI_BATCH_SAVED', 'ACADEMIC_NILAI_BULK_SAVED'] },
        metadata: { contains: p.mapel_id },
      },
      orderBy: { created_at: 'desc' },
      take: 50,
      select: { user_id: true, created_at: true, User: { select: { full_name: true } } },
    });
    const savers = new Map<string, { nama: string; jumlah_simpan: number; terakhir: Date }>();
    for (const l of logs) {
      const key = l.user_id || 'unknown';
      const cur = savers.get(key);
      if (cur) {
        cur.jumlah_simpan++;
      } else {
        savers.set(key, { nama: l.User?.full_name || 'Pengguna', jumlah_simpan: 1, terakhir: l.created_at });
      }
    }

    return {
      classroom_by_slot: bySlot,
      mismatches,
      recent_savers: [...savers.values()].map((s) => ({
        nama: s.nama,
        jumlah_simpan: s.jumlah_simpan,
        terakhir: s.terakhir.toISOString(),
      })),
    };
  }

  // ───────────────────────── Konteks untuk UI ─────────────────────────

  async getRemapContext(tenantId: string, p: SlotRemapParams, actor: SlotRemapActor) {
    const scope = await this.resolveActorScope(tenantId, actor);
    const kelas = await this.getKelasInfo(tenantId, p.kelas_id);
    if (!scope.full_access && kelas.jurusan_id !== scope.jurusan_id) {
      throw new KurikulumPolicyError(
        'Rombel ini bukan bagian dari jurusan Anda.',
        'OUT_OF_JURUSAN_SCOPE',
        403
      );
    }

    const units = await this.getEffectiveUnits(tenantId, p, p.kelas_id);
    const studentIds = await this.getStudentIds(tenantId, p, p.kelas_id);
    const rows = studentIds.length
      ? await prisma.nilaiSiswa.findMany({
          where: {
            tenant_id: tenantId,
            siswa_id: { in: studentIds },
            mapel_id: p.mapel_id,
            tahun_pelajaran_id: p.tahun_pelajaran_id,
            semester_id: p.semester_id,
          },
          select: {
            sumatif_1: true,
            sumatif_2: true,
            sumatif_3: true,
            sumatif_4: true,
            sumatif_5: true,
            sumatif_6: true,
          },
        })
      : [];

    const filledPerSlot: Record<string, number> = {};
    for (const slot of ALL_SLOTS) {
      filledPerSlot[slot] = rows.filter((r) => r[slot] !== null && r[slot] !== undefined).length;
    }

    let lockedReason: string | null = null;
    try {
      await this.assertPeriodOpen(tenantId, p, [{ id: kelas.id, nama_kelas: kelas.nama_kelas }]);
    } catch (e) {
      lockedReason = e instanceof Error ? e.message : 'Pemetaan tidak dapat dilakukan.';
    }

    return {
      kelas: { id: kelas.id, nama_kelas: kelas.nama_kelas, tingkat: kelas.tingkat, jurusan_id: kelas.jurusan_id },
      scope: { via: scope.via, full_access: scope.full_access, jurusan_id: scope.jurusan_id },
      available_slots: ALL_SLOTS,
      units: units.map((u) => ({
        unit_id: u.id,
        nama_unit: u.nama_unit,
        guru_id: u.guru_id,
        nama_guru: u.nama_guru,
        slot: u.slot,
        is_shared: !u.kelas_id,
      })),
      filled_per_slot: filledPerSlot,
      evidence: await this.loadSlotEvidence(tenantId, p, p.kelas_id, units),
      total_siswa: studentIds.length,
      can_apply: !lockedReason && units.length > 1,
      blocked_reason: lockedReason,
      policy: await this.getKaprogPolicy(tenantId),
    };
  }

  // ───────────────────────── Daftar Target (mapel + rombel team teaching) ─────────────────────────

  async listTargets(
    tenantId: string,
    params: { tahun_pelajaran_id: string; semester_id: string; jurusan_id?: string | null },
    actor: SlotRemapActor
  ) {
    const scope = await this.resolveActorScope(tenantId, actor);
    const jurusanId = scope.full_access ? params.jurusan_id || null : scope.jurusan_id;

    const units = await prisma.unitPengajaran.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: params.tahun_pelajaran_id,
        semester_id: params.semester_id,
        is_active: true,
        ...(jurusanId ? { OR: [{ jurusan_id: jurusanId }, { Kelas: { jurusan_id: jurusanId } }] } : {}),
      },
      select: {
        id: true,
        mapel_id: true,
        kelas_id: true,
        jurusan_id: true,
        nama_unit: true,
        guru_id: true,
        target_sumatif_slot: true,
        urutan: true,
        Mapel: { select: { nama_mapel: true } },
        Guru: { select: { nama_guru: true } },
      },
      orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }],
    });

    const classSpecific = new Map<string, typeof units>();
    const shared = new Map<string, typeof units>();
    for (const u of units) {
      if (u.kelas_id) {
        const key = `${u.kelas_id}|${u.mapel_id}`;
        classSpecific.set(key, [...(classSpecific.get(key) || []), u]);
      } else {
        const key = `${u.jurusan_id || 'ALL'}|${u.mapel_id}`;
        shared.set(key, [...(shared.get(key) || []), u]);
      }
    }

    const kelasList = await prisma.kelas.findMany({
      where: { tenant_id: tenantId, is_active: true, ...(jurusanId ? { jurusan_id: jurusanId } : {}) },
      select: { id: true, nama_kelas: true, tingkat: true, jurusan_id: true },
      orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }],
    });
    const kelasMap = new Map(kelasList.map((k) => [k.id, k]));

    const toUnitView = (list: typeof units) =>
      list.map((u) => ({
        unit_id: u.id,
        nama_unit: u.nama_unit || `Unit ${u.urutan}`,
        nama_guru: u.Guru?.nama_guru || 'Guru',
        slot: u.target_sumatif_slot || null,
      }));

    const rows: Array<{
      kelas_id: string;
      nama_kelas: string;
      tingkat: number;
      mapel_id: string;
      nama_mapel: string;
      is_shared: boolean;
      units: ReturnType<typeof toUnitView>;
    }> = [];

    for (const [key, list] of classSpecific.entries()) {
      if (list.length < 2) continue;
      const kelas = kelasMap.get(list[0].kelas_id as string);
      if (!kelas) continue;
      rows.push({
        kelas_id: kelas.id,
        nama_kelas: kelas.nama_kelas,
        tingkat: kelas.tingkat,
        mapel_id: list[0].mapel_id,
        nama_mapel: list[0].Mapel?.nama_mapel || '-',
        is_shared: false,
        units: toUnitView(list),
      });
      void key;
    }

    for (const list of shared.values()) {
      if (list.length < 2) continue;
      const sharedJurusan = list[0].jurusan_id;
      for (const kelas of kelasList) {
        if (sharedJurusan && kelas.jurusan_id !== sharedJurusan) continue;
        if (classSpecific.has(`${kelas.id}|${list[0].mapel_id}`)) continue;
        rows.push({
          kelas_id: kelas.id,
          nama_kelas: kelas.nama_kelas,
          tingkat: kelas.tingkat,
          mapel_id: list[0].mapel_id,
          nama_mapel: list[0].Mapel?.nama_mapel || '-',
          is_shared: true,
          units: toUnitView(list),
        });
      }
    }

    rows.sort(
      (a, b) =>
        a.tingkat - b.tingkat ||
        a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true }) ||
        a.nama_mapel.localeCompare(b.nama_mapel, 'id')
    );

    return { scope: { via: scope.via, full_access: scope.full_access, jurusan_id: scope.jurusan_id }, rows };
  }

  // ───────────────────────── Perencanaan & Eksekusi ─────────────────────────

  private validateAssignments(
    units: Array<{ id: string }>,
    assignments: SlotRemapInput['assignments']
  ): Map<string, SlotField> {
    const overrides = new Map<string, SlotField>();
    const validIds = new Set(units.map((u) => u.id));
    for (const a of assignments || []) {
      if (!validIds.has(a.unit_id)) {
        throw new KurikulumPolicyError(
          'Salah satu unit bukan bagian dari mapel & rombel ini.',
          'UNIT_NOT_IN_CONTEXT',
          400
        );
      }
      if (!isSlotField(a.slot)) {
        throw new KurikulumPolicyError(`Slot tidak valid: ${a.slot}.`, 'INVALID_SUMATIF_SLOT', 400);
      }
      overrides.set(a.unit_id, a.slot);
    }
    return overrides;
  }

  private buildKelasPlan(
    kelas: { id: string; nama_kelas: string; jurusan_id: string | null },
    units: Array<{ id: string; nama_unit: string; guru_id: string; nama_guru: string; slot: SlotField }>,
    overrides: Map<string, SlotField>,
    via: KelasPlan['via']
  ): KelasPlan {
    const finalSlots = new Map<string, SlotField>();
    const moves: UnitMove[] = [];
    for (const u of units) {
      const to = overrides.get(u.id) ?? u.slot;
      finalSlots.set(u.id, to);
      if (to !== u.slot) {
        moves.push({
          unit_id: u.id,
          nama_unit: u.nama_unit,
          nama_guru: u.nama_guru,
          guru_id: u.guru_id,
          from: u.slot,
          to,
        });
      }
    }
    const used = new Set<SlotField>();
    for (const slot of finalSlots.values()) {
      if (used.has(slot)) {
        throw new KurikulumPolicyError(
          `Dua unit tidak boleh menempati slot yang sama (rombel ${kelas.nama_kelas}).`,
          'DUPLICATE_SLOT',
          400
        );
      }
      used.add(slot);
    }
    return {
      kelas_id: kelas.id,
      nama_kelas: kelas.nama_kelas,
      jurusan_id: kelas.jurusan_id,
      via,
      moves,
      final_slots: finalSlots,
    };
  }

  async applyRemap(tenantId: string, input: SlotRemapInput, actor: SlotRemapActor) {
    const scope = await this.resolveActorScope(tenantId, actor);
    const p: SlotRemapParams = {
      kelas_id: input.kelas_id,
      mapel_id: input.mapel_id,
      tahun_pelajaran_id: input.tahun_pelajaran_id,
      semester_id: input.semester_id,
    };
    const dryRun = input.dry_run !== false; // aman secara default: pratinjau
    const reason = String(input.reason || '').trim() || 'Penyesuaian posisi slot sumatif';
    if (input.mode !== 'RELABEL_ONLY' && input.mode !== 'RELABEL_AND_MOVE') {
      throw new KurikulumPolicyError(
        'Pilih mode pemetaan: "Ubah label saja" (nilai tidak dipindah) atau "Ubah label & pindahkan nilai".',
        'MODE_REQUIRED',
        400
      );
    }
    const mode: SlotRemapMode = input.mode;
    const moveScores = mode === 'RELABEL_AND_MOVE';

    const targetKelas = await this.getKelasInfo(tenantId, p.kelas_id);
    const targetUnits = await this.getEffectiveUnits(tenantId, p, p.kelas_id);
    if (targetUnits.length < 2) {
      throw new KurikulumPolicyError(
        'Mapel ini tidak memiliki lebih dari satu unit pengajaran.',
        'NOT_TEAM_TEACHING',
        400
      );
    }
    const overrides = this.validateAssignments(targetUnits, input.assignments);

    const plans: KelasPlan[] = [];
    const skipped: Array<{ kelas_id: string; nama_kelas: string; reason: string }> = [];
    const warnings: string[] = [];
    const sharedOverrides = new Map<string, SlotField>(); // unit bersama -> slot final

    const targetPlan = this.buildKelasPlan(targetKelas, targetUnits, overrides, 'TARGET');
    plans.push(targetPlan);
    for (const u of targetUnits) {
      if (!u.kelas_id) sharedOverrides.set(u.id, targetPlan.final_slots.get(u.id)!);
    }

    // Rombel saudara (jurusan & tingkat sama) dengan susunan guru identik
    const handled = new Set<string>([targetKelas.id]);
    if (input.apply_to_siblings) {
      const siblings = await prisma.kelas.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          id: { not: targetKelas.id },
          tingkat: targetKelas.tingkat,
          jurusan_id: targetKelas.jurusan_id,
        },
        select: { id: true, nama_kelas: true, jurusan_id: true },
        orderBy: { nama_kelas: 'asc' },
      });
      const targetGuruSig = targetUnits.map((u) => u.guru_id).sort().join('|');
      const slotByGuru = new Map<string, SlotField>();
      for (const u of targetUnits) slotByGuru.set(u.guru_id, targetPlan.final_slots.get(u.id)!);
      const guruCountInTarget = new Map<string, number>();
      for (const u of targetUnits) guruCountInTarget.set(u.guru_id, (guruCountInTarget.get(u.guru_id) || 0) + 1);

      for (const sib of siblings) {
        const sibUnits = await this.getEffectiveUnits(tenantId, p, sib.id);
        if (sibUnits.length === 0) {
          skipped.push({ kelas_id: sib.id, nama_kelas: sib.nama_kelas, reason: 'Mapel tidak diajarkan di rombel ini.' });
          continue;
        }
        const sibSig = sibUnits.map((u) => u.guru_id).sort().join('|');
        const duplicateGuru = new Set(sibUnits.map((u) => u.guru_id)).size !== sibUnits.length;
        if (sibSig !== targetGuruSig || duplicateGuru || [...guruCountInTarget.values()].some((c) => c > 1)) {
          skipped.push({
            kelas_id: sib.id,
            nama_kelas: sib.nama_kelas,
            reason: 'Susunan guru berbeda dengan rombel acuan; atur secara terpisah.',
          });
          continue;
        }
        const sibOverrides = new Map<string, SlotField>();
        for (const u of sibUnits) sibOverrides.set(u.id, slotByGuru.get(u.guru_id)!);
        plans.push(this.buildKelasPlan(sib, sibUnits, sibOverrides, 'SIBLING'));
        handled.add(sib.id);
        for (const u of sibUnits) {
          if (!u.kelas_id) sharedOverrides.set(u.id, slotByGuru.get(u.guru_id)!);
        }
      }
    }

    // Unit bersama (kelas_id = null) berdampak ke semua rombel pemakainya
    if (sharedOverrides.size > 0) {
      const candidates = await prisma.kelas.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          id: { notIn: [...handled] },
          ...(targetKelas.jurusan_id ? { jurusan_id: targetKelas.jurusan_id } : {}),
        },
        select: { id: true, nama_kelas: true, jurusan_id: true },
      });
      for (const cand of candidates) {
        const candUnits = await this.getEffectiveUnits(tenantId, p, cand.id);
        const touching = candUnits.filter((u) => sharedOverrides.has(u.id));
        if (touching.length === 0) continue;
        const candOverrides = new Map<string, SlotField>();
        for (const u of touching) candOverrides.set(u.id, sharedOverrides.get(u.id)!);
        plans.push(this.buildKelasPlan(cand, candUnits, candOverrides, 'SHARED_UNIT'));
        handled.add(cand.id);
      }
    }

    // Batas wewenang Kajur: seluruh rombel terdampak wajib dalam jurusannya
    if (!scope.full_access) {
      const outside = plans.filter((pl) => pl.jurusan_id !== scope.jurusan_id);
      if (outside.length > 0) {
        throw new KurikulumPolicyError(
          `Perubahan ini juga berdampak ke rombel di luar jurusan Anda (${outside.map((o) => o.nama_kelas).join(', ')}). Minta Kurikulum untuk mengeksekusinya.`,
          'OUT_OF_JURUSAN_SCOPE',
          403
        );
      }
    }

    await this.assertPeriodOpen(
      tenantId,
      p,
      plans.map((pl) => ({ id: pl.kelas_id, nama_kelas: pl.nama_kelas }))
    );

    // Hitung dampak nilai per rombel
    const kelasReports: Array<{
      kelas_id: string;
      nama_kelas: string;
      via: KelasPlan['via'];
      moves: UnitMove[];
      total_siswa: number;
      siswa_nilai_dipindah: number;
      classroom_items_dipindah: number;
    }> = [];
    const studentRowsByKelas = new Map<
      string,
      Array<{ id: string; values: Record<SlotField, number | null> }>
    >();

    for (const plan of plans) {
      const studentIds = await this.getStudentIds(tenantId, p, plan.kelas_id);
      const rows = studentIds.length
        ? await prisma.nilaiSiswa.findMany({
            where: {
              tenant_id: tenantId,
              siswa_id: { in: studentIds },
              mapel_id: p.mapel_id,
              tahun_pelajaran_id: p.tahun_pelajaran_id,
              semester_id: p.semester_id,
            },
            select: {
              id: true,
              sumatif_1: true,
              sumatif_2: true,
              sumatif_3: true,
              sumatif_4: true,
              sumatif_5: true,
              sumatif_6: true,
            },
          })
        : [];
      const mapped = rows.map((r) => ({
        id: r.id,
        values: {
          sumatif_1: r.sumatif_1,
          sumatif_2: r.sumatif_2,
          sumatif_3: r.sumatif_3,
          sumatif_4: r.sumatif_4,
          sumatif_5: r.sumatif_5,
          sumatif_6: r.sumatif_6,
        } as Record<SlotField, number | null>,
      }));
      studentRowsByKelas.set(plan.kelas_id, mapped);

      let moved = 0;
      if (moveScores) {
        for (const r of mapped) {
          if (plan.moves.some((m) => r.values[m.from] !== null && r.values[m.from] !== undefined)) moved++;
        }
      }

      // Bukti kepemilikan (tugas Classroom per guru per slot) untuk peringatan integritas
      const guruSlotEvidence = await this.classroomSlotsByGuru(tenantId, p, plan.kelas_id);
      for (const m of plan.moves) {
        const slots = guruSlotEvidence.get(m.guru_id);
        if (!slots || slots.size === 0) continue;
        const fromN = slotNumber(m.from);
        const toN = slotNumber(m.to);
        if (moveScores && slots.has(toN) && !slots.has(fromN)) {
          warnings.push(
            `${plan.nama_kelas}: tugas Classroom ${m.nama_guru} sudah berada di ${m.to.replace('sumatif_', 'SUM ')} (slot tujuan). Nilainya kemungkinan sudah di kolom yang benar — pertimbangkan mode "Ubah label saja" agar nilai tidak tertukar kepemilikannya.`
          );
        }
        if (!moveScores && slots.has(fromN) && !slots.has(toN)) {
          warnings.push(
            `${plan.nama_kelas}: tugas Classroom ${m.nama_guru} berada di ${m.from.replace('sumatif_', 'SUM ')} (slot asal), bukan di slot tujuan. Dengan "Ubah label saja", nilai guru ini tetap di ${m.from.replace('sumatif_', 'SUM ')} dan tidak mengikuti labelnya — pertimbangkan mode "Ubah label & pindahkan nilai".`
          );
        }
      }

      // Item Classroom (hanya slot 1..4 yang didukung sinkronisasi Classroom)
      let classroomCount = 0;
      const guruCounts = new Map<string, number>();
      for (const m of plan.moves) guruCounts.set(m.guru_id, (guruCounts.get(m.guru_id) || 0) + 1);
      for (const m of moveScores ? plan.moves : []) {
        const fromN = slotNumber(m.from);
        const toN = slotNumber(m.to);
        if (fromN > 4 || toN > 4 || (guruCounts.get(m.guru_id) || 0) > 1) {
          warnings.push(
            `Tugas Classroom ${m.nama_guru} di ${plan.nama_kelas} tidak dipindah otomatis (slot di luar 1-4 atau guru memiliki >1 unit); periksa manual.`
          );
          continue;
        }
        classroomCount += await prisma.classroomItem.count({
          where: {
            tenant_id: tenantId,
            kelas_id: plan.kelas_id,
            mapel_id: p.mapel_id,
            guru_id: m.guru_id,
            tahun_pelajaran_id: p.tahun_pelajaran_id,
            semester_id: p.semester_id,
            target_sumatif_slot: fromN,
          },
        });
      }

      kelasReports.push({
        kelas_id: plan.kelas_id,
        nama_kelas: plan.nama_kelas,
        via: plan.via,
        moves: plan.moves,
        total_siswa: studentIds.length,
        siswa_nilai_dipindah: moved,
        classroom_items_dipindah: classroomCount,
      });
    }

    const noChange = plans.every((pl) => pl.moves.length === 0);
    if (noChange) {
      return { dry_run: dryRun, mode, applied: false, no_change: true, kelas: kelasReports, skipped, warnings };
    }

    if (dryRun) {
      return { dry_run: true, mode, applied: false, no_change: false, kelas: kelasReports, skipped, warnings };
    }

    // ── Eksekusi atomik ──
    await prisma.$transaction(
      async (tx) => {
        // 1) Persist slot unit (unit unik lintas rombel)
        const unitFinal = new Map<string, SlotField>();
        for (const plan of plans) {
          for (const [unitId, slot] of plan.final_slots.entries()) unitFinal.set(unitId, slot);
        }
        for (const [unitId, slot] of unitFinal.entries()) {
          await tx.unitPengajaran.updateMany({
            where: { id: unitId, tenant_id: tenantId },
            data: { target_sumatif_slot: slot },
          });
        }

        // 2) Permutasi kolom nilai sumatif per siswa (hanya mode RELABEL_AND_MOVE)
        for (const plan of moveScores ? plans : []) {
          if (plan.moves.length === 0) continue;
          const rows = studentRowsByKelas.get(plan.kelas_id) || [];
          for (const r of rows) {
            const next: Record<SlotField, number | null> = { ...r.values };
            for (const m of plan.moves) next[m.from] = null;
            for (const m of plan.moves) next[m.to] = r.values[m.from] ?? null;
            const changed = ALL_SLOTS.some((s) => next[s] !== r.values[s]);
            if (!changed) continue;
            await tx.nilaiSiswa.update({
              where: { id: r.id },
              data: {
                sumatif_1: next.sumatif_1,
                sumatif_2: next.sumatif_2,
                sumatif_3: next.sumatif_3,
                sumatif_4: next.sumatif_4,
                sumatif_5: next.sumatif_5,
                sumatif_6: next.sumatif_6,
              },
            });
          }

          // 3) Pindahkan penanda slot tugas Classroom per guru
          const guruCounts = new Map<string, number>();
          for (const m of plan.moves) guruCounts.set(m.guru_id, (guruCounts.get(m.guru_id) || 0) + 1);
          for (const m of plan.moves) {
            const fromN = slotNumber(m.from);
            const toN = slotNumber(m.to);
            if (fromN > 4 || toN > 4 || (guruCounts.get(m.guru_id) || 0) > 1) continue;
            await tx.classroomItem.updateMany({
              where: {
                tenant_id: tenantId,
                kelas_id: plan.kelas_id,
                mapel_id: p.mapel_id,
                guru_id: m.guru_id,
                tahun_pelajaran_id: p.tahun_pelajaran_id,
                semester_id: p.semester_id,
                target_sumatif_slot: fromN,
              },
              data: { target_sumatif_slot: toN },
            });
          }
        }
      },
      { timeout: 60000, maxWait: 10000 }
    );

    try {
      await cacheInvalidationService.invalidateRaporCache(tenantId);
      await cacheInvalidationService.invalidateBebanGuruCache(tenantId);
    } catch {
      // cache invalidation bersifat best-effort
    }

    activityLogService.logEvent({
      event_type: 'ACADEMIC_UNIT_SLOT_REMAPPED',
      tenant_id: tenantId,
      user_id: actor.userId ?? null,
      entity: 'UnitPengajaran',
      entity_id: p.kelas_id,
      metadata: {
        kelas_id: p.kelas_id,
        kelas_name: targetKelas.nama_kelas,
        mapel_id: p.mapel_id,
        via: scope.via,
        mode,
        nilai_dipindah: moveScores,
        reason,
        total_kelas: plans.length,
        moves: plans.flatMap((pl) =>
          pl.moves.map((m) => ({
            kelas: pl.nama_kelas,
            guru: m.nama_guru,
            unit: m.nama_unit,
            from: m.from,
            to: m.to,
          }))
        ),
      },
    });

    return { dry_run: false, mode, applied: true, no_change: false, kelas: kelasReports, skipped, warnings };
  }
}

export const unitSlotRemapService = new UnitSlotRemapService();
