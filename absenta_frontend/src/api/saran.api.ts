import axiosInstance from '@/lib/axiosInstance';
import parentAxiosInstance from '@/lib/parentAxiosInstance';

export type SaranAudiens = 'PUBLIK' | 'SISWA' | 'GURU' | 'TENDIK' | 'ORTU' | 'ALUMNI';
export type SaranStatus = 'BARU' | 'DITELAAH' | 'DIPROSES' | 'SELESAI' | 'DITOLAK';
export type SaranPrioritas = 'RENDAH' | 'NORMAL' | 'TINGGI';
export type SaranModeAnonim = 'WAJIB_ANONIM' | 'OPSIONAL' | 'WAJIB_IDENTITAS';
export type SaranFieldType = 'TEXT' | 'TEXTAREA' | 'SELECT' | 'RADIO' | 'CHECKBOX' | 'RATING' | 'NUMBER';

export interface SaranFormOptionItem {
  kode: string;
  teks: string;
  gambar_url?: string | null;
}

export interface SaranFormField {
  key: string;
  label: string;
  description?: string | null;
  gambar_url?: string | null;
  type: SaranFieldType;
  required?: boolean;
  options?: string[];
  option_items?: SaranFormOptionItem[];
  scale_min_label?: string | null;
  scale_max_label?: string | null;
  placeholder?: string | null;
}

export type SaranJawabanValue = string | number | string[];

export interface SaranKategoriItem {
  id: string;
  nama: string;
  unit_tujuan?: string | null;
  petugas_user_id?: string | null;
  urutan?: number;
  is_active?: boolean;
}

export interface SaranKotakPublic {
  id: string;
  slug: string;
  nama: string;
  deskripsi?: string | null;
  ikon?: string | null;
  warna?: string | null;
  mode_anonim: SaranModeAnonim;
  izinkan_lampiran: boolean;
  form_schema: SaranFormField[];
  buka_pada?: string | null;
  tutup_pada?: string | null;
  kategori: Array<{ id: string; nama: string; unit_tujuan?: string | null }>;
}

export interface SaranPetugasAssignment {
  id: string;
  kotak_id: string;
  kategori_id?: string | null;
  user_id: string;
}

export interface SaranKotakAdmin {
  id: string;
  tenant_id: string;
  slug: string;
  nama: string;
  deskripsi?: string | null;
  ikon?: string | null;
  warna?: string | null;
  is_active: boolean;
  buka_pada?: string | null;
  tutup_pada?: string | null;
  audiens: SaranAudiens[];
  mode_anonim: SaranModeAnonim;
  izinkan_lampiran: boolean;
  form_schema: SaranFormField[];
  boleh_tayang_portal: boolean;
  batas_kirim_per_hari: number;
  notif_wa: boolean;
  template_notif?: string | null;
  sla_jam?: number;
  ikat_periode?: boolean;
  periode_label?: string | null;
  urutan: number;
  total_masuk?: number;
  total_kategori?: number;
  total_baru?: number;
  sedang_buka?: boolean;
  Kategori?: SaranKategoriItem[];
  Petugas?: SaranPetugasAssignment[];
  created_at?: string;
  updated_at?: string;
}

export interface SaranTanggapanItem {
  id: string;
  saran_id: string;
  isi: string;
  is_internal: boolean;
  oleh_user_id?: string | null;
  oleh_nama?: string | null;
  created_at: string;
}

export interface SaranMasukItem {
  id: string;
  kotak_id: string;
  kategori_id?: string | null;
  kode_tiket: string;
  judul?: string | null;
  isi: string;
  jawaban?: Record<string, SaranJawabanValue> | null;
  tipe_pengirim: string;
  is_anonim: boolean;
  pengirim_user_id?: string | null;
  nama_pengirim?: string | null;
  kontak_pengirim?: string | null;
  pengirim_foto?: string | null;
  lampiran_url?: string | null;
  status: SaranStatus;
  prioritas: SaranPrioritas;
  unit_tujuan?: string | null;
  ditugaskan_ke?: string | null;
  tayang_portal: boolean;
  selesai_at?: string | null;
  sla_due_at?: string | null;
  sla_reminded_at?: string | null;
  eskalasi_at?: string | null;
  notif_petugas_at?: string | null;
  tahun_pelajaran_id?: string | null;
  tahun_pelajaran?: string | null;
  semester_id?: string | null;
  semester_nama?: string | null;
  flag_moderasi?: boolean;
  flag_alasan?: string | null;
  created_at: string;
  updated_at: string;
  Kotak?: { id?: string; nama: string; slug?: string; warna?: string | null; form_schema?: SaranFormField[] };
  Kategori?: { id?: string; nama: string } | null;
  Tanggapan?: SaranTanggapanItem[];
  _count?: { Tanggapan: number };
}

