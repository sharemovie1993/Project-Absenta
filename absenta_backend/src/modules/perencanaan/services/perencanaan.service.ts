import { z } from 'zod';
import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';

const PERENCANAAN_CACHE_TTL = 120; // 2 menit

export async function invalidatePerencanaanCache(tenantId: string): Promise<void> {
  try {
    await Promise.all([
      cacheService.deletePattern(`perencanaan:${tenantId}:*`),
      cacheService.deletePattern(`pkks:${tenantId}:*`),
    ]);
  } catch {
    // Abaikan kegagalan invalidasi cache agar mutasi tetap berhasil
  }
}

export class PerencanaanError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface PerencanaanActor {
  userId?: string;
  roleName?: string;
  nama?: string;
}

const ADMIN_ROLES = new Set(['ADMIN', 'SUPERADMIN', 'SUPER_ADMIN', 'KEPSEK', 'KEPALA_SEKOLAH']);
const MANAGER_POSITIONS = new Set([
  'KEPALA_SEKOLAH',
  'KEPSEK',
  'KURIKULUM',
  'WAKA_KURIKULUM',
  'TU',
  'TU_KEPALA',
  'TU_KEUANGAN',
  'BENDAHARA_BOS',
  'BENDAHARA_BOPD',
  'SARPRAS',
  'KESISWAAN',
  'HUBIN',
]);

async function getUserPositionCodes(tenantId: string, userId?: string): Promise<string[]> {
  if (!userId) return [];
  const assignments = await prisma.organizationalAssignment.findMany({
    where: { tenant_id: tenantId, user_id: userId, is_active: true },
    select: { Position: { select: { code: true } } },
  });
  return assignments
    .map((a) => String(a.Position?.code || '').toUpperCase())
    .filter(Boolean);
}

export async function canViewPerencanaan(tenantId: string, actor: PerencanaanActor): Promise<boolean> {
  const role = String(actor.roleName || '').toUpperCase();
  if (ADMIN_ROLES.has(role) || role === 'TU' || role === 'GURU') return true;
  const codes = await getUserPositionCodes(tenantId, actor.userId);
  return codes.length > 0;
}

const BKU_MANAGER_POSITIONS = new Set(['BENDAHARA_BOS', 'BENDAHARA_BOPD']);

export async function canManagePerencanaan(tenantId: string, actor: PerencanaanActor): Promise<boolean> {
  const role = String(actor.roleName || '').toUpperCase();
  if (ADMIN_ROLES.has(role) || role === 'TU') return true;
  const codes = await getUserPositionCodes(tenantId, actor.userId);
  return codes.some((c) => MANAGER_POSITIONS.has(c));
}

/**
 * SSOT Guard Penatausahaan BOS/BOPD (BKU):
 * Murni hanya untuk petugas yang di-assign sebagai BENDAHARA_BOS / BENDAHARA_BOPD
 * (beserta Admin/Kepala Sekolah), TIDAK termasuk TU_KEUANGAN.
 */
export async function canManageBku(tenantId: string, actor: PerencanaanActor): Promise<boolean> {
  const role = String(actor.roleName || '').toUpperCase();
  if (ADMIN_ROLES.has(role)) return true;
  const codes = await getUserPositionCodes(tenantId, actor.userId);
  return codes.some((c) => BKU_MANAGER_POSITIONS.has(c));
}

export const SNP_OPTIONS = [
  'ISI',
  'PROSES',
  'SKL',
  'PTK',
  'SARPRAS',
  'PENGELOLAAN',
  'PEMBIAYAAN',
  'PENILAIAN',
] as const;

export const SUMBER_DANA_OPTIONS = [
  'BOS_REGULER',
  'BOS_KINERJA',
  'BOPD',
  'KOMITE',
  'LAINNYA',
] as const;

const rkjmSchema = z.object({
  periode_mulai: z.coerce.number().int().min(2020).max(2050),
  periode_selesai: z.coerce.number().int().min(2021).max(2055),
  kode_snp: z.enum(SNP_OPTIONS),
  indikator_pbd: z.string().trim().max(40).optional().nullable(),
  nama_program: z.string().trim().min(3, 'Nama program minimal 3 karakter').max(220),
  sasaran: z.string().trim().max(2000).optional().nullable(),
  indikator_kinerja: z.string().trim().max(2000).optional().nullable(),
  penanggung_jawab: z.string().trim().max(80).optional().nullable(),
  target_tahun_1: z.boolean().optional().default(true),
  target_tahun_2: z.boolean().optional().default(true),
  target_tahun_3: z.boolean().optional().default(true),
  target_tahun_4: z.boolean().optional().default(true),
  status: z.enum(['AKTIF', 'SELESAI', 'ARSIP']).optional().default('AKTIF'),
});

const rktSchema = z.object({
  tahun_pelajaran_id: z.string().trim().min(1, 'Tahun pelajaran wajib dipilih'),
  rkjm_program_id: z.string().trim().optional().nullable(),
  kode_snp: z.enum(SNP_OPTIONS),
  indikator_pbd: z.string().trim().max(40).optional().nullable(),
  nama_kegiatan: z.string().trim().min(3, 'Nama kegiatan minimal 3 karakter').max(220),
  tujuan: z.string().trim().max(2000).optional().nullable(),
  indikator_keberhasilan: z.string().trim().max(2000).optional().nullable(),
  penanggung_jawab: z.string().trim().max(80).optional().nullable(),
  bulan_pelaksanaan: z.array(z.coerce.number().int().min(1).max(12)).optional().default([]),
  status: z.enum(['RENCANA', 'BERJALAN', 'TERLAKSANA', 'DITUNDA']).optional().default('RENCANA'),
});

const rkasSchema = z.object({
  tahun_pelajaran_id: z.string().trim().min(1, 'Tahun pelajaran wajib dipilih'),
  rkt_kegiatan_id: z.string().trim().min(1, 'Kegiatan RKT wajib dipilih'),
  kode_rekening: z.string().trim().max(50).optional().nullable(),
  uraian: z.string().trim().min(3, 'Uraian belanja minimal 3 karakter').max(250),
  sumber_dana: z.enum(SUMBER_DANA_OPTIONS).default('BOS_REGULER'),
  volume: z.coerce.number().min(0.01, 'Volume harus lebih dari 0'),
  satuan: z.string().trim().min(1).max(40).default('Paket'),
  harga_satuan: z.coerce.number().min(0, 'Harga satuan tidak boleh negatif'),
  tw1: z.coerce.number().min(0).optional().default(0),
  tw2: z.coerce.number().min(0).optional().default(0),
  tw3: z.coerce.number().min(0).optional().default(0),
  tw4: z.coerce.number().min(0).optional().default(0),
  realisasi: z.coerce.number().min(0).optional().default(0),
  status: z.enum(['RENCANA', 'DISETUJUI', 'TEREALISASI']).optional().default('RENCANA'),
  catatan: z.string().trim().max(1000).optional().nullable(),
});

async function resolveActiveTahunPelajaranId(tenantId: string, requestedId?: string): Promise<{
  id: string;
  tahun: string;
} | null> {
  if (requestedId) {
    const found = await prisma.tahunPelajaran.findFirst({
      where: { id: requestedId, tenant_id: tenantId },
      select: { id: true, tahun: true },
    });
    if (found) return found;
  }
  const active = await prisma.tahunPelajaran.findFirst({
    where: { tenant_id: tenantId, is_active: true },
    select: { id: true, tahun: true },
  });
  if (active) return active;
  return prisma.tahunPelajaran.findFirst({
    where: { tenant_id: tenantId },
    orderBy: { created_at: 'desc' },
    select: { id: true, tahun: true },
  });
}

