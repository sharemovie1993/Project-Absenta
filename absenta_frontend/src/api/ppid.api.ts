import axiosInstance from '@/lib/axiosInstance';

export type PpidKlasifikasi = 'BERKALA' | 'SERTA_MERTA' | 'SETIAP_SAAT' | 'DIKECUALIKAN';
export type PpidKategoriBidang =
  | 'PROFIL_SEKOLAH'
  | 'KEUANGAN_BOS'
  | 'AKADEMIK'
  | 'KEPEGAWAIAN'
  | 'SARPRAS'
  | 'PPDB'
  | 'LAINNYA';

export type PpidRequestStatus = 'MENUNGGU' | 'DIPROSES' | 'SELESAI' | 'DITOLAK' | 'KEBERATAN';

export interface PpidProfile {
  id?: string;
  tenant_id?: string;
  nomor_sk?: string | null;
  tanggal_sk?: string | null;
  atasan_ppid_nama?: string | null;
  ketua_ppid_nama?: string | null;
  ketua_ppid_jabatan?: string | null;
  maklumat_pelayanan?: string | null;
  alamat_layanan?: string | null;
  jam_layanan?: string | null;
  email_ppid?: string | null;
  no_wa_ppid?: string | null;
  tata_cara_permohonan?: string | null;
}

export type PpidWorkflowStatus = 'MENUNGGU_VERIFIKASI' | 'DISETUJUI' | 'DITOLAK';

export interface PpidDocumentItem {
  id: string;
  tenant_id: string;
  nomor_dokumen: string;
  judul: string;
  ringkasan?: string | null;
  klasifikasi: PpidKlasifikasi | string;
  kategori_bidang: PpidKategoriBidang | string;
  tahun: number;
  penanggung_jawab?: string | null;
  file_url?: string | null;
  is_published: boolean;
  workflow_status?: PpidWorkflowStatus | string;
  unit_pengusul?: string | null;
  catatan_verifikasi?: string | null;
  verified_at?: string | null;
  download_count: number;
  created_at: string;
  updated_at: string;
}

export interface PpidRequestItem {
  id: string;
  tenant_id: string;
  nomor_registrasi: string;
  nama_pemohon: string;
  nik_identitas?: string | null;
  no_hp: string;
  email?: string | null;
  instansi_pemohon?: string | null;
  rincian_informasi: string;
  tujuan_penggunaan: string;
  cara_memperoleh: string;
  status: PpidRequestStatus | string;
  tanggapan_admin?: string | null;
  dokumen_balasan_url?: string | null;
  alasan_keberatan?: string | null;
  tanggal_keberatan?: string | null;
  tanggapan_atasan?: string | null;
  sla_deadline: string;
  handled_by?: string | null;
  handled_at?: string | null;
  created_at: string;
}

export interface PpidRequestSummary {
  total: number;
  MENUNGGU: number;
  DIPROSES: number;
  SELESAI: number;
  DITOLAK: number;
  KEBERATAN: number;
}

