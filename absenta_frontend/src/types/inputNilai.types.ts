export interface StudentScoreItem {
  siswa_id: string;
  nama: string;
  nis: string;
  sumatif_1?: number | string | null;
  sumatif_2?: number | string | null;
  sumatif_3?: number | string | null;
  sumatif_4?: number | string | null;
  sumatif_5?: number | string | null;
  sumatif_6?: number | string | null;
  sumatif_akhir?: number | string | null;
  deskripsi_cp?: string | null;
  nilai?: number | string | null;
  nilai_rapor_final?: number | string | null;
  deskripsi?: string | null;
}

export interface TeacherTaskItem {
  kelas_id: string;
  mapel_id: string;
  nama_kelas: string;
  nama_mapel: string;
  jurusan_id?: string | null;
  kode_jurusan?: string | null;
  nama_jurusan?: string | null;
  program_keahlian_nama?: string | null;
  unit_jurusan_id?: string | null;
  unit_kode_jurusan?: string | null;
  unit_nama_jurusan?: string | null;
  total_siswa: number;
  siswa_terisi: number;
  siswa_remedial?: number;
  kkm?: number;
  status: 'completed' | 'needs_remedial' | 'partial' | 'empty';
}

export interface TeacherProgressInfo {
  total_tasks: number;
  completed_tasks: number;
  remedial_tasks?: number;
  partial_tasks: number;
  empty_tasks: number;
  total_siswa?: number;
  siswa_terisi?: number;
  percentage: number;
  tasks: TeacherTaskItem[];
}

export interface ClassItem {
  id: string;
  nama_kelas: string;
  tingkat?: string;
  jurusan_id?: string | null;
  kode_jurusan?: string | null;
  nama_jurusan?: string | null;
  Jurusan?: {
    id: string;
    nama: string;
    kode?: string | null;
    singkatan?: string | null;
    ProgramKeahlian?: {
      id: string;
      nama: string;
      kode?: string | null;
      singkatan?: string | null;
    } | null;
  } | null;
}

export interface SubjectItem {
  id: string;
  nama_mapel: string;
  kode_mapel: string;
}

export interface CategoryItem {
  id: string;
  nama: string;
  kode: string;
  bobot: number;
}
