import api from '../lib/axiosInstance';

export type HolisticScope = '1W' | '1M' | '1S' | '1Y';

export type StudentQuadrantCode =
  | 'Q1_TELADAN'
  | 'Q2_AKADEMIK_KUAT'
  | 'Q3_INDIKASI_BOLOS'
  | 'Q4_AT_RISK'
  | 'UNCLASSIFIED';

export type TeacherQuadrantCode =
  | 'Q1_KONSISTEN'
  | 'Q2_KBM_TERTUNDA'
  | 'Q3_RENTAN_SI'
  | 'Q4_PRIORITAS_SUPERVISI';

export interface LivePunctualitySummary {
  live_records: number;
  backfill_records: number;
  backfill_siswa_records?: number;
  backfill_kurikulum_records?: number;
  live_coverage_pct: number;
  backfill_coverage_pct: number;
  backfill_siswa_pct?: number;
  backfill_kurikulum_pct?: number;
  late_count: number;
  late_pct: number | null;
  on_time_pct: number | null;
  avg_late_minutes: number | null;
}

export interface AbsenceMixSummary {
  total_non_hadir: number;
  sakit: { count: number; pct: number };
  izin: { count: number; pct: number };
  alpa: { count: number; pct: number };
  dispen: { count: number; pct: number };
}

export interface StudentEwsItem {
  siswa_id: string;
  nama_siswa: string;
  nis: string | null;
  kelas_nama: string;
  jurusan_nama: string | null;
  kbm_pct: number | null;
  non_kbm_pct: number | null;
  total_alpa: number;
  alpa_sessions?: number;
  total_sakit: number;
  total_izin: number;
  alpa_streak: number;
  quadrant: StudentQuadrantCode;
  risk_level: 'HIGH' | 'MEDIUM' | 'LOW';
  recommended_action: string;
  pelanggaran_poin?: number;
  pelanggaran_count?: number;
  bk_active_count?: number;
  bk_total_count?: number;
  mapel_merah_count?: number;
  risk_score?: number;
  risk_factors?: string[];
  parent_phone?: string | null;
  walas_pembinaan_count?: number;
  bk_referral_pending_count?: number;
}

export interface Holistic360Summary {
  total_students: number;
  pelanggaran_students: number;
  pelanggaran_tinggi_students: number;
  bk_active_students: number;
  mapel_merah_students: number;
  mapel_merah_berat_students: number;
  multi_signal_students: number;
  attention_360_students: number;
}

export interface HolisticAcademicPillar {
  period_label: string | null;
  is_fallback_period: boolean;
  avg_score: number | null;
  pass_rate_pct: number | null;
  default_kkm: number;
  students_graded: number;
  students_fully_passed: number;
  students_with_red: number;
  distribution: {
    unggul: number;
    baik: number;
    tuntas: number;
    belum_tuntas: number;
    total_entries: number;
  };
  lowest_subjects: Array<{
    mapel_id: string;
    mapel_nama: string;
    avg_score: number;
    red_count: number;
    pass_pct: number;
  }>;
  highest_subjects: Array<{
    mapel_id: string;
    mapel_nama: string;
    avg_score: number;
  }>;
}

export interface HolisticCharacterPillar {
  pelanggaran_cases: number;
  pelanggaran_students: number;
  pelanggaran_total_poin: number;
  top_pelanggaran_types: Array<{ jenis: string; count: number }>;
  bk_total_sessions: number;
  bk_active_cases: number;
  bk_resolved_cases: number;
  bk_resolution_pct: number | null;
  prestasi_count: number;
  prestasi_students: number;
  recent_prestasi: Array<{ nama_prestasi: string; nama_siswa: string; kelas_nama: string }>;
}

export interface HolisticVocationalPillar {
  is_vocational_school: boolean;
  jenjang: string;
  pkl_total: number;
  pkl_aktif: number;
  pkl_selesai: number;
  pkl_mitra_count: number;
  ukk_certified_students: number;
  ukk_avg_score: number | null;
  ukk_kompeten_pct: number | null;
  alumni_total: number;
  tracer_filled: number;
  bekerja_count: number;
  kuliah_count: number;
  wirausaha_count: number;
  mencari_count: number;
  absorption_pct: number | null;
}

