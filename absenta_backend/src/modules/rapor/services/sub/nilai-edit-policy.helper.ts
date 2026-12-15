import { prisma } from '@/utils/prisma';
import { getTenantNowParts, getTenantTimezone } from '@/utils/timezone.utils';
import { KkmService } from '@/modules/kurikulum/services/kkm.service';

export type NilaiEditMode =
  | 'ACTIVE_SEMESTER'
  | 'REMEDIAL_WINDOW'
  | 'ARCHIVED_SEMESTER'
  | 'ARCHIVED_TP';

export interface NilaiEditPolicy {
  can_edit: boolean;
  mode: NilaiEditMode;
  reason: string;
  tahun_pelajaran_id: string;
  tahun_ajaran: string;
  semester_id: string | null;
  nama_semester: string | null;
  allow_remedial_window: boolean;
  remedial_window_start: string | null;
  remedial_window_end: string | null;
  remedial_only_incomplete: boolean;
  remedial_max_score_cap: number | null;
  kkm?: number;
}

/**
 * SSOT penentu izin edit form nilai berdasarkan status Tahun Pelajaran, Semester,
 * dan kebijakan Masa Perbaikan (Remedial Window) pada RaporSetting.
 */
export async function resolveNilaiEditPolicy(
  tenantId: string,
  tahunPelajaranId: string,
  semesterId?: string | null,
  kelasId?: string | null,
  mapelId?: string | null
): Promise<NilaiEditPolicy> {
  if (!tahunPelajaranId) {
    throw new Error('Parameter tahun_pelajaran_id wajib disertakan.');
  }

  const tp = await prisma.tahunPelajaran.findFirst({
    where: { id: tahunPelajaranId, tenant_id: tenantId },
    select: { id: true, tahun: true, is_active: true },
  });

  if (!tp) {
    throw new Error('Tahun Pelajaran tidak ditemukan pada data sekolah.');
  }

  let kkm: number | undefined;
  if (kelasId && mapelId) {
    const kelasRow = await prisma.kelas.findFirst({
      where: { id: kelasId, tenant_id: tenantId },
      select: { tingkat: true },
    });
    if (kelasRow?.tingkat) {
      const kkmRows = await KkmService.getAll(tenantId, {
        mapel_id: mapelId,
        tingkat: Number(kelasRow.tingkat),
      });
      kkm = kkmRows?.[0]?.kkm_nilai ?? 75;
    }
  }

  if (!tp.is_active) {
    // Cek apakah Waka Kurikulum membuka Masa Perbaikan Lintas Tahun Pelajaran pada RaporSetting slot Tapel ini
    const crossYearSetting = await prisma.raporSetting.findFirst({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: tahunPelajaranId,
        allow_remedial_window: true,
        ...(semesterId ? { OR: [{ semester_id: semesterId }, { allow_remedial_window: true }] } : {}),
      },
      orderBy: { updated_at: 'desc' },
      select: {
        allow_remedial_window: true,
        remedial_window_start: true,
        remedial_window_end: true,
        remedial_only_incomplete: true,
        remedial_max_score_cap: true,
      },
    });

    if (crossYearSetting?.allow_remedial_window) {
      const startStr = crossYearSetting.remedial_window_start
        ? new Date(crossYearSetting.remedial_window_start).toISOString().slice(0, 10)
        : null;
      const endStr = crossYearSetting.remedial_window_end
        ? new Date(crossYearSetting.remedial_window_end).toISOString().slice(0, 10)
        : null;
      const tz = await getTenantTimezone(tenantId);
      const todayStr = getTenantNowParts(tz).dateStr;
      const afterStart = !startStr || todayStr >= startStr;
      const beforeEnd = !endStr || todayStr <= endStr;

      if (afterStart && beforeEnd) {
        const semRow = semesterId
          ? await prisma.semester.findFirst({
              where: { id: semesterId, tenant_id: tenantId },
              select: { id: true, nama_semester: true },
            })
          : null;
        const rangeText =
          startStr && endStr ? ` (${startStr} s.d. ${endStr})` : endStr ? ` (s.d. ${endStr})` : '';
        return {
          can_edit: true,
          mode: 'REMEDIAL_WINDOW',
          reason: `Masa Perbaikan Lintas Tahun Pelajaran ${tp.tahun}${semRow ? ` (${semRow.nama_semester})` : ''} sedang aktif${rangeText}.`,
          tahun_pelajaran_id: tp.id,
          tahun_ajaran: tp.tahun,
          semester_id: semRow?.id || semesterId || null,
          nama_semester: semRow?.nama_semester || null,
          allow_remedial_window: true,
          remedial_window_start: startStr,
          remedial_window_end: endStr,
          remedial_only_incomplete: crossYearSetting.remedial_only_incomplete !== false,
          remedial_max_score_cap:
            crossYearSetting.remedial_max_score_cap !== undefined &&
            crossYearSetting.remedial_max_score_cap !== null
              ? Number(crossYearSetting.remedial_max_score_cap)
              : null,
          kkm,
        };
      }
    }

    return {
      can_edit: false,
      mode: 'ARCHIVED_TP',
      reason: `Tahun Pelajaran ${tp.tahun} telah ditutup (Arsip/Non-Aktif). Pengisian atau pengubahan nilai dikunci secara permanen untuk menjaga integritas data akademik sekolah.`,
      tahun_pelajaran_id: tp.id,
      tahun_ajaran: tp.tahun,
      semester_id: semesterId || null,
      nama_semester: null,
      allow_remedial_window: Boolean(crossYearSetting?.allow_remedial_window),
      remedial_window_start: crossYearSetting?.remedial_window_start
        ? new Date(crossYearSetting.remedial_window_start).toISOString().slice(0, 10)
        : null,
      remedial_window_end: crossYearSetting?.remedial_window_end
        ? new Date(crossYearSetting.remedial_window_end).toISOString().slice(0, 10)
        : null,
      remedial_only_incomplete: crossYearSetting?.remedial_only_incomplete !== false,
      remedial_max_score_cap:
        crossYearSetting?.remedial_max_score_cap !== undefined &&
        crossYearSetting?.remedial_max_score_cap !== null
          ? Number(crossYearSetting.remedial_max_score_cap)
          : null,
      kkm,
    };
  }

  if (!semesterId) {
    return {
      can_edit: true,
      mode: 'ACTIVE_SEMESTER',
      reason: '',
      tahun_pelajaran_id: tp.id,
      tahun_ajaran: tp.tahun,
      semester_id: null,
      nama_semester: null,
      allow_remedial_window: false,
      remedial_window_start: null,
      remedial_window_end: null,
      remedial_only_incomplete: true,
      remedial_max_score_cap: null,
      kkm,
    };
  }

  const sem = await prisma.semester.findFirst({
    where: { id: semesterId, tenant_id: tenantId, tahun_pelajaran_id: tahunPelajaranId },
    select: { id: true, nama_semester: true, is_active: true },
  });

  if (!sem || sem.is_active) {
    return {
      can_edit: true,
      mode: 'ACTIVE_SEMESTER',
      reason: '',
      tahun_pelajaran_id: tp.id,
      tahun_ajaran: tp.tahun,
      semester_id: sem?.id || semesterId,
      nama_semester: sem?.nama_semester || null,
      allow_remedial_window: false,
      remedial_window_start: null,
      remedial_window_end: null,
      remedial_only_incomplete: true,
      remedial_max_score_cap: null,
      kkm,
    };
  }

  // Semester non-aktif di dalam Tahun Pelajaran yang masih aktif -> cek kebijakan Masa Perbaikan
  const raporSetting = await prisma.raporSetting.findFirst({
    where: {
      tenant_id: tenantId,
      tahun_pelajaran_id: tahunPelajaranId,
      OR: [{ semester_id: semesterId }, { allow_remedial_window: true }],
    },
    orderBy: { updated_at: 'desc' },
    select: {
      allow_remedial_window: true,
      remedial_window_start: true,
      remedial_window_end: true,
      remedial_only_incomplete: true,
      remedial_max_score_cap: true,
    },
  });

  const startStr = raporSetting?.remedial_window_start
    ? new Date(raporSetting.remedial_window_start).toISOString().slice(0, 10)
    : null;
  const endStr = raporSetting?.remedial_window_end
    ? new Date(raporSetting.remedial_window_end).toISOString().slice(0, 10)
    : null;
  const onlyIncomplete = raporSetting?.remedial_only_incomplete !== false;
  const maxScoreCap =
    raporSetting?.remedial_max_score_cap !== undefined && raporSetting?.remedial_max_score_cap !== null
      ? Number(raporSetting.remedial_max_score_cap)
      : null;

  if (raporSetting?.allow_remedial_window) {
    const tz = await getTenantTimezone(tenantId);
    const todayStr = getTenantNowParts(tz).dateStr;
    const afterStart = !startStr || todayStr >= startStr;
    const beforeEnd = !endStr || todayStr <= endStr;

    if (afterStart && beforeEnd) {
      const rangeText =
        startStr && endStr
          ? ` (${startStr} s.d. ${endStr})`
          : endStr
          ? ` (s.d. ${endStr})`
          : '';
      return {
        can_edit: true,
        mode: 'REMEDIAL_WINDOW',
        reason: `Masa Perbaikan Semester ${sem.nama_semester} sedang aktif${rangeText}.`,
        tahun_pelajaran_id: tp.id,
        tahun_ajaran: tp.tahun,
        semester_id: sem.id,
        nama_semester: sem.nama_semester,
        allow_remedial_window: true,
        remedial_window_start: startStr,
        remedial_window_end: endStr,
        remedial_only_incomplete: onlyIncomplete,
        remedial_max_score_cap: maxScoreCap,
        kkm,
      };
    }

    return {
      can_edit: false,
      mode: 'ARCHIVED_SEMESTER',
      reason: `Semester ${sem.nama_semester} berstatus Non-Aktif dan jadwal Masa Perbaikan (${startStr || '-'} s.d. ${endStr || '-'}) sudah berakhir atau belum dimulai.`,
      tahun_pelajaran_id: tp.id,
      tahun_ajaran: tp.tahun,
      semester_id: sem.id,
      nama_semester: sem.nama_semester,
      allow_remedial_window: true,
      remedial_window_start: startStr,
      remedial_window_end: endStr,
      remedial_only_incomplete: onlyIncomplete,
      remedial_max_score_cap: maxScoreCap,
      kkm,
    };
  }

  return {
    can_edit: false,
    mode: 'ARCHIVED_SEMESTER',
    reason: `Semester ${sem.nama_semester} pada Tahun Pelajaran ${tp.tahun} berstatus Non-Aktif. Pengisian nilai hanya diizinkan pada semester yang aktif (kecuali Masa Perbaikan dibuka oleh Waka Kurikulum).`,
    tahun_pelajaran_id: tp.id,
    tahun_ajaran: tp.tahun,
    semester_id: sem.id,
    nama_semester: sem.nama_semester,
    allow_remedial_window: false,
    remedial_window_start: startStr,
    remedial_window_end: endStr,
    remedial_only_incomplete: onlyIncomplete,
    remedial_max_score_cap: maxScoreCap,
    kkm,
  };
}

