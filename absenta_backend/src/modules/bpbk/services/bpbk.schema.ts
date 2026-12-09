import { z } from 'zod';

const optionalNullableId = z.string().optional().nullable().transform((v) => {
  if (v === undefined) return undefined;
  return (v && v.trim()) ? v.trim() : null;
});
const optionalNullableString = z.string().optional().nullable().transform((v) => {
  if (v === undefined) return undefined;
  return (v && v.trim()) ? v.trim() : null;
});
const optionalNullableDate = z
  .union([z.date(), z.string()])
  .optional()
  .nullable()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    const d = v instanceof Date ? v : new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  });

export const kasusBKSchema = z.object({
  siswa_id: z.string().min(1, 'Siswa ID wajib diisi'),
  judul: z.string().min(1, 'Judul kasus wajib diisi'),
  kategori: z.enum(['KEDISIPLINAN', 'AKADEMIS', 'PRIBADI', 'SOSIAL']),
  status: z.enum(['TERBUKA', 'PROSES', 'RUJUKAN', 'SELESAI']).default('TERBUKA'),
  prioritas: z.enum(['RENDAH', 'SEDANG', 'TINGGI']).default('RENDAH'),
  visibility: z.enum(['PUBLIC', 'LIMITED', 'SENSITIVE']).default('LIMITED'),
  tanggal_kasus: z.union([z.date(), z.string()]).transform((v) => new Date(v)),
  keterangan: optionalNullableString,
  ttd_pihak_1: optionalNullableString,
  ttd_petugas: optionalNullableString,
});

export const updateKasusBKSchema = kasusBKSchema.partial();

export const konselingSiswaSchema = z.object({
  siswa_id: z.string().min(1, 'Siswa ID wajib diisi'),
  tanggal: z.union([z.date(), z.string()]).transform((v) => new Date(v)),
  tipe: z.enum(['INDIVIDU', 'KELOMPOK', 'KARIR']),
  kelompok_id: optionalNullableId,
  masalah: z.string().min(1, 'Masalah wajib diisi'),
  solusi: optionalNullableString,
  status: z.enum(['PROSES', 'SELESAI']).default('PROSES'),
  visibility: z.enum(['PUBLIC', 'LIMITED', 'SENSITIVE']).default('SENSITIVE'),
  kasus_bk_id: optionalNullableId,
  petugas_id: z.string().optional(),
  ttd_pihak_1: optionalNullableString,
  ttd_petugas: optionalNullableString,
});

export const updateKonselingSchema = konselingSiswaSchema.partial();

const pemanggilanStatusEnum = z.enum(['BARU', 'DIKIRIM', 'HADIR', 'TIDAK_HADIR', 'SELESAI', 'BATAL']);

export const pemanggilanOrangTuaSchema = z.object({
  siswa_id: z.string().min(1, 'Siswa ID wajib diisi'),
  tanggal_pemanggilan: z.union([z.date(), z.string()]).transform((v) => new Date(v)),
  tanggal_pertemuan: optionalNullableDate,
  alasan: z.string().min(1, 'Alasan pemanggilan wajib diisi'),
  keterangan_pertemuan: optionalNullableString,
  waktu_pertemuan: optionalNullableString,
  tempat_pertemuan: optionalNullableString,
  surat_dokumen_id: optionalNullableId,
  kasus_bk_id: optionalNullableId,
  visibility: z.enum(['PUBLIC', 'LIMITED', 'SENSITIVE']).default('LIMITED'),
  ortu_notified: z.boolean().default(false),
  status: pemanggilanStatusEnum.optional(),
  ttd_pihak_1: optionalNullableString,
  ttd_petugas: optionalNullableString,
});

// Partial update eksplisit tanpa .default() agar update hasil pertemuan tidak menimpa ortu_notified / visibility
export const updatePemanggilanSchema = z.object({
  siswa_id: z.string().min(1).optional(),
  tanggal_pemanggilan: z.union([z.date(), z.string()]).transform((v) => new Date(v)).optional(),
  tanggal_pertemuan: optionalNullableDate,
  alasan: z.string().min(1).optional(),
  keterangan_pertemuan: optionalNullableString,
  waktu_pertemuan: optionalNullableString,
  tempat_pertemuan: optionalNullableString,
  surat_dokumen_id: optionalNullableId,
  kasus_bk_id: optionalNullableId,
  visibility: z.enum(['PUBLIC', 'LIMITED', 'SENSITIVE']).optional(),
  ortu_notified: z.boolean().optional(),
  status: pemanggilanStatusEnum.optional(),
  ttd_pihak_1: optionalNullableString,
  ttd_petugas: optionalNullableString,
});

export const homeVisitSchema = z.object({
  siswa_id: z.string().min(1, 'Siswa ID wajib diisi'),
  tanggal: z.union([z.date(), z.string()]).transform((v) => new Date(v)),
  alasan: z.string().min(1, 'Alasan home visit wajib diisi'),
  hasil: optionalNullableString,
  foto_dokumen_id: optionalNullableId,
  kasus_bk_id: optionalNullableId,
  visibility: z.enum(['PUBLIC', 'LIMITED', 'SENSITIVE']).default('LIMITED'),
  ortu_notified: z.boolean().default(false),
  ttd_pihak_1: optionalNullableString,
  ttd_petugas: optionalNullableString,
});

export const updateHomeVisitSchema = homeVisitSchema.partial();

export const asesmenSiswaSchema = z.object({
  siswa_id: z.string().min(1, 'Siswa ID wajib diisi'),
  tanggal: z.union([z.date(), z.string()]).transform((v) => new Date(v)),
  nama_asesmen: z.string().min(1, 'Nama asesmen wajib diisi'),
  hasil_skor: optionalNullableString,
  keterangan: optionalNullableString,
  dokumen_id: optionalNullableId,
  kasus_bk_id: optionalNullableId,
  visibility: z.enum(['PUBLIC', 'LIMITED', 'SENSITIVE']).default('SENSITIVE'),
});

export const updateAsesmenSchema = asesmenSiswaSchema.partial();

export const rujukanKasusSchema = z.object({
  siswa_id: z.string().min(1, 'Siswa ID wajib diisi'),
  tanggal: z.union([z.date(), z.string()]).transform((v) => new Date(v)),
  rujukan_ke: z.string().min(1, 'Rujukan ke mana wajib diisi'),
  alasan: z.string().min(1, 'Alasan rujukan wajib diisi'),
  status: z.enum(['DIUSULKAN', 'DISETUJUI', 'DITOLAK', 'SELESAI']).default('DIUSULKAN'),
  kasus_bk_id: optionalNullableId,
  visibility: z.enum(['PUBLIC', 'LIMITED', 'SENSITIVE']).default('LIMITED'),
  ttd_pihak_1: optionalNullableString,
  ttd_petugas: optionalNullableString,
});

export const updateRujukanSchema = rujukanKasusSchema.partial();

export const ewsWeightsSchema = z.object({
  weight_violation: z.number().nonnegative('Bobot pelanggaran harus bernilai non-negatif'),
  weight_alpa: z.number().nonnegative('Bobot alpa harus bernilai non-negatif'),
  weight_case_high: z.number().nonnegative('Bobot kasus tinggi harus bernilai non-negatif'),
  weight_case_medium: z.number().nonnegative('Bobot kasus sedang harus bernilai non-negatif'),
  weight_case_low: z.number().nonnegative('Bobot kasus rendah harus bernilai non-negatif'),
  weight_achievement: z.number().nonnegative('Bobot prestasi harus bernilai non-negatif'),
});
