import React from 'react';

export type AdminTabId =
  | 'ringkasan'
  | 'analitik'
  | 'audit'
  | 'kepatuhan'
  | 'kepatuhan_sistem'
  | 'tahun_pelajaran'
  | 'semester'
  | 'jurusan'
  | 'kelas'
  | 'mapel'
  | 'guru'
  | 'siswa'
  | 'dapodik'
  | 'dokumen'
  | 'berkas_ptk'
  | 'jenis_kegiatan'
  | 'struktur_organisasi'
  | 'kenaikan_kelas'
  | 'cetak_berkas'
  | 'kartu_pelajar'
  | 'users'
  | 'roles'
  | 'security_center'
  | 'sekolah'
  | 'aturan_absensi'
  | 'perangkat_absensi'
  | 'denah_sekolah'
  | 'wa_gateway'
  | 'whatsapp'
  | 'ppid'
  | 'kotak_saran'
  | 'pkks'
  | 'perencanaan'
  | 'web_sekolah'
  | 'pengaturan';

export type AdminCategory = 'kontrol' | 'master' | 'keamanan' | 'sistem';

export interface AdminNavTabItem {
  id: AdminTabId;
  label: string;
  shortLabel?: string;
  category: AdminCategory;
  icon: React.ComponentType<{ className?: string; size?: number | string }>;
  badge?: number | string;
  badgeColor?: string;
}

export interface AdminCategoryConfig {
  id: AdminCategory;
  label: string;
  badge?: string;
  badgeColor?: string;
  icon: React.ComponentType<{ className?: string; size?: number | string }>;
  iconColor?: string;
}
