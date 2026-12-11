import { Prisma } from '@prisma/client';
import { prisma } from '@/utils/prisma';
import type {
  AttendanceStatusCounts,
  StudentAggregateRow,
  TeacherAggregateRow,
  TeacherImpactRawRow,
} from './holistic-analytics.engine';

export interface HolisticFilterParams {
  tenantId: string;
  startDate: Date;
  endDate: Date;
  tingkat?: number;
  jurusanId?: string;
  kelasId?: string;
  allowedKelasIds?: string[] | null;
  gerbangEnabled?: boolean;
  timezone?: string;
}

export interface NonKbmPillarRaw {
  hadir: number;
  total: number;
}

export interface PeriodSummaryRaw {
  kbm: AttendanceStatusCounts;
  non_kbm: AttendanceStatusCounts;
  non_kbm_pillars: {
    ketarunaan: NonKbmPillarRaw;
    ekskul: NonKbmPillarRaw;
    pembiasaan: NonKbmPillarRaw;
  };
  total_records: number;
  live_records: number;
  live_late_records: number;
  total_late_minutes: number;
}

export interface StudentEwsEnrichmentRow {
  pelanggaran_poin: number;
  pelanggaran_count: number;
  bk_active_count: number;
  bk_total_count: number;
  mapel_merah_count: number;
}

export interface TrendBucketRaw {
  bucket: string;
  kbm_hadir: number;
  kbm_total: number;
  non_kbm_hadir: number;
  non_kbm_total: number;
}

export interface UnitDisparityRaw {
  unit_id: string;
  unit_nama: string;
  tingkat?: number | null;
  total_records: number;
  hadir_count: number;
  alpa_count: number;
  sakit_count: number;
  izin_count: number;
  dispen_count?: number;
}

export interface MapelRiskRaw {
  mapel_id: string;
  mapel_nama: string;
  total_records: number;
  hadir_count: number;
  alpa_count: number;
}

export interface DayRiskRaw {
  day_of_week: number; // 0 = Minggu .. 6 = Sabtu
  total_records: number;
  alpa_count: number;
  non_hadir_count: number;
}

export interface HolisticAcademicPillar {
  period_label: string | null;
  is_fallback_period: boolean;
  avg_score: number | null;
  pass_rate_pct: number | null;
  default_kkm: number;
  students_graded: number;
  students_fully_passed: number;
  students_with_red: number;
  distribution: {
    unggul: number;
    baik: number;
    tuntas: number;
    belum_tuntas: number;
    total_entries: number;
  };
  lowest_subjects: Array<{
    mapel_id: string;
    mapel_nama: string;
    avg_score: number;
    red_count: number;
    pass_pct: number;
  }>;
  highest_subjects: Array<{
    mapel_id: string;
    mapel_nama: string;
    avg_score: number;
  }>;
}

export interface HolisticCharacterPillar {
  pelanggaran_cases: number;
  pelanggaran_students: number;
  pelanggaran_total_poin: number;
  top_pelanggaran_types: Array<{ jenis: string; count: number }>;
  bk_total_sessions: number;
  bk_active_cases: number;
  bk_resolved_cases: number;
  bk_resolution_pct: number | null;
  prestasi_count: number;
  prestasi_students: number;
  recent_prestasi: Array<{ nama_prestasi: string; nama_siswa: string; kelas_nama: string }>;
}

export interface HolisticVocationalPillar {
  is_vocational_school: boolean;
  jenjang: string;
  pkl_total: number;
  pkl_aktif: number;
  pkl_selesai: number;
  pkl_mitra_count: number;
  ukk_certified_students: number;
  ukk_avg_score: number | null;
  ukk_kompeten_pct: number | null;
  alumni_total: number;
  tracer_filled: number;
  bekerja_count: number;
  kuliah_count: number;
  wirausaha_count: number;
  mencari_count: number;
  absorption_pct: number | null;
}

export interface HolisticThreePillarsRaw {
  academic: HolisticAcademicPillar;
  character: HolisticCharacterPillar;
  vocational: HolisticVocationalPillar;
}

/**
 * SQL Pushdown Exclusion untuk Periode Operasional KBM (PKL / NON_KBM) & Hari Libur KalenderAkademik.
 * Memastikan kelas yang sedang PKL (misal Kelas XII), periode NON_KBM, atau hari libur resmi
 * TIDAK pernah dihitung sebagai Alpa Siswa maupun Jam Kosong Guru di Analitik Holistik.
 */
function buildOperationalExclusionSql(timezone: string = 'Asia/Jakarta') {
  const tz = timezone || 'Asia/Jakarta';
  return Prisma.sql`NOT (
    s.jenis_kegiatan = 'KBM'
    AND (
      EXISTS (
        SELECT 1
        FROM "PeriodeOperasionalKbm" p
        WHERE p.tenant_id = s.tenant_id
          AND p.aktif = true
          AND p.tipe IN ('PKL', 'NON_KBM')
          AND (s.tanggal AT TIME ZONE ${tz})::date >= p.tanggal_mulai
          AND (s.tanggal AT TIME ZONE ${tz})::date <= p.tanggal_selesai
          AND (p.target_semua_kelas = true OR s.kelas_id = ANY(p.target_kelas_ids))
      )
      OR EXISTS (
        SELECT 1
        FROM "KalenderAkademik" ka
        WHERE ka.tenant_id = s.tenant_id
          AND ka.jenis ILIKE '%LIBUR%'
          AND (s.tanggal AT TIME ZONE ${tz})::date >= ka.tanggal_mulai
          AND (s.tanggal AT TIME ZONE ${tz})::date <= ka.tanggal_selesai
      )
    )
  )`;
}

function buildStudentWhereSql(f: HolisticFilterParams) {
  const tz = f.timezone || 'Asia/Jakarta';
  const clauses: Prisma.Sql[] = [
    Prisma.sql`a.tenant_id = ${f.tenantId}`,
    Prisma.sql`s.tanggal >= ${f.startDate}`,
    Prisma.sql`s.tanggal <= ${f.endDate}`,
    Prisma.sql`s.status <> 'MENDATANG'`,
    buildOperationalExclusionSql(tz),
  ];
  if (f.kelasId) {
    clauses.push(Prisma.sql`COALESCE(a.kelas_id_snapshot, st.kelas_id) = ${f.kelasId}`);
  } else if (f.allowedKelasIds && f.allowedKelasIds.length > 0) {
    clauses.push(Prisma.sql`COALESCE(a.kelas_id_snapshot, st.kelas_id) IN (${Prisma.join(f.allowedKelasIds)})`);
  }
  if (typeof f.tingkat === 'number' && !Number.isNaN(f.tingkat)) {
    clauses.push(Prisma.sql`COALESCE(a.tingkat_snapshot, k.tingkat) = ${f.tingkat}`);
  }
  if (f.jurusanId) {
    clauses.push(Prisma.sql`k.jurusan_id = ${f.jurusanId}`);
  }
  return Prisma.join(clauses, ' AND ');
}