export async function getPerencanaanWorkspace(
  tenantId: string,
  params: { tahunPelajaranId?: string; kodeSnp?: string; sumberDana?: string }
) {
  const cacheKey = `perencanaan:${tenantId}:ws:${params.tahunPelajaranId || 'ACTIVE'}:${params.kodeSnp || 'ALL'}:${params.sumberDana || 'ALL'}`;
  try {
    const cached = await cacheService.get<any>(cacheKey);
    if (cached) return cached;
  } catch {
    // Lanjutkan ke query database jika cache gagal
  }

  const tp = await resolveActiveTahunPelajaranId(tenantId, params.tahunPelajaranId);
  const tpId = tp?.id || '';

  const [rkjmList, rktList, rkasList] = await Promise.all([
    prisma.rkjmProgram.findMany({
      where: {
        tenant_id: tenantId,
        ...(params.kodeSnp ? { kode_snp: params.kodeSnp } : {}),
      },
      orderBy: [{ kode_snp: 'asc' }, { created_at: 'desc' }],
      include: {
        _count: { select: { RktKegiatan: true } },
      },
    }),
    tpId
      ? prisma.rktKegiatan.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tpId,
            ...(params.kodeSnp ? { kode_snp: params.kodeSnp } : {}),
          },
          orderBy: [{ kode_snp: 'asc' }, { created_at: 'desc' }],
          include: {
            RkjmProgram: { select: { id: true, nama_program: true, periode_mulai: true, periode_selesai: true } },
            _count: { select: { RkasAnggaran: true } },
          },
        })
      : Promise.resolve([]),
    tpId
      ? prisma.rkasAnggaran.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tpId,
            ...(params.sumberDana ? { sumber_dana: params.sumberDana } : {}),
          },
          orderBy: [{ sumber_dana: 'asc' }, { created_at: 'desc' }],
          include: {
            RktKegiatan: {
              select: { id: true, nama_kegiatan: true, kode_snp: true, indikator_pbd: true, penanggung_jawab: true },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  // Summary Aggregation
  const totalAnggaran = rkasList.reduce((acc, item) => acc + (item.total_anggaran || 0), 0);
  const totalRealisasi = rkasList.reduce((acc, item) => acc + (item.realisasi || 0), 0);
  const perSumberDana: Record<string, { anggaran: number; realisasi: number; count: number }> = {};
  const perTriwulan = { tw1: 0, tw2: 0, tw3: 0, tw4: 0 };

  rkasList.forEach((item) => {
    const key = item.sumber_dana || 'LAINNYA';
    if (!perSumberDana[key]) perSumberDana[key] = { anggaran: 0, realisasi: 0, count: 0 };
    perSumberDana[key].anggaran += item.total_anggaran || 0;
    perSumberDana[key].realisasi += item.realisasi || 0;
    perSumberDana[key].count += 1;
    perTriwulan.tw1 += item.tw1 || 0;
    perTriwulan.tw2 += item.tw2 || 0;
    perTriwulan.tw3 += item.tw3 || 0;
    perTriwulan.tw4 += item.tw4 || 0;
  });

  const rktTerlaksana = rktList.filter((r) => r.status === 'TERLAKSANA').length;

  const result = {
    tahun_pelajaran: tp,
    summary: {
      total_rkjm: rkjmList.length,
      total_rkt: rktList.length,
      rkt_terlaksana: rktTerlaksana,
      total_rkas_items: rkasList.length,
      total_anggaran: totalAnggaran,
      total_realisasi: totalRealisasi,
      persen_serapan: totalAnggaran > 0 ? Math.round((totalRealisasi / totalAnggaran) * 1000) / 10 : 0,
      per_sumber_dana: perSumberDana,
      per_triwulan: perTriwulan,
    },
    rkjm: rkjmList,
    rkt: rktList,
    rkas: rkasList,
  };

  try {
    await cacheService.set(cacheKey, result, PERENCANAAN_CACHE_TTL);
  } catch {
    // Abaikan kegagalan penulisan cache
  }
  return result;
}

/**
 * Helper SSOT untuk Pilar 2 PKKS (dipanggil oleh pkks.service.ts)
 */
export async function getPerencanaanPkksSummary(tenantId: string, tahunPelajaranId: string) {
  const cacheKey = `perencanaan:${tenantId}:pkks:${tahunPelajaranId}`;
  try {
    const cached = await cacheService.get<any>(cacheKey);
    if (cached) return cached;
  } catch {
    // Lanjutkan ke query database
  }

  const [totalRkjm, totalRkt, rktTerlaksana, rkasAgg] = await Promise.all([
    prisma.rkjmProgram.count({ where: { tenant_id: tenantId, status: 'AKTIF' } }),
    prisma.rktKegiatan.count({ where: { tenant_id: tenantId, tahun_pelajaran_id: tahunPelajaranId } }),
    prisma.rktKegiatan.count({
      where: { tenant_id: tenantId, tahun_pelajaran_id: tahunPelajaranId, status: 'TERLAKSANA' },
    }),
    prisma.rkasAnggaran.aggregate({
      where: { tenant_id: tenantId, tahun_pelajaran_id: tahunPelajaranId },
      _count: { id: true },
      _sum: { total_anggaran: true, realisasi: true },
    }),
  ]);

  const summary = {
    total_rkjm: totalRkjm,
    total_rkt: totalRkt,
    rkt_terlaksana: rktTerlaksana,
    total_rkas_items: rkasAgg._count.id || 0,
    total_anggaran: rkasAgg._sum.total_anggaran || 0,
    total_realisasi: rkasAgg._sum.realisasi || 0,
    tersedia: totalRkjm > 0 || totalRkt > 0 || (rkasAgg._count.id || 0) > 0,
  };

  try {
    await cacheService.set(cacheKey, summary, PERENCANAAN_CACHE_TTL);
  } catch {
    // Abaikan kegagalan penulisan cache
  }
  return summary;
}

// ── RKJM CRUD ──
export async function createRkjm(tenantId: string, rawBody: unknown, actor: PerencanaanActor) {
  const parsed = rkjmSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data RKJM tidak valid.', 400);
  }
  const d = parsed.data;
  if (d.periode_selesai <= d.periode_mulai) {
    throw new PerencanaanError('Tahun selesai periode RKJM harus lebih besar dari tahun mulai.', 400);
  }
  const created = await prisma.rkjmProgram.create({
    data: {
      tenant_id: tenantId,
      periode_mulai: d.periode_mulai,
      periode_selesai: d.periode_selesai,
      kode_snp: d.kode_snp,
      indikator_pbd: d.indikator_pbd || null,
      nama_program: d.nama_program,
      sasaran: d.sasaran || null,
      indikator_kinerja: d.indikator_kinerja || null,
      penanggung_jawab: d.penanggung_jawab || null,
      target_tahun_1: d.target_tahun_1,
      target_tahun_2: d.target_tahun_2,
      target_tahun_3: d.target_tahun_3,
      target_tahun_4: d.target_tahun_4,
      status: d.status,
      created_by: actor.userId || null,
    },
  });
  await invalidatePerencanaanCache(tenantId);
  return created;
}

export async function updateRkjm(tenantId: string, id: string, rawBody: unknown) {
  const existing = await prisma.rkjmProgram.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Program RKJM tidak ditemukan.', 404);
  const parsed = rkjmSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data RKJM tidak valid.', 400);
  }
  const updated = await prisma.rkjmProgram.update({
    where: { id },
    data: parsed.data,
  });
  await invalidatePerencanaanCache(tenantId);
  return updated;
}

export async function deleteRkjm(tenantId: string, id: string) {
  const existing = await prisma.rkjmProgram.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Program RKJM tidak ditemukan.', 404);
  await prisma.rkjmProgram.delete({ where: { id } });
  await invalidatePerencanaanCache(tenantId);
  return { deleted: true };
}

// ── RKT CRUD ──
export async function createRkt(tenantId: string, rawBody: unknown, actor: PerencanaanActor) {
  const parsed = rktSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data RKT tidak valid.', 400);
  }
  const d = parsed.data;
  if (d.rkjm_program_id) {
    const prog = await prisma.rkjmProgram.findFirst({
      where: { id: d.rkjm_program_id, tenant_id: tenantId },
    });
    if (!prog) throw new PerencanaanError('Program RKJM induk tidak ditemukan.', 404);
  }
  const created = await prisma.rktKegiatan.create({
    data: {
      tenant_id: tenantId,
      tahun_pelajaran_id: d.tahun_pelajaran_id,
      rkjm_program_id: d.rkjm_program_id || null,
      kode_snp: d.kode_snp,
      indikator_pbd: d.indikator_pbd || null,
      nama_kegiatan: d.nama_kegiatan,
      tujuan: d.tujuan || null,
      indikator_keberhasilan: d.indikator_keberhasilan || null,
      penanggung_jawab: d.penanggung_jawab || null,
      bulan_pelaksanaan: d.bulan_pelaksanaan,
      status: d.status,
      created_by: actor.userId || null,
    },
  });
  await invalidatePerencanaanCache(tenantId);
  return created;
}

export async function updateRkt(tenantId: string, id: string, rawBody: unknown) {
  const existing = await prisma.rktKegiatan.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Kegiatan RKT tidak ditemukan.', 404);
  const parsed = rktSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data RKT tidak valid.', 400);
  }
  const updated = await prisma.rktKegiatan.update({
    where: { id },
    data: parsed.data,
  });
  await invalidatePerencanaanCache(tenantId);
  return updated;
}

export async function deleteRkt(tenantId: string, id: string) {
  const existing = await prisma.rktKegiatan.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Kegiatan RKT tidak ditemukan.', 404);
  await prisma.rktKegiatan.delete({ where: { id } });
  await invalidatePerencanaanCache(tenantId);
  return { deleted: true };
}

// ── RKAS CRUD ──
export async function createRkas(tenantId: string, rawBody: unknown, actor: PerencanaanActor) {
  const parsed = rkasSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data RKAS tidak valid.', 400);
  }
  const d = parsed.data;
  const rkt = await prisma.rktKegiatan.findFirst({
    where: { id: d.rkt_kegiatan_id, tenant_id: tenantId },
  });
  if (!rkt) throw new PerencanaanError('Kegiatan RKT induk tidak ditemukan.', 404);

  const totalAnggaran = Math.round(d.volume * d.harga_satuan);
  const hasTw = (d.tw1 || 0) + (d.tw2 || 0) + (d.tw3 || 0) + (d.tw4 || 0) > 0;
  const tw1 = hasTw ? d.tw1 : totalAnggaran;

  const created = await prisma.rkasAnggaran.create({
    data: {
      tenant_id: tenantId,
      tahun_pelajaran_id: d.tahun_pelajaran_id,
      rkt_kegiatan_id: d.rkt_kegiatan_id,
      kode_rekening: d.kode_rekening || null,
      uraian: d.uraian,
      sumber_dana: d.sumber_dana,
      volume: d.volume,
      satuan: d.satuan,
      harga_satuan: d.harga_satuan,
      total_anggaran: totalAnggaran,
      tw1,
      tw2: hasTw ? d.tw2 : 0,
      tw3: hasTw ? d.tw3 : 0,
      tw4: hasTw ? d.tw4 : 0,
      realisasi: d.realisasi,
      status: d.status,
      catatan: d.catatan || null,
      created_by: actor.userId || null,
    },
  });
  await invalidatePerencanaanCache(tenantId);
  return created;
}

