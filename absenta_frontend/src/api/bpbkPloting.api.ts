import api from '../lib/axiosInstance';

export interface BkPlotingTeacher {
  id: string;
  nama_guru: string;
  nip: string | null;
  foto: string | null;
  jabatan_bk: string;
  is_bk_structural: boolean;
  kelas_binaan: Array<{ id: string; nama_kelas: string; siswa_count: number }>;
  kelas_count: number;
  siswa_count: number;
}

export interface BkPlotingClassItem {
  id: string;
  nama_kelas: string;
  tingkat: number;
  jurusan_nama: string | null;
  siswa_count: number;
  ploting: {
    id: string;
    guru_id: string;
    guru_nama: string;
    guru_nip: string | null;
    guru_foto: string | null;
    catatan: string | null;
  } | null;
}

export interface BkDelegasiItem {
  id: string;
  guru_utama: { id: string; nama_guru: string; nip: string | null; foto: string | null };
  guru_pengganti: { id: string; nama_guru: string; nip: string | null; foto: string | null };
  kelas_ids: string[];
  is_all_classes: boolean;
  resolved_kelas_names: string[];
  tanggal_mulai: string;
  tanggal_selesai: string;
  alasan: string | null;
  status: string;
  effective_status: 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'REVOKED';
  created_at: string;
}

export interface BkPlotingOverviewResponse {
  tahun_pelajaran: { id: string; tahun: string; is_active?: boolean };
  today: string;
  stats: {
    total_kelas: number;
    plotted_kelas: number;
    unplotted_kelas: number;
    total_bk_teachers: number;
    active_delegations: number;
  };
  bk_teachers: BkPlotingTeacher[];
  all_teachers: Array<{ id: string; nama_guru: string; nip: string | null; foto: string | null }>;
  classes: BkPlotingClassItem[];
  delegations: BkDelegasiItem[];
  my_scope: {
    mode: 'UNRESTRICTED' | 'SCOPED';
    effectiveKelasIds: string[] | null;
    ownKelasIds: string[];
    delegatedKelasIds: string[];
    activeDelegationsIn: Array<{
      id: string;
      guru_utama_id: string;
      guru_utama_nama: string;
      tanggal_mulai: string;
      tanggal_selesai: string;
      alasan: string | null;
      kelas_count: number;
    }>;
    activeDelegationsOut: Array<{
      id: string;
      guru_pengganti_id: string;
      guru_pengganti_nama: string;
      tanggal_mulai: string;
      tanggal_selesai: string;
      alasan: string | null;
      kelas_count: number;
    }>;
  };
}

export const bpbkPlotingQueryKeys = {
  all: ['bpbk-ploting'] as const,
  overview: (tpId?: string) => ['bpbk-ploting', 'overview', tpId || 'active'] as const,
};

export const bpbkPlotingApi = {
  getOverview: async (params?: { tahun_pelajaran_id?: string }): Promise<BkPlotingOverviewResponse> => {
    const res = await api.get('/bpbk/ploting', { params });
    return res.data?.data ?? res.data;
  },

  assignClasses: async (payload: {
    tahun_pelajaran_id?: string;
    guru_id: string;
    kelas_ids: string[];
    replace_for_guru?: boolean;
    catatan?: string | null;
  }) => {
    const res = await api.post('/bpbk/ploting/assign', payload);
    return res.data?.data ?? res.data;
  },

  unassignClass: async (kelasId: string, tahunPelajaranId?: string) => {
    const res = await api.delete(`/bpbk/ploting/${kelasId}`, {
      params: tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : undefined,
    });
    return res.data?.data ?? res.data;
  },

  createDelegasi: async (payload: {
    tahun_pelajaran_id?: string;
    guru_utama_id: string;
    guru_pengganti_id: string;
    kelas_ids?: string[] | null;
    tanggal_mulai: string;
    tanggal_selesai: string;
    alasan?: string | null;
  }) => {
    const res = await api.post('/bpbk/delegasi', payload);
    return res.data?.data ?? res.data;
  },

  revokeDelegasi: async (id: string) => {
    const res = await api.patch(`/bpbk/delegasi/${id}/revoke`);
    return res.data?.data ?? res.data;
  },
};
