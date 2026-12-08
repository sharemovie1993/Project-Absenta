import api from '../lib/axiosInstance';

export interface BkInstrumenDimensi {
  kode: string;
  label: string;
  deskripsi?: string;
  rekomendasi?: string;
}

export interface BkInstrumenOption {
  value: string;
  label: string;
  dimensi?: string;
  skor?: number;
}

export type BkQuestionType = 'SINGLE_CHOICE' | 'YES_NO' | 'LIKERT_4' | 'LIKERT_5';

export interface BkInstrumenQuestion {
  id: string;
  nomor: number;
  teks: string;
  tipe: BkQuestionType;
  dimensi?: string;
  options?: BkInstrumenOption[];
}

export interface BkInstrumen {
  id: string;
  tenant_id: string;
  kode: string | null;
  nama: string;
  singkatan: string | null;
  deskripsi: string | null;
  tipe_scoring: 'DOMINANT_CATEGORY' | 'CHECKLIST_BURDEN' | 'LIKERT_SUM';
  is_preset: boolean;
  is_active: boolean;
  kategori_config: BkInstrumenDimensi[];
  questions_json: BkInstrumenQuestion[];
  question_count?: number;
  dimension_count?: number;
  sesi_count?: number;
  created_at: string;
  updated_at: string;
}

export interface BkAsesmenSesi {
  id: string;
  tenant_id: string;
  instrumen_id: string;
  judul: string;
  instruksi: string | null;
  target_type: 'ALL' | 'KELAS' | 'SISWA';
  target_kelas_ids: string[] | null;
  target_siswa_ids: string[] | null;
  target_kelas_names?: string[];
  status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
  waktu_mulai: string | null;
  waktu_selesai: string | null;
  durasi_menit: number | null;
  acak_soal: boolean;
  wajib_token: boolean;
  token_sesi: string | null;
  show_result_to_student: boolean;
  visibility_hasil: 'SENSITIVE' | 'LIMITED' | 'PUBLIC';
  created_at: string;
  updated_at: string;
  Instrumen?: {
    id: string;
    kode: string | null;
    nama: string;
    singkatan: string | null;
    tipe_scoring: string;
    question_count: number;
  } | null;
  stats?: {
    total_target: number;
    in_progress_count: number;
    submitted_count: number;
    not_started_count: number;
  };
}

export interface BkScoreDimensionDetail {
  kode: string;
  label: string;
  score: number;
  max_score: number;
  pct: number;
  deskripsi?: string;
  rekomendasi?: string;
}

export interface BkScoreDetailJson {
  tipe_scoring: 'DOMINANT_CATEGORY' | 'CHECKLIST_BURDEN' | 'LIKERT_SUM';
  kode_instrumen: string | null;
  total_questions: number;
  answered_count: number;
  dominant_label: string;
  holland_code?: string;
  burden_pct?: number;
  burden_category?: string;
  total_score?: number;
  max_total_score?: number;
  dimensions: BkScoreDimensionDetail[];
  recommendation: string;
}

export interface BkMonitoringParticipant {
  siswa_id: string;
  nis: string;
  nama_siswa: string;
  nama_kelas: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED';
  answered_count: number;
  total_questions: number;
  started_at: string | null;
  submitted_at: string | null;
  last_saved_at: string | null;
  hasil_ringkas: string | null;
  skor_detail_json: BkScoreDetailJson | null;
  asesmen_siswa_id: string | null;
}

export interface BkSesiMonitoringResponse {
  sesi: BkAsesmenSesi;
  summary: {
    total_target: number;
    submitted_count: number;
    in_progress_count: number;
    not_started_count: number;
  };
  analytics: {
    dominant_distribution: Array<{ label: string; count: number; pct: number }>;
    dimension_averages: Array<{ kode: string; label: string; avg_pct: number }>;
  };
  participants: BkMonitoringParticipant[];
}

