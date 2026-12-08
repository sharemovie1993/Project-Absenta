import { randomBytes } from 'crypto';
import { prisma } from '@/utils/prisma';
import { activityLogService } from '@/modules/activity/services/activity-log.service';
import {
  BK_ASESMEN_DEFAULT_PRESETS,
  type BkInstrumenDimensi,
  type BkInstrumenQuestion,
} from '../../data/bk-asesmen-presets';
import { computeBkAsesmenScore } from './bk-asesmen-scoring.engine';

function generateSessionToken(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  const nextRand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.map((v) => String(v || '').trim()).filter(Boolean);
}

export class BkAsesmenDigitalService {
  /**
   * Pastikan 4 instrumen preset standar BK tersedia untuk tenant secara idempoten.
   */
  static async ensureDefaultPresets(tenantId: string): Promise<void> {
    const existingPresets = await prisma.bkAsesmenInstrumen.findMany({
      where: { tenant_id: tenantId, is_preset: true },
      select: { kode: true },
    });
    const existingCodes = new Set(
      existingPresets.map((p) => String(p.kode || '').toUpperCase()).filter(Boolean)
    );

    const missing = BK_ASESMEN_DEFAULT_PRESETS.filter(
      (p) => !existingCodes.has(p.kode.toUpperCase())
    );
    if (missing.length === 0) return;

    await prisma.bkAsesmenInstrumen.createMany({
      data: missing.map((preset) => ({
        tenant_id: tenantId,
        kode: preset.kode,
        nama: preset.nama,
        singkatan: preset.singkatan,
        deskripsi: preset.deskripsi,
        tipe_scoring: preset.tipe_scoring,
        is_preset: true,
        is_active: true,
        kategori_config: preset.kategori_config as any,
        questions_json: preset.questions_json as any,
      })),
    });
  }

  // ============================================================================
  // 1. MANAJEMEN INSTRUMEN (GURU BK)
  // ============================================================================

  static async listInstrumen(tenantId: string, includeInactive = false) {
    await this.ensureDefaultPresets(tenantId);

    const list = await prisma.bkAsesmenInstrumen.findMany({
      where: {
        tenant_id: tenantId,
        ...(includeInactive ? {} : { is_active: true }),
      },
      include: {
        _count: {
          select: { Sesi: true },
        },
      },
      orderBy: [{ is_preset: 'desc' }, { created_at: 'asc' }],
    });

    return list.map((item) => {
      const questions = Array.isArray(item.questions_json)
        ? (item.questions_json as unknown as BkInstrumenQuestion[])
        : [];
      const kategori = Array.isArray(item.kategori_config)
        ? (item.kategori_config as unknown as BkInstrumenDimensi[])
        : [];
      return {
        ...item,
        question_count: questions.length,
        dimension_count: kategori.length,
        sesi_count: item._count?.Sesi || 0,
      };
    });
  }

