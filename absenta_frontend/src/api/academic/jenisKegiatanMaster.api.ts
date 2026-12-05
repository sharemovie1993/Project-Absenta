import { requestWithFallback } from "../apiUtils";

export interface JenisKegiatanMaster {
  id: string;
  tenant_id: string;
  nama: string;
  tipe: string;
  urutan?: number;
  aktif: boolean;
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
  getStrukturOrganisasi: async (id: string): Promise<SingleResponse<EskulStrukturOrganisasiResponse>> => {
    return requestWithFallback('get', `/academic/jenis-kegiatan-master/${id}/struktur-organisasi`, {
      headers: { 'X-Skip-403-Redirect': 'true' }
    });
  },
  updateStrukturOrganisasi: async (id: string, positions: EskulPengurusPosition[]): Promise<SingleResponse<EskulStrukturOrganisasiResponse>> => {
    return requestWithFallback('put', `/academic/jenis-kegiatan-master/${id}/struktur-organisasi`, {
      data: { positions },
    });
  },
};

