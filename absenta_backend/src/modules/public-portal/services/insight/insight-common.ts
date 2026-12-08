import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';

/**
 * Fondasi bersama untuk seluruh halaman statistik publik ("Sekolah dalam Angka").
 *
 * ATURAN KERAS (berlaku untuk SEMUA modul statistik publik):
 *  1. WHITELIST: setiap field dipetakan satu per satu; dilarang menyalin objek hasil query utuh.
 *  2. Tidak ada identitas: tanpa nama siswa/guru/kelas, tanpa peringkat kelas, tanpa foto, tanpa catatan bebas.
 *  3. AMBANG MINIMUM: statistik yang sampelnya kecil tidak ditampilkan (cegah re-identifikasi).
 *  4. OPT-IN: seluruh blok default MATI; sekolah menyalakan per blok lewat CMS.
 *  5. Tanpa angka karangan: data kosong -> null, bukan nilai bawaan.
 */

export const INSIGHT_BLOCK_KEYS = [
  'attendance',
  'academic',
  'achievements',
  'vocational',
  'ketarunaan',
  'kaih',
  'ekologi',
  'eskul',
] as const;

export type InsightBlockKey = (typeof INSIGHT_BLOCK_KEYS)[number];
export type InsightBlockToggles = Record<InsightBlockKey, boolean>;

export const INSIGHT_CONFIG_KEY = 'web_insight_blocks';

/** Ambang minimum sampel agar statistik boleh tampil. */
export const INSIGHT_MIN = {
  attendanceRecords: 200,
  academicEntries: 50,
  vocationalPkl: 10,
  vocationalTracer: 10,
  ketarunaanStudents: 10,
  kaihStudents: 10,
  kaihWeekEntries: 10,
  ekologiStudents: 10,
  eskulPredikat: 10,
  eskulMeetingsForRate: 3,
} as const;

export const INSIGHT_CACHE_TTL = 60 * 60; // 1 jam: halaman publik tidak boleh membebani DB produksi

export interface InsightEnvelope<T> {
  enabled: boolean;
  as_of: string;
  stats: T | null;
}

export interface StatPeriod {
  tahun_pelajaran_id: string;
  semester_id: string;
  label: string;
}

export function pct(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

/** Bulatkan agar angka publik tidak menyiratkan presisi palsu. */
export function wholePct(v: number | null | undefined): number | null {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return Math.round(v);
}

export function defaultInsightToggles(): InsightBlockToggles {
  const base = {} as InsightBlockToggles;
  for (const key of INSIGHT_BLOCK_KEYS) base[key] = false;
  return base;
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

export async function loadInsightToggles(tenantId: string): Promise<InsightBlockToggles> {
  const row = await prisma.config.findFirst({
    where: { tenant_id: tenantId, key: INSIGHT_CONFIG_KEY },
    select: { value: true },
  });
  return parseInsightToggles(row?.value);
}

/** Hapus seluruh cache statistik publik milik satu tenant (dipanggil saat saklar CMS berubah). */
export async function invalidateInsightCache(tenantId: string): Promise<void> {
  try {
    await cacheService.deletePattern(`pub:insight:*${tenantId}*`);
  } catch {
    // Cache bersifat optimisasi; kegagalan invalidasi tidak boleh menggagalkan penyimpanan
  }
}

export function insightCacheKey(module: string, tenantId: string, suffix?: string): string {
  return `pub:insight:${module}:v1:${tenantId}${suffix ? `:${suffix}` : ''}`;
}

/**
 * Tentukan periode (tahun pelajaran + semester) yang dipakai untuk statistik.
 * Semester aktif didahulukan; bila belum punya data (mis. semester baru), pakai periode
 * terbaru yang sudah punya data menurut `hasData`.
 */
export async function resolveStatPeriod(
  tenantId: string,
  hasData?: (period: { tahun_pelajaran_id: string; semester_id: string }) => Promise<boolean>
): Promise<StatPeriod | null> {
  const semesters = await prisma.semester.findMany({
    where: { tenant_id: tenantId },
    orderBy: [{ is_active: 'desc' }, { created_at: 'desc' }],
    take: 4,
    select: {
      id: true,
      nama_semester: true,
      tahun_pelajaran_id: true,
      TahunPelajaran: { select: { tahun: true } },
    },
  });
  if (semesters.length === 0) return null;

  const toPeriod = (s: (typeof semesters)[number]): StatPeriod => ({
    tahun_pelajaran_id: s.tahun_pelajaran_id,
    semester_id: s.id,
    label: `${s.TahunPelajaran?.tahun ?? ''} · ${s.nama_semester}`.trim(),
  });

  if (!hasData) return toPeriod(semesters[0]);
  for (const s of semesters) {
    const period = toPeriod(s);
    if (await hasData(period)) return period;
  }
  return toPeriod(semesters[0]);
}

export function distributionPct(
  counts: Record<string, number>,
  keys: readonly string[]
): Record<string, number> {
  const total = keys.reduce((sum, k) => sum + (counts[k] || 0), 0);
  const out: Record<string, number> = {};
  let used = 0;
  keys.forEach((k, i) => {
    if (i === keys.length - 1) {
      out[k] = Math.max(0, 100 - used); // sisa agar total tepat 100%
    } else {
      out[k] = pct(counts[k] || 0, total);
      used += out[k];
    }
  });
  return out;
}
