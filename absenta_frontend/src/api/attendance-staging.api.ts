import api from '../lib/axiosInstance';

export interface AttendanceStagingItem {
  id: string;
  tenant_id: string;
  source_url: string;
  file_title?: string;
  tahun_pelajaran_id?: string;
  tahun_pelajaran_nama?: string;
  semester_id?: string;
  kelas_id?: string;
  nama_kelas: string;
  sheet_name: string;
  rentang_tanggal?: string;
  total_siswa: number;
  total_matched_siswa: number;
  raw_sheet_data: {
    sheetName: string;
    namaKelas: string;
    programKeahlian?: string;
    tahunPelajaran?: string;
    rentangTanggal?: string;
    sessionCount: number;
    sessions: Array<{
      colIndex: number;
      dateStr: string;
      dateIso: string;
      day: string;
      sessionCode: string;
      defaultType: 'UPACARA' | 'KETARUNAAN' | 'DUHA' | 'APEL_SORE';
    }>;
    studentCount: number;
    students: Array<{
      no: number;
      nis: string;
      nisn: string;
      nama: string;
      attendance: Record<string, 'HADIR' | 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPENSASI'>;
    }>;
  };
  status: 'READY' | 'SYNCED' | 'ERROR';
  sync_summary?: {
    totalSesi: number;
    upacaraSessions: number;
    ketarunaanSessions: number;
    duhaSessions: number;
    apelSoreSessions: number;
    totalAttendanceRows: number;
  };
  last_synced_at?: string;
  created_at: string;
  updated_at: string;
}

export type RollbackAgendaType = 'KETARUNAAN' | 'UPACARA' | 'DUHA' | 'APEL_SORE';

export interface ManualBackfillRollbackPayload {
  dates: string[];
  kelas_ids?: string[];
  jenis_kegiatan_list?: RollbackAgendaType[];
  only_backfill?: boolean;
}

export interface ManualBackfillRollbackPreview {
  total_sessions: number;
  total_absen_siswa: number;
  total_absen_guru: number;
  by_date: Array<{
    date: string;
    sessions: number;
    absen_siswa: number;
    absen_guru: number;
  }>;
  by_type: Array<{
    jenis_kegiatan: string;
    sessions: number;
    absen_siswa: number;
  }>;
  sample_sessions: Array<{
    id: string;
    tanggal_iso: string;
    kelas_id: string;
    kelas_nama: string;
    jenis_kegiatan: string;
    absen_siswa_count: number;
    absen_guru_count: number;
    is_backfill: boolean;
    keterangan: string | null;
  }>;
}

export interface ManualBackfillRollbackResult {
  deleted_sessions: number;
  deleted_absen_siswa: number;
  deleted_absen_guru: number;
  affected_dates: string[];
}

export interface AttendanceStagingGuardStatus {
  enabled: boolean;
  event_label: string;
  updated_by: string | null;
  updated_at: string | null;
}

