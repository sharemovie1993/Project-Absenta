import { z } from 'zod';
import { sendResponse, sendError } from '../../../utils/response';
import { BpbkPtnService } from '../services/sub/bpbk-ptn.service';

const ptnCreateSchema = z.object({
  nama: z.string().min(2, 'Nama Perguruan Tinggi wajib diisi'),
  singkatan: z.string().max(30).nullable().optional(),
  jenis: z.enum(['PTN', 'POLITEKNIK', 'PTKIN', 'KEDINASAN', 'PTS', 'SEKOLAH_LANJUTAN']).optional(),
  kota: z.string().max(100).nullable().optional(),
  akreditasi: z.string().max(30).nullable().optional(),
  catatan: z.string().max(1000).nullable().optional(),
});

const prodiCreateSchema = z.object({
  nama: z.string().min(2, 'Nama Program Studi wajib diisi'),
  jenjang: z.enum(['S1', 'D4', 'D3', 'D2', 'SMA', 'SMK']).optional(),
  akreditasi: z.string().max(30).nullable().optional(),
  daya_tampung: z.coerce.number().int().min(0).max(5000).nullable().optional(),
  alumni_diterima: z.coerce.number().int().min(0).max(1000).optional(),
});

export class BpbkPtnController {
  private static resolveTenantId(req: any): string {
    const tenantId = req.tenantId || req.user?.tenant_id;
    if (!tenantId) throw new Error('Tenant tidak teridentifikasi.');
    return tenantId;
  }

  static async listCatalog(req: any, reply: any) {
    try {
      const tenantId = BpbkPtnController.resolveTenantId(req);
      const result = await BpbkPtnService.listCatalog(tenantId, req.query || {});
      return sendResponse(reply, 200, true, 'Direktori Perguruan Tinggi & Prodi berhasil dimuat', result);
    } catch (error) {
      return sendError(reply, 500, 'Gagal memuat direktori Perguruan Tinggi', error);
    }
  }

  static async seedNational(req: any, reply: any) {
    try {
      const tenantId = BpbkPtnController.resolveTenantId(req);
      const result = await BpbkPtnService.seedNationalCatalog(tenantId);
      return sendResponse(
        reply,
        200,
        true,
        `Katalog Nasional disinkronkan (+${result.created_ptn} kampus, +${result.created_prodi} prodi baru)`,
        result
      );
    } catch (error) {
      return sendError(reply, 500, 'Gagal menyinkronkan katalog nasional', error);
    }
  }

  static async createPtn(req: any, reply: any) {
    try {
      const tenantId = BpbkPtnController.resolveTenantId(req);
      const data = ptnCreateSchema.parse(req.body);
      const result = await BpbkPtnService.createPtn(tenantId, data);
      return sendResponse(reply, 201, true, 'Perguruan Tinggi berhasil ditambahkan', result);
    } catch (error) {
      return sendError(reply, 400, 'Gagal menambahkan Perguruan Tinggi', error);
    }
  }

  static async updatePtn(req: any, reply: any) {
    try {
      const tenantId = BpbkPtnController.resolveTenantId(req);
      const data = ptnCreateSchema.partial().parse(req.body);
      const result = await BpbkPtnService.updatePtn(tenantId, req.params.id, data);
      return sendResponse(reply, 200, true, 'Perguruan Tinggi berhasil diperbarui', result);
    } catch (error) {
      return sendError(reply, 400, 'Gagal memperbarui Perguruan Tinggi', error);
    }
  }

  static async deletePtn(req: any, reply: any) {
    try {
      const tenantId = BpbkPtnController.resolveTenantId(req);
      const result = await BpbkPtnService.deletePtn(tenantId, req.params.id);
      return sendResponse(reply, 200, true, 'Perguruan Tinggi berhasil dihapus', result);
    } catch (error) {
      return sendError(reply, 400, 'Gagal menghapus Perguruan Tinggi', error);
    }
  }

  static async createProdi(req: any, reply: any) {
    try {
      const tenantId = BpbkPtnController.resolveTenantId(req);
      const data = prodiCreateSchema.parse(req.body);
      const result = await BpbkPtnService.createProdi(tenantId, req.params.ptnId, data);
      return sendResponse(reply, 201, true, 'Program Studi berhasil ditambahkan', result);
    } catch (error) {
      return sendError(reply, 400, 'Gagal menambahkan Program Studi', error);
    }
  }

  static async updateProdi(req: any, reply: any) {
    try {
      const tenantId = BpbkPtnController.resolveTenantId(req);
      const data = prodiCreateSchema.partial().parse(req.body);
      const result = await BpbkPtnService.updateProdi(tenantId, req.params.id, data);
      return sendResponse(reply, 200, true, 'Program Studi berhasil diperbarui', result);
    } catch (error) {
      return sendError(reply, 400, 'Gagal memperbarui Program Studi', error);
    }
  }

  static async deleteProdi(req: any, reply: any) {
    try {
      const tenantId = BpbkPtnController.resolveTenantId(req);
      const result = await BpbkPtnService.deleteProdi(tenantId, req.params.id);
      return sendResponse(reply, 200, true, 'Program Studi berhasil dihapus', result);
    } catch (error) {
      return sendError(reply, 400, 'Gagal menghapus Program Studi', error);
    }
  }
}
