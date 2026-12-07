import apiClient from '../../lib/axiosInstance';

export type EkologiAspekPrlh =
  | 'KEBERSIHAN_SANITASI'
  | 'PENGELOLAAN_SAMPAH'
  | 'PENANAMAN_TANAMAN'
  | 'KONSERVASI_AIR'
  | 'KONSERVASI_ENERGI'
  | 'INOVASI_AKSI';

export type EkologiAksiStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export type EkologiJenisSampah =
  | 'ORGANIK'
  | 'PLASTIK'
  | 'KERTAS'
  | 'LOGAM_KACA'
  | 'LIMBAH_BENGKEL_B3'
  | 'LAINNYA';

export const EKOLOGI_PRLH_OPTIONS: Array<{ value: EkologiAspekPrlh; label: string; shortLabel: string }> = [
  { value: 'KEBERSIHAN_SANITASI', label: 'Kebersihan, Sanitasi & Drainase', shortLabel: 'Kebersihan & Sanitasi' },
  { value: 'PENGELOLAAN_SAMPAH', label: 'Pengelolaan Sampah (3R)', shortLabel: 'Sampah 3R' },
  { value: 'PENANAMAN_TANAMAN', label: 'Penanaman & Pemeliharaan Tanaman', shortLabel: 'Tanaman' },
  { value: 'KONSERVASI_AIR', label: 'Konservasi Air', shortLabel: 'Konservasi Air' },
  { value: 'KONSERVASI_ENERGI', label: 'Konservasi Energi', shortLabel: 'Konservasi Energi' },
  { value: 'INOVASI_AKSI', label: 'Inovasi & Aksi Lingkungan', shortLabel: 'Inovasi PRLH' },
];

export const EKOLOGI_SAMPAH_LABELS: Record<EkologiJenisSampah, string> = {
  ORGANIK: 'Sampah Organik (Kompos)',
  PLASTIK: 'Plastik / Botol PET',
  KERTAS: 'Kertas & Kardus',
  LOGAM_KACA: 'Logam & Kaca',
  LIMBAH_BENGKEL_B3: 'Limbah Bengkel / B3',
  LAINNYA: 'Lainnya',
};

export interface EkologiConfig {
  id: string | null;
  tahun_pelajaran_id: string;
  semester_id: string | null;
  is_enabled: boolean;
  bobot_aksi: number;
  bobot_zona: number;
  bobot_sampah: number;
  bobot_tanaman: number;
  target_aksi_sem: number;
  target_sampah_kg: number;
  sk_tim_nomor: string | null;
  koordinator_guru_id: string | null;
}

export interface EkologiOverviewResponse {
  period: { tahun_pelajaran_id: string; semester_id: string };
  kpi: {
    total_siswa_aktif: number;
    total_kader: number;
    rasio_kader_persen: number;
    total_sampah_kg: number;
    total_poin_sampah: number;
    total_nilai_sampah_rp: number;
    total_tanaman: number;
    tanaman_sehat: number;
    total_aksi_verified: number;
    total_aksi_pending: number;
    total_aksi_rejected: number;
    rata_skor_zona: number;
    total_inspeksi: number;
    total_zona_aktif: number;
  };
  breakdown_prlh: Array<{ aspek: EkologiAspekPrlh; label: string; jumlah_aksi: number }>;
  breakdown_sampah: Array<{ jenis_sampah: EkologiJenisSampah; berat_kg: number; jumlah_transaksi: number }>;
  leaderboard_green_class: Array<{
    key: string;
    label: string;
    kelas_id: string | null;
    total_inspeksi: number;
    rata_skor: number;
    rata_kebersihan: number;
    rata_sanitasi: number;
    rata_air: number;
    rata_energi: number;
  }>;
}

export interface EkologiZonaItem {
  id: string;
  nama_zona: string;
  kategori_zona: string;
  kelas_id?: string | null;
  jurusan_id?: string | null;
  pic_guru_id?: string | null;
  pic_guru_nama?: string | null;
  jurusan_nama?: string | null;
  is_active: boolean;
  Kelas?: { id: string; nama_kelas: string; tingkat?: number } | null;
  _count?: { Inspeksi: number; Tanaman: number };
}

export interface EkologiKaderItem {
  id: string;
  tahun_pelajaran_id: string;
  siswa_id: string;
  kelas_id?: string | null;
  divisi: string;
  jabatan: string;
  is_active: boolean;
  Siswa?: { id: string; nama_siswa: string; nis: string; kelas_id?: string | null } | null;
  Kelas?: { id: string; nama_kelas: string } | null;
}

