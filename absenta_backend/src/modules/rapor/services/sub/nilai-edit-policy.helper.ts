import { prisma } from '@/utils/prisma';
import { getTenantNowParts, getTenantTimezone } from '@/utils/timezone.utils';
import { KkmService } from '@/modules/kurikulum/services/kkm.service';
import { whatsappService } from '@/modules/whatsapp/services/whatsapp.service';
import { appLogger } from '@/utils/app-logger';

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
    // Cek batas maksimal 3 angkatan ke bawah (atau 6 angkatan untuk SD) dari Tapel aktif
    const [activeTpForSpan, sekolahInfo] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun: true },
      }),
      prisma.sekolah.findFirst({
        where: { tenant_id: tenantId },
        select: { jenjang: true },
      }),
    ]);

    const parseStartYear = (t?: string | null) => {
      const m = String(t || '').match(/^(\d{4})/);
      return m ? parseInt(m[1], 10) : null;
    };
    const activeStartYear = parseStartYear(activeTpForSpan?.tahun);
    const targetStartYear = parseStartYear(tp.tahun);
    const jenjangUpper = String(sekolahInfo?.jenjang || '').toUpperCase();
    const maxBackYears = jenjangUpper === 'SD' || jenjangUpper === 'MI' ? 5 : 2;
    const isWithinActiveCohortSpan =
      activeStartYear === null ||
      targetStartYear === null ||
      activeStartYear - targetStartYear <= maxBackYears;

    if (!isWithinActiveCohortSpan) {
      return {
        can_edit: false,
        mode: 'ARCHIVED_TP',
        reason: `Tahun Pelajaran ${tp.tahun} berada di luar jangkauan ${maxBackYears + 1} angkatan aktif (sudah berstatus arsip alumni) dan dikunci permanen.`,
        tahun_pelajaran_id: tp.id,
        tahun_ajaran: tp.tahun,
        semester_id: semesterId || null,
        nama_semester: null,
        allow_remedial_window: false,
        remedial_window_start: null,
        remedial_window_end: null,
        remedial_only_incomplete: true,
        remedial_max_score_cap: null,
        kkm,
      };
    }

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
  { key: 'nilai', label: 'nilai' },
];

export const SUMATIF_TRACKED_FIELDS = [
  'sumatif_1',
  'sumatif_2',
  'sumatif_3',
  'sumatif_4',
  'sumatif_5',
  'sumatif_6',
  'nilai_akhir_sumatif',
  'nilai_rapor_final',
  'capaian_kompetensi',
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
  skipWaNotify?: boolean;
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
    if (!params.skipWaNotify) {
      void notifySubjectTeachersOnNilaiChange({
        tenantId: params.tenantId,
        tahunPelajaranId: params.tahunPelajaranId,
        semesterId: params.semesterId,
        kelasId: params.kelasId || null,
        mapelId: params.mapelId,
        jenisPerubahan: params.jenisPerubahan,
        alasan: params.alasan || null,
        actor: params.actor,
        rows,
      }).catch((err) => {
        appLogger.warn({ err }, '[NilaiChangeAuditWA] Gagal mengirim notifikasi WA perubahan nilai');
      });
    }
  }
  return rows.length;
}

const KOMPONEN_WA_LABELS: Record<string, string> = {
  sumatif_1: 'Sumatif 1',
  sumatif_2: 'Sumatif 2',
  sumatif_3: 'Sumatif 3',
  sumatif_4: 'Sumatif 4',
  sumatif_5: 'Sumatif 5',
  sumatif_6: 'Sumatif 6',
  nilai_akhir_sumatif: 'Nilai Akhir',
  nilai_rapor_final: 'Nilai Rapor',
  capaian_kompetensi: 'Deskripsi CP',
  nilai: 'Nilai',
};

