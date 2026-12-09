import api from '../lib/axiosInstance';

export type EligibilityJenjangMode = 'SNBP_PTN' | 'SPMB_LANJUTAN' | 'HIDDEN';
export type SnbpAvgMethod = 'PER_MAPEL_TOTAL' | 'PER_SEMESTER';
export type SnbpCandidateStatus = 'ELIGIBLE' | 'CADANGAN' | 'TIDAK_ELIGIBLE' | 'MENGUNDURKAN_DIRI';

export interface MultiJenjangEligibilityPolicy {
  jenjang: string;
  durasiSmk: '3_TAHUN' | '4_TAHUN';
  isVisible: boolean;
  mode: EligibilityJenjangMode;
  targetTingkatNum: number | null;
  defaultRentangSemester: number;
  supportsPkl: boolean;
  supportsQuota: boolean;
  defaultAkreditasi: 'A' | 'B' | 'C' | 'LAINNYA';
  defaultKuotaPersen: number;
  featureTitle: string;
  featureSubtitle: string;
}

export interface BkSnbpConfig {
  id: string;
  tenant_id: string;
  tahun_pelajaran_id: string;
  jenjang_mode: string;
  akreditasi: 'A' | 'B' | 'C' | 'LAINNYA';
  kuota_persen: number;
  bonus_erapor_persen: number;
  rentang_semester: number;
  include_pkl: boolean;
  avg_method: SnbpAvgMethod;
  cadangan_buffer: number;
  exclude_kasus_berat: boolean;
  is_locked: boolean;
  locked_at?: string | null;
}

export interface SnbpJurusanQuota {
  jurusan_id: string;
  nama_jurusan: string;
  kode: string | null;
  total_siswa: number;
  kuota_maksimal: number;
  eligible_count: number;
  cadangan_count: number;
  mundur_count: number;
}

export interface SnbpCandidateConflict {
  pilihan: 1 | 2;
  ptn: string;
  prodi: string;
  peers: Array<{ nama: string; rank: number }>;
}

export interface BkSnbpCandidate {
  id: string;
  siswa_id: string;
  jurusan_id: string | null;
  kelas_id: string | null;
  peringkat_jurusan: number;
  peringkat_angkatan: number | null;
  rata_rata_akhir: number;
  semester_scores_json: {
    sem_1?: number | null;
    sem_2?: number | null;
    sem_3?: number | null;
    sem_4?: number | null;
    sem_5?: number | null;
    sem_6?: number | null;
    sem_7?: number | null;
    pkl_score?: number | null;
    trend_delta?: number;
    missing_semesters?: number[];
    has_heavy_bk_case?: boolean;
    missing_nisn?: boolean;
    mapel_count?: number;
  };
  status: SnbpCandidateStatus;
  promoted_from_cadangan: boolean;
  minat_asesmen?: string | null;
  riasec_code?: string | null;
  ptn_pilihan_1?: string | null;
  prodi_pilihan_1?: string | null;
  ptn_pilihan_2?: string | null;
  prodi_pilihan_2?: string | null;
  prestasi_json?: Array<{ judul: string; tingkat?: string; tahun?: string }> | null;
  alasan_mundur?: string | null;
  catatan_konseling?: string | null;
  conflicts: SnbpCandidateConflict[];
  needs_resign_confirmation: boolean;
  Siswa: {
    id: string;
    nis: string;
    nisn?: string | null;
    nama_siswa: string;
    foto?: string | null;
  };
  Jurusan?: { id: string; nama: string; kode?: string | null; singkatan?: string | null } | null;
  Kelas?: { id: string; nama_kelas: string; tingkat?: string | null } | null;
}

export interface SnbpSummaryResponse {
  policy: MultiJenjangEligibilityPolicy;
  tahun_pelajaran: { id: string; tahun: string; is_active?: boolean };
  config: BkSnbpConfig | null;
  jurusan_quotas: SnbpJurusanQuota[];
  stats: {
    total_siswa: number;
    total_eligible: number;
    total_cadangan: number;
    total_mundur: number;
    total_bentrok: number;
    belum_isi_asesmen: number;
  };
  candidates: BkSnbpCandidate[];
}

export type PtnJenis = 'PTN' | 'POLITEKNIK' | 'PTKIN' | 'KEDINASAN' | 'PTS' | 'SEKOLAH_LANJUTAN';

export interface BkProdi {
  id: string;
  tenant_id: string;
  ptn_id: string;
  nama: string;
  jenjang: string;
  akreditasi?: string | null;
  daya_tampung?: number | null;
  alumni_diterima: number;
  is_active: boolean;
}

