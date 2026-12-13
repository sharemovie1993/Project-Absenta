import api from '../lib/axiosInstance';

// ── Query Key Factory ──────────────────────────────────────────────────────
export const kesiswaanQueryKeys = {
  all: ['kesiswaan'] as const,
  pelanggaran: () => [...kesiswaanQueryKeys.all, 'pelanggaran'] as const,
  pelanggaranList: (filters: Record<string, any>) => [...kesiswaanQueryKeys.pelanggaran(), 'list', filters] as const,
  jenisPelanggaran: () => [...kesiswaanQueryKeys.all, 'jenis-pelanggaran'] as const,
  prestasi: () => [...kesiswaanQueryKeys.all, 'prestasi'] as const,
  prestasiList: (filters: Record<string, any>) => [...kesiswaanQueryKeys.prestasi(), 'list', filters] as const,
  jenisPrestasi: () => [...kesiswaanQueryKeys.all, 'jenis-prestasi'] as const,
  leaderboard: (params?: Record<string, any>) => [...kesiswaanQueryKeys.all, 'leaderboard', params] as const,
};


export interface JenisPrestasi {
  id: string;
  kategori: string;
  nama_prestasi: string;
  poin: number;
}

export interface PrestasiSiswa {
  id: string;
  siswa_id: string;
  tanggal: string;
  jenis_prestasi_id?: string;
  jenis_kegiatan_id?: string | null;
  nama_prestasi: string;
  poin: number;
  keterangan?: string;
  foto_url?: string | null;
  Siswa?: {
    id: string;
    nama_siswa: string;
    nis: string;
    foto?: string | null;
    Kelas?: {
      nama_kelas: string;
    };
  };
  Jenis?: JenisPrestasi;
  JenisKegiatan?: {
    id: string;
    nama: string;
  } | null;
}

export interface Pelanggaran {
  id: string;
  siswa_id: string;
  jenis_pelanggaran: string;
  poin: number;
  keterangan: string;
  tanggal: string;
  status: string;
  Siswa?: {
    nama_siswa: string;
    nis: string;
    foto?: string | null;
    Kelas?: {
      nama_kelas: string;
    }
  };
}

export interface JenisPelanggaran {
  id: string;
  kategori: string;
  nama_pelanggaran: string;
  poin: number;
}

export const kesiswaanApi = {
  getPelanggaran: async (params?: any) => {
    const response = await api.get('/kesiswaan/pelanggaran', { params });
    return response.data;
  },
  // Rekap harian seluruh siswa per kelas (bulk)
  // Endpoint benar: /attendance/rekap/kelas/:kelas_id/harian?tanggal=YYYY-MM-DD
  getRekapHarianSiswa: async (params?: { kelas_id?: string; tanggal?: string }) => {
    const kelasId = params?.kelas_id;
    if (!kelasId) throw new Error('kelas_id is required');
    const tanggal = params?.tanggal || new Date().toISOString().split('T')[0];
    const response = await api.get(`/attendance/rekap/kelas/${kelasId}/harian`, {
      params: { tanggal },
    });
    return response.data;
  },
  createPelanggaran: async (data: any) => {
    const response = await api.post('/kesiswaan/pelanggaran', data);
    return response.data;
  },
  updatePelanggaran: async (id: string, data: any) => {
    const response = await api.put(`/kesiswaan/pelanggaran/${id}`, data);
    return response.data;
  },
  deletePelanggaran: async (id: string) => {
    const response = await api.delete(`/kesiswaan/pelanggaran/${id}`);
    return response.data;
  },

  // Jenis Pelanggaran (Master Data)
  getJenisPelanggaran: async () => {
    const response = await api.get('/kesiswaan/jenis-pelanggaran');
    return response.data;
  },
  createJenisPelanggaran: async (data: any) => {
    const response = await api.post('/kesiswaan/jenis-pelanggaran', data);
    return response.data;
  },
  updateJenisPelanggaran: async (id: string, data: any) => {
    const response = await api.put(`/kesiswaan/jenis-pelanggaran/${id}`, data);
    return response.data;
  },
  deleteJenisPelanggaran: async (id: string) => {
    const response = await api.delete(`/kesiswaan/jenis-pelanggaran/${id}`);
    return response.data;
  },
  seedJenisPelanggaran: async () => {
    const response = await api.post('/kesiswaan/jenis-pelanggaran/seed', {});
    return response.data;
  },

  // === Jenis Prestasi ===
  getJenisPrestasi: async (): Promise<{ success: boolean; data: JenisPrestasi[] }> => {
    const response = await api.get('/kesiswaan/jenis-prestasi');
    return response.data;
  },
  seedJenisPrestasi: async () => {
    const response = await api.post('/kesiswaan/jenis-prestasi/seed', {});
    return response.data;
  },
  createJenisPrestasi: async (data: any) => {
    const response = await api.post('/kesiswaan/jenis-prestasi', data);
    return response.data;
  },
  updateJenisPrestasi: async (id: string, data: any) => {
    const response = await api.put(`/kesiswaan/jenis-prestasi/${id}`, data);
    return response.data;
  },
  deleteJenisPrestasi: async (id: string) => {
    const response = await api.delete(`/kesiswaan/jenis-prestasi/${id}`);
    return response.data;
  },

  // === Prestasi Siswa ===
  getPrestasiSiswa: async (params?: any): Promise<{ success: boolean; data: { list: PrestasiSiswa[]; pagination: any } }> => {
    const response = await api.get('/kesiswaan/prestasi', { params });
    return response.data;
  },
  createPrestasiSiswa: async (data: any) => {
    const response = await api.post('/kesiswaan/prestasi', data);
    return response.data;
  },
  updatePrestasiSiswa: async (id: string, data: any) => {
    const response = await api.put(`/kesiswaan/prestasi/${id}`, data);
    return response.data;
  },
  deletePrestasiSiswa: async (id: string) => {
    const response = await api.delete(`/kesiswaan/prestasi/${id}`);
    return response.data;
  },

  uploadPrestasiPhoto: async (file: File): Promise<string> => {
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
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.8);
          canvas.toBlob(
            (b) => {
              if (!b) {
                reject(new Error('Gagal mengompresi foto'));
                return;
              }
              resolve({ blob: b, dataUrl: compressedDataUrl });
            },
            'image/jpeg',
            0.8
          );
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

    try {
      const formData = new FormData();
      formData.append('file', blob, `prestasi-${Date.now()}.jpg`);
      const res = await api.post<any>('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const uploadedUrl = res.data?.url || res.data?.data?.url || res.data?.path;
      if (typeof uploadedUrl === 'string' && uploadedUrl.length > 0) {
        return uploadedUrl;
      }
    } catch {
      // Fallback ke compressed data URL
    }
    return dataUrl;
  },

  getPrestasiLeaderboard: async (params?: { limit?: number }) => {
    const response = await api.get('/kesiswaan/prestasi/leaderboard', { params });
    return response.data;
  },

  getPelanggaranAnalytics: async (params?: { year?: number }) => {
    const response = await api.get('/kesiswaan/pelanggaran/analytics', { params });
    return response.data;
  }
};