export async function notifySubjectTeachersOnNilaiChange(params: {
  tenantId: string;
  tahunPelajaranId: string;
  semesterId: string;
  kelasId: string | null;
  mapelId: string;
  jenisPerubahan: 'REGULER' | 'REMEDIAL_PASCA_SEMESTER' | 'REVISI_PASCA_KUNCI';
  alasan: string | null;
  actor?: { id?: string | null; name?: string | null; role?: string | null };
  rows: Array<{
    siswa_id: string;
    komponen: string;
    nilai_lama: string | null;
    nilai_baru: string | null;
  }>;
}) {
  // 1. Cari Guru Pengampu dari JadwalKBM, UnitPengajaran, atau GuruMapel
  const [jadwalRows, unitRows] = await Promise.all([
    prisma.jadwalKBM.findMany({
      where: {
        tenant_id: params.tenantId,
        tahun_pelajaran_id: params.tahunPelajaranId,
        mapel_id: params.mapelId,
        ...(params.kelasId ? { kelas_id: params.kelasId } : {}),
      },
      select: { guru_id: true, guru_pelaksana_id: true, semester_id: true },
    }),
    prisma.unitPengajaran.findMany({
      where: {
        tenant_id: params.tenantId,
        tahun_pelajaran_id: params.tahunPelajaranId,
        semester_id: params.semesterId,
        mapel_id: params.mapelId,
        ...(params.kelasId ? { kelas_id: params.kelasId } : {}),
        is_active: true,
      },
      select: { guru_id: true },
    }),
  ]);

  const guruIdSet = new Set<string>();
  const semMatchedJadwal = jadwalRows.filter((j) => j.semester_id === params.semesterId);
  const targetJadwal = semMatchedJadwal.length > 0 ? semMatchedJadwal : jadwalRows;
  targetJadwal.forEach((j) => {
    if (j.guru_id) guruIdSet.add(j.guru_id);
    if (j.guru_pelaksana_id) guruIdSet.add(j.guru_pelaksana_id);
  });
  unitRows.forEach((u) => {
    if (u.guru_id) guruIdSet.add(u.guru_id);
  });

  if (guruIdSet.size === 0) {
    const gmRows = await prisma.guruMapel.findMany({
      where: {
        tenant_id: params.tenantId,
        tahun_pelajaran_id: params.tahunPelajaranId,
        mapel_id: params.mapelId,
      },
      select: { guru_id: true },
    });
    gmRows.forEach((gm) => {
      if (gm.guru_id) guruIdSet.add(gm.guru_id);
    });
  }

  let recipients: Array<{ id: string; user_id: string | null; nama_guru: string; no_hp: string }> = [];
  let isKurikulumFallback = false;

  if (guruIdSet.size > 0) {
    const gurus = await prisma.guru.findMany({
      where: {
        tenant_id: params.tenantId,
        id: { in: [...guruIdSet] },
      },
      select: {
        id: true,
        user_id: true,
        nama_guru: true,
        no_hp: true,
        User: { select: { no_hp: true } },
      },
    });

    // Jangan kirim WA ke diri sendiri jika guru pengampu sendiri yang menginput
    recipients = gurus
      .map((g) => ({
        id: g.id,
        user_id: g.user_id,
        nama_guru: g.nama_guru,
        no_hp: String(g.no_hp || g.User?.no_hp || '').trim(),
      }))
      .filter(
        (g) =>
          g.no_hp.length >= 8 &&
          (!params.actor?.id || g.user_id !== params.actor.id)
      );
  } else {
    // Fallback untuk data tahun lampau/backfill tanpa JadwalKBM/UnitPengajaran/GuruMapel -> kirim ke Waka Kurikulum aktif (scoped ke Tapel aktif)
    isKurikulumFallback = true;
    const activeTp = await prisma.tahunPelajaran.findFirst({
      where: { tenant_id: params.tenantId, is_active: true },
      select: { id: true },
    });
    const [kurikulumAssignments, kurikulumRoleUsers] = await Promise.all([
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: params.tenantId,
          is_active: true,
          Position: { code: 'KURIKULUM' },
          ...(activeTp?.id
            ? { OR: [{ tahun_pelajaran_id: activeTp.id }, { tahun_pelajaran_id: null }] }
            : {}),
        },
        select: {
          is_leader: true,
          User: {
            select: {
              id: true,
              full_name: true,
              no_hp: true,
              Guru: { select: { nama_guru: true, no_hp: true } },
            },
          },
        },
      }),
      prisma.user.findMany({
        where: {
          tenant_id: params.tenantId,
          status: 'ACTIVE',
          Role: { name: 'KURIKULUM' },
        },
        select: {
          id: true,
          full_name: true,
          no_hp: true,
          Guru: { select: { nama_guru: true, no_hp: true } },
        },
      }),
    ]);

    const leaderUsers = kurikulumAssignments.filter((a) => a.is_leader).map((a) => a.User);
    const nonLeaderUsers = [
      ...kurikulumAssignments.filter((a) => !a.is_leader).map((a) => a.User),
      ...kurikulumRoleUsers,
    ];

    const collectRecipients = (users: typeof leaderUsers) => {
      const seen = new Set<string>();
      const out: typeof recipients = [];
      for (const u of users) {
        if (!u || seen.has(u.id)) continue;
        if (params.actor?.id && u.id === params.actor.id) continue;
        seen.add(u.id);
        const phone = u.Guru?.no_hp || u.no_hp;
        if (phone && String(phone).trim().length >= 8) {
          out.push({
            id: u.id,
            user_id: u.id,
            nama_guru: u.Guru?.nama_guru || u.full_name || 'Waka Kurikulum',
            no_hp: phone,
          });
        }
      }
      return out;
    };

    // Prioritaskan Waka (is_leader: true); fallback ke anggota KURIKULUM lain jika belum ada leader ber-HP
    recipients = collectRecipients(leaderUsers);
    if (recipients.length === 0) {
      recipients = collectRecipients(nonLeaderUsers);
    }
  }

  if (recipients.length === 0) {
    appLogger.info(
      {
        tenantId: params.tenantId,
        mapelId: params.mapelId,
        kelasId: params.kelasId,
        guruIdCount: guruIdSet.size,
        isKurikulumFallback,
        actorId: params.actor?.id || null,
      },
      '[NilaiChangeAuditWA] Tidak ada penerima WA yang memenuhi syarat (nomor HP kosong atau diubah oleh pengampu sendiri)'
    );
    return;
  }

  // 2. Lengkapi metadata pengubah, mapel, kelas, periode, dan siswa
  const uniqueSiswaIds = [...new Set(params.rows.map((r) => r.siswa_id))];
  const [actorUser, mapel, kelas, tp, sem, siswaList, tz] = await Promise.all([
    params.actor?.id
      ? prisma.user.findUnique({
          where: { id: params.actor.id },
          select: { full_name: true, Role: { select: { name: true } } },
        })
      : Promise.resolve(null),
    prisma.mapel.findUnique({ where: { id: params.mapelId }, select: { nama_mapel: true } }),
    params.kelasId
      ? prisma.kelas.findUnique({ where: { id: params.kelasId }, select: { nama_kelas: true } })
      : Promise.resolve(null),
    prisma.tahunPelajaran.findUnique({ where: { id: params.tahunPelajaranId }, select: { tahun: true } }),
    prisma.semester.findUnique({ where: { id: params.semesterId }, select: { nama_semester: true } }),
    prisma.siswa.findMany({
      where: { id: { in: uniqueSiswaIds } },
      select: { id: true, nama_siswa: true, nis: true },
    }),
    getTenantTimezone(params.tenantId),
  ]);

  const actorName = params.actor?.name || actorUser?.full_name || 'Pengguna Sistem';
  const actorRole = params.actor?.role || actorUser?.Role?.name || '-';
  const siswaMap = new Map(siswaList.map((s) => [s.id, s]));

  const jenisLabel =
    params.jenisPerubahan === 'REMEDIAL_PASCA_SEMESTER'
      ? 'Perbaikan Pasca-Semester'
      : params.jenisPerubahan === 'REVISI_PASCA_KUNCI'
      ? 'Revisi Pasca-Kunci'
      : 'Perubahan Reguler';

  const nowParts = getTenantNowParts(tz);
  const timeStr = new Date().toLocaleTimeString('id-ID', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
  });
  const maxLines = 10;
  const detailLines = params.rows.slice(0, maxLines).map((r, idx) => {
    const s = siswaMap.get(r.siswa_id);
    const sName = s?.nama_siswa || 'Siswa';
    const komp = KOMPONEN_WA_LABELS[r.komponen] || r.komponen;
    const oldTxt = r.nilai_lama ?? 'Kosong';
    const newTxt = r.nilai_baru ?? 'Kosong';
    return `${idx + 1}. ${sName} (${komp}): *${oldTxt}* → *${newTxt}*`;
  });

  if (params.rows.length > maxLines) {
    detailLines.push(`...dan ${params.rows.length - maxLines} perubahan lainnya (cek menu Riwayat Perubahan di Form Nilai).`);
  }

  for (const guru of recipients) {
    const introLine = isKurikulumFallback
      ? `Terdapat perubahan data nilai pada mata pelajaran arsip/backfill (tanpa Jadwal KBM) yang diteruskan ke *Waka Kurikulum* sebagai pengawas akademik:`
      : `Terdapat perubahan data nilai pada mata pelajaran yang Anda ampu:`;
    const messageLines = [
      `*[ABSENTA - AUDIT PERUBAHAN NILAI]*`,
      `Yth. Bapak/Ibu *${guru.nama_guru}*,`,
      ``,
      introLine,
      `• *Mapel:* ${mapel?.nama_mapel || '-'}`,
      ...(kelas?.nama_kelas ? [`• *Kelas:* ${kelas.nama_kelas}`] : []),
      `• *Periode:* ${tp?.tahun || '-'} (${sem?.nama_semester || '-'})`,
      `• *Diubah Oleh:* ${actorName} (${actorRole})`,
      `• *Jenis:* ${jenisLabel}`,
      ...(params.alasan ? [`• *Alasan:* ${params.alasan}`] : []),
      `• *Waktu:* ${nowParts.dateStr} ${timeStr} ${nowParts.tzLabel}`,
      ``,
      `*Rincian Perubahan (${uniqueSiswaIds.length} siswa):*`,
      ...detailLines,
      ``,
      `_Pesan ini dikirim otomatis sebagai bentuk transparansi & jejak audit akademik sekolah._`,
    ];

    try {
      const sentOk = await whatsappService.sendTextMessage(params.tenantId, guru.no_hp!, messageLines.join('\n'));
      appLogger.info(
        {
          tenantId: params.tenantId,
          guruId: guru.id,
          recipientName: guru.nama_guru,
          isKurikulumFallback,
          sentOk,
        },
        '[NilaiChangeAuditWA] Hasil pengiriman notifikasi WA perubahan nilai'
      );
    } catch (sendErr) {
      appLogger.warn(
        { err: sendErr, guruId: guru.id },
        '[NilaiChangeAuditWA] Gagal mengirim WA ke guru pengampu'
      );
    }
  }
}
