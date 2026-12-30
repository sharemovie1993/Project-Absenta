import {
  LayoutDashboard,
  Inbox,
  Send,
  FileText,
  ArrowLeftRight,
  Award,
  FileSpreadsheet,
  BookOpen,
  Users,
  Database,
  Wallet,
  Package,
  Wrench,
  Map,
  Network,
  Calendar,
  GraduationCap,
  Scale,
  MessageCircle,
  ClipboardCheck,
  Newspaper,
  ClipboardList,
  School,
  type LucideIcon,
} from 'lucide-react';
import type { TuTabId, TuNavTabItem } from './types';
import type { UniversalSubtabCategory } from '../common';

export type TuTabCategory =
  | 'ringkasan'
  | 'persuratan'
  | 'kesiswaan'
  | 'kepegawaian'
  | 'keuangan'
  | 'sarpras';

export interface TuTabDefinition {
  id: TuTabId;
  label: string;
  shortLabel: string;
  category: TuTabCategory;
  icon: LucideIcon;
  color?: string;
  targetPath: string;
  /** Jika diisi, user wajib memiliki minimal salah satu capability berikut */
  anyOfCapabilities?: string[];
}

export interface TuMobileChildItem {
  id: string;
  label: string;
  shortLabel?: string;
  category?: string;
  icon: LucideIcon;
  targetPath: string;
  color?: string;
  badge?: string | number | null;
}

export const TU_CATEGORIES: UniversalSubtabCategory[] = [
  {
    id: 'ringkasan',
    label: 'Utama',
    shortLabel: 'Utama',
    icon: LayoutDashboard,
  },
  {
    id: 'persuratan',
    label: 'TU Persuratan & Humas',
    shortLabel: 'Persuratan',
    icon: Inbox,
  },
  {
    id: 'kesiswaan',
    label: 'TU Kesiswaan & Arsip',
    shortLabel: 'Kesiswaan',
    icon: GraduationCap,
  },
  {
    id: 'kepegawaian',
    label: 'TU Kepegawaian & Dapodik',
    shortLabel: 'Kepegawaian',
    icon: Users,
  },
  {
    id: 'keuangan',
    label: 'TU Keuangan & SPP',
    shortLabel: 'Keuangan',
    icon: Wallet,
  },
  {
    id: 'sarpras',
    label: 'TU Sarpras & KIB',
    shortLabel: 'Sarpras',
    icon: Package,
  },
];

