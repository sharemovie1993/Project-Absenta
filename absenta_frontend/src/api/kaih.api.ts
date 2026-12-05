import apiClient from '../lib/axiosInstance';

export type KaihHabitKey =
  | 'bangun_pagi'
  | 'beribadah'
  | 'berolahraga'
  | 'makan_sehat'
  | 'gemar_belajar'
  | 'bermasyarakat'
  | 'tidur_cepat';

export interface KaihProgramConfig {
  is_active: boolean;
  program_label: string;
  start_date: string | null;
  end_date: string | null;
  require_photo: boolean;
  target_tingkat: string[];
  is_within_schedule: boolean;
  is_eligible_for_student?: boolean;
  effectively_open: boolean;
}

export interface KaihJournalEntry {
  id: string;
  tanggal: string;
  bangun_pagi: boolean;
  jam_bangun?: string | null;
  beribadah: boolean;
  catatan_ibadah?: string | null;
  berolahraga: boolean;
  catatan_olahraga?: string | null;
  makan_sehat: boolean;
  catatan_makan?: string | null;
  gemar_belajar: boolean;
  catatan_belajar?: string | null;
  bermasyarakat: boolean;
  catatan_masyarakat?: string | null;
  tidur_cepat: boolean;
  jam_tidur?: string | null;
  skor_harian: number;
  catatan_siswa?: string | null;
  foto_bukti_json?: Record<string, string> | null;
  verified_by_walas: boolean;
  verified_at?: string | null;
  catatan_verifikasi?: string | null;
}

export interface KaihMyJournalResponse {
  periode: { tahun_pelajaran_id: string; semester_id: string };
  siswa: {
    id: string;
    nis: string;
    nama_siswa: string;
    kelas: string;
    tingkat: number | null;
  };
  tanggal: string;
  today: string;
  entry: KaihJournalEntry | null;
  stats: {
    streak_hari: number;
    total_hari_isi: number;
    rata_skor: number;
    persentase_capaian: number;
    predikat: 'A' | 'B' | 'C' | 'D';
    predikat_label: string;
    habit_rates: Record<KaihHabitKey, number>;
    verified_count: number;
  };
  rekap_semester: {
    predikat: string;
    deskripsi_rapor: string | null;
    catatan_wali: string | null;
    is_locked: boolean;
  } | null;
  history: Array<{
    id: string;
    tanggal: string;
    skor_harian: number;
    bangun_pagi: boolean;
    beribadah: boolean;
    berolahraga: boolean;
    makan_sehat: boolean;
    gemar_belajar: boolean;
    bermasyarakat: boolean;
    tidur_cepat: boolean;
    verified_by_walas: boolean;
  }>;
}

export interface KaihMonitoringStudentRow {
  siswa_id: string;
  nis: string;
  nama_siswa: string;
  kelas_id: string;
  nama_kelas: string;
  tingkat: number | null;
  isi_hari_ini: boolean;
  skor_hari_ini: number | null;
  today_jurnal_id: string | null;
  today_verified: boolean;
  today_photo_count?: number;
  total_hari_isi: number;
  verified_hari: number;
  rata_skor: number;
  persentase_capaian: number;
  predikat: string;
  deskripsi_rapor: string;
  catatan_wali: string;
  is_locked: boolean;
}

export interface KaihMonitoringResponse {
  periode: { tahun_pelajaran_id: string; semester_id: string };
  tanggal: string;
  kpi: {
    total_siswa: number;
    sudah_isi_hari_ini: number;
    persentase_hari_ini: number;
    rata_skor_semester: number;
    total_terverifikasi: number;
    perlu_perhatian: number;
  };
  habit_breakdown: Array<{
    key: KaihHabitKey;
    label: string;
    shortLabel: string;
    persentase: number;
  }>;
  students: KaihMonitoringStudentRow[];
}

export interface KaihStudentDetailResponse {
  periode: { tahun_pelajaran_id: string; semester_id: string };
  siswa: {
    id: string;
    nis: string;
    nama_siswa: string;
    kelas?: { id: string; nama_kelas: string; tingkat: number | null } | null;
  };
  stats: {
    total_hari_isi: number;
    rata_skor: number;
    persentase_capaian: number;
    predikat: 'A' | 'B' | 'C' | 'D';
    habit_rates: Record<KaihHabitKey, number>;
  };
  rekap: {
    predikat: 'A' | 'B' | 'C' | 'D';
    deskripsi_rapor: string | null;
    catatan_wali: string | null;
    is_locked: boolean;
  };
  entries: KaihJournalEntry[];
}