export async function updateRkas(tenantId: string, id: string, rawBody: unknown) {
  const existing = await prisma.rkasAnggaran.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Rincian RKAS tidak ditemukan.', 404);
  const parsed = rkasSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data RKAS tidak valid.', 400);
  }
  const d = parsed.data;
  const vol = d.volume ?? existing.volume;
  const harga = d.harga_satuan ?? existing.harga_satuan;
  const totalAnggaran = Math.round(vol * harga);

  const updated = await prisma.rkasAnggaran.update({
    where: { id },
    data: {
      ...d,
      total_anggaran: totalAnggaran,
    },
  });
  await invalidatePerencanaanCache(tenantId);
  return updated;
}

export async function deleteRkas(tenantId: string, id: string) {
  const existing = await prisma.rkasAnggaran.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Rincian RKAS tidak ditemukan.', 404);
  await prisma.rkasAnggaran.delete({ where: { id } });
  await invalidatePerencanaanCache(tenantId);
  return { deleted: true };
}

// ── BKU & REALISASI BELANJA (BENDAHARA BOS / BOPD) ──
const bkuSchema = z.object({
  tahun_pelajaran_id: z.string().trim().min(1, 'Tahun pelajaran wajib dipilih'),
  rkas_anggaran_id: z.string().trim().optional().nullable(),
  sumber_dana: z.enum(SUMBER_DANA_OPTIONS).default('BOS_REGULER'),
  jenis: z.enum(['PENERIMAAN', 'PENGELUARAN']).default('PENGELUARAN'),
  metode: z.enum(['BANK', 'TUNAI']).default('BANK'),
  tanggal: z.string().trim().min(1, 'Tanggal transaksi wajib diisi'),
  triwulan: z.coerce.number().int().min(1).max(4).optional(),
  nomor_bukti: z.string().trim().max(80).optional().nullable(),
  uraian: z.string().trim().min(3, 'Uraian transaksi minimal 3 karakter').max(300),
  nominal: z.coerce.number().min(1, 'Nominal harus lebih dari 0'),
  pajak_ppn: z.coerce.number().min(0).optional().default(0),
  pajak_pph: z.coerce.number().min(0).optional().default(0),
  ntpn_pajak: z.string().trim().max(60).optional().nullable(),
  bukti_url: z.string().trim().max(2000).optional().nullable(),
  catatan: z.string().trim().max(1000).optional().nullable(),
});

function inferTriwulanFromDate(d: Date): number {
  const m = d.getMonth() + 1;
  if (m <= 3) return 1;
  if (m <= 6) return 2;
  if (m <= 9) return 3;
  return 4;
}

export async function getBkuWorkspace(
  tenantId: string,
  params: { tahunPelajaranId?: string; sumberDana?: string; triwulan?: number; month?: number }
) {
  const cacheKey = `perencanaan:${tenantId}:bku:${params.tahunPelajaranId || 'ACTIVE'}:${params.sumberDana || 'ALL'}:${params.triwulan || 'ALL'}:${params.month || 'ALL'}`;
  try {
    const cached = await cacheService.get<any>(cacheKey);
    if (cached) return cached;
  } catch {
    // Lanjutkan ke query database
  }

  const tp = await resolveActiveTahunPelajaranId(tenantId, params.tahunPelajaranId);
  const tpId = tp?.id || '';

  const sumberFilter =
    params.sumberDana === 'BOS'
      ? { in: ['BOS_REGULER', 'BOS_KINERJA'] }
      : params.sumberDana && params.sumberDana !== 'ALL'
        ? params.sumberDana
        : undefined;

  const [allTransactions, rkasItems] = await Promise.all([
    tpId
      ? prisma.bkuTransaksi.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tpId,
            ...(sumberFilter ? { sumber_dana: sumberFilter } : {}),
            ...(params.triwulan ? { triwulan: params.triwulan } : {}),
          },
          orderBy: [{ tanggal: 'asc' }, { created_at: 'asc' }],
          include: {
            RkasAnggaran: {
              select: { id: true, uraian: true, sumber_dana: true, total_anggaran: true, realisasi: true },
            },
          },
        })
      : Promise.resolve([]),
    tpId
      ? prisma.rkasAnggaran.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tpId,
            ...(sumberFilter ? { sumber_dana: sumberFilter } : {}),
          },
          orderBy: [{ sumber_dana: 'asc' }, { created_at: 'desc' }],
          select: {
            id: true,
            uraian: true,
            sumber_dana: true,
            total_anggaran: true,
            realisasi: true,
            status: true,
            RktKegiatan: { select: { nama_kegiatan: true, kode_snp: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const transactions =
    params.month && params.month >= 1 && params.month <= 12
      ? allTransactions.filter((tx) => new Date(tx.tanggal).getMonth() + 1 === params.month)
      : allTransactions;

  // Compute running balance (saldo berjalan), kas bank vs tunai, pajak, & kelengkapan bukti SPJ
  let runningSaldo = 0;
  let totalPenerimaan = 0;
  let totalPengeluaran = 0;
  let saldoBank = 0;
  let saldoTunai = 0;
  let totalPpn = 0;
  let totalPph = 0;
  let pajakTersetor = 0;
  let pajakBelumSetor = 0;
  let countPajakBelumSetor = 0;
  let countTanpaBukti = 0;

  const ledger = transactions.map((tx) => {
    const nom = tx.nominal || 0;
    const isBank = tx.metode !== 'TUNAI';
    if (tx.jenis === 'PENERIMAAN') {
      totalPenerimaan += nom;
      runningSaldo += nom;
      if (isBank) saldoBank += nom;
      else saldoTunai += nom;
    } else {
      totalPengeluaran += nom;
      runningSaldo -= nom;
      if (isBank) saldoBank -= nom;
      else saldoTunai -= nom;
      if (!tx.bukti_url || !tx.bukti_url.trim()) {
        countTanpaBukti += 1;
      }
    }
    const ppn = tx.pajak_ppn || 0;
    const pph = tx.pajak_pph || 0;
    const totalTxPajak = ppn + pph;
    totalPpn += ppn;
    totalPph += pph;
    if (totalTxPajak > 0) {
      if (tx.ntpn_pajak && tx.ntpn_pajak.trim()) {
        pajakTersetor += totalTxPajak;
      } else {
        pajakBelumSetor += totalTxPajak;
        countPajakBelumSetor += 1;
      }
    }
    return {
      ...tx,
      saldo_berjalan: runningSaldo,
    };
  });

  const totalPaguRkas = rkasItems.reduce((acc, r) => acc + (r.total_anggaran || 0), 0);
  const totalRealisasiRkas = rkasItems.reduce((acc, r) => acc + (r.realisasi || 0), 0);

  const result = {
    tahun_pelajaran: tp,
    summary: {
      total_penerimaan: totalPenerimaan,
      total_pengeluaran: totalPengeluaran,
      saldo_akhir: runningSaldo,
      saldo_bank: saldoBank,
      saldo_tunai: saldoTunai,
      total_pajak_ppn: totalPpn,
      total_pajak_pph: totalPph,
      pajak_tersetor: pajakTersetor,
      pajak_belum_setor: pajakBelumSetor,
      count_pajak_belum_setor: countPajakBelumSetor,
      count_tanpa_bukti: countTanpaBukti,
      total_pagu_rkas: totalPaguRkas,
      total_realisasi_rkas: totalRealisasiRkas,
      persen_serapan: totalPaguRkas > 0 ? Math.round((totalRealisasiRkas / totalPaguRkas) * 1000) / 10 : 0,
      total_transaksi: ledger.length,
    },
    transactions: ledger,
    rkas_options: rkasItems,
  };

  try {
    await cacheService.set(cacheKey, result, PERENCANAAN_CACHE_TTL);
  } catch {
    // Abaikan kegagalan penulisan cache
  }
  return result;
}

export async function createBkuTransaksi(tenantId: string, rawBody: unknown, actor: PerencanaanActor) {
  const parsed = bkuSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data transaksi BKU tidak valid.', 400);
  }
  const d = parsed.data;
  const txDate = new Date(d.tanggal);
  if (Number.isNaN(txDate.getTime())) {
    throw new PerencanaanError('Format tanggal transaksi tidak valid.', 400);
  }

  const result = await prisma.$transaction(async (tx) => {
    let resolvedSumberDana = d.sumber_dana;
    if (d.rkas_anggaran_id) {
      const rkas = await tx.rkasAnggaran.findFirst({
        where: { id: d.rkas_anggaran_id, tenant_id: tenantId },
      });
      if (!rkas) throw new PerencanaanError('Item RKAS tujuan tidak ditemukan.', 404);
      resolvedSumberDana = rkas.sumber_dana as (typeof SUMBER_DANA_OPTIONS)[number];
    }

    const created = await tx.bkuTransaksi.create({
      data: {
        tenant_id: tenantId,
        tahun_pelajaran_id: d.tahun_pelajaran_id,
        rkas_anggaran_id: d.rkas_anggaran_id || null,
        sumber_dana: resolvedSumberDana,
        jenis: d.jenis,
        metode: d.metode,
        tanggal: txDate,
        triwulan: d.triwulan || inferTriwulanFromDate(txDate),
        nomor_bukti: d.nomor_bukti || null,
        uraian: d.uraian,
        nominal: d.nominal,
        pajak_ppn: d.pajak_ppn,
        pajak_pph: d.pajak_pph,
        ntpn_pajak: d.ntpn_pajak || null,
        bukti_url: d.bukti_url || null,
        catatan: d.catatan || null,
        created_by: actor.userId || null,
      },
    });

    // ACID SSOT Sync: recalculate RkasAnggaran.realisasi if linked
    if (created.rkas_anggaran_id) {
      const sumAgg = await tx.bkuTransaksi.aggregate({
        where: {
          tenant_id: tenantId,
          rkas_anggaran_id: created.rkas_anggaran_id,
          jenis: 'PENGELUARAN',
        },
        _sum: { nominal: true },
      });
      const newRealisasi = sumAgg._sum.nominal || 0;
      await tx.rkasAnggaran.update({
        where: { id: created.rkas_anggaran_id },
        data: {
          realisasi: newRealisasi,
          status: newRealisasi > 0 ? 'TEREALISASI' : 'DISETUJUI',
        },
      });
    }

    return created;
  });
  await invalidatePerencanaanCache(tenantId);
  return result;
}

const bkuUpdateSchema = bkuSchema.partial();

export async function updateBkuTransaksi(tenantId: string, id: string, rawBody: unknown) {
  const parsed = bkuUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data pembaruan BKU tidak valid.', 400);
  }
  const d = parsed.data;

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.bkuTransaksi.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new PerencanaanError('Transaksi BKU tidak ditemukan.', 404);

    let resolvedSumberDana = d.sumber_dana ?? existing.sumber_dana;
    const nextRkasId =
      d.rkas_anggaran_id !== undefined ? d.rkas_anggaran_id || null : existing.rkas_anggaran_id;

    if (nextRkasId) {
      const rkas = await tx.rkasAnggaran.findFirst({
        where: { id: nextRkasId, tenant_id: tenantId },
      });
      if (!rkas) throw new PerencanaanError('Item RKAS tujuan tidak ditemukan.', 404);
      resolvedSumberDana = rkas.sumber_dana;
    }

    let nextDate = existing.tanggal;
    let nextTriwulan = d.triwulan ?? existing.triwulan;
    if (d.tanggal) {
      const parsedDate = new Date(d.tanggal);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new PerencanaanError('Format tanggal transaksi tidak valid.', 400);
      }
      nextDate = parsedDate;
      if (!d.triwulan) nextTriwulan = inferTriwulanFromDate(parsedDate);
    }

    const updated = await tx.bkuTransaksi.update({
      where: { id },
      data: {
        rkas_anggaran_id: nextRkasId,
        sumber_dana: resolvedSumberDana,
        jenis: d.jenis ?? existing.jenis,
        metode: d.metode ?? existing.metode,
        tanggal: nextDate,
        triwulan: nextTriwulan,
        nomor_bukti: d.nomor_bukti !== undefined ? d.nomor_bukti || null : existing.nomor_bukti,
        uraian: d.uraian ?? existing.uraian,
        nominal: d.nominal ?? existing.nominal,
        pajak_ppn: d.pajak_ppn !== undefined ? d.pajak_ppn : existing.pajak_ppn,
        pajak_pph: d.pajak_pph !== undefined ? d.pajak_pph : existing.pajak_pph,
        ntpn_pajak: d.ntpn_pajak !== undefined ? d.ntpn_pajak || null : existing.ntpn_pajak,
        bukti_url: d.bukti_url !== undefined ? d.bukti_url || null : existing.bukti_url,
        catatan: d.catatan !== undefined ? d.catatan || null : existing.catatan,
      },
    });

    // ACID SSOT Sync: recalculate affected RkasAnggaran.realisasi (both old & new if changed)
    const affectedRkasIds = new Set<string>();
    if (existing.rkas_anggaran_id) affectedRkasIds.add(existing.rkas_anggaran_id);
    if (updated.rkas_anggaran_id) affectedRkasIds.add(updated.rkas_anggaran_id);

    for (const rkasId of affectedRkasIds) {
      const sumAgg = await tx.bkuTransaksi.aggregate({
        where: {
          tenant_id: tenantId,
          rkas_anggaran_id: rkasId,
          jenis: 'PENGELUARAN',
        },
        _sum: { nominal: true },
      });
      const newRealisasi = sumAgg._sum.nominal || 0;
      await tx.rkasAnggaran.update({
        where: { id: rkasId },
        data: {
          realisasi: newRealisasi,
          status: newRealisasi > 0 ? 'TEREALISASI' : 'DISETUJUI',
        },
      });
    }

    return updated;
  });
  await invalidatePerencanaanCache(tenantId);
  return result;
}

