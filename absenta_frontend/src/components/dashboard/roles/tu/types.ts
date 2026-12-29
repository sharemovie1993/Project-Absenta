import React from 'react';

export type TuTabId =
  | 'beranda'
  | 'surat-masuk'
  | 'surat-keluar'
  | 'buku-induk'
  | 'surat-keterangan'
  | 'mutasi'
  | 'bast-ijazah'
  | 'dkn'
  | 'data-siswa'
  | 'data-kelas'
  | 'kepegawaian'
  | 'dapodik'
  | 'rapat'
  | 'keuangan-spp'
  | 'sarpras-inventaris'
  | 'sarpras-peminjaman'
  | 'sarpras-perbaikan'
  | 'sarpras-denah'
  | 'struktur_organisasi'
  | 'ppid'
  | 'kotak_saran'
  | 'pkks'
  | 'perencanaan'
  | 'berita_web'
  | 'proker_divisi';

export interface TuNavTabItem {
  id: TuTabId;
  label: string;
  shortLabel?: string;
  category?: 'persuratan' | 'administrasi' | 'keuangan' | 'sarpras';
  icon: React.ComponentType<{ className?: string }>;
  badge?: number | string;
}

export interface TuStatsData {
  konteksAkademik?: {
    tahunPelajaran?: string;
    tahunPelajaranId?: string | null;
    semester?: string;
    semesterId?: string | null;
  };
  bukuInduk?: {
    totalSiswaAktif?: number;
  };
  persuratan?: {
    totalSuratBulanIni?: number;
    suratKeteranganBulanIni?: number;
  };
  suratMasuk?: {
    total?: number;
    baru?: number;
    disposisi?: number;
  };
  suratKeluar?: {
    total?: number;
    draft?: number;
  };
  mutasi?: {
    keluar?: number;
    masuk?: number;
    total?: number;
  };
  ijazah?: {
    totalLulusan?: number;
    sudahDiserahkan?: number;
    sisaBrankas?: number;
    persentaseDiambil?: number;
  };
  dkn?: {
    totalArsip?: number;
  };
  kepegawaian?: {
    totalPtk?: number;
  };
  recentActivities?: Array<{
    id: string;
    nomor_surat: string;
    title: string;
    kategori: string;
    tujuan: string;
    tanggal: string;
    status: string;
  }>;
}
