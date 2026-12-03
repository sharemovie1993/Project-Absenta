export interface CooperativeSettings {
  cooperative_name: string;
  cooperative_legal_no: string;
  cooperative_address: string;
  cooperative_phone: string;
  cooperative_email: string;
  cooperative_website: string;
  cooperative_logo_url: string;
  cooperative_default_interest_rate?: string;
  /** Aktifkan pembatasan masa keanggotaan minimum sebelum boleh mengajukan pinjaman */
  cooperative_loan_min_membership_enabled?: string; // 'true' | 'false'
  /** Durasi minimum keanggotaan dalam bulan sebelum boleh mengajukan pinjaman */
  cooperative_loan_min_membership_months?: string;
  /** Wajib lunas simpanan pokok sebelum boleh mengajukan pinjaman */
  cooperative_loan_require_simpanan_pokok?: string; // 'true' | 'false'
  /** Tampilkan kartu Estimasi Dividen SHU pada Dashboard Anggota */
  cooperative_show_member_shu_estimate?: string; // 'true' | 'false'
  /** Izinkan keanggotaan jenis Guru & Staf (TEACHER) */
  cooperative_allow_member_teacher?: string; // 'true' | 'false'
  /** Izinkan keanggotaan jenis Siswa (STUDENT) */
  cooperative_allow_member_student?: string; // 'true' | 'false'
  /** Izinkan keanggotaan jenis Umum / Eksternal (GENERAL) */
  cooperative_allow_member_general?: string; // 'true' | 'false'
}

export interface SavingCategory {
  id: string;
  code: string;
  name: string;
  description?: string;
  color?: string;
  order: number;
  isActive: boolean;
  isMandatory: boolean;
  isWithdrawable: boolean;
  withdrawRule?: string; // 'ANYTIME'|'RESIGN_ONLY'|'YEAR_END'|'HOLIDAY'
  defaultAmount?: number | null;
  isIncludedInShu: boolean;
  isVisibleToMember?: boolean;
  accountCode: string;
}
