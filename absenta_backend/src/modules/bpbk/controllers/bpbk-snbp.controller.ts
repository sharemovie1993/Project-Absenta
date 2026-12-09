import { z } from 'zod';
import { sendResponse, sendError } from '@/utils/response';
import { BpbkSnbpService } from '../services/sub/bpbk-snbp.service';

const updateConfigSchema = z.object({
  tahun_pelajaran_id: z.string().uuid().optional(),
  akreditasi: z.enum(['A', 'B', 'C', 'LAINNYA']).optional(),
  kuota_persen: z.number().min(0).max(100).optional(),
  bonus_erapor_persen: z.number().min(0).max(10).optional(),
  rentang_semester: z.number().int().min(4).max(7).optional(),
  include_pkl: z.boolean().optional(),
  avg_method: z.enum(['PER_MAPEL_TOTAL', 'PER_SEMESTER']).optional(),
  cadangan_buffer: z.number().int().min(0).max(50).optional(),
  exclude_kasus_berat: z.boolean().optional(),
});

const calculateSchema = z.object({
  tahun_pelajaran_id: z.string().uuid().optional(),
});

const updateCandidateSchema = z.object({
  status: z.enum(['ELIGIBLE', 'CADANGAN', 'TIDAK_ELIGIBLE', 'MENGUNDURKAN_DIRI']).optional(),
  ptn_pilihan_1: z.string().max(150).nullable().optional(),
  prodi_pilihan_1: z.string().max(150).nullable().optional(),
  ptn_pilihan_2: z.string().max(150).nullable().optional(),
  prodi_pilihan_2: z.string().max(150).nullable().optional(),
  prestasi_json: z
    .array(
      z.object({
        judul: z.string().min(1).max(200),
        tingkat: z.string().max(60).optional(),
        tahun: z.string().max(10).optional(),
      })
    )
    .max(3)
    .optional(),
  alasan_mundur: z.string().max(500).nullable().optional(),
  catatan_konseling: z.string().max(2000).nullable().optional(),
});

const lockSchema = z.object({
  tahun_pelajaran_id: z.string().uuid().optional(),
  is_locked: z.boolean(),
});

export class BpbkSnbpController {
  static async getSummary(req: any, reply: any) {
    try {
      const tenantId = req.user?.tenant_id || req.user?.tenantId;
      const result = await BpbkSnbpService.getSummary(tenantId, req.query || {});
      return sendResponse(reply, 200, true, 'Data kelayakan SNBP & peminatan berhasil diambil', result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal memuat data SNBP');
    }
  }

  static async updateConfig(req: any, reply: any) {
    try {
      const tenantId = req.user?.tenant_id || req.user?.tenantId;
      const parsed = updateConfigSchema.parse(req.body || {});
      const result = await BpbkSnbpService.updateConfig(tenantId, parsed);
      return sendResponse(reply, 200, true, 'Konfigurasi SNBP berhasil disimpan', result);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '));
      }
      return sendError(reply, 400, error.message || 'Gagal menyimpan konfigurasi SNBP');
    }
  }

  static async calculate(req: any, reply: any) {
    try {
      const tenantId = req.user?.tenant_id || req.user?.tenantId;
      const parsed = calculateSchema.parse(req.body || {});
      const result = await BpbkSnbpService.calculateAndSync(tenantId, parsed.tahun_pelajaran_id);
      return sendResponse(
        reply,
        200,
        true,
        `Pemeringkatan berhasil dihitung untuk ${result.calculated_count} siswa`,
        result
      );
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '));
      }
      return sendError(reply, 400, error.message || 'Gagal menghitung peringkat SNBP');
    }
  }

  static async updateCandidate(req: any, reply: any) {
    try {
      const tenantId = req.user?.tenant_id || req.user?.tenantId;
      const userId = req.user?.id || req.user?.userId;
      const { id } = req.params;
      const parsed = updateCandidateSchema.parse(req.body || {});
      const result = await BpbkSnbpService.updateCandidate(tenantId, id, userId, parsed);
      return sendResponse(reply, 200, true, 'Data kandidat SNBP berhasil diperbarui', result);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '));
      }
      return sendError(reply, 400, error.message || 'Gagal memperbarui kandidat SNBP');
    }
  }

  static async toggleLock(req: any, reply: any) {
    try {
      const tenantId = req.user?.tenant_id || req.user?.tenantId;
      const userId = req.user?.id || req.user?.userId;
      const parsed = lockSchema.parse(req.body || {});
      const result = await BpbkSnbpService.toggleLock(
        tenantId,
        parsed.tahun_pelajaran_id,
        parsed.is_locked,
        userId
      );
      return sendResponse(
        reply,
        200,
        true,
        parsed.is_locked ? 'SK Siswa Eligible berhasil dikunci final' : 'Kunci SK Siswa Eligible dibuka kembali',
        result
      );
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '));
      }
      return sendError(reply, 400, error.message || 'Gagal mengubah status kunci SNBP');
    }
  }
}