export const ppidApi = {
  getProfile: async () => {
    const res = await axiosInstance.get<{ success: boolean; data: PpidProfile }>('/ppid/profile');
    return res.data;
  },

  updateProfile: async (payload: Partial<PpidProfile>) => {
    const res = await axiosInstance.put<{ success: boolean; message: string; data: PpidProfile }>('/ppid/profile', payload);
    return res.data;
  },

  listDocuments: async (params?: { klasifikasi?: string; kategori_bidang?: string; workflow_status?: string; tahun?: string; search?: string }) => {
    const res = await axiosInstance.get<{
      success: boolean;
      data: PpidDocumentItem[];
      pendingVerificationCount?: number;
    }>('/ppid/documents', { params });
    return res.data;
  },

  proposeDocument: async (payload: Partial<PpidDocumentItem>) => {
    const res = await axiosInstance.post<{ success: boolean; message: string; data: PpidDocumentItem }>(
      '/ppid/documents/propose',
      payload
    );
    return res.data;
  },

  verifyDocument: async (
    id: string,
    payload: {
      workflow_status: 'DISETUJUI' | 'DITOLAK';
      klasifikasi?: PpidKlasifikasi;
      is_published?: boolean;
      catatan_verifikasi?: string;
    }
  ) => {
    const res = await axiosInstance.patch<{ success: boolean; message: string; data: PpidDocumentItem }>(
      `/ppid/documents/${id}/verify`,
      payload
    );
    return res.data;
  },

  createDocument: async (payload: Partial<PpidDocumentItem>) => {
    const res = await axiosInstance.post<{ success: boolean; message: string; data: PpidDocumentItem }>('/ppid/documents', payload);
    return res.data;
  },

  updateDocument: async (id: string, payload: Partial<PpidDocumentItem>) => {
    const res = await axiosInstance.put<{ success: boolean; message: string; data: PpidDocumentItem }>(`/ppid/documents/${id}`, payload);
    return res.data;
  },

  deleteDocument: async (id: string) => {
    const res = await axiosInstance.delete<{ success: boolean; message: string }>(`/ppid/documents/${id}`);
    return res.data;
  },

  listRequests: async (params?: { status?: string; search?: string }) => {
    const res = await axiosInstance.get<{
      success: boolean;
      data: PpidRequestItem[];
      summary: PpidRequestSummary;
    }>('/ppid/requests', { params });
    return res.data;
  },

  processRequest: async (
    id: string,
    payload: {
      status: PpidRequestStatus;
      tanggapan_admin?: string;
      dokumen_balasan_url?: string;
      tanggapan_atasan?: string;
      notify_wa?: boolean;
    }
  ) => {
    const res = await axiosInstance.patch<{ success: boolean; message: string; data: PpidRequestItem }>(
      `/ppid/requests/${id}/process`,
      payload
    );
    return res.data;
  },

  deleteRequest: async (id: string) => {
    const res = await axiosInstance.delete<{ success: boolean; message: string }>(`/ppid/requests/${id}`);
    return res.data;
  },

  uploadFile: async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await axiosInstance.post<{
      success: boolean;
      data?: { url: string };
      message?: string;
    }>('/ppid/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    if (res.data?.data?.url) return res.data.data.url;
    throw new Error(res.data?.message || 'Gagal mengunggah file ke storage');
  },
};

export const publicPpidApi = {
  getOverview: async (slug?: string) => {
    const url = slug ? `/public/ppid/${encodeURIComponent(slug)}/overview` : '/public/ppid/overview';
    const res = await axiosInstance.get<{
      success: boolean;
      data: { profile: PpidProfile; documents: PpidDocumentItem[] };
    }>(url);
    return res.data;
  },

  trackDownload: async (docId: string, slug?: string) => {
    const url = slug
      ? `/public/ppid/${encodeURIComponent(slug)}/documents/${docId}/download`
      : `/public/ppid/documents/${docId}/download`;
    await axiosInstance.post(url);
  },

  submitRequest: async (
    payload: {
      nama_pemohon: string;
      nik_identitas?: string;
      no_hp: string;
      email?: string;
      instansi_pemohon?: string;
      rincian_informasi: string;
      tujuan_penggunaan: string;
      cara_memperoleh?: string;
    },
    slug?: string
  ) => {
    const url = slug ? `/public/ppid/${encodeURIComponent(slug)}/requests` : '/public/ppid/requests';
    const res = await axiosInstance.post<{
      success: boolean;
      message: string;
      data: { nomor_registrasi: string; status: string; sla_deadline: string };
    }>(url, payload);
    return res.data;
  },

  trackRequest: async (regNo: string, slug?: string) => {
    const url = slug
      ? `/public/ppid/${encodeURIComponent(slug)}/requests/track/${encodeURIComponent(regNo)}`
      : `/public/ppid/requests/track/${encodeURIComponent(regNo)}`;
    const res = await axiosInstance.get<{ success: boolean; data: Partial<PpidRequestItem> }>(url);
    return res.data;
  },

  submitObjection: async (regNo: string, alasan_keberatan: string, slug?: string) => {
    const url = slug
      ? `/public/ppid/${encodeURIComponent(slug)}/requests/${encodeURIComponent(regNo)}/objection`
      : `/public/ppid/requests/${encodeURIComponent(regNo)}/objection`;
    const res = await axiosInstance.post<{
      success: boolean;
      message: string;
      data: { nomor_registrasi: string; status: string };
    }>(url, { alasan_keberatan });
    return res.data;
  },
};
