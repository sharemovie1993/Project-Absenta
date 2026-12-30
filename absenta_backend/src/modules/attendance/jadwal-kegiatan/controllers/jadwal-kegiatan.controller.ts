import { jadwalKegiatanService } from '../services/jadwal-kegiatan.service';
import { z } from 'zod';
import { appLogger } from '@/utils/app-logger';

export const createJadwalKegiatanSchema = z.object({
  nama: z.string().min(1, 'nama wajib diisi'),
  jenis_kegiatan: z.string().min(1, 'jenis_kegiatan wajib diisi'),
  hari: z.array(z.any()).min(1, 'hari minimal 1'),
  waktu_mulai: z.string().min(1, 'waktu_mulai wajib diisi'),
  waktu_selesai: z.string().optional().nullable(),
  target_semua_kelas: z.boolean().optional().default(true),
  target_kelas_ids: z.array(z.string()).optional(),
  berlaku_mulai: z.string().min(1, 'berlaku_mulai wajib diisi'),
  berlaku_sampai: z.string().optional().nullable(),
  tahun_pelajaran_id: z.string().optional(),
  termasuk_siklus_ketarunaan: z.boolean().optional(),
  aktif: z.boolean().optional(),
});

export const updateJadwalKegiatanPolicySchema = z.object({
  wajib_tap_terminal_guru: z.boolean(),
  wajib_guru_beririsan: z.boolean(),
  wajib_position_ids: z.array(z.string()).default([]),
  jadwal_kegiatan_ids: z.array(z.string()).optional(),
});

export const updateJadwalKegiatanSchema = createJadwalKegiatanSchema.partial();

export const jadwalKegiatanController = {
  async getPolicySummary(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const data = await jadwalKegiatanService.getPolicySummary(scope);
      return reply.status(200).send({ success: true, message: 'Kebijakan presensi kegiatan berhasil dimuat', data });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Error fetching jadwal kegiatan policy summary');
      return reply.status(500).send({ success: false, message: error.message });
    }
  },

  async updatePolicy(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const { id } = request.params as any;
      const parsedBody = updateJadwalKegiatanPolicySchema.parse(request.body || {});
      const data = await jadwalKegiatanService.updatePolicy(scope, id, parsedBody);
      return reply.status(200).send({ success: true, message: 'Aturan kehadiran kegiatan berhasil diperbarui', data });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Error updating jadwal kegiatan policy');
      return reply.status(400).send({ success: false, message: error.message });
    }
  },
  async getAll(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const { activeOnly } = request.query || {};
      const data = await jadwalKegiatanService.getAll(scope, activeOnly === 'true');
      return reply.status(200).send({ success: true, message: 'Daftar jadwal kegiatan berhasil dimuat', data });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Error fetching jadwal kegiatan');
      return reply.status(500).send({ success: false, message: error.message });
    }
  },

  async getDetail(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const { id } = request.params as any;
      const data = await jadwalKegiatanService.getById(scope, id);
      if (!data) return reply.status(404).send({ success: false, message: 'Jadwal kegiatan tidak ditemukan' });
      return reply.status(200).send({ success: true, message: 'Detail jadwal kegiatan ditemukan', data });
    } catch (error: any) {
      return reply.status(404).send({ success: false, message: error.message });
    }
  },

  async create(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const userId = request.user?.id || 'system';
      const currentUser = {
        ...request.user,
        organizationalScope: (request as any).organizationalScope,
      };
      const parsedBody = createJadwalKegiatanSchema.parse(request.body || {});
      const data = await jadwalKegiatanService.create(scope, userId, parsedBody as any, currentUser);
      appLogger.info({ id: data.id }, 'Jadwal kegiatan created');
      return reply.status(201).send({ success: true, message: 'Jadwal kegiatan berhasil dibuat', data });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Error creating jadwal kegiatan');
      return reply.status(error?.statusCode || 400).send({ success: false, message: error.message });
    }
  },

  async update(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const { id } = request.params as any;
      const currentUser = {
        ...request.user,
        organizationalScope: (request as any).organizationalScope,
      };
      const parsedBody = updateJadwalKegiatanSchema.parse(request.body || {});
      const data = await jadwalKegiatanService.update(scope, id, parsedBody as any, currentUser);
      return reply.status(200).send({ success: true, message: 'Jadwal kegiatan berhasil diperbarui', data });
    } catch (error: any) {
      return reply.status(error?.statusCode || 400).send({ success: false, message: error.message });
    }
  },

  async delete(request: any, reply: any) {
    try {
      const scope = request.dataScope;
      const { id } = request.params as any;
      const currentUser = {
        ...request.user,
        organizationalScope: (request as any).organizationalScope,
      };
      await jadwalKegiatanService.delete(scope, id, currentUser);
      return reply.status(200).send({ success: true, message: 'Jadwal kegiatan berhasil dihapus' });
    } catch (error: any) {
      return reply.status(error?.statusCode || 400).send({ success: false, message: error.message });
    }
  }
};
