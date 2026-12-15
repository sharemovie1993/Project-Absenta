import api, { resolvePublicApiBaseUrl } from '../lib/axiosInstance';
import { useAuthStore } from '../store/authStore';
import type { CpPrefixTier } from '../utils/print/rapor/raporShared';

export type { CpPrefixTier };

export type TeamTeachingSlotField = 'sumatif_1' | 'sumatif_2' | 'sumatif_3' | 'sumatif_4' | 'sumatif_5' | 'sumatif_6';

export interface TeamTeachingSlotInfo {
  unit_id: string;
  nama_unit: string;
  guru_id: string;
  nama_guru: string;
  foto_guru?: string | null;
  is_mine: boolean;
}

export interface TeamTeachingContext {
  is_team_teaching: boolean;
  is_full_access: boolean;
  current_guru_id: string | null;
  active_slots?: TeamTeachingSlotField[];
  editable_slots: TeamTeachingSlotField[];
  units: Array<{
    id: string;
    nama_unit: string;
    guru_id: string;
    nama_guru: string;
    foto_guru?: string | null;
    slot_field: TeamTeachingSlotField | null;
    is_mine: boolean;
  }>;
  slot_map: Record<TeamTeachingSlotField, TeamTeachingSlotInfo | null>;
  kelas_info?: {
    id: string;
    nama_kelas: string;
    tingkat: number;
    jurusan_id: string | null;
    kode_jurusan: string | null;
    nama_jurusan: string | null;
  } | null;
  jurusan_context?: {
    id: string;
    kode: string | null;
    nama: string | null;
    program_keahlian_nama: string | null;
  } | null;
}

const getAuthToken = () => {
  try {
    const fromStore = useAuthStore.getState().token;
    if (fromStore) return fromStore;
    const directToken = localStorage.getItem('access_token') || sessionStorage.getItem('access_token');
    if (directToken) return directToken;
    const rawStorage = localStorage.getItem('auth-storage') || sessionStorage.getItem('auth-storage');
    if (rawStorage) {
      const parsed = JSON.parse(rawStorage);
      if (parsed?.state?.token) return parsed.state.token;
    }
    return '';
  } catch {
    return localStorage.getItem('access_token') || sessionStorage.getItem('access_token') || '';
  }
};

const getPdfBaseUrl = () => {
  // resolvePublicApiBaseUrl() returns the base without trailing slash, e.g. http://localhost:3004/api
  return resolvePublicApiBaseUrl();
};

