import { Prisma } from '@prisma/client';
import { prisma } from '@/utils/prisma';
import { formatMapelUnitLabel } from '@/utils/mapel-unit-label.utils';

export type KbmAnomalyType = 'MASS_ALPA' | 'EMPTY_STUDENT_LOG' | 'CROSS_CHECK_CONFLICT';
export type KbmAnomalyScope = '7d' | '14d' | '30d' | 'semester' | 'year' | 'custom';

export interface KbmAttendanceAnomalyItem {
  sesi_id: string;
  tanggal: string;
  local_date: string;
  waktu_mulai: string | null;
  slot_kbm: number | null;
  kelas_id: string;
  kelas_nama: string;
  mapel_id: string | null;
  mapel_label: string;
  guru_id: string | null;
  guru_nama: string;
  anomaly_type: KbmAnomalyType;
  total_siswa: number;
  hadir_siswa: number;
  alpa_siswa: number;
  izin_sakit_dispen_siswa: number;
  alpa_pct: number;
  same_day_gate_hadir: number;
  same_day_other_kbm_hadir: number;
  same_day_present_pct: number;
  reason_short: string;
  reason_detail: string;
}

export interface KbmAttendanceAnomalySummary {
  total: number;
  mass_alpa: number;
  empty_student_log: number;
  cross_check_conflict: number;
  days_back: number;
  scope: KbmAnomalyScope;
  period_label: string;
}

export interface KbmAttendanceAnomalyResult {
  summary: KbmAttendanceAnomalySummary;
  items: KbmAttendanceAnomalyItem[];
}

export interface DetectKbmAnomalyOptions {
  guruId?: string;
  kelasId?: string;
  allowedKelasIds?: string[];
  scope?: KbmAnomalyScope;
  semesterId?: string;
  tahunPelajaranId?: string;
  daysBack?: number;
  limit?: number;
  timeZone?: string;
}

function buildEmptyAnomalyResult(
  daysBack: number,
  scope: KbmAnomalyScope,
  periodLabel: string
): KbmAttendanceAnomalyResult {
  return {
    summary: {
      total: 0,
      mass_alpa: 0,
      empty_student_log: 0,
      cross_check_conflict: 0,
      days_back: daysBack,
      scope,
      period_label: periodLabel,
    },
    items: [],
  };
}

interface CandidateRow {
  sesi_id: string;
  tanggal: Date;
  local_date: string;
  waktu_mulai: Date | null;
  slot_kbm: number | null;
  kelas_id: string;
  kelas_nama: string | null;
  mapel_id: string | null;
  nama_mapel: string | null;
  nama_unit: string | null;
  guru_id: string | null;
  guru_nama: string | null;
  total_siswa: number;
  hadir_siswa: number;
  alpa_siswa: number;
  izin_sakit_dispen_siswa: number;
}

interface GatePresenceRow {
  kelas_id: string;
  local_date: string;
  hadir_count: number;
}

interface OtherKbmPresenceRow {
  sesi_id: string;
  hadir_count: number;
}

/**
 * SSOT Engine Pendeteksi Anomali Presensi Siswa Sesi KBM.
 * Mendeteksi sesi KBM selesai di mana guru membuka/hadir sesi,
 * namun siswa terlewat diabsensi (0 log siswa, Alpa massal >= 80%,
 * atau bentrok dengan kehadiran siswa di gerbang / KBM lain hari yang sama).
 */
