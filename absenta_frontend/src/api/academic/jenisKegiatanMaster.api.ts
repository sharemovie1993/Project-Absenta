import { requestWithFallback } from "../apiUtils";

export interface JenisKegiatanMaster {
  id: string;
  tenant_id: string;
  nama: string;
  tipe: string;
  urutan?: number;
  aktif: boolean;
  is_registration_locked?: boolean;
  logo_url?: string | null;
  jurusan_id?: string | null;
  Jurusan?: {
    id: string;
    nama: string;
    kode?: string | null;
    singkatan?: string | null;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface PaginatedResponse<T> {
  success: boolean;
  message: string;
  data: T[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface SingleResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface EskulPengurusPosition {
  id: string;
  roleTitle: string;
  roleCode: string;
  category: 'PEMBINA' | 'PELATIH' | 'PIMPINAN' | 'ADMINISTRASI' | 'KEUANGAN' | 'SEKSI';
  description: string;
  assignedStudentIds: string[];
  assignedStudentNames: string[];
  assignedGuruIds?: Array<string | null>;
  maxPersons: number;
}

export interface EskulStrukturOrganisasiResponse {
  jenis_kegiatan_id: string;
  nama: string;
  tipe: string;
  jurusan?: { id: string; nama: string; kode?: string | null; singkatan?: string | null } | null;
  positions: EskulPengurusPosition[] | null;
  updated_at?: string | null;
}

export interface EskulJurnalItem {
  id: string;
  tenant_id: string;
  jenis_kegiatan_id: string;
  tahun_pelajaran_id?: string | null;
  semester_id?: string | null;
  tanggal: string;
  materi: string;
  ringkasan?: string | null;
  catatan_evaluasi?: string | null;
  lokasi?: string | null;
  jumlah_hadir: number;
  foto_urls?: string[] | null;
  created_by_nama?: string | null;
  created_at: string;
}

export type EskulProkerKategori = 'LATIHAN_RUTIN' | 'DIKLAT' | 'LOMBA' | 'BAKSOS' | 'EVENT' | 'LAINNYA';
export type EskulProkerStatus = 'RENCANA' | 'BERJALAN' | 'TERLAKSANA' | 'DIBATALKAN';

export interface EskulProkerItem {
  id: string;
  tenant_id: string;
  jenis_kegiatan_id: string;
  tahun_pelajaran_id?: string | null;
  semester_id?: string | null;
  judul: string;
  kategori: EskulProkerKategori;
  deskripsi?: string | null;
  tanggal_mulai: string;
  tanggal_selesai?: string | null;
  lokasi?: string | null;
  penanggung_jawab?: string | null;
  estimasi_biaya: number;
  status: EskulProkerStatus;
  foto_url?: string | null;
  tampil_di_siswa: boolean;
  created_by_nama?: string | null;
  created_at: string;
}

export interface CreateJKMPayload {
  nama: string;
  tipe: string;
  urutan?: number;
  aktif?: boolean;
  jurusan_id?: string | null;
}

export interface UpdateJKMPayload {
  nama?: string;
  tipe?: string;
  urutan?: number;
  aktif?: boolean;
  jurusan_id?: string | null;
}

export const jenisKegiatanMasterApi = {
  getAll: async (params?: { page?: number; limit?: number; search?: string; tipe?: string; jurusan_id?: string }): Promise<PaginatedResponse<JenisKegiatanMaster>> => {
    return requestWithFallback<PaginatedResponse<JenisKegiatanMaster>>(
      'get',
      '/academic/jenis-kegiatan-master',
      {
        params,
        headers: { 'X-Skip-403-Redirect': 'true' }
      }
    );
  },
  getById: async (id: string): Promise<SingleResponse<JenisKegiatanMaster>> => {
    return requestWithFallback<SingleResponse<JenisKegiatanMaster>>('get', `/academic/jenis-kegiatan-master/${id}`);
  },
  create: async (payload: CreateJKMPayload): Promise<SingleResponse<JenisKegiatanMaster>> => {
    return requestWithFallback<SingleResponse<JenisKegiatanMaster>>('post', '/academic/jenis-kegiatan-master', { data: payload });
  },
  update: async (id: string, payload: UpdateJKMPayload): Promise<SingleResponse<JenisKegiatanMaster>> => {
    return requestWithFallback<SingleResponse<JenisKegiatanMaster>>('put', `/academic/jenis-kegiatan-master/${id}`, { data: payload });
  },
  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    return requestWithFallback<{ success: boolean; message: string }>('delete', `/academic/jenis-kegiatan-master/${id}`);
  },
  syncDefaults: async (): Promise<{ success: boolean; message: string; data: { added: string[]; skipped: number } }> => {
    return requestWithFallback('post', '/academic/jenis-kegiatan-master/sync-defaults', {});
  },
  generateJurusanEskul: async (items: Array<{ jurusan_id: string; nama: string }>): Promise<{ success: boolean; message: string; data: { created: JenisKegiatanMaster[]; skipped: string[] } }> => {
    return requestWithFallback('post', '/academic/jenis-kegiatan-master/generate-jurusan', { data: { items } });
  },
  getStrukturOrganisasi: async (id: string, tahunPelajaranId?: string): Promise<SingleResponse<EskulStrukturOrganisasiResponse>> => {
    return requestWithFallback('get', `/academic/jenis-kegiatan-master/${id}/struktur-organisasi`, {
      params: tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : undefined,
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  },
  updateStrukturOrganisasi: async (
    id: string,
    positions: EskulPengurusPosition[],
    tahunPelajaranId?: string
  ): Promise<SingleResponse<EskulStrukturOrganisasiResponse>> => {
    return requestWithFallback('put', `/academic/jenis-kegiatan-master/${id}/struktur-organisasi`, {
      data: {
        positions,
        ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
      },
    });
  },
  // Jurnal Latihan & Dokumentasi per Eskul
  listJurnal: async (id: string, params?: { tahun_pelajaran_id?: string; semester_id?: string }): Promise<{ success: boolean; data: EskulJurnalItem[] }> => {
    return requestWithFallback('get', `/academic/jenis-kegiatan-master/${id}/jurnal`, {
      params,
      headers: { 'X-Skip-403-Redirect': 'true' },
    });
  },
  createJurnal: async (id: string, payload: Partial<EskulJurnalItem>): Promise<SingleResponse<EskulJurnalItem>> => {
    return requestWithFallback('post', `/academic/jenis-kegiatan-master/${id}/jurnal`, { data: payload });
  },
  updateJurnal: async (id: string, jurnalId: string, payload: Partial<EskulJurnalItem>): Promise<SingleResponse<EskulJurnalItem>> => {
    return requestWithFallback('put', `/academic/jenis-kegiatan-master/${id}/jurnal/${jurnalId}`, { data: payload });
  },
  deleteJurnal: async (id: string, jurnalId: string): Promise<{ success: boolean; message: string }> => {
    return requestWithFallback('delete', `/academic/jenis-kegiatan-master/${id}/jurnal/${jurnalId}`);
  },
  // Program Kerja & Agenda Event per Eskul
  listProker: async (id: string, params?: { tahun_pelajaran_id?: string; semester_id?: string }): Promise<{ success: boolean; data: EskulProkerItem[] }> => {
    return requestWithFallback('get', `/academic/jenis-kegiatan-master/${id}/proker`, {
      params,
      headers: { 'X-Skip-403-Redirect': 'true' },
    });
  },
  createProker: async (id: string, payload: Partial<EskulProkerItem>): Promise<SingleResponse<EskulProkerItem>> => {
    return requestWithFallback('post', `/academic/jenis-kegiatan-master/${id}/proker`, { data: payload });
  },
  updateProker: async (id: string, prokerId: string, payload: Partial<EskulProkerItem>): Promise<SingleResponse<EskulProkerItem>> => {
    return requestWithFallback('put', `/academic/jenis-kegiatan-master/${id}/proker/${prokerId}`, { data: payload });
  },
  deleteProker: async (id: string, prokerId: string): Promise<{ success: boolean; message: string }> => {
    return requestWithFallback('delete', `/academic/jenis-kegiatan-master/${id}/proker/${prokerId}`);
  },
  setRegistrationLock: async (id: string, is_registration_locked: boolean): Promise<SingleResponse<JenisKegiatanMaster>> => {
    return requestWithFallback('patch', `/academic/jenis-kegiatan-master/${id}/registration-lock`, {
      data: { is_registration_locked },
    });
  },
  updateLogo: async (id: string, logo_data: string): Promise<SingleResponse<JenisKegiatanMaster>> => {
    return requestWithFallback('put', `/academic/jenis-kegiatan-master/${id}/logo`, {
      data: { logo_data },
    });
  },
  removeLogo: async (id: string): Promise<SingleResponse<JenisKegiatanMaster>> => {
    return requestWithFallback('delete', `/academic/jenis-kegiatan-master/${id}/logo`);
  },
};