export const TU_SUBTABS_BASE: TuTabDefinition[] = [
  // 🏠 UTAMA
  {
    id: 'beranda',
    label: 'Ringkasan',
    shortLabel: 'Ringkasan',
    category: 'ringkasan',
    icon: LayoutDashboard,
    targetPath: '/dashboard?tab=kepegawaian&subtab=beranda',
    color: 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400',
  },
  {
    id: 'surat-masuk',
    label: 'Surat Masuk',
    shortLabel: 'Masuk',
    category: 'persuratan',
    icon: Inbox,
    targetPath: '/dashboard?tab=kepegawaian&subtab=surat-masuk',
    color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
    anyOfCapabilities: ['correspondence.inbox.manage'],
  },
  {
    id: 'surat-keluar',
    label: 'Surat Keluar',
    shortLabel: 'Keluar',
    category: 'persuratan',
    icon: Send,
    targetPath: '/dashboard?tab=kepegawaian&subtab=surat-keluar',
    color: 'bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400',
    anyOfCapabilities: ['correspondence.outbox.manage', 'correspondence.outbox.sign'],
  },
  {
    id: 'ppid',
    label: 'Layanan PPID',
    shortLabel: 'PPID',
    category: 'persuratan',
    icon: Scale,
    targetPath: '/dashboard?tab=kepegawaian&subtab=ppid',
    color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
    anyOfCapabilities: ['tu.humas.guestbook.view', 'tu.humas.guestbook.manage', 'public.portal.articles.manage', 'tu.staff.manage'],
  },
  {
    id: 'berita_web',
    label: 'Berita Web (Humas)',
    shortLabel: 'Berita Web',
    category: 'persuratan',
    icon: Newspaper,
    targetPath: '/dashboard?tab=kepegawaian&subtab=berita_web',
    color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400',
    anyOfCapabilities: ['public.portal.articles.manage', 'tu.humas.guestbook.manage', 'tu.staff.manage'],
  },
  {
    id: 'proker_divisi',
    label: 'Program Kerja TU',
    shortLabel: 'Proker',
    category: 'kepegawaian',
    icon: ClipboardList,
    targetPath: '/dashboard?tab=kepegawaian&subtab=proker_divisi',
    color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
    anyOfCapabilities: ['tu.staff.manage', 'correspondence.outbox.sign'],
  },
  {
    id: 'kotak_saran',
    label: 'Kotak Saran',
    shortLabel: 'Kotak Saran',
    category: 'persuratan',
    icon: MessageCircle,
    targetPath: '/dashboard?tab=kepegawaian&subtab=kotak_saran',
    color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
    anyOfCapabilities: ['tu.humas.guestbook.view', 'tu.humas.guestbook.manage', 'tu.staff.manage'],
  },
  {
    id: 'pkks',
    label: 'Portofolio PKKS',
    shortLabel: 'PKKS',
    category: 'kepegawaian',
    icon: ClipboardCheck,
    targetPath: '/dashboard?tab=kepegawaian&subtab=pkks',
    color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
    anyOfCapabilities: ['tu.staff.manage', 'correspondence.outbox.sign'],
  },
  {
    id: 'perencanaan',
    label: 'RKJM / RKT / RKAS',
    shortLabel: 'RKJM/RKAS',
    category: 'keuangan',
    icon: FileText,
    targetPath: '/dashboard?tab=kepegawaian&subtab=perencanaan',
    color: 'bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400',
    anyOfCapabilities: ['tu.finance.reports.view', 'tu.finance.invoices.view.list', 'tu.staff.manage'],
  },
  {
    id: 'surat-keterangan',
    label: 'Surat Keterangan',
    shortLabel: 'Keterangan',
    category: 'persuratan',
    icon: FileText,
    targetPath: '/dashboard?tab=kepegawaian&subtab=surat-keterangan',
    color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400',
    anyOfCapabilities: ['correspondence.outbox.manage', 'correspondence.outbox.sign'],
  },
  {
    id: 'mutasi',
    label: 'Mutasi Siswa',
    shortLabel: 'Mutasi',
    category: 'kesiswaan',
    icon: ArrowLeftRight,
    targetPath: '/dashboard?tab=kepegawaian&subtab=mutasi',
    color: 'bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400',
    anyOfCapabilities: ['correspondence.outbox.manage', 'correspondence.outbox.sign', 'academic.transitions.manage'],
  },
  {
    id: 'bast-ijazah',
    label: 'Clearance & Ijazah',
    shortLabel: 'Clearance',
    category: 'kesiswaan',
    icon: Award,
    targetPath: '/dashboard?tab=kepegawaian&subtab=bast-ijazah',
    color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
    anyOfCapabilities: ['correspondence.outbox.manage', 'correspondence.outbox.sign', 'tu.finance.invoices.view.list', 'academic.transitions.manage', 'tu.library.clearance'],
  },

  // 🎓 KATEGORI: TU KESISWAAN & ARSIP
  {
    id: 'dkn',
    label: 'DKN',
    shortLabel: 'DKN',
    category: 'kesiswaan',
    icon: FileSpreadsheet,
    targetPath: '/dashboard?tab=kepegawaian&subtab=dkn',
    color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400',
    anyOfCapabilities: ['correspondence.outbox.manage', 'correspondence.outbox.sign', 'academic.dapodik.view', 'tu.kurikulum.dkn.view'],
  },
  {
    id: 'data-siswa',
    label: 'Data Siswa',
    shortLabel: 'Siswa',
    category: 'kesiswaan',
    icon: GraduationCap,
    targetPath: '/dashboard?tab=kepegawaian&subtab=data-siswa',
    color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400',
    anyOfCapabilities: ['academic.students.manage', 'academic.dapodik.view'],
  },
  {
    id: 'data-kelas',
    label: 'Data Kelas',
    shortLabel: 'Kelas',
    category: 'kesiswaan',
    icon: School,
    targetPath: '/dashboard?tab=kepegawaian&subtab=data-kelas',
    color: 'bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400',
    anyOfCapabilities: ['academic.structures.manage', 'academic.students.manage', 'academic.dapodik.view', 'academic.dapodik.manage', 'tu.kurikulum.dkn.view'],
  },
  {
    id: 'buku-induk',
    label: 'Buku Induk / Klapper',
    shortLabel: 'Klapper',
    category: 'kesiswaan',
    icon: BookOpen,
    targetPath: '/dashboard?tab=kepegawaian&subtab=buku-induk',
    color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400',
    anyOfCapabilities: ['academic.students.manage', 'academic.dapodik.view'],
  },

  // 👥 KATEGORI: TU KEPEGAWAIAN & DAPODIK
  {
    id: 'kepegawaian',
    label: 'Data PTK',
    shortLabel: 'PTK',
    category: 'kepegawaian',
    icon: Users,
    targetPath: '/dashboard?tab=kepegawaian&subtab=kepegawaian',
    color: 'bg-violet-50 dark:bg-violet-950/70 text-violet-600 dark:text-violet-400',
    anyOfCapabilities: ['academic.teachers.manage', 'tu.staff.view.list'],
  },
  {
    id: 'dapodik',
    label: 'Integrasi Dapodik',
    shortLabel: 'Dapodik',
    category: 'kepegawaian',
    icon: Database,
    targetPath: '/dashboard?tab=kepegawaian&subtab=dapodik',
    color: 'bg-cyan-50 dark:bg-cyan-950/70 text-cyan-600 dark:text-cyan-400',
    anyOfCapabilities: ['academic.dapodik.view', 'academic.dapodik.manage'],
  },
  {
    id: 'rapat',
    label: 'Rapat & Notulen',
    shortLabel: 'Rapat',
    category: 'kepegawaian',
    icon: Calendar,
    targetPath: '/dashboard?tab=kepegawaian&subtab=rapat',
    color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
    anyOfCapabilities: ['correspondence.outbox.manage', 'correspondence.outbox.sign', 'tu.staff.manage'],
  },

  // 💰 KATEGORI 3: KEUANGAN & SPP SEKOLAH
  {
    id: 'keuangan-spp',
    label: 'Keuangan SPP',
    shortLabel: 'SPP',
    category: 'keuangan',
    icon: Wallet,
    targetPath: '/dashboard?tab=kepegawaian&subtab=keuangan-spp',
    color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
    anyOfCapabilities: ['tu.finance.invoices.view.list', 'tu.finance.payments.view.history', 'tu.finance.reports.view'],
  },

  // 📦 KATEGORI 4: LOGISTIK & INVENTARIS SARPRAS TU
  {
    id: 'sarpras-inventaris',
    label: 'Inventaris KIB',
    shortLabel: 'Inventaris',
    category: 'sarpras',
    icon: Package,
    targetPath: '/dashboard?tab=kepegawaian&subtab=sarpras-inventaris',
    color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
    anyOfCapabilities: ['sarpras.inventory.view.list', 'sarpras.inventory.manage'],
  },
  {
    id: 'sarpras-peminjaman',
    label: 'Peminjaman',
    shortLabel: 'Pinjam',
    category: 'sarpras',
    icon: ArrowLeftRight,
    targetPath: '/dashboard?tab=kepegawaian&subtab=sarpras-peminjaman',
    color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400',
    anyOfCapabilities: ['sarpras.loans.manage', 'sarpras.inventory.view.list'],
  },
  {
    id: 'sarpras-perbaikan',
    label: 'Perbaikan',
    shortLabel: 'Servis',
    category: 'sarpras',
    icon: Wrench,
    targetPath: '/dashboard?tab=kepegawaian&subtab=sarpras-perbaikan',
    color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400',
    anyOfCapabilities: ['sarpras.repairs.view.list', 'sarpras.repairs.manage'],
  },
  {
    id: 'sarpras-denah',
    label: 'Denah Aset',
    shortLabel: 'Denah',
    category: 'sarpras',
    icon: Map,
    targetPath: '/dashboard?tab=kepegawaian&subtab=sarpras-denah',
    color: 'bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400',
    anyOfCapabilities: ['sarpras.denah.manage'],
  },

  {
    id: 'struktur_organisasi',
    label: 'Organisasi',
    shortLabel: 'Organisasi',
    category: 'kepegawaian',
    icon: Network,
    targetPath: '/dashboard?tab=kepegawaian&subtab=struktur_organisasi',
    color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400',
    anyOfCapabilities: ['academic.structure.manage', 'tu.staff.manage'],
  },
];

