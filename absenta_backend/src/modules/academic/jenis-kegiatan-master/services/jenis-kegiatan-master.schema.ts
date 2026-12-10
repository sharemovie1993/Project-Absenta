import { z } from 'zod';
import { JenisKegiatan } from '@/constants/enums';

export const createJenisKegiatanMasterSchema = z.object({
  nama: z.string().min(1, 'Nama wajib diisi'),
  tipe: z.nativeEnum(JenisKegiatan),
  urutan: z.number().int().nullable().optional(),
  aktif: z.boolean().optional(),
  jurusan_id: z.string().uuid().nullable().optional(),
});

export const updateJenisKegiatanMasterSchema = createJenisKegiatanMasterSchema.partial();

export const generateJurusanEskulSchema = z.object({
  items: z
    .array(
      z.object({
        jurusan_id: z.string().uuid('Jurusan tidak valid'),
        nama: z.string().trim().min(2, 'Nama eskul minimal 2 karakter').max(100),
      })
    )
    .min(1, 'Pilih minimal 1 jurusan untuk dibuatkan eskul'),
});

export const eskulPengurusPositionSchema = z.object({
  id: z.string().min(1),
  roleTitle: z.string().trim().min(1).max(100),
  roleCode: z.string().trim().min(1).max(50),
  category: z.enum(['PEMBINA', 'PELATIH', 'PIMPINAN', 'ADMINISTRASI', 'KEUANGAN', 'SEKSI']),
  description: z.string().max(250).default(''),
  assignedStudentIds: z.array(z.string()).default([]),
  assignedStudentNames: z.array(z.string()).default([]),
  assignedGuruIds: z.array(z.string().nullable()).optional(),
  maxPersons: z.number().int().min(1).max(10).default(1),
});

export const updateStrukturOrganisasiEskulSchema = z.object({
  positions: z.array(eskulPengurusPositionSchema).min(1, 'Minimal 1 posisi kepengurusan wajib ada'),
  tahun_pelajaran_id: z.string().uuid().nullable().optional(),
});

const safeImageUrlSchema = z
  .string()
  .max(450_000, 'Ukuran foto terlalu besar (maksimal ~330KB per foto)')
  .refine(
    (val) =>
      val.startsWith('https://') ||
      val.startsWith('http://') ||
      val.startsWith('/') ||
      /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(val),
    'Format URL/gambar tidak diizinkan (hanya JPEG, PNG, WebP, atau URL valid)'
  );

export const createEskulJurnalSchema = z.object({
  tanggal: z.string().min(1, 'Tanggal wajib diisi'),
  materi: z.string().trim().min(2, 'Materi kegiatan wajib diisi').max(200),
  ringkasan: z.string().max(4000).nullable().optional(),
  catatan_evaluasi: z.string().max(2000).nullable().optional(),
  lokasi: z.string().max(150).nullable().optional(),
  jumlah_hadir: z.coerce.number().int().min(0).max(2000).default(0),
  foto_urls: z.array(safeImageUrlSchema).max(6, 'Maksimal 6 foto per jurnal').optional().default([]),
  tahun_pelajaran_id: z.string().uuid().nullable().optional(),
  semester_id: z.string().uuid().nullable().optional(),
});

export const updateEskulJurnalSchema = createEskulJurnalSchema.partial();

export const createEskulProkerSchema = z.object({
  judul: z.string().trim().min(2, 'Judul program kerja wajib diisi').max(200),
  kategori: z.enum(['LATIHAN_RUTIN', 'DIKLAT', 'LOMBA', 'BAKSOS', 'EVENT', 'LAINNYA']).default('LATIHAN_RUTIN'),
  deskripsi: z.string().max(4000).nullable().optional(),
  tanggal_mulai: z.string().min(1, 'Tanggal mulai wajib diisi'),
  tanggal_selesai: z.string().nullable().optional(),
  lokasi: z.string().max(150).nullable().optional(),
  penanggung_jawab: z.string().max(150).nullable().optional(),
  estimasi_biaya: z.coerce.number().int().min(0).default(0),
  status: z.enum(['RENCANA', 'BERJALAN', 'TERLAKSANA', 'DIBATALKAN']).default('RENCANA'),
  foto_url: safeImageUrlSchema.nullable().optional(),
  tampil_di_siswa: z.boolean().default(true),
  tahun_pelajaran_id: z.string().uuid().nullable().optional(),
  semester_id: z.string().uuid().nullable().optional(),
});

export const updateEskulProkerSchema = createEskulProkerSchema.partial();

export type CreateJenisKegiatanMasterSchema = z.infer<typeof createJenisKegiatanMasterSchema>;
export type UpdateJenisKegiatanMasterSchema = z.infer<typeof updateJenisKegiatanMasterSchema>;
export type GenerateJurusanEskulSchema = z.infer<typeof generateJurusanEskulSchema>;
export type UpdateStrukturOrganisasiEskulSchema = z.infer<typeof updateStrukturOrganisasiEskulSchema>;
export type CreateEskulJurnalSchema = z.infer<typeof createEskulJurnalSchema>;
export type UpdateEskulJurnalSchema = z.infer<typeof updateEskulJurnalSchema>;
export type CreateEskulProkerSchema = z.infer<typeof createEskulProkerSchema>;
export type UpdateEskulProkerSchema = z.infer<typeof updateEskulProkerSchema>;