export async function deleteBkuTransaksi(tenantId: string, id: string) {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.bkuTransaksi.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new PerencanaanError('Transaksi BKU tidak ditemukan.', 404);

    await tx.bkuTransaksi.delete({ where: { id } });

    if (existing.rkas_anggaran_id) {
      const sumAgg = await tx.bkuTransaksi.aggregate({
        where: {
          tenant_id: tenantId,
          rkas_anggaran_id: existing.rkas_anggaran_id,
          jenis: 'PENGELUARAN',
        },
        _sum: { nominal: true },
      });
      const newRealisasi = sumAgg._sum.nominal || 0;
      await tx.rkasAnggaran.update({
        where: { id: existing.rkas_anggaran_id },
        data: {
          realisasi: newRealisasi,
          status: newRealisasi > 0 ? 'TEREALISASI' : 'RENCANA',
        },
      });
    }

    return { deleted: true };
  });
  await invalidatePerencanaanCache(tenantId);
  return result;
}

// ── PRESET RKJM / RKT / RKAS SIAP PAKAI (8 SNP, JENJANG-AWARE, ANTI-DUPLIKAT) ──
const presetSchema = z.object({
  mode: z.enum(['RKJM_ONLY', 'RKT_ONLY', 'FULL_BUNDLE']).default('RKJM_ONLY'),
  tahun_pelajaran_id: z.string().trim().optional(),
});

interface PresetRkasDef {
  kode_rekening: string;
  uraian: string;
  sumber_dana: (typeof SUMBER_DANA_OPTIONS)[number];
  volume: number;
  satuan: string;
  harga_satuan: number;
  tw_split?: [number, number, number, number];
}

interface PresetRktDef {
  nama_kegiatan: string;
  tujuan: string;
  indikator_keberhasilan: string;
  penanggung_jawab: string;
  bulan_pelaksanaan: number[];
  rkas: PresetRkasDef[];
}

interface PresetRkjmDef {
  kode_snp: (typeof SNP_OPTIONS)[number];
  indikator_pbd: string;
  nama_program: string;
  sasaran: string;
  indikator_kinerja: string;
  penanggung_jawab: string;
  rkts: PresetRktDef[];
}

type JenjangTier = 'SD' | 'SMP' | 'SMA' | 'SMK';

function resolveJenjangProfile(jenjangRaw: string): {
  code: string;
  tier: JenjangTier;
  isMadrasah: boolean;
  label: string;
  kepalaLabel: string;
  kurikulumDoc: string;
  p5Label: string;
  secondaryFund: (typeof SUMBER_DANA_OPTIONS)[number];
} {
  const code = (jenjangRaw || 'SMK').trim().toUpperCase();
  const isMadrasah = code === 'MI' || code === 'MTS' || code === 'MA' || code === 'MAK';

  let tier: JenjangTier = 'SMK';
  let label = 'Sekolah Menengah Kejuruan (SMK)';
  if (code === 'SD' || code === 'MI') {
    tier = 'SD';
    label = code === 'MI' ? 'Madrasah Ibtidaiyah (MI)' : 'Sekolah Dasar (SD)';
  } else if (code === 'SMP' || code === 'MTS') {
    tier = 'SMP';
    label = code === 'MTS' ? 'Madrasah Tsanawiyah (MTs)' : 'Sekolah Menengah Pertama (SMP)';
  } else if (code === 'SMA' || code === 'MA') {
    tier = 'SMA';
    label = code === 'MA' ? 'Madrasah Aliyah (MA)' : 'Sekolah Menengah Atas (SMA)';
  } else if (code === 'MAK') {
    tier = 'SMK';
    label = 'Madrasah Aliyah Kejuruan (MAK)';
  }

  // BOPD Provinsi berlaku untuk SMA/SMK/SLB di bawah Dinas Pendidikan Provinsi (bukan Madrasah Kemenag / SD / SMP)
  const hasBopd = !isMadrasah && (tier === 'SMA' || tier === 'SMK' || code === 'SLB');

  return {
    code,
    tier,
    isMadrasah,
    label,
    kepalaLabel: isMadrasah ? 'Kepala Madrasah' : 'Kepala Sekolah',
    kurikulumDoc: isMadrasah ? 'KOM (Kurikulum Operasional Madrasah)' : 'KOSP (Kurikulum Satuan Pendidikan)',
    p5Label: isMadrasah ? 'P5RA' : 'P5',
    secondaryFund: hasBopd ? 'BOPD' : 'BOS_REGULER',
  };
}

