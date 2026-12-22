import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';

const PROKER_CACHE_TTL_SECONDS = 60;

async function invalidateProkerCache(tenantId: string): Promise<void> {
  try {
    await cacheService.deletePattern(`proker:*:${tenantId}*`);
  } catch {
    // Abaikan kegagalan invalidasi cache agar mutasi tetap sukses
  }
}

export type ProkerDivisionCode =
  | 'KURIKULUM'
  | 'KESISWAAN'
  | 'HUBIN'
  | 'SARPRAS'
  | 'BPBK'
  | 'KAPROG'
  | 'TU'
  | 'KEPSEK'
  | 'BKK'
  | 'BENDAHARA'
  | 'TOOLMAN'
  | 'WALIKELAS'
  | 'KOPERASI'
  | 'KETARUNAAN'
  | 'EKOLOGI'
  | 'DHUHA';

export type ProkerApprovalStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export interface ProkerActorContext {
  userId?: string | null;
  fullName?: string | null;
  canApprove: boolean;
  allowedDivisions: ProkerDivisionCode[] | 'ALL';
}

const VALID_DIVISIONS: readonly ProkerDivisionCode[] = [
  'KURIKULUM',
  'KESISWAAN',
  'HUBIN',
  'SARPRAS',
  'BPBK',
  'KAPROG',
  'TU',
  'KEPSEK',
  'BKK',
  'BENDAHARA',
  'TOOLMAN',
  'WALIKELAS',
  'KOPERASI',
  'KETARUNAAN',
  'EKOLOGI',
  'DHUHA',
];

function normalizeDivision(raw?: string | null, fallback: ProkerDivisionCode = 'KURIKULUM'): ProkerDivisionCode {
  const upper = String(raw || '').trim().toUpperCase() as ProkerDivisionCode;
  return VALID_DIVISIONS.includes(upper) ? upper : fallback;
}

function normalizeMonths(raw: unknown): string | null {
  if (Array.isArray(raw)) {
    const nums = raw
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
    return Array.from(new Set(nums)).sort((a, b) => a - b).join(',') || null;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const nums = raw
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
    return Array.from(new Set(nums)).sort((a, b) => a - b).join(',') || null;
  }
  return null;
}

export class ProkerDivisiService {
  public async getList(
    tenantId: string,
    params: {
      division_code?: string;
      tahun_pelajaran_id?: string;
      semester?: string;
      approval_status?: string;
      status_pelaksanaan?: string;
      unit_id?: string;
      search?: string;
    },
    actor: ProkerActorContext
  ) {
    const baseWhere: Record<string, unknown> = { tenant_id: tenantId };

    if (params.tahun_pelajaran_id) {
      baseWhere.tahun_pelajaran_id = params.tahun_pelajaran_id;
    }
    if (params.unit_id) {
      baseWhere.unit_id = params.unit_id;
    }

    if (actor.allowedDivisions !== 'ALL') {
      const reqDiv =
        params.division_code && params.division_code !== 'ALL'
          ? normalizeDivision(params.division_code)
          : null;
      if (reqDiv && actor.allowedDivisions.includes(reqDiv)) {
        baseWhere.division_code = reqDiv;
      } else {
        baseWhere.division_code = { in: actor.allowedDivisions };
      }
    } else if (params.division_code && params.division_code !== 'ALL') {
      baseWhere.division_code = normalizeDivision(params.division_code);
    }

    const where: Record<string, unknown> = { ...baseWhere };
    if (params.semester && params.semester !== 'ALL') where.semester = params.semester;
    if (params.approval_status && params.approval_status !== 'ALL') {
      where.approval_status = params.approval_status;
    }
    if (params.status_pelaksanaan && params.status_pelaksanaan !== 'ALL') {
      where.status_pelaksanaan = params.status_pelaksanaan;
    }
    if (params.search) {
      where.OR = [
        { nama_program: { contains: params.search, mode: 'insensitive' } },
        { kode_program: { contains: params.search, mode: 'insensitive' } },
        { tujuan: { contains: params.search, mode: 'insensitive' } },
        { sasaran: { contains: params.search, mode: 'insensitive' } },
        { penanggung_jawab: { contains: params.search, mode: 'insensitive' } },
      ];
    }

    const canUseCache = !params.search;
    const scopeSig =
      actor.allowedDivisions === 'ALL' ? 'ALL' : [...actor.allowedDivisions].sort().join(',');
    const cacheKey = `proker:list:${tenantId}:${scopeSig}:${params.division_code || 'ALL'}:${params.tahun_pelajaran_id || 'ALL'}:${params.semester || 'ALL'}:${params.approval_status || 'ALL'}:${params.status_pelaksanaan || 'ALL'}:${params.unit_id || 'ALL'}`;

    if (canUseCache) {
      const cached = await cacheService.get<{ data: any[]; summary: any }>(cacheKey).catch(() => null);
      if (cached) return cached;
    }

    const [items, groupedApproval, aggStats, selesaiCount] = await Promise.all([
      (prisma as any).prokerDivisi.findMany({
        where,
        orderBy: [{ created_at: 'desc' }],
      }),
      (prisma as any).prokerDivisi.groupBy({
        by: ['approval_status'],
        where: baseWhere,
        _count: { _all: true },
      }),
      (prisma as any).prokerDivisi.aggregate({
        where: baseWhere,
        _count: { _all: true },
        _avg: { progres_persen: true },
        _sum: { estimasi_anggaran: true },
      }),
      (prisma as any).prokerDivisi.count({
        where: { ...baseWhere, status_pelaksanaan: 'SELESAI' },
      }),
    ]);

    const summary = {
      total: Number(aggStats?._count?._all || 0),
      draft: 0,
      pending_approval: 0,
      approved: 0,
      rejected: 0,
      selesai: Number(selesaiCount || 0),
      avg_progres: Math.round(Number(aggStats?._avg?.progres_persen || 0)),
      total_anggaran: Number(aggStats?._sum?.estimasi_anggaran || 0),
    };

    for (const row of groupedApproval || []) {
      const c = Number(row._count?._all || 0);
      if (row.approval_status === 'DRAFT') summary.draft = c;
      else if (row.approval_status === 'PENDING_APPROVAL') summary.pending_approval = c;
      else if (row.approval_status === 'APPROVED') summary.approved = c;
      else if (row.approval_status === 'REJECTED') summary.rejected = c;
    }

    const result = { data: items, summary };
    if (canUseCache) {
      await cacheService.set(cacheKey, result, PROKER_CACHE_TTL_SECONDS).catch(() => {});
    }
    return result;
  }

