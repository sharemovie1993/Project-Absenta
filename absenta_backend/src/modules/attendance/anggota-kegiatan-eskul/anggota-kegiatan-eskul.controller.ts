import { anggotaKegiatanEskulService } from './anggota-kegiatan-eskul.service';
import { z } from 'zod';
import { appLogger } from '@/utils/app-logger';

export const addAnggotaSchema = z.object({
  siswa_akademik_ids: z.array(z.string()).min(1, 'siswa_akademik_ids harus berupa array yang tidak kosong.')
});

export const moveAnggotaSchema = z.object({
  anggota_ids: z.array(z.string().uuid('ID anggota tidak valid.')).min(1, 'Minimal 1 anggota dipilih.'),
  target_jenis_kegiatan_id: z.string().uuid('Ekstrakurikuler tujuan tidak valid.'),
});

export const pullAnggotaSchema = z.object({
  source_anggota_ids: z.array(z.string().uuid('ID anggota sumber tidak valid.')).min(1, 'Minimal 1 anggota dipilih.'),
  mode: z.enum(['MOVE', 'COPY']).default('MOVE'),
});

export const anggotaKegiatanEskulController = {
  async getSiswaAkademikList(request: any, reply: any) {
    try {
      const tenantId = request.tenantId as string;
      const { search, kelas_id, tahun_pelajaran_id } = request.query as {
        search?: string;
        kelas_id?: string;
        tahun_pelajaran_id?: string;
      };
      const data = await anggotaKegiatanEskulService.getSiswaAkademikList(tenantId, search, kelas_id, tahun_pelajaran_id);
      return reply.status(200).send({ success: true, message: 'Daftar siswa berhasil dimuat', data });
    } catch (err: any) {
      appLogger.error({ err }, 'getSiswaAkademikList error');
      return reply.status(500).send({ success: false, message: err.message });
    }
  },

  async getMembers(request: any, reply: any) {
    try {
      const tenantId = request.tenantId as string;
      const { jenisKegiatanId } = request.params as { jenisKegiatanId: string };
      const { tahun_pelajaran_id } = (request.query || {}) as { tahun_pelajaran_id?: string };
      const data = await anggotaKegiatanEskulService.getMembers(tenantId, jenisKegiatanId, tahun_pelajaran_id);
      return reply.status(200).send({ success: true, message: 'Daftar anggota eskul berhasil dimuat', data });
    } catch (err: any) {
      appLogger.error({ err }, 'getMembers error');
      return reply.status(500).send({ success: false, message: err.message });
    }
  },

  async addMembers(request: any, reply: any) {
    try {
      const tenantId = request.tenantId as string;
      const { jenisKegiatanId } = request.params as { jenisKegiatanId: string };
      const parsedBody = addAnggotaSchema.parse(request.body || {});
      const { siswa_akademik_ids } = parsedBody;

      const result = await anggotaKegiatanEskulService.addMembers(tenantId, jenisKegiatanId, siswa_akademik_ids, {
        ...(request.user || {}),
        organizationalScope: request.organizationalScope,
      });
      appLogger.info({ count: result.added, tenantId }, 'Anggota eskul added');
      return reply.status(200).send({ success: true, message: `${result.added} anggota berhasil ditambahkan.`, data: result });
    } catch (err: any) {
      appLogger.error({ err }, 'addMembers error');
      return reply.status(err?.statusCode || 400).send({ success: false, message: err.message });
    }
  },

  async removeMember(request: any, reply: any) {
    try {
      const tenantId = request.tenantId as string;
      const { anggotaId } = request.params as { anggotaId: string };
      await anggotaKegiatanEskulService.removeMember(tenantId, anggotaId, {
        ...(request.user || {}),
        organizationalScope: request.organizationalScope,
      });
      return reply.status(200).send({ success: true, message: 'Anggota berhasil dihapus dari eskul.' });
    } catch (err: any) {
      appLogger.error({ err }, 'removeMember error');
      return reply.status(err?.statusCode || 404).send({ success: false, message: err.message });
    }
  },

  async moveMembers(request: any, reply: any) {
    try {
      const tenantId = request.tenantId as string;
      const parsedBody = moveAnggotaSchema.parse(request.body || {});
      const { anggota_ids, target_jenis_kegiatan_id } = parsedBody;

      const result = await anggotaKegiatanEskulService.moveMembers(
        tenantId,
        anggota_ids,
        target_jenis_kegiatan_id,
        {
          ...(request.user || {}),
          organizationalScope: request.organizationalScope,
        }
      );

      appLogger.info({ moved: result.moved, target: result.target_nama, tenantId }, 'Anggota eskul moved');
      return reply.status(200).send({
        success: true,
        message: `${result.moved} anggota berhasil dipindahkan ke ${result.target_nama}.`,
        data: result,
      });
    } catch (err: any) {
      appLogger.error({ err }, 'moveMembers error');
      return reply.status(err?.statusCode || 400).send({ success: false, message: err.message });
    }
  },

  async pullMembers(request: any, reply: any) {
    try {
      const tenantId = request.tenantId as string;
      const { jenisKegiatanId } = request.params as { jenisKegiatanId: string };
      const parsedBody = pullAnggotaSchema.parse(request.body || {});
      const { source_anggota_ids, mode } = parsedBody;

      const result = await anggotaKegiatanEskulService.pullMembers(
        tenantId,
        jenisKegiatanId,
        source_anggota_ids,
        mode,
        {
          ...(request.user || {}),
          organizationalScope: request.organizationalScope,
        }
      );

      appLogger.info({ affected: result.affected, mode: result.mode, target: result.target_nama, tenantId }, 'Anggota eskul pulled');
      return reply.status(200).send({
        success: true,
        message: `${result.affected} siswa berhasil dimasukkan ke ${result.target_nama}.`,
        data: result,
      });
    } catch (err: any) {
      appLogger.error({ err }, 'pullMembers error');
      return reply.status(err?.statusCode || 400).send({ success: false, message: err.message });
    }
  }
};