export interface EkologiInspeksiItem {
  id: string;
  zona_id: string;
  kelas_id?: string | null;
  tanggal: string;
  skor_kebersihan: number;
  skor_sanitasi: number;
  skor_air: number;
  skor_energi: number;
  skor_total: number;
  catatan?: string | null;
  foto_bukti_url?: string | null;
  Zona?: {
    id: string;
    nama_zona: string;
    kategori_zona: string;
    Kelas?: { id: string; nama_kelas: string } | null;
  } | null;
}

export interface EkologiBankSampahItem {
  id: string;
  tanggal: string;
  siswa_id?: string | null;
  kelas_id: string;
  jenis_sampah: EkologiJenisSampah;
  metode_3r: string;
  berat_kg: number;
  poin_ekologi: number;
  nilai_estimasi_rp: number;
  keterangan?: string | null;
  Siswa?: { id: string; nama_siswa: string; nis: string } | null;
  Kelas?: { id: string; nama_kelas: string } | null;
}

export interface EkologiTanamanItem {
  id: string;
  zona_id?: string | null;
  kelas_id?: string | null;
  siswa_id?: string | null;
  nama_tanaman: string;
  jenis_tanaman: string;
  jumlah: number;
  tanggal_tanam: string;
  kondisi_terakhir: 'SEHAT' | 'PERLU_RAWAT' | 'MATI' | string;
  last_checked_at?: string | null;
  foto_terakhir_url?: string | null;
  Zona?: { id: string; nama_zona: string } | null;
  Siswa?: { id: string; nama_siswa: string; nis: string } | null;
}

export interface EkologiAksiItem {
  id: string;
  siswa_id: string;
  kelas_id: string;
  tanggal: string;
  aspek_prlh: EkologiAspekPrlh;
  judul_aksi: string;
  deskripsi?: string | null;
  foto_sebelum_url?: string | null;
  foto_sesudah_url?: string | null;
  status: EkologiAksiStatus;
  poin: number;
  catatan_verifikasi?: string | null;
  Siswa?: { id: string; nama_siswa: string; nis: string } | null;
  Kelas?: { id: string; nama_kelas: string } | null;
}

export interface EkologiRekapRow {
  siswa_id: string;
  nama_siswa: string;
  nis: string;
  kelas_id: string;
  total_aksi_verified: number;
  total_sampah_kg: number;
  rata_skor_zona: number;
  skor_tanaman: number;
  skor_akhir: number;
  predikat: 'A' | 'B' | 'C' | 'D' | string;
  deskripsi_rapor: string;
  is_locked: boolean;
}

export interface EkologiExOfficioPerson {
  assignment_id: string;
  guru_id: string | null;
  user_id: string;
  nama: string;
  nip: string | null;
  foto?: string | null;
  jabatan: string;
}

export interface EkologiPanitiaMember {
  id: string;
  user_id: string;
  guru_id: string | null;
  nama: string;
  nip: string | null;
  foto?: string | null;
  position_code: string;
  position_name: string;
  is_leader: boolean;
  role_type: string;
  custom_title: string;
}

export interface EkologiKepanitiaanResponse {
  ex_officio: {
    penanggung_jawab: EkologiExOfficioPerson | null;
    pengarah: EkologiExOfficioPerson | null;
    mitra_sarpras: EkologiExOfficioPerson | null;
  };
  panitia: EkologiPanitiaMember[];
}

