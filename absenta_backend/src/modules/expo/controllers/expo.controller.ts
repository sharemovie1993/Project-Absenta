import { ExpoService } from '../services/expo.service';
import { appLogger } from '@/utils/app-logger';

export class ExpoController {
  static async getPublicStandInfo(req: any, reply: any) {
    try {
      const { tenantSlug, jurusanKey } = req.params as { tenantSlug: string; jurusanKey: string };
      const data = await ExpoService.getPublicStandInfo(tenantSlug, jurusanKey);
      return reply.status(200).send({
        success: true,
        message: 'Info stand expo berhasil dimuat',
        data,
      });
    } catch (error: any) {
      return reply.status(404).send({
        success: false,
        message: error?.message || 'Stand expo tidak ditemukan',
      });
    }
  }

  static async submitPublicGuest(req: any, reply: any) {
    try {
      const { tenantSlug } = req.params as { tenantSlug: string };
      let body: {
        jurusan_key?: string;
        jurusan_id?: string | null;
        stand_name?: string;
        nama_pengunjung: string;
        no_hp: string;
        asal_instansi?: string | null;
        selfie_base64?: string | null;
        selfie_wa_base64?: string | null;
        selfie_file?: { buffer: Buffer; filename: string; mimetype: string } | null;
      };

      if (typeof req.isMultipart === 'function' && req.isMultipart()) {
        const fields: Record<string, string> = {};
        let selfieFile: { buffer: Buffer; filename: string; mimetype: string } | null = null;
        for await (const part of req.parts()) {
          if (part.type === 'file') {
            if (part.fieldname === 'selfie') {
              const buffer = await part.toBuffer();
              if (buffer.length > 0) {
                selfieFile = {
                  buffer,
                  filename: part.filename || 'selfie.jpg',
                  mimetype: part.mimetype || 'image/jpeg',
                };
              }
            } else {
              await part.toBuffer();
            }
          } else {
            fields[part.fieldname] = String(part.value ?? '');
          }
        }
        body = {
          jurusan_key: fields.jurusan_key || undefined,
          jurusan_id: fields.jurusan_id || null,
          stand_name: fields.stand_name || undefined,
          nama_pengunjung: fields.nama_pengunjung || '',
          no_hp: fields.no_hp || '',
          asal_instansi: fields.asal_instansi || null,
          selfie_wa_base64: fields.selfie_wa_base64 || null,
          selfie_file: selfieFile,
        };
      } else {
        body = req.body as typeof body;
      }

      const result = await ExpoService.submitPublicGuest(tenantSlug, body);
      return reply.status(201).send({
        success: true,
        message: 'Terima kasih telah berkunjung! Pesan sambutan telah dikirim ke WhatsApp Anda.',
        data: result,
      });
    } catch (error: any) {
      appLogger.warn({ err: error }, '[ExpoController.submitPublicGuest] Error');
      return reply.status(400).send({
        success: false,
        message: error?.message || 'Gagal mencatat kunjungan expo',
      });
    }
  }

  static async getAdminDashboard(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { jurusan_id, search } = (req.query || {}) as { jurusan_id?: string; search?: string };
      const data = await ExpoService.getAdminDashboard(tenant_id, { jurusan_id, search });
      return reply.status(200).send({
        success: true,
        message: 'Dashboard expo berhasil dimuat',
        data,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, '[ExpoController.getAdminDashboard] Error');
      return reply.status(500).send({
        success: false,
        message: error?.message || 'Gagal memuat dashboard expo',
      });
    }
  }

  static async deleteGuest(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params as { id: string };
      await ExpoService.deleteGuest(tenant_id, id);
      return reply.status(200).send({
        success: true,
        message: 'Data tamu expo berhasil dihapus',
      });
    } catch (error: any) {
      return reply.status(500).send({
        success: false,
        message: error?.message || 'Gagal menghapus data tamu expo',
      });
    }
  }

  static async uploadStandBrochure(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { jurusanId } = req.params as { jurusanId: string };
      const fileData = await req.file();
      if (!fileData) {
        return reply.status(400).send({ success: false, message: 'File brosur wajib diunggah' });
      }
      const buffer = await fileData.toBuffer();
      const customTitle = fileData.fields?.title?.value ? String(fileData.fields.title.value) : undefined;
      const result = await ExpoService.uploadStandBrochure(
        tenant_id,
        jurusanId,
        buffer,
        fileData.filename || 'brosur',
        fileData.mimetype || '',
        customTitle
      );
      return reply.status(200).send({
        success: true,
        message: 'Brosur jurusan berhasil diunggah',
        data: result,
      });
    } catch (error: any) {
      appLogger.warn({ err: error }, '[ExpoController.uploadStandBrochure] Error');
      return reply.status(400).send({
        success: false,
        message: error?.message || 'Gagal mengunggah brosur jurusan',
      });
    }
  }

  static async deleteStandBrochure(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { jurusanId } = req.params as { jurusanId: string };
      await ExpoService.deleteStandBrochure(tenant_id, jurusanId);
      return reply.status(200).send({
        success: true,
        message: 'Brosur jurusan berhasil dihapus',
      });
    } catch (error: any) {
      return reply.status(400).send({
        success: false,
        message: error?.message || 'Gagal menghapus brosur jurusan',
      });
    }
  }

  static async getPublicStandBrochure(req: any, reply: any) {
    try {
      const { tenantSlug, jurusanKey } = req.params as { tenantSlug: string; jurusanKey: string };
      const { buffer, filename, mimetype } = await ExpoService.getPublicStandBrochureFile(tenantSlug, jurusanKey);
      const safeFilename = String(filename || 'brosur.pdf').replace(/["\\\r\n]/g, '_');
      reply.header('Content-Type', mimetype);
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('Content-Disposition', `inline; filename="${safeFilename}"`);
      return reply.send(buffer);
    } catch (error: any) {
      return reply.status(404).send({
        success: false,
        message: error?.message || 'Brosur tidak ditemukan',
      });
    }
  }

  static async getPublicBrochureFileById(req: any, reply: any) {
    try {
      const { brochureId } = req.params as { brochureId: string };
      const { buffer, filename, mimetype } = await ExpoService.getPublicBrochureById(brochureId);
      const safeFilename = String(filename || 'brosur.pdf').replace(/["\\\r\n]/g, '_');
      reply.header('Content-Type', mimetype);
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('Content-Disposition', `inline; filename="${safeFilename}"`);
      return reply.send(buffer);
    } catch (error: any) {
      return reply.status(404).send({
        success: false,
        message: error?.message || 'Brosur tidak ditemukan',
      });
    }
  }

  static async getPublicGuestPhoto(req: any, reply: any) {
    try {
      const { guestId } = req.params as { guestId: string };
      const isDownload = req.query?.download === '1' || req.query?.download === 'true';
      const { buffer, mimetype, filename } = await ExpoService.getPublicGuestPhoto(guestId);
      const safeFilename = String(filename || 'selfie.jpg').replace(/["\\\r\n]/g, '_');
      reply.header('Content-Type', mimetype);
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${safeFilename}"`
      );
      reply.header('Cache-Control', 'public, max-age=3600');
      return reply.send(buffer);
    } catch (error: any) {
      return reply.status(404).send({
        success: false,
        message: error?.message || 'Foto pengunjung tidak ditemukan',
      });
    }
  }
}
