import React from 'react';

export type KesiswaanTabId =
  | 'ringkasan'
  | 'analitik'
  | 'pelanggaran'
  | 'prestasi'
  | 'dhuha'
  | 'ketarunaan'
  | 'kaih'
  | 'ekologi'
  | 'kegiatan'
  | 'tatib'
  | 'rekap'
  | 'aturan_absensi'
  | 'struktur_organisasi'
  | 'kotak_saran'
  | 'pkks'
  | 'berita_web'
  | 'proker_divisi';

export interface KesiswaanNavTabItem {
  id: KesiswaanTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; size?: number }>;
  badge?: string | number | null;
  badgeColor?: string;
}

export interface KesiswaanStats {
  today: number;
  severe: number;
  totalPoints: number;
  needDiscipline: number;
  totalPrestasi: number;
  dhuhaAttendancePct: number;
}