export const attendanceStagingApi = {
  getGuardStatus: async (): Promise<{ success: boolean; data: AttendanceStagingGuardStatus }> => {
    const response = await api.get('/attendance/staging/guard-status');
    return response.data;
  },

  updateGuardStatus: async (payload: {
    enabled: boolean;
    event_label?: string;
  }): Promise<{ success: boolean; message: string; data: AttendanceStagingGuardStatus }> => {
    const response = await api.put('/attendance/staging/guard-status', payload);
    return response.data;
  },

  fetchSheet: async (url: string): Promise<{ success: boolean; message: string; data: { totalSheets: number; sheets: AttendanceStagingItem[] } }> => {
    const response = await api.post('/attendance/staging/fetch', { url }, { timeout: 120000 });
    return response.data;
  },

  listSheets: async (params?: { status?: string; search?: string }): Promise<{ success: boolean; data: AttendanceStagingItem[] }> => {
    const response = await api.get('/attendance/staging', { params });
    return response.data;
  },

  getSheetDetail: async (id: string): Promise<{ success: boolean; data: AttendanceStagingItem }> => {
    const response = await api.get(`/attendance/staging/${id}`);
    return response.data;
  },

  syncSheet: async (id: string): Promise<{ success: boolean; message: string; data: any }> => {
    const response = await api.post(`/attendance/staging/${id}/sync`, {}, { timeout: 120000 });
    return response.data;
  },

  bulkSync: async (ids: string[]): Promise<{ success: boolean; message: string; data: any }> => {
    const response = await api.post('/attendance/staging/bulk-sync', { ids }, { timeout: 300000 });
    return response.data;
  },

  deleteSheet: async (id: string): Promise<{ success: boolean; message: string }> => {
    const response = await api.delete(`/attendance/staging/${id}`);
    return response.data;
  },

  getClassOptions: async (): Promise<{ success: boolean; data: Array<{ id: string; nama_kelas: string; tingkat: number; jurusan_nama?: string }> }> => {
    const response = await api.get('/attendance/staging/class-options');
    return response.data;
  },

  remapClass: async (id: string, kelas_id: string): Promise<{ success: boolean; message: string; data: any }> => {
    const response = await api.put(`/attendance/staging/${id}/remap-class`, { kelas_id });
    return response.data;
  },

  bulkRemapClasses: async (mappings: Array<{ id: string; kelasId: string }>): Promise<{ success: boolean; message: string; data: any }> => {
    const response = await api.post('/attendance/staging/bulk-remap-classes', { mappings });
    return response.data;
  },

  bulkDelete: async (ids: string[]): Promise<{ success: boolean; message: string }> => {
    const response = await api.post('/attendance/staging/bulk-delete', { ids });
    return response.data;
  },

  getStudentsMapping: async (id: string): Promise<{
    success: boolean;
    data: {
      sheetId: string;
      sheetName: string;
      namaKelas: string;
      totalSiswa: number;
      totalMatchedSiswa: number;
      sheetStudents: Array<{
        no: number;
        nama: string;
        nis: string;
        nisn: string;
        isMatched: boolean;
        matchedStudent: {
          siswaId: string;
          nama: string;
          nis: string;
        } | null;
      }>;
      classStudents: Array<{
        siswaId: string;
        siswaAkademikId: string;
        nis: string;
        nisn: string;
        nama: string;
      }>;
    };
  }> => {
    const response = await api.get(`/attendance/staging/${id}/students-mapping`);
    return response.data;
  },

  mapStudents: async (
    id: string,
    mappings: Array<{ sheetNo: number; siswaId: string }>
  ): Promise<{ success: boolean; message: string; data: any }> => {
    const response = await api.put(`/attendance/staging/${id}/students-mapping`, { mappings });
    return response.data;
  },

  getClassStudents: async (kelasId: string): Promise<{ success: boolean; data: ClassStudentOption[] }> => {
    const response = await api.get(`/attendance/staging/class-students/${kelasId}`);
    return response.data;
  },

  createManualBackfill: async (payload: ManualBackfillPayload): Promise<{ success: boolean; message: string; data: any }> => {
    const response = await api.post('/attendance/staging/manual-backfill', payload, { timeout: 180000 });
    return response.data;
  },

  getExistingMatrix: async (payload: {
    dates: string[];
    kelas_ids: string[];
    sessions: Array<{
      dateIso: string;
      sessionCode: string;
      defaultType: 'UPACARA' | 'KETARUNAAN' | 'DUHA' | 'APEL_SORE';
    }>;
  }): Promise<{
    success: boolean;
    data: {
      existingSessionKeysByKelas: Record<string, string[]>;
      exceptions: ManualBackfillException[];
      totalExistingSessions: number;
      totalExistingRecords: number;
    };
  }> => {
    const response = await api.post('/attendance/staging/existing-matrix', payload);
    return response.data;
  },

  getKbmAssignments: async (): Promise<{
    success: boolean;
    data: {
      tahun_pelajaran: { id: string; tahun: string; tanggal_mulai?: string | null; tanggal_selesai?: string | null } | null;
      semester: { id: string; nama_semester: string } | null;
      default_start_date?: string;
      default_end_date?: string;
      assignments: KbmAssignmentOption[];
    };
  }> => {
    const response = await api.get('/attendance/staging/kbm-assignments');
    return response.data;
  },

  getKbmDates: async (params: {
    kelas_id: string;
    mapel_id: string;
    start_date: string;
    end_date: string;
  }): Promise<{
    success: boolean;
    data: {
      dates: KbmDateCandidate[];
      existing_exceptions?: KbmManualBackfillException[];
      skipped_holidays: number;
      skipped_operational: number;
    };
  }> => {
    const response = await api.get('/attendance/staging/kbm-dates', { params });
    return response.data;
  },

  commitKbmManualBackfill: async (payload: KbmManualBackfillPayload): Promise<{
    success: boolean;
    message: string;
    data: {
      created_sessions: number;
      updated_sessions?: number;
      skipped_sessions: number;
      total_absen_rows: number;
      total_hadir: number;
      total_exceptions: number;
    };
  }> => {
    const response = await api.post('/attendance/staging/kbm-manual-backfill', payload, { timeout: 180000 });
    return response.data;
  },

  getKbmGuruDates: async (params: {
    start_date: string;
    end_date: string;
    guru_id?: string;
  }): Promise<{
    success: boolean;
    data: {
      tahun_pelajaran: { id: string; tahun: string } | null;
      semester: { id: string; nama_semester: string } | null;
      teachers: KbmGuruOption[];
      dates: KbmGuruDateCandidate[];
      skipped_holidays: number;
      skipped_operational: number;
    };
  }> => {
    const response = await api.get('/attendance/staging/kbm-guru-dates', { params });
    return response.data;
  },

  commitKbmGuruBackfill: async (payload: KbmGuruBackfillPayload): Promise<{
    success: boolean;
    message: string;
    data: {
      created_sessions: number;
      reconciled_sessions: number;
      created_absen_guru: number;
      updated_absen_guru?: number;
      skipped_existing: number;
      total_hadir: number;
      total_exceptions: number;
      total_jp_recorded: number;
    };
  }> => {
    const response = await api.post('/attendance/staging/kbm-guru-backfill', payload, { timeout: 180000 });
    return response.data;
  },

  getKbmBackfillProgress: async (params?: {
    start_date?: string;
    end_date?: string;
    mine_only?: boolean;
    leaderboard?: boolean;
  }): Promise<{
    success: boolean;
    data: KbmBackfillProgressResponse;
  }> => {
    const response = await api.get('/attendance/staging/kbm-backfill-progress', { params });
    return response.data;
  },

  getKbmGuruBackfillProgress: async (params?: {
    start_date?: string;
    end_date?: string;
  }): Promise<{
    success: boolean;
    data: KbmGuruBackfillProgressResponse;
  }> => {
    const response = await api.get('/attendance/staging/kbm-guru-backfill-progress', { params });
    return response.data;
  },

  previewManualBackfillRollback: async (
    payload: ManualBackfillRollbackPayload
  ): Promise<{
    success: boolean;
    message: string;
    data: ManualBackfillRollbackPreview;
  }> => {
    const response = await api.post('/attendance/staging/manual-backfill/rollback-preview', payload);
    return response.data;
  },

  executeManualBackfillRollback: async (
    payload: ManualBackfillRollbackPayload
  ): Promise<{
    success: boolean;
    message: string;
    data: ManualBackfillRollbackResult;
  }> => {
    const response = await api.post('/attendance/staging/manual-backfill/rollback', payload, {
      timeout: 120000,
    });
    return response.data;
  },
};

