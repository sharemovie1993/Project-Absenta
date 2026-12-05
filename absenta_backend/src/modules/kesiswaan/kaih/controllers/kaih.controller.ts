import { z } from 'zod';
import { kaihService } from '../services/kaih.service';

const safePhotoUrlSchema = z
  .string()
  .max(400_000)
  .refine(
    (val) =>
      val.startsWith('https://') ||
      val.startsWith('http://') ||
      val.startsWith('/uploads/') ||
      val.startsWith('/api/') ||
      /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(val),
    { message: 'Format URL/foto bukti tidak valid.' }
  );

const upsertJournalSchema = z.object({
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  tahun_pelajaran_id: z.string().optional(),
  semester_id: z.string().optional(),
  bangun_pagi: z.boolean(),
  jam_bangun: z.string().max(10).nullable().optional(),
  beribadah: z.boolean(),
  catatan_ibadah: z.string().max(120).nullable().optional(),
  berolahraga: z.boolean(),
  catatan_olahraga: z.string().max(120).nullable().optional(),
  makan_sehat: z.boolean(),
  catatan_makan: z.string().max(120).nullable().optional(),
  gemar_belajar: z.boolean(),
  catatan_belajar: z.string().max(120).nullable().optional(),
  bermasyarakat: z.boolean(),
  catatan_masyarakat: z.string().max(120).nullable().optional(),
  tidur_cepat: z.boolean(),
  jam_tidur: z.string().max(10).nullable().optional(),
  catatan_siswa: z.string().max(500).nullable().optional(),
  foto_bukti_json: z.record(z.string().max(40), safePhotoUrlSchema).nullable().optional(),
});

const verifySchema = z.object({
  jurnal_ids: z.array(z.string().min(1)).min(1),
  verified: z.boolean(),
  catatan_verifikasi: z.string().max(255).optional(),
});

const saveRekapSchema = z.object({
  siswa_id: z.string().min(1),
  tahun_pelajaran_id: z.string().optional(),
  semester_id: z.string().optional(),
  predikat: z.enum(['A', 'B', 'C', 'D']).optional(),
  deskripsi_rapor: z.string().max(1500).optional(),
  catatan_wali: z.string().max(500).optional(),
  is_locked: z.boolean().optional(),
});

const updateConfigSchema = z.object({
  is_active: z.boolean(),
  program_label: z.string().max(120).optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  require_photo: z.boolean().optional(),
  target_tingkat: z.array(z.string().max(5)).optional(),
});

class KaihController {
  async getConfig(request: any, reply: any) {
    try {
      const tenantId = (request as any).tenantId || (request.user as any)?.tenant_id;
      const data = await kaihService.getProgramConfig(tenantId, request.user);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.code(400).send({ success: false, message: err?.message || 'Gagal memuat pengaturan 7 KAIH.' });
    }
  }

  async updateConfig(request: any, reply: any) {
    try {
      const tenantId = (request as any).tenantId || (request.user as any)?.tenant_id;
      const parsed = updateConfigSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ success: false, message: 'Pengaturan program 7 KAIH tidak valid.' });
      }
      const data = await kaihService.updateProgramConfig(tenantId, parsed.data);
      return reply.send({
        success: true,
        data,
        message: data.is_active
          ? 'Program 7 KAIH berhasil diaktifkan!'
          : 'Program 7 KAIH berhasil dinonaktifkan.',
      });
    } catch (err: any) {
      return reply.code(400).send({ success: false, message: err?.message || 'Gagal menyimpan pengaturan 7 KAIH.' });
    }
  }
  async getMyJournal(request: any, reply: any) {
    try {
      const tenantId = (request as any).tenantId || (request.user as any)?.tenant_id;
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await kaihService.getMyJournal(tenantId, request.user, {
        tanggal: q.tanggal,
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        semester_id: q.semester_id,
      });
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.code(400).send({ success: false, message: err?.message || 'Gagal memuat jurnal 7 KAIH.' });
    }
  }

  async upsertMyJournal(request: any, reply: any) {
    try {
      const tenantId = (request as any).tenantId || (request.user as any)?.tenant_id;
      const parsed = upsertJournalSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          message: 'Data jurnal 7 KAIH tidak valid.',
          errors: parsed.error.flatten(),
        });
      }
      const data = await kaihService.upsertMyJournal(tenantId, request.user, parsed.data);
      return reply.send({ success: true, data, message: 'Jurnal 7 Kebiasaan berhasil disimpan!' });
    } catch (err: any) {
      return reply.code(400).send({ success: false, message: err?.message || 'Gagal menyimpan jurnal 7 KAIH.' });
    }
  }

  async getMonitoring(request: any, reply: any) {
    try {
      const tenantId = (request as any).tenantId || (request.user as any)?.tenant_id;
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await kaihService.getMonitoringSummary(tenantId, request.user, {
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        semester_id: q.semester_id,
        kelas_id: q.kelas_id,
        tingkat: q.tingkat,
        tanggal: q.tanggal,
        search: q.search,
      });
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.code(400).send({ success: false, message: err?.message || 'Gagal memuat monitoring 7 KAIH.' });
    }
  }

  async getStudentDetail(request: any, reply: any) {
    try {
      const tenantId = (request as any).tenantId || (request.user as any)?.tenant_id;
      const { siswaId } = request.params as { siswaId: string };
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await kaihService.getStudentDetail(tenantId, siswaId, {
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        semester_id: q.semester_id,
      });
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.code(400).send({ success: false, message: err?.message || 'Gagal memuat detail 7 KAIH siswa.' });
    }
  }

  async verifyEntries(request: any, reply: any) {
    try {
      const tenantId = (request as any).tenantId || (request.user as any)?.tenant_id;
      const userId = (request.user as any)?.id || '';
      const parsed = verifySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ success: false, message: 'Payload verifikasi tidak valid.' });
      }
      const data = await kaihService.verifyEntries(tenantId, userId, parsed.data);
      return reply.send({ success: true, data, message: 'Status verifikasi berhasil diperbarui.' });
    } catch (err: any) {
      return reply.code(400).send({ success: false, message: err?.message || 'Gagal memverifikasi jurnal.' });
    }
  }

  async saveRekap(request: any, reply: any) {
    try {
      const tenantId = (request as any).tenantId || (request.user as any)?.tenant_id;
      const userId = (request.user as any)?.id || '';
      const parsed = saveRekapSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ success: false, message: 'Data rekap semester 7 KAIH tidak valid.' });
      }
      const data = await kaihService.saveSemesterRekap(tenantId, userId, parsed.data);
      return reply.send({ success: true, data, message: 'Rekap kokurikuler 7 KAIH berhasil disimpan.' });
    } catch (err: any) {
      return reply.code(400).send({ success: false, message: err?.message || 'Gagal menyimpan rekap 7 KAIH.' });
    }
  }

  async autoGenerateNarratives(request: any, reply: any) {
    try {
      const tenantId = (request as any).tenantId || (request.user as any)?.tenant_id;
      const body = (request.body || {}) as Record<string, string | undefined>;
      const data = await kaihService.autoGenerateNarratives(tenantId, request.user, {
        kelas_id: body.kelas_id,
        tahun_pelajaran_id: body.tahun_pelajaran_id,
        semester_id: body.semester_id,
      });
      return reply.send({
        success: true,
        data,
        message: `Berhasil menyusun narasi kokurikuler 7 KAIH untuk ${data.generated} siswa.`,
      });
    } catch (err: any) {
      return reply.code(400).send({ success: false, message: err?.message || 'Gagal membuat narasi otomatis.' });
    }
  }
}

export const kaihController = new KaihController();