  static async getInstrumenById(tenantId: string, id: string) {
    const item = await prisma.bkAsesmenInstrumen.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        _count: { select: { Sesi: true } },
      },
    });
    if (!item) {
      throw new Error('Instrumen asesmen tidak ditemukan');
    }
    return item;
  }

  static async createInstrumen(
    tenantId: string,
    payload: {
      kode?: string | null;
      nama: string;
      singkatan?: string | null;
      deskripsi?: string | null;
      tipe_scoring?: 'DOMINANT_CATEGORY' | 'CHECKLIST_BURDEN' | 'LIKERT_SUM';
      kategori_config: BkInstrumenDimensi[];
      questions_json: BkInstrumenQuestion[];
    },
    userId?: string
  ) {
    const normalizedQuestions = payload.questions_json.map((q, idx) => ({
      ...q,
      id: q.id || `q_${Date.now()}_${idx + 1}`,
      nomor: idx + 1,
    }));

    const created = await prisma.bkAsesmenInstrumen.create({
      data: {
        tenant_id: tenantId,
        kode: payload.kode || null,
        nama: payload.nama.trim(),
        singkatan: payload.singkatan?.trim() || null,
        deskripsi: payload.deskripsi?.trim() || null,
        tipe_scoring: payload.tipe_scoring || 'DOMINANT_CATEGORY',
        is_preset: false,
        is_active: true,
        kategori_config: payload.kategori_config as any,
        questions_json: normalizedQuestions as any,
        created_by: userId || null,
      },
    });

    activityLogService.logEvent({
      event_type: 'BK_DIGITAL_INSTRUMEN_CREATE',
      tenant_id: tenantId,
      user_id: userId || null,
      entity: 'BkAsesmenInstrumen',
      entity_id: created.id,
      metadata: { nama: created.nama },
    });

    return created;
  }

  static async updateInstrumen(
    tenantId: string,
    id: string,
    payload: {
      kode?: string | null;
      nama?: string;
      singkatan?: string | null;
      deskripsi?: string | null;
      tipe_scoring?: 'DOMINANT_CATEGORY' | 'CHECKLIST_BURDEN' | 'LIKERT_SUM';
      is_active?: boolean;
      kategori_config?: BkInstrumenDimensi[];
      questions_json?: BkInstrumenQuestion[];
    },
    userId?: string
  ) {
    const existing = await prisma.bkAsesmenInstrumen.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      throw new Error('Instrumen asesmen tidak ditemukan');
    }

    const updateData: any = {};
    if (payload.kode !== undefined) updateData.kode = payload.kode;
    if (payload.nama !== undefined) updateData.nama = payload.nama.trim();
    if (payload.singkatan !== undefined) updateData.singkatan = payload.singkatan?.trim() || null;
    if (payload.deskripsi !== undefined) updateData.deskripsi = payload.deskripsi?.trim() || null;
    if (payload.tipe_scoring !== undefined) updateData.tipe_scoring = payload.tipe_scoring;
    if (payload.is_active !== undefined) updateData.is_active = payload.is_active;
    if (payload.kategori_config !== undefined) updateData.kategori_config = payload.kategori_config as any;
    if (payload.questions_json !== undefined) {
      updateData.questions_json = payload.questions_json.map((q, idx) => ({
        ...q,
        id: q.id || `q_${Date.now()}_${idx + 1}`,
        nomor: idx + 1,
      }));
    }

    const updated = await prisma.bkAsesmenInstrumen.update({
      where: { id },
      data: updateData,
    });

    activityLogService.logEvent({
      event_type: 'BK_DIGITAL_INSTRUMEN_UPDATE',
      tenant_id: tenantId,
      user_id: userId || null,
      entity: 'BkAsesmenInstrumen',
      entity_id: id,
      metadata: { nama: updated.nama },
    });

    return updated;
  }

  static async duplicateInstrumen(tenantId: string, id: string, userId?: string) {
    const source = await prisma.bkAsesmenInstrumen.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!source) {
      throw new Error('Instrumen sumber tidak ditemukan');
    }

    const copy = await prisma.bkAsesmenInstrumen.create({
      data: {
        tenant_id: tenantId,
        kode: source.kode ? `${source.kode}_CUSTOM` : null,
        nama: `${source.nama} (Salinan)`,
        singkatan: source.singkatan ? `${source.singkatan}*` : null,
        deskripsi: source.deskripsi,
        tipe_scoring: source.tipe_scoring,
        is_preset: false,
        is_active: true,
        kategori_config: source.kategori_config as any,
        questions_json: source.questions_json as any,
        created_by: userId || null,
      },
    });

    return copy;
  }

  static async deleteInstrumen(tenantId: string, id: string) {
    const existing = await prisma.bkAsesmenInstrumen.findFirst({
      where: { id, tenant_id: tenantId },
      include: { _count: { select: { Sesi: true } } },
    });
    if (!existing) {
      throw new Error('Instrumen asesmen tidak ditemukan');
    }
    if (existing.is_preset) {
      throw new Error('Instrumen preset standar tidak dapat dihapus (Anda dapat menduplikasinya menjadi versi custom)');
    }

    if ((existing._count?.Sesi || 0) > 0) {
      return prisma.bkAsesmenInstrumen.update({
        where: { id },
        data: { is_active: false },
      });
    }

    return prisma.bkAsesmenInstrumen.delete({ where: { id } });
  }

  // ============================================================================
  // 2. MANAJEMEN SESI ASESMEN DIGITAL (GURU BK)
  // ============================================================================

  static async listSesi(tenantId: string, query?: { status?: string; search?: string }) {
    const where: any = { tenant_id: tenantId };
    if (query?.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query?.search) {
      where.judul = { contains: query.search, mode: 'insensitive' };
    }

    const [sessions, allActiveStudentsCount, kelasCountsRaw, attemptStatsRaw, allKelas] =
      await Promise.all([
        prisma.bkAsesmenSesi.findMany({
          where,
          include: {
            Instrumen: {
              select: {
                id: true,
                kode: true,
                nama: true,
                singkatan: true,
                tipe_scoring: true,
                questions_json: true,
              },
            },
          },
          orderBy: [{ created_at: 'desc' }],
        }),
        prisma.siswa.count({
          where: { tenant_id: tenantId, status: 'AKTIF' },
        }),
        prisma.siswa.groupBy({
          by: ['kelas_id'],
          where: { tenant_id: tenantId, status: 'AKTIF', kelas_id: { not: null } },
          _count: { id: true },
        }),
        prisma.bkAsesmenAttempt.groupBy({
          by: ['sesi_id', 'status'],
          where: { tenant_id: tenantId },
          _count: { id: true },
        }),
        prisma.kelas.findMany({
          where: { tenant_id: tenantId },
          select: { id: true, nama_kelas: true },
        }),
      ]);

    const kelasCountMap = new Map<string, number>();
    for (const r of kelasCountsRaw) {
      if (r.kelas_id) kelasCountMap.set(r.kelas_id, r._count.id);
    }
    const kelasNameMap = new Map(allKelas.map((k) => [k.id, k.nama_kelas]));

    const attemptStatsMap = new Map<string, { in_progress: number; submitted: number }>();
    for (const row of attemptStatsRaw) {
      const cur = attemptStatsMap.get(row.sesi_id) || { in_progress: 0, submitted: 0 };
      if (row.status === 'SUBMITTED') cur.submitted += row._count.id;
      else cur.in_progress += row._count.id;
      attemptStatsMap.set(row.sesi_id, cur);
    }

    return sessions.map((s) => {
      const targetKelasIds = normalizeStringArray(s.target_kelas_ids);
      const targetSiswaIds = normalizeStringArray(s.target_siswa_ids);
      let totalTarget = allActiveStudentsCount;
      if (s.target_type === 'KELAS') {
        totalTarget = targetKelasIds.reduce((sum, kid) => sum + (kelasCountMap.get(kid) || 0), 0);
      } else if (s.target_type === 'SISWA') {
        totalTarget = targetSiswaIds.length;
      }

      const stats = attemptStatsMap.get(s.id) || { in_progress: 0, submitted: 0 };
      const qCount = Array.isArray(s.Instrumen?.questions_json)
        ? (s.Instrumen.questions_json as any[]).length
        : 0;

      return {
        ...s,
        Instrumen: s.Instrumen
          ? {
              id: s.Instrumen.id,
              kode: s.Instrumen.kode,
              nama: s.Instrumen.nama,
              singkatan: s.Instrumen.singkatan,
              tipe_scoring: s.Instrumen.tipe_scoring,
              question_count: qCount,
            }
          : null,
        target_kelas_names: targetKelasIds.map((kid) => kelasNameMap.get(kid) || kid),
        stats: {
          total_target: totalTarget,
          in_progress_count: stats.in_progress,
          submitted_count: stats.submitted,
          not_started_count: Math.max(0, totalTarget - stats.in_progress - stats.submitted),
        },
      };
    });
  }

  static async createSesi(
    tenantId: string,
    payload: {
      instrumen_id: string;
      judul: string;
      instruksi?: string | null;
      target_type?: 'ALL' | 'KELAS' | 'SISWA';
      target_kelas_ids?: string[];
      target_siswa_ids?: string[];
      status?: 'DRAFT' | 'ACTIVE' | 'CLOSED';
      waktu_mulai?: Date | null;
      waktu_selesai?: Date | null;
      durasi_menit?: number | null;
      acak_soal?: boolean;
      wajib_token?: boolean;
      token_sesi?: string | null;
      show_result_to_student?: boolean;
      visibility_hasil?: string;
    },
    userId?: string
  ) {
    const instrumen = await prisma.bkAsesmenInstrumen.findFirst({
      where: { id: payload.instrumen_id, tenant_id: tenantId },
    });
    if (!instrumen) {
      throw new Error('Instrumen asesmen tidak ditemukan');
    }

    const wajibToken = Boolean(payload.wajib_token);
    const tokenSesi = wajibToken
      ? payload.token_sesi?.trim().toUpperCase() || generateSessionToken(6)
      : null;

    const created = await prisma.bkAsesmenSesi.create({
      data: {
        tenant_id: tenantId,
        instrumen_id: payload.instrumen_id,
        judul: payload.judul.trim(),
        instruksi: payload.instruksi?.trim() || null,
        target_type: payload.target_type || 'ALL',
        target_kelas_ids: payload.target_kelas_ids?.length ? payload.target_kelas_ids : undefined,
        target_siswa_ids: payload.target_siswa_ids?.length ? payload.target_siswa_ids : undefined,
        status: payload.status || 'ACTIVE',
        waktu_mulai: payload.waktu_mulai || null,
        waktu_selesai: payload.waktu_selesai || null,
        durasi_menit: payload.durasi_menit && payload.durasi_menit > 0 ? payload.durasi_menit : null,
        acak_soal: Boolean(payload.acak_soal),
        wajib_token: wajibToken,
        token_sesi: tokenSesi,
        show_result_to_student: payload.show_result_to_student !== false,
        visibility_hasil: payload.visibility_hasil || 'LIMITED',
        created_by: userId || null,
      },
    });

    activityLogService.logEvent({
      event_type: 'BK_DIGITAL_SESI_CREATE',
      tenant_id: tenantId,
      user_id: userId || null,
      entity: 'BkAsesmenSesi',
      entity_id: created.id,
      metadata: { judul: created.judul, instrumen: instrumen.nama },
    });

    return created;
  }

  static async updateSesi(
    tenantId: string,
    id: string,
    payload: {
      instrumen_id?: string;
      judul?: string;
      instruksi?: string | null;
      target_type?: 'ALL' | 'KELAS' | 'SISWA';
      target_kelas_ids?: string[];
      target_siswa_ids?: string[];
      status?: 'DRAFT' | 'ACTIVE' | 'CLOSED';
      waktu_mulai?: Date | null;
      waktu_selesai?: Date | null;
      durasi_menit?: number | null;
      acak_soal?: boolean;
      wajib_token?: boolean;
      token_sesi?: string | null;
      regenerate_token?: boolean;
      show_result_to_student?: boolean;
      visibility_hasil?: string;
    },
    userId?: string
  ) {
    const existing = await prisma.bkAsesmenSesi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      throw new Error('Sesi asesmen digital tidak ditemukan');
    }

    const updateData: any = {};
    if (payload.instrumen_id !== undefined) updateData.instrumen_id = payload.instrumen_id;
    if (payload.judul !== undefined) updateData.judul = payload.judul.trim();
    if (payload.instruksi !== undefined) updateData.instruksi = payload.instruksi?.trim() || null;
    if (payload.target_type !== undefined) updateData.target_type = payload.target_type;
    if (payload.target_kelas_ids !== undefined) updateData.target_kelas_ids = payload.target_kelas_ids;
    if (payload.target_siswa_ids !== undefined) updateData.target_siswa_ids = payload.target_siswa_ids;
    if (payload.status !== undefined) updateData.status = payload.status;
    if (payload.waktu_mulai !== undefined) updateData.waktu_mulai = payload.waktu_mulai;
    if (payload.waktu_selesai !== undefined) updateData.waktu_selesai = payload.waktu_selesai;
    if (payload.durasi_menit !== undefined) {
      updateData.durasi_menit = payload.durasi_menit && payload.durasi_menit > 0 ? payload.durasi_menit : null;
    }
    if (payload.acak_soal !== undefined) updateData.acak_soal = Boolean(payload.acak_soal);
    if (payload.show_result_to_student !== undefined) {
      updateData.show_result_to_student = Boolean(payload.show_result_to_student);
    }
    if (payload.visibility_hasil !== undefined) updateData.visibility_hasil = payload.visibility_hasil;

    const nextWajibToken =
      payload.wajib_token !== undefined ? Boolean(payload.wajib_token) : existing.wajib_token;
    updateData.wajib_token = nextWajibToken;

    if (!nextWajibToken) {
      updateData.token_sesi = null;
    } else if (payload.regenerate_token) {
      updateData.token_sesi = generateSessionToken(6);
    } else if (payload.token_sesi !== undefined && payload.token_sesi) {
      updateData.token_sesi = payload.token_sesi.trim().toUpperCase();
    } else if (!existing.token_sesi) {
      updateData.token_sesi = generateSessionToken(6);
    }

    const updated = await prisma.bkAsesmenSesi.update({
      where: { id },
      data: updateData,
    });

    activityLogService.logEvent({
      event_type: 'BK_DIGITAL_SESI_UPDATE',
      tenant_id: tenantId,
      user_id: userId || null,
      entity: 'BkAsesmenSesi',
      entity_id: id,
      metadata: { status: updated.status },
    });

    return updated;
  }

  static async deleteSesi(tenantId: string, id: string) {
    const existing = await prisma.bkAsesmenSesi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      throw new Error('Sesi asesmen digital tidak ditemukan');
    }

    return prisma.bkAsesmenSesi.delete({ where: { id } });
  }

  static async getSesiMonitoring(tenantId: string, sesiId: string) {
    const sesi = await prisma.bkAsesmenSesi.findFirst({
      where: { id: sesiId, tenant_id: tenantId },
      include: {
        Instrumen: true,
      },
    });
    if (!sesi) {
      throw new Error('Sesi asesmen tidak ditemukan');
    }

    const targetKelasIds = normalizeStringArray(sesi.target_kelas_ids);
    const targetSiswaIds = normalizeStringArray(sesi.target_siswa_ids);

    const siswaWhere: any = {
      tenant_id: tenantId,
      status: 'AKTIF',
    };
    if (sesi.target_type === 'KELAS') {
      siswaWhere.OR = [
        { kelas_id: { in: targetKelasIds } },
        { SiswaAkademik: { some: { kelas_id: { in: targetKelasIds }, status: 'AKTIF' } } },
      ];
    } else if (sesi.target_type === 'SISWA') {
      siswaWhere.id = { in: targetSiswaIds };
    }

    const [targetStudents, attempts] = await Promise.all([
      prisma.siswa.findMany({
        where: siswaWhere,
        select: {
          id: true,
          nis: true,
          nama_siswa: true,
          foto: true,
          kelas_id: true,
          Kelas: { select: { id: true, nama_kelas: true } },
        },
        orderBy: [{ Kelas: { nama_kelas: 'asc' } }, { nama_siswa: 'asc' }],
      }),
      prisma.bkAsesmenAttempt.findMany({
        where: { tenant_id: tenantId, sesi_id: sesiId },
        include: {
          Siswa: {
            select: {
              id: true,
              nis: true,
              nama_siswa: true,
              foto: true,
              kelas_id: true,
              Kelas: { select: { id: true, nama_kelas: true } },
            },
          },
        },
      }),
    ]);

    const attemptBySiswa = new Map(attempts.map((a) => [a.siswa_id, a]));
    const studentMap = new Map(targetStudents.map((s) => [s.id, s]));
    for (const att of attempts) {
      if (att.Siswa && !studentMap.has(att.siswa_id)) {
        studentMap.set(att.siswa_id, att.Siswa);
      }
    }

    const totalQuestions = Array.isArray(sesi.Instrumen?.questions_json)
      ? (sesi.Instrumen.questions_json as any[]).length
      : 0;

    const participants = Array.from(studentMap.values()).map((st) => {
      const att = attemptBySiswa.get(st.id);
      const ansObj =
        att?.answers_json && typeof att.answers_json === 'object'
          ? (att.answers_json as Record<string, any>)
          : {};
      const answeredCount = Object.values(ansObj).filter(
        (v) => v !== undefined && v !== null && String(v).trim() !== ''
      ).length;

      return {
        siswa_id: st.id,
        nis: st.nis,
        nama_siswa: st.nama_siswa,
        nama_kelas: st.Kelas?.nama_kelas || '-',
        status: att ? att.status : 'NOT_STARTED',
        answered_count: answeredCount,
        total_questions: totalQuestions,
        started_at: att?.started_at || null,
        submitted_at: att?.submitted_at || null,
        last_saved_at: att?.last_saved_at || null,
        hasil_ringkas: att?.hasil_ringkas || null,
        skor_detail_json: att?.skor_detail_json || null,
        asesmen_siswa_id: att?.asesmen_siswa_id || null,
      };
    });

    const submittedParticipants = participants.filter((p) => p.status === 'SUBMITTED');
    const inProgressParticipants = participants.filter((p) => p.status === 'IN_PROGRESS');

    const dominantMap = new Map<string, number>();
    const dimAggMap = new Map<string, { kode: string; label: string; sumPct: number; count: number }>();

    for (const p of submittedParticipants) {
      const detail = p.skor_detail_json as any;
      if (!detail) continue;
      const domLabel = String(detail.dominant_label || p.hasil_ringkas || 'Lainnya');
      dominantMap.set(domLabel, (dominantMap.get(domLabel) || 0) + 1);

      if (Array.isArray(detail.dimensions)) {
        for (const d of detail.dimensions) {
          const cur = dimAggMap.get(d.kode) || { kode: d.kode, label: d.label, sumPct: 0, count: 0 };
          cur.sumPct += Number(d.pct || 0);
          cur.count += 1;
          dimAggMap.set(d.kode, cur);
        }
      }
    }

    const dominantDistribution = Array.from(dominantMap.entries())
      .map(([label, count]) => ({
        label,
        count,
        pct: submittedParticipants.length > 0 ? Math.round((count / submittedParticipants.length) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const dimensionAverages = Array.from(dimAggMap.values()).map((d) => ({
      kode: d.kode,
      label: d.label,
      avg_pct: d.count > 0 ? Math.round(d.sumPct / d.count) : 0,
    }));

    return {
      sesi: {
        ...sesi,
        Instrumen: sesi.Instrumen
          ? {
              id: sesi.Instrumen.id,
              kode: sesi.Instrumen.kode,
              nama: sesi.Instrumen.nama,
              singkatan: sesi.Instrumen.singkatan,
              tipe_scoring: sesi.Instrumen.tipe_scoring,
              question_count: totalQuestions,
            }
          : null,
      },
      summary: {
        total_target: participants.length,
        submitted_count: submittedParticipants.length,
        in_progress_count: inProgressParticipants.length,
        not_started_count: Math.max(0, participants.length - submittedParticipants.length - inProgressParticipants.length),
      },
      analytics: {
        dominant_distribution: dominantDistribution,
        dimension_averages: dimensionAverages,
      },
      participants,
    };
  }

  static async resetAttempt(tenantId: string, sesiId: string, siswaId: string, userId?: string) {
    const attempt = await prisma.bkAsesmenAttempt.findFirst({
      where: { tenant_id: tenantId, sesi_id: sesiId, siswa_id: siswaId },
    });
    if (!attempt) {
      throw new Error('Data pengerjaan siswa tidak ditemukan');
    }

    await prisma.$transaction(async (tx) => {
      if (attempt.asesmen_siswa_id) {
        await tx.asesmenSiswa.updateMany({
          where: { id: attempt.asesmen_siswa_id, tenant_id: tenantId, deleted_at: null },
          data: { deleted_at: new Date(), deleted_by: userId || null },
        });
      }
      await tx.bkAsesmenAttempt.delete({ where: { id: attempt.id } });
    });

    activityLogService.logEvent({
      event_type: 'BK_DIGITAL_ATTEMPT_RESET',
      tenant_id: tenantId,
      user_id: userId || null,
      entity: 'BkAsesmenAttempt',
      entity_id: attempt.id,
      metadata: { sesi_id: sesiId, siswa_id: siswaId },
    });

    return { reset: true };
  }

  // ============================================================================
  // 3. ENGINE PENGERJAAN SISWA (DASHBOARD SISWA - MODE NYAMAN BK)
  // ============================================================================

  private static async getStudentAcademicScope(tenantId: string, siswaId: string) {
    const siswa = await prisma.siswa.findFirst({
      where: { id: siswaId, tenant_id: tenantId },
      select: {
        id: true,
        kelas_id: true,
        SiswaAkademik: {
          where: { status: 'AKTIF' },
          select: { kelas_id: true },
          take: 1,
        },
      },
    });
    if (!siswa) {
      throw new Error('Profil siswa tidak ditemukan');
    }
    const kelasIds = Array.from(
      new Set(
        [siswa.kelas_id, ...(siswa.SiswaAkademik || []).map((sa) => sa.kelas_id)].filter(Boolean) as string[]
      )
    );
    return { siswaId: siswa.id, kelasIds };
  }

  private static isStudentTargeted(
    sesi: { target_type: string; target_kelas_ids: any; target_siswa_ids: any },
    siswaId: string,
    kelasIds: string[]
  ): boolean {
    if (sesi.target_type === 'ALL') return true;
    if (sesi.target_type === 'KELAS') {
      const allowed = new Set(normalizeStringArray(sesi.target_kelas_ids));
      return kelasIds.some((k) => allowed.has(k));
    }
    if (sesi.target_type === 'SISWA') {
      const allowed = new Set(normalizeStringArray(sesi.target_siswa_ids));
      return allowed.has(siswaId);
    }
    return false;
  }

  static async getStudentSessions(tenantId: string, siswaId: string) {
    const { kelasIds } = await this.getStudentAcademicScope(tenantId, siswaId);

    const [sessions, myAttempts] = await Promise.all([
      prisma.bkAsesmenSesi.findMany({
        where: {
          tenant_id: tenantId,
          status: { in: ['ACTIVE', 'CLOSED'] },
        },
        include: {
          Instrumen: {
            select: {
              id: true,
              kode: true,
              nama: true,
              singkatan: true,
              deskripsi: true,
              tipe_scoring: true,
              questions_json: true,
            },
          },
        },
        orderBy: [{ created_at: 'desc' }],
      }),
      prisma.bkAsesmenAttempt.findMany({
        where: { tenant_id: tenantId, siswa_id: siswaId },
      }),
    ]);

    const attemptMap = new Map(myAttempts.map((a) => [a.sesi_id, a]));
    const nowMs = Date.now();

    const visibleSessions = sessions.filter((s) => {
      const attempt = attemptMap.get(s.id);
      if (s.status === 'CLOSED') {
        return Boolean(attempt);
      }
      return this.isStudentTargeted(s, siswaId, kelasIds) || Boolean(attempt);
    });

    return visibleSessions.map((s) => {
      const attempt = attemptMap.get(s.id);
      const qCount = Array.isArray(s.Instrumen?.questions_json)
        ? (s.Instrumen.questions_json as any[]).length
        : 0;
      const ansObj =
        attempt?.answers_json && typeof attempt.answers_json === 'object'
          ? (attempt.answers_json as Record<string, any>)
          : {};
      const answeredCount = Object.values(ansObj).filter(
        (v) => v !== undefined && v !== null && String(v).trim() !== ''
      ).length;

      const startMs = s.waktu_mulai ? new Date(s.waktu_mulai).getTime() : null;
      const endMs = s.waktu_selesai ? new Date(s.waktu_selesai).getTime() : null;
      const isBeforeSchedule = Boolean(startMs && nowMs < startMs);
      const isAfterSchedule = Boolean(endMs && nowMs > endMs);

      const canSeeResult = Boolean(
        attempt?.status === 'SUBMITTED' && s.show_result_to_student
      );

      // Keamanan: Jangan kirim token_sesi ke endpoint siswa
      return {
        id: s.id,
        judul: s.judul,
        instruksi: s.instruksi,
        status: s.status,
        waktu_mulai: s.waktu_mulai,
        waktu_selesai: s.waktu_selesai,
        durasi_menit: s.durasi_menit,
        acak_soal: s.acak_soal,
        wajib_token: s.wajib_token,
        show_result_to_student: s.show_result_to_student,
        schedule_state: isBeforeSchedule ? 'UPCOMING' : isAfterSchedule ? 'EXPIRED' : 'OPEN',
        instrumen: {
          id: s.Instrumen.id,
          kode: s.Instrumen.kode,
          nama: s.Instrumen.nama,
          singkatan: s.Instrumen.singkatan,
          deskripsi: s.Instrumen.deskripsi,
          tipe_scoring: s.Instrumen.tipe_scoring,
          total_questions: qCount,
        },
        attempt: attempt
          ? {
              id: attempt.id,
              status: attempt.status,
              started_at: attempt.started_at,
              submitted_at: attempt.submitted_at,
              last_saved_at: attempt.last_saved_at,
              answered_count: answeredCount,
              total_questions: qCount,
              hasil_ringkas: canSeeResult ? attempt.hasil_ringkas : null,
              skor_detail_json: canSeeResult ? attempt.skor_detail_json : null,
            }
          : null,
      };
    });
  }

  static async startOrResumeAttempt(
    tenantId: string,
    sesiId: string,
    siswaId: string,
    tokenInput?: string
  ) {
    const { kelasIds } = await this.getStudentAcademicScope(tenantId, siswaId);

    const sesi = await prisma.bkAsesmenSesi.findFirst({
      where: { id: sesiId, tenant_id: tenantId },
      include: { Instrumen: true },
    });
    if (!sesi) {
      throw new Error('Sesi asesmen BK tidak ditemukan');
    }

    if (!this.isStudentTargeted(sesi, siswaId, kelasIds)) {
      const existing = await prisma.bkAsesmenAttempt.findFirst({
        where: { tenant_id: tenantId, sesi_id: sesiId, siswa_id: siswaId },
      });
      if (!existing) {
        throw new Error('Anda tidak terdaftar sebagai peserta pada sesi asesmen ini');
      }
    }

    let attempt = await prisma.bkAsesmenAttempt.findFirst({
      where: { tenant_id: tenantId, sesi_id: sesiId, siswa_id: siswaId },
    });

    const rawQuestions = Array.isArray(sesi.Instrumen?.questions_json)
      ? (sesi.Instrumen.questions_json as unknown as BkInstrumenQuestion[])
      : [];

    if (attempt?.status === 'SUBMITTED') {
      const orderedQuestions = this.orderQuestions(rawQuestions, attempt.question_order);
      return {
        attempt: {
          id: attempt.id,
          status: attempt.status,
          started_at: attempt.started_at,
          submitted_at: attempt.submitted_at,
          last_saved_at: attempt.last_saved_at,
          answers_json: attempt.answers_json || {},
          hasil_ringkas: sesi.show_result_to_student ? attempt.hasil_ringkas : null,
          skor_detail_json: sesi.show_result_to_student ? attempt.skor_detail_json : null,
        },
        sesi: {
          id: sesi.id,
          judul: sesi.judul,
          instruksi: sesi.instruksi,
          durasi_menit: sesi.durasi_menit,
          show_result_to_student: sesi.show_result_to_student,
        },
        instrumen: {
          id: sesi.Instrumen.id,
          kode: sesi.Instrumen.kode,
          nama: sesi.Instrumen.nama,
          singkatan: sesi.Instrumen.singkatan,
          tipe_scoring: sesi.Instrumen.tipe_scoring,
        },
        questions: orderedQuestions,
        remaining_seconds: 0,
      };
    }

    if (sesi.status !== 'ACTIVE') {
      throw new Error('Sesi asesmen belum dibuka atau sudah ditutup oleh Guru BK');
    }

    const nowMs = Date.now();
    if (sesi.waktu_mulai && nowMs < new Date(sesi.waktu_mulai).getTime()) {
      throw new Error('Waktu pelaksanaan asesmen belum dimulai');
    }
    if (sesi.waktu_selesai && nowMs > new Date(sesi.waktu_selesai).getTime()) {
      throw new Error('Batas waktu pelaksanaan asesmen sudah berakhir');
    }

    if (!attempt) {
      if (sesi.wajib_token && sesi.token_sesi) {
        const cleanInput = String(tokenInput || '').trim().toUpperCase();
        if (!cleanInput || cleanInput !== sesi.token_sesi.trim().toUpperCase()) {
          const err: any = new Error('Token sesi tidak valid. Silakan minta kode token kepada Guru BK.');
          err.statusCode = 400;
          err.code = 'INVALID_SESSION_TOKEN';
          throw err;
        }
      }

      const baseOrder = rawQuestions.map((q) => q.id);
      const questionOrder = sesi.acak_soal
        ? deterministicShuffle(baseOrder, `${sesiId}:${siswaId}`)
        : baseOrder;

      attempt = await prisma.bkAsesmenAttempt.create({
        data: {
          tenant_id: tenantId,
          sesi_id: sesiId,
          siswa_id: siswaId,
          status: 'IN_PROGRESS',
          question_order: questionOrder as any,
          answers_json: {},
        },
      });
    }

    let remainingSeconds: number | null = null;
    if (sesi.durasi_menit && sesi.durasi_menit > 0) {
      const deadlineMs = new Date(attempt.started_at).getTime() + sesi.durasi_menit * 60 * 1000;
      remainingSeconds = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
    }

    const orderedQuestions = this.orderQuestions(rawQuestions, attempt.question_order);

    return {
      attempt: {
        id: attempt.id,
        status: attempt.status,
        started_at: attempt.started_at,
        submitted_at: attempt.submitted_at,
        last_saved_at: attempt.last_saved_at,
        answers_json: attempt.answers_json || {},
        hasil_ringkas: null,
        skor_detail_json: null,
      },
      sesi: {
        id: sesi.id,
        judul: sesi.judul,
        instruksi: sesi.instruksi,
        durasi_menit: sesi.durasi_menit,
        show_result_to_student: sesi.show_result_to_student,
      },
      instrumen: {
        id: sesi.Instrumen.id,
        kode: sesi.Instrumen.kode,
        nama: sesi.Instrumen.nama,
        singkatan: sesi.Instrumen.singkatan,
        tipe_scoring: sesi.Instrumen.tipe_scoring,
      },
      questions: orderedQuestions,
      remaining_seconds: remainingSeconds,
    };
  }

  private static orderQuestions(
    rawQuestions: BkInstrumenQuestion[],
    questionOrder: unknown
  ): BkInstrumenQuestion[] {
    if (!Array.isArray(questionOrder) || questionOrder.length === 0) {
      return rawQuestions;
    }
    const qMap = new Map(rawQuestions.map((q) => [q.id, q]));
    const ordered: BkInstrumenQuestion[] = [];
    for (const qId of questionOrder) {
      const found = qMap.get(String(qId));
      if (found) ordered.push(found);
    }
    for (const q of rawQuestions) {
      if (!ordered.some((o) => o.id === q.id)) ordered.push(q);
    }
    return ordered;
  }

  static async saveAnswers(
    tenantId: string,
    sesiId: string,
    siswaId: string,
    answersPatch: Record<string, string | number | boolean>
  ) {
    const attempt = await prisma.bkAsesmenAttempt.findFirst({
      where: { tenant_id: tenantId, sesi_id: sesiId, siswa_id: siswaId },
    });
    if (!attempt) {
      throw new Error('Sesi pengerjaan belum dimulai');
    }
    if (attempt.status === 'SUBMITTED') {
      throw new Error('Asesmen sudah dikumpulkan dan tidak dapat diubah');
    }

    const currentAnswers =
      attempt.answers_json && typeof attempt.answers_json === 'object'
        ? (attempt.answers_json as Record<string, any>)
        : {};
    const mergedAnswers = { ...currentAnswers, ...answersPatch };
    const now = new Date();

    const updated = await prisma.bkAsesmenAttempt.update({
      where: { id: attempt.id },
      data: {
        answers_json: mergedAnswers,
        last_saved_at: now,
      },
    });

    const answeredCount = Object.values(mergedAnswers).filter(
      (v) => v !== undefined && v !== null && String(v).trim() !== ''
    ).length;

    return {
      saved: true,
      last_saved_at: updated.last_saved_at,
      answered_count: answeredCount,
    };
  }

  static async submitAttempt(
    tenantId: string,
    sesiId: string,
    siswaId: string,
    finalAnswers?: Record<string, string | number | boolean>
  ) {
    const sesi = await prisma.bkAsesmenSesi.findFirst({
      where: { id: sesiId, tenant_id: tenantId },
      include: { Instrumen: true },
    });
    if (!sesi) {
      throw new Error('Sesi asesmen tidak ditemukan');
    }

    const attempt = await prisma.bkAsesmenAttempt.findFirst({
      where: { tenant_id: tenantId, sesi_id: sesiId, siswa_id: siswaId },
    });
    if (!attempt) {
      throw new Error('Sesi pengerjaan belum dimulai');
    }

    if (attempt.status === 'SUBMITTED') {
      return {
        status: 'SUBMITTED',
        submitted_at: attempt.submitted_at,
        show_result_to_student: sesi.show_result_to_student,
        hasil_ringkas: sesi.show_result_to_student ? attempt.hasil_ringkas : null,
        skor_detail_json: sesi.show_result_to_student ? attempt.skor_detail_json : null,
      };
    }

    const existingAnswers =
      attempt.answers_json && typeof attempt.answers_json === 'object'
        ? (attempt.answers_json as Record<string, any>)
        : {};
    const mergedAnswers = finalAnswers ? { ...existingAnswers, ...finalAnswers } : existingAnswers;

    const computed = computeBkAsesmenScore(
      {
        kode: sesi.Instrumen.kode,
        nama: sesi.Instrumen.nama,
        tipe_scoring: sesi.Instrumen.tipe_scoring,
        kategori_config: Array.isArray(sesi.Instrumen.kategori_config)
          ? (sesi.Instrumen.kategori_config as any)
          : [],
        questions_json: Array.isArray(sesi.Instrumen.questions_json)
          ? (sesi.Instrumen.questions_json as any)
          : [],
      },
      mergedAnswers
    );

    const now = new Date();

    const updatedAttempt = await prisma.$transaction(async (tx) => {
      let asesmenSiswaId = attempt.asesmen_siswa_id;

      if (asesmenSiswaId) {
        await tx.asesmenSiswa.update({
          where: { id: asesmenSiswaId },
          data: {
            tanggal: now,
            nama_asesmen: sesi.Instrumen.nama,
            hasil_skor: computed.hasil_skor,
            keterangan: computed.keterangan,
            visibility: sesi.visibility_hasil || 'LIMITED',
            deleted_at: null,
            deleted_by: null,
          },
        });
      } else {
        const synced = await tx.asesmenSiswa.create({
          data: {
            tenant_id: tenantId,
            siswa_id: siswaId,
            tanggal: now,
            nama_asesmen: sesi.Instrumen.nama,
            hasil_skor: computed.hasil_skor,
            keterangan: computed.keterangan,
            visibility: sesi.visibility_hasil || 'LIMITED',
          },
        });
        asesmenSiswaId = synced.id;
      }

      return tx.bkAsesmenAttempt.update({
        where: { id: attempt.id },
        data: {
          status: 'SUBMITTED',
          submitted_at: now,
          last_saved_at: now,
          answers_json: mergedAnswers,
          skor_detail_json: computed.detail as any,
          hasil_ringkas: computed.hasil_skor,
          asesmen_siswa_id: asesmenSiswaId,
        },
      });
    });

    return {
      status: updatedAttempt.status,
      submitted_at: updatedAttempt.submitted_at,
      show_result_to_student: sesi.show_result_to_student,
      hasil_ringkas: sesi.show_result_to_student ? updatedAttempt.hasil_ringkas : null,
      skor_detail_json: sesi.show_result_to_student ? updatedAttempt.skor_detail_json : null,
    };
  }
}
