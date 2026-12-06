import { Prisma } from '@prisma/client';
import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';

export type BkkReadinessTier = 'TIER_A' | 'TIER_B' | 'TIER_C';
export type BkkBkClearanceStatus = 'CLEAR' | 'PENDAMPINGAN';

export interface BkkTalentPoolItem {
  siswa_id: string;
  nama_siswa: string;
  nis: string | null;
  kelas_nama: string;
  jurusan_id: string | null;
  jurusan_nama: string;
  kbm_hadir_pct: number | null;
  alpa_count: number;
  nilai_pkl: number | null;
  predikat_pkl: string | null;
  mitra_pkl: string | null;
  nilai_ketarunaan: number | null;
  predikat_ketarunaan: string | null;
  avg_rapor: number | null;
  pelanggaran_poin: number;
  /** Status olahan BK non-sensitif (ZERO curhat/masalah sensitif yang terekspos ke BKK) */
  bk_status: BkkBkClearanceStatus;
  has_career_counseling: boolean;
  readiness_score: number;
  tier: BkkReadinessTier;
  recommendation_note: string;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export class BkkHolisticAnalyticsService {
  /**
   * Analitik Holistik BKK (Talent Pool Kelas Akhir 360°, Funnel Rekrutmen, Serapan BMW per Jurusan)
   * Privacy-by-Design: hanya mengonsumsi status olahan BK (CLEAR / PENDAMPINGAN + flag konseling karir),
   * tidak pernah mengekspos catatan sensitif konseling BK.
   */
  static async getBkkHolisticAnalytics(
    tenantId: string,
    query: { jurusan_id?: string } = {}
  ) {
    const jurusanId = query.jurusan_id || undefined;
    const cacheKey = `dashboard:holistic:bkk:v1:${tenantId}:${jurusanId || 'all'}`;

    return cacheService.getOrSet(
      cacheKey,
      async () => {
        // 1. Tentukan Tahun Pelajaran aktif & tingkat akhir (umumnya tingkat 12)
        const activeTp = await prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true, tahun: true },
        });

        const maxTingkatRow = await prisma.$queryRaw<any[]>(Prisma.sql`
          SELECT COALESCE(MAX(tingkat), 12)::int AS max_tingkat
          FROM "Kelas"
          WHERE tenant_id = ${tenantId}
        `);
        const targetTingkat = Number(maxTingkatRow[0]?.max_tingkat || 12);

        // 2. Tarik daftar siswa tingkat akhir (Kelas XII)
        const jurusanClause = jurusanId
          ? Prisma.sql`AND k.jurusan_id = ${jurusanId}`
          : Prisma.empty;

        const students = await prisma.$queryRaw<any[]>(Prisma.sql`
          SELECT
            s.id AS siswa_id,
            s.nama_siswa,
            s.nis,
            k.nama_kelas AS kelas_nama,
            k.jurusan_id,
            COALESCE(j.nama, 'Umum') AS jurusan_nama
          FROM "Siswa" s
          INNER JOIN "Kelas" k ON k.id = s.kelas_id
          LEFT JOIN "Jurusan" j ON j.id = k.jurusan_id
          WHERE s.tenant_id = ${tenantId}
            AND s.status = 'AKTIF'
            AND k.tingkat = ${targetTingkat}
            ${jurusanClause}
          ORDER BY k.nama_kelas ASC, s.nama_siswa ASC
        `);

        const siswaIds = students.map((s) => String(s.siswa_id));

        // 3. Tarik semua metrik 360° siswa + Funnel Rekrutmen + Serapan BMW secara paralel
        const [
          kbmRows,
          pklRows,
          ketarunaanRows,
          pelanggaranRows,
          bkRows,
          raporRows,
          lamaranRows,
          tracerRows,
          jurusanOptions,
        ] = await Promise.all([
          // a. Kehadiran KBM di TP aktif
          siswaIds.length > 0
            ? prisma.$queryRaw<any[]>(Prisma.sql`
                SELECT
                  a.siswa_id,
                  COUNT(*) FILTER (WHERE a.status IN ('HADIR', 'TERLAMBAT'))::int AS hadir_count,
                  COUNT(*) FILTER (WHERE a.status = 'ALPA')::int AS alpa_count,
                  COUNT(*)::int AS total_count
                FROM "AbsenSiswa" a
                INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
                WHERE a.tenant_id = ${tenantId}
                  AND a.siswa_id IN (${Prisma.join(siswaIds)})
                  AND s.jenis_kegiatan = 'KBM'
                  AND s.status <> 'MENDATANG'
                  ${activeTp?.id ? Prisma.sql`AND s.tahun_pelajaran_id = ${activeTp.id}` : Prisma.empty}
                GROUP BY a.siswa_id
              `).catch(() => [])
            : Promise.resolve([]),

          // b. Nilai & Mitra PKL terakhir per siswa
          siswaIds.length > 0
            ? prisma.$queryRaw<any[]>(Prisma.sql`
                SELECT DISTINCT ON (sp.siswa_id)
                  sp.siswa_id,
                  sp.nilai_akhir_pkl,
                  sp.predikat_pkl,
                  sp.status,
                  m.nama_perusahaan AS mitra_nama
                FROM "SiswaPkl" sp
                LEFT JOIN "MitraIndustri" m ON m.id = sp.mitra_id
                WHERE sp.tenant_id = ${tenantId}
                  AND sp.siswa_id IN (${Prisma.join(siswaIds)})
                  AND sp.status <> 'BATAL'
                ORDER BY sp.siswa_id, sp.updated_at DESC
              `).catch(() => [])
            : Promise.resolve([]),

          // c. Nilai Ketarunaan di TP aktif
          siswaIds.length > 0
            ? prisma.$queryRaw<any[]>(Prisma.sql`
                SELECT DISTINCT ON (kn.siswa_id)
                  kn.siswa_id,
                  kn.nilai_akhir,
                  kn.predikat
                FROM "KetarunaanNilaiSiswa" kn
                WHERE kn.tenant_id = ${tenantId}
                  AND kn.siswa_id IN (${Prisma.join(siswaIds)})
                  ${activeTp?.id ? Prisma.sql`AND kn.tahun_pelajaran_id = ${activeTp.id}` : Prisma.empty}
                ORDER BY kn.siswa_id, kn.updated_at DESC
              `).catch(() => [])
            : Promise.resolve([]),

          // d. Poin Pelanggaran di TP aktif
          siswaIds.length > 0
            ? prisma.$queryRaw<any[]>(Prisma.sql`
                SELECT
                  siswa_id,
                  COALESCE(SUM(poin), 0)::int AS total_poin
                FROM "PelanggaranSiswa"
                WHERE tenant_id = ${tenantId}
                  AND siswa_id IN (${Prisma.join(siswaIds)})
                  ${activeTp?.id ? Prisma.sql`AND (tahun_pelajaran_id = ${activeTp.id} OR tahun_pelajaran_id IS NULL)` : Prisma.empty}
                GROUP BY siswa_id
              `).catch(() => [])
            : Promise.resolve([]),

          // e. Status Olahan BK (HANYA count status PROSES & tipe KARIR — ZERO data sensitif)
          siswaIds.length > 0
            ? prisma.$queryRaw<any[]>(Prisma.sql`
                SELECT
                  siswa_id,
                  COUNT(*) FILTER (WHERE status = 'PROSES')::int AS active_count,
                  COUNT(*) FILTER (WHERE UPPER(COALESCE(tipe, '')) = 'KARIR')::int AS career_count
                FROM "KonselingSiswa"
                WHERE tenant_id = ${tenantId}
                  AND siswa_id IN (${Prisma.join(siswaIds)})
                  AND deleted_at IS NULL
                GROUP BY siswa_id
              `).catch(() => [])
            : Promise.resolve([]),

          // f. Rata-rata nilai rapor di TP aktif
          siswaIds.length > 0 && activeTp?.id
            ? prisma.$queryRaw<any[]>(Prisma.sql`
                SELECT
                  siswa_id,
                  ROUND(AVG(COALESCE(nilai_rapor_final, nilai))::numeric, 1)::float AS avg_rapor
                FROM "NilaiSiswa"
                WHERE tenant_id = ${tenantId}
                  AND siswa_id IN (${Prisma.join(siswaIds)})
                  AND tahun_pelajaran_id = ${activeTp.id}
                  AND COALESCE(nilai_rapor_final, nilai) > 0
                GROUP BY siswa_id
              `).catch(() => [])
            : Promise.resolve([]),

          // g. Funnel Rekrutmen BKK (HubinLamaran)
          prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              UPPER(COALESCE(status_seleksi, 'TERKIRIM')) AS status_seleksi,
              COUNT(*)::int AS total
            FROM "HubinLamaran"
            WHERE tenant_id = ${tenantId}
              AND deleted_at IS NULL
            GROUP BY UPPER(COALESCE(status_seleksi, 'TERKIRIM'))
          `).catch(() => []),

          // h. Serapan Alumni / Tracer Study (BMW per Jurusan)
          prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              COALESCE(j.id, 'UMUM') AS jurusan_id,
              COALESCE(j.nama, 'Umum / Lainnya') AS jurusan_nama,
              UPPER(COALESCE(t.status_alumni, 'BELUM_BEKERJA')) AS status_alumni,
              COUNT(*)::int AS total
            FROM "HubinTracerStudy" t
            LEFT JOIN "Siswa" s ON s.id = t.siswa_id
            LEFT JOIN "Kelas" k ON k.id = s.kelas_id
            LEFT JOIN "Jurusan" j ON j.id = k.jurusan_id
            WHERE t.tenant_id = ${tenantId}
            GROUP BY COALESCE(j.id, 'UMUM'), COALESCE(j.nama, 'Umum / Lainnya'), UPPER(COALESCE(t.status_alumni, 'BELUM_BEKERJA'))
          `).catch(() => []),

          // i. Opsi filter jurusan
          prisma.jurusan.findMany({
            where: { tenant_id: tenantId },
            select: { id: true, nama: true },
            orderBy: { nama: 'asc' },
          }),
        ]);

