import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { getTenantTimezone } from '@/utils/timezone.utils';
import {
  resolveAnalyticsWindow,
  computeAttendanceRate,
  round1,
} from '@/modules/dashboard/services/holistic/holistic-analytics.engine';
import {
  HolisticAnalyticsRepository,
  type HolisticThreePillarsRaw,
} from '@/modules/dashboard/services/holistic/holistic-analytics.repository';

/**
 * "Sekolah dalam Angka" — insight PUBLIK berbasis data agregat.
 *
 * ATURAN KERAS (jangan dilonggarkan tanpa persetujuan sekolah):
 *  1. WHITELIST: setiap field dipetakan satu per satu. Dilarang menyalin objek hasil holistik utuh.
 *  2. Tidak ada identitas: tanpa nama siswa/guru/kelas, tanpa EWS, skor risiko, BK, pelanggaran, mapel rawan.
 *  3. AMBANG MINIMUM: blok yang sampelnya kecil tidak ditampilkan (cegah re-identifikasi).
 *  4. OPT-IN: seluruh blok default MATI; sekolah menyalakan per blok lewat CMS.
 *  5. Tanpa angka karangan: bila data kosong, blok bernilai null (bukan nilai default).
 */

export const INSIGHT_BLOCK_KEYS = [
  'attendance',
  'academic',
  'achievements',
  'vocational',
  'ketarunaan',
] as const;

export type InsightBlockKey = (typeof INSIGHT_BLOCK_KEYS)[number];
export type InsightBlockToggles = Record<InsightBlockKey, boolean>;

export const INSIGHT_CONFIG_KEY = 'web_insight_blocks';

/** Ambang minimum sampel agar blok boleh tampil. */
export const INSIGHT_MIN = {
  attendanceRecords: 200,
  academicEntries: 50,
  vocationalPkl: 10,
  vocationalTracer: 10,
  ketarunaanStudents: 10,
} as const;

const INSIGHT_CACHE_TTL = 60 * 60; // 1 jam: halaman publik tidak boleh membebani DB produksi

export interface PublicInsightAttendance {
  kbm_pct: number | null;
  non_kbm_pct: number | null;
  trend: Array<{ bucket: string; kbm_pct: number | null; non_kbm_pct: number | null }>;
}

export interface PublicInsightAcademic {
  period_label: string | null;
  avg_score: number | null;
  pass_rate_pct: number | null;
  distribution_pct: { unggul: number; baik: number; tuntas: number; belum_tuntas: number };
}

export interface PublicInsightAchievements {
  total_prestasi: number;
}

export interface PublicInsightVocational {
  pkl: { total: number; selesai: number; aktif: number; mitra: number } | null;
  ukk: { certified: number; kompeten_pct: number | null } | null;
  tracer: {
    alumni_total: number;
    responded: number;
    absorption_pct: number | null;
    bekerja_pct: number;
    kuliah_pct: number;
    wirausaha_pct: number;
    lainnya_pct: number;
  } | null;
}

export interface PublicInsightKetarunaan {
  period_label: string | null;
  mode_pelatihan: string | null;
  total_taruna: number;
  avg_nilai_akhir: number | null;
  predikat_pct: { A: number; B: number; C: number; D: number };
  pilar_avg: { samapta: number; pbb: number; disiplin: number; mental: number };
}

export interface PublicSchoolInsight {
  as_of: string;
  period: { label: string; start: string; end: string };
  enabled: InsightBlockToggles;
  attendance: PublicInsightAttendance | null;
  academic: PublicInsightAcademic | null;
  achievements: PublicInsightAchievements | null;
  vocational: PublicInsightVocational | null;
  ketarunaan: PublicInsightKetarunaan | null;
}

function pct(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

/** Bulatkan agar angka publik tidak menyiratkan presisi palsu. */
function wholePct(v: number | null | undefined): number | null {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return Math.round(v);
}

export function defaultInsightToggles(): InsightBlockToggles {
  return {
    attendance: false,
    academic: false,
    achievements: false,
    vocational: false,
    ketarunaan: false,
  };
}

export function parseInsightToggles(raw?: string | null): InsightBlockToggles {
  const base = defaultInsightToggles();
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const key of INSIGHT_BLOCK_KEYS) {
      base[key] = parsed?.[key] === true; // hanya `true` eksplisit yang menyalakan
    }
  } catch {
    // Config rusak -> tetap semua mati (aman secara default)
  }
  return base;
}

export function buildAttendanceBlock(input: {
  kbm: { hadir: number; sakit: number; izin: number; alpa: number; dispen: number };
  non_kbm: { hadir: number; sakit: number; izin: number; alpa: number; dispen: number };
  total_records: number;
  trend: Array<{
    bucket: string;
    kbm_pct: number | null;
    non_kbm_pct: number | null;
  }>;
}): PublicInsightAttendance | null {
  if (input.total_records < INSIGHT_MIN.attendanceRecords) return null;
  const trend = input.trend
    .filter((t) => t.kbm_pct !== null || t.non_kbm_pct !== null)
    .map((t) => ({
      bucket: t.bucket,
      kbm_pct: wholePct(t.kbm_pct),
      non_kbm_pct: wholePct(t.non_kbm_pct),
    }));
  return {
    kbm_pct: wholePct(computeAttendanceRate(input.kbm)),
    non_kbm_pct: wholePct(computeAttendanceRate(input.non_kbm)),
    trend,
  };
}

