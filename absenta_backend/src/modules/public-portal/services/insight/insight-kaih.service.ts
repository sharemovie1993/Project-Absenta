import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { round1 } from '@/modules/dashboard/services/holistic/holistic-analytics.engine';
import {
  INSIGHT_CACHE_TTL,
  INSIGHT_MIN,
  distributionPct,
  insightCacheKey,
  loadInsightToggles,
  pct,
  resolveStatPeriod,
  type InsightEnvelope,
} from './insight-common';

export interface PublicKaihHabitStat {
  key: string;
  label: string;
  pct: number;
}

export interface PublicKaihStats {
  period_label: string;
  total_entries: number;
  participating_students: number;
  verified_pct: number;
  avg_skor_harian: number; // 0..7
  habits: PublicKaihHabitStat[];
  predikat_pct: { A: number; B: number; C: number; D: number } | null;
  weekly_trend: Array<{ week: string; entries: number; avg_skor: number }>;
}

const HABIT_DEFS = [
  { key: 'bangun_pagi', label: 'Bangun Pagi' },
  { key: 'beribadah', label: 'Beribadah' },
  { key: 'berolahraga', label: 'Berolahraga' },
  { key: 'makan_sehat', label: 'Makan Sehat & Bergizi' },
  { key: 'gemar_belajar', label: 'Gemar Belajar' },
  { key: 'bermasyarakat', label: 'Bermasyarakat' },
  { key: 'tidur_cepat', label: 'Tidur Cepat' },
] as const;

export function buildKaihStats(input: {
  period_label: string;
  total_entries: number;
  participating_students: number;
  verified_entries: number;
  avg_skor_harian: number;
  habit_counts: Record<string, number>;
  rekap_total: number;
  predikat_counts: Record<string, number>;
  weekly_trend: Array<{ week: string; entries: number; avg_skor: number }>;
}): PublicKaihStats | null {
  if (
    input.participating_students < INSIGHT_MIN.kaihStudents &&
    input.rekap_total < INSIGHT_MIN.kaihStudents
  ) {
    return null;
  }

  const habits: PublicKaihHabitStat[] = HABIT_DEFS.map((h) => ({
    key: h.key,
    label: h.label,
    pct: pct(input.habit_counts[h.key] || 0, input.total_entries),
  }));

  const predikat_pct =
    input.rekap_total >= INSIGHT_MIN.kaihStudents
      ? (distributionPct(input.predikat_counts, ['A', 'B', 'C', 'D']) as {
          A: number;
          B: number;
          C: number;
          D: number;
        })
      : null;

  const weekly_trend = input.weekly_trend
    .filter((w) => w.entries >= INSIGHT_MIN.kaihWeekEntries)
    .map((w) => ({
      week: w.week,
      entries: w.entries,
      avg_skor: round1(w.avg_skor),
    }));

  return {
    period_label: input.period_label,
    total_entries: input.total_entries,
    participating_students: Math.max(input.participating_students, input.rekap_total),
    verified_pct: pct(input.verified_entries, input.total_entries),
    avg_skor_harian: round1(input.avg_skor_harian),
    habits,
    predikat_pct,
    weekly_trend,
  };
}

export class PublicKaihInsightService {
  async getStats(tenantId: string): Promise<InsightEnvelope<PublicKaihStats>> {
    const toggles = await loadInsightToggles(tenantId);
    const asOf = new Date().toISOString();
    if (!toggles.kaih) {
      return { enabled: false, as_of: asOf, stats: null };
    }

    return cacheService.getOrSet(
      insightCacheKey('kaih', tenantId),
      async () => {
        const stats = await this.computeStats(tenantId);
        return { enabled: true, as_of: new Date().toISOString(), stats };
      },
      INSIGHT_CACHE_TTL
    );
  }

