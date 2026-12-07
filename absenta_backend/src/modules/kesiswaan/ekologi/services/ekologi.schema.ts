import { z } from 'zod';

const safePhotoUrlSchema = z
  .string()
  .max(450_000)
  .refine(
    (val) =>
      val.startsWith('https://') ||
      val.startsWith('http://') ||
      val.startsWith('/uploads/') ||
      val.startsWith('/api/') ||
      /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(val),
    { message: 'Format URL/foto bukti tidak valid.' }
  );

export const updateConfigSchema = z
  .object({
    tahun_pelajaran_id: z.string().optional(),
    semester_id: z.string().nullable().optional(),
    is_enabled: z.boolean().default(true),
    bobot_aksi: z.number().int().min(0).max(100),
    bobot_zona: z.number().int().min(0).max(100),
    bobot_sampah: z.number().int().min(0).max(100),
    bobot_tanaman: z.number().int().min(0).max(100),
    target_aksi_sem: z.number().int().min(1).max(200).default(12),
    target_sampah_kg: z.number().min(0.1).max(500).default(5),
    sk_tim_nomor: z.string().max(120).nullable().optional(),
    koordinator_guru_id: z.string().nullable().optional(),
  })
  .refine((d) => d.bobot_aksi + d.bobot_zona + d.bobot_sampah + d.bobot_tanaman === 100, {
    message: 'Total bobot (Aksi + Zona + Sampah + Tanaman) harus tepat 100%.',
  });

export const createZonaSchema = z.object({
  nama_zona: z.string().trim().min(2).max(120),
  kategori_zona: z.enum(['KELAS', 'TAMAN', 'BENGKEL', 'SANITASI', 'UMUM']).default('KELAS'),
  kelas_id: z.string().nullable().optional(),
  jurusan_id: z.string().nullable().optional(),
  pic_guru_id: z.string().nullable().optional(),
});

export const updateZonaSchema = createZonaSchema.partial().extend({
  is_active: z.boolean().optional(),
});

export const addKaderSchema = z.object({
  tahun_pelajaran_id: z.string().optional(),
  siswa_id: z.string().min(1),
  kelas_id: z.string().nullable().optional(),
  divisi: z.enum(['UMUM', 'KEBERSIHAN', 'BANK_SAMPAH', 'TAMAN', 'ENERGI_AIR', 'KAMPANYE']).default('UMUM'),
  jabatan: z.enum(['KETUA', 'KOORDINATOR_KELAS', 'ANGGOTA']).default('ANGGOTA'),
});

export const upsertInspeksiSchema = z.object({
  tahun_pelajaran_id: z.string().optional(),
  semester_id: z.string().optional(),
  zona_id: z.string().min(1),
  kelas_id: z.string().nullable().optional(),
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  skor_kebersihan: z.number().int().min(0).max(25),
  skor_sanitasi: z.number().int().min(0).max(25),
  skor_air: z.number().int().min(0).max(25),
  skor_energi: z.number().int().min(0).max(25),
  catatan: z.string().max(500).nullable().optional(),
  foto_bukti_url: safePhotoUrlSchema.nullable().optional(),
});

export const createBankSampahSchema = z.object({
  tahun_pelajaran_id: z.string().optional(),
  semester_id: z.string().optional(),
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  siswa_id: z.string().nullable().optional(),
  kelas_id: z.string().min(1),
  jenis_sampah: z.enum(['ORGANIK', 'PLASTIK', 'KERTAS', 'LOGAM_KACA', 'LIMBAH_BENGKEL_B3', 'LAINNYA']),
  metode_3r: z.enum(['REDUCE', 'REUSE', 'RECYCLE', 'KOMPOS', 'ECO_ENZYME']).default('RECYCLE'),
  berat_kg: z.number().positive().max(10000),
  poin_ekologi: z.number().int().min(0).max(10000).optional(),
  nilai_estimasi_rp: z.number().int().min(0).max(100000000).default(0),
  keterangan: z.string().max(255).nullable().optional(),
});

export const createTanamanSchema = z.object({
  tahun_pelajaran_id: z.string().optional(),
  zona_id: z.string().nullable().optional(),
  kelas_id: z.string().nullable().optional(),
  siswa_id: z.string().nullable().optional(),
  nama_tanaman: z.string().trim().min(2).max(120),
  jenis_tanaman: z
    .enum(['POHON_PELINDUNG', 'TOGA', 'SAYUR_ORGANIK', 'HIAS', 'HIDROPONIK'])
    .default('POHON_PELINDUNG'),
  jumlah: z.number().int().min(1).max(5000).default(1),
  tanggal_tanam: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  kondisi_terakhir: z.enum(['SEHAT', 'PERLU_RAWAT', 'MATI']).default('SEHAT'),
  foto_terakhir_url: safePhotoUrlSchema.nullable().optional(),
});

export const updateTanamanSchema = createTanamanSchema.partial();

export const createAksiSchema = z.object({
  tahun_pelajaran_id: z.string().optional(),
  semester_id: z.string().optional(),
  siswa_id: z.string().optional(),
  kelas_id: z.string().optional(),
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  aspek_prlh: z.enum([
    'KEBERSIHAN_SANITASI',
    'PENGELOLAAN_SAMPAH',
    'PENANAMAN_TANAMAN',
    'KONSERVASI_AIR',
    'KONSERVASI_ENERGI',
    'INOVASI_AKSI',
  ]),
  judul_aksi: z.string().trim().min(3).max(160),
  deskripsi: z.string().max(1500).nullable().optional(),
  foto_sebelum_url: safePhotoUrlSchema.nullable().optional(),
  foto_sesudah_url: safePhotoUrlSchema.nullable().optional(),
  poin: z.number().int().min(1).max(200).optional(),
});

export const verifyAksiBatchSchema = z.object({
  ids: z.array(z.string().min(1)).min(1),
  status: z.enum(['VERIFIED', 'REJECTED']),
  catatan_verifikasi: z.string().max(255).nullable().optional(),
  poin: z.number().int().min(1).max(200).optional(),
});

export const autoGenerateRekapSchema = z.object({
  tahun_pelajaran_id: z.string().optional(),
  semester_id: z.string().optional(),
  kelas_id: z.string().optional(),
});

export const saveSingleRekapSchema = z.object({
  siswa_id: z.string().min(1),
  kelas_id: z.string().nullable().optional(),
  tahun_pelajaran_id: z.string().optional(),
  semester_id: z.string().optional(),
  predikat: z.enum(['A', 'B', 'C', 'D']).optional(),
  deskripsi_rapor: z.string().max(1500).nullable().optional(),
});

export const lockRekapSchema = z.object({
  tahun_pelajaran_id: z.string().optional(),
  semester_id: z.string().optional(),
  kelas_id: z.string().optional(),
  siswa_id: z.string().optional(),
  is_locked: z.boolean(),
});

export const assignEkologiPanitiaSchema = z.object({
  guru_id: z.string().min(1),
  role_type: z.enum([
    'KOORDINATOR',
    'WAKIL_KOORDINATOR',
    'SEKRETARIS',
    'BENDAHARA_BANK_SAMPAH',
    'POKJA_KEBERSIHAN',
    'POKJA_SAMPAH_3R',
    'POKJA_TANAMAN',
    'POKJA_AIR_ENERGI',
    'POKJA_KAMPANYE',
    'ANGGOTA_TIM',
  ]),
  custom_title: z.string().max(120).optional(),
});
