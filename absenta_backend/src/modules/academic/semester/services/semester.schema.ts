import { z } from 'zod';

export const createSemesterSchema = z.object({
  nama_semester: z.string().min(1, 'Nama semester wajib diisi'),
  tahun_pelajaran_id: z.string().min(1, 'Tahun pelajaran ID wajib diisi'),
  is_active: z.boolean().optional().default(false),
});

export const updateSemesterSchema = createSemesterSchema.partial();

export const executeSemesterTransitionSchema = z.object({
  target_tahun_pelajaran_id: z.string().uuid().optional(),
  copy_siswa_akademik: z.boolean().optional(),
  copy_jadwal_kbm: z.boolean().optional(),
  close_open_sesi: z.boolean().optional(),
  allow_warnings: z.boolean().optional(),
});

export type CreateSemesterSchema = z.infer<typeof createSemesterSchema>;
export type UpdateSemesterSchema = z.infer<typeof updateSemesterSchema>;
export type ExecuteSemesterTransitionSchema = z.infer<typeof executeSemesterTransitionSchema>;
