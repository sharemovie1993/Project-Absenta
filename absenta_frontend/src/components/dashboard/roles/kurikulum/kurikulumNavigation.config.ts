import {
  LayoutDashboard,
  ArrowRightLeft,
  BarChart2,
  FileText,
  CheckCircle2,
  Laptop,
  Award,
  CalendarDays,
  Clock,
  Settings2,
  Layers,
  Users,
  UserCheck,
  Calendar,
  ShieldCheck,
  Printer,
  Network,
  QrCode,
  Activity,
  MessageSquare,
  History,
  Leaf,
  Gavel,
  MapPin,
  Scale,
  MessageCircle,
  ClipboardCheck,
  Newspaper,
  ClipboardList,
  type LucideIcon,
} from 'lucide-react';
import type { KurikulumTabId, KurikulumCategory, KurikulumNavTabItem } from './types';
import type { UniversalSubtabCategory } from '../common';

export interface KurikulumTabDefinition {
  id: KurikulumTabId;
  label: string;
  shortLabel: string;
  category: KurikulumCategory;
  icon: LucideIcon;
  color?: string;
  targetPath: string;
}

export interface KurikulumMobileChildItem {
  id: string;
  label: string;
  shortLabel?: string;
  category?: string;
  icon: LucideIcon;
  targetPath: string;
  color?: string;
}

export const KURIKULUM_CATEGORIES: UniversalSubtabCategory[] = [
  {
    id: 'kbm',
    label: 'KBM & Pengajaran',
    shortLabel: 'KBM',
    icon: Activity,
  },
  {
    id: 'mutu',
    label: 'Mutu & Supervisi',
    shortLabel: 'Mutu',
    icon: CheckCircle2,
  },
  {
    id: 'asesmen_rapor',
    label: 'Asesmen & Rapor',
    shortLabel: 'Asesmen',
    icon: Award,
  },
  {
    id: 'plotting',
    label: 'Plotting & Jadwal',
    shortLabel: 'Plotting',
    icon: Calendar,
  },
  {
    id: 'tata_kelola',
    label: 'Tata Kelola & Kalender',
    shortLabel: 'Tata Kelola',
    icon: Settings2,
  },
];