        const kbmMap = new Map(kbmRows.map((r) => [String(r.siswa_id), r]));
        const pklMap = new Map(pklRows.map((r) => [String(r.siswa_id), r]));
        const ketarunaanMap = new Map(ketarunaanRows.map((r) => [String(r.siswa_id), r]));
        const pelanggaranMap = new Map(pelanggaranRows.map((r) => [String(r.siswa_id), Number(r.total_poin || 0)]));
        const bkMap = new Map(bkRows.map((r) => [String(r.siswa_id), r]));
        const raporMap = new Map(raporRows.map((r) => [String(r.siswa_id), Number(r.avg_rapor || 0)]));

        // 4. Hitung Skor Kesiapan Kerja & Klasifikasi Tier (A / B / C)
        const talentPool: BkkTalentPoolItem[] = students.map((st) => {
          const id = String(st.siswa_id);
          const kbm = kbmMap.get(id);
          const pkl = pklMap.get(id);
          const kt = ketarunaanMap.get(id);
          const pelanggaranPoin = pelanggaranMap.get(id) ?? 0;
          const bk = bkMap.get(id);
          const avgRapor = raporMap.has(id) ? round1(raporMap.get(id)!) : null;

          const kbmTotal = Number(kbm?.total_count || 0);
          const kbmHadirPct = kbmTotal > 0 ? round1((Number(kbm?.hadir_count || 0) / kbmTotal) * 100) : null;
          const alpaCount = Number(kbm?.alpa_count || 0);
          const nilaiPkl = pkl?.nilai_akhir_pkl != null ? round1(Number(pkl.nilai_akhir_pkl)) : null;
          const nilaiKetarunaan = kt?.nilai_akhir != null && Number(kt.nilai_akhir) > 0 ? round1(Number(kt.nilai_akhir)) : null;

          const bkActive = Number(bk?.active_count || 0);
          const bkStatus: BkkBkClearanceStatus = bkActive > 0 ? 'PENDAMPINGAN' : 'CLEAR';
          const hasCareerCounseling = Number(bk?.career_count || 0) > 0;

          // Weighted score dari komponen yang tersedia
          let weightedSum = 0;
          let weightTotal = 0;
          if (kbmHadirPct !== null) {
            weightedSum += kbmHadirPct * 0.30;
            weightTotal += 0.30;
          }
          if (nilaiPkl !== null) {
            weightedSum += nilaiPkl * 0.30;
            weightTotal += 0.30;
          }
          if (nilaiKetarunaan !== null) {
            weightedSum += nilaiKetarunaan * 0.20;
            weightTotal += 0.20;
          }
          if (avgRapor !== null) {
            weightedSum += avgRapor * 0.20;
            weightTotal += 0.20;
          }

          const baseScore = weightTotal > 0 ? weightedSum / weightTotal : 75;
          const penalty = Math.min(25, pelanggaranPoin * 0.5) + (bkStatus === 'PENDAMPINGAN' ? 8 : 0);
          const readinessScore = round1(Math.max(0, Math.min(100, baseScore - penalty)));

          let tier: BkkReadinessTier = 'TIER_C';
          let recommendationNote = 'Perlu pendampingan sebelum penyaluran';

          if (readinessScore >= 82 && pelanggaranPoin === 0 && bkStatus === 'CLEAR') {
            tier = 'TIER_A';
            recommendationNote = 'Prioritas rekomendasi ke mitra DU/DI';
          } else if (readinessScore >= 70 && bkStatus === 'CLEAR' && pelanggaranPoin <= 20) {
            tier = 'TIER_B';
            recommendationNote =
              pelanggaranPoin > 0
                ? 'Siap salur dengan penguatan disiplin'
                : nilaiPkl === null
                ? 'Lengkapi penilaian PKL untuk naik Tier A'
                : 'Siap salur reguler';
          } else {
            tier = 'TIER_C';
            recommendationNote =
              bkStatus === 'PENDAMPINGAN'
                ? 'Koordinasi Guru BK sebelum direkomendasikan'
                : pelanggaranPoin > 20
                ? 'Tuntaskan pembinaan kedisiplinan'
                : 'Perlu penguatan kompetensi & kehadiran';
          }

          return {
            siswa_id: id,
            nama_siswa: String(st.nama_siswa || 'Siswa'),
            nis: st.nis ? String(st.nis) : null,
            kelas_nama: String(st.kelas_nama || '-'),
            jurusan_id: st.jurusan_id ? String(st.jurusan_id) : null,
            jurusan_nama: String(st.jurusan_nama || 'Umum'),
            kbm_hadir_pct: kbmHadirPct,
            alpa_count: alpaCount,
            nilai_pkl: nilaiPkl,
            predikat_pkl: pkl?.predikat_pkl ? String(pkl.predikat_pkl) : null,
            mitra_pkl: pkl?.mitra_nama ? String(pkl.mitra_nama) : null,
            nilai_ketarunaan: nilaiKetarunaan,
            predikat_ketarunaan: kt?.predikat ? String(kt.predikat) : null,
            avg_rapor: avgRapor,
            pelanggaran_poin: pelanggaranPoin,
            bk_status: bkStatus,
            has_career_counseling: hasCareerCounseling,
            readiness_score: readinessScore,
            tier,
            recommendation_note: recommendationNote,
          };
        });