export function buildAcademicBlock(
  academic: HolisticThreePillarsRaw['academic']
): PublicInsightAcademic | null {
  const d = academic.distribution;
  if (d.total_entries < INSIGHT_MIN.academicEntries) return null;
  const unggul = pct(d.unggul, d.total_entries);
  const baik = pct(d.baik, d.total_entries);
  const tuntas = pct(d.tuntas, d.total_entries);
  return {
    period_label: academic.period_label,
    avg_score: academic.avg_score !== null ? round1(academic.avg_score) : null,
    pass_rate_pct: wholePct(academic.pass_rate_pct),
    distribution_pct: {
      unggul,
      baik,
      tuntas,
      belum_tuntas: Math.max(0, 100 - unggul - baik - tuntas),
    },
  };
}

export function buildAchievementsBlock(
  character: HolisticThreePillarsRaw['character']
): PublicInsightAchievements | null {
  if (character.prestasi_count <= 0) return null;
  return { total_prestasi: character.prestasi_count };
}

export function buildVocationalBlock(
  vocational: HolisticThreePillarsRaw['vocational']
): PublicInsightVocational | null {
  if (!vocational.is_vocational_school) return null;

  const pkl =
    vocational.pkl_total >= INSIGHT_MIN.vocationalPkl
      ? {
          total: vocational.pkl_total,
          selesai: vocational.pkl_selesai,
          aktif: vocational.pkl_aktif,
          mitra: vocational.pkl_mitra_count,
        }
      : null;

  const ukk =
    vocational.ukk_certified_students >= INSIGHT_MIN.vocationalPkl
      ? {
          certified: vocational.ukk_certified_students,
          kompeten_pct: wholePct(vocational.ukk_kompeten_pct),
        }
      : null;

  const tracer =
    vocational.tracer_filled >= INSIGHT_MIN.vocationalTracer
      ? {
          alumni_total: vocational.alumni_total,
          responded: vocational.tracer_filled,
          absorption_pct: wholePct(vocational.absorption_pct),
          bekerja_pct: pct(vocational.bekerja_count, vocational.tracer_filled),
          kuliah_pct: pct(vocational.kuliah_count, vocational.tracer_filled),
          wirausaha_pct: pct(vocational.wirausaha_count, vocational.tracer_filled),
          lainnya_pct: pct(vocational.mencari_count, vocational.tracer_filled),
        }
      : null;

  if (!pkl && !ukk && !tracer) return null;
  return { pkl, ukk, tracer };
}

export function buildKetarunaanBlock(input: {
  period_label: string | null;
  mode_pelatihan: string | null;
  total: number;
  avg_nilai_akhir: number | null;
  predikat_counts: Record<string, number>;
  pilar_avg: { samapta: number; pbb: number; disiplin: number; mental: number };
}): PublicInsightKetarunaan | null {
  if (input.total < INSIGHT_MIN.ketarunaanStudents) return null;
  const a = pct(input.predikat_counts.A || 0, input.total);
  const b = pct(input.predikat_counts.B || 0, input.total);
  const c = pct(input.predikat_counts.C || 0, input.total);
  return {
    period_label: input.period_label,
    mode_pelatihan: input.mode_pelatihan,
    total_taruna: input.total,
    avg_nilai_akhir: input.avg_nilai_akhir !== null ? round1(input.avg_nilai_akhir) : null,
    predikat_pct: { A: a, B: b, C: c, D: Math.max(0, 100 - a - b - c) },
    pilar_avg: {
      samapta: round1(input.pilar_avg.samapta),
      pbb: round1(input.pilar_avg.pbb),
      disiplin: round1(input.pilar_avg.disiplin),
      mental: round1(input.pilar_avg.mental),
    },
  };
}