function buildPresetCatalog(jenjangRaw: string): PresetRkjmDef[] {
  const p = resolveJenjangProfile(jenjangRaw);
  const { tier, isMadrasah, kepalaLabel, kurikulumDoc, p5Label, secondaryFund } = p;
  const pjKurikulum = tier === 'SD' ? `${kepalaLabel} & Koordinator Kurikulum` : 'Waka Kurikulum';
  const pjKesiswaan = tier === 'SD' ? 'Guru Kelas & Pembina Ekskul' : 'Waka Kesiswaan';
  const pjSarpras = tier === 'SD' ? `${kepalaLabel} & Pengurus Barang` : 'Waka Sarpras';
  const pjTu = tier === 'SD' ? `${kepalaLabel} & Operator Sekolah` : `${kepalaLabel} & Kepala TU`;
  const bendaharaLabel = secondaryFund === 'BOPD' ? 'Bendahara BOS / BOPD' : 'Bendahara BOS';

  // 1. STANDAR ISI
  const snpIsi: PresetRkjmDef =
    tier === 'SMK'
      ? {
          kode_snp: 'ISI',
          indikator_pbd: 'D.1',
          nama_program: `Pengembangan ${kurikulumDoc} & Sinkronisasi Kurikulum DUDI`,
          sasaran: 'Seluruh program keahlian memiliki kurikulum, ATP, dan Modul Ajar yang selaras kebutuhan industri (DUDI).',
          indikator_kinerja: '100% dokumen kurikulum disahkan setiap tahun ajaran dan seluruh kompetensi keahlian tersinkronisasi DUDI.',
          penanggung_jawab: pjKurikulum,
          rkts: [
            {
              nama_kegiatan: `Workshop Penyusunan ${kurikulumDoc} & Sinkronisasi Kurikulum DUDI`,
              tujuan: 'Menyelaraskan struktur kurikulum kejuruan, kalender akademik, dan perangkat ajar dengan mitra industri.',
              indikator_keberhasilan: 'Dokumen kurikulum disahkan dan berita acara sinkronisasi DUDI terbit.',
              penanggung_jawab: pjKurikulum,
              bulan_pelaksanaan: [6, 7],
              rkas: [
                {
                  kode_rekening: '5.1.02.01.01.0052',
                  uraian: `Konsumsi & ATK Workshop Penyusunan ${kurikulumDoc} / Sinkronisasi DUDI`,
                  sumber_dana: 'BOS_REGULER',
                  volume: 1,
                  satuan: 'Paket',
                  harga_satuan: 3500000,
                  tw_split: [0, 0, 3500000, 0],
                },
              ],
            },
          ],
        }
      : tier === 'SMA'
        ? {
            kode_snp: 'ISI',
            indikator_pbd: 'D.1',
            nama_program: `Pengembangan ${kurikulumDoc} & Pemetaan Mata Pelajaran Pilihan Fase F`,
            sasaran: 'Tersusunnya kurikulum operasional, pemetaan mapel pilihan kelas XI–XII, serta perangkat ajar Kurikulum Merdeka.',
            indikator_kinerja: '100% dokumen kurikulum disahkan dan pemetaan minat/bakat mapel pilihan terlaksana tepat waktu.',
            penanggung_jawab: pjKurikulum,
            rkts: [
              {
                nama_kegiatan: `Workshop Penyusunan ${kurikulumDoc} & Pemetaan Mapel Pilihan Fase F`,
                tujuan: 'Menyelaraskan struktur kurikulum, mapel pilihan perguruan tinggi, dan perangkat ajar tahun berjalan.',
                indikator_keberhasilan: 'Dokumen kurikulum disahkan dan 100% guru memiliki ATP & Modul Ajar lengkap.',
                penanggung_jawab: pjKurikulum,
                bulan_pelaksanaan: [6, 7],
                rkas: [
                  {
                    kode_rekening: '5.1.02.01.01.0052',
                    uraian: `Konsumsi & ATK Workshop Penyusunan ${kurikulumDoc} & Perangkat Ajar`,
                    sumber_dana: 'BOS_REGULER',
                    volume: 1,
                    satuan: 'Paket',
                    harga_satuan: 3000000,
                    tw_split: [0, 0, 3000000, 0],
                  },
                ],
              },
            ],
          }
        : tier === 'SMP'
          ? {
              kode_snp: 'ISI',
              indikator_pbd: 'D.1',
              nama_program: `Pengembangan ${kurikulumDoc}, Muatan Lokal & Perangkat Ajar`,
              sasaran: 'Seluruh mata pelajaran dan muatan lokal memiliki ATP dan Modul Ajar Kurikulum Merdeka yang kontekstual.',
              indikator_kinerja: '100% dokumen kurikulum disahkan setiap awal tahun ajaran dan perangkat ajar guru lengkap.',
              penanggung_jawab: pjKurikulum,
              rkts: [
                {
                  nama_kegiatan: `Workshop Review ${kurikulumDoc} & Penyusunan Perangkat Ajar Guru`,
                  tujuan: 'Menyelaraskan kurikulum operasional, kalender pendidikan, dan modul ajar sesuai karakteristik peserta didik.',
                  indikator_keberhasilan: 'Dokumen kurikulum disahkan dan perangkat ajar seluruh mapel terverifikasi.',
                  penanggung_jawab: pjKurikulum,
                  bulan_pelaksanaan: [6, 7],
                  rkas: [
                    {
                      kode_rekening: '5.1.02.01.01.0052',
                      uraian: `Konsumsi & ATK Workshop Penyusunan ${kurikulumDoc}`,
                      sumber_dana: 'BOS_REGULER',
                      volume: 1,
                      satuan: 'Paket',
                      harga_satuan: 2500000,
                      tw_split: [0, 0, 2500000, 0],
                    },
                  ],
                },
              ],
            }
          : {
              kode_snp: 'ISI',
              indikator_pbd: 'D.1',
              nama_program: `Pengembangan ${kurikulumDoc} & Penguatan Transisi PAUD–${p.code}`,
              sasaran: 'Tersusunnya kurikulum operasional yang ramah anak, mendukung transisi PAUD–SD/MI dan penguatan calistung.',
              indikator_kinerja: '100% dokumen kurikulum disahkan dan seluruh guru kelas memiliki Modul Ajar berdiferensiasi.',
              penanggung_jawab: pjKurikulum,
              rkts: [
                {
                  nama_kegiatan: `Penyusunan ${kurikulumDoc} & Modul Ajar Kelas I–VI`,
                  tujuan: 'Menyusun kurikulum operasional, jadwal tematik/mapel, dan perangkat ajar dasar yang menyenangkan.',
                  indikator_keberhasilan: 'Dokumen kurikulum disahkan dan seluruh guru kelas menggunakan modul ajar terbaru.',
                  penanggung_jawab: pjKurikulum,
                  bulan_pelaksanaan: [6, 7],
                  rkas: [
                    {
                      kode_rekening: '5.1.02.01.01.0052',
                      uraian: `Konsumsi & ATK Rapat Penyusunan ${kurikulumDoc} & Perangkat Ajar`,
                      sumber_dana: 'BOS_REGULER',
                      volume: 1,
                      satuan: 'Paket',
                      harga_satuan: 1500000,
                      tw_split: [0, 0, 1500000, 0],
                    },
                  ],
                },
              ],
            };

  // 2. STANDAR PROSES
  const snpProses: PresetRkjmDef =
    tier === 'SMK'
      ? {
          kode_snp: 'PROSES',
          indikator_pbd: 'D.1',
          nama_program: `Penguatan Pembelajaran Praktik/TEFA, ${p5Label}, PKL & Ekstrakurikuler`,
          sasaran: 'Peserta didik mengikuti pembelajaran berbasis proyek/TEFA, praktik industri (PKL), dan kegiatan karakter.',
          indikator_kinerja: 'Keterlaksanaan KBM >= 95%, 100% siswa peserta PKL tuntas di DUDI, dan gelar karya terlaksana.',
          penanggung_jawab: 'Waka Kurikulum & Hubin',
          rkts: [
            {
              nama_kegiatan: `Pelaksanaan Praktik Kerja Lapangan (PKL), Monitoring DUDI & ${p5Label}`,
              tujuan: 'Membekali kompetensi kerja nyata siswa di dunia usaha/industri serta penguatan karakter.',
              indikator_keberhasilan: 'Seluruh peserta PKL mendapatkan sertifikat kompetensi dari DUDI.',
              penanggung_jawab: 'Waka Hubin',
              bulan_pelaksanaan: [8, 9, 10, 11],
              rkas: [
                {
                  kode_rekening: '5.1.02.01.01.0024',
                  uraian: 'Operasional Pembekalan, Jurnal & Monitoring PKL Siswa di DUDI',
                  sumber_dana: 'BOS_REGULER',
                  volume: 2,
                  satuan: 'Semester',
                  harga_satuan: 4000000,
                  tw_split: [4000000, 0, 4000000, 0],
                },
              ],
            },
          ],
        }
      : tier === 'SD'
        ? {
            kode_snp: 'PROSES',
            indikator_pbd: 'D.1',
            nama_program: `Pembelajaran Aktif Berdiferensiasi, ${p5Label}, Pojok Baca & Pembiasaan Karakter`,
            sasaran: 'Seluruh peserta didik kelas I–VI mengikuti pembelajaran menyenangkan, gerakan literasi, dan pembiasaan ibadah/karakter.',
            indikator_kinerja: 'Keterlaksanaan KBM >= 95%, pojok baca aktif di semua kelas, dan gelar karya terlaksana.',
            penanggung_jawab: pjKesiswaan,
            rkts: [
              {
                nama_kegiatan: `Pelaksanaan Projek ${p5Label}, Gerakan Literasi Sekolah & Ekstrakurikuler Pramuka`,
                tujuan: 'Menumbuhkan minat baca, kreativitas, kemandirian, dan akhlak mulia peserta didik sejak dini.',
                indikator_keberhasilan: 'Minimal 2 tema projek terlaksana per tahun dan ekstrakurikuler berjalan rutin.',
                penanggung_jawab: pjKesiswaan,
                bulan_pelaksanaan: [2, 5, 8, 11],
                rkas: [
                  {
                    kode_rekening: '5.1.02.01.01.0024',
                    uraian: `Bahan Habis Pakai Pembelajaran, Gelar Karya ${p5Label} & Ekstrakurikuler`,
                    sumber_dana: 'BOS_REGULER',
                    volume: 2,
                    satuan: 'Semester',
                    harga_satuan: 1750000,
                    tw_split: [0, 1750000, 0, 1750000],
                  },
                ],
              },
            ],
          }
        : {
            kode_snp: 'PROSES',
            indikator_pbd: 'D.1',
            nama_program: `Penguatan Pembelajaran Aktif, Praktikum Lab, ${p5Label} & Ekstrakurikuler`,
            sasaran: 'Peserta didik mengikuti pembelajaran berdiferensiasi, praktikum laboratorium, projek karakter, dan ekstrakurikuler.',
            indikator_kinerja: `Keterlaksanaan KBM >= 95%, minimal 2 tema ${p5Label} terlaksana, dan kegiatan OSIS/ekskul aktif.`,
            penanggung_jawab: `${pjKurikulum} & ${pjKesiswaan}`,
            rkts: [
              {
                nama_kegiatan: `Pelaksanaan Projek ${p5Label}, Praktikum Lab & Pembinaan OSIS/Ekstrakurikuler`,
                tujuan: 'Menguatkan kompetensi akademik, kolaborasi, kepemimpinan, dan minat bakat peserta didik.',
                indikator_keberhasilan: `Gelar karya ${p5Label} terlaksana tiap semester dan pembinaan ekstrakurikuler aktif.`,
                penanggung_jawab: pjKesiswaan,
                bulan_pelaksanaan: [2, 5, 8, 11],
                rkas: [
                  {
                    kode_rekening: '5.1.02.01.01.0024',
                    uraian: `Bahan Praktikum Lab, Operasional Gelar Karya ${p5Label} & Ekstrakurikuler`,
                    sumber_dana: 'BOS_REGULER',
                    volume: 2,
                    satuan: 'Semester',
                    harga_satuan: 3000000,
                    tw_split: [0, 3000000, 0, 3000000],
                  },
                ],
              },
            ],
          };

  // 3. STANDAR KOMPETENSI LULUSAN (SKL)
  const snpSkl: PresetRkjmDef =
    tier === 'SMK'
      ? {
          kode_snp: 'SKL',
          indikator_pbd: 'A.1',
          nama_program: 'Peningkatan Kompetensi Lulusan, UKK/LSP, Prestasi LKS & Keterserapan BMW',
          sasaran: 'Peserta didik lulus bersertifikat kompetensi (UKK/LSP), berprestasi di LKS, dan terserap kerja/kuliah/wirausaha.',
          indikator_kinerja: '100% lulusan bersertifikat UKK dan angka keterserapan BMW (Bekerja/Melanjutkan/Wirausaha) meningkat.',
          penanggung_jawab: 'Kaprog & Waka Hubin/Kesiswaan',
          rkts: [
            {
              nama_kegiatan: 'Penyelenggaraan Uji Kompetensi Keahlian (UKK) & Pembinaan LKS/BKK',
              tujuan: 'Menguji capaian kompetensi kejuruan siswa bersama penguji eksternal/DUDI serta menyalurkan lulusan.',
              indikator_keberhasilan: '100% peserta UKK dinyatakan kompeten dan lulusan terdata di tracer study BKK.',
              penanggung_jawab: 'Kaprog & Waka Kurikulum',
              bulan_pelaksanaan: [2, 3, 4],
              rkas: [
                {
                  kode_rekening: '5.1.02.01.01.0012',
                  uraian: 'Bahan Praktik & Honor Penguji Eksternal Uji Kompetensi Keahlian (UKK)',
                  sumber_dana: secondaryFund,
                  volume: 1,
                  satuan: 'Kegiatan',
                  harga_satuan: 7500000,
                  tw_split: [7500000, 0, 0, 0],
                },
              ],
            },
          ],
        }
      : tier === 'SMA'
        ? {
            kode_snp: 'SKL',
            indikator_pbd: 'A.1',
            nama_program: `Peningkatan Literasi-Numerasi, Persiapan PTN (SNBP/SNBT) & Prestasi ${isMadrasah ? 'KSM/OSN' : 'OSN/FLS2N'}`,
            sasaran: 'Peserta didik mencapai skor literasi-numerasi tinggi, berprestasi di ajang talenta, dan lolos seleksi PTN.',
            indikator_kinerja: 'Skor Rapor Pendidikan meningkat, minimal 3 prestasi tingkat Kab/Prov, dan keterserapan PTN naik.',
            penanggung_jawab: `${pjKurikulum} & ${pjKesiswaan}`,
            rkts: [
              {
                nama_kegiatan: `Penguatan ANBK, Tryout UTBK-SNBT & Pembinaan Lomba ${isMadrasah ? 'KSM/OSN' : 'OSN/O2SN/FLS2N'}`,
                tujuan: 'Meningkatkan daya saing lulusan ke perguruan tinggi negeri dan prestasi akademik/non-akademik.',
                indikator_keberhasilan: 'ANBK terlaksana 100%, tryout UTBK rutin, dan delegasi lomba meraih kejuaraan.',
                penanggung_jawab: pjKesiswaan,
                bulan_pelaksanaan: [2, 3, 8, 9],
                rkas: [
                  {
                    kode_rekening: '5.1.02.01.01.0012',
                    uraian: `Operasional ANBK, Tryout SNBT & Pembinaan Lomba ${isMadrasah ? 'KSM/OSN' : 'OSN/FLS2N'}`,
                    sumber_dana: secondaryFund,
                    volume: 1,
                    satuan: 'Kegiatan',
                    harga_satuan: 5000000,
                    tw_split: [2500000, 0, 2500000, 0],
                  },
                ],
              },
            ],
          }
        : tier === 'SMP'
          ? {
              kode_snp: 'SKL',
              indikator_pbd: 'A.1',
              nama_program: `Peningkatan Literasi-Numerasi (ANBK) & Prestasi ${isMadrasah ? 'KSM/OSN' : 'OSN/O2SN/FLS2N'}`,
              sasaran: 'Peserta didik memiliki kompetensi literasi-numerasi kuat serta berprestasi akademik dan non-akademik.',
              indikator_kinerja: 'Indikator A.1 & A.2 Rapor Pendidikan kategori Baik dan 100% lulusan melanjutkan ke SMA/SMK/MA.',
              penanggung_jawab: pjKesiswaan,
              rkts: [
                {
                  nama_kegiatan: `Pelaksanaan ANBK Kelas VIII & Pembinaan Lomba ${isMadrasah ? 'KSM/OSN' : 'OSN/O2SN/FLS2N'}`,
                  tujuan: 'Mengukur mutu literasi-numerasi sekolah dan membina siswa berbakat di tingkat kabupaten/provinsi.',
                  indikator_keberhasilan: 'ANBK berjalan lancar tanpa kendala dan siswa berpartisipasi aktif di ajang talenta.',
                  penanggung_jawab: pjKesiswaan,
                  bulan_pelaksanaan: [3, 4, 8, 9],
                  rkas: [
                    {
                      kode_rekening: '5.1.02.01.01.0012',
                      uraian: `Operasional ANBK & Pembinaan Ajang Talenta ${isMadrasah ? 'KSM/OSN' : 'OSN/O2SN/FLS2N'}`,
                      sumber_dana: 'BOS_REGULER',
                      volume: 1,
                      satuan: 'Kegiatan',
                      harga_satuan: 3500000,
                      tw_split: [0, 1500000, 2000000, 0],
                    },
                  ],
                },
              ],
            }
          : {
              kode_snp: 'SKL',
              indikator_pbd: 'A.1',
              nama_program: `Penguatan Literasi-Numerasi Dasar (ANBK), Karakter & Prestasi ${isMadrasah ? 'KSM/Tahfidz' : 'OSN/FLS2N'}`,
              sasaran: 'Seluruh peserta didik tuntas membaca-menulis-berhitung (calistung), berkarakter, dan siap melanjutkan ke SMP/MTs.',
              indikator_kinerja: 'Skor literasi & numerasi ANBK Kelas V meningkat dan 100% lulusan melanjutkan pendidikan.',
              penanggung_jawab: kepalaLabel,
              rkts: [
                {
                  nama_kegiatan: `Pelaksanaan ANBK Kelas V & Pembinaan Lomba ${isMadrasah ? 'KSM/Keagamaan' : 'OSN/O2SN/FLS2N'}`,
                  tujuan: 'Memetakan kemampuan dasar literasi-numerasi dan mengasah bakat siswa sejak usia sekolah dasar.',
                  indikator_keberhasilan: 'ANBK Kelas V tuntas 100% dan siswa mengikuti lomba tingkat kecamatan/kabupaten.',
                  penanggung_jawab: kepalaLabel,
                  bulan_pelaksanaan: [3, 4, 9, 10],
                  rkas: [
                    {
                      kode_rekening: '5.1.02.01.01.0012',
                      uraian: `Operasional ANBK Kelas V & Pembinaan Lomba Siswa ${p.code}`,
                      sumber_dana: 'BOS_REGULER',
                      volume: 1,
                      satuan: 'Kegiatan',
                      harga_satuan: 2000000,
                      tw_split: [0, 0, 1000000, 1000000],
                    },
                  ],
                },
              ],
            };

  // 4. STANDAR PTK
  const snpPtk: PresetRkjmDef = {
    kode_snp: 'PTK',
    indikator_pbd: 'D.3',
    nama_program: `Peningkatan Kompetensi PTK, Komunitas Belajar (${tier === 'SD' ? 'KKG/Kombel' : 'MGMP/Kombel'}) & Supervisi Akademik`,
    sasaran: 'Seluruh guru dan tenaga kependidikan aktif meningkatkan kompetensi pedagogik, profesional, dan pemanfaatan TIK.',
    indikator_kinerja: '100% guru disupervisi minimal 1x per semester dan Komunitas Belajar aktif setiap bulan.',
    penanggung_jawab: `${kepalaLabel}`,
    rkts: [
      {
        nama_kegiatan: `Kegiatan Komunitas Belajar (${tier === 'SD' ? 'KKG/Kombel' : 'IHT/MGMP/Kombel'}) & Supervisi Pembelajaran`,
        tujuan: 'Meningkatkan kualitas perencanaan, praktik mengajar berpusat pada murid, dan refleksi kinerja guru.',
        indikator_keberhasilan: 'Terlaksananya Kombel rutin dan tuntasnya dokumentasi supervisi akademik guru.',
        penanggung_jawab: kepalaLabel,
        bulan_pelaksanaan: [1, 4, 8, 10],
        rkas: [
          {
            kode_rekening: '5.1.02.02.01.0003',
            uraian: `Konsumsi & Operasional IHT / Komunitas Belajar (${tier === 'SD' ? 'KKG' : 'Kombel'}) Guru`,
            sumber_dana: 'BOS_REGULER',
            volume: 2,
            satuan: 'Kegiatan',
            harga_satuan: tier === 'SD' ? 1250000 : 2500000,
            tw_split: tier === 'SD' ? [1250000, 0, 1250000, 0] : [2500000, 0, 2500000, 0],
          },
        ],
      },
    ],
  };

  // 5. STANDAR SARPRAS
  const snpSarpras: PresetRkjmDef = {
    kode_snp: 'SARPRAS',
    indikator_pbd: 'E.1',
    nama_program:
      tier === 'SMK'
        ? 'Pemeliharaan Gedung, Bengkel/Lab & Pengadaan Bahan/Alat Praktik Kejuruan'
        : tier === 'SD'
          ? 'Pemeliharaan Ruang Kelas, Sanitasi, Buku Perpustakaan & Alat Peraga Pembelajaran'
          : 'Pemeliharaan Gedung, Laboratorium IPA/Komputer, Perpustakaan & Perangkat TIK',
    sasaran:
      tier === 'SMK'
        ? 'Seluruh ruang belajar, bengkel praktik, dan fasilitas sanitasi dalam kondisi layak standar K3.'
        : 'Seluruh ruang kelas, perpustakaan, sanitasi, dan sarana TIK dalam kondisi bersih, aman, dan layak pakai.',
    indikator_kinerja: 'Tingkat kelayakan sarana prasarana >= 90% dan kebutuhan buku/alat belajar terpenuhi.',
    penanggung_jawab: pjSarpras,
    rkts: [
      {
        nama_kegiatan:
          tier === 'SMK'
            ? 'Pemeliharaan Ringan Gedung/Bengkel & Pengadaan Bahan Praktik Jurusan'
            : tier === 'SD'
              ? 'Pemeliharaan Ringan Ruang Kelas, Pengadaan Buku Teks/Pengayaan & Alat Peraga'
              : 'Pemeliharaan Ringan Ruang Kelas/Lab, Pengadaan Buku Perpustakaan & Perawatan TIK',
        tujuan: 'Menjaga kelayakan fasilitas belajar agar proses KBM berjalan aman, nyaman, dan produktif.',
        indikator_keberhasilan: 'Kerusakan ringan tertangani cepat dan buku/alat praktik tersedia tepat waktu.',
        penanggung_jawab: pjSarpras,
        bulan_pelaksanaan: [2, 5, 8, 11],
        rkas: [
          {
            kode_rekening: '5.1.02.03.03.0001',
            uraian:
              tier === 'SMK'
                ? 'Pemeliharaan Ringan Ruang Kelas/Bengkel & Bahan Habis Pakai Praktik'
                : tier === 'SD'
                  ? 'Pemeliharaan Ringan Ruang Kelas, Sanitasi & Pengadaan Buku/Alat Peraga'
                  : 'Pemeliharaan Ringan Gedung/Lab, Buku Perpustakaan & Perawatan Perangkat TIK',
            sumber_dana: 'BOS_REGULER',
            volume: 4,
            satuan: 'Triwulan',
            harga_satuan: tier === 'SD' ? 1500000 : 3000000,
            tw_split:
              tier === 'SD'
                ? [1500000, 1500000, 1500000, 1500000]
                : [3000000, 3000000, 3000000, 3000000],
          },
        ],
      },
    ],
  };

  // 6. STANDAR PENGELOLAAN
  const snpPengelolaan: PresetRkjmDef = {
    kode_snp: 'PENGELOLAAN',
    indikator_pbd: 'E.5',
    nama_program: `Penguatan Tata Kelola ${isMadrasah ? 'Madrasah' : 'Sekolah'}, Digitalisasi, PPID & Akuntabilitas ${isMadrasah ? 'PKKM' : 'PKKS'}`,
    sasaran: 'Penyelenggaraan manajemen berbasis data yang transparan, partisipatif, dan akuntabel.',
    indikator_kinerja: `Portofolio ${isMadrasah ? 'PKKM' : 'PKKS'} 5 pilar terverifikasi, layanan PPID aktif, dan rapat kerja terjadwal.`,
    penanggung_jawab: pjTu,
    rkts: [
      {
        nama_kegiatan: `Rapat Kerja, Pengelolaan Layanan PPID & Penyusunan Portofolio ${isMadrasah ? 'PKKM' : 'PKKS'}`,
        tujuan: 'Memastikan keterbukaan informasi publik dan kesiapan dokumen akuntabilitas kinerja pimpinan.',
        indikator_keberhasilan: `Laporan evaluasi diri, DIP PPID, dan dokumen ${isMadrasah ? 'PKKM' : 'PKKS'} terbit setiap semester.`,
        penanggung_jawab: pjTu,
        bulan_pelaksanaan: [1, 6, 7, 12],
        rkas: [
          {
            kode_rekening: '5.1.02.01.01.0026',
            uraian: `Penggandaan Dokumen Manajemen, Rapat Kerja & Layanan PPID/${isMadrasah ? 'PKKM' : 'PKKS'}`,
            sumber_dana: 'BOS_REGULER',
            volume: 2,
            satuan: 'Semester',
            harga_satuan: tier === 'SD' ? 750000 : 1500000,
            tw_split: tier === 'SD' ? [0, 750000, 0, 750000] : [0, 1500000, 0, 1500000],
          },
        ],
      },
    ],
  };

  // 7. STANDAR PEMBIAYAAN
  const snpPembiayaan: PresetRkjmDef = {
    kode_snp: 'PEMBIAYAAN',
    indikator_pbd: 'E.5',
    nama_program: `Pengelolaan Operasional Rutin & Penatausahaan Keuangan ${secondaryFund === 'BOPD' ? 'BOS/BOPD' : 'BOS'}`,
    sasaran: 'Terpenuhinya kebutuhan daya/jasa rutin serta tertib administrasi BKU, pajak, dan pelaporan SPJ.',
    indikator_kinerja: 'Tagihan rutin terbayar 100% tepat waktu dan laporan BKU/SPJ bebas temuan audit.',
    penanggung_jawab: bendaharaLabel,
    rkts: [
      {
        nama_kegiatan: 'Pembayaran Langganan Daya & Jasa (Listrik, Internet, Air) & ATK Operasional',
        tujuan: 'Menjamin kelancaran operasional harian pembelajaran, jaringan internet, dan administrasi.',
        indikator_keberhasilan: 'Layanan listrik, internet, air, dan ATK tersedia tanpa gangguan sepanjang tahun.',
        penanggung_jawab: bendaharaLabel,
        bulan_pelaksanaan: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        rkas: [
          {
            kode_rekening: '5.1.02.02.01.0061',
            uraian: 'Langganan Listrik, Internet & Layanan Digital Operasional',
            sumber_dana: secondaryFund,
            volume: 12,
            satuan: 'Bulan',
            harga_satuan: tier === 'SD' ? 600000 : 1500000,
            tw_split:
              tier === 'SD'
                ? [1800000, 1800000, 1800000, 1800000]
                : [4500000, 4500000, 4500000, 4500000],
          },
          {
            kode_rekening: '5.1.02.01.01.0024',
            uraian: 'Belanja Alat Tulis Kantor (ATK) & Pemberkasan SPJ Bulanan',
            sumber_dana: 'BOS_REGULER',
            volume: 4,
            satuan: 'Triwulan',
            harga_satuan: tier === 'SD' ? 750000 : 1500000,
            tw_split:
              tier === 'SD'
                ? [750000, 750000, 750000, 750000]
                : [1500000, 1500000, 1500000, 1500000],
          },
        ],
      },
    ],
  };

  // 8. STANDAR PENILAIAN
  const snpPenilaian: PresetRkjmDef = {
    kode_snp: 'PENILAIAN',
    indikator_pbd: 'D.1',
    nama_program: `Penyelenggaraan Asesmen Pembelajaran (${tier === 'SD' ? 'STS, SAS & Asesmen Akhir' : 'STS, SAS/ASAT, CBT'}) & Pengolahan Rapor`,
    sasaran: 'Seluruh peserta didik mengikuti asesmen formatif dan sumatif secara objektif, terukur, dan transparan.',
    indikator_kinerja: '100% nilai asesmen dan rapor peserta didik terbit tepat waktu setiap semester.',
    penanggung_jawab: pjKurikulum,
    rkts: [
      {
        nama_kegiatan: `Pelaksanaan Asesmen Sumatif (${tier === 'SD' ? 'STS/SAS' : 'STS/SAS/CBT'}) & Pengolahan/Cetak Rapor`,
        tujuan: 'Mengukur ketercapaian tujuan pembelajaran dan menyusun laporan hasil belajar peserta didik.',
        indikator_keberhasilan: 'Pelaksanaan STS & SAS berjalan lancar dan 100% rapor dibagikan sesuai kalender pendidikan.',
        penanggung_jawab: pjKurikulum,
        bulan_pelaksanaan: [3, 6, 9, 12],
        rkas: [
          {
            kode_rekening: '5.1.02.01.01.0026',
            uraian: `Operasional Pelaksanaan Asesmen (${tier === 'SD' ? 'STS/SAS' : 'STS/SAS/CBT'}) & Cetak Rapor`,
            sumber_dana: 'BOS_REGULER',
            volume: 2,
            satuan: 'Semester',
            harga_satuan: tier === 'SD' ? 1250000 : 3000000,
            tw_split: tier === 'SD' ? [0, 1250000, 0, 1250000] : [0, 3000000, 0, 3000000],
          },
        ],
      },
    ],
  };

  return [
    snpIsi,
    snpProses,
    snpSkl,
    snpPtk,
    snpSarpras,
    snpPengelolaan,
    snpPembiayaan,
    snpPenilaian,
  ];
}