        // Sort: Tier A dulu, lalu skor tertinggi
        const tierOrder: Record<BkkReadinessTier, number> = { TIER_A: 1, TIER_B: 2, TIER_C: 3 };
        talentPool.sort((a, b) => {
          if (tierOrder[a.tier] !== tierOrder[b.tier]) return tierOrder[a.tier] - tierOrder[b.tier];
          return b.readiness_score - a.readiness_score;
        });

        const tierSummary = {
          TIER_A: talentPool.filter((t) => t.tier === 'TIER_A').length,
          TIER_B: talentPool.filter((t) => t.tier === 'TIER_B').length,
          TIER_C: talentPool.filter((t) => t.tier === 'TIER_C').length,
          bk_pendampingan: talentPool.filter((t) => t.bk_status === 'PENDAMPINGAN').length,
          career_counseled: talentPool.filter((t) => t.has_career_counseling).length,
        };

        // 5. Funnel Rekrutmen
        const funnelCounts = {
          terkirim: 0,
          seleksi: 0,
          interview: 0,
          diterima: 0,
          ditolak: 0,
          total: 0,
        };
        for (const r of lamaranRows) {
          const st = String(r.status_seleksi || '');
          const cnt = Number(r.total || 0);
          funnelCounts.total += cnt;
          if (st === 'TERKIRIM' || st === 'MELAMAR' || st === 'PENDING') funnelCounts.terkirim += cnt;
          else if (st === 'SELEKSI') funnelCounts.seleksi += cnt;
          else if (st === 'INTERVIEW' || st === 'TES') funnelCounts.interview += cnt;
          else if (st === 'DITERIMA') funnelCounts.diterima += cnt;
          else if (st === 'DITOLAK') funnelCounts.ditolak += cnt;
        }
        const acceptanceRatePct =
          funnelCounts.total > 0 ? round1((funnelCounts.diterima / funnelCounts.total) * 100) : null;

