import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { round1 } from '@/modules/dashboard/services/holistic/holistic-analytics.engine';
import {
  INSIGHT_CACHE_TTL,
  INSIGHT_MIN,
  distributionPct,
  insightCacheKey,
  loadInsightToggles,
  resolveStatPeriod,
  type InsightEnvelope,
} from './insight-common';

export interface PublicEkologiStats {
  period_label: string;
  zona_aktif: number;
  kader_aktif: number;
  total_inspeksi: number;
  avg_skor_inspeksi: number | null; // 0..100
  inspeksi_aspek: {
    kebersihan: number; // 0..25
    sanitasi: number; // 0..25
    air: number; // 0..25
    energi: number; // 0..25
  } | null;
  bank_sampah: {
    total_kg: number;
    total_transaksi: number;
    by_jenis: Array<{ jenis: string; label: string; kg: number }>;
  };
  tanaman: {
    total_pohon: number;
    sehat_count: number;
  };
  aksi_verified: {
    total: number;
    by_aspek: Array<{ aspek: string; label: string; count: number }>;
  };
  predikat_pct: { A: number; B: number; C: number; D: number } | null;
}

const JENIS_SAMPAH_LABEL: Record<string, string> = {
  ORGANIK: 'Organik',
  PLASTIK: 'Plastik',
  KERTAS: 'Kertas',
  LOGAM_KACA: 'Logam & Kaca',
  LIMBAH_BENGKEL_B3: 'Limbah Bengkel/B3',
  LAINNYA: 'Lainnya',
};

const ASPEK_PRLH_LABEL: Record<string, string> = {
  KEBERSIHAN_SANITASI: 'Kebersihan & Sanitasi',
  PENGELOLAAN_SAMPAH: 'Pengelolaan Sampah',
  PENANAMAN_TANAMAN: 'Penanaman & Taman',
  KONSERVASI_AIR: 'Konservasi Air',
  KONSERVASI_ENERGI: 'Konservasi Energi',
  INOVASI_AKSI: 'Inovasi Aksi PRLH',
};

export function buildEkologiStats(input: {
  period_label: string;
  zona_aktif: number;
  kader_aktif: number;
  total_inspeksi: number;
  avg_skor_total: number | null;
  avg_kebersihan: number;
  avg_sanitasi: number;
  avg_air: number;
  avg_energi: number;
  sampah_total_kg: number;
  sampah_total_tx: number;
  sampah_by_jenis: Array<{ jenis: string; kg: number }>;
  tanaman_total: number;
  tanaman_sehat: number;
  aksi_total: number;
  aksi_by_aspek: Array<{ aspek: string; count: number }>;
  rekap_total: number;
  predikat_counts: Record<string, number>;
}): PublicEkologiStats | null {
  const hasAnySignal =
    input.zona_aktif > 0 ||
    input.total_inspeksi > 0 ||
    input.sampah_total_tx > 0 ||
    input.tanaman_total > 0 ||
    input.aksi_total > 0 ||
    input.rekap_total >= INSIGHT_MIN.ekologiStudents;

  if (!hasAnySignal) return null;

  const predikat_pct =
    input.rekap_total >= INSIGHT_MIN.ekologiStudents
      ? (distributionPct(input.predikat_counts, ['A', 'B', 'C', 'D']) as {
          A: number;
          B: number;
          C: number;
          D: number;
        })
      : null;

  return {
    period_label: input.period_label,
    zona_aktif: input.zona_aktif,
    kader_aktif: input.kader_aktif,
    total_inspeksi: input.total_inspeksi,
    avg_skor_inspeksi: input.total_inspeksi > 0 && input.avg_skor_total !== null
      ? round1(input.avg_skor_total)
      : null,
    inspeksi_aspek:
      input.total_inspeksi > 0
        ? {
            kebersihan: round1(input.avg_kebersihan),
            sanitasi: round1(input.avg_sanitasi),
            air: round1(input.avg_air),
            energi: round1(input.avg_energi),
          }
        : null,
    bank_sampah: {
      total_kg: round1(input.sampah_total_kg),
      total_transaksi: input.sampah_total_tx,
      by_jenis: input.sampah_by_jenis
        .filter((s) => s.kg > 0)
        .sort((a, b) => b.kg - a.kg)
        .map((s) => ({
          jenis: s.jenis,
          label: JENIS_SAMPAH_LABEL[s.jenis] || s.jenis,
          kg: round1(s.kg),
        })),
    },
    tanaman: {
      total_pohon: input.tanaman_total,
      sehat_count: input.tanaman_sehat,
    },
    aksi_verified: {
      total: input.aksi_total,
      by_aspek: input.aksi_by_aspek
        .filter((a) => a.count > 0)
        .sort((a, b) => b.count - a.count)
        .map((a) => ({
          aspek: a.aspek,
          label: ASPEK_PRLH_LABEL[a.aspek] || a.aspek,
          count: a.count,
        })),
    },
    predikat_pct,
  };
}