export interface StudentBkSessionItem {
  id: string;
  judul: string;
  instruksi: string | null;
  status: 'ACTIVE' | 'CLOSED';
  waktu_mulai: string | null;
  waktu_selesai: string | null;
  durasi_menit: number | null;
  acak_soal: boolean;
  wajib_token: boolean;
  show_result_to_student: boolean;
  schedule_state: 'UPCOMING' | 'EXPIRED' | 'OPEN';
  instrumen: {
    id: string;
    kode: string | null;
    nama: string;
    singkatan: string | null;
    deskripsi: string | null;
    tipe_scoring: string;
    total_questions: number;
  };
  attempt: {
    id: string;
    status: 'IN_PROGRESS' | 'SUBMITTED';
    started_at: string;
    submitted_at: string | null;
    last_saved_at: string;
    answered_count: number;
    total_questions: number;
    hasil_ringkas: string | null;
    skor_detail_json: BkScoreDetailJson | null;
  } | null;
}

export interface StudentAttemptPayload {
  attempt: {
    id: string;
    status: 'IN_PROGRESS' | 'SUBMITTED';
    started_at: string;
    submitted_at: string | null;
    last_saved_at: string;
    answers_json: Record<string, string | number | boolean>;
    hasil_ringkas: string | null;
    skor_detail_json: BkScoreDetailJson | null;
  };
  sesi: {
    id: string;
    judul: string;
    instruksi: string | null;
    durasi_menit: number | null;
    show_result_to_student: boolean;
  };
  instrumen: {
    id: string;
    kode: string | null;
    nama: string;
    singkatan: string | null;
    tipe_scoring: string;
  };
  questions: BkInstrumenQuestion[];
  remaining_seconds: number | null;
}

export interface SubmitAttemptResponse {
  status: 'SUBMITTED';
  submitted_at: string;
  show_result_to_student: boolean;
  hasil_ringkas: string | null;
  skor_detail_json: BkScoreDetailJson | null;
}

export const bkAsesmenDigitalQueryKeys = {
  all: ['bk-asesmen-digital'] as const,
  instrumen: () => [...bkAsesmenDigitalQueryKeys.all, 'instrumen'] as const,
  sesiList: (filters?: Record<string, any>) => [...bkAsesmenDigitalQueryKeys.all, 'sesi', filters || {}] as const,
  sesiMonitoring: (sesiId: string) => [...bkAsesmenDigitalQueryKeys.all, 'monitoring', sesiId] as const,
  studentSessions: () => [...bkAsesmenDigitalQueryKeys.all, 'student-sessions'] as const,
};

