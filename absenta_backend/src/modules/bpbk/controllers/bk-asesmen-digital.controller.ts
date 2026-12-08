import { z } from 'zod';
import { prisma } from '@/utils/prisma';
import { sendResponse, sendError } from '@/utils/response';
import { BkAsesmenDigitalService } from '../services/sub/bk-asesmen-digital.service';

const dimensiSchema = z.object({
  kode: z.string().min(1, 'Kode dimensi wajib diisi'),
  label: z.string().min(1, 'Label dimensi wajib diisi'),
  deskripsi: z.string().optional(),
  rekomendasi: z.string().optional(),
});

const questionOptionSchema = z.object({
  value: z.string().min(1),
  label: z.string().min(1),
  dimensi: z.string().optional(),
  skor: z.number().optional(),
});

const questionSchema = z.object({
  id: z.string().optional(),
  nomor: z.number().optional(),
  teks: z.string().min(1, 'Teks pertanyaan wajib diisi'),
  tipe: z.enum(['SINGLE_CHOICE', 'YES_NO', 'LIKERT_4', 'LIKERT_5']),
  dimensi: z.string().optional(),
  options: z.array(questionOptionSchema).optional(),
});

const createInstrumenSchema = z.object({
  kode: z.string().nullable().optional(),
  nama: z.string().min(2, 'Nama instrumen minimal 2 karakter'),
  singkatan: z.string().nullable().optional(),
  deskripsi: z.string().nullable().optional(),
  tipe_scoring: z.enum(['DOMINANT_CATEGORY', 'CHECKLIST_BURDEN', 'LIKERT_SUM']).optional(),
  kategori_config: z.array(dimensiSchema).min(1, 'Minimal harus ada 1 kategori/dimensi penilaian'),
  questions_json: z.array(questionSchema).min(1, 'Minimal harus ada 1 butir pertanyaan'),
});

const updateInstrumenSchema = createInstrumenSchema.partial().extend({
  is_active: z.boolean().optional(),
});

const createSesiSchema = z.object({
  instrumen_id: z.string().min(1, 'Instrumen wajib dipilih'),
  judul: z.string().min(2, 'Judul sesi wajib diisi'),
  instruksi: z.string().nullable().optional(),
  target_type: z.enum(['ALL', 'KELAS', 'SISWA']).default('ALL'),
  target_kelas_ids: z.array(z.string()).optional(),
  target_siswa_ids: z.array(z.string()).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'CLOSED']).optional(),
  waktu_mulai: z.coerce.date().nullable().optional(),
  waktu_selesai: z.coerce.date().nullable().optional(),
  durasi_menit: z.number().int().min(1).max(300).nullable().optional(),
  acak_soal: z.boolean().optional(),
  wajib_token: z.boolean().optional(),
  token_sesi: z.string().max(20).nullable().optional(),
  show_result_to_student: z.boolean().optional(),
  visibility_hasil: z.enum(['SENSITIVE', 'LIMITED', 'PUBLIC']).optional(),
});

const updateSesiSchema = createSesiSchema.partial().extend({
  regenerate_token: z.boolean().optional(),
});

const saveAnswersSchema = z.object({
  answers: z.record(z.union([z.string(), z.number(), z.boolean()])),
});

const submitAttemptSchema = z.object({
  answers: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
});

const startAttemptSchema = z.object({
  token_sesi: z.string().optional(),
});

const resetAttemptSchema = z.object({
  siswa_id: z.string().min(1, 'ID siswa wajib diisi'),
});

export class BkAsesmenDigitalController {
  private static siswaIdCache = new Map<string, { id: string; exp: number }>();