export class KbmAttendanceAnomalyService {
  static async detectAnomalies(
    tenantId: string,
    options: DetectKbmAnomalyOptions = {}
  ): Promise<KbmAttendanceAnomalyResult> {
    const rawDaysBack = Number(options.daysBack ?? 14) || 14;
    const requestedScope = options.scope;
    const scope: KbmAnomalyScope =
      requestedScope === 'semester' ||
      requestedScope === 'year' ||
      requestedScope === '7d' ||
      requestedScope === '14d' ||
      requestedScope === '30d'
        ? requestedScope
        : rawDaysBack >= 360
        ? 'year'
        : rawDaysBack >= 150
        ? 'semester'
        : rawDaysBack === 7
        ? '7d'
        : rawDaysBack === 30
        ? '30d'
        : rawDaysBack === 14
        ? '14d'
        : 'custom';

    const daysBack =
      scope === '7d'
        ? 7
        : scope === '14d'
        ? 14
        : scope === '30d'
        ? 30
        : scope === 'semester'
        ? 180
        : scope === 'year'
        ? 365
        : Math.min(Math.max(rawDaysBack, 1), 400);

    const limit = Math.min(Math.max(Number(options.limit ?? 50) || 50, 1), 500);
    const tz = options.timeZone || 'Asia/Jakarta';
    const candidateLimit = Math.min(limit * 2, 800);

    let dateOrPeriodFilter = Prisma.sql`AND s.tanggal >= NOW() - (${daysBack} * INTERVAL '1 day')`;
    let periodLabel = `${daysBack} Hari Terakhir`;

    if (scope === 'semester') {
      const targetSemester = options.semesterId
        ? await prisma.semester.findFirst({
            where: { id: options.semesterId, tenant_id: tenantId },
            include: { TahunPelajaran: { select: { tahun: true } } },
          })
        : (await prisma.semester.findFirst({
            where: { tenant_id: tenantId, is_active: true },
            include: { TahunPelajaran: { select: { tahun: true } } },
          })) ||
          (await prisma.semester.findFirst({
            where: { tenant_id: tenantId },
            orderBy: { created_at: 'desc' },
            include: { TahunPelajaran: { select: { tahun: true } } },
          }));

      if (targetSemester) {
        dateOrPeriodFilter = Prisma.sql`AND s.semester_id = ${targetSemester.id}`;
        const tpText = targetSemester.TahunPelajaran?.tahun ? ` ${targetSemester.TahunPelajaran.tahun}` : '';
        periodLabel = `Semester ${targetSemester.nama_semester}${tpText}`;
      } else {
        dateOrPeriodFilter = Prisma.sql`AND s.tanggal >= NOW() - (180 * INTERVAL '1 day')`;
        periodLabel = '180 Hari Terakhir (1 Semester)';
      }
    } else if (scope === 'year') {
      const targetTp = options.tahunPelajaranId
        ? await prisma.tahunPelajaran.findFirst({
            where: { id: options.tahunPelajaranId, tenant_id: tenantId },
          })
        : (await prisma.tahunPelajaran.findFirst({
            where: { tenant_id: tenantId, is_active: true },
          })) ||
          (await prisma.tahunPelajaran.findFirst({
            where: { tenant_id: tenantId },
            orderBy: { tahun: 'desc' },
          }));

      if (targetTp) {
        dateOrPeriodFilter = Prisma.sql`AND s.tahun_pelajaran_id = ${targetTp.id}`;
        periodLabel = `Tahun Pelajaran ${targetTp.tahun}`;
      } else {
        dateOrPeriodFilter = Prisma.sql`AND s.tanggal >= NOW() - (365 * INTERVAL '1 day')`;
        periodLabel = '365 Hari Terakhir (1 Tahun)';
      }
    }

    if (Array.isArray(options.allowedKelasIds)) {
      if (options.allowedKelasIds.length === 0) {
        return buildEmptyAnomalyResult(daysBack, scope, periodLabel);
      }
      if (options.kelasId && !options.allowedKelasIds.includes(options.kelasId)) {
        return buildEmptyAnomalyResult(daysBack, scope, periodLabel);
      }
    }

    const guruFilter = options.guruId
      ? Prisma.sql`AND (s.guru_id = ${options.guruId} OR s.guru_pelaksana_id = ${options.guruId} OR u.guru_id = ${options.guruId})`
      : Prisma.empty;
    const kelasFilter = options.kelasId
      ? Prisma.sql`AND s.kelas_id = ${options.kelasId}`
      : options.allowedKelasIds && options.allowedKelasIds.length > 0
      ? Prisma.sql`AND s.kelas_id IN (${Prisma.join(options.allowedKelasIds)})`
      : Prisma.empty;

    const candidates = await prisma.$queryRaw<CandidateRow[]>`
      SELECT
        s.id AS sesi_id,
        s.tanggal,
        TO_CHAR(s.tanggal AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS local_date,
        s.waktu_mulai,
        s.slot_kbm,
        s.kelas_id,
        k.nama_kelas AS kelas_nama,
        s.mapel_id,
        m.nama_mapel,
        u.nama_unit,
        COALESCE(s.guru_pelaksana_id, s.guru_id, u.guru_id) AS guru_id,
        g.nama_guru AS guru_nama,
        COUNT(DISTINCT a.siswa_akademik_id)::int AS total_siswa,
        COUNT(DISTINCT CASE WHEN a.status IN ('HADIR', 'TERLAMBAT', 'TELAT') THEN a.siswa_akademik_id END)::int AS hadir_siswa,
        COUNT(DISTINCT CASE WHEN a.status = 'ALPA' THEN a.siswa_akademik_id END)::int AS alpa_siswa,
        COUNT(DISTINCT CASE WHEN a.status IN ('IZIN', 'SAKIT', 'DISPEN') THEN a.siswa_akademik_id END)::int AS izin_sakit_dispen_siswa
      FROM "SesiAbsensi" s
      LEFT JOIN "Kelas" k ON k.id = s.kelas_id AND k.tenant_id = s.tenant_id
      LEFT JOIN "Mapel" m ON m.id = s.mapel_id AND m.tenant_id = s.tenant_id
      LEFT JOIN "UnitPengajaran" u ON u.id = s.unit_pengajaran_id AND u.tenant_id = s.tenant_id
      LEFT JOIN "Guru" g ON g.id = COALESCE(s.guru_pelaksana_id, s.guru_id, u.guru_id) AND g.tenant_id = s.tenant_id
      LEFT JOIN "AbsenSiswa" a ON a.sesi_id = s.id AND a.tenant_id = s.tenant_id
      WHERE s.tenant_id = ${tenantId}
        AND s.jenis_kegiatan = 'KBM'
        AND s.status = 'SELESAI'
        ${dateOrPeriodFilter}
        ${guruFilter}
        ${kelasFilter}
        AND (
          EXISTS (
            SELECT 1 FROM "AbsenGuru" ag
            WHERE ag.tenant_id = s.tenant_id
              AND ag.sesi_id = s.id
              AND ag.status IN ('HADIR', 'TERLAMBAT', 'TELAT')
          )
          OR (
            (
              s.sumber_sesi = 'MANUAL'
              OR COALESCE(s.keterangan, '') LIKE '[DIBUKA_GURU]%'
              OR s.foto_kegiatan IS NOT NULL
              OR EXISTS (
                SELECT 1 FROM "ProgresMateri" pm
                WHERE pm.tenant_id = s.tenant_id
                  AND pm.sesi_id = s.id
              )
            )
            AND COALESCE(s.keterangan, '') NOT LIKE '[DIBUKA_PETUGAS_KELAS]%'
            AND COALESCE(s.keterangan, '') NOT LIKE '[BACKFILL%'
            AND NOT EXISTS (
              SELECT 1 FROM "AbsenGuru" ag2
              WHERE ag2.tenant_id = s.tenant_id
                AND ag2.sesi_id = s.id
                AND ag2.status IN ('ALPA', 'IZIN', 'SAKIT', 'CUTI')
            )
          )
        )
      GROUP BY
        s.id, s.tanggal, s.waktu_mulai, s.slot_kbm, s.kelas_id,
        k.nama_kelas, s.mapel_id, m.nama_mapel, u.nama_unit,
        COALESCE(s.guru_pelaksana_id, s.guru_id, u.guru_id), g.nama_guru
      HAVING
        COUNT(DISTINCT a.siswa_akademik_id) = 0
        OR (
          COUNT(DISTINCT a.siswa_akademik_id) >= 5
          AND (
            COUNT(DISTINCT CASE WHEN a.status = 'ALPA' THEN a.siswa_akademik_id END)::float
            / NULLIF(COUNT(DISTINCT a.siswa_akademik_id), 0)
          ) >= 0.70
        )
      ORDER BY s.tanggal DESC, s.waktu_mulai DESC
      LIMIT ${candidateLimit}
    `;

    if (!candidates || candidates.length === 0) {
      return buildEmptyAnomalyResult(daysBack, scope, periodLabel);
    }

    const uniqueKelasIds = Array.from(new Set(candidates.map(c => c.kelas_id).filter(Boolean)));
    const uniqueDates = Array.from(new Set(candidates.map(c => c.local_date).filter(Boolean)));
    const candidateSesiIds = candidates.map(c => c.sesi_id);

    const [gateRows, otherKbmRows] = await Promise.all([
      prisma.$queryRaw<GatePresenceRow[]>`
        SELECT
          COALESCE(sa.kelas_id, ags.kelas_id_snapshot) AS kelas_id,
          TO_CHAR(sg.tanggal AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS local_date,
          COUNT(DISTINCT ags.siswa_id)::int AS hadir_count
        FROM "AbsenGerbangSiswa" ags
        INNER JOIN "SesiGerbang" sg
          ON sg.id = ags.sesi_gerbang_id AND sg.tenant_id = ags.tenant_id
        LEFT JOIN "SiswaAkademik" sa
          ON sa.siswa_id = ags.siswa_id AND sa.tenant_id = ags.tenant_id
        WHERE ags.tenant_id = ${tenantId}
          AND ags.status IN ('HADIR', 'TERLAMBAT', 'TELAT')
          AND COALESCE(sa.kelas_id, ags.kelas_id_snapshot) IN (${Prisma.join(uniqueKelasIds)})
          AND TO_CHAR(sg.tanggal AT TIME ZONE ${tz}, 'YYYY-MM-DD') IN (${Prisma.join(uniqueDates)})
        GROUP BY COALESCE(sa.kelas_id, ags.kelas_id_snapshot), TO_CHAR(sg.tanggal AT TIME ZONE ${tz}, 'YYYY-MM-DD')
      `,
      prisma.$queryRaw<OtherKbmPresenceRow[]>`
        SELECT
          c_sesi.id AS sesi_id,
          COUNT(DISTINCT a2.siswa_akademik_id)::int AS hadir_count
        FROM "SesiAbsensi" c_sesi
        INNER JOIN "SesiAbsensi" s2
          ON s2.tenant_id = c_sesi.tenant_id
          AND s2.kelas_id = c_sesi.kelas_id
          AND s2.jenis_kegiatan = 'KBM'
          AND s2.id <> c_sesi.id
          AND TO_CHAR(s2.tanggal AT TIME ZONE ${tz}, 'YYYY-MM-DD') = TO_CHAR(c_sesi.tanggal AT TIME ZONE ${tz}, 'YYYY-MM-DD')
        INNER JOIN "AbsenSiswa" a2
          ON a2.sesi_id = s2.id
          AND a2.tenant_id = s2.tenant_id
          AND a2.status IN ('HADIR', 'TERLAMBAT', 'TELAT')
        WHERE c_sesi.tenant_id = ${tenantId}
          AND c_sesi.id IN (${Prisma.join(candidateSesiIds)})
        GROUP BY c_sesi.id
      `,
    ]);

    const gateMap = new Map<string, number>();
    for (const r of gateRows) {
      if (r.kelas_id && r.local_date) {
        gateMap.set(`${r.kelas_id}:${r.local_date}`, Number(r.hadir_count || 0));
      }
    }

    const otherKbmMap = new Map<string, number>();
    for (const r of otherKbmRows) {
      otherKbmMap.set(r.sesi_id, Number(r.hadir_count || 0));
    }

    const items: KbmAttendanceAnomalyItem[] = [];
    let massAlpaCount = 0;
    let emptyLogCount = 0;
    let conflictCount = 0;

    for (const c of candidates) {
      const total = Number(c.total_siswa || 0);
      const hadir = Number(c.hadir_siswa || 0);
      const alpa = Number(c.alpa_siswa || 0);
      const izinSakitDispen = Number(c.izin_sakit_dispen_siswa || 0);
      const alpaPct = total > 0 ? Math.round((alpa / total) * 100) : 0;

      const gateHadir = gateMap.get(`${c.kelas_id}:${c.local_date}`) ?? 0;
      const otherKbmHadir = otherKbmMap.get(c.sesi_id) ?? 0;
      const maxSameDayPresent = Math.max(gateHadir, otherKbmHadir);
      const sameDayPresentPct = total > 0 ? Math.min(100, Math.round((maxSameDayPresent / total) * 100)) : 0;

      let anomalyType: KbmAnomalyType | null = null;
      let reasonShort = '';
      let reasonDetail = '';

      if (total === 0) {
        anomalyType = 'EMPTY_STUDENT_LOG';
        emptyLogCount++;
        reasonShort = '0 log absensi siswa tercatat';
        reasonDetail = 'Guru membuka/menghadiri sesi KBM, namun belum ada catatan presensi siswa sama sekali.';
      } else if (total >= 5 && alpaPct >= 70 && sameDayPresentPct >= 50) {
        anomalyType = 'CROSS_CHECK_CONFLICT';
        conflictCount++;
        const sourceHint = gateHadir >= otherKbmHadir
          ? `${gateHadir} siswa tercatat hadir di gerbang`
          : `${otherKbmHadir} siswa hadir di KBM lain`;
        reasonShort = `${alpa}/${total} Alpa (${alpaPct}%), padahal ${sourceHint}`;
        reasonDetail = `Tercatat ${alpa} dari ${total} siswa Alpa (${alpaPct}%), bertentangan dengan data hari yang sama (${sourceHint}). Kemungkinan presensi siswa terlewat diisi.`;
      } else if (total >= 5 && hadir === 0 && alpaPct >= 80) {
        anomalyType = 'MASS_ALPA';
        massAlpaCount++;
        reasonShort = `0 Hadir, ${alpa}/${total} siswa Alpa (${alpaPct}%)`;
        reasonDetail = `Seluruh kelas tercatat Alpa (${alpa}/${total} siswa, 0 Hadir) meskipun guru aktif mengajar di sesi ini.`;
      }

      if (!anomalyType) {
        continue;
      }

      const mapelLabel = formatMapelUnitLabel(c.nama_mapel, c.nama_unit, 'KBM');

      items.push({
        sesi_id: c.sesi_id,
        tanggal: c.tanggal instanceof Date ? c.tanggal.toISOString() : String(c.tanggal),
        local_date: c.local_date,
        waktu_mulai: c.waktu_mulai ? (c.waktu_mulai instanceof Date ? c.waktu_mulai.toISOString() : String(c.waktu_mulai)) : null,
        slot_kbm: c.slot_kbm,
        kelas_id: c.kelas_id,
        kelas_nama: c.kelas_nama || 'Kelas',
        mapel_id: c.mapel_id,
        mapel_label: mapelLabel,
        guru_id: c.guru_id,
        guru_nama: c.guru_nama || 'Guru',
        anomaly_type: anomalyType,
        total_siswa: total,
        hadir_siswa: hadir,
        alpa_siswa: alpa,
        izin_sakit_dispen_siswa: izinSakitDispen,
        alpa_pct: alpaPct,
        same_day_gate_hadir: gateHadir,
        same_day_other_kbm_hadir: otherKbmHadir,
        same_day_present_pct: sameDayPresentPct,
        reason_short: reasonShort,
        reason_detail: reasonDetail,
      });

      if (items.length >= limit) {
        break;
      }
    }

    return {
      summary: {
        total: items.length,
        mass_alpa: massAlpaCount,
        empty_student_log: emptyLogCount,
        cross_check_conflict: conflictCount,
        days_back: daysBack,
        scope,
        period_label: periodLabel,
      },
      items,
    };
  }
}
