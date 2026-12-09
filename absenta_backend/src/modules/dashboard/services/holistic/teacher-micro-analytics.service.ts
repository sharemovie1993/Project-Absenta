import { Prisma } from '@prisma/client';
import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { formatMapelUnitLabel } from '@/utils/mapel-unit-label.utils';

export type TeacherMicroDiagnosis =
  | 'BUTUH_REMEDIAL_MATERI'
  | 'MASALAH_KEHADIRAN'
  | 'RAWAN_ALPA'
  | 'TUNTAS_AMAN';

export interface TeacherMicroClassRow {
  kelas_id: string;
  nama_kelas: string;
  mapel_id: string;
  nama_mapel: string;
  total_siswa: number;
  avg_hadir_pct: number | null;
  avg_nilai: number | null;
  merah_count: number;
  tuntas_count: number;
  alpa_total: number;
}

export interface TeacherMicroStudentRow {
  siswa_id: string;
  nama_siswa: string;
  nis: string | null;
  kelas_id: string;
  nama_kelas: string;
  mapel_id: string;
  nama_mapel: string;
  hadir_pct: number | null;
  alpa_count: number;
  nilai: number | null;
  diagnosis: TeacherMicroDiagnosis;
  action_hint: string;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export class TeacherMicroAnalyticsService {
  /**
   * Analitik Mikro Guru Pengampu:
   * - Korelasi Kehadiran vs Nilai khusus Mapel & Kelas yang diampu guru tersebut
   * - Perbandingan performa antar-kelas yang diampu
   */
  static async getTeacherMicroAnalytics(
    tenantId: string,
    userId: string,
    query: {
      guru_id?: string;
      tahun_pelajaran_id?: string;
      semester_id?: string;
      kkm?: number | string;
    } = {}
  ) {
    let guruId = query.guru_id || '';
    if (!guruId && userId) {
      const guruRow = await prisma.guru.findFirst({
        where: { tenant_id: tenantId, user_id: userId },
        select: { id: true },
      });
      guruId = guruRow?.id || '';
    }

    if (!guruId) {
      return {
        meta: { guru_id: null, kkm: 70, total_kelas_mapel: 0, total_siswa: 0 },
        summary: { butuh_remedial_materi: 0, masalah_kehadiran: 0, rawan_alpa: 0, tuntas_aman: 0 },
        class_comparison: [],
        priority_students: [],
      };
    }

    const kkm = Math.max(50, Math.min(95, Number(query.kkm) || 70));

    // Resolve TP & Semester aktif jika tidak dikirim
    let tpId = query.tahun_pelajaran_id || '';
    let semId = query.semester_id || '';
    if (!tpId || !semId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: {
          id: true,
          Semester: { where: { is_active: true }, select: { id: true }, take: 1 },
        },
      });
      if (!tpId) tpId = activeTp?.id || '';
      if (!semId) semId = activeTp?.Semester?.[0]?.id || '';
    }

    const cacheKey = `dashboard:holistic:teacher-micro:v2:${tenantId}:${guruId}:${tpId}:${semId}:${kkm}`;