  public async create(tenantId: string, payload: any, actor: ProkerActorContext) {
    const nama = String(payload.nama_program || '').trim();
    if (!nama) {
      const err: any = new Error('Nama program kerja wajib diisi');
      err.statusCode = 400;
      throw err;
    }

    const defaultDiv: ProkerDivisionCode =
      actor.allowedDivisions !== 'ALL' && actor.allowedDivisions.length > 0
        ? actor.allowedDivisions[0]
        : 'KURIKULUM';
    let divCode = normalizeDivision(payload.division_code, defaultDiv);
    if (actor.allowedDivisions !== 'ALL' && !actor.allowedDivisions.includes(divCode)) {
      divCode = actor.allowedDivisions[0] || defaultDiv;
    }

    const submitAction = String(payload.submit_action || 'DRAFT').toUpperCase();
    let approvalStatus: ProkerApprovalStatus = 'DRAFT';
    if (actor.canApprove && submitAction === 'APPROVE') {
      approvalStatus = 'APPROVED';
    } else if (submitAction === 'SUBMIT') {
      approvalStatus = 'PENDING_APPROVAL';
    }

    const progres = Math.min(100, Math.max(0, Number(payload.progres_persen || 0)));
    const statusPelaksanaan =
      payload.status_pelaksanaan ||
      (progres >= 100 ? 'SELESAI' : progres > 0 ? 'BERJALAN' : 'BELUM_MULAI');

    const created = await (prisma as any).prokerDivisi.create({
      data: {
        tenant_id: tenantId,
        tahun_pelajaran_id: payload.tahun_pelajaran_id || null,
        semester: payload.semester || 'TAHUNAN',
        division_code: divCode,
        unit_id: payload.unit_id || null,
        unit_label: payload.unit_label || null,
        kode_program: payload.kode_program || null,
        nama_program: nama,
        kategori: payload.kategori || 'RUTIN',
        tujuan: payload.tujuan || null,
        sasaran: payload.sasaran || null,
        indikator_keberhasilan: payload.indikator_keberhasilan || null,
        penanggung_jawab: payload.penanggung_jawab || actor.fullName || null,
        bulan_pelaksanaan: normalizeMonths(payload.bulan_pelaksanaan),
        estimasi_anggaran: Number(payload.estimasi_anggaran || 0),
        sumber_dana: payload.sumber_dana || 'BOS_REGULER',
        progres_persen: progres,
        status_pelaksanaan: statusPelaksanaan,
        catatan_realisasi: payload.catatan_realisasi || null,
        bukti_url: payload.bukti_url || null,
        approval_status: approvalStatus,
        created_by_id: actor.userId || null,
        reviewed_by_id: approvalStatus === 'APPROVED' ? actor.userId || null : null,
        reviewed_at: approvalStatus === 'APPROVED' ? new Date() : null,
      },
    });
    await invalidateProkerCache(tenantId);
    return created;
  }

