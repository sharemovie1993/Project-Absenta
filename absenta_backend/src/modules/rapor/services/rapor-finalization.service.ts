import { prisma } from '@/utils/prisma';
import { appLogger } from '@/utils/app-logger';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { RaporService } from './rapor.service';
import { NilaiMonitoringService } from './sub/nilai-monitoring.service';
import { resolveExcludedPklNonKbmKelas } from '@/modules/attendance/helpers/kbm-operational-period.helper';
import { getTenantTimezone, getTenantNowParts } from '@/utils/timezone.utils';
import {
  evaluateSertifikatPklEligibility,
  selectBestPklRecord,
  type HubinAssessmentMode,
} from '@/modules/hubin/utils/sertifikat-pkl-eligibility';

export type RaporModuleKey =
  | 'NILAI_MAPEL'
  | 'KETARUNAAN'
  | 'ESKUL'
  | 'KAIH'
  | 'EKOLOGI'
  | 'P5'
  | 'WALAS';

export type KokurikulerSource =
  | 'KETARUNAAN'
  | 'KAIH'
  | 'EKOLOGI'
  | 'MANUAL'
  | 'P5'
  | 'NONAKTIF';

export interface ModuleLockActor {
  userId?: string;
  userName?: string;
  roleName?: string;
}

export interface ModuleLockQuery {
  module_key: RaporModuleKey;
  scope_key: string;
  tahun_pelajaran_id: string;
  semester_id: string;
}

export interface SetModuleLockPayload extends ModuleLockQuery {
  is_locked: boolean;
  kelas_id?: string | null;
  mapel_id?: string | null;
  jenis_kegiatan_id?: string | null;
  note?: string | null;
  force_by_kurikulum?: boolean;
  /** Menyimpan meskipun ada peringatan SOP (butir belum lengkap) — tercatat pada jejak audit. */
  force_soft_lock?: boolean;
  /** Alasan buka kunci (wajib untuk buka kunci mandiri oleh guru pengampu). */
  unlock_reason?: string | null;
}

export interface ModuleLockCheckItem {
  key: string;
  label: string;
  status: 'OK' | 'PENDING';
  detail: string;
}

export interface ModuleLockCheckResult {
  module_key: RaporModuleKey;
  scope_key: string;
  ok: boolean;
  hard_block: string | null;
  warnings: string[];
  items: ModuleLockCheckItem[];
}

export interface ReadinessGateItem {
  key: 'RAPOR_SETTINGS' | 'NILAI_MAPEL' | 'KOKURIKULER' | 'ESKUL' | 'WALAS';
  label: string;
  required: boolean;
  status: 'READY' | 'PENDING' | 'NOT_APPLICABLE';
  source?: string;
  completed: number;
  total: number;
  summary: string;
  pending_items: Array<{
    id: string;
    label: string;
    pic?: string | null;
    detail?: string | null;
    /** Nomor WA PIC (guru pengampu/pembina) untuk fitur "Colek WA" oleh wali kelas. */
    phone?: string | null;
  }>;
}

export interface ClassPrintReadinessResult {
  kelas_id: string;
  kelas_nama: string;
  tingkat: string;
  tahun_pelajaran_id: string;
  tahun_pelajaran_nama: string;
  semester_id: string;
  semester_nama: string;
  is_historical_archive: boolean;
  require_module_lock_for_print: boolean;
  gate_mode: 'HISTORICAL_BYPASS' | 'POLICY_OPEN' | 'ENFORCED_READY' | 'ENFORCED_BLOCKED';
  allow_preview: boolean;
  allow_official_print: boolean;
  blocking_reasons: string[];
  kokurikuler_source: KokurikulerSource;
  gates: ReadinessGateItem[];
}

function normalizeTingkatString(tingkatVal: unknown, namaKelas?: string | null): string {
  const romanToDigit: Record<string, string> = {
    I: '1',
    II: '2',
    III: '3',
    IV: '4',
    V: '5',
    VI: '6',
    VII: '7',
    VIII: '8',
    IX: '9',
    X: '10',
    XI: '11',
    XII: '12',
    XIII: '13',
  };
  const rawFromName =
    String(namaKelas || '')
      .trim()
      .match(/^(XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I|\d{1,2})\b/i)?.[1] || '';
  const raw = String(tingkatVal ?? rawFromName)
    .trim()
    .toUpperCase();
  return romanToDigit[raw] || raw || '10';
}

async function isKurikulumOrSupervisor(actor: ModuleLockActor): Promise<boolean> {
  const role = String(actor.roleName || '').trim().toUpperCase();
  if (role === 'ADMIN' || role === 'SUPERADMIN') return true;
  if (!actor.userId) return false;
  try {
    const caps = await authorizationService.resolveUserCapabilities(String(actor.userId), {});
    const set = new Set(caps);
    return (
      set.has('academic.manage.academic') ||
      set.has('dashboard.view.kepsek') ||
      set.has('kesiswaan.schedules.manage') ||
      set.has('organization.scope.tenant_wide')
    );
  } catch {
    return false;
  }
}

