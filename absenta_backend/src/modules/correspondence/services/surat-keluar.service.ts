import { prisma } from '../../../utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { Prisma } from '@prisma/client';

const SURAT_KELUAR_CACHE_TTL = 60; // 1 menit

export class SuratKeluarService {
  static async invalidateCache(tenantId: string): Promise<void> {
    try {
      await Promise.all([
        cacheService.deletePattern(`surat_keluar:${tenantId}:*`),
        cacheService.deletePattern(`pkks:${tenantId}:*`),
      ]);
    } catch {
      // Abaikan kegagalan invalidasi cache
    }
  }

  static async getAll(tenantId: string, query: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    kategori_surat?: string;
  }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const offset = (page - 1) * limit;
    const searchKey = (query.search || '').trim().toLowerCase();

    const cacheKey = `surat_keluar:${tenantId}:list:${query.status || 'ALL'}:${query.kategori_surat || 'ALL'}:${searchKey}:${page}:${limit}`;
    try {
      const cached = await cacheService.get<any>(cacheKey);
      if (cached) return cached;
    } catch {
      // Lanjutkan ke query database
    }

    const where: Prisma.SuratKeluarWhereInput = {
      tenant_id: tenantId,
    };

    if (query.status) {
      where.status = query.status;
    }

    if (query.kategori_surat) {
      where.kategori_surat = query.kategori_surat;
    }

    if (query.search) {
      where.OR = [
        { nomor_surat: { contains: query.search, mode: 'insensitive' } },
        { judul: { contains: query.search, mode: 'insensitive' } },
        { tujuan_surat: { contains: query.search, mode: 'insensitive' } },
        { isi_ringkas: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [total, list] = await Promise.all([
      prisma.suratKeluar.count({ where }),
      prisma.suratKeluar.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { created_at: 'desc' },
        include: {
          Siswa: {
            select: {
              id: true,
              nama_siswa: true,
              nis: true,
              Kelas: { select: { nama_kelas: true } }
            }
          },
          CreatedBy: {
            select: { id: true, full_name: true }
          },
          ApprovedBy: {
            select: { id: true, full_name: true }
          }
        }
      })
    ]);

    const result = {
      list,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      }
    };