export interface BkPerguruanTinggi {
  id: string;
  tenant_id: string;
  nama: string;
  singkatan?: string | null;
  jenis: PtnJenis;
  kota?: string | null;
  akreditasi?: string | null;
  catatan?: string | null;
  is_active: boolean;
  Prodi: BkProdi[];
}

export const bpbkSnbpQueryKeys = {
  all: ['bpbk-snbp'] as const,
  summary: (params: Record<string, unknown>) => ['bpbk-snbp', 'summary', params] as const,
  ptnCatalog: (params?: Record<string, unknown>) => ['bpbk-snbp', 'ptn-catalog', params || {}] as const,
};

export const bpbkSnbpApi = {
  getSummary: async (params: {
    tahun_pelajaran_id?: string;
    jurusan_id?: string;
    status?: string;
    search?: string;
  }): Promise<SnbpSummaryResponse> => {
    const res = await api.get('/bpbk/snbp/summary', { params });
    return res.data?.data ?? res.data;
  },

  updateConfig: async (payload: {
    tahun_pelajaran_id?: string;
    akreditasi?: 'A' | 'B' | 'C' | 'LAINNYA';
    kuota_persen?: number;
    bonus_erapor_persen?: number;
    rentang_semester?: number;
    include_pkl?: boolean;
    avg_method?: SnbpAvgMethod;
    cadangan_buffer?: number;
    exclude_kasus_berat?: boolean;
  }): Promise<BkSnbpConfig> => {
    const res = await api.put('/bpbk/snbp/config', payload);
    return res.data?.data ?? res.data;
  },

  calculate: async (payload: { tahun_pelajaran_id?: string }) => {
    const res = await api.post('/bpbk/snbp/calculate', payload);
    return res.data?.data ?? res.data;
  },

  updateCandidate: async (
    id: string,
    payload: {
      status?: SnbpCandidateStatus;
      ptn_pilihan_1?: string | null;
      prodi_pilihan_1?: string | null;
      ptn_pilihan_2?: string | null;
      prodi_pilihan_2?: string | null;
      prestasi_json?: Array<{ judul: string; tingkat?: string; tahun?: string }>;
      alasan_mundur?: string | null;
      catatan_konseling?: string | null;
    }
  ) => {
    const res = await api.patch(`/bpbk/snbp/candidates/${id}`, payload);
    return res.data?.data ?? res.data;
  },

  toggleLock: async (payload: { tahun_pelajaran_id?: string; is_locked: boolean }) => {
    const res = await api.post('/bpbk/snbp/lock', payload);
    return res.data?.data ?? res.data;
  },

  // === Direktori Master Perguruan Tinggi & Program Studi ===
  listPtnCatalog: async (params?: { search?: string; jenis?: string; limit?: number }): Promise<BkPerguruanTinggi[]> => {
    const res = await api.get('/bpbk/snbp/ptn', { params, timeout: 45000 });
    const raw = res.data?.data ?? res.data;
    return Array.isArray(raw) ? raw : [];
  },

  seedNationalPtn: async (): Promise<{ source?: string; created_ptn: number; created_prodi: number }> => {
    const res = await api.post('/bpbk/snbp/ptn/seed-national', {}, { timeout: 60000 });
    return res.data?.data ?? res.data;
  },

  createPtn: async (payload: {
    nama: string;
    singkatan?: string | null;
    jenis?: PtnJenis;
    kota?: string | null;
    akreditasi?: string | null;
    catatan?: string | null;
  }): Promise<BkPerguruanTinggi> => {
    const res = await api.post('/bpbk/snbp/ptn', payload);
    return res.data?.data ?? res.data;
  },

  updatePtn: async (
    id: string,
    payload: {
      nama?: string;
      singkatan?: string | null;
      jenis?: PtnJenis;
      kota?: string | null;
      akreditasi?: string | null;
      catatan?: string | null;
    }
  ): Promise<BkPerguruanTinggi> => {
    const res = await api.put(`/bpbk/snbp/ptn/${id}`, payload);
    return res.data?.data ?? res.data;
  },

  deletePtn: async (id: string) => {
    const res = await api.delete(`/bpbk/snbp/ptn/${id}`);
    return res.data?.data ?? res.data;
  },

  createProdi: async (
    ptnId: string,
    payload: {
      nama: string;
      jenjang?: string;
      akreditasi?: string | null;
      daya_tampung?: number | null;
      alumni_diterima?: number;
    }
  ): Promise<BkProdi> => {
    const res = await api.post(`/bpbk/snbp/ptn/${ptnId}/prodi`, payload);
    return res.data?.data ?? res.data;
  },

  deleteProdi: async (prodiId: string) => {
    const res = await api.delete(`/bpbk/snbp/prodi/${prodiId}`);
    return res.data?.data ?? res.data;
  },
};
