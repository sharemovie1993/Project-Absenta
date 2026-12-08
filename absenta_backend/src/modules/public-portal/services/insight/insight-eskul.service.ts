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

export interface PublicEskulItemSummary {
  id: string;
  slug: string;
  nama: string;
  jurusan_nama: string | null;
  anggota_count: number;
  pertemuan_count: number;
  avg_hadir: number | null;
  proker_total: number;
  proker_terlaksana: number;
}

export interface PublicEskulGlobalStats {
  period_label: string;
  total_eskul_aktif: number;
  total_keanggotaan: number;
  total_pertemuan: number;
  proker_total: number;
  proker_terlaksana: number;
  proker_terlaksana_pct: number | null;
  predikat_pct: { A: number; B: number; C: number; D: number } | null;
  items: PublicEskulItemSummary[];
}

export interface PublicEskulDetailStats {
  id: string;
  slug: string;
  nama: string;
  jurusan_nama: string | null;
  period_label: string;
  jadwal: Array<{ hari: string[]; waktu_mulai: string; waktu_selesai: string | null }>;
  anggota_count: number;
  pertemuan_count: number;
  avg_hadir: number | null;
  proker_by_status: {
    terlaksana: number;
    berjalan: number;
    rencana: number;
    total: number;
  };
  proker_by_kategori: Array<{ kategori: string; label: string; count: number }>;
  predikat_pct: { A: number; B: number; C: number; D: number } | null;
  pertemuan_trend: Array<{ tanggal: string; jumlah_hadir: number }>;
}

const PROKER_KATEGORI_LABEL: Record<string, string> = {
  LATIHAN_RUTIN: 'Latihan Rutin',
  DIKLAT: 'Diklat & Pembinaan',
  LOMBA: 'Lomba & Kompetisi',
  BAKSOS: 'Bakti Sosial',
  EVENT: 'Event & Pentas',
  LAINNYA: 'Lainnya',
};