function normalizeComparableVal(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') {
    return Number.isNaN(v) ? null : String(Number(v.toFixed(2)));
  }
  const s = String(v).trim();
  return s === '' ? null : s;
}

const TRACKED_NILAI_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'sumatif_1', label: 'sumatif_1' },
  { key: 'sumatif_2', label: 'sumatif_2' },
  { key: 'sumatif_3', label: 'sumatif_3' },
  { key: 'sumatif_4', label: 'sumatif_4' },
  { key: 'sumatif_5', label: 'sumatif_5' },
  { key: 'sumatif_6', label: 'sumatif_6' },
  { key: 'nilai_akhir_sumatif', label: 'nilai_akhir_sumatif' },
  { key: 'nilai_rapor_final', label: 'nilai_rapor_final' },
  { key: 'capaian_kompetensi', label: 'capaian_kompetensi' },
];

export async function recordNilaiChangeLogs(params: {
  tenantId: string;
  tahunPelajaranId: string;
  semesterId: string;
  kelasId?: string | null;
  mapelId: string;
  jenisPerubahan: 'REGULER' | 'REMEDIAL_PASCA_SEMESTER' | 'REVISI_PASCA_KUNCI';
  alasan?: string | null;
  actor?: { id?: string | null; name?: string | null; role?: string | null };
  diffs: Array<{
    siswaId: string;
    before: Record<string, any> | null | undefined;
    after: Record<string, any>;
    fields?: string[];
  }>;
}) {
  const rows: Array<{
    tenant_id: string;
    tahun_pelajaran_id: string;
    semester_id: string;
    kelas_id: string | null;
    mapel_id: string;
    siswa_id: string;
    komponen: string;
    nilai_lama: string | null;
    nilai_baru: string | null;
    jenis_perubahan: string;
    alasan: string | null;
    changed_by_id: string | null;
    changed_by_name: string | null;
    changed_by_role: string | null;
  }> = [];

  for (const item of params.diffs) {
    const targetFields = item.fields
      ? TRACKED_NILAI_FIELDS.filter((f) => item.fields!.includes(f.key))
      : TRACKED_NILAI_FIELDS;

    for (const field of targetFields) {
      const oldVal = normalizeComparableVal(item.before?.[field.key]);
      const newVal = normalizeComparableVal(item.after?.[field.key]);
      if (oldVal === newVal) continue;

      rows.push({
        tenant_id: params.tenantId,
        tahun_pelajaran_id: params.tahunPelajaranId,
        semester_id: params.semesterId,
        kelas_id: params.kelasId || null,
        mapel_id: params.mapelId,
        siswa_id: item.siswaId,
        komponen: field.label,
        nilai_lama: oldVal,
        nilai_baru: newVal,
        jenis_perubahan: params.jenisPerubahan,
        alasan: params.alasan ? String(params.alasan).trim() : null,
        changed_by_id: params.actor?.id || null,
        changed_by_name: params.actor?.name || null,
        changed_by_role: params.actor?.role || null,
      });
    }
  }

  if (rows.length > 0) {
    await prisma.nilaiChangeLog.createMany({ data: rows });
  }
  return rows.length;
}
