import { z } from 'zod';
import { prisma } from '@/utils/prisma';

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

export async function canManagePerencanaan(tenantId: string, actor: PerencanaanActor): Promise<boolean> {
  const role = String(actor.roleName || '').toUpperCase();
  if (ADMIN_ROLES.has(role) || role === 'TU') return true;
  const codes = await getUserPositionCodes(tenantId, actor.userId);
  return codes.some((c) => MANAGER_POSITIONS.has(c));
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

  return {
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
}

/**
 * Helper SSOT untuk Pilar 2 PKKS (dipanggil oleh pkks.service.ts)
 */
export async function getPerencanaanPkksSummary(tenantId: string, tahunPelajaranId: string) {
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

  return {
    total_rkjm: totalRkjm,
    total_rkt: totalRkt,
    rkt_terlaksana: rktTerlaksana,
    total_rkas_items: rkasAgg._count.id || 0,
    total_anggaran: rkasAgg._sum.total_anggaran || 0,
    total_realisasi: rkasAgg._sum.realisasi || 0,
    tersedia: totalRkjm > 0 || totalRkt > 0 || (rkasAgg._count.id || 0) > 0,
  };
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
  return prisma.rkjmProgram.create({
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
}

export async function updateRkjm(tenantId: string, id: string, rawBody: unknown) {
  const existing = await prisma.rkjmProgram.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Program RKJM tidak ditemukan.', 404);
  const parsed = rkjmSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data RKJM tidak valid.', 400);
  }
  return prisma.rkjmProgram.update({
    where: { id },
    data: parsed.data,
  });
}

export async function deleteRkjm(tenantId: string, id: string) {
  const existing = await prisma.rkjmProgram.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Program RKJM tidak ditemukan.', 404);
  await prisma.rkjmProgram.delete({ where: { id } });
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
  return prisma.rktKegiatan.create({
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
}

export async function updateRkt(tenantId: string, id: string, rawBody: unknown) {
  const existing = await prisma.rktKegiatan.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Kegiatan RKT tidak ditemukan.', 404);
  const parsed = rktSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data RKT tidak valid.', 400);
  }
  return prisma.rktKegiatan.update({
    where: { id },
    data: parsed.data,
  });
}

export async function deleteRkt(tenantId: string, id: string) {
  const existing = await prisma.rktKegiatan.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Kegiatan RKT tidak ditemukan.', 404);
  await prisma.rktKegiatan.delete({ where: { id } });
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

  return prisma.rkasAnggaran.create({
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

  return prisma.rkasAnggaran.update({
    where: { id },
    data: {
      ...d,
      total_anggaran: totalAnggaran,
    },
  });
}

export async function deleteRkas(tenantId: string, id: string) {
  const existing = await prisma.rkasAnggaran.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) throw new PerencanaanError('Rincian RKAS tidak ditemukan.', 404);
  await prisma.rkasAnggaran.delete({ where: { id } });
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

  return {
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

  return prisma.$transaction(async (tx) => {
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
}

const bkuUpdateSchema = bkuSchema.partial();

export async function updateBkuTransaksi(tenantId: string, id: string, rawBody: unknown) {
  const parsed = bkuUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new PerencanaanError(parsed.error.issues[0]?.message || 'Data pembaruan BKU tidak valid.', 400);
  }
  const d = parsed.data;

  return prisma.$transaction(async (tx) => {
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
}

export async function deleteBkuTransaksi(tenantId: string, id: string) {
  return prisma.$transaction(async (tx) => {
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
}
