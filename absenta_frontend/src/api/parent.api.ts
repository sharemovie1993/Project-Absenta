import parentAxiosInstance from '../lib/parentAxiosInstance';
import { requestWithFallback } from './apiUtils';

// --- Types ---

export interface ParentProfile {
  id: string;
  nama: string;
  no_hp: string;
}

export interface TodayStatus {
  status: string;
  label: string;
  waktu_masuk: string | null;
  waktu_pulang: string | null;
  color_hint: string;
  is_terlambat?: boolean;
}

export interface AttendanceSummary {
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  terlambat: number;
  dispen: number;
  total_poin: number;
}

export interface StudentDashboardData {
  siswa_id: string;
  nama_siswa: string;
  kelas: string;
  absensi_mode?: string;
  timezone?: string;
  status_kehadiran_hari_ini: TodayStatus;
  ringkasan_kehadiran: AttendanceSummary;
}

export interface DashboardResponse {
  orang_tua: ParentProfile;
  siswa: StudentDashboardData[];
}

export interface AttendanceRecord {
  id: string;
  tanggal: string;
  jenis: string;
  status: string;
  is_terlambat?: boolean;
  waktu_tap: string;
}

export interface AttendanceHistoryResponse {
  data: AttendanceRecord[];
  meta: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

export interface NotificationRecord {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
  data?: any;
}

export interface NotificationListResponse {
  data: NotificationRecord[];
  meta: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

export interface MonthlyRecapResponse {
  nama_siswa: string;
  bulan: string;
  statistik: {
    HADIR: number;
    IZIN: number;
    SAKIT: number;
    ALPA: number;
    TERLAMBAT: number;
    DISPEN: number;
  };
  total_poin: number;
  detail: Array<{
    tanggal: string;
    status: string;
    // ... fields lainnya
  }>;
  rekap_detail?: any[];
  persentase_kehadiran?: number | null;
  mapel_matrix?: any;
}

export interface SemesterRecapMonthItem {
  bulan: string;
  label: string;
  is_future: boolean;
  hadir: number;
  terlambat: number;
  sakit: number;
  izin: number;
  alpa: number;
  dispen: number;
  gerbang_hadir: number;
  pembiasaan_hadir: number;
  kbm_hadir: number;
  kbm_total: number;
  kbm_persentase: number | null;
  persentase_kehadiran: number | null;
}

export interface SemesterRecapMapelItem {
  mapel_id: string;
  nama_mapel: string;
  hadir: number;
  terlambat: number;
  sakit: number;
  izin: number;
  alpa: number;
  total_sesi: number;
  persentase: number;
}

export interface SemesterRecapOption {
  id: string;
  nama_semester: string;
  tahun_pelajaran: string;
  is_active: boolean;
  label: string;
}

export interface SemesterRecapResponse {
  nama_siswa: string;
  semester: {
    id: string;
    nama_semester: string;
    tahun_pelajaran: string;
    is_active: boolean;
    range_label: string;
  };
  available_semesters: SemesterRecapOption[];
  statistik: {
    HADIR: number;
    TERLAMBAT: number;
    SAKIT: number;
    IZIN: number;
    ALPA: number;
    DISPEN: number;
    total_hari_tercatat: number;
    persentase_kehadiran: number | null;
  };
  channel_summary: {
    gerbang: { total_hadir: number; total_terlambat: number };
    pembiasaan: { total_hadir: number; total_alpa: number; total_sesi: number };
    kbm: { hadir_sesi: number; total_sesi: number; persentase: number };
    pkl: { is_active: boolean; total_hadir: number };
  };
  bulanan: SemesterRecapMonthItem[];
  mapel_akumulasi: SemesterRecapMapelItem[];
}

export interface TrackingHarianResponse {
  nama: string;
  tanggal: string;
  kegiatan: Array<{
    waktu: string;
    timestamp?: string;
    jenis_kegiatan: string;
    status: string;
  }>;
  session_presence?: Record<string, boolean>;
}

export interface ParentSchoolPhaseResponse {
  date: string;
  timezone?: string;
  timezone_label?: string;
  day_name: string;
  formatted_date: string;
  primary_phase:
    | 'LIBUR_RESMI'
    | 'RAMADHAN'
    | 'PASCA_ASAS'
    | 'PEKAN_P5'
    | 'UKK'
    | 'UJIAN_SEKOLAH'
    | 'CLASSMEETING'
    | 'MPLS'
    | 'RAPAT_IHT'
    | 'NON_KBM'
    | 'KBM_BLOK'
    | 'WEEKEND'
    | 'NORMAL_KBM';
  title: string;
  subtitle: string;
  date_range: { start: string; end: string } | null;
  is_holiday: boolean;
  is_weekend: boolean;
  is_ramadhan: boolean;
  is_kbm_suspended: boolean;
  kaih_active: boolean;
  kaih_label: string | null;
  secondary_badges: string[];
  student_pkl: {
    is_active: boolean;
    mitra_nama: string | null;
    alamat_dudi: string | null;
  };
  active_rapor_status: {
    tahun_pelajaran: string | null;
    semester: string | null;
    status: 'PUBLISHED' | 'HELD' | 'UNPUBLISHED';
    published_at: string | null;
    hold_reason: string | null;
  };
}

export interface ParentDenahRaporResponse {
  siswa: {
    id: string;
    nama_siswa: string;
    kelas_id: string | null;
    nama_kelas: string | null;
    tingkat: number | null;
  };
  wali_kelas: {
    nama: string;
    no_hp: string;
  };
  has_event_rapor: boolean;
  denah_list: import('../types/spasial.types').DenahSpasial[];
}

// --- API Functions ---

// Generic API Response Wrapper
export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
  meta?: any;
}

// 1. Dashboard
export const getParentDashboard = async () => {
  const { data } = await parentAxiosInstance.get<ApiResponse<DashboardResponse>>('/parent-app/me');
  return data.data;
};

// 1b. Denah Lokasi Pembagian Rapor
export const getStudentDenahRapor = async (siswaId: string) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<ParentDenahRaporResponse>>(
    `/parent-app/siswa/${siswaId}/denah-rapor`
  );
  return data.data;
};