export function toEskulSlug(nama: string): string {
  return String(nama || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildEskulGlobalStats(input: {
  period_label: string;
  items: PublicEskulItemSummary[];
  predikat_counts: Record<string, number>;
  predikat_total: number;
}): PublicEskulGlobalStats | null {
  if (input.items.length === 0) return null;

  const total_keanggotaan = input.items.reduce((s, i) => s + i.anggota_count, 0);
  const total_pertemuan = input.items.reduce((s, i) => s + i.pertemuan_count, 0);
  const proker_total = input.items.reduce((s, i) => s + i.proker_total, 0);
  const proker_terlaksana = input.items.reduce((s, i) => s + i.proker_terlaksana, 0);

  const predikat_pct =
    input.predikat_total >= INSIGHT_MIN.eskulPredikat
      ? (distributionPct(input.predikat_counts, ['A', 'B', 'C', 'D']) as {
          A: number;
          B: number;
          C: number;
          D: number;
        })
      : null;

  return {
    period_label: input.period_label,
    total_eskul_aktif: input.items.length,
    total_keanggotaan,
    total_pertemuan,
    proker_total,
    proker_terlaksana,
    proker_terlaksana_pct: proker_total > 0 ? pct(proker_terlaksana, proker_total) : null,
    predikat_pct,
    items: [...input.items].sort((a, b) => b.anggota_count - a.anggota_count || a.nama.localeCompare(b.nama, 'id')),
  };
}

export function buildEskulDetailStats(input: {
  id: string;
  nama: string;
  jurusan_nama: string | null;
  period_label: string;
  jadwal: Array<{ hari: string[]; waktu_mulai: string; waktu_selesai: string | null }>;
  anggota_count: number;
  pertemuan: Array<{ tanggal: Date; jumlah_hadir: number }>;
  proker_counts_by_status: Record<string, number>;
  proker_counts_by_kategori: Record<string, number>;
  predikat_counts: Record<string, number>;
  predikat_total: number;
}): PublicEskulDetailStats {
  const pertemuan_count = input.pertemuan.length;
  const totalHadir = input.pertemuan.reduce((s, p) => s + p.jumlah_hadir, 0);
  const avg_hadir =
    pertemuan_count >= INSIGHT_MIN.eskulMeetingsForRate
      ? round1(totalHadir / pertemuan_count)
      : null;

  const terlaksana = input.proker_counts_by_status.TERLAKSANA || 0;
  const berjalan = input.proker_counts_by_status.BERJALAN || 0;
  const rencana = input.proker_counts_by_status.RENCANA || 0;
  const total = terlaksana + berjalan + rencana;

  const proker_by_kategori = Object.entries(input.proker_counts_by_kategori)
    .filter(([, cnt]) => cnt > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([kategori, count]) => ({
      kategori,
      label: PROKER_KATEGORI_LABEL[kategori] || kategori,
      count,
    }));

  const predikat_pct =
    input.predikat_total >= INSIGHT_MIN.eskulPredikat
      ? (distributionPct(input.predikat_counts, ['A', 'B', 'C', 'D']) as {
          A: number;
          B: number;
          C: number;
          D: number;
        })
      : null;

  const pertemuan_trend = [...input.pertemuan]
    .sort((a, b) => a.tanggal.getTime() - b.tanggal.getTime())
    .slice(-12)
    .map((p) => ({
      tanggal: p.tanggal.toISOString().slice(0, 10),
      jumlah_hadir: p.jumlah_hadir,
    }));

  return {
    id: input.id,
    slug: toEskulSlug(input.nama),
    nama: input.nama,
    jurusan_nama: input.jurusan_nama,
    period_label: input.period_label,
    jadwal: input.jadwal,
    anggota_count: input.anggota_count,
    pertemuan_count,
    avg_hadir,
    proker_by_status: { terlaksana, berjalan, rencana, total },
    proker_by_kategori,
    predikat_pct,
    pertemuan_trend,
  };
}

export class PublicEskulInsightService {
  async getGlobalStats(tenantId: string): Promise<InsightEnvelope<PublicEskulGlobalStats>> {
    const toggles = await loadInsightToggles(tenantId);
    const asOf = new Date().toISOString();
    if (!toggles.eskul) {
      return { enabled: false, as_of: asOf, stats: null };
    }

    return cacheService.getOrSet(
      insightCacheKey('eskul_global', tenantId),
      async () => {
        const stats = await this.computeGlobal(tenantId);
        return { enabled: true, as_of: new Date().toISOString(), stats };
      },
      INSIGHT_CACHE_TTL
    );
  }

  async getDetailStats(
    tenantId: string,
    eskulIdOrSlug: string
  ): Promise<InsightEnvelope<PublicEskulDetailStats>> {
    const toggles = await loadInsightToggles(tenantId);
    const asOf = new Date().toISOString();
    if (!toggles.eskul) {
      return { enabled: false, as_of: asOf, stats: null };
    }

    const cleanKey = String(eskulIdOrSlug || '').trim().toLowerCase();
    if (!cleanKey) {
      return { enabled: true, as_of: asOf, stats: null };
    }

    return cacheService.getOrSet(
      insightCacheKey('eskul_detail', tenantId, cleanKey),
      async () => {
        const stats = await this.computeDetail(tenantId, cleanKey);
        return { enabled: true, as_of: new Date().toISOString(), stats };
      },
      INSIGHT_CACHE_TTL
    );
  }

  private async computeGlobal(tenantId: string): Promise<PublicEskulGlobalStats | null> {
    const period = await resolveStatPeriod(tenantId);
    if (!period) return null;

    const eskulList = await prisma.jenisKegiatanMaster.findMany({
      where: { tenant_id: tenantId, tipe: 'ESKUL', aktif: true },
      orderBy: [{ urutan: 'asc' }, { nama: 'asc' }],
      select: {
        id: true,
        nama: true,
        Jurusan: { select: { nama: true, singkatan: true } },
      },
    });
    if (eskulList.length === 0) return null;

    const eskulIds = eskulList.map((e) => e.id);

    const [anggotaByEskul, jurnalByEskul, prokerByEskulStatus, nilaiByPredikat] = await Promise.all([
      prisma.anggotaKegiatanEskul.groupBy({
        by: ['jenis_kegiatan_id'],
        where: {
          tenant_id: tenantId,
          jenis_kegiatan_id: { in: eskulIds },
          SiswaAkademik: {
            tahun_pelajaran_id: period.tahun_pelajaran_id,
            semester_id: period.semester_id,
            status: 'AKTIF',
          },
        },
        _count: { _all: true },
      }),
      prisma.eskulJurnalKegiatan.groupBy({
        by: ['jenis_kegiatan_id'],
        where: {
          tenant_id: tenantId,
          jenis_kegiatan_id: { in: eskulIds },
          OR: [
            { tahun_pelajaran_id: period.tahun_pelajaran_id },
            { tahun_pelajaran_id: null },
          ],
        },
        _count: { _all: true },
        _avg: { jumlah_hadir: true },
      }),
      prisma.eskulProgramKerja.groupBy({
        by: ['jenis_kegiatan_id', 'status'],
        where: {
          tenant_id: tenantId,
          jenis_kegiatan_id: { in: eskulIds },
          status: { not: 'DIBATALKAN' },
          OR: [
            { tahun_pelajaran_id: period.tahun_pelajaran_id },
            { tahun_pelajaran_id: null },
          ],
        },
        _count: { _all: true },
      }),
      prisma.nilaiEskul.groupBy({
        by: ['predikat'],
        where: {
          tenant_id: tenantId,
          jenis_kegiatan_id: { in: eskulIds },
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
        },
        _count: { _all: true },
      }),
    ]);

    const anggotaMap = new Map<string, number>();
    anggotaByEskul.forEach((r) => anggotaMap.set(r.jenis_kegiatan_id, r._count._all));

    const jurnalMap = new Map<string, { count: number; avgHadir: number }>();
    jurnalByEskul.forEach((r) =>
      jurnalMap.set(r.jenis_kegiatan_id, {
        count: r._count._all,
        avgHadir: Number(r._avg.jumlah_hadir || 0),
      })
    );

    const prokerTotalMap = new Map<string, number>();
    const prokerDoneMap = new Map<string, number>();
    prokerByEskulStatus.forEach((r) => {
      prokerTotalMap.set(
        r.jenis_kegiatan_id,
        (prokerTotalMap.get(r.jenis_kegiatan_id) || 0) + r._count._all
      );
      if (r.status === 'TERLAKSANA') {
        prokerDoneMap.set(
          r.jenis_kegiatan_id,
          (prokerDoneMap.get(r.jenis_kegiatan_id) || 0) + r._count._all
        );
      }
    });

    const predikatCounts: Record<string, number> = {};
    let predikatTotal = 0;
    nilaiByPredikat.forEach((r) => {
      predikatCounts[r.predikat] = r._count._all;
      predikatTotal += r._count._all;
    });

    const items: PublicEskulItemSummary[] = eskulList.map((e) => {
      const j = jurnalMap.get(e.id);
      const count = j?.count || 0;
      return {
        id: e.id,
        slug: toEskulSlug(e.nama),
        nama: e.nama,
        jurusan_nama: e.Jurusan?.singkatan || e.Jurusan?.nama || null,
        anggota_count: anggotaMap.get(e.id) || 0,
        pertemuan_count: count,
        avg_hadir: count >= INSIGHT_MIN.eskulMeetingsForRate && j ? round1(j.avgHadir) : null,
        proker_total: prokerTotalMap.get(e.id) || 0,
        proker_terlaksana: prokerDoneMap.get(e.id) || 0,
      };
    });

    return buildEskulGlobalStats({
      period_label: period.label,
      items,
      predikat_counts: predikatCounts,
      predikat_total: predikatTotal,
    });
  }

  private async computeDetail(
    tenantId: string,
    eskulIdOrSlug: string
  ): Promise<PublicEskulDetailStats | null> {
    const period = await resolveStatPeriod(tenantId);
    if (!period) return null;

    const candidates = await prisma.jenisKegiatanMaster.findMany({
      where: { tenant_id: tenantId, tipe: 'ESKUL', aktif: true },
      select: {
        id: true,
        nama: true,
        Jurusan: { select: { nama: true, singkatan: true } },
      },
    });

    const target = candidates.find(
      (c) => c.id.toLowerCase() === eskulIdOrSlug || toEskulSlug(c.nama) === eskulIdOrSlug
    );
    if (!target) return null;

    const [anggotaCount, jadwalRows, jurnalRows, prokerRows, nilaiByPredikat] = await Promise.all([
      prisma.anggotaKegiatanEskul.count({
        where: {
          tenant_id: tenantId,
          jenis_kegiatan_id: target.id,
          SiswaAkademik: {
            tahun_pelajaran_id: period.tahun_pelajaran_id,
            semester_id: period.semester_id,
            status: 'AKTIF',
          },
        },
      }),
      prisma.jadwalKegiatan.findMany({
        where: {
          tenant_id: tenantId,
          aktif: true,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          jenis_kegiatan: { equals: target.nama, mode: 'insensitive' },
        },
        select: { hari: true, waktu_mulai: true, waktu_selesai: true },
      }),
      prisma.eskulJurnalKegiatan.findMany({
        where: {
          tenant_id: tenantId,
          jenis_kegiatan_id: target.id,
          OR: [
            { tahun_pelajaran_id: period.tahun_pelajaran_id },
            { tahun_pelajaran_id: null },
          ],
        },
        orderBy: { tanggal: 'asc' },
        select: { tanggal: true, jumlah_hadir: true },
      }),
      prisma.eskulProgramKerja.findMany({
        where: {
          tenant_id: tenantId,
          jenis_kegiatan_id: target.id,
          status: { not: 'DIBATALKAN' },
          OR: [
            { tahun_pelajaran_id: period.tahun_pelajaran_id },
            { tahun_pelajaran_id: null },
          ],
        },
        select: { status: true, kategori: true },
      }),
      prisma.nilaiEskul.groupBy({
        by: ['predikat'],
        where: {
          tenant_id: tenantId,
          jenis_kegiatan_id: target.id,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
        },
        _count: { _all: true },
      }),
    ]);

    const prokerByStatus: Record<string, number> = {};
    const prokerByKategori: Record<string, number> = {};
    prokerRows.forEach((p) => {
      prokerByStatus[p.status] = (prokerByStatus[p.status] || 0) + 1;
      prokerByKategori[p.kategori] = (prokerByKategori[p.kategori] || 0) + 1;
    });

    const predikatCounts: Record<string, number> = {};
    let predikatTotal = 0;
    nilaiByPredikat.forEach((r) => {
      predikatCounts[r.predikat] = r._count._all;
      predikatTotal += r._count._all;
    });

    return buildEskulDetailStats({
      id: target.id,
      nama: target.nama,
      jurusan_nama: target.Jurusan?.singkatan || target.Jurusan?.nama || null,
      period_label: period.label,
      jadwal: jadwalRows.map((j) => ({
        hari: j.hari.map(String),
        waktu_mulai: j.waktu_mulai,
        waktu_selesai: j.waktu_selesai,
      })),
      anggota_count: anggotaCount,
      pertemuan: jurnalRows,
      proker_counts_by_status: prokerByStatus,
      proker_counts_by_kategori: prokerByKategori,
      predikat_counts: predikatCounts,
      predikat_total: predikatTotal,
    });
  }
}

export const publicEskulInsightService = new PublicEskulInsightService();
