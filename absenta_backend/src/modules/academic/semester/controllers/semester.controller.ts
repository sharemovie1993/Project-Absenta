import { appLogger } from '@/utils/app-logger';
import { semesterService, CreateSemesterInput, UpdateSemesterInput } from '../services/semester.service';
import { semesterTransitionService } from '../services/semester-transition.service';
import {
  createSemesterSchema,
  updateSemesterSchema,
  executeSemesterTransitionSchema,
} from '../services/semester.schema';

export class SemesterController {
  async getAllSemester(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const search = req.query?.search;
      const tahun_pelajaran_id = req.query?.tahun_pelajaran_id;

      const semester = await semesterService.getAllSemester(user.roleName, user.tenantId, { search, tahun_pelajaran_id });

      reply.status(200).send({
        success: true,
        message: 'Semester retrieved successfully',
        data: semester,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      reply.status(500).send({
        success: false,
        message: 'Failed to retrieve semester',
        error: error.message,
      });
    }
  }

  async getSemesterById(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const { id } = req.params;

      const semester = await semesterService.getSemesterById(id, user.roleName, user.tenantId);

      if (!semester) {
        reply.status(404).send({
          success: false,
          message: 'Semester not found',
        });
        return;
      }

      reply.status(200).send({
        success: true,
        message: 'Semester retrieved successfully',
        data: semester,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      reply.status(500).send({
        success: false,
        message: 'Failed to retrieve semester',
        error: error.message,
      });
    }
  }

  async getSemesterByTahunPelajaran(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const { tahunPelajaranId } = req.params;

      const semesters = await semesterService.getSemesterByTahunPelajaran(tahunPelajaranId, user.roleName, user.tenantId);

      reply.status(200).send({
        success: true,
        message: 'Semesters retrieved successfully',
        data: semesters,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      reply.status(500).send({
        success: false,
        message: 'Failed to retrieve semesters',
        error: error.message,
      });
    }
  }

  async createSemester(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const parsedBody = createSemesterSchema.parse(req.body);

      const createSemesterInput: CreateSemesterInput = parsedBody;

      const semester = await semesterService.createSemester(
        createSemesterInput,
        user.tenantId
      );

      reply.status(201).send({
        success: true,
        message: 'Semester created successfully',
        data: semester,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      reply.status(500).send({
        success: false,
        message: 'Failed to create semester',
        error: error.message,
      });
    }
  }

  async updateSemester(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const { id } = req.params;
      const parsedBody = updateSemesterSchema.parse(req.body);

      const updateSemesterInput: UpdateSemesterInput = parsedBody;

      const semester = await semesterService.updateSemester(
        id,
        updateSemesterInput,
        user.roleName,
        user.tenantId
      );

      reply.status(200).send({
        success: true,
        message: 'Semester updated successfully',
        data: semester,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      reply.status(500).send({
        success: false,
        message: 'Failed to update semester',
        error: error.message,
      });
    }
  }

  async deleteSemester(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const { id } = req.params;

      await semesterService.deleteSemester(id, user.roleName, user.tenantId);

      reply.status(200).send({
        success: true,
        message: 'Semester deleted successfully',
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      const msg = String(error?.message || '');
      if (
        msg.includes('not found') ||
        msg.includes('insufficient permissions') ||
        msg.includes('Tidak dapat menghapus') ||
        msg.includes('Cannot delete')
      ) {
        reply.status(400).send({
          success: false,
          message: msg,
        });
        return;
      }
      reply.status(500).send({
        success: false,
        message: 'Failed to delete semester',
        error: msg,
      });
    }
  }

  async getActiveSemester(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;

      const semester = await semesterService.getActiveSemester(user.roleName, user.tenantId);

      reply.status(200).send({
        success: true,
        message: 'Active semester retrieved successfully',
        data: semester,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      reply.status(500).send({
        success: false,
        message: 'Failed to retrieve active semester',
        error: error.message,
      });
    }
  }

  async setActiveSemester(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const { id } = req.params;

      const semester = await semesterService.setActiveSemester(id, user.roleName, user.tenantId);

      reply.status(200).send({
        success: true,
        message: 'Semester berhasil diaktifkan. Semester lain di tenant ini telah dinonaktifkan.',
        data: semester,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      const msg = String(error?.message || 'Failed to set active semester');
      const isClientError = msg.startsWith('Aktivasi') || msg.includes('not found');
      reply.status(isClientError ? 400 : 500).send({
        success: false,
        message: isClientError ? msg : 'Failed to set active semester',
        error: msg,
      });
    }
  }

  async deactivateSemester(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const { id } = req.params;

      const semester = await semesterService.deactivateSemester(id, user.roleName, user.tenantId);

      reply.status(200).send({
        success: true,
        message: 'Semester berhasil dinonaktifkan.',
        data: semester,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      reply.status(400).send({
        success: false,
        message: error.message || 'Failed to deactivate semester',
      });
    }
  }

  async getTransitionPrecheck(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const targetTahunPelajaranId = req.query?.target_tahun_pelajaran_id as string | undefined;

      const result = await semesterTransitionService.getPrecheck(
        user.tenantId,
        targetTahunPelajaranId
      );

      reply.status(200).send({
        success: true,
        message: 'Pre-check transisi semester berhasil dimuat.',
        data: result,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      reply.status(500).send({
        success: false,
        message: error.message || 'Gagal menjalankan pre-check transisi semester',
      });
    }
  }

  async executeTransition(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const parsedBody = executeSemesterTransitionSchema.parse(req.body || {});

      const result = await semesterTransitionService.executeTransition(
        user.tenantId,
        parsedBody
      );

      reply.status(200).send({
        success: true,
        message: 'Transisi semester berhasil dijalankan.',
        data: result,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      const msg = String(error?.message || 'Gagal mengeksekusi transisi semester');
      const isClientError =
        error?.name === 'ZodError' ||
        msg.includes('diblokir') ||
        msg.includes('peringatan');
      reply.status(isClientError ? 400 : 500).send({
        success: false,
        message: msg,
      });
    }
  }

  async closeTransitionOpenSessions(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const result = await semesterTransitionService.closeOpenSessions(user.tenantId);

      reply.status(200).send({
        success: true,
        message: `${result.closedCount} sesi presensi menggantung berhasil ditutup.`,
        data: result,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      reply.status(400).send({
        success: false,
        message: error?.message || 'Gagal menutup sesi presensi menggantung',
      });
    }
  }

  async getTransitionPrecheckDetails(req: any, reply: any): Promise<void> {
    try {
      const user = req.user as any;
      const key = String(req.query?.key || '');
      const result = await semesterTransitionService.getPrecheckDetails(user.tenantId, key);

      reply.status(200).send({
        success: true,
        message: 'Rincian pre-check berhasil dimuat.',
        data: result,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error');
      reply.status(500).send({
        success: false,
        message: error?.message || 'Gagal memuat rincian pre-check',
      });
    }
  }
}

export const semesterController = new SemesterController();
