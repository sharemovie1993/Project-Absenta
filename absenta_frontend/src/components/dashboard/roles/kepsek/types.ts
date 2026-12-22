import React from 'react';
import type { ExecutivePillar } from '@/store/executivePillarStore';

export type KepsekTabId = 'ringkasan' | 'analitik' | 'kbm' | 'kesiswaan' | 'ketarunaan' | 'ekologi' | 'bk' | 'sarpras' | 'hubin' | 'tu' | 'ppid' | 'kotak_saran' | 'pkks' | 'perencanaan' | 'proker_divisi' | 'pleno' | 'aturan_absensi';

export interface KepsekNavTabItem {
  id: KepsekTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; size?: number }>;
  badge?: string | number | null;
  badgeColor?: string;
  children?: KepsekNavTabItem[];
}

export interface MetricBlockItem {
  label: string;
  value: string | number;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  color: 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'purple' | 'teal' | 'cyan' | 'orange';
  subtitle?: string;
  onClick?: () => void;
}
