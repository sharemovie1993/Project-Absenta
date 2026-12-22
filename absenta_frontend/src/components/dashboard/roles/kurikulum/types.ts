import React from 'react';

export type KurikulumTabId =
  | 'ringkasan'
  | 'analitik'
  | 'monitoring_kbm'
  | 'delegasi'
  | 'rekap_kbm'
  | 'backfill_guru'
  | 'progres_backfill'
  | 'perangkat'
  | 'supervisi'
  | 'evaluasi_kinerja'
  | 'sosialisasi'
  | 'rapor'
  | 'pleno'
  | 'ekologi'
  | 'titimangsa_rapor'
  | 'kalender'
  | 'jam_kbm'
  | 'aturan_absensi'
  | 'struktur'
  | 'guru_mapel'
  | 'wali_kelas'
  | 'jadwal'
  | 'piket'
  | 'cbt'
  | 'cetak'
  | 'denah_sekolah'
  | 'log_wa'
  | 'struktur_organisasi'
  | 'ppid'
  | 'kotak_saran'
  | 'pkks'
  | 'perencanaan'
  | 'berita_web'
  | 'proker_divisi';

export type KurikulumCategory = 'kbm' | 'mutu' | 'asesmen_rapor' | 'plotting' | 'tata_kelola';

export interface KurikulumNavTabItem {
  id: KurikulumTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; size?: number }>;
  category: KurikulumCategory;
  badge?: string | number | null;
  badgeColor?: string;
}

export interface KurikulumQuickAction {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string; size?: number }>;
  color: string;
  tabTarget?: KurikulumTabId;
  href?: string;
  onClick?: () => void;
  badge?: string;
}

export interface TeacherLoadItem {
  id: string;
  nama: string;
  nip?: string;
  jp: number;
  mapelCount?: number;
  status: 'normal' | 'overload' | 'underload';
}

export interface KurikulumStats {
  totalGuru: number;
  totalKelas: number;
  totalMapel: number;
  totalJpMinggu: number;
  activeSemesterNama: string;
  activeTahunPelajaran: string;
  overloadCount: number;
  underloadCount: number;
  conflictCount: number;
  perangkatPct: number;
  supervisiPct: number;
}
