import { z } from 'zod';

export const p5ProjekCreateSchema = z.object({
  judul: z.string().min(1, 'Judul projek P5 wajib diisi').max(255),
  deskripsi: z.string().max(2000).optional().nullable(),
  tahun_pelajaran_id: z.string().uuid('ID Tahun Pelajaran wajib diisi'),
  semester_id: z.string().uuid('ID Semester wajib diisi'),
  is_active: z.boolean().optional(),
  target_tingkat_json: z.array(z.string().max(5)).optional().nullable(),
  tanggal_mulai: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  tanggal_selesai: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

export const p5ProjekUpdateSchema = p5ProjekCreateSchema.partial();

const safeP5PhotoSchema = z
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

export const p5JurnalCreateSchema = z.object({
  projek_id: z.string().uuid('ID Projek P5 wajib diisi'),
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  tahap: z.enum(['PENGENALAN', 'KONTEKSTUALISASI', 'AKSI', 'REFLEKSI', 'TINDAK_LANJUT']).default('AKSI'),
  judul_aktivitas: z.string().min(3, 'Judul aktivitas minimal 3 karakter').max(160),
  deskripsi: z.string().min(5, 'Deskripsi aktivitas minimal 5 karakter').max(2000),
  refleksi_siswa: z.string().max(1000).optional().nullable(),
  foto_bukti_url: safeP5PhotoSchema.optional().nullable(),
});

export const p5JurnalReviewSchema = z.object({
  status_review: z.enum(['PENDING', 'APPROVED', 'REVISION']),
  catatan_fasilitator: z.string().max(1000).optional().nullable(),
});

export const p5NilaiSiswaUpsertSchema = z.object({
  projek_id: z.string().uuid('ID Projek P5 wajib diisi'),
  siswa_id: z.string().uuid('ID Siswa wajib diisi'),
  siswa_akademik_id: z.string().uuid().optional().nullable(),
  dimensi: z.string().min(1, 'Dimensi P5 (misal: Gotong Royong) wajib diisi').max(255),
  sub_elemen: z.string().min(1, 'Sub-elemen P5 wajib diisi').max(255),
  kualifikasi: z.enum(['BB', 'MB', 'BSH', 'SB'], {
    errorMap: () => ({ message: 'Kualifikasi harus bernilai BB, MB, BSH, atau SB' })
  }),
  catatan_proses: z.string().max(2000).optional().nullable(),
});

export const bulkP5NilaiSiswaSchema = z.object({
  projek_id: z.string().uuid('ID Projek P5 wajib diisi'),
  dimensi: z.string().min(1, 'Dimensi P5 wajib diisi'),
  sub_elemen: z.string().min(1, 'Sub-elemen P5 wajib diisi'),
  scores: z.array(
    z.object({
      siswa_id: z.string().uuid('ID Siswa wajib diisi'),
      siswa_akademik_id: z.string().uuid().optional().nullable(),
      kualifikasi: z.enum(['BB', 'MB', 'BSH', 'SB']),
      catatan_proses: z.string().max(2000).optional().nullable(),
    })
  ).min(1, 'Daftar nilai projek tidak boleh kosong'),
});

export const matrixP5NilaiSiswaSchema = z.object({
  projek_id: z.string().uuid('ID Projek P5 wajib diisi'),
  grades: z.array(
    z.object({
      siswa_id: z.string().uuid('ID Siswa wajib diisi'),
      siswa_akademik_id: z.string().uuid().optional().nullable(),
      dimensi: z.string().min(1, 'Dimensi P5 wajib diisi'),
      sub_elemen: z.string().min(1, 'Sub-elemen P5 wajib diisi'),
      kualifikasi: z.enum(['BB', 'MB', 'BSH', 'SB']),
      catatan_proses: z.string().max(2000).optional().nullable(),
    })
  ).min(1, 'Daftar nilai projek tidak boleh kosong'),
});
