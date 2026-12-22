import {
  LayoutDashboard,
  FileText,
  HeartHandshake,
  MailOpen,
  Home,
  Share2,
  ClipboardList,
  ShieldAlert,
  Award,
  Printer,
  Network,
  Users,
  CreditCard,
  GraduationCap,
  MessageCircle,
  Newspaper,
  type LucideIcon,
} from 'lucide-react';
import type { BpbkTabId, BpbkNavTabItem } from './types';
import type { UniversalSubtabCategory } from '../common';

export interface BpbkTabDefinition {
  id: BpbkTabId;
  label: string;
  shortLabel: string;
  category: 'layanan' | 'intervensi';
  icon: LucideIcon;
  color?: string;
  targetPath: string;
}

export interface BpbkMobileChildItem {
  id: string;
  label: string;
  shortLabel?: string;
  category?: string;
  icon: LucideIcon;
  targetPath: string;
  color?: string;
  badge?: string | number | null;
}

export const BPBK_CATEGORIES: UniversalSubtabCategory[] = [
  {
    id: 'layanan',
    label: 'Layanan & Pemetaan',
    shortLabel: 'Layanan',
    icon: HeartHandshake,
  },
  {
    id: 'intervensi',
    label: 'Intervensi & Pelaporan',
    shortLabel: 'Intervensi',
    icon: ClipboardList,
  },
];

export const BPBK_SUBTABS_BASE: BpbkTabDefinition[] = [
  // 🤝 KATEGORI 1: LAYANAN & PEMETAAN (Ringkasan/EWS -> Konseling -> Kasus -> Asesmen)
  { id: 'ringkasan', label: 'Ringkasan', shortLabel: 'Ringkasan', category: 'layanan', icon: LayoutDashboard, targetPath: '/dashboard?tab=bpbk&subtab=ringkasan', color: 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400' },
  { id: 'analitik', label: 'Analitik Siswa', shortLabel: 'Analitik', category: 'layanan', icon: Award, targetPath: '/dashboard?tab=bpbk&subtab=analitik', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
  { id: 'konseling', label: 'Konseling', shortLabel: 'Konseling', category: 'layanan', icon: HeartHandshake, targetPath: '/dashboard?tab=bpbk&subtab=konseling', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
  { id: 'cases', label: 'Kasus', shortLabel: 'Kasus', category: 'layanan', icon: FileText, targetPath: '/dashboard?tab=bpbk&subtab=cases', color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400' },
  { id: 'asesmen', label: 'Asesmen', shortLabel: 'Asesmen', category: 'layanan', icon: ClipboardList, targetPath: '/dashboard?tab=bpbk&subtab=asesmen', color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400' },
  { id: 'snbp', label: 'SNBP & Peminatan', shortLabel: 'SNBP', category: 'layanan', icon: GraduationCap, targetPath: '/dashboard?tab=bpbk&subtab=snbp', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },

  // 📋 KATEGORI 2: INTERVENSI & PELAPORAN (Eskalasi -> Pelaporan -> Struktur)
  { id: 'pemanggilan', label: 'Panggilan', shortLabel: 'Panggilan', category: 'intervensi', icon: MailOpen, targetPath: '/dashboard?tab=bpbk&subtab=pemanggilan', color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400' },
  { id: 'homevisit', label: 'Visit', shortLabel: 'Visit', category: 'intervensi', icon: Home, targetPath: '/dashboard?tab=bpbk&subtab=homevisit', color: 'bg-violet-50 dark:bg-violet-950/70 text-violet-600 dark:text-violet-400' },
  { id: 'rujukan', label: 'Rujukan', shortLabel: 'Rujukan', category: 'intervensi', icon: Share2, targetPath: '/dashboard?tab=bpbk&subtab=rujukan', color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400' },
  { id: 'pelanggaran', label: 'Pelanggaran', shortLabel: 'Pelanggaran', category: 'intervensi', icon: ShieldAlert, targetPath: '/dashboard?tab=bpbk&subtab=pelanggaran', color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400' },
  { id: 'prestasi', label: 'Prestasi', shortLabel: 'Prestasi', category: 'intervensi', icon: Award, targetPath: '/dashboard?tab=bpbk&subtab=prestasi', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
  { id: 'rekap', label: 'Cetak', shortLabel: 'Cetak', category: 'intervensi', icon: Printer, targetPath: '/dashboard?tab=bpbk&subtab=rekap', color: 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400' },
  { id: 'ploting', label: 'Ploting & Delegasi', shortLabel: 'Ploting BK', category: 'intervensi', icon: Users, targetPath: '/dashboard?tab=bpbk&subtab=ploting', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
  { id: 'struktur_organisasi', label: 'Organisasi', shortLabel: 'Organisasi', category: 'intervensi', icon: Network, targetPath: '/dashboard?tab=bpbk&subtab=struktur_organisasi', color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400' },
  { id: 'kotak_saran', label: 'Disposisi Saran & SRA', shortLabel: 'Kotak Saran', category: 'intervensi', icon: MessageCircle, targetPath: '/dashboard?tab=bpbk&subtab=kotak_saran', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
  { id: 'berita_web', label: 'Berita Web', shortLabel: 'Berita Web', category: 'intervensi', icon: Newspaper, targetPath: '/dashboard?tab=bpbk&subtab=berita_web', color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400' },
  { id: 'proker_divisi', label: 'Program Kerja', shortLabel: 'Proker', category: 'intervensi', icon: ClipboardList, targetPath: '/dashboard?tab=bpbk&subtab=proker_divisi', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
  { id: 'langganan', label: 'Paket Langganan', shortLabel: 'Langganan', category: 'intervensi', icon: CreditCard, targetPath: '/dashboard?tab=bpbk&subtab=langganan', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
];

export interface BpbkTabBadges {
  activeCasesCount?: number;
  criticalStudentsCount?: number;
  activeCounselingCount?: number;
  pendingCallsCount?: number;
}

export function getBpbkNavTabs(badges?: BpbkTabBadges): (BpbkNavTabItem & { category: string })[] {
  return BPBK_SUBTABS_BASE?.map((tab) => {
    let badge: string | number | undefined;
    let badgeColor: string | undefined;

    if (tab.id === 'cases' && badges?.activeCasesCount && badges.activeCasesCount > 0) {
      badge = `${badges.activeCasesCount}`;
      badgeColor = 'bg-amber-500 text-white';
    }
    if (tab.id === 'konseling' && badges?.activeCounselingCount && badges.activeCounselingCount > 0) {
      badge = `${badges.activeCounselingCount}`;
      badgeColor = 'bg-emerald-500 text-white';
    }
    if (tab.id === 'pemanggilan' && badges?.pendingCallsCount && badges.pendingCallsCount > 0) {
      badge = `${badges.pendingCallsCount}`;
      badgeColor = 'bg-rose-500 text-white';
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

export function getBpbkMobileChildren(): BpbkMobileChildItem[] {
  return BPBK_SUBTABS_BASE?.map((tab) => ({
    id: tab.id,
    label: tab.label,
    shortLabel: tab.shortLabel,
    category: tab.category,
    icon: tab.icon,
    targetPath: tab.targetPath,
    color: tab.color,
  }));
}