  /**
   * Batch insert preset program kerja dalam 1 single query (anti-N+1 + anti-duplikat server-side).
   */
  public async createBatch(tenantId: string, rawItems: any[], actor: ProkerActorContext) {
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      const err: any = new Error('Daftar preset tidak boleh kosong');
      err.statusCode = 400;
      throw err;
    }

    const defaultDiv: ProkerDivisionCode =
      actor.allowedDivisions !== 'ALL' && actor.allowedDivisions.length > 0
        ? actor.allowedDivisions[0]
        : 'KURIKULUM';

    const firstTpId = rawItems[0]?.tahun_pelajaran_id || null;
    const firstUnitId = rawItems[0]?.unit_id || null;

    // Ambil nama program yang sudah ada agar zero-duplicate di level DB
    const existingRows = await (prisma as any).prokerDivisi.findMany({
      where: {
        tenant_id: tenantId,
        ...(firstTpId ? { tahun_pelajaran_id: firstTpId } : {}),
        ...(firstUnitId ? { unit_id: firstUnitId } : {}),
      },
      select: { nama_program: true, division_code: true },
    });
    const existingKeys = new Set(
      existingRows.map((r: any) => `${String(r.division_code).toUpperCase()}::${String(r.nama_program).trim().toLowerCase()}`)
    );

    const rowsToInsert: Record<string, unknown>[] = [];
    for (const payload of rawItems.slice(0, 50)) {
      const nama = String(payload?.nama_program || '').trim();
      if (!nama) continue;

      let divCode = normalizeDivision(payload.division_code, defaultDiv);
      if (actor.allowedDivisions !== 'ALL' && !actor.allowedDivisions.includes(divCode)) {
        divCode = actor.allowedDivisions[0] || defaultDiv;
      }

      const dedupKey = `${divCode}::${nama.toLowerCase()}`;
      if (existingKeys.has(dedupKey)) continue;
      existingKeys.add(dedupKey);

      rowsToInsert.push({
        tenant_id: tenantId,
        tahun_pelajaran_id: payload.tahun_pelajaran_id || null,
        semester: payload.semester || 'TAHUNAN',
        division_code: divCode,
        unit_id: payload.unit_id || null,
        unit_label: payload.unit_label || null,
        nama_program: nama,
        kategori: payload.kategori || 'RUTIN',
        tujuan: payload.tujuan || null,
        sasaran: payload.sasaran || null,
        indikator_keberhasilan: payload.indikator_keberhasilan || null,
        penanggung_jawab: payload.penanggung_jawab || actor.fullName || null,
        bulan_pelaksanaan: normalizeMonths(payload.bulan_pelaksanaan),
        estimasi_anggaran: Number(payload.estimasi_anggaran || 0),
        sumber_dana: payload.sumber_dana || 'BOS_REGULER',
        progres_persen: 0,
        status_pelaksanaan: 'BELUM_MULAI',
        approval_status: 'DRAFT',
        created_by_id: actor.userId || null,
      });
    }

    if (rowsToInsert.length === 0) {
      return { inserted_count: 0 };
    }

