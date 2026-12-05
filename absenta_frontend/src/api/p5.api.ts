import apiClient from '../lib/axiosInstance';

export type P5TahapType =
  | 'PENGENALAN'
  | 'KONTEKSTUALISASI'
  | 'AKSI'
  | 'REFLEKSI'
  | 'TINDAK_LANJUT';

export type P5ReviewStatus = 'PENDING' | 'APPROVED' | 'REVISION';

export const P5_TAHAP_LIST: Array<{
  key: P5TahapType;
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  { key: 'PENGENALAN', label: '1. Pengenalan', shortLabel: 'Pengenalan', desc: 'Mengenali tema & isu projek' },
  { key: 'KONTEKSTUALISASI', label: '2. Kontekstualisasi', shortLabel: 'Konteks', desc: 'Menggali masalah di lingkungan sekitar' },
  { key: 'AKSI', label: '3. Aksi Nyata', shortLabel: 'Aksi', desc: 'Pelaksanaan karya & kolaborasi tim' },
  { key: 'REFLEKSI', label: '4. Refleksi', shortLabel: 'Refleksi', desc: 'Evaluasi proses & pembelajaran diri' },
  { key: 'TINDAK_LANJUT', label: '5. Tindak Lanjut', shortLabel: 'Tindak Lanjut', desc: 'Keberlanjutan & pameran karya' },
];

export interface P5JurnalItem {
  id: string;
  projek_id: string;
  siswa_id: string;
  kelas_id?: string | null;
  tanggal: string;
  tahap: P5TahapType;
  judul_aktivitas: string;
  deskripsi: string;
  refleksi_siswa?: string | null;
  foto_bukti_url?: string | null;
  status_review: P5ReviewStatus;
  catatan_fasilitator?: string | null;
  reviewed_at?: string | null;
  Siswa?: { id: string; nis: string; nama_siswa: string };
  Kelas?: { id: string; nama_kelas: string; tingkat: number | null } | null;
  Projek?: { id: string; judul: string };
}

export interface P5StudentProject {
  id: string;
  judul: string;
  deskripsi?: string | null;
  is_active: boolean;
  target_tingkat_json: string[];
  tanggal_mulai?: string | null;
  tanggal_selesai?: string | null;
  tahun_ajaran?: string | null;
  nama_semester?: string | null;
  fasilitator: Array<{ id: string; nama_guru: string }>;
  completed_phases: P5TahapType[];
  jurnal: P5JurnalItem[];
  nilai: Array<{
    id: string;
    dimensi: string;
    sub_elemen: string;
    kualifikasi: 'BB' | 'MB' | 'BSH' | 'SB' | string;
    catatan_proses?: string | null;
  }>;
}

export interface P5StudentDashboardResponse {
  siswa: {
    id: string;
    nis: string;
    nama_siswa: string;
    kelas_id?: string | null;
    nama_kelas: string;
    tingkat: number | null;
  } | null;
  periode: {
    tahun_pelajaran_id: string | null;
    tahun_ajaran?: string | null;
    semester_id: string | null;
    nama_semester?: string | null;
  };
  projects: P5StudentProject[];
}

export interface P5JurnalReviewListResponse {
  kpi: {
    total: number;
    pending: number;
    approved: number;
    revision: number;
    unique_students: number;
  };
  items: P5JurnalItem[];
}

export const p5Api = {
  getStudentDashboard: async () => {
    const res = await apiClient.get<{ success: boolean; data: P5StudentDashboardResponse }>(
      '/rapor/p5/student/dashboard'
    );
    return res.data.data;
  },

  createStudentJurnal: async (payload: {
    projek_id: string;
    tanggal?: string;
    tahap: P5TahapType;
    judul_aktivitas: string;
    deskripsi: string;
    refleksi_siswa?: string | null;
    foto_bukti_url?: string | null;
  }) => {
    const res = await apiClient.post<{ success: boolean; data: P5JurnalItem; message?: string }>(
      '/rapor/p5/student/jurnal',
      payload
    );
    return res.data;
  },

  deleteStudentJurnal: async (id: string) => {
    const res = await apiClient.delete<{ success: boolean; message?: string }>(
      `/rapor/p5/student/jurnal/${id}`
    );
    return res.data;
  },

  getJurnalForReview: async (params?: {
    tahun_pelajaran_id?: string;
    semester_id?: string;
    projek_id?: string;
    kelas_id?: string;
    tahap?: string;
    status_review?: string;
    search?: string;
  }) => {
    const res = await apiClient.get<{ success: boolean; data: P5JurnalReviewListResponse }>(
      '/rapor/p5/jurnal',
      { params }
    );
    return res.data.data;
  },

  reviewJurnal: async (
    id: string,
    payload: { status_review: P5ReviewStatus; catatan_fasilitator?: string | null }
  ) => {
    const res = await apiClient.put<{ success: boolean; data: P5JurnalItem; message?: string }>(
      `/rapor/p5/jurnal/${id}/review`,
      payload
    );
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
          if (!ctx) return reject(new Error('Canvas tidak tersedia'));
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.75);
          canvas.toBlob(
            (b) => {
              if (!b) return reject(new Error('Gagal mengompresi foto'));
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
      formData.append('file', blob, `p5-${Date.now()}.jpg`);
      const res = await apiClient.post<any>('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const uploadedUrl = res.data?.url || res.data?.data?.url || res.data?.path;
      if (typeof uploadedUrl === 'string' && uploadedUrl.length > 0) {
        return uploadedUrl;
      }
    } catch {
      // Fallback aman ke compressed data URL
    }
    return dataUrl;
  },
};