export class RaporFinalizationService {
  /**
   * Memeriksa apakah periode adalah periode lampau / arsip (non-aktif).
   */
  static async resolvePeriodContext(tenantId: string, tpId: string, semId: string) {
    const [tp, sem] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { id: tpId, tenant_id: tenantId },
        select: { id: true, tahun: true, is_active: true },
      }),
      prisma.semester.findFirst({
        where: { id: semId, tenant_id: tenantId },
        select: { id: true, nama_semester: true, is_active: true, tahun_pelajaran_id: true },
      }),
    ]);

    if (!tp || !sem) {
      throw new Error('Tahun Pelajaran atau Semester tidak ditemukan.');
    }

    const isHistoricalArchive = Boolean(!tp.is_active || !sem.is_active);
    return { tp, sem, isHistoricalArchive };
  }

  /**
   * Membaca status Tuntas & Kunci untuk satu modul + scope pada periode tertentu.
   */
  static async getModuleLockStatus(tenantId: string, query: ModuleLockQuery) {
    const { module_key, scope_key, tahun_pelajaran_id, semester_id } = query;
    const { tp, sem, isHistoricalArchive } = await this.resolvePeriodContext(
      tenantId,
      tahun_pelajaran_id,
      semester_id
    );

    const record = await prisma.raporModuleFinalization.findUnique({
      where: {
        unique_rapor_module_finalization: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
          module_key,
          scope_key,
        },
      },
    });

    let nativeLocked = false;
    if (module_key === 'KETARUNAAN' && scope_key) {
      const rows = await prisma.ketarunaanNilaiSiswa.findMany({
        where: {
          tenant_id: tenantId,
          kelas_id: scope_key,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
        },
        select: { is_locked: true },
      });
      nativeLocked = rows.length > 0 && rows.every((r) => r.is_locked);
    } else if (module_key === 'KAIH' && scope_key) {
      const rows = await prisma.kaihRekapSemester.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
          Siswa: { kelas_id: scope_key },
        },
        select: { is_locked: true },
      });
      nativeLocked = rows.length > 0 && rows.every((r) => r.is_locked);
    }

    const effectiveLocked = Boolean(record?.is_locked) || nativeLocked;

    return {
      module_key,
      scope_key,
      tahun_pelajaran_id: tp.id,
      semester_id: sem.id,
      is_locked: effectiveLocked,
      locked_at: record?.locked_at || null,
      locked_by_name: record?.locked_by_name || (nativeLocked ? 'Terkunci Modul' : null),
      note: record?.note || null,
      is_archive_period: isHistoricalArchive,
    };
  }

  /**
   * Mengunci ("Tuntas & Kunci") atau membuka kunci modul.
   * Buka kunci diwajibkan melalui Waka Kurikulum / Admin agar integritas rapor terjaga.
   */
  static async setModuleLockStatus(
    tenantId: string,
    payload: SetModuleLockPayload,
    actor: ModuleLockActor
  ) {
    const {
      module_key,
      scope_key,
      tahun_pelajaran_id,
      semester_id,
      is_locked,
      kelas_id,
      mapel_id,
      jenis_kegiatan_id,
      note,
      force_by_kurikulum,
      force_soft_lock,
      unlock_reason,
    } = payload;

    const { tp, sem, isHistoricalArchive } = await this.resolvePeriodContext(
      tenantId,
      tahun_pelajaran_id,
      semester_id
    );

    const canKurikulumOverride = await isKurikulumOrSupervisor(actor);

    if (isHistoricalArchive && !canKurikulumOverride) {
      throw new Error(
        `Periode ${tp.tahun} (${sem.nama_semester}) adalah Arsip Lampau. Hanya Admin/Kurikulum yang dapat mengubah kunci arsip.`
      );
    }

    // ── Otorisasi Buka Kunci ──
    // Kurikulum/Admin bebas; Guru Pengampu mapel boleh membuka kunci miliknya sendiri
    // (atau modul yang ia kunci) dengan alasan yang tercatat pada jejak audit.
    let isSelfUnlockByPengampu = false;
    if (!is_locked && module_key !== 'WALAS' && !canKurikulumOverride) {
      if (module_key === 'NILAI_MAPEL') {
        const [parsedKelasId, parsedMapelId] = String(scope_key || '').split('::');
        const existing = await prisma.raporModuleFinalization.findUnique({
          where: {
            unique_rapor_module_finalization: {
              tenant_id: tenantId,
              tahun_pelajaran_id: tp.id,
              semester_id: sem.id,
              module_key,
              scope_key,
            },
          },
          select: { locked_by_user_id: true },
        });
        const lockedByActor =
          Boolean(actor.userId) && existing?.locked_by_user_id === actor.userId;
        const isPengampu = await this.isActorSubjectTeacherForScope(tenantId, actor, {
          kelas_id: kelas_id || parsedKelasId,
          mapel_id: mapel_id || parsedMapelId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
        });
        isSelfUnlockByPengampu = lockedByActor || isPengampu;
      }

      if (!isSelfUnlockByPengampu) {
        throw new Error(
          'Modul yang sudah ditandai Tuntas & Terkunci hanya dapat dibuka kembali oleh Guru Pengampu mata pelajaran terkait, Waka Kurikulum, atau Admin.'
        );
      }
      if (!String(unlock_reason || note || '').trim()) {
        throw new Error('Alasan buka kunci wajib diisi agar revisi tercatat pada jejak audit.');
      }
    }

    // ── SOP Pengecekan Butir sebelum mengunci (kecuali override Kurikulum/Admin) ──
    let auditWarnings: string[] = [];
    if (is_locked && !(force_by_kurikulum && canKurikulumOverride)) {
      const check = await this.checkModuleLockReadiness(tenantId, {
        module_key,
        scope_key,
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
        kelas_id: kelas_id || undefined,
        mapel_id: mapel_id || undefined,
        jenis_kegiatan_id: jenis_kegiatan_id || undefined,
      });
      if (check.hard_block) {
        throw new Error(check.hard_block);
      }
      if (check.warnings.length > 0) {
        if (!force_soft_lock) {
          const softErr: any = new Error('Pengecekan butir belum lengkap.');
          softErr.code = 'SOFT_WARNINGS';
          softErr.warnings = check.warnings;
          softErr.items = check.items;
          throw softErr;
        }
        auditWarnings = check.warnings;
      }
    }

    const now = new Date();
    const composedNote = (() => {
      const parts: string[] = [];
      const base = String(note || '').trim();
      if (base) parts.push(base);
      if (!is_locked && isSelfUnlockByPengampu) {
        parts.push(`Buka kunci mandiri oleh guru pengampu. Alasan: ${String(unlock_reason || note || '').trim()}`);
      }
      if (is_locked && auditWarnings.length > 0) {
        parts.push(`Dikunci dengan peringatan SOP: ${auditWarnings.join(' | ')}`);
      }
      const merged = parts.join(' || ').trim();
      return merged ? merged.slice(0, 500) : null;
    })();

    const saved = await prisma.raporModuleFinalization.upsert({
      where: {
        unique_rapor_module_finalization: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
          module_key,
          scope_key,
        },
      },
      update: {
        is_locked,
        kelas_id: kelas_id ?? null,
        mapel_id: mapel_id ?? null,
        jenis_kegiatan_id: jenis_kegiatan_id ?? null,
        locked_at: now,
        locked_by_user_id: actor.userId || null,
        locked_by_name: actor.userName || (is_locked ? 'Petugas Modul' : null),
        note: composedNote,
      },
      create: {
        tenant_id: tenantId,
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
        module_key,
        scope_key,
        kelas_id: kelas_id ?? null,
        mapel_id: mapel_id ?? null,
        jenis_kegiatan_id: jenis_kegiatan_id ?? null,
        is_locked,
        locked_at: now,
        locked_by_user_id: actor.userId || null,
        locked_by_name: actor.userName || (is_locked ? 'Petugas Modul' : null),
        note: composedNote,
      },
    });

    // Sinkronisasi dua arah dengan kunci bawaan KAIH jika module_key === 'KAIH'
    if (module_key === 'KAIH' && (kelas_id || scope_key)) {
      const targetKelasId = kelas_id || scope_key;
      try {
        await prisma.kaihRekapSemester.updateMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tp.id,
            semester_id: sem.id,
            Siswa: { kelas_id: targetKelasId },
          },
          data: {
            is_locked,
            locked_at: is_locked ? now : null,
            locked_by: is_locked ? actor.userId || null : null,
          },
        });
      } catch (e: any) {
        appLogger.warn({ err: e?.message }, '[RaporFinalization] Gagal sync kunci KaihRekapSemester');
      }
    }

    try {
      await cacheInvalidationService.invalidateRaporCache(tenantId);
    } catch {}
    try {
      const { clearDashboardActionHubCache } = await import(
        '@/modules/dashboard/services/sub/dashboard-action-hub.service'
      );
      clearDashboardActionHubCache(tenantId);
    } catch {}

    return saved;
  }

  /**
   * SOP Pengecekan Butir sebelum "Tuntas & Kunci".
   * Mengembalikan daftar butir (checklist) + peringatan rinci. Butir yang belum lengkap
   * bersifat peringatan (boleh dipaksa dengan jejak audit), kecuali `hard_block`
   * (mis. belum ada nilai sama sekali) yang tetap memblokir.
   */
  static async checkModuleLockReadiness(
    tenantId: string,
    params: {
      module_key: RaporModuleKey;
      scope_key: string;
      tahun_pelajaran_id: string;
      semester_id: string;
      kelas_id?: string;
      mapel_id?: string;
      jenis_kegiatan_id?: string;
    }
  ): Promise<ModuleLockCheckResult> {
    const { module_key, scope_key, tahun_pelajaran_id, semester_id } = params;
    const result: ModuleLockCheckResult = {
      module_key,
      scope_key,
      ok: true,
      hard_block: null,
      warnings: [],
      items: [],
    };

    if (module_key === 'ESKUL') {
      // Aturan lama dipertahankan: anggota eskul yang belum dinilai memblokir penguncian.
      const eskulId = params.jenis_kegiatan_id || scope_key;
      const members = await prisma.anggotaKegiatanEskul.findMany({
        where: {
          tenant_id: tenantId,
          jenis_kegiatan_id: eskulId,
          SiswaAkademik: { siswa: { status: 'AKTIF' } },
        },
        select: { SiswaAkademik: { select: { siswa_id: true } } },
      });
      const memberSiswaIds = Array.from(
        new Set(members.map((m) => m.SiswaAkademik?.siswa_id).filter(Boolean) as string[])
      );
      if (memberSiswaIds.length > 0) {
        const gradedCount = await prisma.nilaiEskul.count({
          where: {
            tenant_id: tenantId,
            jenis_kegiatan_id: eskulId,
            tahun_pelajaran_id,
            semester_id,
            siswa_id: { in: memberSiswaIds },
          },
        });
        const ok = gradedCount >= memberSiswaIds.length;
        result.ok = ok;
        result.items = [
          {
            key: 'nilai_eskul',
            label: 'Nilai seluruh anggota eskul tersimpan',
            status: ok ? 'OK' : 'PENDING',
            detail: `${gradedCount}/${memberSiswaIds.length} anggota`,
          },
        ];
        if (!ok) {
          result.hard_block = `Baru ${gradedCount} dari ${memberSiswaIds.length} anggota eskul yang sudah disimpan nilainya. Simpan seluruh anggota terlebih dahulu sebelum mengunci.`;
        }
      }
      return result;
    }

    if (module_key !== 'NILAI_MAPEL') return result;

    const [parsedKelasId, parsedMapelId] = String(scope_key || '').split('::');
    const kelasId = params.kelas_id || parsedKelasId;
    const mapelId = params.mapel_id || parsedMapelId;
    if (!kelasId || !mapelId) {
      result.ok = false;
      result.hard_block = 'Scope kelas_id dan mapel_id wajib diisi untuk mengunci Nilai Mapel.';
      return result;
    }

    const targetIds = await this.resolveClassStudentIds(
      tenantId,
      kelasId,
      tahun_pelajaran_id,
      semester_id
    );

    const rows = await prisma.nilaiSiswa.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id,
        semester_id,
        mapel_id: mapelId,
        Siswa: { kelas_id: kelasId },
      },
      select: {
        siswa_id: true,
        nilai: true,
        sumatif_1: true,
        sumatif_2: true,
        sumatif_3: true,
        sumatif_4: true,
        sumatif_5: true,
        sumatif_6: true,
        nilai_akhir_sumatif: true,
        nilai_rapor_final: true,
        capaian_kompetensi: true,
      },
    });

    const targetSet = new Set(targetIds);
    const relevantRows = targetSet.size > 0 ? rows.filter((r) => targetSet.has(r.siswa_id)) : rows;
    const target = targetSet.size > 0 ? targetSet.size : relevantRows.length;

    const hasScore = (r: (typeof relevantRows)[number]) =>
      Number(r.nilai || 0) > 0 ||
      Number(r.nilai_rapor_final || 0) > 0 ||
      Number(r.nilai_akhir_sumatif || 0) > 0 ||
      [r.sumatif_1, r.sumatif_2, r.sumatif_3, r.sumatif_4, r.sumatif_5, r.sumatif_6].some(
        (v) => v !== null && v !== undefined
      );
    const hasCp = (r: (typeof relevantRows)[number]) =>
      String(r.capaian_kompetensi || '').trim().length > 0;
    const hasFinal = (r: (typeof relevantRows)[number]) =>
      (r.nilai_rapor_final !== null && r.nilai_rapor_final !== undefined) ||
      (r.nilai_akhir_sumatif !== null && r.nilai_akhir_sumatif !== undefined);

    const savedCount = relevantRows.filter(hasScore).length;
    const cpCount = relevantRows.filter(hasCp).length;
    const finalCount = relevantRows.filter(hasFinal).length;

    result.items = [
      {
        key: 'nilai_siswa',
        label: 'Nilai seluruh siswa tersimpan',
        status: savedCount >= target ? 'OK' : 'PENDING',
        detail: `${savedCount}/${target} siswa`,
      },
      {
        key: 'cp',
        label: 'Kolom CP (Capaian Kompetensi) terisi',
        status: cpCount >= target ? 'OK' : 'PENDING',
        detail: `${cpCount}/${target} siswa`,
      },
      {
        key: 'nilai_akhir',
        label: 'Nilai akhir/rapor final terhitung',
        status: finalCount >= target ? 'OK' : 'PENDING',
        detail: `${finalCount}/${target} siswa`,
      },
    ];

    if (savedCount === 0) {
      result.ok = false;
      result.hard_block = 'Belum ada nilai siswa yang tersimpan untuk mata pelajaran dan kelas ini.';
      return result;
    }

    if (savedCount < target) {
      result.warnings.push(`Baru ${savedCount} dari ${target} siswa memiliki nilai tersimpan.`);
    }
    if (cpCount < target) {
      result.warnings.push(
        `Baru ${cpCount} dari ${target} siswa memiliki kolom CP (Capaian Kompetensi) terisi.`
      );
    }
    if (finalCount < target) {
      result.warnings.push(
        `Baru ${finalCount} dari ${target} siswa memiliki nilai akhir/rapor final terhitung.`
      );
    }
    result.ok = result.warnings.length === 0;
    return result;
  }

  /**
   * Memeriksa apakah aktor adalah Guru Pengampu untuk scope kelas + mapel tertentu.
   */
  private static async isActorSubjectTeacherForScope(
    tenantId: string,
    actor: ModuleLockActor,
    scope: {
      kelas_id?: string | null;
      mapel_id?: string | null;
      tahun_pelajaran_id: string;
      semester_id: string;
    }
  ): Promise<boolean> {
    if (!actor.userId || !scope.kelas_id || !scope.mapel_id) return false;

    const guru = await prisma.guru.findFirst({
      where: { tenant_id: tenantId, user_id: String(actor.userId) },
      select: { id: true },
    });
    if (!guru) return false;
    const guruId = guru.id;

    const findSchedule = (withSemester: boolean) =>
      prisma.jadwalKBM.findFirst({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: scope.tahun_pelajaran_id,
          ...(withSemester ? { semester_id: scope.semester_id } : {}),
          kelas_id: scope.kelas_id!,
          mapel_id: scope.mapel_id!,
          OR: [
            { guru_id: guruId },
            { guru_pelaksana_id: guruId },
            { UnitPengajaran: { is_active: true, guru_id: guruId } },
          ],
        },
        select: { id: true },
      });

    const schedule = (await findSchedule(true)) || (await findSchedule(false));
    if (schedule) return true;

    const unit = await prisma.unitPengajaran.findFirst({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: scope.tahun_pelajaran_id,
        semester_id: scope.semester_id,
        kelas_id: scope.kelas_id,
        mapel_id: scope.mapel_id,
        is_active: true,
        guru_id: guruId,
      },
      select: { id: true },
    });
    return Boolean(unit);
  }

  /**
   * Penjaga mutasi: mencegah penulisan ulang nilai pada modul yang sudah Tuntas & Dikunci.
   */
  static async assertModuleNotLockedForEdit(
    tenantId: string,
    params: {
      module_key: RaporModuleKey;
      scope_key: string;
      tahun_pelajaran_id?: string | null;
      semester_id?: string | null;
      bypassLockCheck?: boolean;
    }
  ) {
    if (params.bypassLockCheck || !params.tahun_pelajaran_id || !params.semester_id) return;
    const record = await prisma.raporModuleFinalization.findUnique({
      where: {
        unique_rapor_module_finalization: {
          tenant_id: tenantId,
          tahun_pelajaran_id: params.tahun_pelajaran_id,
          semester_id: params.semester_id,
          module_key: params.module_key,
          scope_key: params.scope_key,
        },
      },
      select: { is_locked: true, locked_by_name: true },
    });
    if (record?.is_locked) {
      throw new Error(
        `Data modul sudah ditandai Tuntas & Dikunci untuk Rapor${record.locked_by_name ? ` oleh ${record.locked_by_name}` : ''}. Hubungi Waka Kurikulum untuk membuka kunci jika perlu perbaikan.`
      );
    }
  }

  /**
   * Menghitung Status Kesiapan Cetak Rapor (SSOT) per Kelas & Periode,
   * mengikuti aturan dinamis RaporSetting + bypass otomatis untuk Arsip/Backfill Lampau.
   */
  static async getClassPrintReadiness(
    tenantId: string,
    params: { kelas_id: string; tahun_pelajaran_id: string; semester_id: string }
  ): Promise<ClassPrintReadinessResult> {
    const { kelas_id, tahun_pelajaran_id, semester_id } = params;

    const [kelas, { tp, sem, isHistoricalArchive }, settings] = await Promise.all([
      prisma.kelas.findFirst({
        where: { id: kelas_id, tenant_id: tenantId },
        select: { id: true, nama_kelas: true, tingkat: true, jurusan_id: true },
      }),
      this.resolvePeriodContext(tenantId, tahun_pelajaran_id, semester_id),
      RaporService.getSettings(tenantId, { tahun_pelajaran_id, semester_id }),
    ]);

    if (!kelas) {
      throw new Error('Kelas tidak ditemukan.');
    }

    const normalizedTingkat = normalizeTingkatString(kelas.tingkat, kelas.nama_kelas);
    const requireLockPolicy = (settings as any).require_module_lock_for_print !== false;

    const tampilkanKokurikuler = Boolean(settings.tampilkan_kokurikuler);
    const perTingkatCfg = (settings.kokurikuler_per_tingkat || {}) as Record<string, string>;
    const rawKokurikulerSource = tampilkanKokurikuler
      ? String(perTingkatCfg[normalizedTingkat] || perTingkatCfg[String(kelas.tingkat || '')] || 'MANUAL')
          .trim()
          .toUpperCase()
      : 'NONAKTIF';
    const validSources: KokurikulerSource[] = [
      'KETARUNAAN',
      'KAIH',
      'EKOLOGI',
      'MANUAL',
      'P5',
      'NONAKTIF',
    ];
    const kokurikulerSource: KokurikulerSource = validSources.includes(
      rawKokurikulerSource as KokurikulerSource
    )
      ? (rawKokurikulerSource as KokurikulerSource)
      : 'MANUAL';

    // Ambil seluruh status finalisasi modul yang sudah ada pada periode ini
    const finalizations = await prisma.raporModuleFinalization.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
      },
    });
    const lockMap = new Map<string, boolean>();
    finalizations.forEach((f) => {
      lockMap.set(`${f.module_key}::${f.scope_key}`, Boolean(f.is_locked));
    });

    // Gate 1: Pengaturan Rapor
    const hasSettingMetadata = Boolean(
      settings.kepsek_nama?.trim() && settings.tanggal_rapor?.trim() && settings.tempat_terbit?.trim()
    );
    const settingsMissingItems: ReadinessGateItem['pending_items'] = [];
    if (!settings.tempat_terbit?.trim()) {
      settingsMissingItems.push({ id: 'tempat', label: 'Tempat terbit rapor belum diisi' });
    }
    if (!settings.tanggal_rapor?.trim()) {
      settingsMissingItems.push({ id: 'tanggal', label: 'Tanggal cetak rapor belum diisi' });
    }
    if (!settings.kepsek_nama?.trim()) {
      settingsMissingItems.push({ id: 'kepsek', label: 'Nama Kepala Sekolah belum diisi' });
    }
    const settingsGate: ReadinessGateItem = {
      key: 'RAPOR_SETTINGS',
      label: 'Pengaturan Rapor',
      required: true,
      status: hasSettingMetadata ? 'READY' : 'PENDING',
      completed: 3 - settingsMissingItems.length,
      total: 3,
      summary: hasSettingMetadata ? 'Lengkap' : `${settingsMissingItems.length} item belum lengkap`,
      pending_items: settingsMissingItems,
    };

    const classStudentIds = await this.resolveClassStudentIds(tenantId, kelas.id, tp.id, sem.id);

    // Gate 2: Nilai Mata Pelajaran (atau Nilai PKL & Sidang jika kelas sedang Periode Non-KBM PKL)
    let mapelGate: ReadinessGateItem;
    let isPklNonKbmPeriod = false;
    let isOtherNonKbmPeriod = false;

    if (!isHistoricalArchive) {
      const tz = await getTenantTimezone(tenantId);
      const todayLocal = getTenantNowParts(tz).dateStr;
      const nonKbm = await resolveExcludedPklNonKbmKelas(tenantId, todayLocal);
      isPklNonKbmPeriod = nonKbm.pklOnlyKelasIds.has(kelas.id);
      isOtherNonKbmPeriod = !isPklNonKbmPeriod && (nonKbm.excludeAll || nonKbm.excludedKelasIds.has(kelas.id));
    }

    if (isPklNonKbmPeriod) {
      const [siswaRows, pklList, hubinSettingRow, tpModeCfg, globalModeCfg] = await Promise.all([
        classStudentIds.length > 0
          ? prisma.siswa.findMany({
              where: { tenant_id: tenantId, id: { in: classStudentIds } },
              select: { id: true, nama_siswa: true, nis: true },
              orderBy: { nama_siswa: 'asc' },
            })
          : Promise.resolve([]),
        classStudentIds.length > 0
          ? prisma.siswaPkl
              .findMany({
                where: {
                  tenant_id: tenantId,
                  siswa_id: { in: classStudentIds },
                  status: { not: 'BATAL' },
                },
                include: {
                  Mitra: {
                    select: {
                      nama: true,
                      pic_nama: true,
                    },
                  },
                },
              })
              .catch(() => [])
          : Promise.resolve([]),
        prisma.hubinSetting
          .findUnique({
            where: {
              tenant_id_tahun_pelajaran_id: {
                tenant_id: tenantId,
                tahun_pelajaran_id: tp.id,
              },
            },
            select: { assessment_mode: true },
          })
          .catch(() => null),
        prisma.config
          .findFirst({
            where: {
              tenant_id: tenantId,
              key: `HUBIN_PKL_ASSESSMENT_MODE_${tp.id}`,
            },
            select: { value: true },
          })
          .catch(() => null),
        prisma.config
          .findFirst({
            where: {
              tenant_id: tenantId,
              key: 'HUBIN_PKL_ASSESSMENT_MODE',
            },
            select: { value: true },
          })
          .catch(() => null),
      ]);

      const rawPklMode = String(
        hubinSettingRow?.assessment_mode || tpModeCfg?.value || globalModeCfg?.value || 'DUDI_ONLY'
      ).toUpperCase();
      const pklAssessmentMode: HubinAssessmentMode =
        rawPklMode === 'COMPOSITE'
          ? 'COMPOSITE'
          : rawPklMode === 'DUDI_SIDANG'
          ? 'DUDI_SIDANG'
          : 'DUDI_ONLY';

      const pklRecordsByStudent = new Map<string, any[]>();
      pklList.forEach((p) => {
        const existing = pklRecordsByStudent.get(p.siswa_id) || [];
        existing.push(p);
        pklRecordsByStudent.set(p.siswa_id, existing);
      });

      const pendingPklItems: ReadinessGateItem['pending_items'] = [];
      let eligiblePklCount = 0;

      for (const s of siswaRows) {
        const records = pklRecordsByStudent.get(s.id) || [];
        const selection = selectBestPklRecord(records);
        const elig = evaluateSertifikatPklEligibility(selection.primary, {
          isSmk: Boolean(kelas.jurusan_id) || true,
          assessmentMode: pklAssessmentMode,
          hasActiveReplacement: selection.hasActiveReplacement,
        });

        if (elig.eligible) {
          eligiblePklCount++;
        } else {
          pendingPklItems.push({
            id: s.id,
            label: `${s.nama_siswa}${s.nis ? ` (${s.nis})` : ''}`,
            pic: selection.primary?.Mitra?.nama || 'Koordinator PKL / Hubin',
            detail: elig.reason || 'Nilai PKL / Sidang belum lengkap',
          });
        }
      }

      const totalSiswaPkl = siswaRows.length;
      mapelGate = {
        key: 'NILAI_MAPEL',
        label: 'Nilai PKL & Sidang',
        required: true,
        status:
          totalSiswaPkl === 0
            ? 'PENDING'
            : eligiblePklCount >= totalSiswaPkl
            ? 'READY'
            : 'PENDING',
        completed: eligiblePklCount,
        total: totalSiswaPkl,
        summary:
          totalSiswaPkl === 0
            ? 'Belum ada siswa aktif di kelas ini'
            : `${eligiblePklCount}/${totalSiswaPkl} Siswa Tuntas PKL & Sidang`,
        pending_items:
          totalSiswaPkl === 0
            ? [{ id: 'no-siswa-pkl', label: 'Belum ada siswa aktif di kelas ini' }]
            : pendingPklItems,
      };
    } else if (isOtherNonKbmPeriod) {
      mapelGate = {
        key: 'NILAI_MAPEL',
        label: 'Nilai Mapel (Non-KBM)',
        required: false,
        status: 'NOT_APPLICABLE',
        completed: 0,
        total: 0,
        summary: 'Kelas sedang dalam periode Non-KBM',
        pending_items: [],
      };
    } else {
      const classSubjectsData = await NilaiMonitoringService.getClassSubjectProgress(tenantId, kelas.id, {
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
      });
      const classSubjects: any[] = Array.isArray((classSubjectsData as any)?.subjects)
        ? (classSubjectsData as any).subjects
        : [];
      const totalMapel = classSubjects.length;
      const pendingMapelItems: ReadinessGateItem['pending_items'] = [];
      let lockedMapelCount = 0;

      for (const subj of classSubjects) {
        const scopeKey = `${kelas.id}::${subj.mapel_id}`;
        const isLocked = lockMap.get(`NILAI_MAPEL::${scopeKey}`) === true;
        if (isLocked) {
          lockedMapelCount++;
        } else {
          // SSOT: NilaiMonitoringService mengirim field `siswa_terisi` (siswa tuntas harian+akhir).
          // Sinkronkan agar rincian "Terisi X/Y" benar-benar mencerminkan data nilai nyata.
          const filled = Number(
            subj.siswa_terisi ?? subj.filled_count ?? subj.complete_count ?? 0
          );
          const target = Number(subj.total_siswa ?? classSubjectsData?.total_siswa ?? 0);
          pendingMapelItems.push({
            id: String(subj.mapel_id),
            label: subj.nama_mapel || 'Mapel',
            pic: subj.nama_guru || 'Belum ada guru pengampu',
            detail:
              target > 0
                ? `Terisi ${filled}/${target} siswa · Belum dikunci`
                : 'Belum ditandai Tuntas & Kunci',
            phone: subj.no_telepon_guru || null,
          });
        }
      }

      mapelGate = {
        key: 'NILAI_MAPEL',
        label: 'Nilai Mapel',
        required: true,
        status:
          totalMapel === 0
            ? 'PENDING'
            : lockedMapelCount >= totalMapel
            ? 'READY'
            : 'PENDING',
        completed: lockedMapelCount,
        total: totalMapel,
        summary:
          totalMapel === 0
            ? 'Belum ada struktur/jadwal mapel'
            : `${lockedMapelCount}/${totalMapel} Dikunci`,
        pending_items:
          totalMapel === 0
            ? [{ id: 'no-mapel', label: 'Struktur Kurikulum / Jadwal KBM kelas belum diatur' }]
            : pendingMapelItems,
      };
    }

    // Gate 3: Kokurikuler (Dinamis mengikuti RaporSetting.tampilkan_kokurikuler & kokurikuler_per_tingkat)
    let kokurikulerGate: ReadinessGateItem;
    if (kokurikulerSource === 'NONAKTIF') {
      kokurikulerGate = {
        key: 'KOKURIKULER',
        label: 'Kokurikuler',
        required: false,
        status: 'NOT_APPLICABLE',
        source: 'NONAKTIF',
        completed: 1,
        total: 1,
        summary: 'Dinonaktifkan di Setting Rapor',
        pending_items: [],
      };
    } else if (kokurikulerSource === 'MANUAL') {
      kokurikulerGate = {
        key: 'KOKURIKULER',
        label: 'Kokurikuler (Manual Walas)',
        required: false,
        status: 'READY',
        source: 'MANUAL',
        completed: 1,
        total: 1,
        summary: 'Dikelola langsung oleh Wali Kelas',
        pending_items: [],
      };
    } else if (kokurikulerSource === 'KETARUNAAN') {
      const hasModuleLock = lockMap.get(`KETARUNAAN::${kelas.id}`) === true;
      let isNativeLocked = false;
      let totalRows = 0;
      let lockedRows = 0;
      if (!hasModuleLock) {
        const rows = await prisma.ketarunaanNilaiSiswa.findMany({
          where: {
            tenant_id: tenantId,
            kelas_id: kelas.id,
            tahun_pelajaran_id: tp.id,
            semester_id: sem.id,
          },
          select: { is_locked: true },
        });
        totalRows = rows.length;
        lockedRows = rows.filter((r) => r.is_locked).length;
        isNativeLocked = totalRows > 0 && lockedRows === totalRows;
      }
      const ready = hasModuleLock || isNativeLocked;
      kokurikulerGate = {
        key: 'KOKURIKULER',
        label: 'Kokurikuler (Ketarunaan)',
        required: true,
        source: 'KETARUNAAN',
        status: ready ? 'READY' : 'PENDING',
        completed: ready ? 1 : 0,
        total: 1,
        summary: ready ? 'Terkunci ke Rapor' : 'Belum dikunci Pembina Ketarunaan',
        pending_items: ready
          ? []
          : [
              {
                id: 'ketarunaan',
                label: `Program Ketarunaan Kelas ${kelas.nama_kelas}`,
                pic: 'Tim / Pembina Ketarunaan',
                detail:
                  totalRows > 0
                    ? `${lockedRows}/${totalRows} siswa dikunci — klik "Kunci ke Rapor" di tab Penilaian Ketarunaan`
                    : 'Belum ada nilai ketarunaan dikunci untuk kelas ini',
              },
            ],
      };
    } else if (kokurikulerSource === 'KAIH') {
      const hasModuleLock = lockMap.get(`KAIH::${kelas.id}`) === true;
      let isNativeLocked = false;
      if (!hasModuleLock) {
        const kaihRows = await prisma.kaihRekapSemester.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tp.id,
            semester_id: sem.id,
            Siswa: { kelas_id: kelas.id, status: 'AKTIF' },
          },
          select: { is_locked: true },
        });
        isNativeLocked = kaihRows.length > 0 && kaihRows.every((r) => r.is_locked);
      }
      const ready = hasModuleLock || isNativeLocked;
      kokurikulerGate = {
        key: 'KOKURIKULER',
        label: 'Kokurikuler (7 KAIH)',
        required: true,
        source: 'KAIH',
        status: ready ? 'READY' : 'PENDING',
        completed: ready ? 1 : 0,
        total: 1,
        summary: ready ? 'Tuntas & Dikunci' : 'Belum dikunci Koordinator 7 KAIH',
        pending_items: ready
          ? []
          : [
              {
                id: 'kaih',
                label: `7 KAIH Kelas ${kelas.nama_kelas}`,
                pic: 'Koordinator Kesiswaan / KAIH',
                detail: 'Klik "Tuntas & Kunci 7 KAIH Kelas" pada halaman Monitoring KAIH',
              },
            ],
      };
    } else if (kokurikulerSource === 'P5') {
      const activeP5Count = await prisma.p5Projek.count({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
          is_active: true,
        },
      });
      if (activeP5Count === 0) {
        kokurikulerGate = {
          key: 'KOKURIKULER',
          label: 'Kokurikuler (Projek P5)',
          required: false,
          source: 'P5',
          status: 'NOT_APPLICABLE',
          completed: 1,
          total: 1,
          summary: 'Tidak ada Projek P5 aktif periode ini',
          pending_items: [],
        };
      } else {
        const ready = lockMap.get(`P5::${kelas.id}`) === true;
        kokurikulerGate = {
          key: 'KOKURIKULER',
          label: 'Kokurikuler (Projek P5)',
          required: true,
          source: 'P5',
          status: ready ? 'READY' : 'PENDING',
          completed: ready ? 1 : 0,
          total: 1,
          summary: ready ? 'Tuntas & Dikunci' : 'Belum dikunci Fasilitator/Kurikulum',
          pending_items: ready
            ? []
            : [
                {
                  id: 'p5',
                  label: `Projek P5 Kelas ${kelas.nama_kelas}`,
                  pic: 'Tim Fasilitator P5 / Kurikulum',
                  detail: 'Menunggu verifikasi & kunci nilai P5 untuk kelas ini',
                },
              ],
        };
      }
    } else {
      // EKOLOGI
      const ready = lockMap.get(`EKOLOGI::${kelas.id}`) === true;
      kokurikulerGate = {
        key: 'KOKURIKULER',
        label: 'Kokurikuler (Ekologi)',
        required: true,
        source: 'EKOLOGI',
        status: ready ? 'READY' : 'PENDING',
        completed: ready ? 1 : 0,
        total: 1,
        summary: ready ? 'Tuntas & Dikunci' : 'Belum dikunci Pembina Ekologi',
        pending_items: ready
          ? []
          : [
              {
                id: 'ekologi',
                label: `Ekologi & Adiwiyata Kelas ${kelas.nama_kelas}`,
                pic: 'Tim Ekologi / Adiwiyata',
                detail: 'Menunggu kunci finalisasi Ekologi kelas ini',
              },
            ],
      };
    }

    // Gate 4: Nilai Ekstrakurikuler (berdasarkan anggota aktif eskul di kelas ini)
    const classMemberships =
      classStudentIds.length > 0
        ? await prisma.anggotaKegiatanEskul.findMany({
            where: {
              tenant_id: tenantId,
              SiswaAkademik: { siswa_id: { in: classStudentIds } },
              JenisKegiatanMaster: { tipe: 'ESKUL', aktif: true },
            },
            include: {
              JenisKegiatanMaster: {
                select: {
                  id: true,
                  nama: true,
                  organizationalAssigns: {
                    where: { is_active: true },
                    include: {
                      User: {
                        select: {
                          full_name: true,
                          Guru: { select: { nama_guru: true } },
                        },
                      },
                    },
                    take: 3,
                  },
                },
              },
            },
          })
        : [];

    const eskulMap = new Map<
      string,
      { id: string; nama: string; pembina: string; count: number }
    >();
    classMemberships.forEach((m: any) => {
      const eskulObj = m.JenisKegiatanMaster;
      if (!eskulObj) return;
      const existing = eskulMap.get(eskulObj.id);
      const pembinaNames = (eskulObj.organizationalAssigns || [])
        .map((p: any) => p.User?.Guru?.nama_guru || p.User?.full_name)
        .filter(Boolean)
        .join(', ');
      if (existing) {
        existing.count += 1;
      } else {
        eskulMap.set(eskulObj.id, {
          id: eskulObj.id,
          nama: eskulObj.nama,
          pembina: pembinaNames || 'Pembina Ekstrakurikuler',
          count: 1,
        });
      }
    });

    const totalEskul = eskulMap.size;
    let eskulGate: ReadinessGateItem;
    if (totalEskul === 0) {
      eskulGate = {
        key: 'ESKUL',
        label: 'Ekstrakurikuler',
        required: false,
        status: 'NOT_APPLICABLE',
        completed: 0,
        total: 0,
        summary: 'Tidak ada anggota eskul di kelas ini',
        pending_items: [],
      };
    } else {
      let lockedEskulCount = 0;
      const pendingEskulItems: ReadinessGateItem['pending_items'] = [];
      for (const ek of eskulMap.values()) {
        if (lockMap.get(`ESKUL::${ek.id}`) === true) {
          lockedEskulCount++;
        } else {
          pendingEskulItems.push({
            id: ek.id,
            label: ek.nama,
            pic: ek.pembina,
            detail: `${ek.count} siswa kelas ${kelas.nama_kelas} terdaftar · Belum dikunci di Nilai Ekstrakurikuler`,
          });
        }
      }
      eskulGate = {
        key: 'ESKUL',
        label: 'Ekstrakurikuler',
        required: true,
        status: lockedEskulCount >= totalEskul ? 'READY' : 'PENDING',
        completed: lockedEskulCount,
        total: totalEskul,
        summary: `${lockedEskulCount}/${totalEskul} Eskul Dikunci`,
        pending_items: pendingEskulItems,
      };
    }

    // Gate 5 (Informatif): Kelengkapan Data Wali Kelas
    const walasLocked = lockMap.get(`WALAS::${kelas.id}`) === true;
    const raporWalasCount =
      classStudentIds.length > 0
        ? await prisma.raporSiswa.count({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: tp.id,
              semester_id: sem.id,
              siswa_id: { in: classStudentIds },
            },
          })
        : 0;
    const walasGate: ReadinessGateItem = {
      key: 'WALAS',
      label: 'Data Wali Kelas',
      required: false,
      status: walasLocked || raporWalasCount >= Math.max(1, classStudentIds.length) ? 'READY' : 'PENDING',
      completed: walasLocked ? classStudentIds.length : raporWalasCount,
      total: classStudentIds.length,
      summary: walasLocked
        ? 'Terverifikasi Walas'
        : `${raporWalasCount}/${classStudentIds.length} catatan/absensi tersimpan`,
      pending_items: [],
    };

    const gates: ReadinessGateItem[] = [
      settingsGate,
      mapelGate,
      kokurikulerGate,
      eskulGate,
      walasGate,
    ];

    const blockingReasons: string[] = [];
    if (!isHistoricalArchive && requireLockPolicy) {
      for (const g of gates) {
        if (g.required && g.status === 'PENDING') {
          blockingReasons.push(`${g.label}: ${g.summary}`);
        }
      }
    }

    let gateMode: ClassPrintReadinessResult['gate_mode'];
    let allowOfficialPrint: boolean;
    if (isHistoricalArchive) {
      gateMode = 'HISTORICAL_BYPASS';
      allowOfficialPrint = true;
    } else if (!requireLockPolicy) {
      gateMode = 'POLICY_OPEN';
      allowOfficialPrint = true;
    } else if (blockingReasons.length === 0) {
      gateMode = 'ENFORCED_READY';
      allowOfficialPrint = true;
    } else {
      gateMode = 'ENFORCED_BLOCKED';
      allowOfficialPrint = false;
    }

    return {
      kelas_id: kelas.id,
      kelas_nama: kelas.nama_kelas,
      tingkat: normalizedTingkat,
      tahun_pelajaran_id: tp.id,
      tahun_pelajaran_nama: tp.tahun,
      semester_id: sem.id,
      semester_nama: sem.nama_semester,
      is_historical_archive: isHistoricalArchive,
      require_module_lock_for_print: requireLockPolicy,
      gate_mode: gateMode,
      allow_preview: true,
      allow_official_print: allowOfficialPrint,
      blocking_reasons: blockingReasons,
      kokurikuler_source: kokurikulerSource,
      gates,
    };
  }

  /**
   * Penguncian massal 1-klik oleh Kurikulum/Admin untuk sebuah kelas (terutama setelah backfill semester berjalan).
   */
  static async bulkLockClassByKurikulum(
    tenantId: string,
    params: {
      kelas_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
      note?: string;
    },
    actor: ModuleLockActor
  ) {
    const canOverride = await isKurikulumOrSupervisor(actor);
    if (!canOverride) {
      throw new Error('Hanya Waka Kurikulum atau Admin yang dapat melakukan verifikasi & kunci massal kelas.');
    }

    const readiness = await this.getClassPrintReadiness(tenantId, params);
    const operations: Array<SetModuleLockPayload> = [];

    const classSubjectsData = await NilaiMonitoringService.getClassSubjectProgress(tenantId, params.kelas_id, {
      tahun_pelajaran_id: params.tahun_pelajaran_id,
      semester_id: params.semester_id,
    });
    const subjects: any[] = Array.isArray((classSubjectsData as any)?.subjects)
      ? (classSubjectsData as any).subjects
      : [];
    for (const s of subjects) {
      operations.push({
        module_key: 'NILAI_MAPEL',
        scope_key: `${params.kelas_id}::${s.mapel_id}`,
        tahun_pelajaran_id: params.tahun_pelajaran_id,
        semester_id: params.semester_id,
        kelas_id: params.kelas_id,
        mapel_id: s.mapel_id,
        is_locked: true,
        force_by_kurikulum: true,
        note: params.note || 'Verifikasi & Kunci Massal Kurikulum',
      });
    }

    if (
      readiness.kokurikuler_source !== 'NONAKTIF' &&
      readiness.kokurikuler_source !== 'MANUAL'
    ) {
      operations.push({
        module_key: readiness.kokurikuler_source,
        scope_key: params.kelas_id,
        tahun_pelajaran_id: params.tahun_pelajaran_id,
        semester_id: params.semester_id,
        kelas_id: params.kelas_id,
        is_locked: true,
        force_by_kurikulum: true,
        note: params.note || 'Verifikasi & Kunci Massal Kurikulum',
      });
    }

    const eskulGate = readiness.gates.find((g) => g.key === 'ESKUL');
    for (const item of eskulGate?.pending_items || []) {
      operations.push({
        module_key: 'ESKUL',
        scope_key: item.id,
        tahun_pelajaran_id: params.tahun_pelajaran_id,
        semester_id: params.semester_id,
        jenis_kegiatan_id: item.id,
        is_locked: true,
        force_by_kurikulum: true,
        note: params.note || 'Verifikasi & Kunci Massal Kurikulum',
      });
    }

    for (const op of operations) {
      await this.setModuleLockStatus(tenantId, op, actor);
    }

    return this.getClassPrintReadiness(tenantId, params);
  }

  private static async resolveClassStudentIds(
    tenantId: string,
    kelasId: string,
    tpId: string,
    semId: string
  ): Promise<string[]> {
    const EXIT_STATUSES = ['PINDAH', 'KELUAR', 'DO', 'DROPOUT', 'MENGUNDURKAN_DIRI', 'NONAKTIF'];
    const akademikRows = await prisma.siswaAkademik.findMany({
      where: {
        kelas_id: kelasId,
        tahun_pelajaran_id: tpId,
        semester_id: semId,
        status: { not: 'PINDAH' },
        siswa: { tenant_id: tenantId, status: { notIn: EXIT_STATUSES } },
      },
      select: { siswa_id: true },
    });
    if (akademikRows.length > 0) {
      return Array.from(new Set(akademikRows.map((a) => a.siswa_id)));
    }
    const activeStudents = await prisma.siswa.findMany({
      where: { tenant_id: tenantId, kelas_id: kelasId, status: 'AKTIF' },
      select: { id: true },
    });
    return activeStudents.map((s) => s.id);
  }

  /**
   * 🏫 REKAP KESIAPAN PRINT RAPOR SELURUH KELAS & WALI KELAS
   * Menggunakan SSOT `getClassPrintReadiness` untuk setiap kelas aktif beserta data Wali Kelas.
   */
  static async getSchoolClassReadinessSummary(
    tenantId: string,
    params: { tahun_pelajaran_id: string; semester_id: string }
  ) {
    const { tahun_pelajaran_id, semester_id } = params;
    const { tp, sem } = await this.resolvePeriodContext(tenantId, tahun_pelajaran_id, semester_id);

    const classes = await prisma.kelas.findMany({
      where: { tenant_id: tenantId, is_active: true },
      orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }],
      select: {
        id: true,
        nama_kelas: true,
        tingkat: true,
        Jurusan: { select: { nama: true, kode: true, singkatan: true } },
        OrganizationalAssignments: {
          where: {
            is_active: true,
            Position: { code: 'WALIKELAS' },
            OR: [{ tahun_pelajaran_id: tp.id }, { tahun_pelajaran_id: null }],
          },
          include: {
            User: {
              select: {
                Guru: { select: { id: true, nama_guru: true, no_hp: true } },
              },
            },
          },
          take: 1,
        },
      },
    });

    const results: Array<{
      kelas_id: string;
      nama_kelas: string;
      tingkat: number | null;
      jurusan_nama: string | null;
      wali_kelas: { guru_id: string; nama_guru: string; no_hp: string | null } | null;
      is_ready_to_print: boolean;
      is_historical_archive: boolean;
      gates_ok: number;
      gates_total: number;
      pending_gates: Array<{
        key: string;
        label: string;
        detail?: string;
        pending_items: Array<{ id: string; label: string; detail?: string }>;
      }>;
    }> = [];

    const chunkSize = 8;
    for (let i = 0; i < classes.length; i += chunkSize) {
      const chunk = classes.slice(i, i + chunkSize);
      const batch = await Promise.all(
        chunk.map(async (cls) => {
          const readiness = await this.getClassPrintReadiness(tenantId, {
            kelas_id: cls.id,
            tahun_pelajaran_id: tp.id,
            semester_id: sem.id,
          });
          const waliGuru = cls.OrganizationalAssignments?.[0]?.User?.Guru || null;
          const gatesOk = readiness.gates.filter(
            (g) => g.status === 'READY' || g.status === 'NOT_APPLICABLE'
          ).length;
          const pendingGates = readiness.gates
            .filter((g) => g.status === 'PENDING')
            .map((g) => ({
              key: g.key,
              label: g.label,
              detail: g.summary,
              pending_items: (g.pending_items || []).map((pi) => ({
                id: pi.id,
                label: pi.label,
                detail: pi.detail || undefined,
              })),
            }));

          return {
            kelas_id: cls.id,
            nama_kelas: cls.nama_kelas,
            tingkat: cls.tingkat ?? null,
            jurusan_nama: cls.Jurusan?.singkatan || cls.Jurusan?.kode || cls.Jurusan?.nama || null,
            wali_kelas: waliGuru
              ? { guru_id: waliGuru.id, nama_guru: waliGuru.nama_guru, no_hp: waliGuru.no_hp || null }
              : null,
            is_ready_to_print: readiness.allow_official_print,
            is_historical_archive: readiness.is_historical_archive,
            gates_ok: gatesOk,
            gates_total: readiness.gates.length,
            pending_gates: pendingGates,
          };
        })
      );
      results.push(...batch);
    }

    const clearCount = results.filter((r) => r.is_ready_to_print).length;
    const totalKelas = results.length;

    return {
      meta: {
        total_kelas: totalKelas,
        clear_count: clearCount,
        pending_count: totalKelas - clearCount,
        percentage: totalKelas > 0 ? Math.round((clearCount / totalKelas) * 100) : 0,
      },
      classes: results,
    };
  }

  /**
   * 🏅 REKAP PROGRES NILAI & KUNCI FINALISASI EKSTRAKURIKULER SEKOLAH
   */
  static async getSchoolEskulProgressSummary(
    tenantId: string,
    params: { tahun_pelajaran_id: string; semester_id: string }
  ) {
    const { tp, sem } = await this.resolvePeriodContext(
      tenantId,
      params.tahun_pelajaran_id,
      params.semester_id
    );

    const [eskuls, locks, members, grades] = await Promise.all([
      prisma.jenisKegiatanMaster.findMany({
        where: { tenant_id: tenantId, tipe: 'ESKUL', aktif: true },
        orderBy: [{ urutan: 'asc' }, { nama: 'asc' }],
        select: {
          id: true,
          nama: true,
          organizationalAssigns: {
            where: {
              is_active: true,
              OR: [{ tahun_pelajaran_id: tp.id }, { tahun_pelajaran_id: null }],
            },
            include: {
              User: {
                select: {
                  full_name: true,
                  Guru: { select: { id: true, nama_guru: true, no_hp: true } },
                },
              },
            },
          },
        },
      }),
      prisma.raporModuleFinalization.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
          module_key: 'ESKUL',
        },
      }),
      prisma.anggotaKegiatanEskul.findMany({
        where: {
          tenant_id: tenantId,
          SiswaAkademik: { siswa: { status: 'AKTIF' } },
        },
        select: {
          jenis_kegiatan_id: true,
          SiswaAkademik: { select: { siswa_id: true } },
        },
      }),
      prisma.nilaiEskul.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
        },
        select: { jenis_kegiatan_id: true, siswa_id: true },
      }),
    ]);

    const lockByEskul = new Map(locks.map((l) => [l.scope_key, l]));

    const membersByEskul = new Map<string, Set<string>>();
    for (const m of members) {
      const sid = m.SiswaAkademik?.siswa_id;
      if (!sid) continue;
      if (!membersByEskul.has(m.jenis_kegiatan_id)) {
        membersByEskul.set(m.jenis_kegiatan_id, new Set());
      }
      membersByEskul.get(m.jenis_kegiatan_id)!.add(sid);
    }

    const gradedByEskul = new Map<string, Set<string>>();
    for (const g of grades) {
      const memberSet = membersByEskul.get(g.jenis_kegiatan_id);
      if (memberSet && !memberSet.has(g.siswa_id)) continue;
      if (!gradedByEskul.has(g.jenis_kegiatan_id)) {
        gradedByEskul.set(g.jenis_kegiatan_id, new Set());
      }
      gradedByEskul.get(g.jenis_kegiatan_id)!.add(g.siswa_id);
    }

    const rows = eskuls.map((e) => {
      const totalAnggota = membersByEskul.get(e.id)?.size || 0;
      const gradedCount = gradedByEskul.get(e.id)?.size || 0;
      const lock = lockByEskul.get(e.id);
      const isCompleted = totalAnggota > 0 ? gradedCount >= totalAnggota : gradedCount > 0;
      const percentage = totalAnggota > 0 ? Math.min(100, Math.round((gradedCount / totalAnggota) * 100)) : 0;

      const pembinaMap = new Map<string, { nama_guru: string; no_hp: string | null }>();
      for (const a of e.organizationalAssigns || []) {
        const nama = a.User?.Guru?.nama_guru || a.User?.full_name;
        if (nama) {
          pembinaMap.set(nama, {
            nama_guru: nama,
            no_hp: a.User?.Guru?.no_hp || null,
          });
        }
      }

      return {
        jenis_kegiatan_id: e.id,
        nama_eskul: e.nama,
        pembina_list: Array.from(pembinaMap.values()),
        total_anggota: totalAnggota,
        graded_count: gradedCount,
        percentage,
        is_completed: isCompleted,
        is_locked: Boolean(lock?.is_locked),
        locked_at: lock?.locked_at || null,
        locked_by_name: lock?.locked_by_name || null,
      };
    });

    const completedCount = rows.filter((r) => r.is_completed).length;
    const lockedCount = rows.filter((r) => r.is_locked).length;

    return {
      meta: {
        total_eskul: rows.length,
        completed_count: completedCount,
        locked_count: lockedCount,
        pending_count: rows.length - completedCount,
      },
      eskuls: rows,
    };
  }
}