export async function applyPerencanaanPreset(
  tenantId: string,
  rawBody: unknown,
  actor: PerencanaanActor
) {
  const parsed = presetSchema.safeParse(rawBody || {});
  if (!parsed.success) {
    throw new PerencanaanError('Parameter preset perencanaan tidak valid.', 400);
  }
  const { mode, tahun_pelajaran_id } = parsed.data;

  const [sekolah, tp] = await Promise.all([
    prisma.sekolah.findFirst({ where: { tenant_id: tenantId }, select: { jenjang: true } }),
    resolveActiveTahunPelajaranId(tenantId, tahun_pelajaran_id),
  ]);

  if ((mode === 'RKT_ONLY' || mode === 'FULL_BUNDLE') && !tp?.id) {
    throw new PerencanaanError('Tahun pelajaran aktif belum ditemukan untuk menerapkan RKT / RKAS.', 400);
  }

  // Infer periode 4 tahunan dari tahun pelajaran aktif (misal "2026/2027" -> 2026..2030)
  const yearMatch = String(tp?.tahun || '').match(/(20\d{2})/);
  const startYear = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
  const endYear = startYear + 4;
  const jenjang = String(sekolah?.jenjang || 'SMK');

  const catalog = buildPresetCatalog(jenjang);

  const result = await prisma.$transaction(async (tx) => {
    const existingRkjms = await tx.rkjmProgram.findMany({
      where: { tenant_id: tenantId },
      select: { id: true, nama_program: true, kode_snp: true },
    });
    const rkjmByName = new Map(
      existingRkjms.map((p) => [p.nama_program.trim().toLowerCase(), p.id])
    );
    const rkjmBySnp = new Map<string, string>();
    for (const p of existingRkjms) {
      if (!rkjmBySnp.has(p.kode_snp)) rkjmBySnp.set(p.kode_snp, p.id);
    }

    const existingRkts = tp?.id
      ? await tx.rktKegiatan.findMany({
          where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id },
          select: { id: true, nama_kegiatan: true },
        })
      : [];
    const rktByName = new Map(
      existingRkts.map((k) => [k.nama_kegiatan.trim().toLowerCase(), k.id])
    );

    const existingRkas = tp?.id
      ? await tx.rkasAnggaran.findMany({
          where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id },
          select: { id: true, uraian: true, rkt_kegiatan_id: true },
        })
      : [];
    const rkasKeySet = new Set(
      existingRkas.map((r) => `${r.rkt_kegiatan_id}::${r.uraian.trim().toLowerCase()}`)
    );

    let createdRkjm = 0;
    let createdRkt = 0;
    let createdRkas = 0;
    let skipped = 0;

    for (const prog of catalog) {
      const rkjmKey = prog.nama_program.trim().toLowerCase();
      let rkjmId = rkjmByName.get(rkjmKey) || (mode === 'RKT_ONLY' ? rkjmBySnp.get(prog.kode_snp) : undefined);

      if (mode !== 'RKT_ONLY') {
        if (!rkjmId) {
          const created = await tx.rkjmProgram.create({
            data: {
              tenant_id: tenantId,
              periode_mulai: startYear,
              periode_selesai: endYear,
              kode_snp: prog.kode_snp,
              indikator_pbd: prog.indikator_pbd,
              nama_program: prog.nama_program,
              sasaran: prog.sasaran,
              indikator_kinerja: prog.indikator_kinerja,
              penanggung_jawab: prog.penanggung_jawab,
              target_tahun_1: true,
              target_tahun_2: true,
              target_tahun_3: true,
              target_tahun_4: true,
              status: 'AKTIF',
              created_by: actor.userId || null,
            },
          });
          rkjmId = created.id;
          rkjmByName.set(rkjmKey, rkjmId);
          if (!rkjmBySnp.has(prog.kode_snp)) rkjmBySnp.set(prog.kode_snp, rkjmId);
          createdRkjm += 1;
        } else {
          skipped += 1;
        }
      }

      if ((mode === 'RKT_ONLY' || mode === 'FULL_BUNDLE') && tp?.id) {
        for (const rktDef of prog.rkts) {
          const rktKey = rktDef.nama_kegiatan.trim().toLowerCase();
          let rktId = rktByName.get(rktKey);

          if (!rktId) {
            const createdKeg = await tx.rktKegiatan.create({
              data: {
                tenant_id: tenantId,
                tahun_pelajaran_id: tp.id,
                rkjm_program_id: rkjmId || null,
                kode_snp: prog.kode_snp,
                indikator_pbd: prog.indikator_pbd,
                nama_kegiatan: rktDef.nama_kegiatan,
                tujuan: rktDef.tujuan,
                indikator_keberhasilan: rktDef.indikator_keberhasilan,
                penanggung_jawab: rktDef.penanggung_jawab,
                bulan_pelaksanaan: rktDef.bulan_pelaksanaan,
                status: 'RENCANA',
                created_by: actor.userId || null,
              },
            });
            rktId = createdKeg.id;
            rktByName.set(rktKey, rktId);
            createdRkt += 1;
          } else {
            skipped += 1;
          }

          if (mode === 'FULL_BUNDLE') {
            for (const rkasDef of rktDef.rkas) {
              const rkasKey = `${rktId}::${rkasDef.uraian.trim().toLowerCase()}`;
              if (rkasKeySet.has(rkasKey)) {
                skipped += 1;
                continue;
              }
              const totalAnggaran = Math.round(rkasDef.volume * rkasDef.harga_satuan);
              const [tw1, tw2, tw3, tw4] = rkasDef.tw_split || [totalAnggaran, 0, 0, 0];
              await tx.rkasAnggaran.create({
                data: {
                  tenant_id: tenantId,
                  tahun_pelajaran_id: tp.id,
                  rkt_kegiatan_id: rktId,
                  kode_rekening: rkasDef.kode_rekening,
                  uraian: rkasDef.uraian,
                  sumber_dana: rkasDef.sumber_dana,
                  volume: rkasDef.volume,
                  satuan: rkasDef.satuan,
                  harga_satuan: rkasDef.harga_satuan,
                  total_anggaran: totalAnggaran,
                  tw1,
                  tw2,
                  tw3,
                  tw4,
                  realisasi: 0,
                  status: 'RENCANA',
                  catatan: 'Template preset standar — silakan sesuaikan volume & harga satuan sesuai pagu sekolah.',
                  created_by: actor.userId || null,
                },
              });
              rkasKeySet.add(rkasKey);
              createdRkas += 1;
            }
          }
        }
      }
    }

    return {
      mode,
      jenjang,
      periode: `${startYear}-${endYear}`,
      created_rkjm: createdRkjm,
      created_rkt: createdRkt,
      created_rkas: createdRkas,
      skipped,
    };
  });
  await invalidatePerencanaanCache(tenantId);
  return result;
}
