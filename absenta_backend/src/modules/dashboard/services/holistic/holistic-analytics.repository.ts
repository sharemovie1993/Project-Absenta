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
}

export interface PeriodSummaryRaw {
  kbm: AttendanceStatusCounts;
  non_kbm: AttendanceStatusCounts;
  total_records: number;
  live_records: number;
  live_late_records: number;
  total_late_minutes: number;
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

/**
 * SQL Pushdown Exclusion untuk Periode Operasional KBM (PKL / NON_KBM).
 * Memastikan kelas yang sedang PKL (misal Kelas XII) atau periode NON_KBM
 * TIDAK pernah dihitung sebagai Alpa Siswa maupun Jam Kosong Guru di Analitik Holistik.
 */
function buildOperationalExclusionSql() {
  return Prisma.sql`NOT (
    s.jenis_kegiatan = 'KBM'
    AND EXISTS (
      SELECT 1
      FROM "PeriodeOperasionalKbm" p
      WHERE p.tenant_id = s.tenant_id
        AND p.aktif = true
        AND p.tipe IN ('PKL', 'NON_KBM')
        AND (s.tanggal AT TIME ZONE 'Asia/Jakarta')::date >= p.tanggal_mulai
        AND (s.tanggal AT TIME ZONE 'Asia/Jakarta')::date <= p.tanggal_selesai
        AND (p.target_semua_kelas = true OR s.kelas_id = ANY(p.target_kelas_ids))
    )
  )`;
}

function buildStudentWhereSql(f: HolisticFilterParams) {
  const clauses: Prisma.Sql[] = [
    Prisma.sql`a.tenant_id = ${f.tenantId}`,
    Prisma.sql`s.tanggal >= ${f.startDate}`,
    Prisma.sql`s.tanggal <= ${f.endDate}`,
    Prisma.sql`s.status <> 'MENDATANG'`,
    buildOperationalExclusionSql(),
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
          j.nama_jurusan AS jurusan_nama,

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
                 k.jurusan_id, j.nama_jurusan
      `),
      // Hanya tarik tanggal ALPA unik per siswa (sangat kecil & cepat untuk hitung Alpa Streak)
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT DISTINCT
          a.siswa_id,
          TO_CHAR(s.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS tgl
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
    const whereSql = buildStudentWhereSql(f);
    const truncExpr =
      granularity === 'month'
        ? Prisma.sql`TO_CHAR(DATE_TRUNC('month', s.tanggal AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM')`
        : granularity === 'week'
        ? Prisma.sql`TO_CHAR(DATE_TRUNC('week', s.tanggal AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM-DD')`
        : Prisma.sql`TO_CHAR(s.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`;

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
        GROUP BY bucket
        ORDER BY bucket ASC
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COALESCE(k.id, a.kelas_id_snapshot, 'unknown') AS unit_id,
          COALESCE(k.nama_kelas, a.kelas_nama_snapshot, '-') AS unit_nama,
          COALESCE(k.tingkat, a.tingkat_snapshot) AS tingkat,
          COUNT(*)::int AS total_records,
          COUNT(*) FILTER (WHERE a.status IN ('HADIR', 'TERLAMBAT'))::int AS hadir_count,
          COUNT(*) FILTER (WHERE a.status = 'ALPA')::int AS alpa_count,
          COUNT(*) FILTER (WHERE a.status = 'SAKIT')::int AS sakit_count,
          COUNT(*) FILTER (WHERE a.status = 'IZIN')::int AS izin_count
        FROM "AbsenSiswa" a
        INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
        LEFT JOIN "Siswa" st ON st.id = a.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id)
        WHERE ${whereSql}
        GROUP BY unit_id, unit_nama, tingkat
        HAVING COUNT(*) > 0
        ORDER BY (COUNT(*) FILTER (WHERE a.status = 'ALPA')::float / NULLIF(COUNT(*), 0)) DESC
        LIMIT 20
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COALESCE(j.id, 'umum') AS unit_id,
          COALESCE(j.nama_jurusan, 'Umum / Tanpa Jurusan') AS unit_nama,
          COUNT(*)::int AS total_records,
          COUNT(*) FILTER (WHERE a.status IN ('HADIR', 'TERLAMBAT'))::int AS hadir_count,
          COUNT(*) FILTER (WHERE a.status = 'ALPA')::int AS alpa_count,
          COUNT(*) FILTER (WHERE a.status = 'SAKIT')::int AS sakit_count,
          COUNT(*) FILTER (WHERE a.status = 'IZIN')::int AS izin_count
        FROM "AbsenSiswa" a
        INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
        LEFT JOIN "Siswa" st ON st.id = a.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id)
        LEFT JOIN "Jurusan" j ON j.id = k.jurusan_id
        WHERE ${whereSql}
        GROUP BY unit_id, unit_nama
        HAVING COUNT(*) > 0
        ORDER BY (COUNT(*) FILTER (WHERE a.status = 'ALPA')::float / NULLIF(COUNT(*), 0)) DESC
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
        LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id)
        WHERE ${whereSql} AND s.jenis_kegiatan = 'KBM'
        GROUP BY m.id, m.nama_mapel
        HAVING COUNT(*) > 0
        ORDER BY (COUNT(*) FILTER (WHERE a.status = 'ALPA')::float / NULLIF(COUNT(*), 0)) DESC
        LIMIT 10
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          EXTRACT(DOW FROM (s.tanggal AT TIME ZONE 'Asia/Jakarta'))::int AS day_of_week,
          COUNT(*)::int AS total_records,
          COUNT(*) FILTER (WHERE a.status = 'ALPA')::int AS alpa_count,
          COUNT(*) FILTER (WHERE a.status NOT IN ('HADIR', 'TERLAMBAT'))::int AS non_hadir_count
        FROM "AbsenSiswa" a
        INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
        LEFT JOIN "Siswa" st ON st.id = a.siswa_id
        LEFT JOIN "Kelas" k ON k.id = COALESCE(a.kelas_id_snapshot, st.kelas_id)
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
        tingkat: r.tingkat !== null && r.tingkat !== undefined ? Number(r.tingkat) : null,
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

    const truncExpr =
      granularity === 'month'
        ? Prisma.sql`TO_CHAR(DATE_TRUNC('month', s.tanggal AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM')`
        : granularity === 'week'
        ? Prisma.sql`TO_CHAR(DATE_TRUNC('week', s.tanggal AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM-DD')`
        : Prisma.sql`TO_CHAR(s.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`;

    const opExclusionSql = buildOperationalExclusionSql();

    const [agRows, gerbangRows, impactRows, trendRows, dayRows] = await Promise.all([
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          g.id AS guru_id,
          g.nama_guru,
          g.nip,
          COALESCE(SUM(COALESCE(s.slot_kbm, 1)), 0)::int AS jp_rencana,
          COALESCE(SUM(COALESCE(s.slot_kbm, 1)) FILTER (WHERE UPPER(ag.status) IN ('HADIR', 'TERLAMBAT')), 0)::int AS jp_terlaksana,
          COUNT(*) FILTER (WHERE UPPER(ag.status) IN ('HADIR', 'TERLAMBAT'))::int AS kbm_hadir,
          COUNT(*) FILTER (WHERE UPPER(ag.status) = 'SAKIT')::int AS kbm_sakit,
          COUNT(*) FILTER (WHERE UPPER(ag.status) = 'IZIN')::int AS kbm_izin,
          COUNT(*) FILTER (WHERE UPPER(ag.status) IN ('ALPA', 'TIDAK_HADIR', 'BELUM HADIR', 'BELUM_HADIR'))::int AS kbm_alpa,
          COUNT(*) FILTER (WHERE UPPER(ag.status) IN ('DISPEN', 'PENUGASAN', 'DINAS_LUAR'))::int AS kbm_dispen,
          COUNT(*) FILTER (WHERE s.sumber_sesi <> 'MANUAL' OR (ag.waktu_tap IS NOT NULL AND COALESCE(s.keterangan, '') NOT ILIKE '%Backfill%'))::int AS live_records,
          COUNT(*) FILTER (WHERE (s.sumber_sesi <> 'MANUAL' OR (ag.waktu_tap IS NOT NULL AND COALESCE(s.keterangan, '') NOT ILIKE '%Backfill%')) AND (ag.is_terlambat = true OR UPPER(ag.status) = 'TERLAMBAT'))::int AS live_late_records,
          COALESCE(SUM(ag.menit_keterlambatan) FILTER (WHERE (s.sumber_sesi <> 'MANUAL' OR (ag.waktu_tap IS NOT NULL AND COALESCE(s.keterangan, '') NOT ILIKE '%Backfill%')) AND ag.is_terlambat = true), 0)::int AS total_late_minutes
        FROM "AbsenGuru" ag
        INNER JOIN "SesiAbsensi" s ON s.id = ag.sesi_id
        INNER JOIN "Guru" g ON g.id = ag.guru_id
        LEFT JOIN "Kelas" k ON k.id = s.kelas_id
        WHERE ag.tenant_id = ${f.tenantId}
          AND s.jenis_kegiatan = 'KBM'
          AND s.status <> 'MENDATANG'
          AND s.tanggal >= ${f.startDate}
          AND s.tanggal <= ${f.endDate}
          AND ${opExclusionSql}
          ${kelasScopeSql}
        GROUP BY g.id, g.nama_guru, g.nip
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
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
        SELECT
          s.kelas_id,
          COALESCE(k.nama_kelas, '-') AS kelas_nama,
          s.mapel_id,
          COALESCE(m.nama_mapel, '-') AS mapel_nama,
          COUNT(*)::int AS missed_sessions,
          COALESCE(SUM(COALESCE(s.slot_kbm, 1)), 0)::int AS missed_jp
        FROM "AbsenGuru" ag
        INNER JOIN "SesiAbsensi" s ON s.id = ag.sesi_id
        LEFT JOIN "Kelas" k ON k.id = s.kelas_id
        LEFT JOIN "Mapel" m ON m.id = s.mapel_id
        WHERE ag.tenant_id = ${f.tenantId}
          AND s.jenis_kegiatan = 'KBM'
          AND s.status <> 'MENDATANG'
          AND s.tanggal >= ${f.startDate}
          AND s.tanggal <= ${f.endDate}
          AND UPPER(ag.status) NOT IN ('HADIR', 'TERLAMBAT')
          AND ${opExclusionSql}
          ${kelasScopeSql}
        GROUP BY s.kelas_id, k.nama_kelas, s.mapel_id, m.nama_mapel
        ORDER BY missed_jp DESC
        LIMIT 20
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          ${truncExpr} AS bucket,
          COALESCE(SUM(COALESCE(s.slot_kbm, 1)) FILTER (WHERE UPPER(ag.status) IN ('HADIR', 'TERLAMBAT')), 0)::int AS jp_terlaksana,
          COALESCE(SUM(COALESCE(s.slot_kbm, 1)) FILTER (WHERE UPPER(ag.status) NOT IN ('HADIR', 'TERLAMBAT')), 0)::int AS jp_missed,
          COUNT(*) FILTER (WHERE UPPER(ag.status) IN ('HADIR', 'TERLAMBAT'))::int AS hadir_count,
          COUNT(*)::int AS total_count
        FROM "AbsenGuru" ag
        INNER JOIN "SesiAbsensi" s ON s.id = ag.sesi_id
        LEFT JOIN "Kelas" k ON k.id = s.kelas_id
        WHERE ag.tenant_id = ${f.tenantId}
          AND s.jenis_kegiatan = 'KBM'
          AND s.status <> 'MENDATANG'
          AND s.tanggal >= ${f.startDate}
          AND s.tanggal <= ${f.endDate}
          AND ${opExclusionSql}
          ${kelasScopeSql}
        GROUP BY bucket
        ORDER BY bucket ASC
      `),
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          EXTRACT(DOW FROM (s.tanggal AT TIME ZONE 'Asia/Jakarta'))::int AS day_of_week,
          COUNT(*)::int AS total_records,
          COUNT(*) FILTER (WHERE UPPER(ag.status) IN ('ALPA', 'TIDAK_HADIR', 'BELUM HADIR', 'BELUM_HADIR'))::int AS alpa_count,
          COUNT(*) FILTER (WHERE UPPER(ag.status) NOT IN ('HADIR', 'TERLAMBAT'))::int AS non_hadir_count
        FROM "AbsenGuru" ag
        INNER JOIN "SesiAbsensi" s ON s.id = ag.sesi_id
        LEFT JOIN "Kelas" k ON k.id = s.kelas_id
        WHERE ag.tenant_id = ${f.tenantId}
          AND s.jenis_kegiatan = 'KBM'
          AND s.status <> 'MENDATANG'
          AND s.tanggal >= ${f.startDate}
          AND s.tanggal <= ${f.endDate}
          AND ${opExclusionSql}
          ${kelasScopeSql}
        GROUP BY day_of_week
        ORDER BY day_of_week ASC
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
}