        // 6. Serapan Alumni BMW per Jurusan
        const bmwTotals = { bekerja: 0, kuliah: 0, wirausaha: 0, belum: 0, total: 0 };
        const bmwJurusanMap = new Map<
          string,
          { jurusan_id: string; jurusan_nama: string; bekerja: number; kuliah: number; wirausaha: number; belum: number; total: number }
        >();

        for (const r of tracerRows) {
          const jId = String(r.jurusan_id || 'UMUM');
          const jNama = String(r.jurusan_nama || 'Umum');
          const st = String(r.status_alumni || '');
          const cnt = Number(r.total || 0);

          let row = bmwJurusanMap.get(jId);
          if (!row) {
            row = { jurusan_id: jId, jurusan_nama: jNama, bekerja: 0, kuliah: 0, wirausaha: 0, belum: 0, total: 0 };
            bmwJurusanMap.set(jId, row);
          }

          row.total += cnt;
          bmwTotals.total += cnt;

          if (st.includes('KERJA') && !st.includes('BELUM')) {
            row.bekerja += cnt;
            bmwTotals.bekerja += cnt;
          } else if (st.includes('KULIAH') || st.includes('LANJUT') || st.includes('STUDI')) {
            row.kuliah += cnt;
            bmwTotals.kuliah += cnt;
          } else if (st.includes('WIRAUSAHA') || st.includes('USAHA')) {
            row.wirausaha += cnt;
            bmwTotals.wirausaha += cnt;
          } else {
            row.belum += cnt;
            bmwTotals.belum += cnt;
          }
        }