export interface HolisticThreePillars {
  academic: HolisticAcademicPillar;
  character: HolisticCharacterPillar;
  vocational: HolisticVocationalPillar;
}

export interface NonKbmPillarStat {
  hadir: number;
  total: number;
  pct: number | null;
}

export type EwsPresetKey = 'STANDAR' | 'KETAT' | 'ADAPTIF';

export interface EwsPolicyConfig {
  preset: EwsPresetKey | 'CUSTOM';
  min_kbm_sessions: number;
  kbm_threshold_pct: number;
  pelanggaran_poin_tinggi: number;
  mapel_merah_berat: number;
  weight_kbm_max: number;
  weight_non_kbm_max: number;
  weight_per_alpa: number;
  weight_alpa_max: number;
  weight_streak_2: number;
  weight_streak_3: number;
  weight_pelanggaran_max: number;
  weight_bk_active: number;
  weight_mapel_merah_max: number;
  threshold_medium_score: number;
  threshold_high_score: number;
  threshold_panggil_ortu_score: number;
  threshold_panggil_ortu_alpa: number;
  threshold_panggil_ortu_streak: number;
}

export interface StudentHolisticAnalyticsResponse {
  meta: {
    scope: HolisticScope;
    label: string;
    start_date: string;
    end_date: string;
    total_students_evaluated: number;
    total_records: number;
  };
  kpi: {
    kbm_hadir_pct: number | null;
    kbm_delta_pct: number | null;
    non_kbm_hadir_pct: number | null;
    non_kbm_delta_pct: number | null;
    at_risk_count: number;
    bolos_indication_count: number;
    streak_alert_count: number;
    attention_360_count?: number;
  };
  holistic_360?: Holistic360Summary;
  pillars?: HolisticThreePillars;
  non_kbm_breakdown?: {
    ketarunaan: NonKbmPillarStat;
    ekskul: NonKbmPillarStat;
    pembiasaan: NonKbmPillarStat;
  };
  punctuality: LivePunctualitySummary;
  absence_mix: AbsenceMixSummary;
  quadrants: Record<StudentQuadrantCode, number>;
  ews: StudentEwsItem[];
  ews_policy?: EwsPolicyConfig;
  trend: Array<{
    bucket: string;
    kbm_pct: number | null;
    non_kbm_pct: number | null;
    kbm_total: number;
    non_kbm_total: number;
    is_partial?: boolean;
  }>;
  disparity: {
    by_kelas: Array<{
      unit_id: string;
      unit_nama: string;
      tingkat?: number | null;
      total_records: number;
      hadir_count: number;
      alpa_count: number;
      sakit_count: number;
      izin_count: number;
      hadir_pct: number;
      alpa_pct: number;
    }>;
    by_jurusan: Array<{
      unit_id: string;
      unit_nama: string;
      total_records: number;
      hadir_count: number;
      alpa_count: number;
      sakit_count: number;
      izin_count: number;
      hadir_pct: number;
      alpa_pct: number;
    }>;
  };
  mapel_risk: Array<{
    mapel_id: string;
    mapel_nama: string;
    total_records: number;
    hadir_count: number;
    alpa_count: number;
    hadir_pct: number;
    alpa_pct: number;
  }>;
  day_risk: Array<{
    day_of_week: number;
    day_name: string;
    total_records: number;
    alpa_count: number;
    alpa_pct: number;
  }>;
}

export interface TeacherAnalyticsRow {
  guru_id: string;
  nama_guru: string;
  nip: string | null;
  jp_rencana: number;
  jp_terlaksana: number;
  realisasi_jp_pct: number;
  kbm_hadir_pct: number;
  gerbang_hadir_pct: number | null;
  total_alpa: number;
  total_sakit: number;
  total_izin: number;
  total_dispen: number;
  quadrant: TeacherQuadrantCode;
  recommended_action: string;
}