    const res = await (prisma as any).prokerDivisi.createMany({
      data: rowsToInsert,
      skipDuplicates: true,
    });
    await invalidateProkerCache(tenantId);
    return { inserted_count: Number(res?.count || rowsToInsert.length) };
  }

  public async update(tenantId: string, id: string, payload: any, actor: ProkerActorContext) {
    const existing = await (prisma as any).prokerDivisi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      const err: any = new Error('Program kerja tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    if (
      actor.allowedDivisions !== 'ALL' &&
      !actor.allowedDivisions.includes(normalizeDivision(existing.division_code))
    ) {
      const err: any = new Error('Anda hanya dapat mengubah program kerja milik divisi Anda sendiri');
      err.statusCode = 403;
      throw err;
    }

    const data: Record<string, unknown> = {};
    if (payload.tahun_pelajaran_id !== undefined) data.tahun_pelajaran_id = payload.tahun_pelajaran_id || null;
    if (payload.semester !== undefined) data.semester = payload.semester;
    if (payload.kode_program !== undefined) data.kode_program = payload.kode_program || null;
    if (payload.nama_program !== undefined) data.nama_program = String(payload.nama_program).trim();
    if (payload.kategori !== undefined) data.kategori = payload.kategori;
    if (payload.tujuan !== undefined) data.tujuan = payload.tujuan || null;
    if (payload.sasaran !== undefined) data.sasaran = payload.sasaran || null;
    if (payload.indikator_keberhasilan !== undefined) data.indikator_keberhasilan = payload.indikator_keberhasilan || null;
    if (payload.penanggung_jawab !== undefined) data.penanggung_jawab = payload.penanggung_jawab || null;
    if (payload.bulan_pelaksanaan !== undefined) data.bulan_pelaksanaan = normalizeMonths(payload.bulan_pelaksanaan);
    if (payload.estimasi_anggaran !== undefined) data.estimasi_anggaran = Number(payload.estimasi_anggaran || 0);
    if (payload.sumber_dana !== undefined) data.sumber_dana = payload.sumber_dana || null;
    if (payload.catatan_realisasi !== undefined) data.catatan_realisasi = payload.catatan_realisasi || null;
    if (payload.bukti_url !== undefined) data.bukti_url = payload.bukti_url || null;

    if (payload.progres_persen !== undefined) {
      const progres = Math.min(100, Math.max(0, Number(payload.progres_persen || 0)));
      data.progres_persen = progres;
      if (payload.status_pelaksanaan === undefined) {
        data.status_pelaksanaan = progres >= 100 ? 'SELESAI' : progres > 0 ? 'BERJALAN' : 'BELUM_MULAI';
      }
    }
    if (payload.status_pelaksanaan !== undefined) {
      data.status_pelaksanaan = payload.status_pelaksanaan;
    }

    if (actor.canApprove && payload.division_code !== undefined) {
      data.division_code = normalizeDivision(payload.division_code);
    }

    const submitAction = payload.submit_action ? String(payload.submit_action).toUpperCase() : null;
    if (submitAction === 'SUBMIT') {
      data.approval_status = 'PENDING_APPROVAL';
      data.rejection_note = null;
    } else if (submitAction === 'APPROVE' && actor.canApprove) {
      data.approval_status = 'APPROVED';
      data.rejection_note = null;
      data.reviewed_by_id = actor.userId || null;
      data.reviewed_at = new Date();
    } else if (submitAction === 'DRAFT' && existing.approval_status !== 'APPROVED') {
      data.approval_status = 'DRAFT';
    }

    const updated = await (prisma as any).prokerDivisi.update({ where: { id }, data });
    await invalidateProkerCache(tenantId);
    return updated;
  }

  public async submitForApproval(tenantId: string, id: string, actor: ProkerActorContext) {
    const existing = await (prisma as any).prokerDivisi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      const err: any = new Error('Program kerja tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }
    if (
      actor.allowedDivisions !== 'ALL' &&
      !actor.allowedDivisions.includes(normalizeDivision(existing.division_code))
    ) {
      const err: any = new Error('Anda hanya dapat mengajukan program kerja milik divisi Anda sendiri');
      err.statusCode = 403;
      throw err;
    }

    const updated = await (prisma as any).prokerDivisi.update({
      where: { id },
      data: {
        approval_status: 'PENDING_APPROVAL',
        rejection_note: null,
      },
    });
    await invalidateProkerCache(tenantId);
    return updated;
  }

  public async review(
    tenantId: string,
    id: string,
    action: 'APPROVE' | 'REJECT',
    rejectionNote: string | undefined,
    actor: ProkerActorContext
  ) {
    if (!actor.canApprove) {
      const err: any = new Error('Hanya Kepala Sekolah / Admin yang berwenang mengesahkan (ACC) Program Kerja');
      err.statusCode = 403;
      throw err;
    }

    const existing = await (prisma as any).prokerDivisi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      const err: any = new Error('Program kerja tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    const isApprove = action === 'APPROVE';
    const updated = await (prisma as any).prokerDivisi.update({
      where: { id },
      data: {
        approval_status: isApprove ? 'APPROVED' : 'REJECTED',
        rejection_note: isApprove
          ? null
          : (rejectionNote || '').trim() || 'Mohon lengkapi indikator keberhasilan & jadwal pelaksanaan.',
        reviewed_by_id: actor.userId || null,
        reviewed_at: new Date(),
      },
    });
    await invalidateProkerCache(tenantId);
    return updated;
  }

  public async remove(tenantId: string, id: string, actor: ProkerActorContext) {
    const existing = await (prisma as any).prokerDivisi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      const err: any = new Error('Program kerja tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }
    if (
      actor.allowedDivisions !== 'ALL' &&
      !actor.allowedDivisions.includes(normalizeDivision(existing.division_code))
    ) {
      const err: any = new Error('Anda hanya dapat menghapus program kerja milik divisi Anda sendiri');
      err.statusCode = 403;
      throw err;
    }
    await (prisma as any).prokerDivisi.delete({ where: { id } });
    await invalidateProkerCache(tenantId);
    return true;
  }
}

export const prokerDivisiService = new ProkerDivisiService();
