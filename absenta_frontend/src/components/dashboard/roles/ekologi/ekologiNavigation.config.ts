import {
  Award,
  BarChart3,
  Layers,
  Leaf,
  Network,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { EkologiSubTabId } from '@/components/kesiswaan/ekologi/ekologiRoles';
import type { UniversalSubtabCategory, UniversalSubtabItem } from '../common';

export interface EkologiSidebarCategory extends UniversalSubtabCategory {
  icon: LucideIcon;
  iconColor: string;
  badgeColor: string;
}

export interface EkologiNavTabItem extends UniversalSubtabItem {
  id: EkologiSubTabId;
  category: 'operasional' | 'tata_kelola';
  icon: LucideIcon;
}

export const EKOLOGI_CATEGORIES: EkologiSidebarCategory[] = [
  {
    id: 'operasional',
    label: 'Operasional PRLH',
    shortLabel: 'Operasional',
    badge: '3',
    icon: Leaf,
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    badgeColor: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  },
  {
    id: 'tata_kelola',
    label: 'Tata Kelola & SK',
    shortLabel: 'Tata Kelola',
    badge: '2',
    icon: Network,
    iconColor: 'text-teal-600 dark:text-teal-400',
    badgeColor: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300',
  },
];

export const EKOLOGI_SUBTAB_TITLES: Record<EkologiSubTabId, string> = {
  overview: 'Overview & PRLH',
  transaksi: 'Transaksi Ekologi',
  kader_aksi: 'Kader & Verifikasi Aksi',
  rekap: 'Rekap Rapor & Config',
  kepanitiaan: 'Tim & Kepanitiaan',
  proker_divisi: 'Program Kerja',
};

export function getEkologiNavTabs(pendingAksiCount?: number): EkologiNavTabItem[] {
  return [
    {
      id: 'overview',
      label: 'Overview & PRLH',
      shortLabel: 'Overview',
      category: 'operasional',
      icon: BarChart3,
      targetPath: '/dashboard?tab=ekologi&subtab=overview',
      color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
    },
    {
      id: 'transaksi',
      label: 'Transaksi Ekologi',
      shortLabel: 'Transaksi',
      category: 'operasional',
      icon: Layers,
      targetPath: '/dashboard?tab=ekologi&subtab=transaksi',
      color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400',
    },
    {
      id: 'kader_aksi',
      label: 'Kader & Aksi',
      shortLabel: 'Kader & Aksi',
      category: 'operasional',
      icon: Users,
      badge: pendingAksiCount && pendingAksiCount > 0 ? pendingAksiCount : undefined,
      targetPath: '/dashboard?tab=ekologi&subtab=kader_aksi',
      color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400',
    },
    {
      id: 'rekap',
      label: 'Rekap Rapor & Config',
      shortLabel: 'Rekap Rapor',
      category: 'tata_kelola',
      icon: Award,
      targetPath: '/dashboard?tab=ekologi&subtab=rekap',
      color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
    },
    {
      id: 'kepanitiaan',
      label: 'Tim & Kepanitiaan',
      shortLabel: 'Kepanitiaan',
      category: 'tata_kelola',
      icon: Network,
      targetPath: '/dashboard?tab=ekologi&subtab=kepanitiaan',
      color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
    },
    {
      id: 'proker_divisi',
      label: 'Program Kerja',
      shortLabel: 'Proker',
      category: 'tata_kelola',
      icon: Award,
      targetPath: '/dashboard?tab=ekologi&subtab=proker_divisi',
      color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400',
    },
  ];
}