export class PublicEkologiInsightService {
  async getStats(tenantId: string): Promise<InsightEnvelope<PublicEkologiStats>> {
    const toggles = await loadInsightToggles(tenantId);
    const asOf = new Date().toISOString();
    if (!toggles.ekologi) {
      return { enabled: false, as_of: asOf, stats: null };
    }

    return cacheService.getOrSet(
      insightCacheKey('ekologi', tenantId),
      async () => {
        const stats = await this.computeStats(tenantId);
        return { enabled: true, as_of: new Date().toISOString(), stats };
      },
      INSIGHT_CACHE_TTL
    );
  }

  private async computeStats(tenantId: string): Promise<PublicEkologiStats | null> {
    const period = await resolveStatPeriod(tenantId, async (p) => {
      const [ins, smp, aks, rkp] = await Promise.all([
        prisma.ekologiInspeksiZona.count({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: p.tahun_pelajaran_id,
            semester_id: p.semester_id,
          },
        }),
        prisma.ekologiBankSampahLog.count({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: p.tahun_pelajaran_id,
            semester_id: p.semester_id,
          },
        }),
        prisma.ekologiAksiLog.count({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: p.tahun_pelajaran_id,
            semester_id: p.semester_id,
            status: 'VERIFIED',
          },
        }),
        prisma.ekologiRekapSemester.count({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: p.tahun_pelajaran_id,
            semester_id: p.semester_id,
          },
        }),
      ]);
      return ins + smp + aks + rkp > 0;
    });
    if (!period) return null;

    const periodWhere = {
      tenant_id: tenantId,
      tahun_pelajaran_id: period.tahun_pelajaran_id,
      semester_id: period.semester_id,
    };

    const [
      zonaAktif,
      kaderAktif,
      inspeksiAgg,
      sampahByJenis,
      tanamanAllAgg,
      tanamanSehatAgg,
      aksiByAspek,
      rekapByPredikat,
    ] = await Promise.all([
      prisma.ekologiZona.count({ where: { tenant_id: tenantId, is_active: true } }),
      prisma.ekologiKader.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: period.tahun_pelajaran_id },
      }),
      prisma.ekologiInspeksiZona.aggregate({
        where: periodWhere,
        _count: { _all: true },
        _avg: {
          skor_total: true,
          skor_kebersihan: true,
          skor_sanitasi: true,
          skor_air: true,
          skor_energi: true,
        },
      }),
      prisma.ekologiBankSampahLog.groupBy({
        by: ['jenis_sampah'],
        where: periodWhere,
        _sum: { berat_kg: true },
        _count: { _all: true },
      }),
      prisma.ekologiTanaman.aggregate({
        where: { tenant_id: tenantId, tahun_pelajaran_id: period.tahun_pelajaran_id },
        _sum: { jumlah: true },
      }),
      prisma.ekologiTanaman.aggregate({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          kondisi_terakhir: 'SEHAT',
        },
        _sum: { jumlah: true },
      }),
      prisma.ekologiAksiLog.groupBy({
        by: ['aspek_prlh'],
        where: { ...periodWhere, status: 'VERIFIED' },
        _count: { _all: true },
      }),
      prisma.ekologiRekapSemester.groupBy({
        by: ['predikat'],
        where: periodWhere,
        _count: { _all: true },
      }),
    ]);

    let sampahTotalKg = 0;
    let sampahTotalTx = 0;
    const sampahItems = sampahByJenis.map((row) => {
      const kg = Number(row._sum.berat_kg || 0);
      sampahTotalKg += kg;
      sampahTotalTx += row._count._all;
      return { jenis: String(row.jenis_sampah), kg };
    });

    let aksiTotal = 0;
    const aksiItems = aksiByAspek.map((row) => {
      aksiTotal += row._count._all;
      return { aspek: String(row.aspek_prlh), count: row._count._all };
    });

    const predikatCounts: Record<string, number> = {};
    let rekapTotal = 0;
    rekapByPredikat.forEach((row) => {
      predikatCounts[row.predikat] = row._count._all;
      rekapTotal += row._count._all;
    });

    return buildEkologiStats({
      period_label: period.label,
      zona_aktif: zonaAktif,
      kader_aktif: kaderAktif,
      total_inspeksi: inspeksiAgg._count._all,
      avg_skor_total: inspeksiAgg._avg.skor_total ?? null,
      avg_kebersihan: inspeksiAgg._avg.skor_kebersihan ?? 0,
      avg_sanitasi: inspeksiAgg._avg.skor_sanitasi ?? 0,
      avg_air: inspeksiAgg._avg.skor_air ?? 0,
      avg_energi: inspeksiAgg._avg.skor_energi ?? 0,
      sampah_total_kg: sampahTotalKg,
      sampah_total_tx: sampahTotalTx,
      sampah_by_jenis: sampahItems,
      tanaman_total: Number(tanamanAllAgg._sum.jumlah || 0),
      tanaman_sehat: Number(tanamanSehatAgg._sum.jumlah || 0),
      aksi_total: aksiTotal,
      aksi_by_aspek: aksiItems,
      rekap_total: rekapTotal,
      predikat_counts: predikatCounts,
    });
  }
}

export const publicEkologiInsightService = new PublicEkologiInsightService();
