import api from '../lib/axiosInstance';

export interface ExpoStandPublicInfo {
  tenant_slug: string;
  nama_sekolah: string;
  logo_sekolah: string | null;
  kota: string | null;
  jurusan_id: string | null;
  stand_name: string;
  jurusan: {
    id: string;
    nama: string;
    kode: string | null;
    singkatan: string | null;
    warna: string | null;
    logo_url: string | null;
  } | null;
}

export interface ExpoGuestRecord {
  id: string;
  jurusan_id: string | null;
  stand_name: string;
  nama_pengunjung: string;
  no_hp: string;
  asal_instansi: string | null;
  photo_url?: string | null;
  chatbot_state: string;
  rating: number | null;
  feedback_text: string | null;
  is_interested_ppdb: boolean;
  requested_brochure: boolean;
  welcome_sent: boolean;
  last_interaction_at: string;
  created_at: string;
  Jurusan?: {
    id: string;
    nama: string;
    kode: string | null;
    singkatan: string | null;
  } | null;
}

export interface ExpoDashboardData {
  tenant_slug: string;
  school_name: string;
  stats: {
    total_guests: number;
    avg_rating: number;
    total_rated: number;
    total_feedback: number;
    total_ppdb_interest: number;
  };
  jurusan_list: Array<{
    id: string;
    nama: string;
    kode: string | null;
    singkatan: string | null;
    warna: string | null;
    logo_url?: string | null;
    brochure_url?: string | null;
    brochure_filename?: string | null;
    brochure_mime?: string | null;
  }>;
  brochures?: Array<{
    id: string;
    jurusan_id: string | null;
    title: string;
    file_url: string;
    filename: string;
    mime_type: string;
    sort_order: number;
  }>;
  guests: ExpoGuestRecord[];
}

export const expoApi = {
  getPublicStandInfo: async (tenantSlug: string, jurusanKey: string) => {
    const res = await api.get(`/public/expo/${encodeURIComponent(tenantSlug)}/stand/${encodeURIComponent(jurusanKey)}`);
    return res.data as { success: boolean; data: ExpoStandPublicInfo };
  },
  submitPublicGuest: async (
    tenantSlug: string,
    payload: {
      jurusan_key?: string;
      jurusan_id?: string | null;
      stand_name?: string;
      nama_pengunjung: string;
      no_hp: string;
      asal_instansi?: string | null;
      selfie_file?: File | null;
      selfie_wa_base64?: string | null;
      selfie_base64?: string | null;
    }
  ) => {
    let res;
    if (payload.selfie_file) {
      const fd = new FormData();
      if (payload.jurusan_key) fd.append('jurusan_key', payload.jurusan_key);
      if (payload.jurusan_id) fd.append('jurusan_id', payload.jurusan_id);
      if (payload.stand_name) fd.append('stand_name', payload.stand_name);
      fd.append('nama_pengunjung', payload.nama_pengunjung);
      fd.append('no_hp', payload.no_hp);
      if (payload.asal_instansi) fd.append('asal_instansi', payload.asal_instansi);
      if (payload.selfie_wa_base64) fd.append('selfie_wa_base64', payload.selfie_wa_base64);
      fd.append('selfie', payload.selfie_file);
      res = await api.post(`/public/expo/${encodeURIComponent(tenantSlug)}/checkin`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    } else {
      res = await api.post(`/public/expo/${encodeURIComponent(tenantSlug)}/checkin`, payload);
    }
    return res.data as {
      success: boolean;
      message: string;
      data: { id: string; nama_pengunjung: string; stand_name: string; photo_url?: string | null; welcome_sent: boolean };
    };
  },
  getDashboard: async (params?: { jurusan_id?: string; search?: string }) => {
    const res = await api.get('/expo/dashboard', { params });
    return res.data as { success: boolean; data: ExpoDashboardData };
  },
  deleteGuest: async (id: string) => {
    const res = await api.delete(`/expo/guests/${id}`);
    return res.data as { success: boolean; message: string };
  },
  uploadBrochure: async (jurusanId: string, file: File, title?: string) => {
    const formData = new FormData();
    if (title && title.trim()) {
      formData.append('title', title.trim());
    }
    formData.append('file', file);
    const res = await api.post(`/expo/stand/${jurusanId}/brochure`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data as { success: boolean; message: string };
  },
  deleteBrochure: async (jurusanId: string) => {
    const res = await api.delete(`/expo/stand/${jurusanId}/brochure`);
    return res.data as { success: boolean; message: string };
  },
};