export interface TuTabBadges {
  suratMasukBaru?: number;
  suratKeluarDraft?: number;
  suratKeteranganBulanIni?: number;
  mutasiTotal?: number;
  sisaIjazah?: number;
  totalSiswaAktif?: number;
  totalPtk?: number;
}

export function hasTuTabAccess(
  tab: TuTabDefinition,
  canFn?: (capability: string) => boolean
): boolean {
  if (!canFn || !tab.anyOfCapabilities || tab.anyOfCapabilities.length === 0) {
    return true;
  }
  return tab.anyOfCapabilities.some((cap) => canFn(cap));
}

export function getTuNavTabs(
  badges?: TuTabBadges,
  canFn?: (capability: string) => boolean
): (TuNavTabItem & { category: TuTabCategory })[] {
  return TU_SUBTABS_BASE.filter((tab) => hasTuTabAccess(tab, canFn))?.map((tab) => {
    let badge: string | number | undefined;

    if (tab.id === 'surat-masuk' && badges?.suratMasukBaru && badges.suratMasukBaru > 0) {
      badge = badges.suratMasukBaru;
    }
    if (tab.id === 'surat-keluar' && badges?.suratKeluarDraft && badges.suratKeluarDraft > 0) {
      badge = badges.suratKeluarDraft;
    }
    if (tab.id === 'surat-keterangan' && badges?.suratKeteranganBulanIni && badges.suratKeteranganBulanIni > 0) {
      badge = badges.suratKeteranganBulanIni;
    }
    if (tab.id === 'mutasi' && badges?.mutasiTotal && badges.mutasiTotal > 0) {
      badge = badges.mutasiTotal;
    }
    if (tab.id === 'bast-ijazah' && badges?.sisaIjazah && badges.sisaIjazah > 0) {
      badge = badges.sisaIjazah;
    }
    if ((tab.id === 'buku-induk' || tab.id === 'data-siswa') && badges?.totalSiswaAktif !== undefined) {
      badge = badges.totalSiswaAktif;
    }
    if (tab.id === 'kepegawaian' && badges?.totalPtk && badges.totalPtk > 0) {
      badge = badges.totalPtk;
    }

    return {
      id: tab.id,
      label: tab.label,
      shortLabel: tab.shortLabel,
      category: tab.category,
      icon: tab.icon,
      badge,
    };
  });
}

export function getVisibleTuCategories(
  tabs: Array<{ category: string }>
): UniversalSubtabCategory[] {
  const activeIds = new Set(tabs?.map((t) => t.category) || []);
  return TU_CATEGORIES.filter((cat) => activeIds.has(cat.id));
}

export function getTuMobileChildren(
  canFn?: (capability: string) => boolean
): TuMobileChildItem[] {
  return TU_SUBTABS_BASE.filter((tab) => hasTuTabAccess(tab, canFn))?.map((tab) => ({
    id: tab.id,
    label: tab.label,
    shortLabel: tab.shortLabel,
    category: tab.category,
    icon: tab.icon,
    targetPath: tab.targetPath,
    color: tab.color,
  }));
}
