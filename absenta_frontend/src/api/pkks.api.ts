import axiosInstance from '@/lib/axiosInstance';
import type { PkksBuktiKategoriCode, PkksSubIndikatorCode } from '@/constants/pkksD3Indicators';

export type PkksSiklusStatus =
  | 'PERENCANAAN'
  | 'BASELINE'
  | 'MIDLINE'
  | 'ENDLINE'
  | 'PENILAIAN_SELESAI';

export type PkksTahapStatus = 'BELUM' | 'PROSES' | 'SELESAI';

export type PkksBuktiVerifikasiStatus =
  | 'DRAFT'
  | 'SIAP'
  | 'TERVERIFIKASI_PENGAWAS'
  | 'PERLU_REVISI';

export interface PkksTargetPerilakuItem {
  id: string;
  teks: string;
  target_terpenuhi: boolean;
}

export interface PkksKompetensiItem {
  id: string;
  kegiatan: string;
  poin_jam: number;
  status: 'RENCANA' | 'PROSES' | 'SELESAI';
  bukti_url?: string | null;
  refleksi?: string | null;
}

export interface PkksBerakhlakItem {
  kode: string;
  aspek: string;
  perwujudan: string;
  catatan: string;
}

export interface PkksBuktiDukungItem {
  id: string;
  tenant_id: string;
  siklus_id: string;
  kategori: PkksBuktiKategoriCode | string;
  judul: string;
  deskripsi?: string | null;
  sumber_modul: string;
  referensi_data?: Record<string, unknown> | null;
  file_url?: string | null;
  tautan_eksternal?: string | null;
  status_verifikasi: PkksBuktiVerifikasiStatus;
  catatan_pengawas?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PkksVisitasiCatatanItem {
  id: string;
  siklus_id: string;
  nama_pengawas: string;
  jabatan_pengawas?: string | null;
  tahap: 'BASELINE' | 'MIDLINE' | 'ENDLINE' | 'UMUM';
  isi_catatan: string;
  rekomendasi?: string | null;
  created_at: string;
}

export interface PkksSiklusData {
  id: string;
  judul_periode: string;
  status_siklus: PkksSiklusStatus;
  tahun_pelajaran_id?: string;
  semester_id?: string;
  kepsek_nama?: string | null;
  kepsek_nip?: string | null;
  pengawas_nama?: string | null;
  pengawas_nip?: string | null;
  pengawas_jabatan?: string | null;
  pejabat_penilai_nama?: string | null;
  pejabat_penilai_nip?: string | null;
  pejabat_penilai_jabatan?: string | null;
  sub_indikator_d3: PkksSubIndikatorCode;
  target_perilaku?: PkksTargetPerilakuItem[] | null;
  rencana_kompetensi?: PkksKompetensiItem[] | null;
  perilaku_berakhlak?: PkksBerakhlakItem[] | null;
  baseline_tanggal?: string | null;
  baseline_fokus_diskusi?: string | null;
  baseline_catatan_observasi?: string | null;
  baseline_status: PkksTahapStatus;
  midline_tanggal?: string | null;
  midline_rencana_tindak_lanjut?: string | null;
  midline_pelaksanaan_catatan?: string | null;
  midline_kotak_saran_id?: string | null;
  midline_status: PkksTahapStatus;
  endline_tanggal?: string | null;
  endline_refleksi_capaian?: string | null;
  endline_tantangan?: string | null;
  endline_rencana_berkelanjutan?: string | null;
  endline_kotak_saran_id?: string | null;
  endline_status: PkksTahapStatus;
  rating_praktik_kinerja?: string | null;
  rating_perilaku_kerja?: string | null;
  predikat_kinerja?: string | null;
  catatan_tim_kinerja?: string | null;
  visitasi_enabled?: boolean;
  visitasi_token?: string | null;
  visitasi_kode_akses?: string | null;
  visitasi_expires_at?: string | null;
  TahunPelajaran?: { id: string; tahun: string };
  Semester?: { id: string; nama_semester: string };
  BuktiDukung: PkksBuktiDukungItem[];
  CatatanVisitasi: PkksVisitasiCatatanItem[];
}

export interface PkksRefleksiSummary {
  kotak_id: string;
  slug: string;
  nama: string;
  is_active: boolean;
  total_responden: number;
  total_selesai: number;
  indeks_rata_rata: number | null;
  per_aspek: Array<{
    key: string;
    label: string;
    rata_rata: number | null;
    jumlah_responden: number;
  }>;
}

export interface PkksLiveRadar {
  kosp: {
    tersedia: boolean;
    has_visi_misi: boolean;
    has_karakteristik: boolean;
    has_dokumen_html: boolean;
    updated_at?: string | null;
  };
  perencanaan_sekolah?: {
    total_rkjm: number;
    total_rkt: number;
    rkt_terlaksana: number;
    total_rkas_items: number;
    total_anggaran: number;
    total_realisasi: number;
    tersedia: boolean;
  };
  kehadiran_guru: {
    total_guru: number;
    total_sesi_kbm: number;
    total_catatan: number;
    hadir: number;
    terlambat: number;
    izin_sakit: number;
    alpa: number;
    persen_kehadiran: number | null;
  };
  supervisi: {
    total_jadwal: number;
    selesai: number;
    refleksi_mandiri: number;
    rata_nilai: number | null;
    total_perangkat_ajar: number;
  };
  rapat_kombel: {
    total_rapat: number;
    selesai: number;
    sosialisasi_kombel: number;
    dengan_notulen: number;
  };
  ppid_persuratan: {
    total_ppid_published: number;
    total_surat_keluar: number;
    dokumen: Array<{
      id: string;
      nomor_dokumen: string;
      judul: string;
      kategori_bidang: string;
      klasifikasi: string;
      tahun: number;
      file_url?: string | null;
    }>;
  };
  refleksi_warga: {
    total_saran_masuk: number;
    selesai_ditindaklanjuti: number;
    midline: PkksRefleksiSummary | null;
    endline: PkksRefleksiSummary | null;
  };
}

export interface PkksStageRequirement {
  key: string;
  label: string;
  met: boolean;
  target_tab: 'perencanaan' | 'siklus' | 'penilaian';
}

export interface PkksStageProgress {
  id: PkksSiklusStatus;
  label: string;
  completed: boolean;
  is_current: boolean;
  target_tab: 'perencanaan' | 'siklus' | 'penilaian';
  requirements: PkksStageRequirement[];
}

export interface PkksSiklusProgression {
  computed_status: PkksSiklusStatus;
  stages: PkksStageProgress[];
  current_stage_requirements: PkksStageRequirement[];
  next_missing: PkksStageRequirement[];
}

export interface PkksWorkspaceResponse {
  siklus: PkksSiklusData;
  siklus_progression?: PkksSiklusProgression;
  live_radar: PkksLiveRadar;
  kotak_saran_options: Array<{
    id: string;
    slug: string;
    nama: string;
    is_active: boolean;
    audiens: string[];
  }>;
  can_manage: boolean;
}

export interface PkksPublicVisitasiResponse {
  requires_pin: boolean;
  pin_invalid?: boolean;
  school_name?: string;
  judul_periode?: string;
  sekolah?: {
    nama: string;
    npsn?: string | null;
    jenjang?: string | null;
    alamat?: string | null;
    kota?: string | null;
    provinsi?: string | null;
    telepon?: string | null;
    email?: string | null;
    website?: string | null;
    kepala_sekolah?: string | null;
    nip_kepala?: string | null;
    logo_url?: string | null;
  };
  siklus?: PkksSiklusData;
  live_radar?: PkksLiveRadar;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  message?: string;
}

export const pkksApi = {
  async getWorkspace(params?: { tahunPelajaranId?: string; semesterId?: string }): Promise<PkksWorkspaceResponse> {
    const res = await axiosInstance.get<ApiEnvelope<PkksWorkspaceResponse>>('/pkks/workspace', { params });
    return res.data.data;
  },

  async updateSiklus(siklusId: string, payload: Record<string, unknown>): Promise<PkksSiklusData> {
    const res = await axiosInstance.put<ApiEnvelope<PkksSiklusData>>(`/pkks/siklus/${siklusId}`, payload);
    return res.data.data;
  },

  async syncAutoBukti(siklusId: string): Promise<PkksBuktiDukungItem[]> {
    const res = await axiosInstance.post<ApiEnvelope<PkksBuktiDukungItem[]>>(`/pkks/siklus/${siklusId}/sync-auto`);
    return res.data.data;
  },

  async spawnAndLinkSurvey(
    siklusId: string,
    fase: 'MIDLINE' | 'ENDLINE'
  ): Promise<{ kotak: { id: string; nama: string; slug: string }; siklus: PkksSiklusData }> {
    const res = await axiosInstance.post<
      ApiEnvelope<{ kotak: { id: string; nama: string; slug: string }; siklus: PkksSiklusData }>
    >(`/pkks/siklus/${siklusId}/spawn-survey`, { fase });
    return res.data.data;
  },

  async createBukti(siklusId: string, payload: Record<string, unknown>): Promise<PkksBuktiDukungItem> {
    const res = await axiosInstance.post<ApiEnvelope<PkksBuktiDukungItem>>(`/pkks/siklus/${siklusId}/bukti`, payload);
    return res.data.data;
  },

  async updateBukti(buktiId: string, payload: Record<string, unknown>): Promise<PkksBuktiDukungItem> {
    const res = await axiosInstance.put<ApiEnvelope<PkksBuktiDukungItem>>(`/pkks/bukti/${buktiId}`, payload);
    return res.data.data;
  },

  async deleteBukti(buktiId: string): Promise<void> {
    await axiosInstance.delete(`/pkks/bukti/${buktiId}`);
  },

  async configureVisitasiToken(
    siklusId: string,
    payload: { enabled?: boolean; regenerate?: boolean; kode_akses?: string | null; expires_in_days?: number | null }
  ): Promise<{
    id: string;
    visitasi_enabled: boolean;
    visitasi_token: string | null;
    visitasi_kode_akses: string | null;
    visitasi_expires_at: string | null;
  }> {
    const res = await axiosInstance.post<
      ApiEnvelope<{
        id: string;
        visitasi_enabled: boolean;
        visitasi_token: string | null;
        visitasi_kode_akses: string | null;
        visitasi_expires_at: string | null;
      }>
    >(`/pkks/siklus/${siklusId}/visitasi-token`, payload);
    return res.data.data;
  },

  async uploadFile(file: File): Promise<{ url: string; filename: string; mimetype: string; size_bytes: number }> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await axiosInstance.post<
      ApiEnvelope<{ url: string; filename: string; mimetype: string; size_bytes: number }>
    >('/pkks/upload', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  async getPublicVisitasi(token: string, pin?: string): Promise<PkksPublicVisitasiResponse> {
    const res = await axiosInstance.get<ApiEnvelope<PkksPublicVisitasiResponse>>(
      `/public/pkks/visitasi/${encodeURIComponent(token)}`,
      { params: pin ? { pin } : undefined }
    );
    return res.data.data;
  },

  async submitPublicVisitasiCatatan(
    token: string,
    payload: {
      pin?: string;
      nama_pengawas: string;
      jabatan_pengawas?: string;
      tahap: 'BASELINE' | 'MIDLINE' | 'ENDLINE' | 'UMUM';
      isi_catatan: string;
      rekomendasi?: string;
    }
  ): Promise<PkksVisitasiCatatanItem> {
    const res = await axiosInstance.post<ApiEnvelope<PkksVisitasiCatatanItem>>(
      `/public/pkks/visitasi/${encodeURIComponent(token)}/catatan`,
      payload
    );
    return res.data.data;
  },
};
