import { requestWithFallback } from '../apiUtils';
import { importDataFromExcel } from '../../utils/import.utils';

export interface JadwalKBM {
  id: string;
  tenant_id: string;
  tahun_pelajaran_id: string;
  semester_id: string;
  kelas_id: string;
  hari: 'SENIN' | 'SELASA' | 'RABU' | 'KAMIS' | 'JUMAT' | 'SABTU' | 'MINGGU';
  slot_index: number;
  jam_mulai: string;
  jam_selesai: string;
  jenis_kegiatan?: string;
  mapel_id?: string;
  guru_id?: string;
  guru_pelaksana_id?: string | null;
  unit_pengajaran_id?: string | null;
  Mapel?: {
    id?: string;
    nama_mapel: string;
    kode_mapel: string;
  };
  UnitPengajaran?: {
    id: string;
    nama_unit?: string | null;
    guru_id: string;
    jp_alokasi?: number | null;
    target_sumatif_slot?: number | null;
    Guru?: {
      id: string;
      nama_guru?: string;
    };
  } | null;
  Guru?: {
    id: string;
    nama_guru?: string;
    User?: {
      full_name: string;
    };
  };
  GuruPelaksana?: {
    id: string;
    nama_guru?: string;
    User?: {
      full_name: string;
    };
  };
  Kelas?: {
    id: string;
    nama_kelas: string;
  };
}

export interface CreateJadwalPayload {
  tahun_pelajaran_id: string;
  semester_id: string;
  kelas_id: string;
  hari: string;
  slot_index: number;
  jam_mulai: string;
  jam_selesai: string;
  mapel_id?: string;
  guru_id?: string;
  guru_pelaksana_id?: string | null;
  unit_pengajaran_id?: string | null;
  jenis_kegiatan: string;
}

export type UpdateJadwalPayload = Partial<CreateJadwalPayload>;

export interface JadwalKBMFilters {
  tahun_pelajaran_id?: string;
  semester_id?: string;
  kelas_id?: string;
  guru_id?: string;
  hari?: string;
}

export const getJadwalKBM = async (filters?: JadwalKBMFilters) => {
  const q: Record<string, unknown> = filters ? { ...filters, _t: Date.now() } : { _t: Date.now() };
  return requestWithFallback<any>('get', '/kurikulum/jadwal-kbm', { 
    params: q,
    fallbackUrl: '/kurikulum/jadwal',
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
};

export const getMyJadwalKBM = async (params?: { tanggal?: string; hari?: string; tahun_pelajaran_id?: string }) => {
  console.log('🔍 [FRONTEND API] Calling getMyJadwalKBM with params:', params);
  const res = await requestWithFallback<{ success: boolean; message?: string; data: JadwalKBM[] }>('get', '/kurikulum/jadwal-kbm/my', {
    params,
    fallbackUrl: '/kurikulum/jadwal/my',
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
  console.log('📥 [FRONTEND API] getMyJadwalKBM response:', res);
  return res;
};

export const createJadwalKBM = async (payload: CreateJadwalPayload) => {
  return requestWithFallback<any>('post', '/kurikulum/jadwal-kbm', { data: payload });
};

export const updateJadwalKBM = async (id: string, payload: UpdateJadwalPayload) => {
  return requestWithFallback<any>('put', `/kurikulum/jadwal-kbm/${id}`, { data: payload });
};

export const deleteJadwalKBM = async (id: string) => {
  return requestWithFallback<any>('delete', `/kurikulum/jadwal-kbm/${id}`);
};

export const clearJadwalKBM = async (filters?: {
  kelas_id?: string;
  guru_id?: string;
  tahun_pelajaran_id?: string;
  semester_id?: string;
}) => {
  return requestWithFallback<{
    success: boolean;
    message?: string;
    count?: number;
  }>('post', '/kurikulum/jadwal-kbm/clear', { data: filters });
};

export const importJadwalFromExcel = async (
  file: File,
  tahunPelajaranId: string,
  semesterId: string,
  onProgress?: (progress: number) => void
) => {
  const url = `/kurikulum/jadwal-kbm/import?tahun_pelajaran_id=${tahunPelajaranId}&semester_id=${semesterId}`;
  return importDataFromExcel(url, file, onProgress);
};

export const previewAutoJadwal = async (payload: {
  tahun_pelajaran_id: string;
  semester_id: string;
  kelas_ids?: string[];
  overwrite_existing?: boolean;
}) => {
  return requestWithFallback<{
    success: boolean;
    message?: string;
    data: {
      success: boolean;
      total_cards: number;
      total_placed: number;
      total_unplaced: number;
      success_rate: number;
      generated_schedules: any[];
      unplaced_cards: any[];
    };
  }>('post', '/kurikulum/jadwal-kbm/auto-generate/preview', { data: payload });
};

export const applyAutoJadwal = async (payload: {
  tahun_pelajaran_id: string;
  semester_id: string;
  generated_schedules: any[];
  overwrite_existing?: boolean;
}) => {
  return requestWithFallback<{
    success: boolean;
    message?: string;
    data: {
      count: number;
    };
  }>('post', '/kurikulum/jadwal-kbm/auto-generate/apply', { data: payload });
};
