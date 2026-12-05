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

export type CreateJenisKegiatanMasterSchema = z.infer<typeof createJenisKegiatanMasterSchema>;
export type UpdateJenisKegiatanMasterSchema = z.infer<typeof updateJenisKegiatanMasterSchema>;
export type GenerateJurusanEskulSchema = z.infer<typeof generateJurusanEskulSchema>;