export interface KbmGuruOption {
  guru_id: string;
  nama_guru: string;
  nip: string | null;
  total_slot_per_minggu: number;
  hari_list: string[];
}

export interface KbmGuruSessionItem {
  kelas_id: string;
  kelas_nama: string;
  mapel_id: string;
  mapel_nama: string;
  jam_mulai: string;
  jam_selesai: string;
  jp: number;
  existing_status?: string | null;
}

export interface KbmGuruDateCandidate {
  tanggal: string;
  hari: string;
  total_scheduled_teachers: number;
  total_scheduled_sessions: number;
  total_scheduled_jp: number;
  existing_absen_guru_count: number;
  fully_filled: boolean;
  scheduled_guru_ids: string[];
  guru_session_counts: Record<string, { sessions: number; jp: number }>;
  guru_sessions?: Record<string, KbmGuruSessionItem[]>;
  existing_exceptions?: Array<{ guru_id: string; kelas_id?: string; mapel_id?: string; status: 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN' }>;
}

export interface KbmGuruBackfillException {
  tanggal: string;
  guru_id: string;
  kelas_id?: string;
  mapel_id?: string;
  status: 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN';
  catatan?: string;
}

export interface KbmGuruBackfillPayload {
  dates: string[];
  guru_ids?: string[];
  exceptions: KbmGuruBackfillException[];
  skip_existing?: boolean;
  overwrite_dates?: string[];
}

export interface KbmAssignmentOption {
  key: string;
  kelas_id: string;
  kelas_nama: string;
  tingkat: number;
  mapel_id: string;
  mapel_nama: string;
  guru_id: string | null;
  guru_nama: string | null;
  hari_list: string[];
  total_slot_per_minggu: number;
}

export interface KbmDateCandidate {
  tanggal: string;
  hari: string;
  jam_mulai: string;
  jam_selesai: string;
  jadwal_kbm_id: string;
  has_existing_session: boolean;
  existing_sesi_id?: string | null;
}

export interface KbmManualBackfillException {
  tanggal: string;
  siswa_id: string;
  status: 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN';
  catatan?: string;
}

export interface KbmManualBackfillPayload {
  kelas_id: string;
  mapel_id: string;
  guru_id?: string | null;
  dates: string[];
  exceptions: KbmManualBackfillException[];
  skip_existing?: boolean;
}

export interface ManualBackfillException {
  siswa_id: string;
  nama_siswa?: string;
  nis?: string;
  nama_kelas?: string;
  status: 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPENSASI' | 'TERLAMBAT';
  dates?: string[];
  catatan?: string;
  menit_keterlambatan?: number;
  from_db?: boolean;
}

export interface ManualBackfillPayload {
  file_title?: string;
  dates: string[];
  kelas_ids: string[];
  jenis_kegiatan_mode: 'AUTO_SIKLUS' | 'KETARUNAAN' | 'UPACARA' | 'DUHA' | 'APEL_SORE' | 'ALL_SIKLUS';
  exceptions?: ManualBackfillException[];
  direct_sync?: boolean;
}

export interface ClassStudentOption {
  siswa_id: string;
  siswa_akademik_id: string;
  nis: string;
  nisn: string;
  nama_siswa: string;
  status: string;
}

export interface KbmBackfillAssignmentProgress {
  kelas_id: string;
  kelas_nama: string;
  tingkat: number;
  mapel_id: string;
  mapel_nama: string;
  expected_sessions: number;
  filled_sessions: number;
  live_sessions: number;
  backfill_sessions: number;
  backfill_siswa_sessions: number;
  missing_sessions: number;
  progress_pct: number;
  last_filled_at: string | null;
}

export interface KbmBackfillTeacherProgress {
  guru_id: string;
  nama_guru: string;
  nip: string | null;
  foto?: string | null;
  total_assignments: number;
  expected_sessions: number;
  filled_sessions: number;
  live_sessions: number;
  backfill_sessions: number;
  backfill_siswa_sessions: number;
  missing_sessions: number;
  progress_pct: number;
  status: 'COMPLETE' | 'IN_PROGRESS' | 'NOT_STARTED';
  last_filled_at: string | null;
  assignments: KbmBackfillAssignmentProgress[];
}

export interface KbmBackfillProgressResponse {
  summary: {
    start_date: string;
    end_date: string;
    tahun_pelajaran: string | null;
    semester: string | null;
    total_teachers: number;
    complete_teachers: number;
    in_progress_teachers: number;
    not_started_teachers: number;
    total_assignments: number;
    total_expected_sessions: number;
    total_filled_sessions: number;
    total_live_sessions: number;
    total_backfill_sessions: number;
    total_backfill_siswa_sessions: number;
    overall_progress_pct: number;
  };
  teachers: KbmBackfillTeacherProgress[];
}

export interface KbmGuruBackfillTeacherProgress {
  guru_id: string;
  nama_guru: string;
  nip: string | null;
  expected_days: number;
  filled_days: number;
  missing_days: number;
  expected_sessions: number;
  filled_sessions: number;
  live_sessions: number;
  backfill_sessions: number;
  backfill_siswa_sessions: number;
  missing_sessions: number;
  expected_jp: number;
  filled_jp: number;
  progress_pct: number;
  status: 'COMPLETE' | 'IN_PROGRESS' | 'NOT_STARTED';
  non_hadir: { SAKIT: number; IZIN: number; ALPA: number; DISPEN: number };
  last_filled_at: string | null;
}

export interface KbmGuruBackfillProgressResponse {
  summary: {
    start_date: string;
    end_date: string;
    total_effective_days: number;
    filled_days: number;
    partial_days: number;
    empty_days: number;
    total_teachers: number;
    complete_teachers: number;
    in_progress_teachers: number;
    not_started_teachers: number;
    total_expected_sessions: number;
    total_filled_sessions: number;
    total_live_sessions: number;
    total_backfill_sessions: number;
    total_backfill_siswa_sessions: number;
    overall_progress_pct: number;
    total_expected_jp: number;
    total_filled_jp: number;
    status_breakdown: { HADIR: number; SAKIT: number; IZIN: number; ALPA: number; DISPEN: number };
    last_backfill_at: string | null;
    last_backfill_by: string | null;
  };
  teachers: KbmGuruBackfillTeacherProgress[];
}
