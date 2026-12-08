import { appLogger } from '@/utils/app-logger';
import { prisma } from '@/utils/prisma';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { sendResponse, sendError } from '../../../utils/response';
import { RaporService } from '../services/rapor.service';
import { raporSiswaUpsertSchema } from '../services/penilaian.schema';
import { z } from 'zod';

const parentPublishUpdateSchema = z.object({
  kelas_id: z.string().min(1, 'kelas_id wajib diisi'),
  tahun_pelajaran_id: z.string().min(1, 'tahun_pelajaran_id wajib diisi'),
  semester_id: z.string().min(1, 'semester_id wajib diisi'),
  is_published: z.boolean().optional(),
  toggle_hold_siswa_id: z.string().min(1).optional(),
  hold: z.boolean().optional(),
  hold_reason: z.string().max(500).nullable().optional(),
  allow_pdf_download: z.boolean().optional(),
});

export class RaporController {
  static async upsert(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const parsed = raporSiswaUpsertSchema.parse(req.body);

      const result = await RaporService.upsertRapor(tenant_id, parsed, req.user?.id);
      return sendResponse(reply, 201, true, 'Data catatan/kehadiran rapor berhasil disimpan', result);
    } catch (error) {
      appLogger.error({ err: error }, 'Rapor controller error');
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          message: error.errors.map((e) => e.message).join(', '),
          errors: error.errors,
        });
      }
      return sendError(reply, 500, 'Gagal menyimpan data rapor', error);
    }
  }

  static async getDetail(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { siswa_id, tahun_pelajaran_id, semester_id } = req.query;

      if (!siswa_id || !tahun_pelajaran_id || !semester_id) {
        return reply.status(400).send({
          success: false,
          message: 'siswa_id, tahun_pelajaran_id, dan semester_id harus diisi',
        });
      }

      const result = await RaporService.getRaporDetail(tenant_id, {
        siswa_id,
        tahun_pelajaran_id,
        semester_id,
      });

      return sendResponse(reply, 200, true, 'Detail nilai rapor berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal memuat detail nilai rapor', error);
    }
  }

  static async getLeger(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelas_id, tahun_pelajaran_id, semester_id } = req.query;

      if (!kelas_id || !tahun_pelajaran_id || !semester_id) {
        return reply.status(400).send({
          success: false,
          message: 'kelas_id, tahun_pelajaran_id, dan semester_id harus diisi',
        });
      }

      const result = await RaporService.getLegerData(tenant_id, {
        kelas_id,
        tahun_pelajaran_id,
        semester_id,
      });

      return sendResponse(reply, 200, true, 'Data leger nilai berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal memuat leger nilai', error);
    }
  }

  static async exportLeger(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelas_id, tahun_pelajaran_id, semester_id } = req.query;

      if (!kelas_id || !tahun_pelajaran_id || !semester_id) {
        return reply.status(400).send({
          success: false,
          message: 'kelas_id, tahun_pelajaran_id, dan semester_id harus diisi',
        });
      }

      const { filename, buffer } = await RaporService.exportLegerExcel(tenant_id, {
        kelas_id,
        tahun_pelajaran_id,
        semester_id,
      });

      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      return reply.send(buffer);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal mengekspor leger nilai ke Excel', error);
    }
  }

  static async getTranskrip(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const siswa_id = req.query?.siswa_id || req.params?.siswa_id || req.params?.id;

      if (!siswa_id) {
        return reply.status(400).send({
          success: false,
          message: 'siswa_id harus diisi',
        });
      }

      const result = await RaporService.getTranskripNilaiSiswa(tenant_id, siswa_id);
      return sendResponse(reply, 200, true, 'Transkrip nilai siswa berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal memuat transkrip nilai siswa', error);
    }
  }

  static async getSettingsSummary(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const result = await RaporService.getAllSettingsSummary(tenant_id);
      return sendResponse(reply, 200, true, 'Ringkasan pengaturan rapor per tahun ajaran berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor getSettingsSummary error');
      return sendError(reply, 500, error.message || 'Gagal memuat ringkasan pengaturan rapor', error);
    }
  }

  static async getSettings(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { tahun_pelajaran_id, semester_id } = req.query;
      const result = await RaporService.getSettings(tenant_id, {
        tahun_pelajaran_id,
        semester_id
      });
      return sendResponse(reply, 200, true, 'Pengaturan rapor berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor getSettings error');
      return sendError(reply, 500, error.message || 'Gagal memuat pengaturan rapor', error);
    }
  }

  static async updateSettings(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const result = await RaporService.updateSettings(tenant_id, req.body);
      return sendResponse(reply, 200, true, 'Pengaturan rapor berhasil disimpan', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor updateSettings error');
      return sendError(reply, 500, error.message || 'Gagal menyimpan pengaturan rapor', error);
    }
  }

  static async getParentPublishStatus(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelas_id, tahun_pelajaran_id, semester_id } = req.query || {};

      if (!kelas_id || !tahun_pelajaran_id || !semester_id) {
        return reply.status(400).send({
          success: false,
          message: 'kelas_id, tahun_pelajaran_id, dan semester_id harus diisi',
        });
      }

      const result = await RaporService.getParentPublishConfig(tenant_id, {
        kelas_id: String(kelas_id),
        tahun_pelajaran_id: String(tahun_pelajaran_id),
        semester_id: String(semester_id),
      });

      return sendResponse(reply, 200, true, 'Status publikasi rapor portal orang tua berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor getParentPublishStatus error');
      return sendError(reply, 500, error.message || 'Gagal memuat status publikasi rapor orang tua', error);
    }
  }

  static async updateParentPublishStatus(req: any, reply: any) {
    try {
      const user = req.user!;
      const { tenant_id } = user;
      const parsed = parentPublishUpdateSchema.parse(req.body);

      const userId = String(user.id ?? user.userId ?? user.user_id ?? '');
      const rawRole = user.roleName || user.Role?.name || (typeof user.role === 'string' ? user.role : user.role?.name);
      const roleName = String(rawRole || '').trim().toUpperCase();

      let isAllowedForKelas =
        roleName === 'ADMIN' ||
        roleName === 'SUPERADMIN' ||
        req.dataScope?.tenantWide === true ||
        (Array.isArray(req.dataScope?.kelasIds) && req.dataScope.kelasIds.includes(parsed.kelas_id));

      if (!isAllowedForKelas && userId) {
        const academicManageAuth = await authorizationService.isUserAuthorized(
          userId,
          ['academic.manage.academic', 'dashboard.view.kepsek'],
          { user }
        );
        if (academicManageAuth.allowed) {
          isAllowedForKelas = true;
        } else {
          const waliAssignment = await prisma.organizationalAssignment.findFirst({
            where: {
              tenant_id,
              user_id: userId,
              kelas_id: parsed.kelas_id,
              is_active: true,
              ...(parsed.tahun_pelajaran_id ? { tahun_pelajaran_id: parsed.tahun_pelajaran_id } : {}),
              Position: {
                OR: [{ code: 'WALIKELAS' }, { name: { contains: 'Wali', mode: 'insensitive' } }],
              },
            },
            select: { id: true },
          });
          isAllowedForKelas = Boolean(waliAssignment);
        }
      }

      if (!isAllowedForKelas) {
        return reply.status(403).send({
          success: false,
          message: 'Anda hanya dapat mengatur publikasi rapor untuk kelas binaan Anda.',
        });
      }

      const userName = user.full_name || user.name || user.email || 'Wali Kelas';
      const result = await RaporService.updateParentPublishConfig(tenant_id, parsed, {
        userId: userId || null,
        userName: String(userName),
      });

      return sendResponse(reply, 200, true, 'Status publikasi rapor portal orang tua berhasil diperbarui', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor updateParentPublishStatus error');
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          message: error.errors.map((e) => e.message).join(', '),
          errors: error.errors,
        });
      }
      return sendError(reply, 500, error.message || 'Gagal memperbarui status publikasi rapor orang tua', error);
    }
  }
}
