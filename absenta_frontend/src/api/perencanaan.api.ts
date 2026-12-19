import api from '@/lib/axiosInstance';

export type SnpCode =
  | 'ISI'
  | 'PROSES'
  | 'SKL'
  | 'PTK'
  | 'SARPRAS'
  | 'PENGELOLAAN'
  | 'PEMBIAYAAN'
  | 'PENILAIAN';

export type SumberDanaCode =
  | 'BOS_REGULER'
  | 'BOS_KINERJA'
  | 'BOPD'
  | 'KOMITE'
  | 'LAINNYA';

export const SNP_LABELS: Record<SnpCode, string> = {
  ISI: 'Standar Isi',
  PROSES: 'Standar Proses',
  SKL: 'Standar Kompetensi Lulusan',
  PTK: 'Standar PTK',
  SARPRAS: 'Standar Sarpras',
  PENGELOLAAN: 'Standar Pengelolaan',
  PEMBIAYAAN: 'Standar Pembiayaan',
  PENILAIAN: 'Standar Penilaian',
};

export const PBD_INDIKATOR_OPTIONS: Array<{ kode: string; label: string }> = [
  { kode: 'A1', label: 'A.1 Kemampuan Literasi' },
  { kode: 'A2', label: 'A.2 Kemampuan Numerasi' },
  { kode: 'A3', label: 'A.3 Karakter' },
  { kode: 'D1', label: 'D.1 Kualitas Pembelajaran' },
  { kode: 'D2', label: 'D.2 Refleksi & Perbaikan Pembelajaran' },
  { kode: 'D3', label: 'D.3 Kepemimpinan Pembelajaran' },
  { kode: 'D4', label: 'D.4 Iklim Keamanan Satuan Pendidikan' },
  { kode: 'D6', label: 'D.6 Iklim Kesetaraan Gender' },
  { kode: 'D8', label: 'D.8 Iklim Kebinekaan' },
  { kode: 'E1', label: 'E.1 Partisipasi Warga Satuan Pendidikan' },
];

export const SUMBER_DANA_LABELS: Record<SumberDanaCode, string> = {
  BOS_REGULER: 'BOS Reguler',
  BOS_KINERJA: 'BOS Kinerja',
  BOPD: 'BOPD',
  KOMITE: 'Komite / Masyarakat',
  LAINNYA: 'Sumber Lainnya',
};

export interface RkjmProgramItem {
  id: string;
  periode_mulai: number;
  periode_selesai: number;
  kode_snp: SnpCode;
  indikator_pbd?: string | null;
  nama_program: string;
  sasaran?: string | null;
  indikator_kinerja?: string | null;
  penanggung_jawab?: string | null;
  target_tahun_1: boolean;
  target_tahun_2: boolean;
  target_tahun_3: boolean;
  target_tahun_4: boolean;
  status: 'AKTIF' | 'SELESAI' | 'ARSIP';
  _count?: { RktKegiatan: number };
}

export interface RktKegiatanItem {
  id: string;
  tahun_pelajaran_id: string;
  rkjm_program_id?: string | null;
  kode_snp: SnpCode;
  indikator_pbd?: string | null;
  nama_kegiatan: string;
  tujuan?: string | null;
  indikator_keberhasilan?: string | null;
  penanggung_jawab?: string | null;
  bulan_pelaksanaan?: number[] | null;
  status: 'RENCANA' | 'BERJALAN' | 'TERLAKSANA' | 'DITUNDA';
  RkjmProgram?: { id: string; nama_program: string; periode_mulai: number; periode_selesai: number } | null;
  _count?: { RkasAnggaran: number };
}

export interface RkasAnggaranItem {
  id: string;
  tahun_pelajaran_id: string;
  rkt_kegiatan_id: string;
  kode_rekening?: string | null;
  uraian: string;
  sumber_dana: SumberDanaCode;
  volume: number;
  satuan: string;
  harga_satuan: number;
  total_anggaran: number;
  tw1: number;
  tw2: number;
  tw3: number;
  tw4: number;
  realisasi: number;
  status: 'RENCANA' | 'DISETUJUI' | 'TEREALISASI';
  catatan?: string | null;
  RktKegiatan?: {
    id: string;
    nama_kegiatan: string;
    kode_snp: SnpCode;
    indikator_pbd?: string | null;
    penanggung_jawab?: string | null;
  } | null;
}

export interface PerencanaanWorkspaceResponse {
  tahun_pelajaran: { id: string; tahun: string } | null;
  can_manage: boolean;
  summary: {
    total_rkjm: number;
    total_rkt: number;
    rkt_terlaksana: number;
    total_rkas_items: number;
    total_anggaran: number;
    total_realisasi: number;
    persen_serapan: number;
    per_sumber_dana: Record<string, { anggaran: number; realisasi: number; count: number }>;
    per_triwulan: { tw1: number; tw2: number; tw3: number; tw4: number };
  };
  rkjm: RkjmProgramItem[];
  rkt: RktKegiatanItem[];
  rkas: RkasAnggaranItem[];
}