export interface TeacherHolisticAnalyticsResponse {
  meta: {
    scope: HolisticScope;
    label: string;
    start_date: string;
    end_date: string;
    total_teachers_evaluated: number;
    total_records: number;
    gerbang_enabled?: boolean;
  };
  kpi: {
    realisasi_jp_pct: number | null;
    realisasi_jp_delta_pct: number | null;
    total_jp_rencana: number;
    total_jp_terlaksana: number;
    total_jp_missed: number;
    kbm_hadir_pct: number | null;
    kbm_delta_pct: number | null;
    affected_classes_count: number;
  };
  punctuality: LivePunctualitySummary;
  absence_mix: AbsenceMixSummary;
  quadrants: Record<TeacherQuadrantCode, number>;
  teachers: TeacherAnalyticsRow[];
  impact_map: Array<{
    kelas_id: string;
    kelas_nama: string;
    mapel_id: string | null;
    mapel_nama: string;
    missed_sessions: number;
    missed_jp: number;
  }>;
  trend: Array<{
    bucket: string;
    jp_terlaksana: number;
    jp_missed: number;
    hadir_pct: number;
  }>;
  day_risk: Array<{
    day_of_week: number;
    day_name: string;
    total_records: number;
    non_hadir_count: number;
    non_hadir_pct: number;
  }>;
}

export type BkkReadinessTier = 'TIER_A' | 'TIER_B' | 'TIER_C';
export type BkkBkClearanceStatus = 'CLEAR' | 'PENDAMPINGAN';

export interface BkkTalentPoolItem {
  siswa_id: string;
  nama_siswa: string;
  nis: string | null;
  kelas_nama: string;
  jurusan_id: string | null;
  jurusan_nama: string;
  kbm_hadir_pct: number | null;
  alpa_count: number;
  nilai_pkl: number | null;
  predikat_pkl: string | null;
  mitra_pkl: string | null;
  nilai_ketarunaan: number | null;
  predikat_ketarunaan: string | null;
  avg_rapor: number | null;
  pelanggaran_poin: number;
  bk_status: BkkBkClearanceStatus;
  has_career_counseling: boolean;
  readiness_score: number;
  tier: BkkReadinessTier;
  recommendation_note: string;
}

export interface BkkHolisticAnalyticsResponse {
  meta: {
    tahun_pelajaran: string;
    target_tingkat: number;
    total_candidates: number;
  };
  summary: {
    TIER_A: number;
    TIER_B: number;
    TIER_C: number;
    bk_pendampingan: number;
    career_counseled: number;
    avg_readiness_score: number | null;
  };
  funnel: {
    terkirim: number;
    seleksi: number;
    interview: number;
    diterima: number;
    ditolak: number;
    total: number;
    acceptance_rate_pct: number | null;
  };
  bmw: {
    bekerja: number;
    kuliah: number;
    wirausaha: number;
    belum: number;
    total: number;
    absorbed_pct: number | null;
    by_jurusan: Array<{
      jurusan_id: string;
      jurusan_nama: string;
      bekerja: number;
      kuliah: number;
      wirausaha: number;
      belum: number;
      total: number;
      absorbed_pct: number;
    }>;
  };
  jurusan_options: Array<{ id: string; nama: string }>;
  talent_pool: BkkTalentPoolItem[];
}

export type TeacherMicroDiagnosis =
  | 'BUTUH_REMEDIAL_MATERI'
  | 'MASALAH_KEHADIRAN'
  | 'RAWAN_ALPA'
  | 'TUNTAS_AMAN';

export interface TeacherMicroClassRow {
  kelas_id: string;
  nama_kelas: string;
  mapel_id: string;
  nama_mapel: string;
  total_siswa: number;
  avg_hadir_pct: number | null;
  avg_nilai: number | null;
  merah_count: number;
  tuntas_count: number;
  alpa_total: number;
}