export class PublicPortalInsightService {
  async getToggles(tenantId: string): Promise<InsightBlockToggles> {
    const row = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: INSIGHT_CONFIG_KEY },
      select: { value: true },
    });
    return parseInsightToggles(row?.value);
  }

  async saveToggles(
    tenantId: string,
    patch: Partial<Record<InsightBlockKey, unknown>>
  ): Promise<InsightBlockToggles> {
    const current = await this.getToggles(tenantId);
    const next: InsightBlockToggles = { ...current };
    for (const key of INSIGHT_BLOCK_KEYS) {
      if (patch[key] !== undefined) next[key] = patch[key] === true;
    }
    const value = JSON.stringify(next);
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: INSIGHT_CONFIG_KEY },
      select: { id: true },
    });
    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: { value, description: 'Saklar blok Sekolah dalam Angka (web sekolah)' },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: INSIGHT_CONFIG_KEY,
          value,
          description: 'Saklar blok Sekolah dalam Angka (web sekolah)',
        },
      });
    }
    await cacheService.delete(this.cacheKey(tenantId)).catch(() => undefined);
    return next;
  }

  private cacheKey(tenantId: string): string {
    return `pub:insight:v1:${tenantId}`;
  }

  async getInsight(tenantId: string): Promise<PublicSchoolInsight> {
    return cacheService.getOrSet(
      this.cacheKey(tenantId),
      () => this.computeInsight(tenantId),
      INSIGHT_CACHE_TTL
    );
  }

  private async computeInsight(tenantId: string): Promise<PublicSchoolInsight> {
    const enabled = await this.getToggles(tenantId);
    const window = resolveAnalyticsWindow('1S');
    const timezone = await getTenantTimezone(tenantId);

    const filter = {
      tenantId,
      startDate: window.startDate,
      endDate: window.endDate,
      allowedKelasIds: null,
      timezone,
    };

    const needAttendance = enabled.attendance;
    const needPillars = enabled.academic || enabled.achievements || enabled.vocational;

    const [summary, breakdowns, pillars, ketarunaan] = await Promise.all([
      needAttendance ? HolisticAnalyticsRepository.fetchStudentPeriodSummary(filter) : null,
      needAttendance
        ? HolisticAnalyticsRepository.fetchStudentBreakdowns(filter, window.bucketGranularity)
        : null,
      needPillars ? HolisticAnalyticsRepository.fetchHolisticThreePillars(filter) : null,
      enabled.ketarunaan ? this.fetchKetarunaan(tenantId) : null,
    ]);

    const attendance =
      summary && breakdowns
        ? buildAttendanceBlock({
            kbm: summary.kbm,
            non_kbm: summary.non_kbm,
            total_records: summary.total_records,
            trend: breakdowns.trend.map((b) => ({
              bucket: b.bucket,
              kbm_pct: b.kbm_total > 0 ? (b.kbm_hadir / b.kbm_total) * 100 : null,
              non_kbm_pct: b.non_kbm_total > 0 ? (b.non_kbm_hadir / b.non_kbm_total) * 100 : null,
            })),
          })
        : null;

    return {
      as_of: new Date().toISOString(),
      period: {
        label: window.label,
        start: window.startDate.toISOString().slice(0, 10),
        end: window.endDate.toISOString().slice(0, 10),
      },
      enabled,
      attendance: enabled.attendance ? attendance : null,
      academic: enabled.academic && pillars ? buildAcademicBlock(pillars.academic) : null,
      achievements:
        enabled.achievements && pillars ? buildAchievementsBlock(pillars.character) : null,
      vocational: enabled.vocational && pillars ? buildVocationalBlock(pillars.vocational) : null,
      ketarunaan: enabled.ketarunaan ? ketarunaan : null,
    };
  }

  private async fetchKetarunaan(tenantId: string): Promise<PublicInsightKetarunaan | null> {
    // Periode terbaru yang punya penilaian ketarunaan
    const latest = await prisma.ketarunaanNilaiSiswa.findFirst({
      where: { tenant_id: tenantId },
      orderBy: { updated_at: 'desc' },
      select: { tahun_pelajaran_id: true, semester_id: true },
    });
    if (!latest) return null;

    const where = {
      tenant_id: tenantId,
      tahun_pelajaran_id: latest.tahun_pelajaran_id,
      semester_id: latest.semester_id,
    };

    const [byPredikat, agg, semester, skema] = await Promise.all([
      prisma.ketarunaanNilaiSiswa.groupBy({
        by: ['predikat'],
        where,
        _count: { _all: true },
      }),
      prisma.ketarunaanNilaiSiswa.aggregate({
        where,
        _count: { _all: true },
        _avg: {
          nilai_akhir: true,
          nilai_samapta: true,
          nilai_pbb: true,
          nilai_disiplin: true,
          nilai_mental: true,
        },
      }),
      prisma.semester.findUnique({
        where: { id: latest.semester_id },
        select: { nama_semester: true, TahunPelajaran: { select: { tahun: true } } },
      }),
      prisma.ketarunaanSkemaConfig.findFirst({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: latest.tahun_pelajaran_id,
        },
        orderBy: { updated_at: 'desc' },
        select: { mode_pelatihan: true },
      }),
    ]);

    const predikatCounts: Record<string, number> = {};
    byPredikat.forEach((row) => {
      predikatCounts[row.predikat] = row._count._all;
    });

    return buildKetarunaanBlock({
      period_label: semester
        ? `${semester.TahunPelajaran?.tahun ?? ''} · ${semester.nama_semester}`.trim()
        : null,
      mode_pelatihan: skema?.mode_pelatihan ?? null,
      total: agg._count._all,
      avg_nilai_akhir: agg._avg.nilai_akhir ?? null,
      pilar_avg: {
        samapta: agg._avg.nilai_samapta ?? 0,
        pbb: agg._avg.nilai_pbb ?? 0,
        disiplin: agg._avg.nilai_disiplin ?? 0,
        mental: agg._avg.nilai_mental ?? 0,
      },
      predikat_counts: predikatCounts,
    });
  }
}

export const publicPortalInsightService = new PublicPortalInsightService();