export const ekologiApi = {
  getConfig: async (params?: { tahun_pelajaran_id?: string; semester_id?: string }): Promise<EkologiConfig> => {
    const res = await apiClient.get('/kesiswaan/ekologi/config', { params });
    return res.data.data;
  },

  updateConfig: async (payload: Partial<EkologiConfig>): Promise<{ data: EkologiConfig; message: string }> => {
    const res = await apiClient.put('/kesiswaan/ekologi/config', payload);
    return res.data;
  },

  getOverview: async (params?: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; jurusan_id?: string }): Promise<EkologiOverviewResponse> => {
    const res = await apiClient.get('/kesiswaan/ekologi/overview', { params });
    return res.data.data;
  },

  listZonas: async (params?: { kelas_id?: string; jurusan_id?: string }): Promise<EkologiZonaItem[]> => {
    const res = await apiClient.get('/kesiswaan/ekologi/zonas', { params });
    return res.data.data;
  },

  createZona: async (payload: {
    nama_zona: string;
    kategori_zona: string;
    kelas_id?: string | null;
    jurusan_id?: string | null;
    pic_guru_id?: string | null;
  }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/zonas', payload);
    return res.data;
  },

  updateZona: async (
    id: string,
    payload: {
      nama_zona?: string;
      kategori_zona?: string;
      kelas_id?: string | null;
      jurusan_id?: string | null;
      pic_guru_id?: string | null;
      is_active?: boolean;
    }
  ) => {
    const res = await apiClient.patch(`/kesiswaan/ekologi/zonas/${id}`, payload);
    return res.data;
  },

  autoGenerateZonas: async (payload?: {
    include_bengkel?: boolean;
    include_sarpras?: boolean;
    include_umum_defaults?: boolean;
  }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/zonas/auto-generate', payload || {});
    return res.data;
  },

  deleteZona: async (id: string) => {
    const res = await apiClient.delete(`/kesiswaan/ekologi/zonas/${id}`);
    return res.data;
  },

  listKaders: async (params?: { tahun_pelajaran_id?: string; kelas_id?: string; jurusan_id?: string }): Promise<{
    kaders: EkologiKaderItem[];
    total_kader: number;
    total_siswa_aktif: number;
    rasio_persen: number;
  }> => {
    const res = await apiClient.get('/kesiswaan/ekologi/kaders', { params });
    return res.data.data;
  },

  addKader: async (payload: { tahun_pelajaran_id?: string; siswa_id: string; kelas_id?: string | null; divisi: string; jabatan: string }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/kaders', payload);
    return res.data;
  },

  removeKader: async (id: string) => {
    const res = await apiClient.delete(`/kesiswaan/ekologi/kaders/${id}`);
    return res.data;
  },

  listInspeksi: async (params?: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; jurusan_id?: string; zona_id?: string }): Promise<EkologiInspeksiItem[]> => {
    const res = await apiClient.get('/kesiswaan/ekologi/inspeksi', { params });
    return res.data.data;
  },

  upsertInspeksi: async (payload: {
    tahun_pelajaran_id?: string;
    semester_id?: string;
    zona_id: string;
    kelas_id?: string | null;
    tanggal?: string;
    skor_kebersihan: number;
    skor_sanitasi: number;
    skor_air: number;
    skor_energi: number;
    catatan?: string | null;
    foto_bukti_url?: string | null;
  }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/inspeksi', payload);
    return res.data;
  },

  listBankSampah: async (params?: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; jurusan_id?: string; siswa_id?: string }): Promise<EkologiBankSampahItem[]> => {
    const res = await apiClient.get('/kesiswaan/ekologi/bank-sampah', { params });
    return res.data.data;
  },

  createBankSampah: async (payload: {
    tahun_pelajaran_id?: string;
    semester_id?: string;
    tanggal?: string;
    siswa_id?: string | null;
    kelas_id: string;
    jenis_sampah: EkologiJenisSampah;
    metode_3r: string;
    berat_kg: number;
    poin_ekologi?: number;
    nilai_estimasi_rp?: number;
    keterangan?: string | null;
  }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/bank-sampah', payload);
    return res.data;
  },

  deleteBankSampah: async (id: string) => {
    const res = await apiClient.delete(`/kesiswaan/ekologi/bank-sampah/${id}`);
    return res.data;
  },

  listTanaman: async (params?: { tahun_pelajaran_id?: string; kelas_id?: string; jurusan_id?: string; kondisi?: string }): Promise<EkologiTanamanItem[]> => {
    const res = await apiClient.get('/kesiswaan/ekologi/tanaman', { params });
    return res.data.data;
  },

  createTanaman: async (payload: {
    tahun_pelajaran_id?: string;
    zona_id?: string | null;
    kelas_id?: string | null;
    siswa_id?: string | null;
    nama_tanaman: string;
    jenis_tanaman: string;
    jumlah: number;
    tanggal_tanam?: string;
    kondisi_terakhir?: string;
    foto_terakhir_url?: string | null;
  }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/tanaman', payload);
    return res.data;
  },

  updateTanaman: async (id: string, payload: Partial<EkologiTanamanItem>) => {
    const res = await apiClient.patch(`/kesiswaan/ekologi/tanaman/${id}`, payload);
    return res.data;
  },

  deleteTanaman: async (id: string) => {
    const res = await apiClient.delete(`/kesiswaan/ekologi/tanaman/${id}`);
    return res.data;
  },

  listAksi: async (params?: {
    tahun_pelajaran_id?: string;
    semester_id?: string;
    kelas_id?: string;
    jurusan_id?: string;
    status?: EkologiAksiStatus | string;
    aspek_prlh?: EkologiAspekPrlh | string;
    my_only?: boolean;
  }): Promise<EkologiAksiItem[]> => {
    const res = await apiClient.get('/kesiswaan/ekologi/aksi', { params });
    return res.data.data;
  },

  createAksi: async (payload: {
    tahun_pelajaran_id?: string;
    semester_id?: string;
    siswa_id?: string;
    kelas_id?: string;
    tanggal?: string;
    aspek_prlh: EkologiAspekPrlh;
    judul_aksi: string;
    deskripsi?: string | null;
    foto_sebelum_url?: string | null;
    foto_sesudah_url?: string | null;
    poin?: number;
  }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/aksi', payload);
    return res.data;
  },

  verifyAksi: async (payload: {
    ids: string[];
    status: 'VERIFIED' | 'REJECTED';
    catatan_verifikasi?: string | null;
    poin?: number;
  }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/aksi/verify', payload);
    return res.data;
  },

  getMyPortal: async () => {
    const res = await apiClient.get('/kesiswaan/ekologi/my-portal');
    return res.data.data;
  },

  getRekap: async (params?: { kelas_id?: string; tahun_pelajaran_id?: string; semester_id?: string }): Promise<{
    period: { tahun_pelajaran_id: string; semester_id: string };
    kelas_id: string | null;
    rows: EkologiRekapRow[];
  }> => {
    const res = await apiClient.get('/kesiswaan/ekologi/rekap', { params });
    return res.data.data;
  },

  autoGenerateRekap: async (payload: { kelas_id?: string; tahun_pelajaran_id?: string; semester_id?: string }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/rekap/auto-generate', payload);
    return res.data;
  },

  saveSingleRekap: async (payload: {
    siswa_id: string;
    kelas_id?: string | null;
    tahun_pelajaran_id?: string;
    semester_id?: string;
    predikat?: 'A' | 'B' | 'C' | 'D';
    deskripsi_rapor?: string | null;
  }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/rekap/save', payload);
    return res.data;
  },

  lockRekap: async (payload: {
    kelas_id?: string;
    siswa_id?: string;
    tahun_pelajaran_id?: string;
    semester_id?: string;
    is_locked: boolean;
  }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/rekap/lock', payload);
    return res.data;
  },

  getPortfolioReport: async (params?: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; jurusan_id?: string }) => {
    const res = await apiClient.get('/kesiswaan/ekologi/portfolio-report', { params });
    return res.data.data;
  },

  getKepanitiaan: async (): Promise<EkologiKepanitiaanResponse> => {
    const res = await apiClient.get('/kesiswaan/ekologi/kepanitiaan');
    return res.data.data;
  },

  assignPanitia: async (payload: { guru_id: string; role_type: string; custom_title?: string }) => {
    const res = await apiClient.post('/kesiswaan/ekologi/kepanitiaan/assign', payload);
    return res.data;
  },

  removePanitia: async (id: string) => {
    const res = await apiClient.delete(`/kesiswaan/ekologi/kepanitiaan/${id}`);
    return res.data;
  },

  uploadPhoto: async (file: File): Promise<string> => {
    const { blob, dataUrl } = await new Promise<{ blob: Blob; dataUrl: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file foto'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('File bukan gambar yang valid'));
        img.onload = () => {
          const maxDim = 1080;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas tidak tersedia'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.78);
          canvas.toBlob(
            (b) => {
              if (!b) {
                reject(new Error('Gagal mengompresi foto'));
                return;
              }
              resolve({ blob: b, dataUrl: compressedDataUrl });
            },
            'image/jpeg',
            0.78
          );
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

    try {
      const formData = new FormData();
      formData.append('file', blob, `ekologi-${Date.now()}.jpg`);
      const res = await apiClient.post<any>('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const uploadedUrl = res.data?.url || res.data?.data?.url || res.data?.path;
      if (typeof uploadedUrl === 'string' && uploadedUrl.length > 0) {
        return uploadedUrl;
      }
    } catch {
      // Fallback aman ke compressed data URL (<200KB)
    }
    return dataUrl;
  },
};
