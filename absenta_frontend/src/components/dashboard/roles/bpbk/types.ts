import React from 'react';
import type { BpbkDashboardStats } from '@/api/bpbk.api';

export type BpbkTabId =
  | 'ringkasan'
  | 'analitik'
  | 'cases'
  | 'konseling'
  | 'pemanggilan'
  | 'homevisit'
  | 'rujukan'
  | 'asesmen'
  | 'snbp'
  | 'pelanggaran'
  | 'prestasi'
  | 'rekap'
  | 'ploting'
  | 'struktur_organisasi'
  | 'kotak_saran'
  | 'berita_web'
  | 'proker_divisi'
  | 'langganan';

export interface BpbkNavTabItem {
  id: BpbkTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; size?: number }>;
  badge?: string | number | null;
  badgeColor?: string;
}

export type { BpbkDashboardStats as BpbkStats };