export const perencanaanApi = {
  getWorkspace: async (params?: {
    tahunPelajaranId?: string;
    kodeSnp?: string;
    sumberDana?: string;
  }): Promise<PerencanaanWorkspaceResponse> => {
    const res = await api.get<{ success: boolean; data: PerencanaanWorkspaceResponse }>(
      '/perencanaan/workspace',
      { params }
    );
    return res.data.data;
  },

  createRkjm: async (payload: Partial<RkjmProgramItem>) => {
    const res = await api.post('/perencanaan/rkjm', payload);
    return res.data.data;
  },
  updateRkjm: async (id: string, payload: Partial<RkjmProgramItem>) => {
    const res = await api.put(`/perencanaan/rkjm/${id}`, payload);
    return res.data.data;
  },
  deleteRkjm: async (id: string) => {
    const res = await api.delete(`/perencanaan/rkjm/${id}`);
    return res.data.data;
  },

  createRkt: async (payload: Partial<RktKegiatanItem>) => {
    const res = await api.post('/perencanaan/rkt', payload);
    return res.data.data;
  },
  updateRkt: async (id: string, payload: Partial<RktKegiatanItem>) => {
    const res = await api.put(`/perencanaan/rkt/${id}`, payload);
    return res.data.data;
  },
  deleteRkt: async (id: string) => {
    const res = await api.delete(`/perencanaan/rkt/${id}`);
    return res.data.data;
  },

  createRkas: async (payload: Partial<RkasAnggaranItem>) => {
    const res = await api.post('/perencanaan/rkas', payload);
    return res.data.data;
  },
  updateRkas: async (id: string, payload: Partial<RkasAnggaranItem>) => {
    const res = await api.put(`/perencanaan/rkas/${id}`, payload);
    return res.data.data;
  },
  deleteRkas: async (id: string) => {
    const res = await api.delete(`/perencanaan/rkas/${id}`);
    return res.data.data;
  },

  // BKU & Realisasi Belanja (Bendahara BOS / BOPD)
  getBkuWorkspace: async (params?: {
    tahunPelajaranId?: string;
    sumberDana?: string;
    triwulan?: number;
    month?: number;
  }): Promise<BkuWorkspaceResponse> => {
    const res = await api.get<{ success: boolean; data: BkuWorkspaceResponse }>(
      '/perencanaan/bku',
      { params }
    );
    return res.data.data;
  },
  createBku: async (payload: Partial<BkuTransaksiItem>) => {
    const res = await api.post('/perencanaan/bku', payload);
    return res.data.data;
  },
  updateBku: async (id: string, payload: Partial<BkuTransaksiItem>) => {
    const res = await api.put(`/perencanaan/bku/${id}`, payload);
    return res.data.data;
  },
  deleteBku: async (id: string) => {
    const res = await api.delete(`/perencanaan/bku/${id}`);
    return res.data.data;
  },
  uploadBkuBukti: async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post('/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const url = res.data?.data?.url || res.data?.url;
    if (!url) throw new Error('Gagal mendapatkan URL berkas nota/kuitansi.');
    return String(url);
  },
  applyPreset: async (payload: {
    mode: 'RKJM_ONLY' | 'RKT_ONLY' | 'FULL_BUNDLE';
    tahun_pelajaran_id?: string;
  }): Promise<{
    mode: 'RKJM_ONLY' | 'RKT_ONLY' | 'FULL_BUNDLE';
    jenjang: string;
    periode: string;
    created_rkjm: number;
    created_rkt: number;
    created_rkas: number;
    skipped: number;
  }> => {
    const res = await api.post('/perencanaan/preset', payload);
    return res.data.data;
  },
};

export interface BkuTransaksiItem {
  id: string;
  tahun_pelajaran_id: string;
  rkas_anggaran_id?: string | null;
  sumber_dana: SumberDanaCode;
  jenis: 'PENERIMAAN' | 'PENGELUARAN';
  metode: 'BANK' | 'TUNAI';
  tanggal: string;
  triwulan: number;
  nomor_bukti?: string | null;
  uraian: string;
  nominal: number;
  pajak_ppn: number;
  pajak_pph: number;
  ntpn_pajak?: string | null;
  bukti_url?: string | null;
  catatan?: string | null;
  saldo_berjalan?: number;
  RkasAnggaran?: {
    id: string;
    uraian: string;
    sumber_dana: SumberDanaCode;
    total_anggaran: number;
    realisasi: number;
  } | null;
}

export interface BkuWorkspaceResponse {
  tahun_pelajaran: { id: string; tahun: string } | null;
  can_manage: boolean;
  summary: {
    total_penerimaan: number;
    total_pengeluaran: number;
    saldo_akhir: number;
    saldo_bank: number;
    saldo_tunai: number;
    total_pajak_ppn: number;
    total_pajak_pph: number;
    pajak_tersetor: number;
    pajak_belum_setor: number;
    count_pajak_belum_setor: number;
    count_tanpa_bukti: number;
    total_pagu_rkas: number;
    total_realisasi_rkas: number;
    persen_serapan: number;
    total_transaksi: number;
  };
  transactions: BkuTransaksiItem[];
  rkas_options: Array<{
    id: string;
    uraian: string;
    sumber_dana: SumberDanaCode;
    total_anggaran: number;
    realisasi: number;
    status: string;
    RktKegiatan?: { nama_kegiatan: string; kode_snp: SnpCode } | null;
  }>;
}