        const bmwByJurusan = Array.from(bmwJurusanMap.values())
          .map((j) => ({
            ...j,
            absorbed_pct: j.total > 0 ? round1(((j.bekerja + j.kuliah + j.wirausaha) / j.total) * 100) : 0,
          }))
          .sort((a, b) => b.absorbed_pct - a.absorbed_pct);

        const bmwAbsorbedPct =
          bmwTotals.total > 0
            ? round1(((bmwTotals.bekerja + bmwTotals.kuliah + bmwTotals.wirausaha) / bmwTotals.total) * 100)
            : null;

        return {
          meta: {
            tahun_pelajaran: activeTp?.tahun || '-',
            target_tingkat: targetTingkat,
            total_candidates: talentPool.length,
          },
          summary: {
            ...tierSummary,
            avg_readiness_score:
              talentPool.length > 0
                ? round1(talentPool.reduce((acc, t) => acc + t.readiness_score, 0) / talentPool.length)
                : null,
          },
          funnel: {
            ...funnelCounts,
            acceptance_rate_pct: acceptanceRatePct,
          },
          bmw: {
            ...bmwTotals,
            absorbed_pct: bmwAbsorbedPct,
            by_jurusan: bmwByJurusan,
          },
          jurusan_options: jurusanOptions,
          talent_pool: talentPool,
        };
      },
      300
    );
  }
}
