import { petugasService } from '../services/petugas.service';
import { z } from 'zod';
import { appLogger } from '@/utils/app-logger';

export const assignPetugasSchema = z.object({
  siswa_id: z.string().min(1, 'siswa_id wajib diisi'),
  kelas_id: z.string().min(1, 'kelas_id wajib diisi'),
  custom_title: z.string().optional(),
  is_leader: z.boolean().optional(),
  assignment_flag: z.string().optional(),
});

export const syncPetugasSlotSchema = z.object({
  kelas_id: z.string().min(1, 'kelas_id wajib diisi'),
  slot: z.enum(['km', 'wkm', 'sekretaris', 'bendahara']),
  siswa_ids: z.array(z.string()).max(2, 'Maksimal 2 siswa per jabatan'),
});

export const petugasController = {
  async getAll(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const { page, limit, search, kelas_id } = request.query as any;
      const result = await petugasService.getAll(scope, {
        page: parseInt(page) || 1,
        limit: parseInt(limit) || 10,
        search: search || '',
        kelas_id: kelas_id || undefined,
      });
      return reply.status(200).send({ success: true, message: 'Daftar petugas absensi', ...result });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Error fetching petugas');
      return reply.status(500).send({ success: false, message: error.message });
    }
  },

  async assign(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const parsedBody = assignPetugasSchema.parse(request.body || {});
      const data = await petugasService.assign(parsedBody, scope);
      appLogger.info({ siswa_id: parsedBody.siswa_id, kelas_id: parsedBody.kelas_id }, 'Petugas assigned');
      return reply.status(201).send({ success: true, message: 'Petugas berhasil ditugaskan', data });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Error assigning petugas');
      return reply.status(400).send({ success: false, message: error.message });
    }
  },

  async syncSlot(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const parsedBody = syncPetugasSlotSchema.parse(request.body || {});
      const result = await petugasService.syncSlot(parsedBody, scope);
      appLogger.info(
        { kelas_id: parsedBody.kelas_id, slot: parsedBody.slot, count: parsedBody.siswa_ids.length },
        'Petugas slot synced atomically'
      );
      return reply.status(200).send({
        success: true,
        message: 'Slot struktur kelas berhasil disinkronkan',
        ...result,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Error syncing petugas slot');
      return reply.status(400).send({ success: false, message: error.message });
    }
  },

  async clearClass(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const { kelasId } = request.params as any;
      if (!kelasId) {
        return reply.status(400).send({ success: false, message: 'kelasId wajib diisi' });
      }
      const result = await petugasService.clearClass(String(kelasId), scope);
      appLogger.info({ kelas_id: kelasId, deletedCount: result.deletedCount }, 'Petugas kelas cleared');
      return reply.status(200).send({
        success: true,
        message: 'Seluruh penugasan petugas kelas berhasil dihapus',
        data: result,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Error clearing petugas kelas');
      return reply.status(400).send({ success: false, message: error.message });
    }
  },

  async unassign(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const { id } = request.params as any;
      await petugasService.unassign(id, scope);
      return reply.status(200).send({ success: true, message: 'Penugasan petugas berhasil dihapus' });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Error unassigning petugas');
      return reply.status(400).send({ success: false, message: error.message });
    }
  }
};
