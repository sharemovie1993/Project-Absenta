import api from '@/lib/axiosInstance';

export interface ClassroomAttachment {
  nama: string;
  url: string;
  tipe: 'FILE' | 'LINK' | 'PERANGKAT_AJAR';
}

export interface ClassroomQuizQuestion {
  id: string;
  pertanyaan: string;
  opsi: {
    A: string;
    B: string;
    C: string;
    D: string;
    E?: string;
  };
  kunci?: 'A' | 'B' | 'C' | 'D' | 'E';
  pembahasan?: string;
}

export interface ClassroomReusableItem {
  id: string;
  tipe: 'PENGUMUMAN' | 'MATERI' | 'TUGAS';
  topik?: string | null;
  judul: string;
  deskripsi: string;
  lampiran: ClassroomAttachment[];
  perangkat_ajar_id: string | null;
  wajib_kumpul: boolean;
  izinkan_terlambat?: boolean;
  skor_maksimal: number;
  quiz_questions: ClassroomQuizQuestion[];
  tahun_pelajaran: string;
  semester: string;
  created_at: string;
}

export interface ClassroomCbtBankOption {
  id: string;
  judul: string;
  kode_bank: string;
  tingkat: string;
  questions: ClassroomQuizQuestion[];
}

export interface ClassroomGradebookResponse {
  columns: Array<{
    id: string;
    kind: 'TUGAS' | 'PG' | 'CBT';
    title: string;
    max_score: number;
    sumatif_slot: number | null;
  }>;
  rows: Array<{
    siswa_id: string;
    nama_siswa: string;
    nis: string | null;
    foto: string | null;
    scores: Record<string, { value: number | null; status: string }>;
    completed_count: number;
    total_columns: number;
    average: number | null;
  }>;
  meta: {
    tahun_pelajaran: string;
    semester: string;
  };
}

export interface ClassroomCourseCard {
  kelas_id: string;
  nama_kelas: string;
  tingkat?: number | null;
  jurusan_nama?: string | null;
  jurusan_singkatan?: string | null;
  jurusan_warna?: string | null;
  jurusan_logo_url?: string | null;
  mapel_id: string;
  nama_mapel: string;
  kode_mapel: string | null;
  guru_id: string | null;
  nama_guru: string;
  guru_foto: string | null;
  total_items: number;
  total_tasks: number;
  pending_tasks: number;
  ungraded_count: number;
  total_siswa: number;
  next_deadline: string | null;
  next_deadline_title: string | null;
  last_material: string | null;
  is_today?: boolean;
  today_time_range?: string | null;
  schedule_days?: string[];
  total_meetings?: number;
}

export interface ClassroomCommentItem {
  id: string;
  author_role: string;
  author_name: string;
  author_foto?: string | null;
  isi: string;
  created_at: string;
}

export interface ClassroomSubmissionBrief {
  id: string;
  status: 'DISERAHKAN' | 'TERLAMBAT' | 'DINILAI' | 'DIKEMBALIKAN';
  jawaban_teks: string | null;
  lampiran_json: ClassroomAttachment[] | null;
  quiz_answers_json?: Record<string, string> | null;
  submitted_at: string;
  nilai: number | null;
  feedback_guru: string | null;
  graded_at: string | null;
}

export interface ClassroomStreamItem {
  id: string;
  tipe: 'PENGUMUMAN' | 'MATERI' | 'TUGAS';
  topik?: string | null;
  status?: 'PUBLISHED' | 'DRAFT';
  published_at?: string | null;
  is_scheduled?: boolean;
  judul: string;
  deskripsi: string | null;
  lampiran: ClassroomAttachment[];
  perangkat_ajar_id?: string | null;
  wajib_kumpul?: boolean;
  quiz_questions?: ClassroomQuizQuestion[];
  tenggat_waktu: string | null;
  izinkan_terlambat: boolean;
  skor_maksimal: number;
  target_sumatif_slot: number | null;
  is_pinned: boolean;
  created_at: string;
  my_read_at?: string | null;
  read_count?: number | null;
  my_submission: ClassroomSubmissionBrief | null;
  submission_stats: {
    submitted: number;
    graded: number;
    total_siswa: number;
  } | null;
  comments: ClassroomCommentItem[];
}

