import { requestWithFallback } from './apiUtils';
import { toLocalDate } from '../utils/attendance/time';
export interface TapPayload {
  siswa_id: string;
  arah: 'GERBANG_DATANG' | 'GERBANG_PULANG';
  device_id: string;
  rfid: string;
}

export interface TapResponse {
  success: boolean;
  message: string;
  data?: {
    id: string;
    siswa_id: string;
    arah: string;
    device_id: string;
    rfid: string;
    timestamp: string;
  };
}

export interface GerbangDevice {
  id: string;
  name: string;
  location: string;
  status: 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE';
  last_ping: string;
}

export interface GerbangStats {
  total_taps_today: number;
  total_masuk: number;
  total_keluar: number;
  total_students_target?: number;
  active_devices: number;
  last_activity: string;
}
 
export interface IntegrationStatusData {
  integration_active: boolean;
  active_activity_sessions: Array<{
    id: string;
    jenis_kegiatan: string;
    waktu_mulai: string;
    waktu_selesai: string;
  }>;
  gate_prerequisite_enabled: boolean;
  last_sync: string;
}
export async function bypassLate(payload: { siswa_id: string; note?: string }): Promise<TapResponse> {
  try {
    return requestWithFallback<TapResponse>('post', '/attendance/gerbang/bypass', { data: payload });
  } catch (error) {
    console.error('Error submitting bypass:', error);
    throw error;
  }
}