export class HolisticAnalyticsRepository {
  /**
   * 1. Ringkasan periode tunggal untuk Siswa (SQL Pushdown — 1 baris output untuk ratusan ribu baris DB)
   */
  static async fetchStudentPeriodSummary(f: HolisticFilterParams): Promise<PeriodSummaryRaw> {
    const whereSql = buildStudentWhereSql(f);
    const rows = await prisma.$queryRaw<any[]>(Prisma.sql`
      SELECT
        COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status IN ('HADIR', 'TERLAMBAT'))::int AS kbm_hadir,
        COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status = 'SAKIT')::int AS kbm_sakit,
        COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status = 'IZIN')::int AS kbm_izin,
        COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status = 'ALPA')::int AS kbm_alpa,
        COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status = 'DISPEN')::int AS kbm_dispen,

        COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status IN ('HADIR', 'TERLAMBAT'))::int AS non_kbm_hadir,
        COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status = 'SAKIT')::int AS non_kbm_sakit,
        COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status = 'IZIN')::int AS non_kbm_izin,
        COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status = 'ALPA')::int AS non_kbm_alpa,
        COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status = 'DISPEN')::int AS non_kbm_dispen,

        -- Sub-breakdown Non-KBM: Ketarunaan/Apel vs Ekskul vs Pembiasaan/Dhuha
        COUNT(*) FILTER (
          WHERE s.jenis_kegiatan <> 'KBM'
            AND (
              UPPER(COALESCE(s.jenis_kegiatan, '')) IN ('KETARUNAAN', 'LATIHAN_KETARUNAAN', 'APEL', 'APEL_PAGI', 'APEL_SORE', 'UPACARA')
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%TARUNA%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%APEL%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%UPACARA%'
            )
            AND a.status IN ('HADIR', 'TERLAMBAT')
        )::int AS ketarunaan_hadir,
        COUNT(*) FILTER (
          WHERE s.jenis_kegiatan <> 'KBM'
            AND (
              UPPER(COALESCE(s.jenis_kegiatan, '')) IN ('KETARUNAAN', 'LATIHAN_KETARUNAAN', 'APEL', 'APEL_PAGI', 'APEL_SORE', 'UPACARA')
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%TARUNA%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%APEL%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%UPACARA%'
            )
        )::int AS ketarunaan_total,

        COUNT(*) FILTER (
          WHERE s.jenis_kegiatan <> 'KBM'
            AND (
              UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%EKSKUL%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%EKSTRA%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%PRAMUKA%'
            )
            AND a.status IN ('HADIR', 'TERLAMBAT')
        )::int AS ekskul_hadir,
        COUNT(*) FILTER (
          WHERE s.jenis_kegiatan <> 'KBM'
            AND (
              UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%EKSKUL%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%EKSTRA%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%PRAMUKA%'
            )
        )::int AS ekskul_total,

        COUNT(*) FILTER (
          WHERE s.jenis_kegiatan <> 'KBM'
            AND NOT (
              UPPER(COALESCE(s.jenis_kegiatan, '')) IN ('KETARUNAAN', 'LATIHAN_KETARUNAAN', 'APEL', 'APEL_PAGI', 'APEL_SORE', 'UPACARA')
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%TARUNA%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%APEL%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%UPACARA%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%EKSKUL%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%EKSTRA%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%PRAMUKA%'
            )
            AND a.status IN ('HADIR', 'TERLAMBAT')
        )::int AS pembiasaan_hadir,
        COUNT(*) FILTER (
          WHERE s.jenis_kegiatan <> 'KBM'
            AND NOT (
              UPPER(COALESCE(s.jenis_kegiatan, '')) IN ('KETARUNAAN', 'LATIHAN_KETARUNAAN', 'APEL', 'APEL_PAGI', 'APEL_SORE', 'UPACARA')
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%TARUNA%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%APEL%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%UPACARA%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%EKSKUL%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%EKSTRA%'
              OR UPPER(COALESCE(s.jenis_kegiatan, '')) LIKE '%PRAMUKA%'
            )
        )::int AS pembiasaan_total,

        COUNT(*)::int AS total_records,
        COUNT(*) FILTER (WHERE s.sumber_sesi <> 'MANUAL' OR (a.waktu_tap IS NOT NULL AND COALESCE(s.keterangan, '') NOT ILIKE '%Backfill%'))::int AS live_records,
        COUNT(*) FILTER (WHERE (s.sumber_sesi <> 'MANUAL' OR (a.waktu_tap IS NOT NULL AND COALESCE(s.keterangan, '') NOT ILIKE '%Backfill%')) AND (a.is_terlambat = true OR a.status = 'TERLAMBAT'))::int AS live_late_records,
        COALESCE(SUM(a.menit_keterlambatan) FILTER (WHERE (s.sumber_sesi <> 'MANUAL' OR (a.waktu_tap IS NOT NULL AND COALESCE(s.keterangan, '') NOT ILIKE '%Backfill%')) AND a.is_terlambat = true), 0)::int AS total_late_minutes
      FROM "AbsenSiswa" a
      INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
      LEFT JOIN "Siswa" st ON st.id = a.siswa_id
      LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id)
      WHERE ${whereSql}
    `);

    const r = rows[0] || {};
    return {
      kbm: {
        hadir: Number(r.kbm_hadir || 0),
        sakit: Number(r.kbm_sakit || 0),
        izin: Number(r.kbm_izin || 0),
        alpa: Number(r.kbm_alpa || 0),
        dispen: Number(r.kbm_dispen || 0),
      },
      non_kbm: {
        hadir: Number(r.non_kbm_hadir || 0),
        sakit: Number(r.non_kbm_sakit || 0),
        izin: Number(r.non_kbm_izin || 0),
        alpa: Number(r.non_kbm_alpa || 0),
        dispen: Number(r.non_kbm_dispen || 0),
      },
      non_kbm_pillars: {
        ketarunaan: {
          hadir: Number(r.ketarunaan_hadir || 0),
          total: Number(r.ketarunaan_total || 0),
        },
        ekskul: {
          hadir: Number(r.ekskul_hadir || 0),
          total: Number(r.ekskul_total || 0),
        },
        pembiasaan: {
          hadir: Number(r.pembiasaan_hadir || 0),
          total: Number(r.pembiasaan_total || 0),
        },
      },
      total_records: Number(r.total_records || 0),
      live_records: Number(r.live_records || 0),
      live_late_records: Number(r.live_late_records || 0),
      total_late_minutes: Number(r.total_late_minutes || 0),
    };
  }