// 2. Attendance History
export const getStudentAttendanceHistory = async (siswaId: string, page = 1, limit = 10, month?: string) => {
  const params: any = { page, limit };
  if (month) params.month = month;
  
  const { data } = await parentAxiosInstance.get<ApiResponse<AttendanceHistoryResponse>>(`/parent-app/siswa/${siswaId}/riwayat-kehadiran`, {
    params
  });
  return data.data;
};

// 3. Notifications
export const getStudentNotifications = async (siswaId: string, page = 1, limit = 10) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<NotificationListResponse>>(`/parent-app/siswa/${siswaId}/notifikasi`, {
    params: { page, limit }
  });
  return data.data; 
};

// 4. Report Absence
export const reportStudentAbsence = async (
  siswaId: string, 
  payload: { status: 'SAKIT' | 'IZIN'; keterangan: string; attachment?: File }
) => {
  if (payload.attachment) {
    const formData = new FormData();
    formData.append('status', payload.status);
    formData.append('keterangan', payload.keterangan);
    formData.append('attachment', payload.attachment);

    const { data } = await parentAxiosInstance.post<ApiResponse<any>>(`/parent-app/siswa/${siswaId}/lapor-absen`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return data;
  }

  const { data } = await parentAxiosInstance.post<ApiResponse<any>>(`/parent-app/siswa/${siswaId}/lapor-absen`, {
    status: payload.status,
    keterangan: payload.keterangan,
  });
  return data;
};

// 5. Rekap & Tracking
export const getStudentMonthlyRecap = async (siswaId: string, bulan: string) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<MonthlyRecapResponse>>(`/parent-app/siswa/${siswaId}/rekap-bulanan`, {
    params: { bulan }
  });
  return data.data;
};

export const getStudentSemesterRecap = async (
  siswaId: string,
  params?: { semester_id?: string; bulan?: string }
) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<SemesterRecapResponse>>(
    `/parent-app/siswa/${siswaId}/rekap-semester`,
    { params }
  );
  return data.data;
};