export const KURIKULUM_SUBTABS_BASE: KurikulumTabDefinition[] = [
  // ⚡ SEGMEN 1: KBM & PENGAJARAN
  { id: 'ringkasan', label: 'Ringkasan', shortLabel: 'Ringkasan', category: 'kbm', icon: LayoutDashboard, targetPath: '/dashboard?tab=kurikulum&subtab=ringkasan', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
  { id: 'monitoring_kbm', label: 'Live KBM', shortLabel: 'Live KBM', category: 'kbm', icon: Activity, targetPath: '/dashboard?tab=kurikulum&subtab=monitoring_kbm', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
  { id: 'delegasi', label: 'Delegasi', shortLabel: 'Delegasi', category: 'kbm', icon: ArrowRightLeft, targetPath: '/dashboard?tab=kurikulum&subtab=delegasi', color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400' },
  { id: 'rekap_kbm', label: 'Realisasi', shortLabel: 'Realisasi', category: 'kbm', icon: BarChart2, targetPath: '/dashboard?tab=kurikulum&subtab=rekap_kbm', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
  { id: 'backfill_guru', label: 'Backfill Guru', shortLabel: 'Backfill', category: 'kbm', icon: History, targetPath: '/dashboard?tab=kurikulum&subtab=backfill_guru', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
  { id: 'progres_backfill', label: 'Progres Backfill', shortLabel: 'Progres BF', category: 'kbm', icon: CheckCircle2, targetPath: '/dashboard?tab=kurikulum&subtab=progres_backfill', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },

  // 🎯 SEGMEN 2: MUTU & SUPERVISI
  { id: 'analitik', label: 'Analitik Guru', shortLabel: 'Analitik', category: 'mutu', icon: BarChart2, targetPath: '/dashboard?tab=kurikulum&subtab=analitik', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
  { id: 'perangkat', label: 'Perangkat', shortLabel: 'Perangkat', category: 'mutu', icon: FileText, targetPath: '/dashboard?tab=kurikulum&subtab=perangkat', color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400' },
  { id: 'supervisi', label: 'Supervisi', shortLabel: 'Supervisi', category: 'mutu', icon: CheckCircle2, targetPath: '/dashboard?tab=kurikulum&subtab=supervisi', color: 'bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400' },
  { id: 'evaluasi_kinerja', label: 'Evaluasi Kinerja', shortLabel: 'Evaluasi', category: 'mutu', icon: Award, targetPath: '/dashboard?tab=kurikulum&subtab=evaluasi_kinerja', color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400' },
  { id: 'sosialisasi', label: 'Rapat Sekolah', shortLabel: 'Rapat Sekolah', category: 'mutu', icon: QrCode, targetPath: '/dashboard?tab=kurikulum&subtab=sosialisasi', color: 'bg-violet-50 dark:bg-violet-950/70 text-violet-600 dark:text-violet-400' },

  // 🎓 SEGMEN 3: ASESMEN & RAPOR
  { id: 'cbt', label: 'Asesmen', shortLabel: 'Asesmen', category: 'asesmen_rapor', icon: Laptop, targetPath: '/dashboard?tab=kurikulum&subtab=cbt', color: 'bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400' },
  { id: 'rapor', label: 'Progres Rapor', shortLabel: 'Progres Rapor', category: 'asesmen_rapor', icon: Award, targetPath: '/dashboard?tab=kurikulum&subtab=rapor', color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400' },
  { id: 'pleno', label: 'Sidang Pleno', shortLabel: 'Pleno', category: 'asesmen_rapor', icon: Gavel, targetPath: '/dashboard?tab=kurikulum&subtab=pleno', color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400' },
  { id: 'ekologi', label: 'Rapor Ekologi', shortLabel: 'Ekologi', category: 'asesmen_rapor', icon: Leaf, targetPath: '/dashboard?tab=kurikulum&subtab=ekologi', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
  { id: 'titimangsa_rapor', label: 'Setting Rapor', shortLabel: 'Setting Rapor', category: 'asesmen_rapor', icon: FileText, targetPath: '/dashboard?tab=kurikulum&subtab=titimangsa_rapor', color: 'bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400' },
  { id: 'cetak', label: 'Cetak', shortLabel: 'Cetak', category: 'asesmen_rapor', icon: Printer, targetPath: '/dashboard?tab=kurikulum&subtab=cetak', color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400' },

  // 📅 SEGMEN 4: PLOTTING & JADWAL
  { id: 'struktur', label: 'Struktur', shortLabel: 'Struktur', category: 'plotting', icon: Layers, targetPath: '/dashboard?tab=kurikulum&subtab=struktur', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
  { id: 'guru_mapel', label: 'Plotting', shortLabel: 'Plotting', category: 'plotting', icon: Users, targetPath: '/dashboard?tab=kurikulum&subtab=guru_mapel', color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400' },
  { id: 'wali_kelas', label: 'Walas', shortLabel: 'Walas', category: 'plotting', icon: UserCheck, targetPath: '/dashboard?tab=kurikulum&subtab=wali_kelas', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
  { id: 'jadwal', label: 'Jadwal', shortLabel: 'Jadwal', category: 'plotting', icon: Calendar, targetPath: '/dashboard?tab=kurikulum&subtab=jadwal', color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400' },
  { id: 'piket', label: 'Piket', shortLabel: 'Piket', category: 'plotting', icon: ShieldCheck, targetPath: '/dashboard?tab=kurikulum&subtab=piket', color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400' },

  // ⚙️ SEGMEN 5: TATA KELOLA & KALENDER
  { id: 'kalender', label: 'Kalender', shortLabel: 'Kalender', category: 'tata_kelola', icon: CalendarDays, targetPath: '/dashboard?tab=kurikulum&subtab=kalender', color: 'bg-cyan-50 dark:bg-cyan-950/70 text-cyan-600 dark:text-cyan-400' },
  { id: 'jam_kbm', label: 'Jam', shortLabel: 'Jam', category: 'tata_kelola', icon: Clock, targetPath: '/dashboard?tab=kurikulum&subtab=jam_kbm', color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400' },
  { id: 'aturan_absensi', label: 'Aturan', shortLabel: 'Aturan', category: 'tata_kelola', icon: Settings2, targetPath: '/dashboard?tab=kurikulum&subtab=aturan_absensi', color: 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400' },
  { id: 'denah_sekolah', label: 'Denah Sekolah & Rapor', shortLabel: 'Denah', category: 'tata_kelola', icon: MapPin, targetPath: '/dashboard?tab=kurikulum&subtab=denah_sekolah', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
  { id: 'log_wa', label: 'Log WA', shortLabel: 'Log WA', category: 'tata_kelola', icon: MessageSquare, targetPath: '/dashboard?tab=kurikulum&subtab=log_wa', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
  { id: 'struktur_organisasi', label: 'Organisasi', shortLabel: 'Organisasi', category: 'tata_kelola', icon: Network, targetPath: '/dashboard?tab=kurikulum&subtab=struktur_organisasi', color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400' },
  { id: 'ppid', label: 'Usulkan ke PPID', shortLabel: 'PPID', category: 'tata_kelola', icon: Scale, targetPath: '/dashboard?tab=kurikulum&subtab=ppid', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
  { id: 'kotak_saran', label: 'Kotak Saran', shortLabel: 'Kotak Saran', category: 'tata_kelola', icon: MessageCircle, targetPath: '/dashboard?tab=kurikulum&subtab=kotak_saran', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
  { id: 'pkks', label: 'Portofolio PKKS', shortLabel: 'PKKS', category: 'tata_kelola', icon: ClipboardCheck, targetPath: '/dashboard?tab=kurikulum&subtab=pkks', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
  { id: 'perencanaan', label: 'RKJM / RKT / RKAS', shortLabel: 'RKJM/RKAS', category: 'tata_kelola', icon: FileText, targetPath: '/dashboard?tab=kurikulum&subtab=perencanaan', color: 'bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400' },
  { id: 'berita_web', label: 'Berita Web', shortLabel: 'Berita Web', category: 'tata_kelola', icon: Newspaper, targetPath: '/dashboard?tab=kurikulum&subtab=berita_web', color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400' },
  { id: 'proker_divisi', label: 'Program Kerja', shortLabel: 'Proker', category: 'tata_kelola', icon: ClipboardList, targetPath: '/dashboard?tab=kurikulum&subtab=proker_divisi', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
];

export interface KurikulumTabBadges {
  pendingPerangkat?: number;
  conflicts?: number;
  overloadCount?: number;
}

export function getKurikulumNavTabs(badges?: KurikulumTabBadges): KurikulumNavTabItem[] {
  return KURIKULUM_SUBTABS_BASE?.map((tab) => {
    let badge: string | number | undefined;
    let badgeColor: string | undefined;

    if (tab.id === 'perangkat' && badges?.pendingPerangkat && badges.pendingPerangkat > 0) {
      badge = `${badges.pendingPerangkat}`;
      badgeColor = 'bg-teal-500 text-white';
    }
    if (tab.id === 'guru_mapel' && badges?.overloadCount && badges.overloadCount > 0) {
      badge = `${badges.overloadCount}`;
      badgeColor = 'bg-rose-500 text-white';
    }
    if (tab.id === 'jadwal' && badges?.conflicts && badges.conflicts > 0) {
      badge = `${badges.conflicts}`;
      badgeColor = 'bg-amber-500 text-white';
    }

    return {
      id: tab.id,
      label: tab.label,
      shortLabel: tab.shortLabel,
      category: tab.category,
      icon: tab.icon,
      badge,
      badgeColor,
    };
  });
}

export function getKurikulumMobileChildren(): KurikulumMobileChildItem[] {
  return KURIKULUM_SUBTABS_BASE?.map((tab) => ({
    id: tab.id,
    label: tab.label,
    shortLabel: tab.shortLabel,
    category: tab.category,
    icon: tab.icon,
    targetPath: tab.targetPath,
    color: tab.color,
  }));
}
