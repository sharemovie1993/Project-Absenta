import { z } from 'zod';

export type KokurikulerSourceType = 'KETARUNAAN' | 'KAIH' | 'EKOLOGI' | 'MANUAL' | 'P5' | 'NONAKTIF';

export const SummaryFormSchema = z.object({
  sakit: z
    .number({ invalid_type_error: 'Sakit harus angka' })
    .min(0, 'Sakit tidak boleh negatif')
    .max(365),
  izin: z
    .number({ invalid_type_error: 'Izin harus angka' })
    .min(0, 'Izin melebih batas 365 hari')
    .max(365),
  alpa: z
    .number({ invalid_type_error: 'Alpa harus angka' })
    .min(0, 'Alpa tidak boleh negatif')
    .max(365),
  catatan_wali: z
    .string()
    .max(500, 'Catatan maksimal 500 karakter')
    .optional()
    .default(''),
  keputusan_transisi: z
    .string()
    .max(200, 'Keputusan maksimal 200 karakter')
    .optional()
    .default(''),
  catatan_kokurikuler: z
    .string()
    .max(1000, 'Catatan kokurikuler maksimal 1000 karakter')
    .optional()
    .default(''),
});

export type SummaryFormData = z.infer<typeof SummaryFormSchema>;

export interface DokumenEligibilityItem {
  eligible: boolean;
  reason?: string;
}

export interface DokumenEligibility {
  rapor_pkl?: DokumenEligibilityItem;
  sertifikat_pkl?: DokumenEligibilityItem;
  sertifikat_ukk?: DokumenEligibilityItem;
  skl?: DokumenEligibilityItem;
  transkrip?: DokumenEligibilityItem;
}

export type HubinAssessmentMode = 'DUDI_ONLY' | 'DUDI_SIDANG' | 'COMPOSITE';

export interface PklSertifikatReadiness {
  eligible: boolean;
  reason: string;
  assessment_mode: HubinAssessmentMode;
  has_placement: boolean;
  status_pkl: string | null;
  mitra_nama: string | null;
  dudi_filled: number;
  dudi_total: 8;
  dudi_complete: boolean;
  has_pimpinan: boolean;
  has_instruktur: boolean;
  sidang_required: boolean;
  sidang_filled: number;
  sidang_total: 4;
  sidang_complete: boolean;
  laporan_required: boolean;
  has_laporan: boolean;
  nilai_akhir_pkl: number | null;
  predikat_pkl: string | null;
  is_nilai_tuntas: boolean;
  missing_items: string[];
}

export interface SemesterDocumentOption {
  semesterNumber: number;
  semesterNama: string;
  tingkatLabel: string;
  tahunPelajaranTahun: string;
  tahunPelajaranId: string;
  semesterId: string;
  hasNilaiRapor: boolean;
  hasNilaiSumatif: boolean;
  totalMapelDinilai: number;
  statusLabel: string;
}

export interface LegerPeriodOption {
  key: string;
  source: 'COHORT' | 'CLASS_ARCHIVE';
  semesterNumber?: number;
  semesterNama: string;
  semesterLabel: string;
  tingkatLabel?: string;
  tahunPelajaranId: string;
  tahunPelajaranTahun: string;
  semesterId: string;
  kelasId: string;
  kelasNama: string;
  siswaDinilaiCount: number;
  hasData: boolean;
  isCurrent: boolean;
}

export interface LegerStudent {
  id: string;
  nama_siswa: string;
  nis: string;
  nisn?: string;
  sekolah_asal?: string | null;
  is_pindahan?: boolean;
  rank: number | string;
  rata_rata: number;
  sakit: number;
  izin: number;
  alpa: number;
  catatan_wali: string;
  keputusan_transisi: string;
  catatan_kokurikuler?: string;
  referensi_absensi_harian?: { sakit: number; izin: number; alpa: number };
  dokumen_eligibility?: DokumenEligibility;
  pkl_readiness?: PklSertifikatReadiness | null;
  riwayat_semester?: SemesterDocumentOption[];
}

export interface AcademicYear {
  id: string;
  nama: string;
  tahun?: string;
  is_active: boolean;
}

export interface Semester {
  id: string;
  nama: string;
  nama_semester?: string;
  is_active: boolean;
}

export interface RawStudent {
  id: string;
  nama_siswa?: string;
  nama?: string;
  nama_lengkap?: string;
  nis?: string;
  nisn?: string;
  sakit?: number;
  izin?: number;
  alpa?: number;
}

export interface RawLegerEntry {
  id?: string;
  siswa_id?: string;
  nis?: string;
  nisn?: string;
  nama_siswa?: string;
  nama?: string;
  sekolah_asal?: string | null;
  is_pindahan?: boolean;
  rank?: number | string;
  rata_rata?: number;
  sakit?: number;
  izin?: number;
  alpa?: number;
  catatan_wali?: string;
  keputusan_transisi?: string;
  catatan_kokurikuler?: string;
  referensi_absensi_harian?: { sakit: number; izin: number; alpa: number };
  dokumen_eligibility?: DokumenEligibility;
  pkl_readiness?: PklSertifikatReadiness | null;
  riwayat_semester?: SemesterDocumentOption[];
}

export interface TranskripSubjectEntry {
  mapel_id: string;
  mapel_name: string;
  kelompok_mapel: string;
  semester_scores: Array<{
    semester_id: string;
    semester_nama: string;
    nilai_akhir: number;
  }>;
  rata_rata_mapel: number;
}

export interface TranskripNilaiData {
  siswa: {
    id: string;
    nama_siswa: string;
    nis?: string;
    nisn?: string;
    tingkat?: number;
    kelas?: string;
    jurusan?: string;
  };
  transkrip: TranskripSubjectEntry[];
  ringkasan: {
    total_mapel: number;
    rata_rata_ijazah: number;
    status_kelulusan?: string;
  };
}