    try {
      await cacheService.set(cacheKey, result, SURAT_KELUAR_CACHE_TTL);
    } catch {
      // Abaikan kegagalan penulisan cache
    }
    return result;
  }

  static async getById(tenantId: string, id: string) {
    return prisma.suratKeluar.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        Siswa: {
          select: {
            id: true,
            nama_siswa: true,
            nis: true,
            Kelas: { select: { nama_kelas: true } }
          }
        },
        CreatedBy: {
          select: { id: true, full_name: true }
        },
        ApprovedBy: {
          select: { id: true, full_name: true }
        }
      }
    });
  }

  static async generateNomorSurat(tenantId: string, kategori: string) {
    const currentYear = new Date().getFullYear();
    const count = await prisma.suratKeluar.count({
      where: {
        tenant_id: tenantId,
        tanggal_surat: {
          gte: new Date(`${currentYear}-01-01`),
          lte: new Date(`${currentYear}-12-31`)
        }
      }
    });
    const runningNum = String(count + 1).padStart(3, '0');
    let kodeSeksi = 'Dinas';
    if (kategori === 'Undangan' || kategori === 'Hubin' || kategori === 'MoU / Kerja Sama' || kategori === 'Sertifikat PKL') kodeSeksi = 'Hubin';
    else if (kategori === 'Panggilan' || kategori === 'Kesiswaan' || kategori === 'Dispensasi') kodeSeksi = 'Kesiswaan';
    else if (kategori === 'Kurikulum' || kategori === 'Akademik') kodeSeksi = 'Kurikulum';
    else if (kategori === 'Sarpras') kodeSeksi = 'Sarpras';
    else if (kategori === 'Keuangan') kodeSeksi = 'Keuangan';
    else if (kategori === 'Kepegawaian' || kategori === 'Surat Tugas' || kategori === 'Surat Kuasa' || kategori === 'SK') kodeSeksi = 'TU';
    else if (kategori === 'Permohonan' || kategori === 'Surat Keterangan' || kategori === 'Keterangan' || kategori === 'Pengantar' || kategori === 'Rekomendasi') kodeSeksi = 'TU';

    return `800 / ${runningNum} / ${kodeSeksi} / ${currentYear}`;
  }

  static async create(tenantId: string, userId: string, data: {
    nomor_surat?: string;
    judul: string;
    tujuan_surat?: string;
    tanggal_surat?: string;
    isi_ringkas?: string;
    dokumen_url?: string;
    kategori_surat?: string;
    siswa_id?: string;
  }) {
    const kategori = data.kategori_surat || 'Dinas';
    const nomor = (data.nomor_surat || '').trim() || await this.generateNomorSurat(tenantId, kategori);
    const syncedIsiRingkas = data.isi_ringkas
      ? data.isi_ringkas.replace(/\{\{\s*nomor_surat\s*\}\}|\[Nomor\s+Surat\]/gi, nomor)
      : null;

    const created = await prisma.suratKeluar.create({
      data: {
        tenant_id: tenantId,
        nomor_surat: nomor,
        judul: data.judul,
        tujuan_surat: data.tujuan_surat || null,
        tanggal_surat: data.tanggal_surat ? new Date(data.tanggal_surat) : new Date(),
        isi_ringkas: syncedIsiRingkas,
        dokumen_url: data.dokumen_url || null,
        kategori_surat: kategori,
        siswa_id: data.siswa_id || null,
        created_by_id: userId,
        status: 'DRAFT'
      }
    });
    await this.invalidateCache(tenantId);
    return created;
  }

  static async update(tenantId: string, id: string, data: {
    nomor_surat?: string;
    judul?: string;
    tujuan_surat?: string | null;
    tanggal_surat?: string;
    isi_ringkas?: string | null;
    dokumen_url?: string | null;
    kategori_surat?: string;
    siswa_id?: string | null;
    status?: string;
  }) {
    const existing = await prisma.suratKeluar.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new Error('Surat Keluar tidak ditemukan');

    const updateData: Record<string, any> = {};
    if (data.nomor_surat !== undefined) {
      updateData.nomor_surat = data.nomor_surat.trim() || existing.nomor_surat;
    }
    if (data.judul !== undefined) {
      updateData.judul = data.judul;
    }
    if (data.tujuan_surat !== undefined) {
      updateData.tujuan_surat = data.tujuan_surat ? data.tujuan_surat.trim() : null;
    }
    if (data.tanggal_surat !== undefined && data.tanggal_surat) {
      const parsedDate = new Date(data.tanggal_surat);
      if (!Number.isNaN(parsedDate.getTime())) {
        updateData.tanggal_surat = parsedDate;
      }
    }
    if (data.isi_ringkas !== undefined) {
      updateData.isi_ringkas = data.isi_ringkas ?? null;
    }
    if (data.dokumen_url !== undefined) {
      updateData.dokumen_url = data.dokumen_url ? data.dokumen_url.trim() : null;
    }
    if (data.kategori_surat !== undefined && data.kategori_surat) {
      updateData.kategori_surat = data.kategori_surat;
    }
    if (data.siswa_id !== undefined) {
      const cleanSiswaId = typeof data.siswa_id === 'string' ? data.siswa_id.trim() : '';
      updateData.siswa_id = cleanSiswaId || null;
    }
    if (data.status !== undefined && data.status) {
      updateData.status = data.status;
    }

    const finalNomor = (updateData.nomor_surat || existing.nomor_surat || '').trim();
    if (finalNomor && typeof updateData.isi_ringkas === 'string') {
      updateData.isi_ringkas = updateData.isi_ringkas.replace(
        /\{\{\s*nomor_surat\s*\}\}|\[Nomor\s+Surat\]/gi,
        finalNomor
      );
    }

    const updated = await prisma.suratKeluar.update({
      where: { id },
      data: updateData
    });
    await this.invalidateCache(tenantId);
    return updated;
  }

  static async delete(tenantId: string, id: string) {
    const existing = await prisma.suratKeluar.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new Error('Surat Keluar tidak ditemukan');

    const deleted = await prisma.suratKeluar.delete({ where: { id } });
    await this.invalidateCache(tenantId);
    return deleted;
  }

  static async sign(tenantId: string, id: string, approvedById: string, approvedStatus: 'DIKIRIM' | 'DITOLAK') {
    const existing = await prisma.suratKeluar.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new Error('Surat Keluar tidak ditemukan');

    const updated = await prisma.suratKeluar.update({
      where: { id },
      data: {
        status: approvedStatus,
        approved_by_id: approvedStatus === 'DIKIRIM' ? approvedById : null
      }
    });

    // Sync status back to PemanggilanOrangTua if this is a summons letter
    if (approvedStatus === 'DIKIRIM' && existing.kategori_surat === 'Panggilan' && existing.siswa_id) {
      const latestSummons = await prisma.pemanggilanOrangTua.findFirst({
        where: {
          tenant_id: tenantId,
          siswa_id: existing.siswa_id,
          status: 'BARU'
        },
        orderBy: { created_at: 'desc' }
      });

      if (latestSummons) {
        await prisma.pemanggilanOrangTua.update({
          where: { id: latestSummons.id },
          data: { status: 'DIKIRIM' }
        });

        // Trigger WhatsApp notification to parent
        try {
          const { BpbkService } = await import('../../bpbk/services/bpbk.service');
          await BpbkService.sendSummonsToParentWhatsApp(tenantId, latestSummons.id);
        } catch (e) {
          console.error('[SuratKeluar Sync] Failed to trigger parent WhatsApp:', e);
        }
      }
    }

    await this.invalidateCache(tenantId);
    return updated;
  }
}