export interface TeacherMicroStudentRow {
  siswa_id: string;
  nama_siswa: string;
  nis: string | null;
  kelas_id: string;
  nama_kelas: string;
  mapel_id: string;
  nama_mapel: string;
  hadir_pct: number | null;
  alpa_count: number;
  nilai: number | null;
  diagnosis: TeacherMicroDiagnosis;
  action_hint: string;
}

export interface TeacherMicroAnalyticsResponse {
  meta: {
    guru_id: string | null;
    kkm: number;
    total_kelas_mapel: number;
    total_siswa: number;
  };
  summary: {
    butuh_remedial_materi: number;
    masalah_kehadiran: number;
    rawan_alpa: number;
    tuntas_aman: number;
  };
  class_comparison: TeacherMicroClassRow[];
  priority_students: TeacherMicroStudentRow[];
}

export const dashboardHolisticApi = {
  getStudentHolistic: async (params: {
    scope: HolisticScope;
    tingkat?: number | string;
    jurusan_id?: string;
    kelas_id?: string;
    public_view?: boolean;
  }): Promise<{ success: boolean; data: StudentHolisticAnalyticsResponse }> => {
    const res = await api.get('/dashboard/analytics/student-holistic', { params });
    return res.data;
  },

  getTeacherHolistic: async (params: {
    scope: HolisticScope;
    jurusan_id?: string;
    public_view?: boolean;
  }): Promise<{ success: boolean; data: TeacherHolisticAnalyticsResponse }> => {
    const res = await api.get('/dashboard/analytics/teacher-holistic', { params });
    return res.data;
  },

  getInformasiUmum: async (): Promise<{
    success: boolean;
    data: {
      periode: {
        tahun_pelajaran_id: string;
        tahun: string;
        semester_id: string;
        nama_semester: string;
      } | null;
      readiness: any;
      eskul: any;
      input_nilai: any;
    };
  }> => {
    const res = await api.get('/dashboard/analytics/informasi-umum');
    return res.data;
  },

  getInformasiUmumOperasional: async (
    scope: '1_minggu' | '1_bulan' | '1_semester' | '1_tahun' = '1_bulan'
  ): Promise<{
    success: boolean;
    data: {
      scope: string;
      today: string;
      hari: string;
      bulan: string;
      kalender: any[];
      periode_operasional: any[];
      piket_hari_ini: any[];
      struktur: { tree: Record<string, any[]>; jurusans: Record<string, string> };
      kehadiran_sekolah: { students: any[] };
    };
  }> => {
    const res = await api.get('/dashboard/analytics/informasi-umum/operasional', { params: { scope } });
    return res.data;
  },

  getInformasiUmumKinerja: async (): Promise<{
    success: boolean;
    data: {
      summary: {
        totalGuru: number;
        avgScore: number;
        predikatDist: { A: number; B: number; C: number; D: number };
        pillarAverages: {
          presensi: number;
          kbmJam: number;
          jurnalKbm: number;
          perangkatAjar: number;
          supervisi: number;
          tugasTambahan: number;
        };
      };
      topPerformers: Array<{
        id: string;
        nama: string;
        foto?: string | null;
        mapel: string;
        jabatan: string;
        compositeScore: number;
        predikat: string;
        predikatLabel: string;
        keunggulan?: string[];
      }>;
    };
  }> => {
    const res = await api.get('/dashboard/analytics/informasi-umum/kinerja');
    return res.data;
  },

  getBkkHolistic: async (params?: {
    jurusan_id?: string;
  }): Promise<{ success: boolean; data: BkkHolisticAnalyticsResponse }> => {
    const res = await api.get('/dashboard/analytics/bkk-holistic', { params });
    return res.data;
  },

  getTeacherMicro: async (params?: {
    guru_id?: string;
    tahun_pelajaran_id?: string;
    semester_id?: string;
    kkm?: number;
  }): Promise<{ success: boolean; data: TeacherMicroAnalyticsResponse }> => {
    const res = await api.get('/dashboard/analytics/teacher-micro', { params });
    return res.data;
  },

  getEwsPolicy: async (): Promise<{
    success: boolean;
    data: { policy: EwsPolicyConfig; presets: Record<EwsPresetKey, EwsPolicyConfig> };
  }> => {
    const res = await api.get('/dashboard/analytics/holistic/ews-policy');
    return res.data;
  },

  updateEwsPolicy: async (
    payload: Partial<EwsPolicyConfig>
  ): Promise<{ success: boolean; message?: string; data: EwsPolicyConfig }> => {
    const res = await api.put('/dashboard/analytics/holistic/ews-policy', payload);
    return res.data;
  },
};

