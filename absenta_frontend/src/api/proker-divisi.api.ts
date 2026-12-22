import axiosInstance from '../lib/axiosInstance';
import { standardApiCall } from './apiUtils';

export type ProkerDivisionCode =
  | 'KURIKULUM'
  | 'KESISWAAN'
  | 'HUBIN'
  | 'SARPRAS'
  | 'BPBK'
  | 'KAPROG'
  | 'TU'
  | 'KEPSEK'
  | 'BKK'
  | 'BENDAHARA'
  | 'TOOLMAN'
  | 'WALIKELAS'
  | 'KOPERASI'
  | 'KETARUNAAN'
  | 'EKOLOGI'
  | 'DHUHA';

export type ProkerApprovalStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
export type ProkerExecutionStatus = 'BELUM_MULAI' | 'BERJALAN' | 'SELESAI' | 'DITUNDA';

export interface ProkerDivisiItem {
  id: string;
  tenant_id: string;
  tahun_pelajaran_id: string | null;
  semester: string;
  division_code: ProkerDivisionCode;
  unit_id: string | null;
  unit_label: string | null;
  kode_program: string | null;
  nama_program: string;
  kategori: string;
  tujuan: string | null;
  sasaran: string | null;
  indikator_keberhasilan: string | null;
  penanggung_jawab: string | null;
  bulan_pelaksanaan: string | null;
  estimasi_anggaran: number;
  sumber_dana: string | null;
  progres_persen: number;
  status_pelaksanaan: ProkerExecutionStatus;
  catatan_realisasi: string | null;
  bukti_url: string | null;
  approval_status: ProkerApprovalStatus;
  rejection_note: string | null;
  created_by_id: string | null;
  reviewed_by_id: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProkerDivisiListResponse {
  success: boolean;
  data: ProkerDivisiItem[];
  summary: {
    total: number;
    draft: number;
    pending_approval: number;
    approved: number;
    rejected: number;
    selesai: number;
    avg_progres: number;
    total_anggaran: number;
  };
  actor?: {
    can_approve: boolean;
    allowed_divisions: ProkerDivisionCode[] | 'ALL';
  };
}

export const prokerDivisiApi = {
  getList: (params?: {
    division_code?: string;
    tahun_pelajaran_id?: string;
    semester?: string;
    approval_status?: string;
    status_pelaksanaan?: string;
    unit_id?: string;
    search?: string;
  }) =>
    standardApiCall<ProkerDivisiListResponse>(
      () => axiosInstance.get('/proker-divisi', { params }),
      'prokerDivisiApi.getList'
    ),

  create: (payload: Partial<ProkerDivisiItem> & { submit_action?: 'DRAFT' | 'SUBMIT' | 'APPROVE' }) =>
    standardApiCall<{ success: boolean; data: ProkerDivisiItem; message: string }>(
      () => axiosInstance.post('/proker-divisi', payload),
      'prokerDivisiApi.create'
    ),

  createBatch: (items: Array<Partial<ProkerDivisiItem>>) =>
    standardApiCall<{ success: boolean; data: { inserted_count: number }; message: string }>(
      () => axiosInstance.post('/proker-divisi/batch', { items }),
      'prokerDivisiApi.createBatch'
    ),

  update: (id: string, payload: Partial<ProkerDivisiItem> & { submit_action?: 'DRAFT' | 'SUBMIT' | 'APPROVE' }) =>
    standardApiCall<{ success: boolean; data: ProkerDivisiItem; message: string }>(
      () => axiosInstance.put(`/proker-divisi/${id}`, payload),
      'prokerDivisiApi.update'
    ),

  submitForApproval: (id: string) =>
    standardApiCall<{ success: boolean; data: ProkerDivisiItem; message: string }>(
      () => axiosInstance.post(`/proker-divisi/${id}/submit`),
      'prokerDivisiApi.submitForApproval'
    ),

  review: (id: string, payload: { action: 'APPROVE' | 'REJECT'; rejection_note?: string }) =>
    standardApiCall<{ success: boolean; data: ProkerDivisiItem; message: string }>(
      () => axiosInstance.post(`/proker-divisi/${id}/review`, payload),
      'prokerDivisiApi.review'
    ),

  remove: (id: string) =>
    standardApiCall<{ success: boolean; message: string }>(
      () => axiosInstance.delete(`/proker-divisi/${id}`),
      'prokerDivisiApi.remove'
    ),
};