export const bkAsesmenDigitalApi = {
  // ── Staff / Guru BK ──
  listInstrumen: async (includeInactive = false): Promise<{ success: boolean; data: BkInstrumen[] }> => {
    const res = await api.get('/bpbk/asesmen-digital/instrumen', {
      params: includeInactive ? { include_inactive: 'true' } : undefined,
    });
    return res.data;
  },

  getInstrumenById: async (id: string): Promise<{ success: boolean; data: BkInstrumen }> => {
    const res = await api.get(`/bpbk/asesmen-digital/instrumen/${id}`);
    return res.data;
  },

  createInstrumen: async (payload: {
    kode?: string | null;
    nama: string;
    singkatan?: string | null;
    deskripsi?: string | null;
    tipe_scoring: 'DOMINANT_CATEGORY' | 'CHECKLIST_BURDEN' | 'LIKERT_SUM';
    kategori_config: BkInstrumenDimensi[];
    questions_json: BkInstrumenQuestion[];
  }) => {
    const res = await api.post('/bpbk/asesmen-digital/instrumen', payload);
    return res.data;
  },

  updateInstrumen: async (
    id: string,
    payload: Partial<{
      kode: string | null;
      nama: string;
      singkatan: string | null;
      deskripsi: string | null;
      tipe_scoring: 'DOMINANT_CATEGORY' | 'CHECKLIST_BURDEN' | 'LIKERT_SUM';
      is_active: boolean;
      kategori_config: BkInstrumenDimensi[];
      questions_json: BkInstrumenQuestion[];
    }>
  ) => {
    const res = await api.put(`/bpbk/asesmen-digital/instrumen/${id}`, payload);
    return res.data;
  },

  duplicateInstrumen: async (id: string) => {
    const res = await api.post(`/bpbk/asesmen-digital/instrumen/${id}/duplicate`);
    return res.data;
  },

  deleteInstrumen: async (id: string) => {
    const res = await api.delete(`/bpbk/asesmen-digital/instrumen/${id}`);
    return res.data;
  },

  listSesi: async (params?: { status?: string; search?: string }): Promise<{ success: boolean; data: BkAsesmenSesi[] }> => {
    const res = await api.get('/bpbk/asesmen-digital/sesi', { params });
    return res.data;
  },

  createSesi: async (payload: {
    instrumen_id: string;
    judul: string;
    instruksi?: string | null;
    target_type: 'ALL' | 'KELAS' | 'SISWA';
    target_kelas_ids?: string[];
    target_siswa_ids?: string[];
    status?: 'DRAFT' | 'ACTIVE' | 'CLOSED';
    waktu_mulai?: string | null;
    waktu_selesai?: string | null;
    durasi_menit?: number | null;
    acak_soal?: boolean;
    wajib_token?: boolean;
    token_sesi?: string | null;
    show_result_to_student?: boolean;
    visibility_hasil?: 'SENSITIVE' | 'LIMITED' | 'PUBLIC';
  }) => {
    const res = await api.post('/bpbk/asesmen-digital/sesi', payload);
    return res.data;
  },

  updateSesi: async (
    id: string,
    payload: Record<string, any>
  ) => {
    const res = await api.put(`/bpbk/asesmen-digital/sesi/${id}`, payload);
    return res.data;
  },

  deleteSesi: async (id: string) => {
    const res = await api.delete(`/bpbk/asesmen-digital/sesi/${id}`);
    return res.data;
  },

  getSesiMonitoring: async (id: string): Promise<{ success: boolean; data: BkSesiMonitoringResponse }> => {
    const res = await api.get(`/bpbk/asesmen-digital/sesi/${id}/monitoring`);
    return res.data;
  },

  resetAttempt: async (sesiId: string, siswaId: string) => {
    const res = await api.post(`/bpbk/asesmen-digital/sesi/${sesiId}/reset-attempt`, {
      siswa_id: siswaId,
    });
    return res.data;
  },

  // ── Student Runner ──
  getStudentSessions: async (): Promise<{ success: boolean; data: StudentBkSessionItem[] }> => {
    const res = await api.get('/bpbk/asesmen-digital/student/my-sessions');
    return res.data;
  },

  startOrResumeAttempt: async (
    sesiId: string,
    token_sesi?: string
  ): Promise<{ success: boolean; data: StudentAttemptPayload }> => {
    const res = await api.post(`/bpbk/asesmen-digital/student/sesi/${sesiId}/start`, {
      token_sesi: token_sesi || undefined,
    });
    return res.data;
  },

  saveAnswers: async (
    sesiId: string,
    answers: Record<string, string | number | boolean>
  ): Promise<{ success: boolean; data: { saved: boolean; last_saved_at: string; answered_count: number } }> => {
    const res = await api.post(`/bpbk/asesmen-digital/student/sesi/${sesiId}/save`, {
      answers,
    });
    return res.data;
  },

  submitAttempt: async (
    sesiId: string,
    answers?: Record<string, string | number | boolean>
  ): Promise<{ success: boolean; data: SubmitAttemptResponse }> => {
    const res = await api.post(`/bpbk/asesmen-digital/student/sesi/${sesiId}/submit`, {
      answers,
    });
    return res.data;
  },
};