    return cacheService.getOrSet(
      cacheKey,
      async () => {
        // 1. Ambil pasangan (kelas_id, mapel_id) yang diampu guru ini pada TP aktif
        const assignments = await prisma.$queryRaw<any[]>(Prisma.sql`
          SELECT DISTINCT ON (jk.kelas_id, jk.mapel_id)
            jk.kelas_id,
            k.nama_kelas,
            jk.mapel_id,
            m.nama_mapel,
            up.nama_unit AS unit_nama
          FROM "JadwalKBM" jk
          INNER JOIN "Kelas" k ON k.id = jk.kelas_id
          INNER JOIN "Mapel" m ON m.id = jk.mapel_id
          LEFT JOIN "UnitPengajaran" up ON up.id = jk.unit_pengajaran_id
          WHERE jk.tenant_id = ${tenantId}
            AND (jk.guru_id = ${guruId} OR jk.guru_pelaksana_id = ${guruId} OR up.guru_id = ${guruId})
            ${tpId ? Prisma.sql`AND jk.tahun_pelajaran_id = ${tpId}` : Prisma.empty}
          ORDER BY jk.kelas_id, jk.mapel_id, (CASE WHEN up.nama_unit IS NOT NULL THEN 0 ELSE 1 END), jk.created_at DESC
        `);

        if (assignments.length === 0) {
          return {
            meta: { guru_id: guruId, kkm, total_kelas_mapel: 0, total_siswa: 0 },
            summary: { butuh_remedial_materi: 0, masalah_kehadiran: 0, rawan_alpa: 0, tuntas_aman: 0 },
            class_comparison: [],
            priority_students: [],
          };
        }

        const kelasIds = Array.from(new Set(assignments.map((a) => String(a.kelas_id))));
        const mapelIds = Array.from(new Set(assignments.map((a) => String(a.mapel_id))));
        const validPairSet = new Set(assignments.map((a) => `${a.kelas_id}::${a.mapel_id}`));

        // 2. Tarik siswa aktif di kelas-kelas tersebut, kehadiran KBM mapel tersebut, dan nilai mapel tersebut
        const [studentRows, absenRows, nilaiRows] = await Promise.all([
          prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              s.id AS siswa_id,
              s.nama_siswa,
              s.nis,
              s.kelas_id,
              k.nama_kelas
            FROM "Siswa" s
            INNER JOIN "Kelas" k ON k.id = s.kelas_id
            WHERE s.tenant_id = ${tenantId}
              AND s.status = 'AKTIF'
              AND s.kelas_id IN (${Prisma.join(kelasIds)})
            ORDER BY k.nama_kelas ASC, s.nama_siswa ASC
          `),

          prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              a.siswa_id,
              s.kelas_id,
              s.mapel_id,
              COUNT(*) FILTER (WHERE a.status IN ('HADIR', 'TERLAMBAT'))::int AS hadir_count,
              COUNT(*) FILTER (WHERE a.status = 'ALPA')::int AS alpa_count,
              COUNT(*)::int AS total_count
            FROM "AbsenSiswa" a
            INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
            WHERE a.tenant_id = ${tenantId}
              AND s.jenis_kegiatan = 'KBM'
              AND s.status <> 'MENDATANG'
              AND s.kelas_id IN (${Prisma.join(kelasIds)})
              AND s.mapel_id IN (${Prisma.join(mapelIds)})
              ${tpId ? Prisma.sql`AND s.tahun_pelajaran_id = ${tpId}` : Prisma.empty}
            GROUP BY a.siswa_id, s.kelas_id, s.mapel_id
          `).catch(() => []),

          tpId
            ? prisma.$queryRaw<any[]>(Prisma.sql`
                SELECT
                  siswa_id,
                  mapel_id,
                  COALESCE(nilai_rapor_final, nilai_akhir_sumatif, rata_rata_sumatif, nilai)::float AS skor
                FROM "NilaiSiswa"
                WHERE tenant_id = ${tenantId}
                  AND tahun_pelajaran_id = ${tpId}
                  ${semId ? Prisma.sql`AND semester_id = ${semId}` : Prisma.empty}
                  AND mapel_id IN (${Prisma.join(mapelIds)})
                  AND COALESCE(nilai_rapor_final, nilai_akhir_sumatif, rata_rata_sumatif, nilai) > 0
              `).catch(() => [])
            : Promise.resolve([]),
        ]);

        const absenMap = new Map<string, { hadir: number; alpa: number; total: number }>();
        for (const r of absenRows) {
          const key = `${r.siswa_id}::${r.kelas_id}::${r.mapel_id}`;
          absenMap.set(key, {
            hadir: Number(r.hadir_count || 0),
            alpa: Number(r.alpa_count || 0),
            total: Number(r.total_count || 0),
          });
        }

        const nilaiMap = new Map<string, number>();
        for (const r of nilaiRows) {
          const key = `${r.siswa_id}::${r.mapel_id}`;
          const val = Number(r.skor || 0);
          if (val > 0) nilaiMap.set(key, round1(val));
        }

        // 3. Evaluasi Korelasi per (Siswa × Kelas × Mapel) dan agregasi per (Kelas × Mapel)
        const summary = {
          butuh_remedial_materi: 0,
          masalah_kehadiran: 0,
          rawan_alpa: 0,
          tuntas_aman: 0,
        };

        const classMap = new Map<
          string,
          {
            kelas_id: string;
            nama_kelas: string;
            mapel_id: string;
            nama_mapel: string;
            total_siswa: number;
            hadir_pct_sum: number;
            hadir_pct_count: number;
            nilai_sum: number;
            nilai_count: number;
            merah_count: number;
            tuntas_count: number;
            alpa_total: number;
          }
        >();

        for (const a of assignments) {
          const pairKey = `${a.kelas_id}::${a.mapel_id}`;
          classMap.set(pairKey, {
            kelas_id: String(a.kelas_id),
            nama_kelas: String(a.nama_kelas),
            mapel_id: String(a.mapel_id),
            nama_mapel: formatMapelUnitLabel(String(a.nama_mapel), a.unit_nama ? String(a.unit_nama) : null),
            total_siswa: 0,
            hadir_pct_sum: 0,
            hadir_pct_count: 0,
            nilai_sum: 0,
            nilai_count: 0,
            merah_count: 0,
            tuntas_count: 0,
            alpa_total: 0,
          });
        }

        const priorityStudents: TeacherMicroStudentRow[] = [];

        for (const st of studentRows) {
          const sId = String(st.siswa_id);
          const kId = String(st.kelas_id);

          for (const a of assignments) {
            if (String(a.kelas_id) !== kId) continue;
            const mId = String(a.mapel_id);
            const pairKey = `${kId}::${mId}`;
            if (!validPairSet.has(pairKey)) continue;

            const cAgg = classMap.get(pairKey)!;
            cAgg.total_siswa += 1;

            const abs = absenMap.get(`${sId}::${kId}::${mId}`);
            const hadirPct = abs && abs.total > 0 ? round1((abs.hadir / abs.total) * 100) : null;
            const alpaCount = abs?.alpa ?? 0;
            const nilai = nilaiMap.has(`${sId}::${mId}`) ? nilaiMap.get(`${sId}::${mId}`)! : null;

            if (hadirPct !== null) {
              cAgg.hadir_pct_sum += hadirPct;
              cAgg.hadir_pct_count += 1;
            }
            cAgg.alpa_total += alpaCount;

            if (nilai !== null) {
              cAgg.nilai_sum += nilai;
              cAgg.nilai_count += 1;
              if (nilai < kkm) cAgg.merah_count += 1;
              else cAgg.tuntas_count += 1;
            }

            // Diagnosa korelasi kehadiran vs nilai
            const isLowScore = nilai !== null && nilai < kkm;
            const isHighAlpa = alpaCount >= 2 || (hadirPct !== null && hadirPct < 80);

            let diagnosis: TeacherMicroDiagnosis = 'TUNTAS_AMAN';
            let actionHint = 'Pertahankan performa';

            if (isLowScore && isHighAlpa) {
              diagnosis = 'MASALAH_KEHADIRAN';
              actionHint = 'Koordinasi Wali Kelas (absen tinggi hambat nilai)';
              summary.masalah_kehadiran += 1;
            } else if (isLowScore && !isHighAlpa) {
              diagnosis = 'BUTUH_REMEDIAL_MATERI';
              actionHint = 'Hadir baik — fokus remedial / pendampingan materi';
              summary.butuh_remedial_materi += 1;
            } else if (!isLowScore && isHighAlpa) {
              diagnosis = 'RAWAN_ALPA';
              actionHint = 'Ingatkan kehadiran sebelum nilai ikut turun';
              summary.rawan_alpa += 1;
            } else if (nilai !== null) {
              summary.tuntas_aman += 1;
            }

            if (diagnosis !== 'TUNTAS_AMAN') {
              priorityStudents.push({
                siswa_id: sId,
                nama_siswa: String(st.nama_siswa || 'Siswa'),
                nis: st.nis ? String(st.nis) : null,
                kelas_id: kId,
                nama_kelas: String(a.nama_kelas),
                mapel_id: mId,
                nama_mapel: formatMapelUnitLabel(String(a.nama_mapel), a.unit_nama ? String(a.unit_nama) : null),
                hadir_pct: hadirPct,
                alpa_count: alpaCount,
                nilai,
                diagnosis,
                action_hint: actionHint,
              });
            }
          }
        }

        const diagRank: Record<TeacherMicroDiagnosis, number> = {
          MASALAH_KEHADIRAN: 1,
          BUTUH_REMEDIAL_MATERI: 2,
          RAWAN_ALPA: 3,
          TUNTAS_AMAN: 4,
        };
        priorityStudents.sort((a, b) => {
          if (diagRank[a.diagnosis] !== diagRank[b.diagnosis]) {
            return diagRank[a.diagnosis] - diagRank[b.diagnosis];
          }
          return (a.nilai ?? 100) - (b.nilai ?? 100);
        });

        const classComparison: TeacherMicroClassRow[] = Array.from(classMap.values())
          .map((c) => ({
            kelas_id: c.kelas_id,
            nama_kelas: c.nama_kelas,
            mapel_id: c.mapel_id,
            nama_mapel: c.nama_mapel,
            total_siswa: c.total_siswa,
            avg_hadir_pct: c.hadir_pct_count > 0 ? round1(c.hadir_pct_sum / c.hadir_pct_count) : null,
            avg_nilai: c.nilai_count > 0 ? round1(c.nilai_sum / c.nilai_count) : null,
            merah_count: c.merah_count,
            tuntas_count: c.tuntas_count,
            alpa_total: c.alpa_total,
          }))
          .sort((a, b) => (a.avg_nilai ?? 100) - (b.avg_nilai ?? 100));

        return {
          meta: {
            guru_id: guruId,
            kkm,
            total_kelas_mapel: classComparison.length,
            total_siswa: studentRows.length,
          },
          summary,
          class_comparison: classComparison,
          priority_students: priorityStudents.slice(0, 40),
        };
      },
      180
    );
  }
}
