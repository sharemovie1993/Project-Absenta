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
  maxPersons: z.number().int().min(1).max(10).default(1),
});

export const updateStrukturOrganisasiEskulSchema = z.object({
  positions: z.array(eskulPengurusPositionSchema).min(1, 'Minimal 1 posisi kepengurusan wajib ada'),
});

export type CreateJenisKegiatanMasterSchema = z.infer<typeof createJenisKegiatanMasterSchema>;
export type UpdateJenisKegiatanMasterSchema = z.infer<typeof updateJenisKegiatanMasterSchema>;
export type GenerateJurusanEskulSchema = z.infer<typeof generateJurusanEskulSchema>;
export type UpdateStrukturOrganisasiEskulSchema = z.infer<typeof updateStrukturOrganisasiEskulSchema>;