export const kaihApi = {
  getConfig: async () => {
    const res = await apiClient.get<{ success: boolean; data: KaihProgramConfig }>('/kesiswaan/kaih/config');
    return res.data.data;
  },

  updateConfig: async (payload: {
    is_active: boolean;
    program_label?: string;
    start_date?: string | null;
    end_date?: string | null;
    require_photo?: boolean;
    target_tingkat?: string[];
  }) => {
    const res = await apiClient.put<{ success: boolean; data: KaihProgramConfig; message?: string }>(
      '/kesiswaan/kaih/config',
      payload
    );
    return res.data;
  },

  getMyJournal: async (params?: { tanggal?: string; tahun_pelajaran_id?: string; semester_id?: string }) => {
    const res = await apiClient.get<{ success: boolean; data: KaihMyJournalResponse }>('/kesiswaan/kaih/my-journal', {
      params,
    });
    return res.data.data;
  },

  upsertMyJournal: async (payload: {
    tanggal?: string;
    tahun_pelajaran_id?: string;
    semester_id?: string;
    bangun_pagi: boolean;
    jam_bangun?: string | null;
    beribadah: boolean;
    catatan_ibadah?: string | null;
    berolahraga: boolean;
    catatan_olahraga?: string | null;
    makan_sehat: boolean;
    catatan_makan?: string | null;
    gemar_belajar: boolean;
    catatan_belajar?: string | null;
    bermasyarakat: boolean;
    catatan_masyarakat?: string | null;
    tidur_cepat: boolean;
    jam_tidur?: string | null;
    catatan_siswa?: string | null;
    foto_bukti_json?: Record<string, string> | null;
  }) => {
    const res = await apiClient.post<{ success: boolean; data: KaihJournalEntry; message?: string }>(
      '/kesiswaan/kaih/my-journal',
      payload
    );
    return res.data;
  },

  getMonitoring: async (params?: {
    tahun_pelajaran_id?: string;
    semester_id?: string;
    kelas_id?: string;
    tingkat?: string;
    tanggal?: string;
    search?: string;
  }) => {
    const res = await apiClient.get<{ success: boolean; data: KaihMonitoringResponse }>('/kesiswaan/kaih/monitoring', {
      params,
    });
    return res.data.data;
  },

  getStudentDetail: async (
    siswaId: string,
    params?: { tahun_pelajaran_id?: string; semester_id?: string }
  ) => {
    const res = await apiClient.get<{ success: boolean; data: KaihStudentDetailResponse }>(
      `/kesiswaan/kaih/students/${siswaId}`,
      { params }
    );
    return res.data.data;
  },

  verifyEntries: async (payload: { jurnal_ids: string[]; verified: boolean; catatan_verifikasi?: string }) => {
    const res = await apiClient.post<{ success: boolean; data: { updated: number }; message?: string }>(
      '/kesiswaan/kaih/verify',
      payload
    );
    return res.data;
  },

  saveRekap: async (payload: {
    siswa_id: string;
    tahun_pelajaran_id?: string;
    semester_id?: string;
    predikat?: 'A' | 'B' | 'C' | 'D';
    deskripsi_rapor?: string;
    catatan_wali?: string;
    is_locked?: boolean;
  }) => {
    const res = await apiClient.post<{ success: boolean; data: any; message?: string }>(
      '/kesiswaan/kaih/rekap',
      payload
    );
    return res.data;
  },

  autoGenerateNarratives: async (payload: {
    kelas_id?: string;
    tahun_pelajaran_id?: string;
    semester_id?: string;
  }) => {
    const res = await apiClient.post<{
      success: boolean;
      data: { generated: number; total_students: number };
      message?: string;
    }>('/kesiswaan/kaih/auto-generate', payload);
    return res.data;
  },

  uploadPhoto: async (file: File): Promise<string> => {
    // Kompresi otomatis di sisi klien (maks 960px, JPEG 0.75) agar cepat & hemat storage
    const { blob, dataUrl } = await new Promise<{ blob: Blob; dataUrl: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file foto'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('File bukan gambar yang valid'));
        img.onload = () => {
          const maxDim = 960;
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
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.75);
          canvas.toBlob(
            (b) => {
              if (!b) {
                reject(new Error('Gagal mengompresi foto'));
                return;
              }
              resolve({ blob: b, dataUrl: compressedDataUrl });
            },
            'image/jpeg',
            0.75
          );
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

    try {
      const formData = new FormData();
      formData.append('file', blob, `kaih-${Date.now()}.jpg`);
      const res = await apiClient.post<any>('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const uploadedUrl = res.data?.url || res.data?.data?.url || res.data?.path;
      if (typeof uploadedUrl === 'string' && uploadedUrl.length > 0) {
        return uploadedUrl;
      }
    } catch {
      // Fallback aman ke compressed data URL (<150KB) jika endpoint upload sedang sibuk
    }
    return dataUrl;
  },
};