export interface ClassroomCourseStreamResponse {
  role_mode: 'siswa' | 'guru';
  is_academic_active?: boolean;
  course: {
    kelas_id: string;
    nama_kelas: string;
    mapel_id: string;
    nama_mapel: string;
    kode_mapel: string | null;
    guru_id: string | null;
    nama_guru: string;
    guru_foto: string | null;
    total_siswa: number;
  };
  items: ClassroomStreamItem[];
  kbm_progress?: {
    total_meetings: number;
    jurnal_filled_count: number;
    last_meeting_date: string | null;
    class_avg_hadir_pct: number | null;
    my_hadir_count: number | null;
    my_total_absen: number | null;
  };
  kbm_sessions: Array<{
    sesi_id: string;
    pertemuan_ke?: number;
    tanggal: string;
    status: string;
    judul_materi: string;
    deskripsi: string | null;
    mode_pelaksanaan: string;
    instruksi_tugas: string | null;
    file_tugas_url: string | null;
    referensi: Array<{ judul: string; url: string }>;
  }>;
  perangkat_ajar: Array<{
    id: string;
    judul: string;
    jenis: string;
    file_url: string;
    fase: string | null;
    total_alokasi_jp?: number | null;
    created_at: string;
  }>;
  curriculum_roadmap?: {
    has_plan: boolean;
    total_alokasi_jp: number;
    prota_promes_docs: Array<{
      id: string;
      judul: string;
      jenis: string;
      file_url: string;
      total_alokasi_jp: number;
    }>;
    atp_list: Array<{
      id: string;
      nama_atp: string;
      fase: string;
      total_alokasi_jp: number;
      tujuan: Array<{
        id: string;
        kode_tp: string;
        judul_materi: string;
        deskripsi_tp: string;
        alokasi_jp: number;
        urutan: number;
        is_completed: boolean;
      }>;
    }>;
  };
  cbt_exams: Array<{
    id: string;
    nama_sesi: string;
    waktu_mulai: string;
    waktu_selesai: string;
    durasi_menit: number;
    status_sesi: string;
    my_status?: string | null;
    my_score?: number | null;
    class_finished_count?: number;
    class_avg_score?: number | null;
  }>;
  my_progress: {
    hadir_pct: number | null;
    alpa_count: number;
    tasks_completed: number;
    tasks_total: number;
    avg_task_score: number | null;
    rapor_nilai: number | null;
  } | null;
}

export interface ClassroomSubmissionRosterRow {
  siswa_id: string;
  nama_siswa: string;
  nis: string | null;
  foto: string | null;
  submission_id: string | null;
  status: 'BELUM_KUMPUL' | 'DISERAHKAN' | 'TERLAMBAT' | 'DINILAI' | 'DIKEMBALIKAN';
  jawaban_teks: string | null;
  lampiran: ClassroomAttachment[];
  submitted_at: string | null;
  nilai: number | null;
  feedback_guru: string | null;
  graded_at: string | null;
}

export interface ClassroomSubmissionsResponse {
  item: {
    id: string;
    judul: string;
    skor_maksimal: number;
    target_sumatif_slot: number | null;
    tenggat_waktu: string | null;
  };
  summary: {
    total_siswa: number;
    submitted: number;
    graded: number;
    late: number;
  };
  roster: ClassroomSubmissionRosterRow[];
}

