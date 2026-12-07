import {
  Award,
  BarChart3,
  Leaf,
  MapPin,
  Network,
  Recycle,
  Sprout,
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
    badge: '5',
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
  zona: 'Zona & Inspeksi',
  sampah: 'Bank Sampah 3R',
  tanaman: 'Pohon & Kebun Asuh',
  kader_aksi: 'Kader & Verifikasi Aksi',
  rekap: 'Rekap Rapor & Config',
  kepanitiaan: 'Tim & Kepanitiaan',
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
      id: 'zona',
      label: 'Zona & Inspeksi',
      shortLabel: 'Zona',
      category: 'operasional',
      icon: MapPin,
      targetPath: '/dashboard?tab=ekologi&subtab=zona',
      color: 'bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400',
    },
    {
      id: 'sampah',
      label: 'Bank Sampah 3R',
      shortLabel: 'Bank Sampah',
      category: 'operasional',
      icon: Recycle,
      targetPath: '/dashboard?tab=ekologi&subtab=sampah',
      color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400',
    },
    {
      id: 'tanaman',
      label: 'Pohon & Kebun Asuh',
      shortLabel: 'Tanaman',
      category: 'operasional',
      icon: Sprout,
      targetPath: '/dashboard?tab=ekologi&subtab=tanaman',
      color: 'bg-lime-50 dark:bg-lime-950/70 text-lime-600 dark:text-lime-400',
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
  ];
}