export interface SaranStatsRatingField {
  key: string;
  label: string;
  rata_rata: number;
  jumlah_responden: number;
}

export interface SaranStatsChoiceField {
  key: string;
  label: string;
  type: string;
  jumlah_responden: number;
  opsi: Array<{ nilai: string; jumlah: number; persen: number }>;
}

export interface SaranStatsData {
  total: number;
  selesai: number;
  persen_selesai: number;
  rata_rata_jam_tindak_lanjut: number | null;
  indeks_rata_rata?: number | null;
  rata_rating_per_field?: SaranStatsRatingField[];
  distribusi_pilihan_per_field?: SaranStatsChoiceField[];
  per_status: Array<{ status: string; jumlah: number }>;
  per_kategori: Array<{ kategori: string; jumlah: number }>;
  per_kotak: Array<{ kotak: string; jumlah: number }>;
}

export interface SaranPkksPresetItem {
  kode: string;
  nomor: number;
  judul: string;
  deskripsi: string;
  fokus_perilaku: string[];
  preset_saran: {
    slug_base: string;
    nama: string;
    deskripsi: string;
    warna: string;
    audiens: SaranAudiens[];
    mode_anonim: SaranModeAnonim;
    kategori: Array<{ nama: string; unit_tujuan: string }>;
    form_schema: SaranFormField[];
  };
  existing_kotak_id: string | null;
  existing_slug: string | null;
  existing_active: boolean;
}

export interface SaranTrackResult {
  kode_tiket: string;
  kotak: string;
  kategori: string | null;
  status: SaranStatus;
  tanggal: string;
  selesai_at?: string | null;
  tanggapan: Array<{ isi: string; oleh: string; waktu: string }>;
}

export interface SaranPublishedItem {
  kode_tiket: string;
  kategori: string | null;
  saran: string;
  tindak_lanjut: string | null;
  selesai_at?: string | null;
}

export interface SaranPetugasOption {
  id: string;
  nama: string;
  email: string;
  role: string;
}

export interface SaranSubmitReceipt {
  kode_tiket: string;
  kotak: string;
  status: SaranStatus;
  is_anonim: boolean;
  pesan: string;
}

export interface SaranSubmitPayload {
  kategori_id?: string;
  judul?: string;
  isi?: string;
  jawaban?: Record<string, SaranJawabanValue>;
  is_anonim?: boolean;
  nama_pengirim?: string;
  kontak_pengirim?: string;
  lampiran_url?: string;
  website?: string;
  elapsed_ms?: number;
}

export interface SaranUploadResult {
  url: string;
  filename: string;
  mimetype: string;
  size_bytes: number;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  message?: string;
}

function publicPrefix(tenantSlug?: string): string {
  return tenantSlug ? `/public/saran/${encodeURIComponent(tenantSlug)}` : '/public/saran';
}