export const getStudentDailyTracking = async (siswaId: string, tanggal: string) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<TrackingHarianResponse>>(`/parent-app/siswa/${siswaId}/tracking-harian`, {
    params: { tanggal }
  });
  return data.data;
};

export const getStudentSchoolPhase = async (siswaId: string) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<ParentSchoolPhaseResponse>>(
    `/parent-app/siswa/${siswaId}/school-phase`
  );
  return data.data;
};

export interface ParentPoinCatatanItem {
  id: string;
  source_id: string;
  type: 'PRESTASI' | 'PELANGGARAN' | 'CATATAN_BK';
  subtype: 'PEMANGGILAN_ORTU' | 'HOME_VISIT' | 'KASUS_BK' | null;
  tanggal: string;
  judul: string;
  kategori: string;
  keterangan: string | null;
  poin: number;
  poin_abs: number;
  status: string;
  meta: {
    kelas?: string | null;
    tahun_pelajaran?: string | null;
    semester?: string | null;
    tanggal_pertemuan?: string | null;
    waktu_pertemuan?: string | null;
    tempat_pertemuan?: string | null;
    keterangan_pertemuan?: string | null;
    hasil?: string | null;
    prioritas?: string | null;
  };
  created_at: string;
}

export interface ParentPoinCatatanSummary {
  total_poin_prestasi: number;
  total_poin_pelanggaran: number;
  saldo_poin: number;
  jumlah_prestasi: number;
  jumlah_pelanggaran: number;
  jumlah_catatan_bk: number;
  pelanggaran_aktif: number;
}

export interface ParentPoinCatatanResponse {
  summary: ParentPoinCatatanSummary;
  items: ParentPoinCatatanItem[];
}

export const getStudentPoinCatatan = async (siswaId: string) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<ParentPoinCatatanResponse>>(
    `/parent-app/siswa/${siswaId}/poin-catatan`
  );
  return data.data;
};

export type ParentHolisticScope = '1M' | '1S';

export interface ParentHolisticRecommendation {
  tone: 'positive' | 'tip' | 'attention';
  text: string;
  action_tab?: 'kehadiran' | 'catatan' | 'rapor' | 'chat';
  action_label?: string;
}

export interface ParentHolisticSummaryResponse {
  scope: ParentHolisticScope;
  period_label: string;
  overall_tone: 'POSITIVE' | 'STEADY' | 'ATTENTION';
  overall_badge: string;
  overall_summary: string;
  kehadiran: {
    persentase: number | null;
    delta_pct: number | null;
    hadir: number;
    sakit: number;
    izin: number;
    alpa: number;
    terlambat: number;
    sumber: 'KBM' | 'GERBANG';
    status_label: string;
  };
  karakter: {
    poin_prestasi: number;
    poin_pelanggaran: number;
    saldo_poin: number;
    jumlah_prestasi: number;
    jumlah_pelanggaran: number;
    kaih_hari_terisi: number;
    kaih_capaian_pct: number | null;
    kaih_predikat: string | null;
    status_label: string;
  };
  pembelajaran: {
    tugas_total: number;
    tugas_selesai: number;
    tugas_belum: number;
    tugas_pct: number | null;
    rapor_status: 'PUBLISHED' | 'HELD' | 'UNPUBLISHED';
    rapor_avg_nilai: number | null;
    rapor_periode_label: string | null;
    pkl_aktif: boolean;
    pkl_mitra: string | null;
  };
  recommendations: ParentHolisticRecommendation[];
}

export const getStudentHolisticSummary = async (
  siswaId: string,
  scope: ParentHolisticScope = '1M'
) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<ParentHolisticSummaryResponse>>(
    `/parent-app/siswa/${siswaId}/holistic-summary`,
    { params: { scope } }
  );
  return data.data;
};

// 6. Push Notification
export const getVapidPublicKey = async () => {
  const { data } = await parentAxiosInstance.get<{ success: boolean; publicKey: string }>('/parent-app/notifications/push/vapid-public-key');
  return data.publicKey;
};

