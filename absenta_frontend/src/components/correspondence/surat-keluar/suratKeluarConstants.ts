/**
 * Single Source of Truth (SSOT) untuk Kategori Surat Keluar & Preset Tujuan Penerima.
 * Digunakan bersama oleh SuratKeluarView (Form & Filter) serta SuratKeluarTemplateManagerModal.
 */

export interface SuratKeluarCategoryOption {
  value: string;
  label: string;
}

export const SURAT_KELUAR_KATEGORI_OPTIONS: SuratKeluarCategoryOption[] = [
  { value: 'Dinas', label: 'Surat Dinas' },
  { value: 'Permohonan', label: 'Surat Permohonan' },
  { value: 'Surat Kuasa', label: 'Surat Kuasa' },
  { value: 'Surat Tugas', label: 'Surat Tugas' },
  { value: 'Surat Keterangan', label: 'Surat Keterangan' },
  { value: 'Undangan', label: 'Surat Undangan' },
  { value: 'Pemberitahuan', label: 'Surat Pemberitahuan' },
  { value: 'Edaran', label: 'Surat Edaran' },
  { value: 'Panggilan', label: 'Surat Panggilan' },
  { value: 'Pengantar', label: 'Surat Pengantar' },
  { value: 'Rekomendasi', label: 'Surat Rekomendasi' },
  { value: 'Dispensasi', label: 'Surat Dispensasi' },
  { value: 'MoU / Kerja Sama', label: 'MoU / Kerja Sama (DUDI)' },
  { value: 'SK', label: 'Surat Keputusan (SK)' },
  { value: 'Kurikulum', label: 'Kurikulum' },
  { value: 'Kesiswaan', label: 'Kesiswaan' },
  { value: 'Kepegawaian', label: 'Kepegawaian' },
  { value: 'Keuangan', label: 'Keuangan / BOS' },
  { value: 'Sarpras', label: 'Sarana & Prasarana' },
  { value: 'Hubin', label: 'Hubin / Humas' },
  { value: 'Sertifikat PKL', label: 'Sertifikat PKL' },
  { value: 'Akademik', label: 'Akademik' },
  { value: 'Umum', label: 'Umum / Lainnya' },
];

export const SURAT_KELUAR_TUJUAN_PRESETS: string[] = [
  'Orang Tua / Wali Siswa',
  'Kepala Dinas Pendidikan Provinsi',
  'Kepala KCD Pendidikan Wilayah',
  'Pimpinan Perusahaan / Mitra DUDI',
  'PANDI / Registrar Domain .sch.id',
  'Seluruh Guru & Tenaga Kependidikan',
  'Komite Sekolah',
  'Kepala Sekolah / Instansi Terkait',
];