  /**
   * 2. Agregasi per Siswa (1 baris per siswa aktif -> untuk 4 Kuadran & EWS)
   */
  static async fetchStudentAggregates(f: HolisticFilterParams): Promise<StudentAggregateRow[]> {
    const whereSql = buildStudentWhereSql(f);
    const [aggRows, alpaDateRows] = await Promise.all([
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          a.siswa_id,
          COALESCE(st.nama_siswa, 'Siswa') AS nama_siswa,
          st.nis,
          COALESCE(a.kelas_id_snapshot, st.kelas_id) AS kelas_id,
          COALESCE(k.nama_kelas, a.kelas_nama_snapshot, '-') AS kelas_nama,
          COALESCE(k.tingkat, a.tingkat_snapshot) AS tingkat,
          k.jurusan_id,
          j.nama AS jurusan_nama,

          COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status IN ('HADIR', 'TERLAMBAT'))::int AS kbm_hadir,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status = 'SAKIT')::int AS kbm_sakit,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status = 'IZIN')::int AS kbm_izin,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status = 'ALPA')::int AS kbm_alpa,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status = 'DISPEN')::int AS kbm_dispen,

          COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status IN ('HADIR', 'TERLAMBAT'))::int AS non_kbm_hadir,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status = 'SAKIT')::int AS non_kbm_sakit,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status = 'IZIN')::int AS non_kbm_izin,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status = 'ALPA')::int AS non_kbm_alpa,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status = 'DISPEN')::int AS non_kbm_dispen
        FROM "AbsenSiswa" a
        INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
        LEFT JOIN "Siswa" st ON st.id = a.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id)
        LEFT JOIN "Jurusan" j ON j.id = k.jurusan_id
        WHERE ${whereSql} AND a.siswa_id IS NOT NULL
        GROUP BY a.siswa_id, st.nama_siswa, st.nis, COALESCE(a.kelas_id_snapshot, st.kelas_id),
                 COALESCE(k.nama_kelas, a.kelas_nama_snapshot, '-'), COALESCE(k.tingkat, a.tingkat_snapshot),
                 k.jurusan_id, j.nama
      `),
      // Hanya tarik tanggal ALPA unik per siswa (sangat kecil & cepat untuk hitung Alpa Streak)
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT DISTINCT
          a.siswa_id,
          TO_CHAR(s.tanggal AT TIME ZONE ${f.timezone || 'Asia/Jakarta'}, 'YYYY-MM-DD') AS tgl
        FROM "AbsenSiswa" a
        INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
        LEFT JOIN "Siswa" st ON st.id = a.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id)
        WHERE ${whereSql} AND a.siswa_id IS NOT NULL AND a.status = 'ALPA'
      `),
    ]);

    const alpaDatesMap = new Map<string, string[]>();
    for (const row of alpaDateRows) {
      if (!row.siswa_id || !row.tgl) continue;
      const list = alpaDatesMap.get(row.siswa_id) || [];
      list.push(String(row.tgl));
      alpaDatesMap.set(row.siswa_id, list);
    }

    return aggRows.map((r) => ({
      siswa_id: String(r.siswa_id),
      nama_siswa: String(r.nama_siswa || 'Siswa'),
      nis: r.nis ? String(r.nis) : null,
      kelas_id: r.kelas_id ? String(r.kelas_id) : null,
      kelas_nama: String(r.kelas_nama || '-'),
      tingkat: r.tingkat !== null && r.tingkat !== undefined ? Number(r.tingkat) : null,
      jurusan_id: r.jurusan_id ? String(r.jurusan_id) : null,
      jurusan_nama: r.jurusan_nama ? String(r.jurusan_nama) : null,
      kbm: {
        hadir: Number(r.kbm_hadir || 0),
        sakit: Number(r.kbm_sakit || 0),
        izin: Number(r.kbm_izin || 0),
        alpa: Number(r.kbm_alpa || 0),
        dispen: Number(r.kbm_dispen || 0),
      },
      non_kbm: {
        hadir: Number(r.non_kbm_hadir || 0),
        sakit: Number(r.non_kbm_sakit || 0),
        izin: Number(r.non_kbm_izin || 0),
        alpa: Number(r.non_kbm_alpa || 0),
        dispen: Number(r.non_kbm_dispen || 0),
      },
      alpa_dates: alpaDatesMap.get(String(r.siswa_id)) || [],
    }));
  }

  /**
   * 2b. Pengayaan Sinyal 360° Lintas-Modul untuk Daftar Siswa EWS (Pelanggaran, BK, Mapel Merah)
   * Dijalankan hanya untuk subset siswa EWS (maks 100 ID) sehingga ultra-ringan.
   */
  static async fetchStudentEwsEnrichment(
    tenantId: string,
    siswaIds: string[],
    startDate: Date,
    endDate: Date
  ): Promise<Map<string, StudentEwsEnrichmentRow>> {
    const result = new Map<string, StudentEwsEnrichmentRow>();
    if (!siswaIds || siswaIds.length === 0) return result;

    const activeTp = await prisma.tahunPelajaran.findFirst({
      where: { tenant_id: tenantId, is_active: true },
      select: {
        id: true,
        Semester: {
          where: { is_active: true },
          select: { id: true },
          take: 1,
        },
      },
    });
    const activeTpId = activeTp?.id || null;
    const activeSemId = activeTp?.Semester?.[0]?.id || null;

    const [pelanggaranRows, bkRows, nilaiRows] = await Promise.all([
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          siswa_id,
          COALESCE(SUM(poin), 0)::int AS total_poin,
          COUNT(*)::int AS total_count
        FROM "PelanggaranSiswa"
        WHERE tenant_id = ${tenantId}
          AND siswa_id IN (${Prisma.join(siswaIds)})
          AND tanggal >= ${startDate}::date
          AND tanggal <= ${endDate}::date
        GROUP BY siswa_id
      `).catch(() => []),

      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          siswa_id,
          COUNT(*) FILTER (WHERE status = 'PROSES')::int AS active_count,
          COUNT(*)::int AS total_count
        FROM "KonselingSiswa"
        WHERE tenant_id = ${tenantId}
          AND siswa_id IN (${Prisma.join(siswaIds)})
          AND deleted_at IS NULL
        GROUP BY siswa_id
      `).catch(() => []),

      activeTpId
        ? prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              n.siswa_id,
              COUNT(DISTINCT n.mapel_id)::int AS mapel_merah_count
            FROM "NilaiSiswa" n
            LEFT JOIN "Siswa" st ON st.id = n.siswa_id
            LEFT JOIN "Kelas" k ON k.id = st.kelas_id
            LEFT JOIN "Kkmp" kk
              ON kk.tenant_id = n.tenant_id
             AND kk.mapel_id = n.mapel_id
             AND kk.tingkat = COALESCE(k.tingkat, 10)
            WHERE n.tenant_id = ${tenantId}
              AND n.siswa_id IN (${Prisma.join(siswaIds)})
              AND n.tahun_pelajaran_id = ${activeTpId}
              ${activeSemId ? Prisma.sql`AND n.semester_id = ${activeSemId}` : Prisma.empty}
              AND COALESCE(n.nilai_rapor_final, n.nilai) > 0
              AND COALESCE(n.nilai_rapor_final, n.nilai) < COALESCE(kk.kkm_nilai, 75)
            GROUP BY n.siswa_id
          `).catch(() => [])
        : Promise.resolve([]),
    ]);

    const getOrCreate = (id: string): StudentEwsEnrichmentRow => {
      let entry = result.get(id);
      if (!entry) {
        entry = {
          pelanggaran_poin: 0,
          pelanggaran_count: 0,
          bk_active_count: 0,
          bk_total_count: 0,
          mapel_merah_count: 0,
        };
        result.set(id, entry);
      }
      return entry;
    };

    for (const r of pelanggaranRows) {
      if (!r.siswa_id) continue;
      const e = getOrCreate(String(r.siswa_id));
      e.pelanggaran_poin = Number(r.total_poin || 0);
      e.pelanggaran_count = Number(r.total_count || 0);
    }
    for (const r of bkRows) {
      if (!r.siswa_id) continue;
      const e = getOrCreate(String(r.siswa_id));
      e.bk_active_count = Number(r.active_count || 0);
      e.bk_total_count = Number(r.total_count || 0);
    }
    for (const r of nilaiRows) {
      if (!r.siswa_id) continue;
      const e = getOrCreate(String(r.siswa_id));
      e.mapel_merah_count = Number(r.mapel_merah_count || 0);
    }

    return result;
  }

  /**
   * 2c. Sinyal 360° untuk SELURUH siswa yang dievaluasi (dipecah per 500 ID agar aman batas parameter).
   * Dipakai agar siswa yang kehadirannya baik namun bermasalah di nilai/pelanggaran/BK tetap terdeteksi.
   */
  static async fetchStudentSignalsBulk(
    tenantId: string,
    siswaIds: string[],
    startDate: Date,
    endDate: Date
  ): Promise<Map<string, StudentEwsEnrichmentRow>> {
    const merged = new Map<string, StudentEwsEnrichmentRow>();
    const unique = Array.from(new Set(siswaIds.filter(Boolean)));
    const CHUNK = 500;
    for (let i = 0; i < unique.length; i += CHUNK) {
      const part = await HolisticAnalyticsRepository.fetchStudentEwsEnrichment(
        tenantId,
        unique.slice(i, i + CHUNK),
        startDate,
        endDate
      );
      part.forEach((v, k) => merged.set(k, v));
    }
    return merged;
  }

  /**
   * 3. Tren Waktu, Disparitas Kelas/Jurusan, Mapel Rawan & Hari Rawan (Siswa)
   */
  static async fetchStudentBreakdowns(
    f: HolisticFilterParams,
    granularity: 'day' | 'week' | 'month'
  ): Promise<{
    trend: TrendBucketRaw[];
    byKelas: UnitDisparityRaw[];
    byJurusan: UnitDisparityRaw[];
    byMapel: MapelRiskRaw[];
    byDay: DayRiskRaw[];
  }> {
    const tz = f.timezone || 'Asia/Jakarta';
    const whereSql = buildStudentWhereSql(f);
    const truncExpr =
      granularity === 'month'
        ? Prisma.sql`TO_CHAR(DATE_TRUNC('month', s.tanggal AT TIME ZONE ${tz}), 'YYYY-MM')`
        : granularity === 'week'
        ? Prisma.sql`TO_CHAR(DATE_TRUNC('week', s.tanggal AT TIME ZONE ${tz}), 'YYYY-MM-DD')`
        : Prisma.sql`TO_CHAR(s.tanggal AT TIME ZONE ${tz}, 'YYYY-MM-DD')`;

    const [trendRows, kelasRows, jurusanRows, mapelRows, dayRows] = await Promise.all([
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          ${truncExpr} AS bucket,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM' AND a.status IN ('HADIR', 'TERLAMBAT'))::int AS kbm_hadir,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan = 'KBM')::int AS kbm_total,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM' AND a.status IN ('HADIR', 'TERLAMBAT'))::int AS non_kbm_hadir,
          COUNT(*) FILTER (WHERE s.jenis_kegiatan <> 'KBM')::int AS non_kbm_total
        FROM "AbsenSiswa" a
        INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
        LEFT JOIN "Siswa" st ON st.id = a.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id)
        WHERE ${whereSql}
        GROUP BY 1
        ORDER BY 1 ASC
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        WITH kelas_votes AS (
          SELECT
            COALESCE(k.id, a.kelas_id_snapshot, 'unknown') AS unit_id,
            COALESCE(k.nama_kelas, a.kelas_nama_snapshot, '-') AS unit_nama,
            COALESCE(k.tingkat, a.tingkat_snapshot) AS unit_tingkat,
            COALESCE(a.siswa_id, a.id) AS student_key,
            (s.tanggal AT TIME ZONE ${tz})::date AS tgl,
            COUNT(*) FILTER (WHERE a.status IN ('HADIR', 'TERLAMBAT'))::int AS hadir_votes,
            COUNT(*) FILTER (WHERE a.status IN ('SAKIT', 'IZIN', 'DISPEN', 'DISPENSASI', 'ALPA'))::int AS absen_votes,
            COUNT(*) FILTER (WHERE a.status = 'SAKIT')::int AS sakit_votes,
            COUNT(*) FILTER (WHERE a.status = 'IZIN')::int AS izin_votes,
            COUNT(*) FILTER (WHERE a.status IN ('DISPEN', 'DISPENSASI'))::int AS dispen_votes
          FROM "AbsenSiswa" a
          INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
          LEFT JOIN "Siswa" st ON st.id = a.siswa_id
          LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id, s.kelas_id)
          WHERE ${whereSql}
          GROUP BY 1, 2, 3, 4, 5
        ),
        daily_kelas AS (
          SELECT
            v.unit_id,
            v.unit_nama,
            v.unit_tingkat,
            v.student_key,
            v.tgl,
            CASE
              WHEN lv.status_izin IS NOT NULL THEN lv.status_izin
              WHEN v.hadir_votes > v.absen_votes THEN 'HADIR'
              WHEN v.sakit_votes > 0 THEN 'SAKIT'
              WHEN v.izin_votes > 0 THEN 'IZIN'
              WHEN v.dispen_votes > 0 THEN 'DISPEN'
              ELSE 'ALPA'
            END AS final_status
          FROM kelas_votes v
          LEFT JOIN LATERAL (
            SELECT CASE
              WHEN p.tipe_izin ILIKE '%SAKIT%' THEN 'SAKIT'
              WHEN p.tipe_izin ILIKE '%DISPENSASI%' THEN 'DISPEN'
              ELSE 'IZIN'
            END AS status_izin
            FROM "PermohonanIzinSiswa" p
            WHERE p.siswa_id = v.student_key
              AND p.status = 'DISETUJUI'
              AND v.tgl BETWEEN p.tanggal_mulai AND p.tanggal_selesai
            ORDER BY p.tanggal_mulai DESC
            LIMIT 1
          ) lv ON TRUE
        )
        SELECT
          unit_id,
          unit_nama,
          unit_tingkat,
          COUNT(*)::int AS total_records,
          COUNT(*) FILTER (WHERE final_status = 'HADIR')::int AS hadir_count,
          COUNT(*) FILTER (WHERE final_status = 'ALPA')::int AS alpa_count,
          COUNT(*) FILTER (WHERE final_status = 'SAKIT')::int AS sakit_count,
          COUNT(*) FILTER (WHERE final_status = 'IZIN')::int AS izin_count
        FROM daily_kelas
        GROUP BY 1, 2, 3
        HAVING COUNT(*) > 0
        ORDER BY (COUNT(*) FILTER (WHERE final_status = 'ALPA')::float / NULLIF(COUNT(*), 0)) DESC
        LIMIT 20
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        WITH jurusan_votes AS (
          SELECT
            COALESCE(j.id, 'umum') AS unit_id,
            COALESCE(j.nama, 'Umum / Tanpa Jurusan') AS unit_nama,
            COALESCE(a.siswa_id, a.id) AS student_key,
            (s.tanggal AT TIME ZONE ${tz})::date AS tgl,
            COUNT(*) FILTER (WHERE a.status IN ('HADIR', 'TERLAMBAT'))::int AS hadir_votes,
            COUNT(*) FILTER (WHERE a.status IN ('SAKIT', 'IZIN', 'DISPEN', 'DISPENSASI', 'ALPA'))::int AS absen_votes,
            COUNT(*) FILTER (WHERE a.status = 'SAKIT')::int AS sakit_votes,
            COUNT(*) FILTER (WHERE a.status = 'IZIN')::int AS izin_votes,
            COUNT(*) FILTER (WHERE a.status IN ('DISPEN', 'DISPENSASI'))::int AS dispen_votes
          FROM "AbsenSiswa" a
          INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
          LEFT JOIN "Siswa" st ON st.id = a.siswa_id
          LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id, s.kelas_id)
          LEFT JOIN "Jurusan" j ON j.id = COALESCE(k.jurusan_id, st.jurusan_id)
          WHERE ${whereSql}
          GROUP BY 1, 2, 3, 4
        ),
        daily_jurusan AS (
          SELECT
            v.unit_id,
            v.unit_nama,
            v.student_key,
            v.tgl,
            CASE
              WHEN lv.status_izin IS NOT NULL THEN lv.status_izin
              WHEN v.hadir_votes > v.absen_votes THEN 'HADIR'
              WHEN v.sakit_votes > 0 THEN 'SAKIT'
              WHEN v.izin_votes > 0 THEN 'IZIN'
              WHEN v.dispen_votes > 0 THEN 'DISPEN'
              ELSE 'ALPA'
            END AS final_status
          FROM jurusan_votes v
          LEFT JOIN LATERAL (
            SELECT CASE
              WHEN p.tipe_izin ILIKE '%SAKIT%' THEN 'SAKIT'
              WHEN p.tipe_izin ILIKE '%DISPENSASI%' THEN 'DISPEN'
              ELSE 'IZIN'
            END AS status_izin
            FROM "PermohonanIzinSiswa" p
            WHERE p.siswa_id = v.student_key
              AND p.status = 'DISETUJUI'
              AND v.tgl BETWEEN p.tanggal_mulai AND p.tanggal_selesai
            ORDER BY p.tanggal_mulai DESC
            LIMIT 1
          ) lv ON TRUE
        )
        SELECT
          unit_id,
          unit_nama,
          COUNT(*)::int AS total_records,
          COUNT(*) FILTER (WHERE final_status = 'HADIR')::int AS hadir_count,
          COUNT(*) FILTER (WHERE final_status = 'ALPA')::int AS alpa_count,
          COUNT(*) FILTER (WHERE final_status = 'SAKIT')::int AS sakit_count,
          COUNT(*) FILTER (WHERE final_status = 'IZIN')::int AS izin_count,
          COUNT(*) FILTER (WHERE final_status = 'DISPEN')::int AS dispen_count
        FROM daily_jurusan
        GROUP BY 1, 2
        HAVING COUNT(*) > 0
        ORDER BY (COUNT(*) FILTER (WHERE final_status = 'ALPA')::float / NULLIF(COUNT(*), 0)) DESC
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          m.id AS mapel_id,
          m.nama_mapel AS mapel_nama,
          COUNT(*)::int AS total_records,
          COUNT(*) FILTER (WHERE a.status IN ('HADIR', 'TERLAMBAT'))::int AS hadir_count,
          COUNT(*) FILTER (WHERE a.status = 'ALPA')::int AS alpa_count
        FROM "AbsenSiswa" a
        INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
        INNER JOIN "Mapel" m ON m.id = s.mapel_id
        LEFT JOIN "Siswa" st ON st.id = a.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id, s.kelas_id)
        WHERE ${whereSql} AND s.jenis_kegiatan = 'KBM'
        GROUP BY m.id, m.nama_mapel
        HAVING COUNT(*) > 0
        ORDER BY (COUNT(*) FILTER (WHERE a.status = 'ALPA')::float / NULLIF(COUNT(*), 0)) DESC
        LIMIT 10
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          EXTRACT(DOW FROM (s.tanggal AT TIME ZONE ${tz}))::int AS day_of_week,
          COUNT(*)::int AS total_records,
          COUNT(*) FILTER (WHERE a.status = 'ALPA')::int AS alpa_count,
          COUNT(*) FILTER (WHERE a.status NOT IN ('HADIR', 'TERLAMBAT'))::int AS non_hadir_count
        FROM "AbsenSiswa" a
        INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
        LEFT JOIN "Siswa" st ON st.id = a.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id, s.kelas_id)
        WHERE ${whereSql}
        GROUP BY day_of_week
        ORDER BY day_of_week ASC
      `),
    ]);

    return {
      trend: trendRows.map((r) => ({
        bucket: String(r.bucket),
        kbm_hadir: Number(r.kbm_hadir || 0),
        kbm_total: Number(r.kbm_total || 0),
        non_kbm_hadir: Number(r.non_kbm_hadir || 0),
        non_kbm_total: Number(r.non_kbm_total || 0),
      })),
      byKelas: kelasRows.map((r) => ({
        unit_id: String(r.unit_id),
        unit_nama: String(r.unit_nama),
        tingkat: r.unit_tingkat !== null && r.unit_tingkat !== undefined ? Number(r.unit_tingkat) : null,
        total_records: Number(r.total_records || 0),
        hadir_count: Number(r.hadir_count || 0),
        alpa_count: Number(r.alpa_count || 0),
        sakit_count: Number(r.sakit_count || 0),
        izin_count: Number(r.izin_count || 0),
      })),
      byJurusan: jurusanRows.map((r) => ({
        unit_id: String(r.unit_id),
        unit_nama: String(r.unit_nama),
        total_records: Number(r.total_records || 0),
        hadir_count: Number(r.hadir_count || 0),
        alpa_count: Number(r.alpa_count || 0),
        sakit_count: Number(r.sakit_count || 0),
        izin_count: Number(r.izin_count || 0),
      })),
      byMapel: mapelRows.map((r) => ({
        mapel_id: String(r.mapel_id),
        mapel_nama: String(r.mapel_nama),
        total_records: Number(r.total_records || 0),
        hadir_count: Number(r.hadir_count || 0),
        alpa_count: Number(r.alpa_count || 0),
      })),
      byDay: dayRows.map((r) => ({
        day_of_week: Number(r.day_of_week),
        total_records: Number(r.total_records || 0),
        alpa_count: Number(r.alpa_count || 0),
        non_hadir_count: Number(r.non_hadir_count || 0),
      })),
    };
  }

  /**
   * 4. Agregasi Holistik Guru (AbsenGuru + SesiAbsensi + AbsenGerbangGuru + Impact Map)
   */
  static async fetchTeacherHolisticRaw(
    f: HolisticFilterParams,
    granularity: 'day' | 'week' | 'month'
  ): Promise<{
    teachers: TeacherAggregateRow[];
    impactMap: TeacherImpactRawRow[];
    trend: Array<{ bucket: string; jp_terlaksana: number; jp_missed: number; hadir_count: number; total_count: number }>;
    byDay: DayRiskRaw[];
    totals: {
      total_records: number;
      live_records: number;
      backfill_siswa_records: number;
      backfill_kurikulum_records: number;
      live_late_records: number;
      total_late_minutes: number;
      kbm: AttendanceStatusCounts;
    };
  }> {
    const kelasScopeSql =
      f.allowedKelasIds && f.allowedKelasIds.length > 0
        ? Prisma.sql`AND s.kelas_id IN (${Prisma.join(f.allowedKelasIds)})`
        : f.jurusanId
        ? Prisma.sql`AND k.jurusan_id = ${f.jurusanId}`
        : Prisma.empty;

    const tz = f.timezone || 'Asia/Jakarta';
    const opExclusionSql = buildOperationalExclusionSql(tz);

    // SSOT CTE untuk Sesi KBM Guru Efektif:
    // - Dimulai dari "SesiAbsensi" (bukan hanya AbsenGuru) agar guru yang tidak membuka sesi tetap terdeteksi jujur.
    // - Mengecualikan PKL, NON_KBM, Hari Libur KalenderAkademik, dan sesi masa depan (waktu_mulai > NOW()).
    // - Menggabungkan AbsenGuru + PermohonanIzinGuru (DISETUJUI) + status SesiAbsensi (SELESAI/CLOSED).
    const effectiveSessionsCte = Prisma.sql`
      WITH effective_sessions AS (
        SELECT
          s.id AS sesi_id,
          COALESCE(s.guru_pelaksana_id, s.guru_id) AS eff_guru_id,
          s.kelas_id,
          s.mapel_id,
          s.tanggal,
          COALESCE(s.slot_kbm, 1)::int AS slot_jp,
          (ag.id IS NOT NULL AND (COALESCE(ag.catatan, '') ILIKE '%Backfill Guru KBM%' OR COALESCE(s.keterangan, '') ILIKE '%Backfill Kehadiran Guru KBM%')) AS is_backfill_kurikulum,
          (s.sumber_sesi <> 'MANUAL' OR (ag.waktu_tap IS NOT NULL AND NOT (ag.id IS NOT NULL AND (COALESCE(ag.catatan, '') ILIKE '%Backfill Guru KBM%' OR COALESCE(s.keterangan, '') ILIKE '%Backfill Kehadiran Guru KBM%')))) AS is_live,
          COALESCE(ag.is_terlambat, false) OR UPPER(COALESCE(ag.status, '')) = 'TERLAMBAT' AS is_late,
          COALESCE(ag.menit_keterlambatan, 0)::int AS late_minutes,
          CASE
            WHEN UPPER(COALESCE(ag.status, '')) IN ('HADIR', 'TERLAMBAT') THEN 'HADIR'
            WHEN UPPER(COALESCE(ag.status, '')) = 'SAKIT' THEN 'SAKIT'
            WHEN UPPER(COALESCE(ag.status, '')) = 'IZIN' THEN 'IZIN'
            WHEN UPPER(COALESCE(ag.status, '')) IN ('DISPEN', 'PENUGASAN', 'DINAS_LUAR') THEN 'DISPEN'
            WHEN UPPER(COALESCE(ag.status, '')) IN ('ALPA', 'TIDAK_HADIR') THEN 'ALPA'
            WHEN izin.tipe_izin = 'SAKIT' THEN 'SAKIT'
            WHEN izin.tipe_izin IN ('DINAS_LUAR') THEN 'DISPEN'
            WHEN izin.tipe_izin IS NOT NULL THEN 'IZIN'
            WHEN s.status IN ('SELESAI', 'CLOSED') THEN 'HADIR'
            ELSE 'ALPA'
          END AS resolved_status
        FROM "SesiAbsensi" s
        LEFT JOIN "AbsenGuru" ag
          ON ag.sesi_id = s.id
         AND ag.guru_id = COALESCE(s.guru_pelaksana_id, s.guru_id)
        LEFT JOIN LATERAL (
          SELECT p.tipe_izin
          FROM "PermohonanIzinGuru" p
          WHERE p.tenant_id = s.tenant_id
            AND p.guru_id = COALESCE(s.guru_pelaksana_id, s.guru_id)
            AND p.status = 'DISETUJUI'
            AND (s.tanggal AT TIME ZONE ${tz})::date >= p.tanggal_mulai
            AND (s.tanggal AT TIME ZONE ${tz})::date <= p.tanggal_selesai
          LIMIT 1
        ) izin ON true
        LEFT JOIN "Kelas" k ON k.id = s.kelas_id
        WHERE s.tenant_id = ${f.tenantId}
          AND s.jenis_kegiatan = 'KBM'
          AND COALESCE(s.guru_pelaksana_id, s.guru_id) IS NOT NULL
          AND s.tanggal >= ${f.startDate}
          AND s.tanggal <= ${f.endDate}
          AND COALESCE(s.waktu_mulai, s.tanggal) <= NOW()
          AND ${opExclusionSql}
          ${kelasScopeSql}
      )
    `;

    const truncEffExpr =
      granularity === 'month'
        ? Prisma.sql`TO_CHAR(DATE_TRUNC('month', es.tanggal AT TIME ZONE ${tz}), 'YYYY-MM')`
        : granularity === 'week'
        ? Prisma.sql`TO_CHAR(DATE_TRUNC('week', es.tanggal AT TIME ZONE ${tz}), 'YYYY-MM-DD')`
        : Prisma.sql`TO_CHAR(es.tanggal AT TIME ZONE ${tz}, 'YYYY-MM-DD')`;

    const [agRows, gerbangRows, impactRows, trendRows, dayRows] = await Promise.all([
      prisma.$queryRaw<any[]>(Prisma.sql`
        ${effectiveSessionsCte}
        SELECT
          g.id AS guru_id,
          g.nama_guru,
          g.nip,
          COALESCE(SUM(es.slot_jp), 0)::int AS jp_rencana,
          COALESCE(SUM(es.slot_jp) FILTER (WHERE es.resolved_status = 'HADIR'), 0)::int AS jp_terlaksana,
          COUNT(*) FILTER (WHERE es.resolved_status = 'HADIR')::int AS kbm_hadir,
          COUNT(*) FILTER (WHERE es.resolved_status = 'SAKIT')::int AS kbm_sakit,
          COUNT(*) FILTER (WHERE es.resolved_status = 'IZIN')::int AS kbm_izin,
          COUNT(*) FILTER (WHERE es.resolved_status = 'ALPA')::int AS kbm_alpa,
          COUNT(*) FILTER (WHERE es.resolved_status = 'DISPEN')::int AS kbm_dispen,
          COUNT(*) FILTER (WHERE es.is_live)::int AS live_records,
          COUNT(*) FILTER (WHERE NOT es.is_live AND es.is_backfill_kurikulum)::int AS backfill_kurikulum_records,
          COUNT(*) FILTER (WHERE NOT es.is_live AND NOT es.is_backfill_kurikulum)::int AS backfill_siswa_records,
          COUNT(*) FILTER (WHERE es.is_live AND es.is_late)::int AS live_late_records,
          COALESCE(SUM(es.late_minutes) FILTER (WHERE es.is_live AND es.is_late), 0)::int AS total_late_minutes
        FROM effective_sessions es
        INNER JOIN "Guru" g ON g.id = es.eff_guru_id
        GROUP BY g.id, g.nama_guru, g.nip
      `),
      f.gerbangEnabled === false
        ? Promise.resolve<any[]>([])
        : prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              guru_id,
              COUNT(*)::int AS total_gerbang,
              COUNT(*) FILTER (WHERE UPPER(status) IN ('HADIR', 'TERLAMBAT'))::int AS hadir_gerbang,
              COUNT(*) FILTER (WHERE is_terlambat = true OR UPPER(status) = 'TERLAMBAT')::int AS late_gerbang
            FROM "AbsenGerbangGuru"
            WHERE tenant_id = ${f.tenantId}
              AND arah = 'GERBANG_DATANG'
              AND created_at >= ${f.startDate}
              AND created_at <= ${f.endDate}
            GROUP BY guru_id
          `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        ${effectiveSessionsCte}
        SELECT
          es.kelas_id,
          COALESCE(k.nama_kelas, '-') AS kelas_nama,
          es.mapel_id,
          COALESCE(m.nama_mapel, '-') AS mapel_nama,
          COUNT(*)::int AS missed_sessions,
          COALESCE(SUM(es.slot_jp), 0)::int AS missed_jp
        FROM effective_sessions es
        LEFT JOIN "Kelas" k ON k.id = es.kelas_id
        LEFT JOIN "Mapel" m ON m.id = es.mapel_id
        WHERE es.resolved_status <> 'HADIR'
        GROUP BY 1, 2, 3, 4
        ORDER BY missed_jp DESC
        LIMIT 20
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        ${effectiveSessionsCte}
        SELECT
          ${truncEffExpr} AS bucket,
          COALESCE(SUM(es.slot_jp) FILTER (WHERE es.resolved_status = 'HADIR'), 0)::int AS jp_terlaksana,
          COALESCE(SUM(es.slot_jp) FILTER (WHERE es.resolved_status <> 'HADIR'), 0)::int AS jp_missed,
          COUNT(*) FILTER (WHERE es.resolved_status = 'HADIR')::int AS hadir_count,
          COUNT(*)::int AS total_count
        FROM effective_sessions es
        GROUP BY 1
        ORDER BY 1 ASC
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        ${effectiveSessionsCte}
        SELECT
          EXTRACT(DOW FROM (es.tanggal AT TIME ZONE ${tz}))::int AS day_of_week,
          COUNT(*)::int AS total_records,
          COUNT(*) FILTER (WHERE es.resolved_status = 'ALPA')::int AS alpa_count,
          COUNT(*) FILTER (WHERE es.resolved_status <> 'HADIR')::int AS non_hadir_count
        FROM effective_sessions es
        GROUP BY 1
        ORDER BY 1 ASC
      `),
    ]);

    const gerbangMap = new Map<string, { total: number; hadir: number; late: number }>();
    for (const g of gerbangRows) {
      gerbangMap.set(String(g.guru_id), {
        total: Number(g.total_gerbang || 0),
        hadir: Number(g.hadir_gerbang || 0),
        late: Number(g.late_gerbang || 0),
      });
    }

    const totals = {
      total_records: 0,
      live_records: 0,
      backfill_siswa_records: 0,
      backfill_kurikulum_records: 0,
      live_late_records: 0,
      total_late_minutes: 0,
      kbm: { hadir: 0, sakit: 0, izin: 0, alpa: 0, dispen: 0 },
    };

    const teachers: TeacherAggregateRow[] = agRows.map((r) => {
      const gb = gerbangMap.get(String(r.guru_id)) || { total: 0, hadir: 0, late: 0 };
      const kbm: AttendanceStatusCounts = {
        hadir: Number(r.kbm_hadir || 0),
        sakit: Number(r.kbm_sakit || 0),
        izin: Number(r.kbm_izin || 0),
        alpa: Number(r.kbm_alpa || 0),
        dispen: Number(r.kbm_dispen || 0),
      };
      const rowTotal = kbm.hadir + kbm.sakit + kbm.izin + kbm.alpa + kbm.dispen;
      const liveRec = Number(r.live_records || 0) + gb.total;
      const liveLate = Number(r.live_late_records || 0) + gb.late;

      totals.total_records += rowTotal;
      totals.live_records += Number(r.live_records || 0);
      totals.backfill_siswa_records += Number(r.backfill_siswa_records || 0);
      totals.backfill_kurikulum_records += Number(r.backfill_kurikulum_records || 0);
      totals.live_late_records += Number(r.live_late_records || 0);
      totals.total_late_minutes += Number(r.total_late_minutes || 0);
      totals.kbm.hadir += kbm.hadir;
      totals.kbm.sakit += kbm.sakit;
      totals.kbm.izin += kbm.izin;
      totals.kbm.alpa += kbm.alpa;
      totals.kbm.dispen += kbm.dispen;

      return {
        guru_id: String(r.guru_id),
        nama_guru: String(r.nama_guru || 'Guru'),
        nip: r.nip ? String(r.nip) : null,
        jp_rencana: Number(r.jp_rencana || 0),
        jp_terlaksana: Number(r.jp_terlaksana || 0),
        kbm,
        gerbang_hadir: gb.hadir,
        gerbang_total: gb.total,
        live_records: liveRec,
        live_late_records: liveLate,
      };
    });

    return {
      teachers,
      impactMap: impactRows.map((r) => ({
        kelas_id: String(r.kelas_id || ''),
        kelas_nama: String(r.kelas_nama || '-'),
        mapel_id: r.mapel_id ? String(r.mapel_id) : null,
        mapel_nama: String(r.mapel_nama || '-'),
        missed_sessions: Number(r.missed_sessions || 0),
        missed_jp: Number(r.missed_jp || 0),
      })),
      trend: trendRows.map((r) => ({
        bucket: String(r.bucket),
        jp_terlaksana: Number(r.jp_terlaksana || 0),
        jp_missed: Number(r.jp_missed || 0),
        hadir_count: Number(r.hadir_count || 0),
        total_count: Number(r.total_count || 0),
      })),
      byDay: dayRows.map((r) => ({
        day_of_week: Number(r.day_of_week),
        total_records: Number(r.total_records || 0),
        alpa_count: Number(r.alpa_count || 0),
        non_hadir_count: Number(r.non_hadir_count || 0),
      })),
      totals,
    };
  }

  /**
   * 5. Pengambilan 3 Pilar Holistik Sekolah (Capaian Akademik Rapor + Karakter/BK/Prestasi + Vokasi SMK)
   * Menghormati scope kelas/jurusan/tingkat & otomatis fallback ke periode rapor terakhir yang terisi bila semester aktif masih kosong.
   */
  static async fetchHolisticThreePillars(f: HolisticFilterParams): Promise<HolisticThreePillarsRaw> {
    const { tenantId, startDate, endDate, kelasId, jurusanId, tingkat, allowedKelasIds } = f;

    // Bangun klausa scope siswa/kelas yang bisa dipakai lintas tabel (alias st = Siswa, k = Kelas)
    const buildStudentScopeSql = (kelasExpr: Prisma.Sql) => {
      const parts: Prisma.Sql[] = [];
      if (kelasId) {
        parts.push(Prisma.sql`${kelasExpr} = ${kelasId}`);
      } else if (allowedKelasIds && allowedKelasIds.length > 0) {
        parts.push(Prisma.sql`${kelasExpr} IN (${Prisma.join(allowedKelasIds)})`);
      }
      if (typeof tingkat === 'number' && !Number.isNaN(tingkat)) {
        parts.push(Prisma.sql`k.tingkat = ${tingkat}`);
      }
      if (jurusanId) {
        parts.push(Prisma.sql`COALESCE(k.jurusan_id, st.jurusan_id) = ${jurusanId}`);
      }
      return parts.length > 0 ? Prisma.sql`AND ${Prisma.join(parts, ' AND ')}` : Prisma.empty;
    };

    const [sekolahInfo, activeTp] = await Promise.all([
      prisma.sekolah.findFirst({
        where: { tenant_id: tenantId },
        select: { jenjang: true },
      }),
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: {
          id: true,
          tahun: true,
          Semester: {
            where: { is_active: true },
            select: { id: true, nama_semester: true },
            take: 1,
          },
        },
      }),
    ]);

    const jenjang = (sekolahInfo?.jenjang || 'SMK').toUpperCase();
    const isVocational = jenjang === 'SMK' || jenjang === 'MAK';

    let targetTpId = activeTp?.id || null;
    let targetSemId = activeTp?.Semester?.[0]?.id || null;
    let periodLabel =
      activeTp?.tahun
        ? `${activeTp.tahun}${activeTp.Semester?.[0]?.nama_semester ? ` · ${activeTp.Semester[0].nama_semester}` : ''}`
        : null;
    let isFallbackPeriod = false;

    if (targetTpId) {
      const activeNilaiCount = await prisma.nilaiSiswa.count({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: targetTpId,
          ...(targetSemId ? { semester_id: targetSemId } : {}),
        },
      });
      if (activeNilaiCount === 0) {
        const latestRow = await prisma.$queryRaw<
          Array<{ tp_id: string; sem_id: string; tp_nama: string; sem_nama: string }>
        >(Prisma.sql`
          SELECT
            n.tahun_pelajaran_id AS tp_id,
            n.semester_id AS sem_id,
            tp.tahun AS tp_nama,
            sem.nama_semester AS sem_nama
          FROM "NilaiSiswa" n
          INNER JOIN "TahunPelajaran" tp ON tp.id = n.tahun_pelajaran_id
          INNER JOIN "Semester" sem ON sem.id = n.semester_id
          WHERE n.tenant_id = ${tenantId}
            AND COALESCE(n.nilai_rapor_final, n.nilai) > 0
          GROUP BY n.tahun_pelajaran_id, n.semester_id, tp.tahun, sem.nama_semester
          ORDER BY tp.tahun DESC, sem.nama_semester DESC
          LIMIT 1
        `).catch(() => []);
        if (latestRow[0]) {
          targetTpId = latestRow[0].tp_id;
          targetSemId = latestRow[0].sem_id;
          periodLabel = `${latestRow[0].tp_nama} · ${latestRow[0].sem_nama}`;
          isFallbackPeriod = true;
        }
      }
    }

    const nilaiScopeSql = buildStudentScopeSql(Prisma.sql`COALESCE(sa.kelas_id, st.kelas_id)`);
    const stKelasScopeSql = buildStudentScopeSql(Prisma.sql`st.kelas_id`);
    const pelanggaranScopeSql = buildStudentScopeSql(Prisma.sql`COALESCE(pl.kelas_id, st.kelas_id)`);
    const prestasiScopeSql = buildStudentScopeSql(Prisma.sql`COALESCE(pr.kelas_id, st.kelas_id)`);

    const round1Local = (v: number) => Math.round(v * 10) / 10;

    const [
      nilaiSummaryRows,
      nilaiStudentRows,
      nilaiBySubjectRows,
      pelanggaranAggRows,
      topPelanggaranRows,
      bkAggRows,
      prestasiAggRows,
      recentPrestasiRows,
      pklAggRows,
      ukkAggRows,
      alumniCountRows,
      tracerAggRows,
    ] = await Promise.all([
      // 1a. Ringkasan nilai & distribusi KKTP
      targetTpId
        ? prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              ROUND(AVG(COALESCE(n.nilai_rapor_final, n.nilai))::numeric, 1)::float AS avg_score,
              ROUND(AVG(COALESCE(kk.kkm_nilai, 75))::numeric, 0)::int AS avg_kkm,
              COUNT(*)::int AS total_entries,
              COUNT(*) FILTER (WHERE COALESCE(n.nilai_rapor_final, n.nilai) >= 90)::int AS unggul,
              COUNT(*) FILTER (
                WHERE COALESCE(n.nilai_rapor_final, n.nilai) >= 80
                  AND COALESCE(n.nilai_rapor_final, n.nilai) < 90
              )::int AS baik,
              COUNT(*) FILTER (
                WHERE COALESCE(n.nilai_rapor_final, n.nilai) >= COALESCE(kk.kkm_nilai, 75)
                  AND COALESCE(n.nilai_rapor_final, n.nilai) < 80
              )::int AS tuntas,
              COUNT(*) FILTER (
                WHERE COALESCE(n.nilai_rapor_final, n.nilai) < COALESCE(kk.kkm_nilai, 75)
              )::int AS belum_tuntas
            FROM "NilaiSiswa" n
            INNER JOIN "Siswa" st ON st.id = n.siswa_id
            LEFT JOIN "SiswaAkademik" sa ON sa.id = n.siswa_akademik_id
            LEFT JOIN "Kelas" k ON k.id = COALESCE(sa.kelas_id, st.kelas_id)
            LEFT JOIN "Kkmp" kk
              ON kk.tenant_id = n.tenant_id
             AND kk.mapel_id = n.mapel_id
             AND kk.tingkat = COALESCE(k.tingkat, 10)
            WHERE n.tenant_id = ${tenantId}
              AND n.tahun_pelajaran_id = ${targetTpId}
              ${targetSemId ? Prisma.sql`AND n.semester_id = ${targetSemId}` : Prisma.empty}
              AND COALESCE(n.nilai_rapor_final, n.nilai) > 0
              ${nilaiScopeSql}
          `).catch(() => [])
        : Promise.resolve([]),

      // 1b. Hitung siswa tuntas penuh vs siswa punya merah
      targetTpId
        ? prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              COUNT(*)::int AS students_graded,
              COUNT(*) FILTER (WHERE red_cnt = 0)::int AS students_fully_passed,
              COUNT(*) FILTER (WHERE red_cnt > 0)::int AS students_with_red
            FROM (
              SELECT
                n.siswa_id,
                COUNT(*) FILTER (
                  WHERE COALESCE(n.nilai_rapor_final, n.nilai) < COALESCE(kk.kkm_nilai, 75)
                )::int AS red_cnt
              FROM "NilaiSiswa" n
              INNER JOIN "Siswa" st ON st.id = n.siswa_id
              LEFT JOIN "SiswaAkademik" sa ON sa.id = n.siswa_akademik_id
              LEFT JOIN "Kelas" k ON k.id = COALESCE(sa.kelas_id, st.kelas_id)
              LEFT JOIN "Kkmp" kk
                ON kk.tenant_id = n.tenant_id
               AND kk.mapel_id = n.mapel_id
               AND kk.tingkat = COALESCE(k.tingkat, 10)
              WHERE n.tenant_id = ${tenantId}
                AND n.tahun_pelajaran_id = ${targetTpId}
                ${targetSemId ? Prisma.sql`AND n.semester_id = ${targetSemId}` : Prisma.empty}
                AND COALESCE(n.nilai_rapor_final, n.nilai) > 0
                ${nilaiScopeSql}
              GROUP BY n.siswa_id
            ) sub
          `).catch(() => [])
        : Promise.resolve([]),

      // 1c. Performa per mata pelajaran
      targetTpId
        ? prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              m.id AS mapel_id,
              m.nama_mapel AS mapel_nama,
              ROUND(AVG(COALESCE(n.nilai_rapor_final, n.nilai))::numeric, 1)::float AS avg_score,
              COUNT(*) FILTER (
                WHERE COALESCE(n.nilai_rapor_final, n.nilai) < COALESCE(kk.kkm_nilai, 75)
              )::int AS red_count,
              COUNT(*)::int AS total_count
            FROM "NilaiSiswa" n
            INNER JOIN "Mapel" m ON m.id = n.mapel_id
            INNER JOIN "Siswa" st ON st.id = n.siswa_id
            LEFT JOIN "SiswaAkademik" sa ON sa.id = n.siswa_akademik_id
            LEFT JOIN "Kelas" k ON k.id = COALESCE(sa.kelas_id, st.kelas_id)
            LEFT JOIN "Kkmp" kk
              ON kk.tenant_id = n.tenant_id
             AND kk.mapel_id = n.mapel_id
             AND kk.tingkat = COALESCE(k.tingkat, 10)
            WHERE n.tenant_id = ${tenantId}
              AND n.tahun_pelajaran_id = ${targetTpId}
              ${targetSemId ? Prisma.sql`AND n.semester_id = ${targetSemId}` : Prisma.empty}
              AND COALESCE(n.nilai_rapor_final, n.nilai) > 0
              ${nilaiScopeSql}
            GROUP BY m.id, m.nama_mapel
            HAVING COUNT(*) >= 3
          `).catch(() => [])
        : Promise.resolve([]),

      // 2a. Ringkasan Pelanggaran
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COUNT(*)::int AS total_cases,
          COUNT(DISTINCT pl.siswa_id)::int AS total_students,
          COALESCE(SUM(pl.poin), 0)::int AS total_poin
        FROM "PelanggaranSiswa" pl
        INNER JOIN "Siswa" st ON st.id = pl.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(pl.kelas_id, st.kelas_id)
        WHERE pl.tenant_id = ${tenantId}
          AND pl.tanggal >= ${startDate}::date
          AND pl.tanggal <= ${endDate}::date
          ${pelanggaranScopeSql}
      `).catch(() => []),

      // 2b. Top 3 Jenis Pelanggaran
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          pl.jenis_pelanggaran AS jenis,
          COUNT(*)::int AS cnt
        FROM "PelanggaranSiswa" pl
        INNER JOIN "Siswa" st ON st.id = pl.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(pl.kelas_id, st.kelas_id)
        WHERE pl.tenant_id = ${tenantId}
          AND pl.tanggal >= ${startDate}::date
          AND pl.tanggal <= ${endDate}::date
          ${pelanggaranScopeSql}
        GROUP BY pl.jenis_pelanggaran
        ORDER BY cnt DESC
        LIMIT 3
      `).catch(() => []),

      // 2c. Layanan Konseling BK
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COUNT(*)::int AS total_sessions,
          COUNT(*) FILTER (WHERE ks.status = 'PROSES')::int AS active_cases,
          COUNT(*) FILTER (WHERE ks.status = 'SELESAI')::int AS resolved_cases
        FROM "KonselingSiswa" ks
        INNER JOIN "Siswa" st ON st.id = ks.siswa_id
        LEFT JOIN "Kelas" k ON k.id = st.kelas_id
        WHERE ks.tenant_id = ${tenantId}
          AND ks.deleted_at IS NULL
          AND ks.tanggal >= ${startDate}::date
          AND ks.tanggal <= ${endDate}::date
          ${stKelasScopeSql}
      `).catch(() => []),

      // 2d. Prestasi Siswa
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COUNT(*)::int AS total_prestasi,
          COUNT(DISTINCT pr.siswa_id)::int AS total_students
        FROM "PrestasiSiswa" pr
        INNER JOIN "Siswa" st ON st.id = pr.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(pr.kelas_id, st.kelas_id)
        WHERE pr.tenant_id = ${tenantId}
          AND pr.tanggal >= ${startDate}::date
          AND pr.tanggal <= ${endDate}::date
          ${prestasiScopeSql}
      `).catch(() => []),

      // 2e. 3 Prestasi Terbaru
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          pr.nama_prestasi,
          st.nama_siswa,
          COALESCE(k.nama_kelas, '-') AS kelas_nama
        FROM "PrestasiSiswa" pr
        INNER JOIN "Siswa" st ON st.id = pr.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(pr.kelas_id, st.kelas_id)
        WHERE pr.tenant_id = ${tenantId}
          AND pr.tanggal >= ${startDate}::date
          AND pr.tanggal <= ${endDate}::date
          ${prestasiScopeSql}
        ORDER BY pr.tanggal DESC, pr.created_at DESC
        LIMIT 3
      `).catch(() => []),

      // 3a. PKL
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COUNT(*)::int AS pkl_total,
          COUNT(*) FILTER (WHERE pkl.status = 'AKTIF')::int AS pkl_aktif,
          COUNT(*) FILTER (WHERE pkl.status = 'SELESAI')::int AS pkl_selesai,
          COUNT(DISTINCT pkl.mitra_id)::int AS mitra_count
        FROM "SiswaPkl" pkl
        INNER JOIN "Siswa" st ON st.id = pkl.siswa_id
        LEFT JOIN "Kelas" k ON k.id = st.kelas_id
        WHERE pkl.tenant_id = ${tenantId}
          AND pkl.status <> 'BATAL'
          ${stKelasScopeSql}
      `).catch(() => []),

      // 3b. Sertifikasi UKK
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COUNT(DISTINCT ukk.siswa_id)::int AS certified_students,
          ROUND(AVG(ukk.nilai_praktik)::numeric, 1)::float AS avg_score,
          COUNT(*) FILTER (WHERE ukk.predikat NOT ILIKE '%BELUM%')::int AS kompeten_cnt,
          COUNT(*)::int AS total_cnt
        FROM "SertifikatUkk" ukk
        INNER JOIN "Siswa" st ON st.id = ukk.siswa_id
        LEFT JOIN "Kelas" k ON k.id = st.kelas_id
        WHERE ukk.tenant_id = ${tenantId}
          ${stKelasScopeSql}
      `).catch(() => []),

      // 3c. Total Alumni Terdaftar
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT COUNT(*)::int AS alumni_total
        FROM "Siswa" st
        LEFT JOIN "Kelas" k ON k.id = st.kelas_id
        WHERE st.tenant_id = ${tenantId}
          AND st.status = 'LULUS'
          ${jurusanId ? Prisma.sql`AND COALESCE(st.jurusan_id, k.jurusan_id) = ${jurusanId}` : Prisma.empty}
      `).catch(() => []),

      // 3d. Tracer Study Alumni
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COUNT(*)::int AS tracer_filled,
          COUNT(*) FILTER (WHERE ts.status_alumni ILIKE '%BEKERJA%' OR ts.status_alumni ILIKE '%KERJA%')::int AS bekerja,
          COUNT(*) FILTER (WHERE ts.status_alumni ILIKE '%KULIAH%' OR ts.status_alumni ILIKE '%STUDI%')::int AS kuliah,
          COUNT(*) FILTER (WHERE ts.status_alumni ILIKE '%WIRAUSAHA%' OR ts.status_alumni ILIKE '%USAHA%')::int AS wirausaha,
          COUNT(*) FILTER (
            WHERE ts.status_alumni NOT ILIKE '%BEKERJA%'
              AND ts.status_alumni NOT ILIKE '%KERJA%'
              AND ts.status_alumni NOT ILIKE '%KULIAH%'
              AND ts.status_alumni NOT ILIKE '%STUDI%'
              AND ts.status_alumni NOT ILIKE '%WIRAUSAHA%'
              AND ts.status_alumni NOT ILIKE '%USAHA%'
          )::int AS mencari
        FROM "HubinTracerStudy" ts
        INNER JOIN "Siswa" st ON st.id = ts.siswa_id
        LEFT JOIN "Kelas" k ON k.id = st.kelas_id
        WHERE ts.tenant_id = ${tenantId}
          AND ts.deleted_at IS NULL
          ${jurusanId ? Prisma.sql`AND COALESCE(st.jurusan_id, k.jurusan_id) = ${jurusanId}` : Prisma.empty}
      `).catch(() => []),
    ]);

    const ns = nilaiSummaryRows[0] || {};
    const nst = nilaiStudentRows[0] || {};
    const totalNilaiEntries = Number(ns.total_entries || 0);
    const belumTuntas = Number(ns.belum_tuntas || 0);
    const passedEntries = Math.max(0, totalNilaiEntries - belumTuntas);

    const subjectStats = nilaiBySubjectRows.map((r) => {
      const tot = Number(r.total_count || 0);
      const red = Number(r.red_count || 0);
      return {
        mapel_id: String(r.mapel_id),
        mapel_nama: String(r.mapel_nama || '-'),
        avg_score: Number(r.avg_score || 0),
        red_count: red,
        pass_pct: tot > 0 ? round1Local(((tot - red) / tot) * 100) : 100,
      };
    });

    const lowestSubjects = [...subjectStats]
      .sort((a, b) => a.avg_score - b.avg_score || b.red_count - a.red_count)
      .slice(0, 4);
    const highestSubjects = [...subjectStats]
      .sort((a, b) => b.avg_score - a.avg_score)
      .slice(0, 3)
      .map(({ mapel_id, mapel_nama, avg_score }) => ({ mapel_id, mapel_nama, avg_score }));

    const plAgg = pelanggaranAggRows[0] || {};
    const bkAgg = bkAggRows[0] || {};
    const prAgg = prestasiAggRows[0] || {};
    const bkTotal = Number(bkAgg.total_sessions || 0);
    const bkResolved = Number(bkAgg.resolved_cases || 0);

    const pklAgg = pklAggRows[0] || {};
    const ukkAgg = ukkAggRows[0] || {};
    const ukkTotal = Number(ukkAgg.total_cnt || 0);
    const trAgg = tracerAggRows[0] || {};
    const tracerFilled = Number(trAgg.tracer_filled || 0);
    const bekerjaCount = Number(trAgg.bekerja || 0);
    const kuliahCount = Number(trAgg.kuliah || 0);
    const wirausahaCount = Number(trAgg.wirausaha || 0);
    const mencariCount = Number(trAgg.mencari || 0);
    const absorbed = bekerjaCount + kuliahCount + wirausahaCount;

    return {
      academic: {
        period_label: totalNilaiEntries > 0 ? periodLabel : null,
        is_fallback_period: isFallbackPeriod,
        avg_score: totalNilaiEntries > 0 ? Number(ns.avg_score || 0) : null,
        pass_rate_pct: totalNilaiEntries > 0 ? round1Local((passedEntries / totalNilaiEntries) * 100) : null,
        default_kkm: Number(ns.avg_kkm || 75),
        students_graded: Number(nst.students_graded || 0),
        students_fully_passed: Number(nst.students_fully_passed || 0),
        students_with_red: Number(nst.students_with_red || 0),
        distribution: {
          unggul: Number(ns.unggul || 0),
          baik: Number(ns.baik || 0),
          tuntas: Number(ns.tuntas || 0),
          belum_tuntas: belumTuntas,
          total_entries: totalNilaiEntries,
        },
        lowest_subjects: lowestSubjects,
        highest_subjects: highestSubjects,
      },
      character: {
        pelanggaran_cases: Number(plAgg.total_cases || 0),
        pelanggaran_students: Number(plAgg.total_students || 0),
        pelanggaran_total_poin: Number(plAgg.total_poin || 0),
        top_pelanggaran_types: topPelanggaranRows.map((r) => ({
          jenis: String(r.jenis || 'Lainnya'),
          count: Number(r.cnt || 0),
        })),
        bk_total_sessions: bkTotal,
        bk_active_cases: Number(bkAgg.active_cases || 0),
        bk_resolved_cases: bkResolved,
        bk_resolution_pct: bkTotal > 0 ? round1Local((bkResolved / bkTotal) * 100) : null,
        prestasi_count: Number(prAgg.total_prestasi || 0),
        prestasi_students: Number(prAgg.total_students || 0),
        recent_prestasi: recentPrestasiRows.map((r) => ({
          nama_prestasi: String(r.nama_prestasi || '-'),
          nama_siswa: String(r.nama_siswa || '-'),
          kelas_nama: String(r.kelas_nama || '-'),
        })),
      },
      vocational: {
        is_vocational_school: isVocational,
        jenjang,
        pkl_total: Number(pklAgg.pkl_total || 0),
        pkl_aktif: Number(pklAgg.pkl_aktif || 0),
        pkl_selesai: Number(pklAgg.pkl_selesai || 0),
        pkl_mitra_count: Number(pklAgg.mitra_count || 0),
        ukk_certified_students: Number(ukkAgg.certified_students || 0),
        ukk_avg_score: ukkTotal > 0 ? Number(ukkAgg.avg_score || 0) : null,
        ukk_kompeten_pct:
          ukkTotal > 0 ? round1Local((Number(ukkAgg.kompeten_cnt || 0) / ukkTotal) * 100) : null,
        alumni_total: Number(alumniCountRows[0]?.alumni_total || 0),
        tracer_filled: tracerFilled,
        bekerja_count: bekerjaCount,
        kuliah_count: kuliahCount,
        wirausaha_count: wirausahaCount,
        mencari_count: mencariCount,
        absorption_pct: tracerFilled > 0 ? round1Local((absorbed / tracerFilled) * 100) : null,
      },
    };
  }
}