export const subscribeToPush = async (subscription: PushSubscription, orangTuaId: string) => {
  // Ensure subscription is serialized to JSON to include keys and endpoint
  const subscriptionJson = subscription.toJSON();
  
  const { data } = await parentAxiosInstance.post('/parent-app/notifications/push/subscribe', {
    subscription: subscriptionJson,
    orangTuaId
  });
  return data;
};

// 7. Native Push (FCM)
export const registerParentFcmToken = async (orangTuaId: string, fcmToken: string, platform = 'android', deviceInfo?: any) => {
  const { data } = await parentAxiosInstance.post('/parent-app/notifications/fcm/register', {
    orangTuaId,
    fcmToken,
    platform,
    deviceInfo
  });
  return data;
};

export interface ParentRaporSemesterOption {
  id: string;
  nama_semester: string;
  is_active: boolean;
  kelas_id: string | null;
  publish_status: 'PUBLISHED' | 'HELD' | 'UNPUBLISHED';
  published_at: string | null;
}

export interface ParentRaporYearOption {
  id: string;
  tahun: string;
  is_active: boolean;
  semesters: ParentRaporSemesterOption[];
}

export interface ParentRaporPeriodsResponse {
  active_tahun_pelajaran_id: string | null;
  active_semester_id: string | null;
  years: ParentRaporYearOption[];
}

export interface ParentRaporDetailResponse {
  published: boolean;
  status: 'PUBLISHED' | 'HELD' | 'UNPUBLISHED';
  message?: string;
  published_at?: string | null;
  published_by_name?: string | null;
  allow_pdf_download?: boolean;
  siswa?: any;
  nilai_akademik?: any[];
  ekskul?: Array<{ nama_ekskul: string; predikat: string; keterangan: string }>;
  absensi?: { sakit?: number; izin?: number; alpa?: number };
  catatan_wali?: string;
  keputusan_transisi?: string;
  catatan_kokurikuler?: string;
  tampilkan_kokurikuler?: boolean;
  wali_kelas_nama?: string;
  wali_kelas_nip?: string;
  semester?: { id: string; nama_semester: string; is_active?: boolean; is_genap?: boolean };
  tahun_pelajaran?: { id: string; tahun: string };
  is_genap?: boolean;
  rapor_settings?: any;
  sekolah?: any;
  tenant_info?: any;
}

// 8. Rapor Online & P5
export const getStudentRaporPeriods = async (siswaId: string) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<ParentRaporPeriodsResponse>>(
    `/parent-app/siswa/${siswaId}/rapor-periods`
  );
  return data.data;
};

export const getStudentRapor = async (siswaId: string, tahunPelajaranId: string, semesterId: string) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<ParentRaporDetailResponse>>(`/parent-app/siswa/${siswaId}/rapor`, {
    params: { tahun_pelajaran_id: tahunPelajaranId, semester_id: semesterId }
  });
  return data.data;
};

export const getStudentP5 = async (siswaId: string) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<any>>(`/parent-app/siswa/${siswaId}/p5`);
  return data.data;
};

// 9. Chat Wali Kelas
export const startChatSession = async (guruId: string) => {
  const { data } = await parentAxiosInstance.post<ApiResponse<any>>('/parent-app/chat/session', { guru_id: guruId });
  return data.data;
};

export const getParentChatSessions = async () => {
  const { data } = await parentAxiosInstance.get<ApiResponse<any[]>>('/parent-app/chat/sessions');
  return data.data;
};

export const getParentChatMessages = async (sessionId: string) => {
  const { data } = await parentAxiosInstance.get<ApiResponse<any[]>>(`/parent-app/chat/messages/${sessionId}`);
  return data.data;
};

export const sendParentChatMessage = async (sessionId: string, message: string) => {
  const { data } = await parentAxiosInstance.post<ApiResponse<any>>('/parent-app/chat/message', {
    session_id: sessionId,
    message
  });
  return data.data;
};