export async function submitTap(tapData: TapPayload): Promise<TapResponse> {
  try {
    const res = await requestWithFallback<TapResponse>('post', '/attendance/gerbang/tap', { data: tapData });
    
    // Auto-linking: If gate tap response is late (terlambat / status TERLAMBAT), auto-create Kesiswaan Violation
    if (res?.success) {
      const resData = (res as any)?.data;
      const isLate = 
        resData?.is_terlambat === true || 
        resData?.status === 'TERLAMBAT' || 
        resData?.siswa_info?.status === 'TERLAMBAT' ||
        String(res?.message || '').toLowerCase().includes('terlambat');

      if (isLate) {
        try {
          const { kesiswaanApi } = await import('./kesiswaan.api');
          const targetSiswaId = tapData.siswa_id || resData?.siswa_id || resData?.siswa_info?.id;
          if (targetSiswaId) {
            await kesiswaanApi.createPelanggaran({
              siswa_id: targetSiswaId,
              jenis_pelanggaran: 'Terlambat Masuk Sekolah (Gerbang)',
              poin: 5,
              keterangan: 'Terdeteksi otomatis saat tap kartu di gerbang. Memerlukan tindakan pembinaan lapangan.',
              tanggal: new Date().toISOString().split('T')[0],
              status: 'PERLU_PEMBINAAN'
            });
          }
        } catch (e) {
          console.warn('[GATE_AUTO_LINK] Failed to auto-create violation record:', e);
        }
      }
    }

    return res;
  } catch (error) {
    console.error('Error submitting tap:', error);
    throw error;
  }
}
export interface FaceVerifyPayload {
  siswa_id?: string;
  arah: 'GERBANG_DATANG' | 'GERBANG_PULANG';
  image_base64: string;
  embedding?: number[];
}
export async function verifyFaceTap(payload: FaceVerifyPayload): Promise<TapResponse> {
  try {
    return requestWithFallback<TapResponse>('post', '/attendance/gerbang/face-verify', { data: payload });
  } catch (error) {
    console.error('Error verifying face & tap:', error);
    throw error;
  }
}
export interface FaceEnrollPayload {
  siswa_id: string;
  image_base64: string;
  embedding?: number[];
  source?: string;
  embedding_type?: string;
  model_name?: string;
}
export async function enrollFaceTemplate(payload: FaceEnrollPayload): Promise<{ success: boolean; message: string; data?: { siswa_id: string; embedding_type: string } }> {
  try {
    return requestWithFallback<{ success: boolean; message: string; data?: { siswa_id: string; embedding_type: string } }>('post', '/attendance/gerbang/face-enroll', { data: payload });
  } catch (error) {
    console.error('Error enrolling face template:', error);
    throw error;
  }
}
export async function getFaceTemplates(params?: { search?: string; kelas_id?: string; limit?: number; offset?: number }): Promise<{ success: boolean; message: string; data: Array<{ id: string; siswa_id: string; embedding_type: string; model_name?: string; created_at: string; source?: string; Siswa?: { id: string; nama_siswa: string; nis: string; Kelas?: { nama_kelas: string } } }>; pagination?: { total: number; limit: number; offset: number } }> {
  try {
    return requestWithFallback<{ success: boolean; message: string; data: Array<{ id: string; siswa_id: string; embedding_type: string; model_name?: string; created_at: string; source?: string; Siswa?: { id: string; nama_siswa: string; nis: string; Kelas?: { nama_kelas: string } } }>; pagination?: { total: number; limit: number; offset: number } }>('get', '/attendance/gerbang/face-templates', { 
      params,
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  } catch (error) {
    console.error('Error getting face templates:', error);
    throw error;
  }
}
export async function deleteFaceTemplate(id: string): Promise<{ success: boolean; message: string }> {
  try {
    return requestWithFallback<{ success: boolean; message: string }>('delete', `/attendance/gerbang/face-templates/${id}`);
  } catch (error) {
    console.error('Error deleting face template:', error);
    throw error;
  }
}
export async function getGerbangStats(params?: { kelas_id?: string }): Promise<{ success: boolean; message: string; data: GerbangStats }> {
  try {
    return requestWithFallback<{ success: boolean; message: string; data: GerbangStats }>('get', '/attendance/gerbang/stats', { 
      params,
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  } catch (error) {
    console.error('Error getting gerbang stats:', error);
    throw error;
  }
}
export async function getGerbangSessions(params?: { tanggal?: string }): Promise<{ success: boolean; message: string; data: { sessions: any[]; date: string } }> {
  try {
    return requestWithFallback<{ success: boolean; message: string; data: { sessions: any[]; date: string } }>('get', '/attendance/gerbang/sessions', { 
      params,
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  } catch (error) {
    console.error('Error getting gerbang sessions:', error);
    throw error;
  }
}
export async function getIntegrationStatus(): Promise<{ success: boolean; message: string; data: IntegrationStatusData }> {
  try {
    return requestWithFallback<{ success: boolean; message: string; data: IntegrationStatusData }>('get', '/attendance/gerbang/integration/status', {
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  } catch (error) {
    console.error('Error getting integration status:', error);
    throw error;
  }
}
export async function getActivityPrerequisites(siswa_id: string): Promise<{ success: boolean; message: string; data: any }>{
  try {
    return requestWithFallback<{ success: boolean; message: string; data: any }>('get', `/attendance/gerbang/prerequisites/${siswa_id}`, {
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  } catch (error) {
    console.error('Error getting activity prerequisites:', error);
    throw error;
  }
}
export async function getPresentStudents(params?: { kelas_id?: string; limit?: number; offset?: number }): Promise<{ success: boolean; message: string; data: any[] }> {
  try {
    return requestWithFallback<{ success: boolean; message: string; data: any[] }>('get', '/attendance/gerbang/present', { 
      params,
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  } catch (error) {
    console.error('Error getting present students:', error);
    throw error;
  }
}
export async function getStudentStatus(siswa_id: string): Promise<{ success: boolean; message: string; data: any }> {
  try {
    return requestWithFallback<{ success: boolean; message: string; data: any }>('get', `/attendance/gerbang/status/${siswa_id}`, {
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  } catch (error) {
    console.error('Error getting student status:', error);
    throw error;
  }
}
export async function getStudentHistory(
  siswa_id: string,
  params?: { tanggal_mulai?: string; tanggal_selesai?: string; limit?: number; offset?: number }
): Promise<{ success: boolean; message: string; data: any[] }> {
  try {
    return requestWithFallback<{ success: boolean; message: string; data: any[] }>('get', `/attendance/gerbang/history/${siswa_id}`, { 
      params,
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  } catch (error) {
    console.error('Error getting student history:', error);
    throw error;
  }
}

export async function getNotPresentStudents(params?: { tanggal?: string; kelas_id?: string; limit?: number; offset?: number }): Promise<{ success: boolean; message: string; data: any[]; pagination?: any; session_info?: any; filter_info?: any }> {
  try {
    return requestWithFallback<{ success: boolean; message: string; data: any[]; pagination?: any; session_info?: any; filter_info?: any }>('get', '/attendance/gerbang/not-present', { 
      params,
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  } catch (error) {
    console.error('Error getting not-present students:', error);
    throw error;
  }
}

export async function markGateAbsence(payload: { siswa_id: string; status: 'HADIR' | 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN'; catatan?: string }): Promise<{ success: boolean; message: string; data: any }> {
  try {
    return requestWithFallback<{ success: boolean; message: string; data: any }>('post', '/attendance/gerbang/absence', { data: payload });
  } catch (error) {
    console.error('Error marking gate absence:', error);
    throw error;
  }
}

// Rekap endpoints
export async function getRekapBulananSiswa(
  siswa_id: string,
  params: { bulan: string; tahun_pelajaran_id?: string }
): Promise<{ success: boolean; message: string; data: { nama_siswa: string; bulan: string; statistik: any; detail: any[] } }> {
  return requestWithFallback<{ success: boolean; message: string; data: { nama_siswa: string; bulan: string; statistik: any; detail: any[] } }>('get', `/attendance/rekap/siswa/${siswa_id}/bulanan`, { 
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export interface SemesterChannelBucket {
  hadir: number;
  terlambat: number;
  sakit: number;
  izin: number;
  alpa: number;
  total: number;
  persentase: number;
}

export interface RekapSemesterSiswaData {
  semester_nama: string;
  wali_kelas?: { nama_guru: string; nip: string | null } | null;
  kelas_id?: string;
  kelas_nama?: string;
  months: string[];
  summary: {
    hadir: number;
    terlambat: number;
    sakit: number;
    izin: number;
    alpa: number;
    total_hari_efektif: number;
    persentase_kehadiran: number;
  };
  gerbang?: SemesterChannelBucket & {
    by_month: Record<string, SemesterChannelBucket>;
  };
  pembiasaan: SemesterChannelBucket & {
    by_month?: Record<string, SemesterChannelBucket>;
  };
  monthly_breakdown: Array<{
    bulan: string;
    hadir: number;
    terlambat: number;
    sakit: number;
    izin: number;
    alpa: number;
    persentase: number;
  }>;
  subjects: Array<{
    mapel_id: string;
    nama_mapel: string;
    hadir: number;
    terlambat: number;
    sakit: number;
    izin: number;
    alpa: number;
    total: number;
    persentase: number;
    by_month?: Record<string, SemesterChannelBucket>;
  }>;
}

export async function getRekapSemesterSiswa(
  siswa_id: string,
  params?: { tahun_pelajaran_id?: string; semester_id?: string }
): Promise<{ success: boolean; message: string; data: RekapSemesterSiswaData }> {
  return requestWithFallback<{ success: boolean; message: string; data: RekapSemesterSiswaData }>(
    'get',
    `/attendance/rekap/siswa/${siswa_id}/semester`,
    {
      params,
      headers: { 'X-Skip-403-Redirect': 'true' },
    }
  );
}

export async function getRekapBulananSiswaMe(
  params?: { bulan?: string; tahun_pelajaran_id?: string }
): Promise<{ success: boolean; message: string; data: { 
    nama_siswa: string; 
    bulan: string; 
    statistik: any; 
    persentase_kehadiran?: number;
    total_hadir?: number;
    total_izin?: number;
    total_sakit?: number;
    total_alpa?: number;
    total_terlambat?: number;
    total_poin?: number;
    detail: any[]; 
  } }> {
  const safeParams = {
    bulan: params?.bulan || new Date().toISOString().slice(0, 7),
    ...(params?.tahun_pelajaran_id ? { tahun_pelajaran_id: params.tahun_pelajaran_id } : {})
  };
  return requestWithFallback<{ success: boolean; message: string; data: { 
    nama_siswa: string; 
    bulan: string; 
    statistik: any; 
    persentase_kehadiran?: number;
    total_hadir?: number;
    total_izin?: number;
    total_sakit?: number;
    total_alpa?: number;
    total_terlambat?: number;
    total_poin?: number;
    detail: any[]; 
  } }>('get', `/attendance/rekap/siswa/me/bulanan`, {
    params: safeParams,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getRekapBulananKelasMe(
  params: { bulan: string; tahun_pelajaran_id?: string; scope?: 'KELAS' | 'JURUSAN' | 'SEKOLAH' }
): Promise<{ success: boolean; message: string; data: { students: Array<{ id: string; nama: string; nama_kelas?: string; total_poin: number; hadir: number; sakit: number; izin: number; alpa: number; persentase: number }> } }> {
  return requestWithFallback<{ success: boolean; message: string; data: { students: Array<{ id: string; nama: string; nama_kelas?: string; total_poin: number; hadir: number; sakit: number; izin: number; alpa: number; persentase: number }> } }>('get', `/attendance/rekap/kelas/me/bulanan`, { 
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getRekapBulananKelas(
  kelas_id: string,
  params: { bulan: string; tahun_pelajaran_id?: string; jenis_kegiatan?: string }
): Promise<{ success: boolean; message: string; wali_kelas?: { nama_guru: string; nip?: string | null } | null; data: Array<{ siswa_id: string; nama_siswa: string; nis?: string | null; HADIR: number; IZIN: number; SAKIT: number; ALPA: number; TERLAMBAT: number; total_poin?: number; dailyMap?: Record<string, string> }> }> {
  return requestWithFallback<{ success: boolean; message: string; wali_kelas?: { nama_guru: string; nip?: string | null } | null; data: Array<{ siswa_id: string; nama_siswa: string; nis?: string | null; HADIR: number; IZIN: number; SAKIT: number; ALPA: number; TERLAMBAT: number; total_poin?: number; dailyMap?: Record<string, string> }> }>('get', `/attendance/rekap/kelas/${kelas_id}/bulanan`, { 
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getRekapSemesterKelas(
  kelas_id: string,
  params?: { semester_id?: string; tahun_pelajaran_id?: string; jenis_kegiatan?: string }
): Promise<{
  success: boolean;
  semester_id?: string;
  nama_semester?: string;
  tahun_pelajaran?: string;
  wali_kelas?: { nama_guru: string; nip?: string | null } | null;
  data: Array<{
    siswa_id: string;
    nama_siswa: string;
    nis?: string | null;
    HADIR: number;
    IZIN: number;
    SAKIT: number;
    ALPA: number;
    TERLAMBAT: number;
    persentase?: number;
    total_poin?: number;
  }>;
}> {
  return requestWithFallback('get', `/attendance/rekap/kelas/${kelas_id}/semester`, {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' },
  });
}

export interface CohortLineageStage {
  tingkat: number;
  label: string;
  is_current: boolean;
  is_available: boolean;
  kelas_id: string | null;
  nama_kelas: string | null;
  tahun_pelajaran_id: string | null;
  tahun: string | null;
  count: number;
}

export interface CohortLineageResponse {
  success: boolean;
  data: {
    currentClass: { id: string; nama_kelas: string; tingkat: number; jurusan_id?: string | null };
    stages: CohortLineageStage[];
  };
}

export async function getKelasCohortLineage(
  kelas_id: string,
  params?: { tahun_pelajaran_id?: string }
): Promise<CohortLineageResponse> {
  return requestWithFallback<CohortLineageResponse>('get', `/attendance/rekap/kelas/${kelas_id}/lineage`, {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getRekapBulananMapel(
  params: { kelas_id: string; mapel_id: string; bulan: string; tahun_pelajaran_id?: string; unit_pengajaran_id?: string }
): Promise<{
  success: boolean;
  message?: string;
  total_sesi?: number;
  mapel?: { id: string; nama_mapel: string; kode_mapel?: string | null } | null;
  guru_mapel?: { nama_guru: string; nip?: string | null } | null;
  team_pengajar?: Array<{ guru_id: string; nama_guru: string; nip?: string | null; unit_id?: string | null; nama_unit?: string | null }>;
  unit_options?: Array<{ id: string; nama_unit: string; guru_id?: string | null; guru_nama?: string | null }>;
  date_meta?: Record<string, { unit_nama?: string | null; guru_nama?: string | null }>;
  wali_kelas?: { nama_guru: string; nip?: string | null } | null;
  data: Array<{
    siswa_id: string;
    nama_siswa: string;
    nis?: string | null;
    HADIR: number;
    IZIN: number;
    SAKIT: number;
    ALPA: number;
    TERLAMBAT: number;
    total_poin?: number;
    dailyMap?: Record<string, string>;
  }>;
}> {
  return requestWithFallback('get', '/attendance/rekap/mapel/bulanan', {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getRekapSemesterMapel(
  params: { kelas_id: string; mapel_id: string; semester_id?: string; tahun_pelajaran_id?: string; unit_pengajaran_id?: string }
): Promise<{
  success: boolean;
  message?: string;
  semester_id?: string;
  nama_semester?: string;
  total_sesi?: number;
  mapel?: { id: string; nama_mapel: string; kode_mapel?: string | null } | null;
  guru_mapel?: { nama_guru: string; nip?: string | null } | null;
  team_pengajar?: Array<{ guru_id: string; nama_guru: string; nip?: string | null; unit_id?: string | null; nama_unit?: string | null }>;
  unit_options?: Array<{ id: string; nama_unit: string; guru_id?: string | null; guru_nama?: string | null }>;
  wali_kelas?: { nama_guru: string; nip?: string | null } | null;
  data: Array<{
    siswa_id: string;
    nama_siswa: string;
    nis?: string | null;
    HADIR: number;
    IZIN: number;
    SAKIT: number;
    ALPA: number;
    TERLAMBAT: number;
    persentase?: number;
    total_poin?: number;
  }>;
}> {
  return requestWithFallback('get', '/attendance/rekap/mapel/semester', {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getRekapHarianKelas(
  kelas_id: string,
  params: { tanggal: string; tahun_pelajaran_id?: string }
): Promise<{ success: boolean; message: string; data: Array<{ id: string; siswa_id?: string; nama: string; nama_siswa?: string; nis?: string | null; status: string; poin: number }>; meta?: { kelasId: string; tanggal: string; totalSiswa: number; totalHadir: number; totalAbsen: number } }> {
  return requestWithFallback<{ success: boolean; message: string; data: Array<{ id: string; siswa_id?: string; nama: string; nama_siswa?: string; nis?: string | null; status: string; poin: number }>; meta?: { kelasId: string; tanggal: string; totalSiswa: number; totalHadir: number; totalAbsen: number } }>('get', `/attendance/rekap/kelas/${kelas_id}/harian`, {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getRekapHarianSiswa(
  siswa_id: string,
  params: { tanggal: string; tahun_pelajaran_id?: string }
): Promise<{ success: boolean; message: string; data: { nama_siswa: string; tanggal: string; status: string; rincian: any[] } }> {
  return requestWithFallback<{ success: boolean; message: string; data: { nama_siswa: string; tanggal: string; status: string; rincian: any[] } }>('get', `/attendance/rekap/siswa/${siswa_id}/harian`, { 
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getRekapHarianSiswaMe(
  params?: { tanggal?: string; tahun_pelajaran_id?: string }
): Promise<{ success: boolean; message: string; data: { nama_siswa: string; tanggal: string; status: string; rincian: any[] } }> {
  const safeParams = {
    tanggal: params?.tanggal || new Date().toISOString().slice(0, 10),
    ...(params?.tahun_pelajaran_id ? { tahun_pelajaran_id: params.tahun_pelajaran_id } : {})
  };
  return requestWithFallback<{ success: boolean; message: string; data: { nama_siswa: string; tanggal: string; status: string; rincian: any[] } }>('get', `/attendance/rekap/siswa/me/harian`, {
    params: safeParams,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getTrackingHarianSiswa(
  siswa_id: string,
  params: { tanggal: string }
): Promise<{ success: boolean; message: string; data: { nama: string; nis?: string; tanggal: string; status?: string; kegiatan: Array<{ waktu: string; jenis_kegiatan: string; status: string; keterangan?: string | null }> } }>{
  return requestWithFallback<{ success: boolean; message: string; data: { nama: string; nis?: string; tanggal: string; status?: string; kegiatan: Array<{ waktu: string; jenis_kegiatan: string; status: string; keterangan?: string | null }> } }>('get', `/attendance/rekap/siswa/${siswa_id}/tracking`, { 
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}
export async function getStatistikHarian(
  params?: { tanggal?: string; tahun_pelajaran_id?: string } | string
): Promise<{ success: boolean; message: string; data: Array<{ kelas: string; HADIR: number; IZIN: number; SAKIT: number; ALPA: number; TERLAMBAT: number }> }> {
  let p: { tanggal: string; tahun_pelajaran_id?: string };
  const today = toLocalDate();
  if (typeof params === 'string') {
    p = { tanggal: params || today };
  } else if (params && typeof params === 'object') {
    p = { tanggal: params.tanggal || today, tahun_pelajaran_id: params.tahun_pelajaran_id };
  } else {
    p = { tanggal: today };
  }
  return requestWithFallback<{ success: boolean; message: string; data: Array<{ kelas: string; HADIR: number; IZIN: number; SAKIT: number; ALPA: number; TERLAMBAT: number }> }>('get', `/attendance/rekap/statistik/harian`, { 
    params: p,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// Sesi Absensi APIs (MULTI_SESI)
export async function createSesiAbsensi(payload: { kelas_id: string; guru_id?: string; mapel_id?: string; jenis_kegiatan: string; slot_kbm?: number; tanggal: string; waktu_mulai: string; waktu_selesai?: string; tahun_pelajaran_id?: string; sumber_sesi?: string; jadwal_template_id?: string; foto_bukti_url?: string }): Promise<{ success: boolean; message: string; data: any }> {
  const tz = (localStorage.getItem('active_timezone') || 'Asia/Jakarta');
  const offset = ((): string => {
    switch (tz) {
      case 'Asia/Makassar': return '+08:00';
      case 'Asia/Jayapura': return '+09:00';
      default: return '+07:00';
    }
  })();

  const ensureOffset = (s?: string): string | undefined => {
    if (!s) return undefined;
    if (s.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(s)) return s;
    const base = s.length === 16 ? `${s}:00` : (s.length === 19 ? s : `${s}`);
    return `${base}${offset}`;
  };

  const convertDateOnly = (d?: string): string | undefined => {
    if (!d) return undefined;
    return `${d}T00:00:00${offset}`;
  };

  const payloadWithOffset = {
    ...payload,
    tanggal: convertDateOnly(payload.tanggal)!,
    waktu_mulai: ensureOffset(payload.waktu_mulai)!,
    waktu_selesai: ensureOffset(payload.waktu_selesai),
  };

  return requestWithFallback<{ success: boolean; message: string; data: any }>('post', '/attendance/sesi-absensi', { 
    data: payloadWithOffset,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function updateSesiAbsensi(id: string, payload: { kelas_id?: string; guru_id?: string; mapel_id?: string; jenis_kegiatan?: string; slot_kbm?: number; tanggal?: string; waktu_mulai?: string; waktu_selesai?: string; tahun_pelajaran_id?: string }): Promise<{ success: boolean; message: string; data: any }>{
  const tz = (localStorage.getItem('active_timezone') || 'Asia/Jakarta');
  const offset = ((): string => {
    switch (tz) {
      case 'Asia/Makassar': return '+08:00';
      case 'Asia/Jayapura': return '+09:00';
      default: return '+07:00';
    }
  })();

  const ensureOffset = (s?: string): string | undefined => {
    if (!s) return undefined;
    if (s.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(s)) return s;
    const base = s.length === 16 ? `${s}:00` : (s.length === 19 ? s : `${s}`);
    return `${base}${offset}`;
  };

  const convertDateOnly = (d?: string): string | undefined => {
    if (!d) return undefined;
    return `${d}T00:00:00${offset}`;
  };

  const payloadWithOffset: any = { ...payload };
  if (payload.tanggal) payloadWithOffset.tanggal = convertDateOnly(payload.tanggal);
  if (payload.waktu_mulai) payloadWithOffset.waktu_mulai = ensureOffset(payload.waktu_mulai);
  if (payload.waktu_selesai) payloadWithOffset.waktu_selesai = ensureOffset(payload.waktu_selesai);

  return requestWithFallback<{ success: boolean; message: string; data: any }>('put', `/attendance/sesi-absensi/${id}`, { data: payloadWithOffset });
}

export async function updateSesiStatus(id: string, status: 'DRAFT' | 'BERLANGSUNG' | 'SELESAI'): Promise<{ success: boolean; message: string; data: any }> {
  return requestWithFallback<{ success: boolean; message: string; data: any }>('patch', `/attendance/sesi-absensi/${id}/status`, { data: { status } });
}

export async function getSesiAbsensiList(params?: { 
  tanggal?: string; 
  kelas_id?: string; 
  guru_id?: string;
  tahun_pelajaran_id?: string;
  semester_id?: string;
  jenis_kegiatan?: string; 
  slot_kbm?: number; 
  status?: string;
  status_filter?: 'READY_UNOPENED' | 'LIVE' | 'OVERDUE' | 'FINISHED' | 'UPCOMING' | string;
  include_scheduled?: boolean;
  summary?: boolean;
  journals?: boolean;
  limit?: number;
  page?: number;
}): Promise<{ success: boolean; message: string; data: any }> {
  return requestWithFallback<{ success: boolean; message: string; data: any }>('get', '/attendance/sesi-absensi', { 
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function deleteSesiAbsensi(id: string): Promise<{ success: boolean; message: string; data: any }> {
  return requestWithFallback<{ success: boolean; message: string; data: any }>('delete', `/attendance/sesi-absensi/${id}`);
}

export async function notifySessionCreated(payload: { sesi_id: string; channel: 'WA' | 'PUSH'; guru_id: string; message?: string }): Promise<{ success: boolean; message: string }> {
  return requestWithFallback<{ success: boolean; message: string }>('post', '/attendance/notify/session-created', { data: payload });
}

export async function isPetugasActiveForKelas(kelas_id: string): Promise<{ success: boolean; message: string; data: { active: boolean; managed_kelas_names?: string } }> {
  return requestWithFallback<{ success: boolean; message: string; data: { active: boolean; managed_kelas_names?: string } }>('get', `/attendance/sesi-absensi/petugas/check`, { 
    params: { kelas_id },
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function isPetugasActive(): Promise<{ success: boolean; message: string; data: { active: boolean; managed_kelas_names?: string } }> {
  return requestWithFallback<{ success: boolean; message: string; data: { active: boolean; managed_kelas_names?: string } }>('get', `/attendance/sesi-absensi/petugas/check`, {
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function updateAbsenGuru(
  sesi_id: string,
  guru_id: string,
  payload: { status?: 'HADIR' | 'ALPA'; catatan?: string }
): Promise<{ success: boolean; message: string; data: any }> {
  return requestWithFallback<{ success: boolean; message: string; data: any }>('patch', `/attendance/sesi-absensi/${sesi_id}/absen-guru/${guru_id}`, { data: payload });
}

export async function tapSiswaKeSesi(
  sesi_id: string,
  payload: { siswa_id: string; status?: 'HADIR' | 'TERLAMBAT' | 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN'; catatan?: string; rfid?: string }
): Promise<{ success: boolean; message: string; data: any }> {
  const res = await requestWithFallback<{ success: boolean; message: string; data: any }>('post', `/attendance/sesi-absensi/${sesi_id}/tap-siswa`, { data: payload });

  // Auto-linking: If scan result is TERLAMBAT, automatically create a Kesiswaan Violation entry (+5 Poin)
  if (res?.success && (res?.data?.status === 'TERLAMBAT' || payload.status === 'TERLAMBAT')) {
    try {
      const { kesiswaanApi } = await import('./kesiswaan.api');
      await kesiswaanApi.createPelanggaran({
        siswa_id: payload.siswa_id || res.data?.siswa_id,
        jenis_pelanggaran: 'Terlambat Masuk Sekolah (Gerbang)',
        poin: 5,
        keterangan: 'Terdeteksi otomatis saat tap kartu di gerbang. Memerlukan tindakan pembinaan lapangan.',
        tanggal: new Date().toISOString().split('T')[0],
        status: 'PERLU_PEMBINAAN'
      });
    } catch {
      // Non-blocking fallback if violation already exists or network glitch
    }
  }

  return res;
}

export async function getPresensiTerpaduSesi(
  sesi_id: string
): Promise<{ success: boolean; message: string; data: Array<{ id: string; siswa_id: string; status: string; waktu_tap: string; Siswa?: { id: string; nama_siswa: string; nis: string } }> }>{
  return requestWithFallback<{ success: boolean; message: string; data: Array<{ id: string; siswa_id: string; status: string; waktu_tap: string; Siswa?: { id: string; nama_siswa: string; nis: string } }> }>('get', `/attendance/sesi-absensi/${sesi_id}/presensi-terpadu`, {
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// Unified alias for backward compatibility across all legacy views
export const getSesiAbsenSiswa = getPresensiTerpaduSesi;

export async function getAttendanceFeed(params?: { tanggal?: string; kelas_id?: string; guru_id?: string; siswa_id?: string }): Promise<{ success: boolean; message: string; data: any[] }> {
  return requestWithFallback<{ success: boolean; message: string; data: any[] }>('get', '/attendance/notify/feed', { 
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getSesiSummary(sesi_id: string): Promise<{ success: boolean; message: string; data: { HADIR: number; TERLAMBAT: number; IZIN: number; SAKIT: number; ALPA: number; DISPEN: number } }> {
  return requestWithFallback<{ success: boolean; message: string; data: { HADIR: number; TERLAMBAT: number; IZIN: number; SAKIT: number; ALPA: number; DISPEN: number } }>('get', `/attendance/sesi-absensi/${sesi_id}/summary`, {
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function upsertProgresMateri(sesi_id: string, payload: { judul_materi: string; deskripsi?: string; pencapaian_persen: number; kendala?: string }): Promise<{ success: boolean; message: string; data: any }> {
  return requestWithFallback<{ success: boolean; message: string; data: any }>('post', `/attendance/sesi-absensi/${sesi_id}/progres-materi`, { 
    data: payload,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function generateSesiFromTemplate(params?: { tanggal?: string; kelas_id?: string }): Promise<{ success: boolean; message: string }> {
  return requestWithFallback<{ success: boolean; message: string }>('post', '/attendance/sesi-absensi/generate-from-template', {
    data: params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getRekapBulananGuruMe(
  params: { bulan: string; tahun_pelajaran_id?: string }
): Promise<{ success: boolean; message: string; data: { 
    nama_guru: string; 
    bulan: string; 
    statistik: any; 
    persentase_kehadiran?: number;
    total_poin?: number;
    detail: any[]; 
  } }> {
  return requestWithFallback<{ success: boolean; message: string; data: { 
    nama_guru: string; 
    bulan: string; 
    statistik: any; 
    persentase_kehadiran?: number;
    total_poin?: number;
    detail: any[]; 
  } }>('get', `/attendance/rekap/guru/me/bulanan`, {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function getTrackingHarianGuruMe(
  params: { tanggal: string }
): Promise<{ success: boolean; message: string; data: {
    guru_id: string;
    nama_guru: string;
    tanggal: string;
    status: string;
    kegiatan: Array<{
      waktu: string;
      timestamp?: string;
      jenis_kegiatan: string;
      status: string;
      keterangan?: string;
    }>;
  } }> {
  return requestWithFallback('get', `/attendance/rekap/guru/me/tracking`, {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export interface LeaderboardGuruOptions {
  timeframe?: 'today' | 'this_week' | 'this_month' | 'semester' | 'all';
  startDate?: string;
  endDate?: string;
  tahun_pelajaran_id?: string;
  semester_id?: string;
}

export interface LeaderboardGuruItem {
  id: string;
  nama: string;
  nip?: string;
  foto?: string | null;
  jenis_ptk?: string;
  points: number;
  score: number;
  kbm_count: number;
  kbm_total: number;
  kbm_tepat: number;
  kbm_telat: number;
  kbm_izin: number;
  kbm_alpa: number;
  kbm_rate: number;
  jurnal_count: number;
  jurnal_rate: number;
  gerbang_count: number;
  gerbang_total: number;
  gerbang_rate: number;
  hadir_count: number;
  status_keaktifan: 'AKTIF' | 'BELUM_HADIR' | 'BELUM_ADA_SESI';
}

export async function getLeaderboardGuru(
  limit: number = 50,
  jenisPtk: string = 'PENDIDIK',
  options?: LeaderboardGuruOptions
): Promise<{
  success: boolean;
  message: string;
  data: LeaderboardGuruItem[];
}> {
  return requestWithFallback('get', `/attendance/rekap/guru/leaderboard`, {
    params: {
      limit,
      jenis_ptk: jenisPtk,
      timeframe: options?.timeframe || 'this_month',
      startDate: options?.startDate,
      endDate: options?.endDate,
      tahun_pelajaran_id: options?.tahun_pelajaran_id,
      semester_id: options?.semester_id,
    },
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export async function sendKbmReminderApi(
  sesiId: string, 
  payload: { 
    method: 'GATEWAY' | 'PERSONAL_LINK'; 
    senderRole?: string; 
    senderName?: string; 
  }
): Promise<{
  success: boolean;
  sesi_id: string;
  method: string;
  reminder_meta: any;
  personal_wa_link?: string;
  message_text?: string;
}> {
  return requestWithFallback('post', `/attendance/sesi-absensi/${sesiId}/send-reminder`, {
    data: payload
  });
}

export async function getTeacherLocatorApi(params?: {
  q?: string;
  tanggal?: string;
}): Promise<{
  success: boolean;
  data: Array<{
    guru_id: string;
    nama_guru: string;
    nip: string | null;
    foto_url: string | null;
    no_hp: string | null;
    status_posisi: 'SEDANG_MENGAJAR' | 'BELUM_BUKA_KELAS' | 'STANDBY' | 'IZIN_SAKIT';
    status_label: string;
    current_session: {
      id?: string;
      kelas_id?: string;
      kelas_nama?: string;
      mapel_id?: string;
      mapel_nama?: string;
      jam_mulai?: string;
      jam_selesai?: string;
      status?: string;
      is_live?: boolean;
      foto_kegiatan?: string | null;
    } | null;
    today_timeline: Array<{
      id: string;
      kelas_id: string;
      kelas_nama: string;
      mapel_id: string;
      mapel_nama: string;
      jam_mulai: string;
      jam_selesai: string;
      status: string;
      is_live: boolean;
      is_ready: boolean;
      is_overdue: boolean;
      is_finished: boolean;
    }>;
    izin_today?: {
      jenis: string;
      catatan?: string | null;
    } | null;
  }>;
}> {
  return requestWithFallback('get', `/attendance/sesi-absensi/teacher-locator`, {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// ── Security Audit Logs & Guest Access API ──────────────────────────────────

export interface SchoolDayCheckResponse {
  success: boolean;
  isAuditMode: boolean;
  isWorkingDay: boolean;
  reason: string;
}

export interface GuestAccessPayload {
  nama_tamu: string;
  instansi_tamu?: string;
  keperluan_tamu: string;
  kontak_tamu?: string;
  arah: 'MASUK' | 'KELUAR';
  catatan?: string;
  tipe_orang?: 'SISWA' | 'GURU' | 'TAMU' | 'ALUMNI' | 'ORANG_TUA' | string;
  siswa_id?: string | null;
  guru_id?: string | null;
  kelas_snapshot?: string | null;
  kategori_buku?: 'UMUM' | 'KHUSUS';
  jabatan_tamu?: string | null;
  pejabat_dituju?: string | null;
  nomor_surat_tugas?: string | null;
  pesan_kesan?: string | null;
  titik_pencatat?: 'GERBANG' | 'TATA_USAHA' | string;
}

export interface LogAksesItem {
  id: string;
  tenant_id: string;
  tanggal: string;
  tipe_orang: 'SISWA' | 'GURU' | 'TAMU' | 'ALUMNI' | 'ORANG_TUA' | string;
  siswa_id?: string | null;
  guru_id?: string | null;
  nama_snapshot?: string | null;
  kelas_snapshot?: string | null;
  nama_tamu?: string | null;
  instansi_tamu?: string | null;
  keperluan_tamu?: string | null;
  kontak_tamu?: string | null;
  arah: 'MASUK' | 'KELUAR';
  waktu_akses: string;
  metode_verifikasi?: string | null;
  token_input?: string | null;
  alasan_non_sekolah?: string | null;
  catatan?: string | null;
  kategori_buku?: 'UMUM' | 'KHUSUS' | string;
  jabatan_tamu?: string | null;
  pejabat_dituju?: string | null;
  nomor_surat_tugas?: string | null;
  pesan_kesan?: string | null;
  titik_pencatat?: 'GERBANG' | 'TATA_USAHA' | string;
  created_at: string;
}

export interface SecurityLogFilters {
  startDate?: string;
  endDate?: string;
  tipe_orang?: 'SISWA' | 'GURU' | 'TAMU' | 'ALUMNI' | 'ORANG_TUA' | 'SEMUA' | string;
  arah?: 'MASUK' | 'KELUAR' | 'SEMUA' | string;
  kategori_buku?: 'UMUM' | 'KHUSUS' | 'SEMUA' | string;
  titik_pencatat?: 'GERBANG' | 'TATA_USAHA' | 'SEMUA' | string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface SecurityLogResponse {
  success: boolean;
  data: LogAksesItem[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    has_more: boolean;
  };
}

export interface SecurityLogStatsResponse {
  success: boolean;
  data: {
    total: number;
    siswa: number;
    guru: number;
    tamu: number;
    masuk: number;
    keluar: number;
    umum?: number;
    khusus?: number;
    periode: {
      start: string;
      end: string;
    };
  };
}

export async function checkSchoolDay(date?: string): Promise<SchoolDayCheckResponse> {
  return requestWithFallback<SchoolDayCheckResponse>('get', '/attendance/gerbang/school-day-check', {
    params: date ? { date } : undefined,
  });
}

export async function recordGuestAccess(payload: GuestAccessPayload): Promise<any> {
  return requestWithFallback('post', '/attendance/gerbang/log-akses/tamu', {
    data: payload,
  });
}

export async function getSecurityLogs(params?: SecurityLogFilters): Promise<SecurityLogResponse> {
  return requestWithFallback<SecurityLogResponse>('get', '/attendance/gerbang/log-akses', {
    params,
  });
}

export async function getSecurityLogStats(params?: { startDate?: string; endDate?: string }): Promise<SecurityLogStatsResponse> {
  return requestWithFallback<SecurityLogStatsResponse>('get', '/attendance/gerbang/log-akses/stats', {
    params,
  });
}

export async function updateSecurityLog(id: string, payload: Partial<GuestAccessPayload>): Promise<any> {
  return requestWithFallback('put', `/attendance/gerbang/log-akses/${id}`, {
    data: payload,
  });
}

export async function deleteSecurityLog(id: string): Promise<any> {
  return requestWithFallback('delete', `/attendance/gerbang/log-akses/${id}`);
}

export type KbmAnomalyType = 'MASS_ALPA' | 'EMPTY_STUDENT_LOG' | 'CROSS_CHECK_CONFLICT';
export type KbmAnomalyScope = '7d' | '14d' | '30d' | 'semester' | 'year' | 'custom';

export interface KbmAttendanceAnomalyItem {
  sesi_id: string;
  tanggal: string;
  local_date: string;
  waktu_mulai: string | null;
  slot_kbm: number | null;
  kelas_id: string;
  kelas_nama: string;
  mapel_id: string | null;
  mapel_label: string;
  guru_id: string | null;
  guru_nama: string;
  anomaly_type: KbmAnomalyType;
  total_siswa: number;
  hadir_siswa: number;
  alpa_siswa: number;
  izin_sakit_dispen_siswa: number;
  alpa_pct: number;
  same_day_gate_hadir: number;
  same_day_other_kbm_hadir: number;
  same_day_present_pct: number;
  reason_short: string;
  reason_detail: string;
}

export interface KbmAttendanceAnomalySummary {
  total: number;
  mass_alpa: number;
  empty_student_log: number;
  cross_check_conflict: number;
  days_back: number;
  scope?: KbmAnomalyScope;
  period_label?: string;
}

export interface KbmAttendanceAnomalyResponse {
  success: boolean;
  data: {
    summary: KbmAttendanceAnomalySummary;
    items: KbmAttendanceAnomalyItem[];
  };
}

export async function getKbmAttendanceAnomaliesApi(params?: {
  guru_id?: string;
  kelas_id?: string;
  scope?: KbmAnomalyScope;
  semester_id?: string;
  tahun_pelajaran_id?: string;
  days_back?: number;
  limit?: number;
  mine_only?: boolean;
}): Promise<KbmAttendanceAnomalyResponse> {
  return requestWithFallback<KbmAttendanceAnomalyResponse>(
    'get',
    '/attendance/sesi-absensi/anomalies',
    {
      params,
      headers: { 'X-Skip-403-Redirect': 'true' },
    }
  );
}