// ─── REFLEKSI KELAS ANONIM (EXIT TICKET) ──────────────────────────────────────

export interface RefleksiKelasBreakdown {
  pemahaman: { paham_pct: number; cukup_pct: number; bingung_pct: number };
  ritme: { pas_pct: number; cepat_pct: number; butuh_contoh_pct: number };
  suasana: { nyaman_pct: number; cukup_pct: number; tegang_pct: number };
}

export interface RefleksiKelasTeacherPrompt {
  id: string;
  kelas_id: string;
  nama_kelas: string;
  mapel_id: string;
  nama_mapel: string;
  topik: string | null;
  is_active: boolean;
  expires_at: string;
  created_at: string;
  total_responses: number;
  is_unlocked: boolean;
  breakdown: RefleksiKelasBreakdown | null;
  saran_list: string[];
}

export interface RefleksiKelasStudentPrompt {
  id: string;
  mapel_id: string;
  nama_mapel: string;
  nama_guru: string;
  topik: string | null;
  expires_at: string;
}

export interface SchoolLearningClimateResponse {
  scope: string;
  min_respondents: number;
  is_unlocked: boolean;
  total_responses: number;
  total_prompts: number;
  active_teachers_count: number;
  total_teachers_count: number;
  adoption_pct: number;
  breakdown: RefleksiKelasBreakdown | null;
  by_jurusan: Array<{
    jurusan_id: string;
    jurusan_nama: string;
    total_responses: number;
    paham_pct: number;
    nyaman_pct: number;
    butuh_contoh_pct: number;
  }>;
  recommended_iht_focus: string | null;
}

export const refleksiKelasApi = {
  createPrompt: async (payload: {
    kelas_id: string;
    mapel_id: string;
    topik?: string;
    guru_id?: string;
    duration_hours?: number;
  }): Promise<{ success: boolean; data: { prompt: any; already_open: boolean } }> => {
    const res = await api.post('/dashboard/analytics/refleksi-kelas/prompts', payload);
    return res.data;
  },

  getTeacherSummary: async (params?: {
    guru_id?: string;
  }): Promise<{ success: boolean; data: { min_respondents: number; prompts: RefleksiKelasTeacherPrompt[] } }> => {
    const res = await api.get('/dashboard/analytics/refleksi-kelas/teacher-summary', { params });
    return res.data;
  },

  getStudentPending: async (): Promise<{ success: boolean; data: RefleksiKelasStudentPrompt[] }> => {
    const res = await api.get('/dashboard/analytics/refleksi-kelas/student-pending');
    return res.data;
  },

  submitResponse: async (payload: {
    prompt_id: string;
    pemahaman: 'PAHAM' | 'CUKUP' | 'BINGUNG';
    ritme: 'PAS' | 'CEPAT' | 'BUTUH_CONTOH';
    suasana: 'NYAMAN' | 'CUKUP' | 'TEGANG';
    saran_teks?: string;
  }): Promise<{ success: boolean; data: { already_submitted: boolean } }> => {
    const res = await api.post('/dashboard/analytics/refleksi-kelas/submit', payload);
    return res.data;
  },

  getSchoolClimate: async (params?: {
    scope?: HolisticScope;
    jurusan_id?: string;
  }): Promise<{ success: boolean; data: SchoolLearningClimateResponse }> => {
    const res = await api.get('/dashboard/analytics/refleksi-kelas/school-climate', { params });
    return res.data;
  },
};