export const raporApi = {
  // === NILAI ===
  getNilai: async (params?: { siswa_id?: string; mapel_id?: string; tahun_pelajaran_id?: string; semester_id?: string; jenis_nilai_id?: string; kelas_id?: string }) => {
    const response = await api.get('/rapor/nilai', { params });
    return response.data;
  },
  getNilas: async (params?: { siswa_id?: string; mapel_id?: string; tahun_pelajaran_id?: string; semester_id?: string; jenis_nilai_id?: string; kelas_id?: string }) => {
    const response = await api.get('/rapor/nilai', { params });
    return response.data;
  },
  upsertNilai: async (data: { siswa_id: string; mapel_id: string; tahun_pelajaran_id: string; semester_id: string; jenis_nilai_id: string; nilai: number; catatan_deskripsi?: string | null; sesi_absensi_id?: string | null }) => {
    const response = await api.post('/rapor/nilai', data);
    return response.data;
  },
  upsertBulkNilai: async (data: { mapel_id: string; tahun_pelajaran_id: string; semester_id: string; jenis_nilai_id: string; sesi_absensi_id?: string | null; scores: Array<{ siswa_id: string; nilai: number; catatan_deskripsi?: string | null }> }) => {
    const response = await api.post('/rapor/nilai/bulk', data);
    return response.data;
  },
  upsertBatchSumatifNilai: async (data: { kelas_id?: string; mapel_id: string; tahun_pelajaran_id: string; semester_id: string; remedial_reason?: string | null; scores: Array<{ siswa_id: string; sumatif_1?: number | null; sumatif_2?: number | null; sumatif_3?: number | null; sumatif_4?: number | null; sumatif_5?: number | null; sumatif_6?: number | null; nilai_akhir_sumatif?: number | null; capaian_kompetensi?: string | null }> }) => {
    const response = await api.post('/rapor/nilai/sumatif-batch', data);
    return response.data;
  },
  getExportEraporKemendikbudUrl: (params: { kelas_id: string; mapel_id: string; tahun_pelajaran_id: string; semester_id: string }) => {
    const query = new URLSearchParams(params).toString();
    return `${api.defaults.baseURL}/rapor/nilai/export-erapor-kemendikbud?${query}`;
  },
  exportEraporKemendikbudBlob: async (params: { kelas_id: string; mapel_id: string; tahun_pelajaran_id: string; semester_id: string }) => {
    const response = await api.get('/rapor/nilai/export-erapor-kemendikbud', {
      params,
      responseType: 'blob'
    });
    return response.data;
  },
  saveSumatifMassal: async (data: any) => {
    const response = await api.post('/rapor/nilai/sumatif-batch', data);
    return response.data;
  },
  saveNilaiBulk: async (data: any) => {
    const response = await api.post('/rapor/nilai/bulk', data);
    return response.data;
  },
  importExcel: async (formData: FormData) => {
    const response = await api.post('/rapor/nilai/import', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },
  getKategoriNilai: async () => {
    const response = await api.get('/rapor/nilai/jenis');
    return response.data;
  },
  getTeacherProgress: async (params?: { tahun_pelajaran_id?: string; semester_id?: string }) => {
    const response = await api.get('/rapor/nilai/progress', { params });
    return response.data;
  },
  getTeamTeachingContext: async (params: { kelas_id: string; mapel_id: string; tahun_pelajaran_id: string; semester_id: string; jurusan_id?: string }) => {
    const response = await api.get('/rapor/nilai/team-teaching-context', { params });
    return response.data;
  },
  getEditPolicy: async (params: { tahun_pelajaran_id: string; semester_id?: string; kelas_id?: string; mapel_id?: string }) => {
    const response = await api.get('/rapor/nilai/edit-policy', { params });
    return response.data as {
      success: boolean;
      data: NilaiEditPolicy;
    };
  },
  getChangeLogs: async (params: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; mapel_id?: string; siswa_id?: string; limit?: number }) => {
    const response = await api.get('/rapor/nilai/change-logs', { params });
    return response.data as {
      success: boolean;
      data: NilaiChangeLogItem[];
    };
  },
  getSubjectKkm: async (params: { mapel_id: string; kelas_id?: string; tingkat?: number }) => {
    const response = await api.get('/rapor/nilai/kkm', { params });
    return response.data as {
      success: boolean;
      data: { mapel_id: string; tingkat: number | null; kkm: number; source: 'KKMP' | 'GLOBAL' | 'DEFAULT' };
    };
  },
  upsertSubjectKkm: async (payload: { mapel_id: string; kelas_id?: string; tingkat?: number; kkm_nilai: number }) => {
    const response = await api.put('/rapor/nilai/kkm', payload);
    return response.data as {
      success: boolean;
      data: { mapel_id: string; tingkat: number; kkm: number };
    };
  },
  getMonitoringProgressGuru: async (params?: { tahun_pelajaran_id?: string; semester_id?: string; exclude_non_kbm?: boolean }) => {
    const response = await api.get('/rapor/nilai/monitoring/guru', { params });
    return response.data;
  },
  getRaporBroadcastConfig: async (params?: { tahun_pelajaran_id?: string; semester_id?: string }) => {
    const response = await api.get('/rapor/nilai/monitoring/broadcast-config', { params });
    return response.data;
  },
  saveRaporBroadcastConfig: async (payload: {
    isEnabled?: boolean;
    groupJid?: string;
    groupSubject?: string;
    scheduleTimes?: string[];
    tokenTtlDays?: number;
    customOpening?: string;
    excludeNonKbm?: boolean;
    regenerateToken?: boolean;
    tahun_pelajaran_id?: string;
    semester_id?: string;
  }) => {
    const response = await api.put('/rapor/nilai/monitoring/broadcast-config', payload);
    return response.data;
  },
  sendRaporBroadcastNow: async (payload?: {
    groupJid?: string;
    groupSubject?: string;
    tahun_pelajaran_id?: string;
    semester_id?: string;
  }) => {
    const response = await api.post('/rapor/nilai/monitoring/broadcast-send', payload || {});
    return response.data;
  },
  getClassSubjectProgress: async (kelasId: string, params?: { tahun_pelajaran_id?: string; semester_id?: string }) => {
    const response = await api.get(`/rapor/nilai/monitoring/kelas/${kelasId}`, { params });
    return response.data;
  },
  getRadarRemedial: async (params?: {
    tahun_pelajaran_id?: string;
    semester_id?: string;
    kelas_id?: string;
    mapel_id?: string;
    guru_id?: string;
    role_mode?: string;
    kkm?: number | string;
  }) => {
    const response = await api.get('/rapor/nilai/radar-remedial', { params });
    return response.data;
  },
  getMatrixLintasSemester: async (params: {
    siswa_id: string;
    kkm?: number | string;
  }) => {
    const response = await api.get('/rapor/nilai/matrix-lintas-semester', { params });
    return response.data;
  },
  submitRemedialSingle: async (data: {
    siswa_id: string;
    kelas_id: string;
    mapel_id: string;
    tahun_pelajaran_id: string;
    semester_id: string;
    sumatif_1?: number | null;
    sumatif_2?: number | null;
    sumatif_3?: number | null;
    sumatif_4?: number | null;
    sumatif_akhir?: number | null;
    nilai_rapor_final?: number | null;
    nilai_remedial?: number | null;
    catatan_remedial?: string;
  }) => {
    const response = await api.post('/rapor/nilai/radar-remedial/submit', data);
    return response.data;
  },
  downloadTemplateBlob: async (params: { kelas_id: string; mapel_id: string; jenis_nilai_id?: string; mode?: string }) => {

    const response = await api.get('/rapor/nilai/import/template', {
      params,
      responseType: 'blob'
    });
    return response;
  },
  getJenisPenilaian: async () => {
    const response = await api.get('/rapor/nilai/jenis');
    return response.data;
  },
  createJenisPenilaian: async (data: { nama: string; kode: string; bobot: number; is_active?: boolean }) => {
    const response = await api.post('/rapor/nilai/jenis', data);
    return response.data;
  },
  updateJenisPenilaian: async (id: string, data: any) => {
    const response = await api.put(`/rapor/nilai/jenis/${id}`, data);
    return response.data;
  },
  deleteJenisPenilaian: async (id: string) => {
    const response = await api.delete(`/rapor/nilai/jenis/${id}`);
    return response.data;
  },
  getTemplateExcelUrl: (params: { kelas_id: string; mapel_id: string; jenis_nilai_id: string }) => {
    const query = new URLSearchParams(params).toString();
    return `${api.defaults.baseURL}/rapor/nilai/import/template?${query}`;
  },
  getExportEraforUrl: (params: { kelas_id: string; mapel_id: string; tahun_pelajaran_id: string; semester_id: string; jenis_nilai_id: string }) => {
    const query = new URLSearchParams(params).toString();
    return `${api.defaults.baseURL}/rapor/nilai/export-erafor?${query}`;
  },
  importNilaiExcel: async (formData: FormData) => {
    const response = await api.post('/rapor/nilai/import', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },

  // === RAPOR SUMMARY & LEGER ===
  upsertRaporSummary: async (data: {
    siswa_id: string;
    kelas_id: string;
    tahun_pelajaran_id: string;
    semester_id: string;
    sakit?: number;
    izin?: number;
    alpa?: number;
    catatan_wali?: string | null;
    keputusan_transisi?: string | null;
    catatan_kokurikuler?: string | null;
  }) => {
    const response = await api.post('/rapor', data);
    return response.data;
  },
  getRaporDetail: async (params: { siswa_id: string; tahun_pelajaran_id: string; semester_id: string }) => {
    const response = await api.get('/rapor/detail', { params });
    return response.data;
  },
  getParentPublishStatus: async (params: { kelas_id: string; tahun_pelajaran_id: string; semester_id: string }) => {
    const response = await api.get('/rapor/parent-publish', { params });
    return response.data;
  },
  updateParentPublishStatus: async (data: {
    kelas_id: string;
    tahun_pelajaran_id: string;
    semester_id: string;
    is_published?: boolean;
    toggle_hold_siswa_id?: string;
    hold?: boolean;
    hold_reason?: string | null;
    allow_pdf_download?: boolean;
  }) => {
    const response = await api.put('/rapor/parent-publish', data);
    return response.data;
  },
  getLeger: async (params: { kelas_id: string; tahun_pelajaran_id: string; semester_id: string }) => {
    const response = await api.get('/rapor/leger', { params });
    return response.data;
  },
  getLegerExportUrl: (params: { kelas_id: string; tahun_pelajaran_id: string; semester_id: string }) => {
    const query = new URLSearchParams(params).toString();
    return `${api.defaults.baseURL}/rapor/leger/export?${query}`;
  },
  exportLegerBlob: async (params: { kelas_id: string; tahun_pelajaran_id: string; semester_id: string }) => {
    const response = await api.get('/rapor/leger/export', {
      params,
      responseType: 'blob',
    });
    return response;
  },
  getTranskripNilai: async (siswa_id: string) => {
    const response = await api.get('/rapor/transkrip', { params: { siswa_id } });
    return response.data;
  },

  // === UKK & SKL ===
  getUkk: async (params?: {
    siswa_id?: string;
    query?: string;
    jurusan_id?: string;
    kelas_id?: string;
    tahun_pelajaran_id?: string;
    tahun_ajaran?: string;
  }) => {
    const response = await api.get('/rapor/ukk', { params });
    return response.data;
  },
  upsertUkk: async (data: any) => {
    const response = await api.post('/rapor/ukk', data);
    return response.data;
  },
  deleteUkk: async (id: string) => {
    const response = await api.delete(`/rapor/ukk/${id}`);
    return response.data;
  },
  // === UKK Settings, Jadwal & Ploting, Berita Acara (Aware Filter Tahun Ajaran) ===
  getUkkSettings: async (jurusanId?: string, tahunAjaran?: string) => {
    const params: Record<string, string> = {};
    if (jurusanId) params.jurusan_id = jurusanId;
    if (tahunAjaran) params.tahun_ajaran = tahunAjaran;
    const response = await api.get('/rapor/ukk/settings', { params });
    return response.data;
  },
  /** Rekap semua tahun ajaran yang pernah disimpan untuk satu jurusan */
  getAllUkkSettingsSummary: async (jurusanId: string) => {
    const response = await api.get('/rapor/ukk/settings/all', {
      params: { jurusan_id: jurusanId },
    });
    return response.data;
  },
  /** Mengambil master katalog SKKNI dari Server Lisensi Cloud */
  getCloudSkkniKatalog: async (params?: { search?: string; rumpun?: string }) => {
    const response = await api.get('/rapor/ukk/skkni-cloud/katalog', { params });
    return response.data;
  },
  /** Mengambil daftar rumpun kategori kejuruan dari Server Lisensi Cloud */
  getCloudSkkniRumpun: async () => {
    const response = await api.get('/rapor/ukk/skkni-cloud/rumpun');
    return response.data;
  },
  saveUkkSettings: async (jurusanId: string, data: any, tahunAjaran?: string) => {
    const response = await api.post('/rapor/ukk/settings', {
      jurusan_id: jurusanId,
      data,
      tahun_ajaran: tahunAjaran || data?.tahun_ajaran,
    });
    return response.data;
  },
  getUkkJadwal: async (jurusanId?: string, tahunAjaran?: string) => {
    const params: Record<string, string> = {};
    if (jurusanId) params.jurusan_id = jurusanId;
    if (tahunAjaran) params.tahun_ajaran = tahunAjaran;
    const response = await api.get('/rapor/ukk/jadwal', { params });
    return response.data;
  },
  saveUkkJadwal: async (jurusanId: string, sessions: any[], tahunAjaran?: string) => {
    const response = await api.post('/rapor/ukk/jadwal', {
      jurusan_id: jurusanId,
      sessions,
      tahun_ajaran: tahunAjaran,
    });
    return response.data;
  },
  getUkkBeritaAcara: async (jurusanId?: string, tahunAjaran?: string) => {
    const params: Record<string, string> = {};
    if (jurusanId) params.jurusan_id = jurusanId;
    if (tahunAjaran) params.tahun_ajaran = tahunAjaran;
    const response = await api.get('/rapor/ukk/berita-acara', { params });
    return response.data;
  },
  saveUkkBeritaAcara: async (jurusanId: string, records: any[], tahunAjaran?: string) => {
    const response = await api.post('/rapor/ukk/berita-acara', {
      jurusan_id: jurusanId,
      records,
      tahun_ajaran: tahunAjaran,
    });
    return response.data;
  },
  getUkkRab: async (jurusanId?: string, tahunAjaran?: string) => {
    const params: Record<string, string> = {};
    if (jurusanId) params.jurusan_id = jurusanId;
    if (tahunAjaran) params.tahun_ajaran = tahunAjaran;
    const response = await api.get('/rapor/ukk/rab', { params });
    return response.data;
  },
  saveUkkRab: async (jurusanId: string, rabData: any, tahunAjaran?: string) => {
    const response = await api.post('/rapor/ukk/rab', {
      jurusan_id: jurusanId,
      rab_data: rabData,
      tahun_ajaran: tahunAjaran,
    });
    return response.data;
  },
  getSkl: async (params?: { siswa_id?: string; query?: string }) => {
    const response = await api.get('/rapor/skl', { params });
    return response.data;
  },
  upsertSkl: async (data: any) => {
    const response = await api.post('/rapor/skl', data);
    return response.data;
  },
  deleteSkl: async (id: string) => {
    const response = await api.delete(`/rapor/skl/${id}`);
    return response.data;
  },

  // === P5 ===
  getP5Projek: async (params?: { tahun_pelajaran_id?: string; semester_id?: string }) => {
    const response = await api.get('/rapor/p5/projek', { params });
    return response.data;
  },
  createP5Projek: async (data: any) => {
    const response = await api.post('/rapor/p5/projek', data);
    return response.data;
  },
  updateP5Projek: async (id: string, data: any) => {
    const response = await api.put(`/rapor/p5/projek/${id}`, data);
    return response.data;
  },
  deleteP5Projek: async (id: string) => {
    const response = await api.delete(`/rapor/p5/projek/${id}`);
    return response.data;
  },
  getP5Nilai: async (params?: { projek_id?: string; siswa_id?: string; dimensi?: string }) => {
    const response = await api.get('/rapor/p5/nilai', { params });
    return response.data;
  },
  upsertP5Nilai: async (data: any) => {
    const response = await api.post('/rapor/p5/nilai', data);
    return response.data;
  },
  upsertBulkP5Nilai: async (data: any) => {
    const response = await api.post('/rapor/p5/nilai/bulk', data);
    return response.data;
  },
  upsertMatrixP5Nilai: async (data: {
    projek_id: string;
    grades: Array<{
      siswa_id: string;
      dimensi: string;
      sub_elemen: string;
      kualifikasi: string;
      catatan_proses?: string | null;
    }>;
  }) => {
    const response = await api.post('/rapor/p5/nilai/matrix', data);
    return response.data;
  },

  // === P5 FASILITATOR TIM ===
  getMyP5Projects: async (params?: { tahun_pelajaran_id?: string; semester_id?: string }) => {
    const response = await api.get('/rapor/p5/projek/my-projects', { params });
    return response.data;
  },
  getP5Fasilitator: async (projekId: string) => {
    const response = await api.get(`/rapor/p5/projek/${projekId}/fasilitator`);
    return response.data;
  },
  upsertP5Fasilitator: async (projekId: string, data: { guru_id: string; kelas_ids: string[] }) => {
    const response = await api.post(`/rapor/p5/projek/${projekId}/fasilitator`, data);
    return response.data;
  },
  removeP5Fasilitator: async (projekId: string, guruId: string) => {
    const response = await api.delete(`/rapor/p5/projek/${projekId}/fasilitator/${guruId}`);
    return response.data;
  },

  // === PDF DOWNLOAD URL GENERATORS ===
  getPdfRaporUrl: (siswaId: string, tahunPelajaranId: string, semesterId: string) => {
    const token = getAuthToken();
    const base = getPdfBaseUrl();
    return `${base}/reporting/pdf/rapor/${siswaId}?tahun_pelajaran_id=${tahunPelajaranId}&semester_id=${semesterId}&token=${encodeURIComponent(token)}`;
  },
  getPdfCoverUrl: (siswaId: string) => {
    const token = getAuthToken();
    const base = getPdfBaseUrl();
    return `${base}/reporting/pdf/cover/${siswaId}?token=${encodeURIComponent(token)}`;
  },
  getPdfBiodataUrl: (siswaId: string) => {
    const token = getAuthToken();
    const base = getPdfBaseUrl();
    return `${base}/reporting/pdf/biodata/${siswaId}?token=${encodeURIComponent(token)}`;
  },
  getPdfRaporSumatifUrl: (siswaId: string, tahunPelajaranId: string, semesterId: string) => {
    const token = getAuthToken();
    const base = getPdfBaseUrl();
    return `${base}/reporting/pdf/rapor-sumatif/${siswaId}?tahun_pelajaran_id=${tahunPelajaranId}&semester_id=${semesterId}&token=${encodeURIComponent(token)}`;
  },
  getPdfLegerUrl: (kelasId: string, tahunPelajaranId: string, semesterId: string) => {
    const token = getAuthToken();
    const base = getPdfBaseUrl();
    return `${base}/reporting/pdf/leger/${kelasId}?tahun_pelajaran_id=${tahunPelajaranId}&semester_id=${semesterId}&token=${encodeURIComponent(token)}`;
  },
  getPdfP5Url: (siswaId: string, tahunPelajaranId: string, semesterId: string) => {
    const token = getAuthToken();
    const base = getPdfBaseUrl();
    return `${base}/reporting/pdf/p5/${siswaId}?tahun_pelajaran_id=${tahunPelajaranId}&semester_id=${semesterId}&token=${encodeURIComponent(token)}`;
  },
  getPdfSklUrl: (siswaId: string) => {
    const token = getAuthToken();
    const base = getPdfBaseUrl();
    return `${base}/reporting/pdf/skl/${siswaId}?token=${encodeURIComponent(token)}`;
  },
  getPdfUkkUrl: (siswaId: string) => {
    const token = getAuthToken();
    const base = getPdfBaseUrl();
    return `${base}/reporting/pdf/ukk/${siswaId}?token=${encodeURIComponent(token)}`;
  },
  getPdfPklUrl: (siswaPklId: string) => {
    const token = getAuthToken();
    const base = getPdfBaseUrl();
    return `${base}/reporting/pdf/pkl/${siswaPklId}?token=${encodeURIComponent(token)}`;
  },

  // === AUTHENTICATED PDF BLOB DOWNLOADERS (ANTI-UNAUTHORIZED) ===
  getPdfRaporBlob: async (siswaId: string, tahunPelajaranId: string, semesterId: string) => {
    return api.get(`/reporting/pdf/rapor/${siswaId}`, {
      params: { tahun_pelajaran_id: tahunPelajaranId, semester_id: semesterId },
      responseType: 'blob',
    });
  },
  getPdfCoverBlob: async (siswaId: string) => {
    return api.get(`/reporting/pdf/cover/${siswaId}`, {
      responseType: 'blob',
    });
  },
  getPdfBiodataBlob: async (siswaId: string) => {
    return api.get(`/reporting/pdf/biodata/${siswaId}`, {
      responseType: 'blob',
    });
  },
  getPdfRaporSumatifBlob: async (siswaId: string, tahunPelajaranId: string, semesterId: string) => {
    return api.get(`/reporting/pdf/rapor-sumatif/${siswaId}`, {
      params: { tahun_pelajaran_id: tahunPelajaranId, semester_id: semesterId },
      responseType: 'blob',
    });
  },
  getPdfLegerBlob: async (kelasId: string, tahunPelajaranId: string, semesterId: string) => {
    return api.get(`/reporting/pdf/leger/${kelasId}`, {
      params: { tahun_pelajaran_id: tahunPelajaranId, semester_id: semesterId },
      responseType: 'blob',
    });
  },
  getPdfP5Blob: async (siswaId: string, tahunPelajaranId: string, semesterId: string) => {
    return api.get(`/reporting/pdf/p5/${siswaId}`, {
      params: { tahun_pelajaran_id: tahunPelajaranId, semester_id: semesterId },
      responseType: 'blob',
    });
  },
  getPdfSklBlob: async (siswaId: string) => {
    return api.get(`/reporting/pdf/skl/${siswaId}`, {
      responseType: 'blob',
    });
  },
  getPdfUkkBlob: async (siswaId: string) => {
    return api.get(`/reporting/pdf/ukk/${siswaId}`, {
      responseType: 'blob',
    });
  },
  getPdfPklBlob: async (siswaPklId: string) => {
    return api.get(`/reporting/pdf/pkl/${siswaPklId}`, {
      responseType: 'blob',
    });
  },
  // === RAPOR SETTINGS & REFERENSI PERSURATAN ===
  getSettingsSummary: async () => {
    const response = await api.get('/rapor/settings/summary');
    return response.data;
  },
  getRaporSettings: async (params?: { tahun_pelajaran_id?: string; semester_id?: string }) => {
    const response = await api.get('/rapor/settings', { params });
    return response.data;
  },
  updateRaporSettings: async (data: Partial<RaporSettings>) => {
    const response = await api.put('/rapor/settings', data);
    return response.data;
  },

  // === FINALISASI MODUL (TUNTAS & KUNCI) & READINESS CETAK RAPOR ===
  getPrintReadiness: async (params: {
    kelas_id: string;
    tahun_pelajaran_id: string;
    semester_id: string;
  }): Promise<{ success: boolean; data: ClassPrintReadinessResult }> => {
    const response = await api.get('/rapor/readiness', { params });
    return response.data;
  },
  getModuleFinalizationStatus: async (params: {
    module_key: RaporModuleKey;
    scope_key: string;
    tahun_pelajaran_id: string;
    semester_id: string;
  }): Promise<{ success: boolean; data: ModuleFinalizationStatus }> => {
    const response = await api.get('/rapor/finalization/status', { params });
    return response.data;
  },
  setModuleFinalizationLock: async (data: {
    module_key: RaporModuleKey;
    scope_key: string;
    tahun_pelajaran_id: string;
    semester_id: string;
    is_locked: boolean;
    kelas_id?: string | null;
    mapel_id?: string | null;
    jenis_kegiatan_id?: string | null;
    note?: string | null;
    force_by_kurikulum?: boolean;
    force_soft_lock?: boolean;
    unlock_reason?: string | null;
  }) => {
    const response = await api.post('/rapor/finalization/lock', data);
    return response.data;
  },
  bulkLockClassFinalization: async (data: {
    kelas_id: string;
    tahun_pelajaran_id: string;
    semester_id: string;
    note?: string;
  }): Promise<{ success: boolean; data: ClassPrintReadinessResult; message?: string }> => {
    const response = await api.post('/rapor/finalization/bulk-lock', data);
    return response.data;
  },
  getSchoolClassReadinessSummary: async (params: {
    tahun_pelajaran_id: string;
    semester_id: string;
  }): Promise<{
    success: boolean;
    data: {
      meta: { total_kelas: number; clear_count: number; pending_count: number; percentage: number };
      classes: Array<{
        kelas_id: string;
        nama_kelas: string;
        tingkat: number | null;
        jurusan_nama: string | null;
        wali_kelas: { guru_id: string; nama_guru: string; no_hp: string | null } | null;
        is_ready_to_print: boolean;
        is_historical_archive: boolean;
        gates_ok: number;
        gates_total: number;
        pending_gates: Array<{
          key: string;
          label: string;
          detail?: string;
          pending_items: Array<{ id: string; label: string; detail?: string }>;
        }>;
      }>;
    };
  }> => {
    const response = await api.get('/rapor/readiness/school', { params });
    return response.data;
  },
  getSchoolEskulProgressSummary: async (params: {
    tahun_pelajaran_id: string;
    semester_id: string;
  }): Promise<{
    success: boolean;
    data: {
      meta: { total_eskul: number; completed_count: number; locked_count: number; pending_count: number };
      eskuls: Array<{
        jenis_kegiatan_id: string;
        nama_eskul: string;
        pembina_list: Array<{ nama_guru: string; no_hp: string | null }>;
        total_anggota: number;
        graded_count: number;
        percentage: number;
        is_completed: boolean;
        is_locked: boolean;
        locked_at: string | null;
        locked_by_name: string | null;
      }>;
    };
  }> => {
    const response = await api.get('/rapor/eskul/school-progress', { params });
    return response.data;
  },

  // === RAPOR STAGING HUB (GOOGLE SHEET INTEGRATOR) ===
  scanGoogleDriveFolder: async (urls: string[]) => {
    const response = await api.post('/rapor/staging/scan-folder', { urls }, { timeout: 180000 }); // 3 menit
    return response.data;
  },
  fetchAndStageGoogleSheets: async (
    urls: string[],
    classMappings?: Record<string, string>
  ) => {
    const response = await api.post(
      '/rapor/staging/fetch',
      { urls, class_mappings: classMappings },
      { timeout: 600000 }
    ); // 10 menit untuk dataset banyak kelas
    return response.data;
  },
  getStagedSheets: async (params?: { tahunPelajaran?: string; semester?: string; kelas?: string }) => {
    const response = await api.get('/rapor/staging', { params });
    return response.data;
  },
  getStagedSheetDetail: async (id: string) => {
    const response = await api.get(`/rapor/staging/${id}`);
    return response.data;
  },
  checkPreSyncReadiness: async (id: string) => {
    const response = await api.get(`/rapor/staging/${id}/pre-sync`, { timeout: 60000 });
    return response.data;
  },
  checkBulkPreSyncReadiness: async (ids: string[]) => {
    const response = await api.post('/rapor/staging/pre-sync-batch', { ids }, { timeout: 120000 });
    return response.data;
  },
  syncStagingToRapor: async (
    id: string,
    options?: {
      autoProvisionStudents?: boolean;
      customMapelMapping?: Record<string, string>;
      sumberNilaiRapor?: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';
      customKelasId?: string;
    }
  ) => {
    const response = await api.post(`/rapor/staging/${id}/sync`, options || {}, { timeout: 300000 }); // 5 menit
    return response.data;
  },
  bulkSyncStagedSheets: async (
    ids: string[],
    options?: {
      autoProvisionStudents?: boolean;
      sumberNilaiRapor?: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';
      customMapelMappings?: Record<string, Record<string, string>>;
    }
  ) => {
    const response = await api.post('/rapor/staging/sync-batch', { ids, ...(options || {}) }, { timeout: 300000 });
    return response.data;
  },
  repairMisplacedMapel: async (ids: string[], apply: boolean) => {
    const response = await api.post('/rapor/staging/repair-mapel', { ids, apply }, { timeout: 120000 });
    return response.data;
  },
  rollbackStagedSheets: async (ids: string[], apply: boolean, deleteOrphanStudents = true) => {
    const response = await api.post(
      '/rapor/staging/rollback-batch',
      { ids, apply, deleteOrphanStudents },
      { timeout: 180000 }
    );
    return response.data;
  },
  deleteStagedSheet: async (id: string) => {
    const response = await api.delete(`/rapor/staging/${id}`);
    return response.data;
  },
  bulkDeleteStagedSheets: async (ids: string[]) => {
    const response = await api.post('/rapor/staging/bulk-delete', { ids });
    return response.data;
  },
  previewMasterBackfill: async (url: string) => {
    const response = await api.post('/rapor/staging/backfill-master/preview', { url }, { timeout: 60000 });
    return response.data;
  },
  executeMasterBackfill: async (payload: ExecuteMasterBackfillPayload) => {
    const response = await api.post('/rapor/staging/backfill-master/execute', payload, { timeout: 120000 });
    return response.data;
  },

  // === NILAI EKSTRAKURIKULER RAPOR ===
  getEskulOptions: async () => {
    const response = await api.get('/rapor/eskul/options');
    return response.data;
  },
  getEskulMatrix: async (params: {
    jenis_kegiatan_id: string;
    tahun_pelajaran_id: string;
    semester_id: string;
    kelas_id?: string;
  }) => {
    const response = await api.get('/rapor/eskul/matrix', { params });
    return response.data;
  },
  upsertMatrixNilaiEskul: async (data: {
    jenis_kegiatan_id: string;
    tahun_pelajaran_id: string;
    semester_id: string;
    grades: Array<{
      siswa_id: string;
      predikat: 'A' | 'B' | 'C' | 'D';
      keterangan?: string | null;
    }>;
  }) => {
    const response = await api.post('/rapor/eskul/matrix', data);
    return response.data;
  },
  getEskulWaliOverview: async (params: {
    kelas_id: string;
    tahun_pelajaran_id: string;
    semester_id: string;
  }) => {
    const response = await api.get('/rapor/eskul/wali-overview', { params });
    return response.data;
  },
};

export interface PreSyncCandidateClass {
  id: string;
  nama_kelas: string;
  jurusanNama?: string | null;
  jurusanKode?: string | null;
}

export interface PreSyncAcademicSlot {
  raw: string;
  isReady: boolean;
  matchedName: string | null;
  id: string | null;
  jurusanNama?: string | null;
  jurusanKode?: string | null;
  candidateClasses?: PreSyncCandidateClass[];
  parentTahunPelajaran?: string | null;
  tahunPelajaranId?: string | null;
  reason?: string | null;
}

export interface PreSyncStudentItem {
  nis: string;
  nama: string;
  nisn?: string;
}

export interface PreSyncSubjectItem {
  raw: string;
  matchedName: string;
  matchedId?: string;
}

export interface MasterMapelOption {
  id: string;
  nama_mapel: string;
  kode_mapel?: string | null;
}

export interface RaporPreSyncReport {
  stagingId: string;
  namaKelas: string;
  tahunPelajaranNama: string;
  semester: string;
  academicSlots: {
    tahunPelajaran: PreSyncAcademicSlot;
    semester: PreSyncAcademicSlot;
    kelas: PreSyncAcademicSlot;
  };
  studentSlots: {
    totalInSheet: number;
    matchedCount: number;
    unmatchedCount: number;
    matched: PreSyncStudentItem[];
    unmatched: PreSyncStudentItem[];
  };
  subjectSlots: {
    totalInSheet: number;
    matchedCount: number;
    unmatchedCount: number;
    matched: PreSyncSubjectItem[];
    unmatched: string[];
  };
  allTenantSubjects: MasterMapelOption[];
  suggestedMapping?: Record<string, string>;
  canSync: boolean;
  sumberNilaiRapor?: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';
  provisionTargetStatus?: 'AKTIF' | 'LULUS' | 'TIDAK_AKTIF' | 'PINDAH';
  readinessStatus: 'BLOCKED_ACADEMIC' | 'NEED_STUDENT_PROVISION' | 'READY_TO_SYNC';
}

export interface RaporBulkPreSyncSheetItem {
  stagingId: string;
  namaKelas: string;
  tahunPelajaranNama: string;
  semester: string;
  academicSlots: {
    tahunPelajaran: PreSyncAcademicSlot;
    semester: PreSyncAcademicSlot;
    kelas: PreSyncAcademicSlot;
  };
  studentSummary: {
    totalInSheet: number;
    matchedCount: number;
    unmatchedCount: number;
    matched?: Array<
      PreSyncStudentItem & {
        matchedBy?: 'NIS' | 'NISN' | 'NAMA';
        masterNis?: string | null;
        masterStatus?: string | null;
      }
    >;
    unmatched?: PreSyncStudentItem[];
  };
  subjectSlots: {
    totalInSheet: number;
    matchedCount: number;
    unmatchedCount: number;
    matched: PreSyncSubjectItem[];
    unmatched: string[];
  };
  suggestedMapping: Record<string, string>;
  provisionTargetStatus?: 'AKTIF' | 'LULUS' | 'TIDAK_AKTIF' | 'PINDAH';
  canSync: boolean;
  blockingReasons: string[];
}

export interface RaporBulkPreSyncReport {
  totalSheets: number;
  readySheetsCount: number;
  blockedSheetsCount: number;
  totalUnmappedSubjects: number;
  totalUnmatchedStudents: number;
  allTenantSubjects: MasterMapelOption[];
  sheets: RaporBulkPreSyncSheetItem[];
}

export interface RaporBulkSyncResponseData {
  success: boolean;
  syncedCount: number;
  failedCount: number;
  totalNilaiSynced: number;
  totalRaporSynced: number;
  autoProvisionedCount: number;
  autoProvisionedUsersCount?: number;
  totalUnmappedSubjects?: number;
  unmappedBySheet?: Array<{
    id: string;
    namaKelas: string;
    unmappedSubjects: string[];
  }>;
  totalUnmappedStudents?: number;
  unmappedStudentsBySheet?: Array<{
    id: string;
    namaKelas: string;
    unmappedStudents: string[];
  }>;
  durationMs?: number;
}

export interface RaporStagingRollbackReport {
  apply: boolean;
  rolledBackSheetsCount: number;
  skippedSheetsCount: number;
  totalNilai: number;
  totalRapor: number;
  totalSiswaAkademik: number;
  totalOrphanStudents: number;
  deletedOrphanStudentsCount: number;
  orphanStudents: Array<{ id: string; nama: string; nis: string; status: string }>;
  sheets: Array<{
    stagingId: string;
    namaKelas: string;
    tahunPelajaran: string;
    semester: string;
    status: 'OK' | 'SKIPPED';
    reason?: string;
    nilaiCount: number;
    raporCount: number;
    siswaAkademikCount: number;
  }>;
}

export interface RaporStagingItem {
  id: string;
  file_title: string;
  source_url: string;
  tahun_pelajaran_nama: string;
  semester: string;
  nama_kelas: string;
  wali_kelas_nama: string | null;
  jurusan_nama: string | null;
  total_siswa: number;
  total_mapel: number;
  status: 'READY' | 'SYNCED' | 'ERROR';
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
  sync_logs?: {
    totalNilaiSynced?: number;
    totalRaporSynced?: number;
    unmappedStudents?: string[];
    unmappedSubjects?: string[];
    sumberNilaiRapor?: string;
    syncedAt?: string;
    detectedSubjects?: string[];
    matchedMaster?: {
      tp?: string | null;
      semester?: string | null;
      kelas?: string | null;
    };
    rolledBackAt?: string;
    rolledBackBy?: string | null;
    lastRollbackSummary?: {
      nilaiCount?: number;
      raporCount?: number;
      siswaAkademikCount?: number;
    };
    rollbackHistory?: Array<{
      rolledBackAt: string;
      rolledBackBy?: string | null;
      nilaiCount?: number;
      raporCount?: number;
      siswaAkademikCount?: number;
    }>;
  };
}

export interface RaporStagingDetail extends RaporStagingItem {
  metadata_json: {
    sekolah: string;
    fase: string;
    kelas: string;
    semester: string;
    tahunPelajaran: string;
    programKeahlian: string;
    konsentrasiKeahlian: string;
    walas: string;
    nipWalas: string;
  };
  sumatif_sheet_data: Array<{
    no: number;
    nis: string;
    nisn: string;
    nama: string;
    jk?: string;
    scores: Record<string, {
      sumatif_1?: number | null;
      sumatif_2?: number | null;
      sumatif_3?: number | null;
      sumatif_4?: number | null;
      rata_rata?: number | null;
      nilai_akhir?: number | null;
    }>;
  }>;
  cp_sheet_data: Array<{
    no: number;
    nis: string;
    nisn: string;
    nama: string;
    mapelGrades?: Record<string, {
      nilai_rapor: number | null;
      capaian_kompetensi: string;
    }>;
    scores?: Record<string, any>;
    kehadiran?: {
      sakit: number;
      izin: number;
      alpa: number;
    };
    absensi?: {
      sakit: number;
      izin: number;
      alpa: number;
    };
    catatanWali?: string;
    catatanWalas?: string;
    keputusanTransisi?: string;
    ekskul?: Array<{ nama: string; predikat: string; keterangan: string }>;
  }>;
}

export interface RaporSettingSummaryRow {
  tahun_pelajaran_id: string;
  tahun_ajaran: string;
  is_active: boolean;
  is_configured: boolean;
  tempat_terbit?: string;
  tanggal_rapor_ganjil?: string;
  tanggal_rapor_genap?: string;
  tanggal_p5_ganjil?: string;
  tanggal_p5_genap?: string;
  tanggal_pts_ganjil?: string;
  tanggal_pts_genap?: string;
  tanggal_pleno_genap?: string;
  tanggal_kelulusan?: string;
  kepsek_nama?: string;
  kepsek_nip?: string;
  kepsek_status?: 'DEFINITIF' | 'PLT';
  ukuran_kertas?: 'A4' | 'F4';
  tampilkan_kop?: boolean;
  tampilkan_qr?: boolean;
  tampilkan_kokurikuler?: boolean;
  mode_cetak_rapor?: 'CP_ONLY' | 'SUMATIF_AND_CP' | 'SUMATIF_ONLY';
  sumber_nilai_rapor?: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';
  require_module_lock_for_print?: boolean;
  allow_remedial_window?: boolean;
  remedial_window_start?: string;
  remedial_window_end?: string;
  remedial_only_incomplete?: boolean;
  remedial_max_score_cap?: number | null;
  cp_prefix_config?: CpPrefixTier[] | null;
}

export interface NilaiEditPolicy {
  can_edit: boolean;
  mode: 'ACTIVE_SEMESTER' | 'REMEDIAL_WINDOW' | 'ARCHIVED_SEMESTER' | 'ARCHIVED_TP';
  reason: string;
  tahun_pelajaran_id: string;
  tahun_ajaran: string;
  semester_id: string | null;
  nama_semester: string | null;
  allow_remedial_window: boolean;
  remedial_window_start: string | null;
  remedial_window_end: string | null;
  remedial_only_incomplete: boolean;
  remedial_max_score_cap: number | null;
  kkm?: number;
}

export interface NilaiChangeLogItem {
  id: string;
  siswa_id: string;
  nama_siswa: string;
  nis: string;
  mapel_id: string;
  nama_mapel: string;
  kelas_id: string | null;
  nama_kelas: string;
  komponen: string;
  nilai_lama: string | null;
  nilai_baru: string | null;
  jenis_perubahan: 'REGULER' | 'REMEDIAL_PASCA_SEMESTER' | 'REVISI_PASCA_KUNCI' | string;
  alasan: string | null;
  changed_by_name: string;
  changed_by_role: string;
  created_at: string;
}

export interface RaporSettings {
  tahun_pelajaran_id?: string | null;
  semester_id?: string | null;
  tempat_terbit: string;
  // Specific to current selected semester:
  tanggal_rapor?: string;
  tanggal_rapor_p5?: string;
  tanggal_rapor_pts?: string;
  tanggal_pleno?: string;

  // Explicit Ganjil & Genap:
  ganjil_semester_id?: string | null;
  genap_semester_id?: string | null;
  tanggal_rapor_ganjil?: string;
  tanggal_p5_ganjil?: string;
  tanggal_pts_ganjil?: string;
  tanggal_rapor_genap?: string;
  tanggal_p5_genap?: string;
  tanggal_pts_genap?: string;
  tanggal_pleno_genap?: string;
  tanggal_kelulusan?: string;

  kepsek_status: 'DEFINITIF' | 'PLT';
  kepsek_nama: string;
  kepsek_nip: string;
  ukuran_kertas: 'A4' | 'F4';
  tampilkan_kop: boolean;
  tampilkan_qr: boolean;
  tampilkan_kokurikuler?: boolean;
  aktifkan_sumatif_arsip?: boolean;
  mode_cetak_rapor?: 'CP_ONLY' | 'SUMATIF_AND_CP' | 'SUMATIF_ONLY';
  sumber_nilai_rapor?: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';
  require_module_lock_for_print?: boolean;
  allow_remedial_window?: boolean;
  remedial_window_start?: string;
  remedial_window_end?: string;
  remedial_only_incomplete?: boolean;
  remedial_max_score_cap?: number | null;
  cp_prefix_config?: CpPrefixTier[] | null;
}

export interface NilaiEditPolicy {
  can_edit: boolean;
  mode: 'ACTIVE_SEMESTER' | 'REMEDIAL_WINDOW' | 'ARCHIVED_SEMESTER' | 'ARCHIVED_TP';
  reason: string;
  tahun_pelajaran_id: string;
  tahun_ajaran: string;
  semester_id: string | null;
  nama_semester: string | null;
  allow_remedial_window: boolean;
  remedial_window_start: string | null;
  remedial_window_end: string | null;
  remedial_only_incomplete: boolean;
  remedial_max_score_cap: number | null;
  kkm?: number;
}

export interface NilaiChangeLogItem {
  id: string;
  siswa_id: string;
  nama_siswa: string;
  nis: string;
  mapel_id: string;
  nama_mapel: string;
  kelas_id: string | null;
  nama_kelas: string;
  komponen: string;
  nilai_lama: string | null;
  nilai_baru: string | null;
  jenis_perubahan: 'REGULER' | 'REMEDIAL_PASCA_SEMESTER' | 'REVISI_PASCA_KUNCI' | string;
  alasan: string | null;
  changed_by_name: string;
  changed_by_role: string;
  created_at: string;
}

export interface P5FasilitatorItem {
  id: string;
  tenant_id: string;
  projek_id: string;
  guru_id: string;
  created_at: string;
  Guru?: {
    id: string;
    nama_guru: string;
    nip?: string;
  };
  Kelas?: Array<{
    fasilitator_id: string;
    kelas_id: string;
    Kelas: {
      id: string;
      nama_kelas: string;
      tingkat: number;
    };
  }>;
}

export interface EskulOptionItem {
  id: string;
  nama: string;
  tipe: string;
  total_anggota: number;
  is_pembina: boolean;
  is_pembina_resmi?: boolean;
  is_pelatih?: boolean;
}

export interface EskulMatrixMember {
  siswa_id: string;
  nama_siswa: string;
  nis: string;
  nisn: string;
  kelas_id: string;
  kelas_nama: string;
  tingkat: number;
  predikat: 'A' | 'B' | 'C' | 'D' | null;
  keterangan: string | null;
  is_saved: boolean;
}

export interface EskulMatrixResponse {
  eskul: {
    id: string;
    nama: string;
    tipe: string;
  };
  total_anggota: number;
  members: EskulMatrixMember[];
}

export interface BackfillWalasPreviewItem {
  kelasNama: string;
  walasNama: string;
  walasNip: string;
  tahunPelajaran: string;
  konsentrasiKeahlian?: string;
  programKeahlian?: string;
  matchedKelas: {
    id: string;
    nama_kelas: string;
    jurusan?: { id: string; nama: string; kode?: string | null; singkatan?: string | null } | null;
  } | null;
  matchedGuru: { id: string; nama_guru: string; nip: string | null; user_id: string } | null;
  status: 'READY' | 'GURU_NOT_FOUND' | 'KELAS_NOT_FOUND' | 'BOTH_NOT_FOUND';
  ambiguityNote?: string;
}

export interface MasterBackfillPreviewResult {
  sourceUrl: string;
  tabName: string;
  detectedTahunPelajaran: string;
  matchedTahunPelajaran: { id: string; tahun: string } | null;
  availableTahunPelajaran: Array<{
    id: string;
    tahun: string;
    is_active: boolean;
    existingWalasCount?: number;
    hasExistingSettings?: boolean;
  }>;
  existingWalasAssignments?: Array<{
    kelasId: string;
    tahunPelajaranId: string | null;
    userId: string;
    guruNama: string;
    guruNip?: string | null;
  }>;
  availableGurus: Array<{ id: string; nama_guru: string; nip: string | null; user_id: string }>;
  availableClasses: Array<{
    id: string;
    nama_kelas: string;
    tingkat: number;
    jurusanNama?: string | null;
    jurusanKode?: string | null;
  }>;
  schoolProfile: {
    namaSekolah: string;
    alamat: string;
    namaKepsek: string;
    nipKepsek: string;
    titimangsaGanjil: string;
    titimangsaGenap: string;
    titimangsaGanjilIso: string;
    titimangsaGenapIso: string;
    tempatTerbit: string;
  };
  walasPloting: BackfillWalasPreviewItem[];
  summary: {
    totalWalas: number;
    readyCount: number;
    guruNotFoundCount: number;
    kelasNotFoundCount: number;
  };
}

export interface ExecuteMasterBackfillPayload {
  url: string;
  tahun_pelajaran_id?: string;
  update_rapor_settings?: boolean;
  update_walas_assignments?: boolean;
  custom_settings?: {
    nama_kepsek?: string;
    nip_kepsek?: string;
    tempat_terbit?: string;
    tanggal_rapor_ganjil?: string;
    tanggal_rapor_genap?: string;
  };
  manual_walas_assignments?: Array<{
    kelasNama: string;
    kelas_id: string;
    guru_user_id: string;
    walasNama?: string;
    walasNip?: string;
  }>;
}

export interface ExecuteMasterBackfillResponse {
  success: boolean;
  message: string;
  assignedWalasCount: number;
  updatedSettings: boolean;
  tahunPelajaranId: string;
}

export type RaporModuleKey =
  | 'NILAI_MAPEL'
  | 'KETARUNAAN'
  | 'ESKUL'
  | 'KAIH'
  | 'EKOLOGI'
  | 'P5'
  | 'WALAS';

export interface ModuleFinalizationStatus {
  module_key: RaporModuleKey;
  scope_key: string;
  tahun_pelajaran_id: string;
  semester_id: string;
  is_locked: boolean;
  locked_at: string | null;
  locked_by_name: string | null;
  note: string | null;
  is_archive_period: boolean;
}

export interface ReadinessGateItem {
  key: 'RAPOR_SETTINGS' | 'NILAI_MAPEL' | 'KOKURIKULER' | 'ESKUL' | 'WALAS';
  label: string;
  required: boolean;
  status: 'READY' | 'PENDING' | 'NOT_APPLICABLE';
  source?: string;
  completed: number;
  total: number;
  summary: string;
  pending_items: Array<{
    id: string;
    label: string;
    pic?: string | null;
    detail?: string | null;
    /** Nomor WA PIC (guru pengampu/pembina) untuk fitur "Colek WA". */
    phone?: string | null;
  }>;
}

export interface ClassPrintReadinessResult {
  kelas_id: string;
  kelas_nama: string;
  tingkat: string;
  tahun_pelajaran_id: string;
  tahun_pelajaran_nama: string;
  semester_id: string;
  semester_nama: string;
  is_historical_archive: boolean;
  require_module_lock_for_print: boolean;
  gate_mode: 'HISTORICAL_BYPASS' | 'POLICY_OPEN' | 'ENFORCED_READY' | 'ENFORCED_BLOCKED';
  allow_preview: boolean;
  allow_official_print: boolean;
  blocking_reasons: string[];
  kokurikuler_source: 'KETARUNAAN' | 'KAIH' | 'EKOLOGI' | 'MANUAL' | 'P5' | 'NONAKTIF';
  gates: ReadinessGateItem[];
}

export const fetchPublicRaporProgress = async (token: string) => {
  const baseUrl = (api.defaults.baseURL || '/api').replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/public/rapor/progress?token=${encodeURIComponent(token)}`);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.message || 'Tautan papan pantau tidak valid atau sudah berakhir.');
  }
  return json.data as {
    school: { name: string; slug: string };
    meta: any;
    teachers: any[];
    expires_at: string;
    generated_at: string;
  };
};