export const classroomApi = {
  getMyCourses: async (params?: {
    guru_id?: string;
    tahun_pelajaran_id?: string;
    semester_id?: string;
  }): Promise<{
    success: boolean;
    data: {
      role_mode: 'siswa' | 'guru';
      tahun_pelajaran_id?: string | null;
      tahun_pelajaran: string;
      semester_id?: string | null;
      semester: string;
      is_academic_active?: boolean;
      today_hari?: string;
      courses: ClassroomCourseCard[];
    };
  }> => {
    const res = await api.get('/classroom/my-courses', { params });
    return res.data;
  },

  getCourseStream: async (
    kelasId: string,
    mapelId: string,
    params?: { tahun_pelajaran_id?: string; semester_id?: string }
  ): Promise<{
    success: boolean;
    data: ClassroomCourseStreamResponse;
  }> => {
    const res = await api.get(`/classroom/courses/${kelasId}/${mapelId}/stream`, { params });
    return res.data;
  },

  createItems: async (payload: {
    kelas_ids: string[];
    mapel_id: string;
    tipe: 'PENGUMUMAN' | 'MATERI' | 'TUGAS';
    topik?: string | null;
    judul: string;
    deskripsi?: string;
    lampiran?: ClassroomAttachment[];
    perangkat_ajar_id?: string | null;
    source_item_id?: string | null;
    wajib_kumpul?: boolean;
    quiz_questions?: ClassroomQuizQuestion[];
    tenggat_waktu?: string | null;
    published_at?: string | null;
    status?: 'PUBLISHED' | 'DRAFT';
    izinkan_terlambat?: boolean;
    skor_maksimal?: number;
    target_sumatif_slot?: number | null;
    is_pinned?: boolean;
  }) => {
    const res = await api.post('/classroom/items', payload);
    return res.data;
  },

  getReusableItems: async (mapelId: string): Promise<{
    success: boolean;
    data: ClassroomReusableItem[];
  }> => {
    const res = await api.get('/classroom/reusable-items', { params: { mapel_id: mapelId } });
    return res.data;
  },

  deleteItem: async (itemId: string) => {
    const res = await api.delete(`/classroom/items/${itemId}`);
    return res.data;
  },

  updateItem: async (
    itemId: string,
    payload: {
      topik?: string | null;
      judul?: string;
      deskripsi?: string;
      lampiran?: ClassroomAttachment[];
      perangkat_ajar_id?: string | null;
      wajib_kumpul?: boolean;
      quiz_questions?: ClassroomQuizQuestion[];
      tenggat_waktu?: string | null;
      published_at?: string | null;
      status?: 'PUBLISHED' | 'DRAFT';
      izinkan_terlambat?: boolean;
      skor_maksimal?: number;
      target_sumatif_slot?: number | null;
      is_pinned?: boolean;
    }
  ) => {
    const res = await api.patch(`/classroom/items/${itemId}`, payload);
    return res.data;
  },

  togglePin: async (itemId: string) => {
    const res = await api.post(`/classroom/items/${itemId}/toggle-pin`);
    return res.data;
  },

  publishDraft: async (itemId: string) => {
    const res = await api.post(`/classroom/items/${itemId}/publish`);
    return res.data;
  },

  markRead: async (itemId: string) => {
    const res = await api.post(`/classroom/items/${itemId}/read`);
    return res.data;
  },

  remindUnsubmitted: async (itemId: string, target: 'SISWA' | 'ORTU' | 'BOTH' = 'BOTH') => {
    const res = await api.post(`/classroom/items/${itemId}/remind`, { target });
    return res.data as {
      success: boolean;
      data: { total_unsubmitted: number; queued_count: number; skipped_no_phone: number };
    };
  },

  getCbtBankQuestions: async (mapelId: string): Promise<{
    success: boolean;
    data: ClassroomCbtBankOption[];
  }> => {
    const res = await api.get('/classroom/cbt-bank-questions', { params: { mapel_id: mapelId } });
    return res.data;
  },

  getCourseGradebook: async (
    kelasId: string,
    mapelId: string,
    params?: { tahun_pelajaran_id?: string; semester_id?: string }
  ): Promise<{
    success: boolean;
    data: ClassroomGradebookResponse;
  }> => {
    const res = await api.get(`/classroom/courses/${kelasId}/${mapelId}/gradebook`, { params });
    return res.data;
  },

  submitAssignment: async (
    itemId: string,
    payload: { jawaban_teks?: string; lampiran?: ClassroomAttachment[]; quiz_answers?: Record<string, string> }
  ) => {
    const res = await api.post(`/classroom/items/${itemId}/submit`, payload);
    return res.data;
  },

  getItemSubmissions: async (itemId: string): Promise<{
    success: boolean;
    data: ClassroomSubmissionsResponse;
  }> => {
    const res = await api.get(`/classroom/items/${itemId}/submissions`);
    return res.data;
  },

  gradeSubmission: async (
    submissionId: string,
    payload: { nilai?: number | null; feedback_guru?: string; status?: 'DINILAI' | 'DIKEMBALIKAN' }
  ) => {
    const res = await api.post(`/classroom/submissions/${submissionId}/grade`, payload);
    return res.data;
  },

  syncItemToRapor: async (itemId: string, sumatifSlot: number) => {
    const res = await api.post(`/classroom/items/${itemId}/sync-to-rapor`, {
      sumatif_slot: sumatifSlot,
    });
    return res.data;
  },

  addComment: async (itemId: string, isi: string) => {
    const res = await api.post(`/classroom/items/${itemId}/comments`, { isi });
    return res.data;
  },

  uploadFile: async (file: File): Promise<{ success: boolean; data: ClassroomAttachment }> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await api.post('/classroom/upload', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
};