  private static async resolveSiswaId(req: any): Promise<string> {
    const { tenant_id, id: userId } = req.user!;
    if (req.user?.siswa_id) return req.user.siswa_id;

    const cacheKey = `${tenant_id}:${userId}`;
    const now = Date.now();
    const cached = BkAsesmenDigitalController.siswaIdCache.get(cacheKey);
    if (cached && cached.exp > now) {
      req.user.siswa_id = cached.id;
      return cached.id;
    }

    const siswa = await prisma.siswa.findFirst({
      where: { user_id: userId, tenant_id },
      select: { id: true },
    });
    if (!siswa) {
      throw new Error('Akun Anda tidak terhubung dengan profil Siswa');
    }

    BkAsesmenDigitalController.siswaIdCache.set(cacheKey, { id: siswa.id, exp: now + 3600_000 });
    req.user.siswa_id = siswa.id;
    return siswa.id;
  }

  // ── STAFF / GURU BK ──

  static async listInstrumen(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const includeInactive = String(req.query?.include_inactive || '') === 'true';
      const data = await BkAsesmenDigitalService.listInstrumen(tenant_id, includeInactive);
      return sendResponse(reply, 200, true, 'Daftar instrumen asesmen digital berhasil diambil', data);
    } catch (error: any) {
      return sendError(reply, 500, error.message || 'Gagal memuat instrumen asesmen', error);
    }
  }

  static async getInstrumenById(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const data = await BkAsesmenDigitalService.getInstrumenById(tenant_id, id);
      return sendResponse(reply, 200, true, 'Detail instrumen asesmen berhasil diambil', data);
    } catch (error: any) {
      return sendError(reply, 404, error.message || 'Instrumen tidak ditemukan', error);
    }
  }

  static async createInstrumen(req: any, reply: any) {
    try {
      const { tenant_id, id: userId } = req.user!;
      const parsed = createInstrumenSchema.parse(req.body);
      const data = await BkAsesmenDigitalService.createInstrumen(tenant_id, parsed as any, userId);
      return sendResponse(reply, 201, true, 'Instrumen asesmen custom berhasil dibuat', data);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '), error);
      }
      return sendError(reply, 400, error.message || 'Gagal membuat instrumen asesmen', error);
    }
  }

  static async updateInstrumen(req: any, reply: any) {
    try {
      const { tenant_id, id: userId } = req.user!;
      const { id } = req.params;
      const parsed = updateInstrumenSchema.parse(req.body);
      const data = await BkAsesmenDigitalService.updateInstrumen(tenant_id, id, parsed as any, userId);
      return sendResponse(reply, 200, true, 'Instrumen asesmen berhasil diperbarui', data);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '), error);
      }
      return sendError(reply, 400, error.message || 'Gagal memperbarui instrumen asesmen', error);
    }
  }

  static async duplicateInstrumen(req: any, reply: any) {
    try {
      const { tenant_id, id: userId } = req.user!;
      const { id } = req.params;
      const data = await BkAsesmenDigitalService.duplicateInstrumen(tenant_id, id, userId);
      return sendResponse(reply, 201, true, 'Instrumen berhasil disalin menjadi versi custom', data);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal menyalin instrumen', error);
    }
  }

  static async deleteInstrumen(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      await BkAsesmenDigitalService.deleteInstrumen(tenant_id, id);
      return sendResponse(reply, 200, true, 'Instrumen asesmen berhasil dihapus');
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal menghapus instrumen', error);
    }
  }

  static async listSesi(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const data = await BkAsesmenDigitalService.listSesi(tenant_id, req.query || {});
      return sendResponse(reply, 200, true, 'Daftar sesi asesmen digital berhasil diambil', data);
    } catch (error: any) {
      return sendError(reply, 500, error.message || 'Gagal mengambil daftar sesi', error);
    }
  }

  static async createSesi(req: any, reply: any) {
    try {
      const { tenant_id, id: userId } = req.user!;
      const parsed = createSesiSchema.parse(req.body);
      const data = await BkAsesmenDigitalService.createSesi(tenant_id, parsed as any, userId);
      return sendResponse(reply, 201, true, 'Sesi asesmen digital berhasil dijadwalkan', data);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '), error);
      }
      return sendError(reply, 400, error.message || 'Gagal membuat sesi asesmen', error);
    }
  }

  static async updateSesi(req: any, reply: any) {
    try {
      const { tenant_id, id: userId } = req.user!;
      const { id } = req.params;
      const parsed = updateSesiSchema.parse(req.body);
      const data = await BkAsesmenDigitalService.updateSesi(tenant_id, id, parsed as any, userId);
      return sendResponse(reply, 200, true, 'Sesi asesmen digital berhasil diperbarui', data);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '), error);
      }
      return sendError(reply, 400, error.message || 'Gagal memperbarui sesi asesmen', error);
    }
  }

  static async deleteSesi(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      await BkAsesmenDigitalService.deleteSesi(tenant_id, id);
      return sendResponse(reply, 200, true, 'Sesi asesmen digital berhasil dihapus');
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal menghapus sesi asesmen', error);
    }
  }

  static async getSesiMonitoring(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const data = await BkAsesmenDigitalService.getSesiMonitoring(tenant_id, id);
      return sendResponse(reply, 200, true, 'Data monitoring sesi asesmen berhasil diambil', data);
    } catch (error: any) {
      return sendError(reply, 404, error.message || 'Gagal memuat monitoring sesi', error);
    }
  }

  static async resetAttempt(req: any, reply: any) {
    try {
      const { tenant_id, id: userId } = req.user!;
      const { id } = req.params;
      const parsed = resetAttemptSchema.parse(req.body);
      const data = await BkAsesmenDigitalService.resetAttempt(tenant_id, id, parsed.siswa_id, userId);
      return sendResponse(reply, 200, true, 'Pengerjaan siswa berhasil direset', data);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '), error);
      }
      return sendError(reply, 400, error.message || 'Gagal mereset pengerjaan siswa', error);
    }
  }

  // ── SISWA RUNNER ──

  static async getMySessions(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const siswaId = await BkAsesmenDigitalController.resolveSiswaId(req);
      const data = await BkAsesmenDigitalService.getStudentSessions(tenant_id, siswaId);
      return sendResponse(reply, 200, true, 'Daftar asesmen BK siswa berhasil diambil', data);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal memuat daftar asesmen BK', error);
    }
  }

  static async startOrResume(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const siswaId = await BkAsesmenDigitalController.resolveSiswaId(req);
      const parsed = startAttemptSchema.parse(req.body || {});
      const data = await BkAsesmenDigitalService.startOrResumeAttempt(
        tenant_id,
        id,
        siswaId,
        parsed.token_sesi
      );
      return sendResponse(reply, 200, true, 'Sesi asesmen BK siap dikerjakan', data);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '), error);
      }
      return reply.status(error.statusCode || 400).send({
        success: false,
        message: error.message || 'Gagal memulai sesi asesmen',
        code: error.code || 'ASESMEN_START_ERROR',
      });
    }
  }

  static async saveAnswers(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const siswaId = await BkAsesmenDigitalController.resolveSiswaId(req);
      const parsed = saveAnswersSchema.parse(req.body);
      const data = await BkAsesmenDigitalService.saveAnswers(tenant_id, id, siswaId, parsed.answers);
      return sendResponse(reply, 200, true, 'Jawaban tersimpan otomatis', data);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '), error);
      }
      return sendError(reply, 400, error.message || 'Gagal menyimpan jawaban', error);
    }
  }

  static async submitAttempt(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const siswaId = await BkAsesmenDigitalController.resolveSiswaId(req);
      const parsed = submitAttemptSchema.parse(req.body || {});
      const data = await BkAsesmenDigitalService.submitAttempt(tenant_id, id, siswaId, parsed.answers);
      return sendResponse(reply, 200, true, 'Asesmen BK berhasil diselesaikan', data);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '), error);
      }
      return sendError(reply, 400, error.message || 'Gagal mengumpulkan asesmen BK', error);
    }
  }
}