  private async computeStats(tenantId: string): Promise<PublicKaihStats | null> {
    const period = await resolveStatPeriod(tenantId, async (p) => {
      const [jCount, rCount] = await Promise.all([
        prisma.kaihJurnalHarian.count({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: p.tahun_pelajaran_id,
            semester_id: p.semester_id,
          },
        }),
        prisma.kaihRekapSemester.count({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: p.tahun_pelajaran_id,
            semester_id: p.semester_id,
          },
        }),
      ]);
      return jCount > 0 || rCount > 0;
    });
    if (!period) return null;

    const [jurnalAggRows, weeklyRows, rekapByPredikat] = await Promise.all([
      prisma.$queryRaw<
        Array<{
          total_entries: number;
          participating_students: number;
          verified_entries: number;
          avg_skor: number | null;
          bangun_pagi: number;
          beribadah: number;
          berolahraga: number;
          makan_sehat: number;
          gemar_belajar: number;
          bermasyarakat: number;
          tidur_cepat: number;
        }>
      >`
        SELECT
          COUNT(*)::int AS total_entries,
          COUNT(DISTINCT siswa_id)::int AS participating_students,
          COUNT(*) FILTER (WHERE verified_by_walas = true)::int AS verified_entries,
          AVG(skor_harian)::float AS avg_skor,
          COUNT(*) FILTER (WHERE bangun_pagi = true)::int AS bangun_pagi,
          COUNT(*) FILTER (WHERE beribadah = true)::int AS beribadah,
          COUNT(*) FILTER (WHERE berolahraga = true)::int AS berolahraga,
          COUNT(*) FILTER (WHERE makan_sehat = true)::int AS makan_sehat,
          COUNT(*) FILTER (WHERE gemar_belajar = true)::int AS gemar_belajar,
          COUNT(*) FILTER (WHERE bermasyarakat = true)::int AS bermasyarakat,
          COUNT(*) FILTER (WHERE tidur_cepat = true)::int AS tidur_cepat
        FROM kaih_jurnal_harian
        WHERE tenant_id = ${tenantId}
          AND tahun_pelajaran_id = ${period.tahun_pelajaran_id}
          AND semester_id = ${period.semester_id}
      `,
      prisma.$queryRaw<Array<{ week: string; entries: number; avg_skor: number }>>`
        SELECT
          TO_CHAR(DATE_TRUNC('week', tanggal), 'YYYY-MM-DD') AS week,
          COUNT(*)::int AS entries,
          AVG(skor_harian)::float AS avg_skor
        FROM kaih_jurnal_harian
        WHERE tenant_id = ${tenantId}
          AND tahun_pelajaran_id = ${period.tahun_pelajaran_id}
          AND semester_id = ${period.semester_id}
        GROUP BY DATE_TRUNC('week', tanggal)
        ORDER BY DATE_TRUNC('week', tanggal) ASC
        LIMIT 16
      `,
      prisma.kaihRekapSemester.groupBy({
        by: ['predikat'],
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
        },
        _count: { _all: true },
      }),
    ]);

    const agg = jurnalAggRows[0];
    const predikatCounts: Record<string, number> = {};
    let rekapTotal = 0;
    rekapByPredikat.forEach((row) => {
      predikatCounts[row.predikat] = row._count._all;
      rekapTotal += row._count._all;
    });

    return buildKaihStats({
      period_label: period.label,
      total_entries: Number(agg?.total_entries || 0),
      participating_students: Number(agg?.participating_students || 0),
      verified_entries: Number(agg?.verified_entries || 0),
      avg_skor_harian: Number(agg?.avg_skor || 0),
      habit_counts: {
        bangun_pagi: Number(agg?.bangun_pagi || 0),
        beribadah: Number(agg?.beribadah || 0),
        berolahraga: Number(agg?.berolahraga || 0),
        makan_sehat: Number(agg?.makan_sehat || 0),
        gemar_belajar: Number(agg?.gemar_belajar || 0),
        bermasyarakat: Number(agg?.bermasyarakat || 0),
        tidur_cepat: Number(agg?.tidur_cepat || 0),
      },
      rekap_total: rekapTotal,
      predikat_counts: predikatCounts,
      weekly_trend: weeklyRows.map((w) => ({
        week: w.week,
        entries: Number(w.entries || 0),
        avg_skor: Number(w.avg_skor || 0),
      })),
    });
  }
}

export const publicKaihInsightService = new PublicKaihInsightService();