export const saranApi = {
  // ── Warga Sekolah (Login via Auth Utama) ───────────────────────────────────
  async getAvailableKotak(): Promise<SaranKotakPublic[]> {
    const res = await axiosInstance.get<ApiEnvelope<SaranKotakPublic[]>>('/saran/kotak/tersedia');
    return res.data.data || [];
  },

  async submitSaran(slug: string, payload: SaranSubmitPayload): Promise<SaranSubmitReceipt> {
    const res = await axiosInstance.post<ApiEnvelope<SaranSubmitReceipt>>(
      `/saran/kotak/${encodeURIComponent(slug)}/kirim`,
      payload
    );
    return res.data.data;
  },

  async getMySaran(): Promise<SaranMasukItem[]> {
    const res = await axiosInstance.get<ApiEnvelope<SaranMasukItem[]>>('/saran/saya');
    return res.data.data || [];
  },

  async uploadLampiran(file: File): Promise<SaranUploadResult> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await axiosInstance.post<ApiEnvelope<SaranUploadResult>>('/saran/upload', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  // ── Orang Tua (/parent-app) ────────────────────────────────────────────────
  async parentGetAvailableKotak(): Promise<SaranKotakPublic[]> {
    const res = await parentAxiosInstance.get<ApiEnvelope<SaranKotakPublic[]>>('/parent-app/saran/kotak');
    return res.data.data || [];
  },

  async parentSubmitSaran(slug: string, payload: SaranSubmitPayload): Promise<SaranSubmitReceipt> {
    const res = await parentAxiosInstance.post<ApiEnvelope<SaranSubmitReceipt>>(
      `/parent-app/saran/kotak/${encodeURIComponent(slug)}/kirim`,
      payload
    );
    return res.data.data;
  },

  async parentGetMySaran(): Promise<SaranMasukItem[]> {
    const res = await parentAxiosInstance.get<ApiEnvelope<SaranMasukItem[]>>('/parent-app/saran/saya');
    return res.data.data || [];
  },

  async parentUploadLampiran(file: File): Promise<SaranUploadResult> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await parentAxiosInstance.post<ApiEnvelope<SaranUploadResult>>('/parent-app/saran/upload', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  // ── Pengelola & Petugas Inbox ──────────────────────────────────────────────
  async getInboxAccess(): Promise<{ is_manager: boolean; can_access_inbox: boolean }> {
    const res = await axiosInstance.get<ApiEnvelope<{ is_manager: boolean; can_access_inbox: boolean }>>(
      '/saran/inbox/akses'
    );
    return res.data.data;
  },

  async listManageKotak(): Promise<SaranKotakAdmin[]> {
    const res = await axiosInstance.get<ApiEnvelope<SaranKotakAdmin[]>>('/saran/manage/kotak');
    return res.data.data || [];
  },

  async getManageKotak(id: string): Promise<SaranKotakAdmin> {
    const res = await axiosInstance.get<ApiEnvelope<SaranKotakAdmin>>(`/saran/manage/kotak/${id}`);
    return res.data.data;
  },

  async createKotak(payload: Record<string, unknown>): Promise<SaranKotakAdmin> {
    const res = await axiosInstance.post<ApiEnvelope<SaranKotakAdmin>>('/saran/manage/kotak', payload);
    return res.data.data;
  },

  async updateKotak(id: string, payload: Record<string, unknown>): Promise<SaranKotakAdmin> {
    const res = await axiosInstance.put<ApiEnvelope<SaranKotakAdmin>>(`/saran/manage/kotak/${id}`, payload);
    return res.data.data;
  },

  async deleteKotak(id: string): Promise<{ archived: boolean; message: string }> {
    const res = await axiosInstance.delete<ApiEnvelope<{ archived: boolean; message: string }>>(
      `/saran/manage/kotak/${id}`
    );
    return res.data.data;
  },

  async duplicateKotak(id: string): Promise<SaranKotakAdmin> {
    const res = await axiosInstance.post<ApiEnvelope<SaranKotakAdmin>>(`/saran/manage/kotak/${id}/duplikat`);
    return res.data.data;
  },

  async upsertKategori(kotakId: string, payload: Record<string, unknown>): Promise<SaranKategoriItem> {
    const res = await axiosInstance.post<ApiEnvelope<SaranKategoriItem>>(
      `/saran/manage/kotak/${kotakId}/kategori`,
      payload
    );
    return res.data.data;
  },

  async deleteKategori(kotakId: string, kategoriId: string): Promise<void> {
    await axiosInstance.delete(`/saran/manage/kotak/${kotakId}/kategori/${kategoriId}`);
  },

  async setPetugas(
    kotakId: string,
    petugas: Array<{ user_id: string; kategori_id?: string | null }>
  ): Promise<{ count: number }> {
    const res = await axiosInstance.put<ApiEnvelope<{ count: number }>>(`/saran/manage/kotak/${kotakId}/petugas`, {
      petugas,
    });
    return res.data.data;
  },

  async getPetugasOptions(): Promise<SaranPetugasOption[]> {
    const res = await axiosInstance.get<ApiEnvelope<SaranPetugasOption[]>>('/saran/manage/petugas-options');
    return res.data.data || [];
  },

  async listPkksPresets(): Promise<SaranPkksPresetItem[]> {
    const res = await axiosInstance.get<ApiEnvelope<SaranPkksPresetItem[]>>('/saran/manage/pkks-presets');
    return res.data.data || [];
  },

  async instantiatePkksPreset(
    code: string,
    fase: 'MIDLINE' | 'ENDLINE' | 'UMUM' = 'UMUM'
  ): Promise<SaranKotakAdmin> {
    const res = await axiosInstance.post<ApiEnvelope<SaranKotakAdmin>>(
      `/saran/manage/pkks-presets/${encodeURIComponent(code)}/instantiate`,
      { fase }
    );
    return res.data.data;
  },

  async listInbox(params?: {
    kotak_id?: string;
    kategori_id?: string;
    unit_tujuan?: string;
    status?: string;
    prioritas?: string;
    search?: string;
    tahun_pelajaran?: string;
    semester_id?: string;
    moderasi?: string;
    overdue?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: SaranMasukItem[]; total: number; page: number; limit: number; total_pages: number }> {
    const res = await axiosInstance.get<
      ApiEnvelope<{ items: SaranMasukItem[]; total: number; page: number; limit: number; total_pages: number }>
    >('/saran/inbox', { params });
    return res.data.data;
  },

  async exportInboxCsv(params?: {
    kotak_id?: string;
    kategori_id?: string;
    status?: string;
    prioritas?: string;
    tahun_pelajaran?: string;
    semester_id?: string;
    moderasi?: string;
    overdue?: string;
  }): Promise<Blob> {
    const res = await axiosInstance.get<Blob>('/saran/inbox/export', {
      params,
      responseType: 'blob',
    });
    return res.data;
  },

  async getInboxStats(kotakId?: string, unitTujuan?: string): Promise<SaranStatsData> {
    const params: Record<string, string> = {};
    if (kotakId) params.kotak_id = kotakId;
    if (unitTujuan) params.unit_tujuan = unitTujuan;
    const res = await axiosInstance.get<ApiEnvelope<SaranStatsData>>('/saran/inbox/stats', {
      params: Object.keys(params).length > 0 ? params : undefined,
    });
    return res.data.data;
  },

  async getInboxDetail(id: string): Promise<SaranMasukItem> {
    const res = await axiosInstance.get<ApiEnvelope<SaranMasukItem>>(`/saran/inbox/${id}`);
    return res.data.data;
  },

  async updateInboxItem(
    id: string,
    payload: {
      status?: SaranStatus;
      prioritas?: SaranPrioritas;
      unit_tujuan?: string | null;
      ditugaskan_ke?: string | null;
      kategori_id?: string | null;
      tayang_portal?: boolean;
      flag_moderasi?: boolean;
    }
  ): Promise<SaranMasukItem> {
    const res = await axiosInstance.patch<ApiEnvelope<SaranMasukItem>>(`/saran/inbox/${id}`, payload);
    return res.data.data;
  },

  async addTanggapan(id: string, payload: { isi: string; is_internal?: boolean }): Promise<SaranTanggapanItem> {
    const res = await axiosInstance.post<ApiEnvelope<SaranTanggapanItem>>(`/saran/inbox/${id}/tanggapan`, payload);
    return res.data.data;
  },

  // ── Jalur Publik (Tanpa Login / QR Code) ──────────────────────────────────
  async publicGetBranding(tenantSlug?: string): Promise<{ name: string; logo_url: string | null; alamat: string | null }> {
    const res = await axiosInstance.get<ApiEnvelope<{ name: string; logo_url: string | null; alamat: string | null }>>(
      `${publicPrefix(tenantSlug)}/branding`
    );
    return res.data.data;
  },

  async publicListKotak(tenantSlug?: string): Promise<SaranKotakPublic[]> {
    const res = await axiosInstance.get<ApiEnvelope<SaranKotakPublic[]>>(`${publicPrefix(tenantSlug)}/kotak`);
    return res.data.data || [];
  },

  async publicGetKotakBySlug(slug: string, tenantSlug?: string): Promise<SaranKotakPublic> {
    const res = await axiosInstance.get<ApiEnvelope<SaranKotakPublic>>(
      `${publicPrefix(tenantSlug)}/kotak/${encodeURIComponent(slug)}`
    );
    return res.data.data;
  },

  async publicSubmitSaran(slug: string, payload: SaranSubmitPayload, tenantSlug?: string): Promise<SaranSubmitReceipt> {
    const res = await axiosInstance.post<ApiEnvelope<SaranSubmitReceipt>>(
      `${publicPrefix(tenantSlug)}/kotak/${encodeURIComponent(slug)}/kirim`,
      payload
    );
    return res.data.data;
  },

  async publicTrackKode(code: string, tenantSlug?: string): Promise<SaranTrackResult> {
    const res = await axiosInstance.get<ApiEnvelope<SaranTrackResult>>(
      `${publicPrefix(tenantSlug)}/lacak/${encodeURIComponent(code)}`
    );
    return res.data.data;
  },

  async publicListPublished(tenantSlug?: string): Promise<SaranPublishedItem[]> {
    const res = await axiosInstance.get<ApiEnvelope<SaranPublishedItem[]>>(`${publicPrefix(tenantSlug)}/tayang`);
    return res.data.data || [];
  },

  async publicUploadLampiran(file: File, tenantSlug?: string): Promise<SaranUploadResult> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await axiosInstance.post<ApiEnvelope<SaranUploadResult>>(`${publicPrefix(tenantSlug)}/upload`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },
};
