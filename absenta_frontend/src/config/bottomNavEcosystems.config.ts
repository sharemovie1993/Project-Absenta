import { 
  BookOpen, 
  BookOpenCheck,
  Users, 
  ShieldCheck, 
  Briefcase, 
  ShoppingCart, 
  User, 
  Calendar, 
  Clock,
  Home, 
  HeartPulse, 
  HeartHandshake, 
  FileText, 
  Trophy, 
  LayoutGrid,
  Laptop,
  Award,
  FileCheck2,
  ShieldAlert,
  Layers,
  CalendarCheck,
  GraduationCap,
  ArrowLeft,
  ArrowLeftRight,
  FileSpreadsheet,
  Inbox,
  Shield,
  Send,
  Wrench,
  Printer,
  Building2,
  Bell,
  CheckCircle2,
  CheckSquare,
  MessageSquare,
  Package,
  ShoppingBag,
  PiggyBank,
  ScanLine,
  AlertTriangle,
  HandCoins,
  Activity,
  MailOpen,
  Share2,
  ClipboardList,
  Compass,
  Scan,
  LogOut,
  UserCheck,
  ClipboardCheck,
  Scale,
  Database,
  LucideIcon
} from 'lucide-react';
import { getKaprogMobileChildren } from '@/components/dashboard/roles/kaprog/kaprogNavigation.config';
import { getKurikulumMobileChildren } from '@/components/dashboard/roles/kurikulum/kurikulumNavigation.config';
import { getKesiswaanMobileChildren } from '@/components/dashboard/roles/kesiswaan/kesiswaanNavigation.config';
import { getWalasMobileChildren } from '@/components/dashboard/roles/walikelas/walasNavigation.config';
import { getTuMobileChildren } from '@/components/dashboard/roles/tu/tuNavigation.config';
import { getHubinMobileChildren } from '@/components/dashboard/roles/hubin/hubinNavigation.config';
import { getSarprasMobileChildren } from '@/components/dashboard/roles/sarpras/sarprasNavigation.config';
import { getBpbkMobileChildren } from '@/components/dashboard/roles/bpbk/bpbkNavigation.config';
import { getBkkMobileChildren } from '@/components/dashboard/roles/bkk/bkkNavigation.config';
import { getKoperasiMobileChildren } from '@/components/dashboard/roles/koperasi/koperasiNavigation.config';

export interface MobileBottomSubItem {
  id: string;
  label: string;
  shortLabel?: string;
  category?: string;
  icon: LucideIcon | any;
  targetPath: string;
  badge?: string | number | null;
  color?: string;
  roleEcosystem?: EcosystemType;
}

export interface MobileBottomTabItem {
  id: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon | any;
  badge?: string;
  targetPath: string;
  isActive: (pathname: string, currentTabParam: string | null) => boolean;
  children?: MobileBottomSubItem[];
  roleEcosystem?: EcosystemType;
  isRoleDashboard?: boolean;
}

export type EcosystemType = 
  | 'siswa'
  | 'kaprog' 
  | 'walas' 
  | 'tu' 
  | 'kurikulum' 
  | 'kesiswaan' 
  | 'ketarunaan'
  | 'dhuha'
  | 'ekologi'
  | 'hubin' 
  | 'bpbk' 
  | 'bkk' 
  | 'sarpras' 
  | 'toolman'
  | 'ekskul'
  | 'pembimbing_pkl'
  | 'satpam'
  | 'koperasi' 
  | 'bendahara'
  | 'piket' 
  | 'admin' 
  | 'kepsek'
  | 'portal';

export interface EcosystemTheme {
  isLayer2: boolean;
  navBarClass: string;
  activeTextClass: string;
  inactiveTextClass: string;
  activePillClass: string;
  dotColorClass: string;
  fabClass?: string;
}

/**
 * Mendapatkan label formal ekosistem divisi untuk context eyebrow di topbar
 */
export function getEcosystemLabel(ecosystem: EcosystemType): string {
  switch (ecosystem) {
    case 'kurikulum': return 'Kurikulum';
    case 'hubin': return 'Hubinmas';
    case 'pembimbing_pkl': return 'Hubin • PKL';
    case 'bkk': return 'Hubin • BKK';
    case 'kesiswaan': return 'Kesiswaan';
    case 'ketarunaan': return 'Kesiswaan • Ketarunaan';
    case 'dhuha': return 'Kesiswaan • Pembiasaan Dhuha';
    case 'ekologi': return 'Kesiswaan • Ekologi & Adiwiyata';
    case 'ekskul': return 'Kesiswaan • Ekskul';
    case 'satpam': return 'Kesiswaan • Keamanan';
    case 'piket': return 'Kesiswaan • Piket';
    case 'kaprog': return 'Program Keahlian';
    case 'walas': return 'Wali Kelas';
    case 'tu': return 'Tata Usaha';
    case 'bpbk': return 'BK / Konseling';
    case 'sarpras': return 'Sarpras';
    case 'toolman': return 'Sarpras • Toolman';
    case 'koperasi': return 'Koperasi';
    case 'bendahara': return 'Bendahara BOS/BOPD';
    case 'admin': return 'Administrator';
    case 'kepsek': return 'Kepala Sekolah';
    case 'siswa': return 'Siswa';
    case 'portal': return 'Ruang Pendidik';
    default: return 'Absenta';
  }
}

/**
 * ── DESIGN TOKEN SYSTEM: ECOSYSTEM COLOR TOKENS (SSOT) ──
 * Standar token warna tombol, gradien, badge, dan aksen terpadu per divisi ekosistem
 */
export interface EcosystemColorTokens {
  primaryColor: string;
  primaryButtonClass: string;
  primaryToolbarClass: string;
  activeButton: string;
  activeIconBg: string;
  subtleBg: string;
  subtleText: string;
  primaryText: string;
  badgeClass: string;
  borderClass: string;
  shadowClass: string;
  focusRingClass: string;
  accentClass: string;
  /** SSOT Desktop & Unified Hero Banner palette (deep rich non-neon tone) */
  heroBg: string;
  heroBorder: string;
  heroGlow: string;
  /** Warna hex aksen ekosistem untuk CSS variable (--ecosystem-accent, mis. scrollbar hover) */
  accentHex: string;
}

export function getEcosystemTokens(ecosystem: EcosystemType): EcosystemColorTokens {
  switch (ecosystem) {
    case 'kurikulum':
    case 'dhuha':
    case 'bendahara':
    case 'ekologi':
      return {
        primaryColor: 'emerald-600',
        primaryButtonClass: 'bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-emerald-600 to-teal-700 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-emerald-50 dark:bg-emerald-950/60',
        subtleText: 'text-emerald-700 dark:text-emerald-300',
        primaryText: 'text-emerald-600 dark:text-emerald-400',
        badgeClass: 'bg-emerald-500 text-white',
        borderClass: 'border-emerald-200 dark:border-emerald-800/80',
        shadowClass: 'shadow-emerald-900/20',
        focusRingClass: 'focus:ring-emerald-500/20',
        accentClass: 'accent-emerald-600 text-emerald-600',
        heroBg: 'linear-gradient(135deg, #022c22 0%, #065f46 52%, #064e3b 100%)',
        heroBorder: 'border-emerald-500/30',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(52, 211, 153, 0.20), transparent 62%)',
        accentHex: '#059669',
      };
    case 'hubin':
    case 'bkk':
    case 'pembimbing_pkl':
      return {
        primaryColor: 'orange-600',
        primaryButtonClass: 'bg-orange-600 hover:bg-orange-500 dark:bg-orange-600 dark:hover:bg-orange-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-orange-600 hover:bg-orange-500 dark:bg-orange-600 dark:hover:bg-orange-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-orange-600 to-amber-700 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-orange-50 dark:bg-orange-950/60',
        subtleText: 'text-orange-700 dark:text-orange-300',
        primaryText: 'text-orange-600 dark:text-orange-400',
        badgeClass: 'bg-orange-500 text-white',
        borderClass: 'border-orange-200 dark:border-orange-800/80',
        shadowClass: 'shadow-orange-900/20',
        focusRingClass: 'focus:ring-orange-500/20',
        accentClass: 'accent-orange-600 text-orange-600',
        heroBg: 'linear-gradient(135deg, #431407 0%, #9a3412 52%, #7c2d12 100%)',
        heroBorder: 'border-amber-500/30',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(251, 191, 36, 0.22), transparent 62%)',
        accentHex: '#ea580c',
      };
    case 'kesiswaan':
    case 'ketarunaan':
    case 'ekskul':
    case 'satpam':
    case 'piket':
      return {
        primaryColor: 'rose-600',
        primaryButtonClass: 'bg-rose-600 hover:bg-rose-500 dark:bg-rose-600 dark:hover:bg-rose-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-rose-600 hover:bg-rose-500 dark:bg-rose-600 dark:hover:bg-rose-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-rose-600 to-red-700 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-rose-50 dark:bg-rose-950/60',
        subtleText: 'text-rose-700 dark:text-rose-300',
        primaryText: 'text-rose-600 dark:text-rose-400',
        badgeClass: 'bg-rose-500 text-white',
        borderClass: 'border-rose-200 dark:border-rose-800/80',
        shadowClass: 'shadow-rose-900/20',
        focusRingClass: 'focus:ring-rose-500/20',
        accentClass: 'accent-rose-600 text-rose-600',
        heroBg: 'linear-gradient(135deg, #4c0519 0%, #9f1239 52%, #881337 100%)',
        heroBorder: 'border-rose-500/30',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(251, 113, 133, 0.20), transparent 62%)',
        accentHex: '#e11d48',
      };
    case 'walas':
      return {
        primaryColor: 'sky-600',
        primaryButtonClass: 'bg-sky-600 hover:bg-sky-500 dark:bg-sky-600 dark:hover:bg-sky-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-sky-600 hover:bg-sky-500 dark:bg-sky-600 dark:hover:bg-sky-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-sky-600 to-blue-700 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-sky-50 dark:bg-sky-950/60',
        subtleText: 'text-sky-700 dark:text-sky-300',
        primaryText: 'text-sky-600 dark:text-sky-400',
        badgeClass: 'bg-sky-500 text-white',
        borderClass: 'border-sky-200 dark:border-sky-800/80',
        shadowClass: 'shadow-sky-900/20',
        focusRingClass: 'focus:ring-sky-500/20',
        accentClass: 'accent-sky-600 text-sky-600',
        heroBg: 'linear-gradient(135deg, #0c4a6e 0%, #0369a1 52%, #075985 100%)',
        heroBorder: 'border-sky-400/30',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(56, 189, 248, 0.22), transparent 62%)',
        accentHex: '#0284c7',
      };
    case 'kaprog':
      return {
        primaryColor: 'amber-600',
        primaryButtonClass: 'bg-amber-600 hover:bg-amber-500 dark:bg-amber-600 dark:hover:bg-amber-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-amber-600 hover:bg-amber-500 dark:bg-amber-600 dark:hover:bg-amber-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-amber-600 to-amber-700 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-amber-50 dark:bg-amber-950/60',
        subtleText: 'text-amber-700 dark:text-amber-300',
        primaryText: 'text-amber-600 dark:text-amber-400',
        badgeClass: 'bg-amber-500 text-white',
        borderClass: 'border-amber-200 dark:border-amber-800/80',
        shadowClass: 'shadow-amber-900/20',
        focusRingClass: 'focus:ring-amber-500/20',
        accentClass: 'accent-amber-600 text-amber-600',
        heroBg: 'linear-gradient(135deg, #451a03 0%, #92400e 52%, #78350f 100%)',
        heroBorder: 'border-amber-400/30',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(251, 191, 36, 0.22), transparent 62%)',
        accentHex: '#d97706',
      };
    case 'tu':
      return {
        primaryColor: 'indigo-700',
        primaryButtonClass: 'bg-indigo-700 hover:bg-indigo-600 dark:bg-indigo-700 dark:hover:bg-indigo-600 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-indigo-700 hover:bg-indigo-600 dark:bg-indigo-700 dark:hover:bg-indigo-600 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-indigo-700 to-slate-800 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-indigo-50 dark:bg-indigo-950/60',
        subtleText: 'text-indigo-700 dark:text-indigo-300',
        primaryText: 'text-indigo-600 dark:text-indigo-400',
        badgeClass: 'bg-indigo-600 text-white',
        borderClass: 'border-indigo-200 dark:border-indigo-800/80',
        shadowClass: 'shadow-indigo-950/20',
        focusRingClass: 'focus:ring-indigo-500/20',
        accentClass: 'accent-indigo-600 text-indigo-600',
        heroBg: 'linear-gradient(135deg, #172554 0%, #1d4ed8 55%, #1e3a8a 100%)',
        heroBorder: 'border-blue-400/30',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(96, 165, 250, 0.22), transparent 62%)',
        accentHex: '#1d4ed8',
      };
    case 'bpbk':
      return {
        primaryColor: 'purple-600',
        primaryButtonClass: 'bg-purple-600 hover:bg-purple-500 dark:bg-purple-600 dark:hover:bg-purple-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-purple-600 hover:bg-purple-500 dark:bg-purple-600 dark:hover:bg-purple-500 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-purple-600 to-violet-800 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-purple-50 dark:bg-purple-950/60',
        subtleText: 'text-purple-700 dark:text-purple-300',
        primaryText: 'text-purple-600 dark:text-purple-400',
        badgeClass: 'bg-purple-600 text-white',
        borderClass: 'border-purple-200 dark:border-purple-800/80',
        shadowClass: 'shadow-purple-900/20',
        focusRingClass: 'focus:ring-purple-500/20',
        accentClass: 'accent-purple-600 text-purple-600',
        heroBg: 'linear-gradient(135deg, #1e1b4b 0%, #4c1d95 55%, #3b0764 100%)',
        heroBorder: 'border-purple-400/30',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(192, 132, 252, 0.18), transparent 62%)',
        accentHex: '#7c3aed',
      };
    case 'sarpras':
    case 'toolman':
      return {
        primaryColor: 'teal-700',
        primaryButtonClass: 'bg-teal-700 hover:bg-teal-600 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-teal-700 hover:bg-teal-600 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-teal-700 to-emerald-800 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-teal-50 dark:bg-teal-950/60',
        subtleText: 'text-teal-700 dark:text-teal-300',
        primaryText: 'text-teal-600 dark:text-teal-400',
        badgeClass: 'bg-teal-600 text-white',
        borderClass: 'border-teal-200 dark:border-teal-800/80',
        shadowClass: 'shadow-teal-900/20',
        focusRingClass: 'focus:ring-teal-500/20',
        accentClass: 'accent-teal-600 text-teal-600',
        heroBg: 'linear-gradient(135deg, #042f2e 0%, #0f766e 52%, #115e59 100%)',
        heroBorder: 'border-teal-400/30',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(45, 212, 191, 0.20), transparent 62%)',
        accentHex: '#0f766e',
      };
    case 'koperasi':
      return {
        primaryColor: 'emerald-700',
        primaryButtonClass: 'bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-emerald-700 to-green-800 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-emerald-50 dark:bg-emerald-950/60',
        subtleText: 'text-emerald-700 dark:text-emerald-300',
        primaryText: 'text-emerald-600 dark:text-emerald-400',
        badgeClass: 'bg-emerald-600 text-white',
        borderClass: 'border-emerald-200 dark:border-emerald-800/80',
        shadowClass: 'shadow-emerald-900/20',
        focusRingClass: 'focus:ring-emerald-500/20',
        accentClass: 'accent-emerald-600 text-emerald-600',
        heroBg: 'linear-gradient(135deg, #052e16 0%, #15803d 52%, #166534 100%)',
        heroBorder: 'border-emerald-400/30',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(74, 222, 128, 0.20), transparent 62%)',
        accentHex: '#15803d',
      };
    case 'admin':
      return {
        primaryColor: 'slate-800',
        primaryButtonClass: 'bg-slate-800 hover:bg-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-slate-800 hover:bg-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-slate-800 to-slate-950 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-slate-100 dark:bg-slate-800',
        subtleText: 'text-slate-800 dark:text-slate-200',
        primaryText: 'text-slate-800 dark:text-slate-200',
        badgeClass: 'bg-slate-800 text-white',
        borderClass: 'border-slate-300 dark:border-slate-700',
        shadowClass: 'shadow-slate-950/20',
        focusRingClass: 'focus:ring-slate-500/20',
        accentClass: 'accent-slate-800 text-slate-800',
        heroBg: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0f172a 100%)',
        heroBorder: 'border-slate-700/60',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(59, 130, 246, 0.18), transparent 62%)',
        accentHex: '#334155',
      };
    case 'kepsek':
      return {
        primaryColor: 'indigo-800',
        primaryButtonClass: 'bg-indigo-800 hover:bg-indigo-700 dark:bg-indigo-800 dark:hover:bg-indigo-700 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        primaryToolbarClass: 'bg-indigo-800 hover:bg-indigo-700 dark:bg-indigo-800 dark:hover:bg-indigo-700 text-white font-bold border-none shadow-xs transition-all active:scale-95',
        activeButton: 'bg-gradient-to-r from-indigo-800 to-slate-900 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-indigo-50 dark:bg-indigo-950/60',
        subtleText: 'text-indigo-700 dark:text-indigo-300',
        primaryText: 'text-indigo-600 dark:text-indigo-400',
        badgeClass: 'bg-indigo-600 text-white',
        borderClass: 'border-indigo-200 dark:border-indigo-800/80',
        shadowClass: 'shadow-indigo-950/20',
        focusRingClass: 'focus:ring-indigo-500/20',
        accentClass: 'accent-indigo-600 text-indigo-600',
        heroBg: 'linear-gradient(135deg, #0b1120 0%, #1e3a5f 55%, #0f172a 100%)',
        heroBorder: 'border-sky-400/25',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(56, 189, 248, 0.20), transparent 62%)',
        accentHex: '#1e3a5f',
      };
    case 'portal':
    case 'siswa':
    default:
      return {
        primaryColor: 'indigo-600',
        primaryButtonClass: 'bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-xs focus:ring-blue-500 dark:bg-blue-600 dark:hover:bg-blue-700',
        primaryToolbarClass: 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-all hover:-translate-y-[1px]',
        activeButton: 'bg-gradient-to-r from-indigo-600 to-indigo-700 text-white',
        activeIconBg: 'bg-white/20 text-white',
        subtleBg: 'bg-indigo-50 dark:bg-indigo-950/60',
        subtleText: 'text-indigo-600 dark:text-indigo-400',
        primaryText: 'text-indigo-600 dark:text-indigo-400',
        badgeClass: 'bg-indigo-600 text-white',
        borderClass: 'border-indigo-200 dark:border-indigo-800/80',
        shadowClass: 'shadow-indigo-600/25',
        focusRingClass: 'focus:ring-indigo-500/20',
        accentClass: 'accent-indigo-600 text-indigo-600',
        heroBg: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0f172a 100%)',
        heroBorder: 'border-slate-700/60',
        heroGlow: 'radial-gradient(560px circle at 92% 14%, rgba(59, 130, 246, 0.18), transparent 62%)',
        accentHex: '#475569',
      };
  }
}

/**
 * ── DESIGN TOKEN: ECOSYSTEM SOLID/GRADIENT BANNER CLASS (SSOT) ──
 * Digunakan oleh Topbar dan Drawer Header untuk memberikan penanda visual ekosistem divisi yang konsisten.
 */
export function getEcosystemGradientClass(ecosystem: EcosystemType): string {
  switch (ecosystem) {
    case 'kurikulum':
      return 'bg-gradient-to-r from-emerald-600 via-emerald-600 to-teal-700 text-white border-emerald-400/40 shadow-xs shadow-emerald-950/20';
    case 'hubin':
    case 'pembimbing_pkl':
    case 'bkk':
      return 'bg-gradient-to-r from-orange-600 via-orange-600 to-amber-700 text-white border-orange-400/40 shadow-xs shadow-orange-950/20';
    case 'kesiswaan':
    case 'ketarunaan':
    case 'ekskul':
    case 'piket':
    case 'satpam':
      return 'bg-gradient-to-r from-rose-600 via-rose-600 to-red-700 text-white border-rose-400/40 shadow-xs shadow-rose-950/20';
    case 'kaprog':
      return 'bg-gradient-to-r from-amber-600 via-amber-600 to-amber-700 text-white border-amber-400/40 shadow-xs shadow-amber-950/20';
    case 'walas':
      return 'bg-gradient-to-r from-sky-600 via-sky-600 to-blue-700 text-white border-sky-400/40 shadow-xs shadow-sky-950/20';
    case 'sarpras':
    case 'toolman':
      return 'bg-gradient-to-r from-teal-700 via-teal-700 to-emerald-800 text-white border-teal-400/40 shadow-xs shadow-teal-950/20';
    case 'tu':
      return 'bg-gradient-to-r from-indigo-700 via-indigo-700 to-slate-800 text-white border-indigo-400/40 shadow-xs shadow-indigo-950/20';
    case 'bpbk':
      return 'bg-gradient-to-r from-purple-600 via-purple-600 to-violet-800 text-white border-purple-400/40 shadow-xs shadow-purple-950/20';
    case 'koperasi':
      return 'bg-gradient-to-r from-emerald-700 via-emerald-700 to-green-800 text-white border-emerald-400/40 shadow-xs shadow-emerald-950/20';
    case 'admin':
      return 'bg-gradient-to-r from-slate-800 via-slate-800 to-slate-950 text-white border-slate-600/40 shadow-xs shadow-slate-950/20';
    case 'portal':
      return 'bg-gradient-to-r from-indigo-600 via-purple-600 to-blue-700 text-white border-indigo-400/40 shadow-xs shadow-indigo-950/25';
    case 'kepsek':
      return 'bg-gradient-to-r from-indigo-800 via-indigo-900 to-slate-900 text-white border-indigo-500/40 shadow-xs shadow-indigo-950/30';
    default:
      return 'bg-gradient-to-r from-indigo-600 via-purple-600 to-blue-700 text-white border-indigo-400/40 shadow-xs shadow-indigo-950/25';
  }
}

/**
 * ── DESIGN TOKEN: LAYER 1 BASE PORTAL ROLE DASHBOARD STYLING ──
 * Digunakan saat tombol launcher divisi berada di bilah Layer 1 (Portal Pendidik).
 * Membawa warna khas lingkungan divisi + pulsing/blinking live highlight indicator.
 */
export interface RoleEcosystemStyle {
  pillBg: string;
  iconColor: string;
  pillRing: string;
  labelColor: string;
  dotColor: string;
  pulseDotRing: string;
  glowShadow: string;
}

export function getRoleEcosystemFromDashId(dashId: string): EcosystemType | null {
  switch (dashId) {
    case 'dash-kaprog': return 'kaprog';
    case 'dash-walas': return 'walas';
    case 'dash-tu': return 'tu';
    case 'dash-kurikulum': return 'kurikulum';
    case 'dash-kesiswaan': return 'kesiswaan';
    case 'dash-hubin': return 'hubin';
    case 'dash-bk': return 'bpbk';
    case 'dash-bkk': return 'bkk';
    case 'dash-sarpras': return 'sarpras';
    case 'dash-toolman': return 'toolman';
    case 'dash-ekskul': return 'ekskul';
    case 'dash-pembimbing-pkl': return 'pembimbing_pkl';
    case 'dash-koperasi': return 'koperasi';
    case 'dash-bendahara': return 'bendahara';
    case 'dash-satpam': return 'satpam';
    case 'dash-piket': return 'piket';
    default: return null;
  }
}

export function getRoleEcosystemStyles(ecosystem: EcosystemType): RoleEcosystemStyle {
  switch (ecosystem) {
    case 'walas':
      return {
        pillBg: 'bg-sky-100 dark:bg-sky-900/60',
        iconColor: 'text-sky-600 dark:text-sky-300',
        pillRing: 'ring-1.5 ring-sky-300 dark:ring-sky-600',
        labelColor: 'text-sky-700 dark:text-sky-300 font-bold',
        dotColor: 'bg-sky-500',
        pulseDotRing: 'bg-sky-400',
        glowShadow: 'shadow-xs shadow-sky-500/30',
      };
    case 'kaprog':
      return {
        pillBg: 'bg-amber-100 dark:bg-amber-900/60',
        iconColor: 'text-amber-700 dark:text-amber-300',
        pillRing: 'ring-1.5 ring-amber-300 dark:ring-amber-600',
        labelColor: 'text-amber-700 dark:text-amber-300 font-bold',
        dotColor: 'bg-amber-500',
        pulseDotRing: 'bg-amber-400',
        glowShadow: 'shadow-xs shadow-amber-500/30',
      };
    case 'tu':
      return {
        pillBg: 'bg-indigo-100 dark:bg-indigo-900/60',
        iconColor: 'text-indigo-700 dark:text-indigo-300',
        pillRing: 'ring-1.5 ring-indigo-300 dark:ring-indigo-600',
        labelColor: 'text-indigo-700 dark:text-indigo-300 font-bold',
        dotColor: 'bg-indigo-500',
        pulseDotRing: 'bg-indigo-400',
        glowShadow: 'shadow-xs shadow-indigo-500/30',
      };
    case 'kurikulum':
    case 'dhuha':
    case 'bendahara':
    case 'ekologi':
      return {
        pillBg: 'bg-emerald-100 dark:bg-emerald-900/60',
        iconColor: 'text-emerald-700 dark:text-emerald-300',
        pillRing: 'ring-1.5 ring-emerald-300 dark:ring-emerald-600',
        labelColor: 'text-emerald-700 dark:text-emerald-300 font-bold',
        dotColor: 'bg-emerald-500',
        pulseDotRing: 'bg-emerald-400',
        glowShadow: 'shadow-xs shadow-emerald-500/30',
      };
    case 'kesiswaan':
    case 'ketarunaan':
    case 'ekskul':
    case 'satpam':
      return {
        pillBg: 'bg-rose-100 dark:bg-rose-900/60',
        iconColor: 'text-rose-700 dark:text-rose-300',
        pillRing: 'ring-1.5 ring-rose-300 dark:ring-rose-600',
        labelColor: 'text-rose-700 dark:text-rose-300 font-bold',
        dotColor: 'bg-rose-500',
        pulseDotRing: 'bg-rose-400',
        glowShadow: 'shadow-xs shadow-rose-500/30',
      };
    case 'piket':
      return {
        pillBg: 'bg-blue-100 dark:bg-blue-900/60',
        iconColor: 'text-blue-700 dark:text-blue-300',
        pillRing: 'ring-1.5 ring-blue-300 dark:ring-blue-600',
        labelColor: 'text-blue-700 dark:text-blue-300 font-bold',
        dotColor: 'bg-blue-500',
        pulseDotRing: 'bg-blue-400',
        glowShadow: 'shadow-xs shadow-blue-500/30',
      };
    case 'hubin':
      return {
        pillBg: 'bg-orange-100 dark:bg-orange-900/60',
        iconColor: 'text-orange-700 dark:text-orange-300',
        pillRing: 'ring-1.5 ring-orange-300 dark:ring-orange-600',
        labelColor: 'text-orange-700 dark:text-orange-300 font-bold',
        dotColor: 'bg-orange-500',
        pulseDotRing: 'bg-orange-400',
        glowShadow: 'shadow-xs shadow-orange-500/30',
      };
    case 'pembimbing_pkl':
      return {
        pillBg: 'bg-teal-100 dark:bg-teal-900/60',
        iconColor: 'text-teal-700 dark:text-teal-300',
        pillRing: 'ring-1.5 ring-teal-300 dark:ring-teal-600',
        labelColor: 'text-teal-700 dark:text-teal-300 font-bold',
        dotColor: 'bg-teal-500',
        pulseDotRing: 'bg-teal-400',
        glowShadow: 'shadow-xs shadow-teal-500/30',
      };
    case 'bpbk':
      return {
        pillBg: 'bg-purple-100 dark:bg-purple-900/60',
        iconColor: 'text-purple-700 dark:text-purple-300',
        pillRing: 'ring-1.5 ring-purple-300 dark:ring-purple-600',
        labelColor: 'text-purple-700 dark:text-purple-300 font-bold',
        dotColor: 'bg-purple-500',
        pulseDotRing: 'bg-purple-400',
        glowShadow: 'shadow-xs shadow-purple-500/30',
      };
    case 'bkk':
      return {
        pillBg: 'bg-cyan-100 dark:bg-cyan-900/60',
        iconColor: 'text-cyan-700 dark:text-cyan-300',
        pillRing: 'ring-1.5 ring-cyan-300 dark:ring-cyan-600',
        labelColor: 'text-cyan-700 dark:text-cyan-300 font-bold',
        dotColor: 'bg-cyan-500',
        pulseDotRing: 'bg-cyan-400',
        glowShadow: 'shadow-xs shadow-cyan-500/30',
      };
    case 'sarpras':
      return {
        pillBg: 'bg-teal-100 dark:bg-teal-900/60',
        iconColor: 'text-teal-700 dark:text-teal-300',
        pillRing: 'ring-1.5 ring-teal-300 dark:ring-teal-600',
        labelColor: 'text-teal-700 dark:text-teal-300 font-bold',
        dotColor: 'bg-teal-500',
        pulseDotRing: 'bg-teal-400',
        glowShadow: 'shadow-xs shadow-teal-500/30',
      };
    case 'toolman':
      return {
        pillBg: 'bg-amber-100 dark:bg-amber-900/60',
        iconColor: 'text-amber-700 dark:text-amber-300',
        pillRing: 'ring-1.5 ring-amber-300 dark:ring-amber-600',
        labelColor: 'text-amber-700 dark:text-amber-300 font-bold',
        dotColor: 'bg-amber-500',
        pulseDotRing: 'bg-amber-400',
        glowShadow: 'shadow-xs shadow-amber-500/30',
      };
    case 'koperasi':
      return {
        pillBg: 'bg-emerald-100 dark:bg-emerald-900/60',
        iconColor: 'text-emerald-700 dark:text-emerald-300',
        pillRing: 'ring-1.5 ring-emerald-300 dark:ring-emerald-600',
        labelColor: 'text-emerald-700 dark:text-emerald-300 font-bold',
        dotColor: 'bg-emerald-500',
        pulseDotRing: 'bg-emerald-400',
        glowShadow: 'shadow-xs shadow-emerald-500/30',
      };
    case 'admin':
      return {
        pillBg: 'bg-slate-100 dark:bg-slate-800',
        iconColor: 'text-slate-700 dark:text-slate-300',
        pillRing: 'ring-1 ring-slate-300 dark:ring-slate-700',
        labelColor: 'text-slate-700 dark:text-slate-300 font-bold',
        dotColor: 'bg-slate-500',
        pulseDotRing: 'bg-slate-400',
        glowShadow: 'shadow-xs shadow-slate-500/20',
      };
    default:
      return {
        pillBg: 'bg-indigo-100 dark:bg-indigo-900/60',
        iconColor: 'text-indigo-700 dark:text-indigo-300',
        pillRing: 'ring-1.5 ring-indigo-300 dark:ring-indigo-600',
        labelColor: 'text-indigo-700 dark:text-indigo-300 font-bold',
        dotColor: 'bg-indigo-500',
        pulseDotRing: 'bg-indigo-400',
        glowShadow: 'shadow-xs shadow-indigo-500/20',
      };
  }
}

/**
 * Mendapatkan tema visual Layer 1 (Portal) vs Layer 2 (Workspace Ekosistem)
 * Warna disesuaikan dengan identitas brand masing-masing divisi untuk kontras maksimal di mobile.
 */
export function getEcosystemTheme(
  ecosystem: EcosystemType, 
  isSiswa: boolean = false, 
  isKepsek: boolean = false
): EcosystemTheme {
  if (ecosystem === 'portal' || ecosystem === 'siswa' || isSiswa || isKepsek) {
    return {
      isLayer2: false,
      navBarClass: 'bg-white/95 dark:bg-slate-900/95 border-t border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100 shadow-2xl',
      activeTextClass: 'text-indigo-600 dark:text-indigo-400 font-bold',
      inactiveTextClass: 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium',
      activePillClass: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shadow-xs',
      dotColorClass: 'bg-indigo-600 dark:bg-indigo-400',
      fabClass: 'bg-indigo-600 dark:bg-indigo-500 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-indigo-600/35',
    };
  }

  switch (ecosystem) {
    // 🟨 KAPROG (Jurusan / Kejuruan)
    case 'kaprog':
      return {
        isLayer2: true,
        navBarClass: 'bg-gradient-to-r from-amber-600 via-amber-600 to-amber-700 text-white border-t-2 border-amber-300 shadow-2xl shadow-amber-950/40',
        activeTextClass: 'text-white font-black',
        inactiveTextClass: 'text-amber-100/75 hover:text-white font-medium',
        activePillClass: 'bg-white/25 text-white ring-1 ring-white/50 shadow-xs backdrop-blur-xs',
        dotColorClass: 'bg-amber-200',
        fabClass: 'bg-gradient-to-tr from-amber-600 to-amber-700 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-amber-950/40',
      };

    // 🟦 WALI KELAS (Kelas Binaan & Pengasuhan Rombel)
    case 'walas':
      return {
        isLayer2: true,
        navBarClass: 'bg-gradient-to-r from-sky-600 via-sky-600 to-blue-700 text-white border-t-2 border-sky-300 shadow-2xl shadow-sky-950/40',
        activeTextClass: 'text-white font-black',
        inactiveTextClass: 'text-sky-100/75 hover:text-white font-medium',
        activePillClass: 'bg-white/25 text-white ring-1 ring-white/50 shadow-xs backdrop-blur-xs',
        dotColorClass: 'bg-sky-200',
        fabClass: 'bg-gradient-to-tr from-sky-600 to-blue-700 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-sky-950/40',
      };

    // 🪪 TATA USAHA (Administrasi, Persuratan & Kepegawaian)
    case 'tu':
      return {
        isLayer2: true,
        navBarClass: 'bg-gradient-to-r from-indigo-700 via-indigo-700 to-slate-800 text-white border-t-2 border-indigo-300 shadow-2xl shadow-indigo-950/40',
        activeTextClass: 'text-white font-black',
        inactiveTextClass: 'text-indigo-100/75 hover:text-white font-medium',
        activePillClass: 'bg-white/25 text-white ring-1 ring-white/50 shadow-xs backdrop-blur-xs',
        dotColorClass: 'bg-indigo-200',
        fabClass: 'bg-gradient-to-tr from-indigo-700 to-slate-800 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-indigo-950/40',
      };

    // 🟩 WAKA KURIKULUM (Akademik, KBM, Penjadwalan & CBT)
    case 'kurikulum':
    case 'dhuha':
    case 'bendahara':
    case 'ekologi':
      return {
        isLayer2: true,
        navBarClass: 'bg-gradient-to-r from-emerald-600 via-emerald-600 to-teal-700 text-white border-t-2 border-emerald-300 shadow-2xl shadow-emerald-950/40',
        activeTextClass: 'text-white font-black',
        inactiveTextClass: 'text-emerald-100/75 hover:text-white font-medium',
        activePillClass: 'bg-white/25 text-white ring-1 ring-white/50 shadow-xs backdrop-blur-xs',
        dotColorClass: 'bg-emerald-200',
        fabClass: 'bg-gradient-to-tr from-emerald-600 to-teal-700 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-emerald-950/40',
      };

    // 🟥 WAKA KESISWAAN (Induk: Kesiswaan, Ekskul, Piket, Satpam/Gerbang)
    case 'kesiswaan':
    case 'ketarunaan':
    case 'ekskul':
    case 'piket':
    case 'satpam':
      return {
        isLayer2: true,
        navBarClass: 'bg-gradient-to-r from-rose-600 via-rose-600 to-red-700 text-white border-t-2 border-rose-300 shadow-2xl shadow-rose-950/40',
        activeTextClass: 'text-white font-black',
        inactiveTextClass: 'text-rose-100/75 hover:text-white font-medium',
        activePillClass: 'bg-white/25 text-white ring-1 ring-white/50 shadow-xs backdrop-blur-xs',
        dotColorClass: 'bg-rose-200',
        fabClass: 'bg-gradient-to-tr from-rose-600 to-red-700 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-rose-950/40',
      };

    // 🟧 WAKA HUBINMAS (Induk: Hubin, Pembimbing PKL, BKK/Tracer Study)
    case 'hubin':
    case 'pembimbing_pkl':
    case 'bkk':
      return {
        isLayer2: true,
        navBarClass: 'bg-gradient-to-r from-orange-600 via-orange-600 to-amber-700 text-white border-t-2 border-orange-300 shadow-2xl shadow-orange-950/40',
        activeTextClass: 'text-white font-black',
        inactiveTextClass: 'text-orange-100/75 hover:text-white font-medium',
        activePillClass: 'bg-white/25 text-white ring-1 ring-white/50 shadow-xs backdrop-blur-xs',
        dotColorClass: 'bg-orange-200',
        fabClass: 'bg-gradient-to-tr from-orange-600 to-amber-700 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-orange-950/40',
      };

    // 🌲 WAKA SARPRAS (Induk: Sarpras & Toolman / Bengkel)
    case 'sarpras':
    case 'toolman':
      return {
        isLayer2: true,
        navBarClass: 'bg-gradient-to-r from-teal-700 via-teal-700 to-emerald-800 text-white border-t-2 border-teal-300 shadow-2xl shadow-teal-950/40',
        activeTextClass: 'text-white font-black',
        inactiveTextClass: 'text-teal-100/75 hover:text-white font-medium',
        activePillClass: 'bg-white/25 text-white ring-1 ring-white/50 shadow-xs backdrop-blur-xs',
        dotColorClass: 'bg-teal-200',
        fabClass: 'bg-gradient-to-tr from-teal-700 to-emerald-800 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-teal-950/40',
      };

    // 🟪 BIMBINGAN KONSELING (BP / BK)
    case 'bpbk':
      return {
        isLayer2: true,
        navBarClass: 'bg-gradient-to-r from-purple-600 via-purple-600 to-violet-800 text-white border-t-2 border-purple-300 shadow-2xl shadow-purple-950/40',
        activeTextClass: 'text-white font-black',
        inactiveTextClass: 'text-purple-100/75 hover:text-white font-medium',
        activePillClass: 'bg-white/25 text-white ring-1 ring-white/50 shadow-xs backdrop-blur-xs',
        dotColorClass: 'bg-purple-200',
        fabClass: 'bg-gradient-to-tr from-purple-600 to-violet-800 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-purple-950/40',
      };

    // 🟢 KOPERASI SEKOLAH (Ritel & Niaga)
    case 'koperasi':
      return {
        isLayer2: true,
        navBarClass: 'bg-gradient-to-r from-emerald-700 via-emerald-700 to-green-800 text-white border-t-2 border-emerald-300 shadow-2xl shadow-emerald-950/40',
        activeTextClass: 'text-white font-black',
        inactiveTextClass: 'text-emerald-100/75 hover:text-white font-medium',
        activePillClass: 'bg-white/25 text-white ring-1 ring-white/50 shadow-xs backdrop-blur-xs',
        dotColorClass: 'bg-emerald-200',
        fabClass: 'bg-gradient-to-tr from-emerald-700 to-green-800 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-emerald-950/40',
      };

    // 👑 ADMINISTRATOR (IT Master Data & Platform)
    case 'admin':
      return {
        isLayer2: true,
        navBarClass: 'bg-gradient-to-r from-slate-800 via-slate-800 to-slate-950 text-white border-t-2 border-slate-500 shadow-2xl shadow-slate-950/40',
        activeTextClass: 'text-white font-black',
        inactiveTextClass: 'text-slate-300 hover:text-white font-medium',
        activePillClass: 'bg-white/25 text-white ring-1 ring-white/50 shadow-xs backdrop-blur-xs',
        dotColorClass: 'bg-slate-300',
        fabClass: 'bg-gradient-to-tr from-slate-800 to-slate-950 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-slate-950/40',
      };
    default:
      return {
        isLayer2: false,
        navBarClass: 'bg-white/95 dark:bg-slate-900/95 border-t border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100 shadow-2xl',
        activeTextClass: 'text-indigo-600 dark:text-indigo-400 font-bold',
        inactiveTextClass: 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium',
        activePillClass: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shadow-xs',
        dotColorClass: 'bg-indigo-600 dark:bg-indigo-400',
        fabClass: 'bg-indigo-600 dark:bg-indigo-500 text-white ring-4 ring-white dark:ring-slate-900 shadow-xl shadow-indigo-600/35',
      };
  }
}

// ══════════════════════════════════════════════════════════════════════
// 12 GENERATOR TABS EKOSISTEM INDIVIDUAL (ISOLATED & PURE)
// ══════════════════════════════════════════════════════════════════════

export function getKaprogTabs(kaprogJurusan: any, currentSubtab: string | null): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'kaprog_siswa',
      label: 'Data Siswa Jurusan',
      shortLabel: 'Siswa',
      icon: GraduationCap,
      targetPath: '/dashboard?tab=kaprog&subtab=siswa',
      isActive: (p, t) => t === 'kaprog' && currentSubtab === 'siswa',
    },
    {
      id: 'kaprog_menu',
      label: `Menu ${kaprogJurusan?.nama || 'Jurusan'}`,
      shortLabel: 'Menu Jurusan',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=kaprog',
      isActive: (p, t) => t === 'kaprog' && Boolean(currentSubtab && !['siswa', 'pkl', 'kehadiran'].includes(currentSubtab)),
      children: getKaprogMobileChildren(),
    },
    {
      id: 'kaprog_pkl',
      label: 'PKL & Industri Mitra',
      shortLabel: 'PKL',
      icon: Briefcase,
      targetPath: '/dashboard?tab=kaprog&subtab=pkl',
      isActive: (p, t) => t === 'kaprog' && currentSubtab === 'pkl',
    },
    {
      id: 'kaprog_kehadiran',
      label: 'Presensi Rombel Jurusan',
      shortLabel: 'Presensi',
      icon: CalendarCheck,
      targetPath: '/dashboard?tab=kaprog&subtab=kehadiran',
      isActive: (p, t) => t === 'kaprog' && currentSubtab === 'kehadiran',
    },
  ];
}

export function getWalasTabs(waliKelasNama: string, currentSubtab: string | null): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'walas_beranda',
      label: 'Beranda Rombel Binaan',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=binaan&subtab=ringkasan',
      isActive: (p, t) => t === 'binaan' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'walas_menu',
      label: `Menu Kelas ${waliKelasNama || ''}`,
      shortLabel: 'Menu Walas',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=binaan',
      isActive: (p, t) => t === 'binaan' && Boolean(currentSubtab && !['ringkasan', 'presensi', 'izin'].includes(currentSubtab)),
      children: getWalasMobileChildren(),
    },
    {
      id: 'walas_presensi',
      label: 'Presensi Rombel Binaan',
      shortLabel: 'Presensi',
      icon: CalendarCheck,
      targetPath: '/dashboard?tab=binaan&subtab=presensi',
      isActive: (p, t) => t === 'binaan' && currentSubtab === 'presensi',
    },
    {
      id: 'walas_izin',
      label: 'Persetujuan Izin Siswa',
      shortLabel: 'Izin',
      icon: FileCheck2,
      targetPath: '/dashboard?tab=binaan&subtab=izin',
      isActive: (p, t) => t === 'binaan' && currentSubtab === 'izin',
    },
  ];
}

export function getTuTabs(
  tuTabMeta: any,
  currentSubtab: string | null,
  isPendidik: boolean,
  canFn?: (cap: string) => boolean
): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: isPendidik ? '/dashboard?tab=ringkasan' : '/dashboard?tab=kepegawaian&subtab=beranda',
      isActive: () => false,
    },
    {
      id: 'tu_surat_masuk',
      label: 'Surat Masuk',
      shortLabel: 'Masuk',
      icon: Inbox,
      targetPath: '/dashboard?tab=kepegawaian&subtab=surat-masuk',
      isActive: (p, t) => t === 'kepegawaian' && currentSubtab === 'surat-masuk',
    },
    {
      id: 'tu_menu',
      label: tuTabMeta.label || 'Menu Tata Usaha',
      shortLabel: 'Menu TU',
      icon: LayoutGrid,
      badge: tuTabMeta.badge,
      targetPath: '/dashboard?tab=kepegawaian',
      isActive: (p, t) => t === 'kepegawaian' && Boolean(currentSubtab && !['beranda', 'surat-masuk', 'surat-keluar', 'buku-induk'].includes(currentSubtab)),
      children: getTuMobileChildren(canFn),
    },
    {
      id: 'tu_surat_keluar',
      label: 'Surat Keluar',
      shortLabel: 'Keluar',
      icon: Send,
      targetPath: '/dashboard?tab=kepegawaian&subtab=surat-keluar',
      isActive: (p, t) => t === 'kepegawaian' && currentSubtab === 'surat-keluar',
    },
    {
      id: 'tu_buku_induk',
      label: 'Buku Induk & Klapper',
      shortLabel: 'Klapper',
      icon: BookOpen,
      targetPath: '/dashboard?tab=kepegawaian&subtab=buku-induk',
      isActive: (p, t) => t === 'kepegawaian' && currentSubtab === 'buku-induk',
    },
  ];
}

export function getKurikulumTabs(currentSubtab?: string | null): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'kuri_ringkasan',
      label: 'Beranda Kurikulum',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=kurikulum&subtab=ringkasan',
      isActive: (p, t) => t === 'kurikulum' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'kuri_menu',
      label: 'Menu Kurikulum',
      shortLabel: 'Menu Kurikulum',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=kurikulum',
      isActive: (p, t) => t === 'kurikulum' && Boolean(currentSubtab && !['ringkasan', 'jadwal', 'guru_mapel'].includes(currentSubtab)),
      children: getKurikulumMobileChildren(),
    },
    {
      id: 'kuri_jadwal',
      label: 'Jadwal Pelajaran',
      shortLabel: 'Jadwal',
      icon: Calendar,
      targetPath: '/dashboard?tab=kurikulum&subtab=jadwal',
      isActive: (p, t) => (t === 'kurikulum' && currentSubtab === 'jadwal') || p.startsWith('/kurikulum/jadwal'),
    },
    {
      id: 'kuri_plotting',
      label: 'Plotting Guru & Mapel',
      shortLabel: 'Plotting',
      icon: Users,
      targetPath: '/dashboard?tab=kurikulum&subtab=guru_mapel',
      isActive: (p, t) => (t === 'kurikulum' && currentSubtab === 'guru_mapel') || p.startsWith('/kurikulum/guru-mapel'),
    },
  ];
}

export function getKesiswaanTabs(currentSubtab?: string): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'kesis_ringkasan',
      label: 'Beranda Kesiswaan',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=kesiswaan&subtab=ringkasan',
      isActive: (p, t) => t === 'kesiswaan' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'kesis_menu',
      label: 'Menu Kesiswaan',
      shortLabel: 'Menu Kesiswaan',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=kesiswaan',
      isActive: (p, t) => t === 'kesiswaan' && Boolean(currentSubtab && !['ringkasan', 'pelanggaran', 'prestasi'].includes(currentSubtab)),
      children: getKesiswaanMobileChildren(),
    },
    {
      id: 'kesis_pelanggaran',
      label: 'Pelanggaran & Disiplin',
      shortLabel: 'Pelanggaran',
      icon: ShieldAlert,
      targetPath: '/dashboard?tab=kesiswaan&subtab=pelanggaran',
      isActive: (p, t) => (t === 'kesiswaan' && currentSubtab === 'pelanggaran') || p.startsWith('/kesiswaan/pelanggaran'),
    },
    {
      id: 'kesis_prestasi',
      label: 'Prestasi Siswa',
      shortLabel: 'Prestasi',
      icon: Trophy,
      targetPath: '/dashboard?tab=kesiswaan&subtab=prestasi',
      isActive: (p, t) => (t === 'kesiswaan' && currentSubtab === 'prestasi') || p.startsWith('/kesiswaan/prestasi'),
    },
  ];
}

export function getHubinTabs(currentSubtab?: string): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'hubin_ringkasan',
      label: 'Beranda Hubin',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=hubin&subtab=ringkasan',
      isActive: (p, t) => t === 'hubin' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'hubin_menu',
      label: 'Menu Hubin',
      shortLabel: 'Menu Hubin',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=hubin',
      isActive: (p, t) => t === 'hubin' && Boolean(currentSubtab && !['ringkasan', 'mitra', 'penempatan'].includes(currentSubtab)),
      children: getHubinMobileChildren(),
    },
    {
      id: 'hubin_mitra',
      label: 'Mitra Industri DU-DI',
      shortLabel: 'Mitra',
      icon: Building2,
      targetPath: '/dashboard?tab=hubin&subtab=mitra',
      isActive: (p, t) => (t === 'hubin' && currentSubtab === 'mitra') || p.startsWith('/hubin/mitra'),
    },
    {
      id: 'hubin_penempatan',
      label: 'Penempatan Siswa PKL',
      shortLabel: 'Penempatan',
      icon: Briefcase,
      targetPath: '/dashboard?tab=hubin&subtab=penempatan',
      isActive: (p, t) => (t === 'hubin' && currentSubtab === 'penempatan') || p.startsWith('/hubin/penempatan'),
    },
  ];
}

export function getBpbkTabs(currentSubtab?: string): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'bk_ringkasan',
      label: 'Beranda Konseling',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=bpbk&subtab=ringkasan',
      isActive: (p, t) => t === 'bpbk' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'bk_menu',
      label: 'Menu Konseling',
      shortLabel: 'Menu BK',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=bpbk',
      isActive: (p, t) => t === 'bpbk' && Boolean(currentSubtab && !['ringkasan', 'cases', 'konseling'].includes(currentSubtab)),
      children: getBpbkMobileChildren(),
    },
    {
      id: 'bk_cases',
      label: 'Kasus Siswa',
      shortLabel: 'Kasus',
      icon: ShieldAlert,
      targetPath: '/dashboard?tab=bpbk&subtab=cases',
      isActive: (p, t) => (t === 'bpbk' && currentSubtab === 'cases') || p.startsWith('/bpbk/cases'),
    },
    {
      id: 'bk_konseling',
      label: 'Layanan Konseling',
      shortLabel: 'Konseling',
      icon: HeartHandshake,
      targetPath: '/dashboard?tab=bpbk&subtab=konseling',
      isActive: (p, t) => (t === 'bpbk' && currentSubtab === 'konseling') || p.startsWith('/bpbk/konseling'),
    },
  ];
}

export function getBkkTabs(currentSubtab?: string): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'bkk_ringkasan',
      label: 'Beranda BKK',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=bkk&subtab=ringkasan',
      isActive: (p, t) => t === 'bkk' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'bkk_menu',
      label: 'Menu Bursa Kerja Khusus',
      shortLabel: 'Menu BKK',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=bkk',
      isActive: (p, t) => t === 'bkk' && Boolean(currentSubtab && !['ringkasan', 'loker', 'pelamar'].includes(currentSubtab)),
      children: getBkkMobileChildren(),
    },
    {
      id: 'bkk_loker',
      label: 'Lowongan Kerja',
      shortLabel: 'Lowongan',
      icon: Briefcase,
      targetPath: '/dashboard?tab=bkk&subtab=loker',
      isActive: (p, t) => (t === 'bkk' && currentSubtab === 'loker') || (p.startsWith('/hubin/bkk') && !p.includes('pelamar')),
    },
    {
      id: 'bkk_pelamar',
      label: 'Verifikasi Pelamar',
      shortLabel: 'Pelamar',
      icon: Users,
      targetPath: '/dashboard?tab=bkk&subtab=pelamar',
      isActive: (p, t) => t === 'bkk' && currentSubtab === 'pelamar',
    },
  ];
}

export function getSarprasTabs(currentSubtab?: string): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'sarpras_ringkasan',
      label: 'Beranda Sarpras',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=sarpras&subtab=ringkasan',
      isActive: (p, t) => t === 'sarpras' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'sarpras_menu',
      label: 'Menu Sarpras',
      shortLabel: 'Menu Sarpras',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=sarpras',
      isActive: (p, t) => t === 'sarpras' && Boolean(currentSubtab && !['ringkasan', 'inventaris', 'peminjaman'].includes(currentSubtab)),
      children: getSarprasMobileChildren(),
    },
    {
      id: 'sarpras_inv',
      label: 'Inventaris & Aset',
      shortLabel: 'Inventaris',
      icon: Layers,
      targetPath: '/dashboard?tab=sarpras&subtab=inventaris',
      isActive: (p, t) => (t === 'sarpras' && currentSubtab === 'inventaris') || p.startsWith('/sarpras/inventory'),
    },
    {
      id: 'sarpras_loans',
      label: 'Peminjaman Alat',
      shortLabel: 'Peminjaman',
      icon: ArrowLeftRight,
      targetPath: '/dashboard?tab=sarpras&subtab=peminjaman',
      isActive: (p, t) => (t === 'sarpras' && currentSubtab === 'peminjaman') || p.startsWith('/sarpras/loans'),
    },
  ];
}

export function getEkskulTabs(currentSubtab?: string): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'ekskul_ringkasan',
      label: 'Beranda Ekskul',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=ekskul&subtab=ringkasan',
      isActive: (p, t) => t === 'ekskul' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'ekskul_menu',
      label: 'Menu Ekstrakurikuler',
      shortLabel: 'Menu Ekskul',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=ekskul',
      isActive: (p, t) => t === 'ekskul' && Boolean(currentSubtab && !['ringkasan', 'anggota', 'nilai'].includes(currentSubtab)),
      children: [
        { id: 'jadwal', label: 'Jadwal', icon: Calendar, targetPath: '/dashboard?tab=ekskul&subtab=jadwal', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
        { id: 'rekap', label: 'Cetak', icon: Printer, targetPath: '/dashboard?tab=ekskul&subtab=rekap', color: 'bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400' },
        { id: 'matrix', label: 'Matriks', icon: Layers, targetPath: '/attendance/anggota-eskul/matrix', color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400' },
      ],
    },
    {
      id: 'ekskul_anggota',
      label: 'Anggota Siswa',
      shortLabel: 'Anggota',
      icon: Users,
      targetPath: '/dashboard?tab=ekskul&subtab=anggota',
      isActive: (p, t) => (t === 'ekskul' && currentSubtab === 'anggota') || p.startsWith('/attendance/anggota-eskul'),
    },
    {
      id: 'ekskul_nilai',
      label: 'Nilai Rapor',
      shortLabel: 'Nilai',
      icon: Award,
      targetPath: '/dashboard?tab=ekskul&subtab=nilai',
      isActive: (p, t) => (t === 'ekskul' && currentSubtab === 'nilai') || p.startsWith('/rapor/eskul'),
    },
  ];
}

export function getKetarunaanTabs(currentSubtab?: string): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'ketarunaan_ringkasan',
      label: 'Ringkasan & Monitoring',
      shortLabel: 'Ringkasan',
      icon: Activity,
      targetPath: '/dashboard?tab=ketarunaan&subtab=ringkasan',
      isActive: (p, t) => t === 'ketarunaan' && (currentSubtab === 'ringkasan' || currentSubtab === 'statistik'),
    },
    {
      id: 'ketarunaan_menu',
      label: 'Menu Ketarunaan',
      shortLabel: 'Menu Taruna',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=ketarunaan',
      isActive: (p, t) =>
        t === 'ketarunaan' &&
        Boolean(
          currentSubtab &&
            !['ringkasan', 'statistik', 'terminal_absensi', 'kepanitiaan', 'penilaian'].includes(currentSubtab)
        ),
      children: [
        { id: 'ringkasan', label: 'Ringkasan (Monitoring)', icon: Activity, targetPath: '/dashboard?tab=ketarunaan&subtab=ringkasan', color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400' },
        { id: 'terminal_absensi', label: 'Terminal Absensi', icon: ScanLine, targetPath: '/dashboard?tab=ketarunaan&subtab=terminal_absensi', color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400' },
        { id: 'penilaian', label: 'Penilaian & Sertifikat', icon: Award, targetPath: '/dashboard?tab=ketarunaan&subtab=penilaian', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
        { id: 'laporan_kelas', label: 'Rekap Rombel', icon: BookOpen, targetPath: '/dashboard?tab=ketarunaan&subtab=laporan_kelas', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
        { id: 'laporan_tim', label: 'Pembina & Walas', icon: FileText, targetPath: '/dashboard?tab=ketarunaan&subtab=laporan_tim', color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400' },
        { id: 'struktur_organisasi', label: 'Bagan Struktur Organisasi', icon: Layers, targetPath: '/dashboard?tab=ketarunaan&subtab=struktur_organisasi', color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400' },
        { id: 'ploting_panitia', label: 'Tabel Ploting Panitia', icon: Users, targetPath: '/dashboard?tab=ketarunaan&subtab=ploting_panitia', color: 'bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400' },
        { id: 'backfill_presensi', label: 'Rekap Backfill & Staging', icon: FileCheck2, targetPath: '/dashboard?tab=ketarunaan&subtab=backfill_presensi', color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400' },
      ],
    },
    {
      id: 'ketarunaan_terminal',
      label: 'Terminal Absensi',
      shortLabel: 'Terminal',
      icon: ScanLine,
      targetPath: '/dashboard?tab=ketarunaan&subtab=terminal_absensi',
      isActive: (p, t) =>
        t === 'ketarunaan' &&
        (!currentSubtab || currentSubtab === 'terminal_absensi' || currentSubtab === 'kepanitiaan'),
    },
    {
      id: 'ketarunaan_penilaian',
      label: 'Penilaian & Sertifikat',
      shortLabel: 'Penilaian',
      icon: Award,
      targetPath: '/dashboard?tab=ketarunaan&subtab=penilaian',
      isActive: (p, t) => t === 'ketarunaan' && currentSubtab === 'penilaian',
    },
  ];
}

export function getPklPembimbingTabs(currentSubtab?: string): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'pkl_ringkasan',
      label: 'Beranda Bimbingan',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=pembimbing_pkl&subtab=ringkasan',
      isActive: (p, t) => t === 'pembimbing_pkl' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'pkl_menu',
      label: 'Menu Bimbingan',
      shortLabel: 'Menu Pembimbing',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=pembimbing_pkl',
      isActive: (p, t) => t === 'pembimbing_pkl' && Boolean(currentSubtab && !['ringkasan', 'bimbingan', 'jurnal'].includes(currentSubtab)),
      children: [
        { id: 'monitoring', label: 'Monitoring', icon: Calendar, targetPath: '/dashboard?tab=pembimbing_pkl&subtab=monitoring', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
        { id: 'penilaian', label: 'Penilaian', icon: Award, targetPath: '/dashboard?tab=pembimbing_pkl&subtab=penilaian', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
        { id: 'rekap', label: 'Cetak', icon: Printer, targetPath: '/dashboard?tab=pembimbing_pkl&subtab=rekap', color: 'bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400' },
        { id: 'mitra-full', label: 'Mitra', icon: Building2, targetPath: '/hubin/mitra', color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400' },
      ],
    },
    {
      id: 'pkl_bimbingan',
      label: 'Siswa Bimbingan',
      shortLabel: 'Bimbingan',
      icon: Users,
      targetPath: '/dashboard?tab=pembimbing_pkl&subtab=bimbingan',
      isActive: (p, t) => t === 'pembimbing_pkl' && currentSubtab === 'bimbingan',
    },
    {
      id: 'pkl_jurnal',
      label: 'Verifikasi Jurnal',
      shortLabel: 'Jurnal',
      icon: Clock,
      targetPath: '/dashboard?tab=pembimbing_pkl&subtab=jurnal',
      isActive: (p, t) => t === 'pembimbing_pkl' && currentSubtab === 'jurnal',
    },
  ];
}

export function getSatpamTabs(currentSubtab?: string): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'satpam_scan',
      label: 'Terminal Scan Gerbang',
      shortLabel: 'Scan',
      icon: Scan,
      targetPath: '/dashboard?tab=satpam&subtab=scan',
      isActive: (p, t) => (t === 'satpam' || t === 'gerbang') && (!currentSubtab || currentSubtab === 'scan'),
    },
    {
      id: 'satpam_menu',
      label: 'Operasional Pos Keamanan',
      shortLabel: 'Menu Satpam',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=satpam',
      isActive: (p, t) => (t === 'satpam' || t === 'gerbang') && Boolean(currentSubtab && !['scan', 'buku_tamu', 'izin_keluar'].includes(currentSubtab)),
      children: [
        { id: 'pelanggaran', label: 'Pelanggaran Gerbang', icon: AlertTriangle, targetPath: '/dashboard?tab=satpam&subtab=pelanggaran', color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400' },
        { id: 'traffic', label: 'Trafik & Monitoring Gerbang', icon: Activity, targetPath: '/dashboard?tab=satpam&subtab=traffic', color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400' },
      ],
    },
    {
      id: 'satpam_tamu',
      label: 'Buku Tamu Pos Satpam',
      shortLabel: 'Tamu',
      icon: UserCheck,
      targetPath: '/dashboard?tab=satpam&subtab=buku_tamu',
      isActive: (p, t) => (t === 'satpam' || t === 'gerbang') && currentSubtab === 'buku_tamu',
    },
    {
      id: 'satpam_izin',
      label: 'Verifikasi Izin Siswa Keluar',
      shortLabel: 'Izin',
      icon: LogOut,
      targetPath: '/dashboard?tab=satpam&subtab=izin_keluar',
      isActive: (p, t) => (t === 'satpam' || t === 'gerbang') && currentSubtab === 'izin_keluar',
    },
  ];
}

export function getToolmanTabs(currentSubtab?: string): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'toolman_ringkasan',
      label: 'Beranda Bengkel',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=toolman&subtab=ringkasan',
      isActive: (p, t) => t === 'toolman' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'toolman_menu',
      label: 'Menu Teknisi Bengkel',
      shortLabel: 'Menu Toolman',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=toolman',
      isActive: (p, t) => t === 'toolman' && Boolean(currentSubtab && !['ringkasan', 'pinjam', 'servis'].includes(currentSubtab)),
      children: [
        { id: 'alat', label: 'Alat', icon: Layers, targetPath: '/dashboard?tab=toolman&subtab=alat', color: 'bg-teal-50 dark:bg-teal-950/70 text-teal-600 dark:text-teal-400' },
        { id: 'rekap', label: 'Cetak', icon: Printer, targetPath: '/dashboard?tab=toolman&subtab=rekap', color: 'bg-slate-50 dark:bg-slate-950/70 text-slate-600 dark:text-slate-400' },
        { id: 'loans-full', label: 'Sirkulasi', icon: ArrowLeftRight, targetPath: '/sarpras/loans', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
        { id: 'maintenance-full', label: 'Servis', icon: Wrench, targetPath: '/sarpras/maintenance', color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400' },
      ],
    },
    {
      id: 'toolman_pinjam',
      label: 'Peminjaman Alat',
      shortLabel: 'Pinjam',
      icon: ArrowLeftRight,
      targetPath: '/dashboard?tab=toolman&subtab=pinjam',
      isActive: (p, t) => t === 'toolman' && currentSubtab === 'pinjam',
    },
    {
      id: 'toolman_servis',
      label: 'Perbaikan & Servis',
      shortLabel: 'Servis',
      icon: Wrench,
      targetPath: '/dashboard?tab=toolman&subtab=servis',
      isActive: (p, t) => t === 'toolman' && currentSubtab === 'servis',
    },
  ];
}

export function getKoperasiTabs(
  currentSubtab?: string,
  canFn?: (capability: string) => boolean,
  isMemberPortal = false,
  memberTabName = 'koperasi-saya'
): MobileBottomTabItem[] {
  if (isMemberPortal) {
    return [
      {
        id: 'portal_back',
        label: 'Kembali ke Portal',
        shortLabel: 'Kembali',
        icon: ArrowLeft,
        targetPath: '/dashboard?tab=ringkasan',
        isActive: () => false,
      },
      {
        id: 'coop_member_ringkasan',
        label: 'Ringkasan Anggota',
        shortLabel: 'Ringkasan',
        icon: Home,
        targetPath: `/dashboard?tab=${memberTabName}&subtab=ringkasan`,
        isActive: (_p, t) =>
          (t === memberTabName || t === 'koperasi-saya' || t === 'koperasi') &&
          (!currentSubtab || currentSubtab === 'ringkasan'),
      },
      {
        id: 'coop_member_menu',
        label: 'Menu Koperasi Saya',
        shortLabel: 'Menu Anggota',
        icon: LayoutGrid,
        targetPath: `/dashboard?tab=${memberTabName}`,
        isActive: (_p, t) =>
          (t === memberTabName || t === 'koperasi-saya' || t === 'koperasi') &&
          Boolean(
            currentSubtab &&
              !['ringkasan', 'simpanan', 'pinjaman', 'katalog'].includes(currentSubtab)
          ),
        children: [
          {
            id: 'shu',
            label: 'Sisa Hasil Usaha (SHU)',
            icon: Award,
            targetPath: `/dashboard?tab=${memberTabName}&subtab=shu`,
            color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
          },
          {
            id: 'loyalty',
            label: 'Poin & Voucher',
            icon: Award,
            targetPath: `/dashboard?tab=${memberTabName}&subtab=loyalty`,
            color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400',
          },
          {
            id: 'voting',
            label: 'Sidang RAT & Voting',
            icon: CheckSquare,
            targetPath: `/dashboard?tab=${memberTabName}&subtab=voting`,
            color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400',
          },
          {
            id: 'pengumuman',
            label: 'Papan Pengumuman',
            icon: Bell,
            targetPath: `/dashboard?tab=${memberTabName}&subtab=pengumuman`,
            color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
          },
          {
            id: 'bantuan',
            label: 'Tiket & Bantuan',
            icon: MessageSquare,
            targetPath: `/dashboard?tab=${memberTabName}&subtab=bantuan`,
            color: 'bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400',
          },
        ],
      },
      {
        id: 'coop_member_savings',
        label: 'Simpanan Saya',
        shortLabel: 'Simpanan',
        icon: PiggyBank,
        targetPath: `/dashboard?tab=${memberTabName}&subtab=simpanan`,
        isActive: (_p, t) =>
          (t === memberTabName || t === 'koperasi-saya' || t === 'koperasi') &&
          currentSubtab === 'simpanan',
      },
      {
        id: 'coop_member_catalog',
        label: 'Katalog Toko',
        shortLabel: 'Toko',
        icon: ShoppingBag,
        targetPath: `/dashboard?tab=${memberTabName}&subtab=katalog`,
        isActive: (_p, t) =>
          (t === memberTabName || t === 'koperasi-saya' || t === 'koperasi') &&
          currentSubtab === 'katalog',
      },
    ];
  }

  const canPos = !canFn || canFn('cooperative.store.orders.manage') || canFn('coop.pos.access');
  const canSavings =
    !canFn ||
    canFn('cooperative.savings.view.list') ||
    canFn('cooperative.savings.deposit') ||
    canFn('cooperative.savings.withdraw');
  const canMembers =
    !canFn ||
    canFn('cooperative.members.view.list') ||
    canFn('cooperative.members.create') ||
    canFn('cooperative.members.manage');

  const menuChildren = getKoperasiMobileChildren(canFn)
    .filter((child) => {
      if (child.id === 'ringkasan') return false;
      if (canPos && child.id === 'pos') return false;
      if (canSavings && child.id === 'simpanan') return false;
      if (!canPos && !canSavings && canMembers && child.id === 'anggota') return false;
      return true;
    })
    ?.map((child) => ({
      id: child.id,
      label: child.shortLabel || child.label,
      icon: child.icon,
      targetPath: child.targetPath,
      color: child.color,
    }));

  menuChildren.push({
    id: 'tv-page',
    label: 'TV',
    icon: Activity,
    targetPath: '/cooperative/dashboard',
    color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
  });

  const tabs: MobileBottomTabItem[] = [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'coop_ringkasan',
      label: 'Beranda Koperasi',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=koperasi&subtab=ringkasan',
      isActive: (p, t) => t === 'koperasi' && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'coop_menu',
      label: 'Menu Koperasi',
      shortLabel: 'Menu Koperasi',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=koperasi',
      isActive: (p, t) =>
        t === 'koperasi' &&
        Boolean(
          currentSubtab &&
            ![
              'ringkasan',
              ...(canPos ? ['pos'] : []),
              ...(canSavings ? ['simpanan'] : []),
              ...(!canPos && !canSavings && canMembers ? ['anggota'] : []),
            ].includes(currentSubtab)
        ),
      children: menuChildren,
    },
  ];

  if (canPos) {
    tabs.push({
      id: 'coop_pos',
      label: 'Kasir POS Toko',
      shortLabel: 'Kasir',
      icon: ShoppingCart,
      targetPath: '/dashboard?tab=koperasi&subtab=pos',
      isActive: (p, t) => (t === 'koperasi' && currentSubtab === 'pos') || p.startsWith('/cooperative/pos'),
    });
  }

  if (canSavings) {
    tabs.push({
      id: 'coop_savings',
      label: 'Simpanan Anggota',
      shortLabel: 'Simpanan',
      icon: PiggyBank,
      targetPath: '/dashboard?tab=koperasi&subtab=simpanan',
      isActive: (p, t) =>
        (t === 'koperasi' && currentSubtab === 'simpanan') || p.startsWith('/cooperative/savings'),
    });
  } else if (canMembers) {
    tabs.push({
      id: 'coop_members',
      label: 'Data Anggota',
      shortLabel: 'Anggota',
      icon: Users,
      targetPath: '/dashboard?tab=koperasi&subtab=anggota',
      isActive: (p, t) =>
        (t === 'koperasi' && currentSubtab === 'anggota') || p.startsWith('/cooperative/members'),
    });
  }

  return tabs;
}

export function getPiketTabs(): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'piket_scan',
      label: 'Scan Gerbang RFID',
      shortLabel: 'Gerbang',
      icon: ScanLine,
      targetPath: '/attendance/gate-scanner',
      isActive: (p) => p.startsWith('/attendance/gate-scanner'),
    },
    {
      id: 'piket_menu',
      label: 'Menu Piket & Keamanan',
      shortLabel: 'Menu Piket',
      icon: LayoutGrid,
      targetPath: '/attendance/gate-scanner',
      isActive: (p) => p.startsWith('/attendance') && !['/attendance/gate-scanner', '/attendance/terlambat', '/attendance/dispensasi'].includes(p),
      children: [
        { id: 'gate-scanner', label: 'Gerbang', icon: ScanLine, targetPath: '/attendance/gate-scanner', color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400' },
        { id: 'terlambat', label: 'Terlambat', icon: AlertTriangle, targetPath: '/attendance/terlambat', color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400' },
        { id: 'dispensasi', label: 'Dispensasi', icon: FileCheck2, targetPath: '/attendance/dispensasi', color: 'bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400' },
        { id: 'jurnal-piket', label: 'Jurnal', icon: BookOpenCheck, targetPath: '/attendance/jurnal-piket', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400' },
        { id: 'buku-tamu', label: 'Tamu', icon: Users, targetPath: '/attendance/buku-tamu', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400' },
      ],
    },
    {
      id: 'piket_terlambat',
      label: 'Siswa Terlambat',
      shortLabel: 'Terlambat',
      icon: AlertTriangle,
      targetPath: '/attendance/terlambat',
      isActive: (p) => p.startsWith('/attendance/terlambat'),
    },
    {
      id: 'piket_dispensasi',
      label: 'Izin Keluar & Dispensasi',
      shortLabel: 'Dispensasi',
      icon: FileCheck2,
      targetPath: '/attendance/dispensasi',
      isActive: (p) => p.startsWith('/attendance/dispensasi'),
    },
  ];
}

export function getBendaharaTabs(currentSubtab: string | null): MobileBottomTabItem[] {
  const isOnBendahara = (p: string, t: string | null) =>
    (p === '/dashboard' || p === '/dashboard/') && t === 'bendahara';
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'bendahara_bku',
      label: 'Buku Kas Umum (BKU)',
      shortLabel: 'BKU',
      icon: FileText,
      targetPath: '/dashboard?tab=bendahara&subtab=bku',
      isActive: (p, t) => isOnBendahara(p, t) && currentSubtab === 'bku',
    },
    {
      id: 'bendahara_menu',
      label: 'Menu Bendahara',
      shortLabel: 'Menu',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=bendahara',
      isActive: (p, t) => isOnBendahara(p, t) && (!currentSubtab || currentSubtab === 'ringkasan'),
    },
    {
      id: 'bendahara_pajak',
      label: 'Buku Pajak (NTPN)',
      shortLabel: 'Pajak',
      icon: ShieldCheck,
      targetPath: '/dashboard?tab=bendahara&subtab=pajak',
      isActive: (p, t) => isOnBendahara(p, t) && currentSubtab === 'pajak',
    },
    {
      id: 'bendahara_rkas',
      label: 'RKJM / RKT / RKAS',
      shortLabel: 'RKAS',
      icon: FileSpreadsheet,
      targetPath: '/dashboard?tab=bendahara&subtab=rkas',
      isActive: (p, t) => isOnBendahara(p, t) && currentSubtab === 'rkas',
    },
  ];
}

export function getAdminTabs(teacherDashboards: MobileBottomSubItem[]): MobileBottomTabItem[] {
  return [
    {
      id: 'portal_back',
      label: 'Kembali ke Portal',
      shortLabel: 'Kembali',
      icon: ArrowLeft,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: () => false,
    },
    {
      id: 'admin_academic',
      label: 'Data Master Siswa',
      shortLabel: 'Master',
      icon: Database,
      targetPath: '/dashboard?tab=admin&subtab=siswa',
      isActive: (p, t, s) => (p === '/dashboard' || p === '/dashboard/') && t === 'admin' && s === 'siswa',
    },
    {
      id: 'admin_menu',
      label: 'Semua Dashboard Divisi',
      shortLabel: 'Menu Admin',
      icon: LayoutGrid,
      targetPath: '/dashboard',
      isActive: () => false,
      children: [
        ...teacherDashboards,
        {
          id: 'admin-kotak-saran',
          label: 'Kotak Saran',
          icon: MessageSquare,
          targetPath: '/dashboard?tab=admin&subtab=kotak_saran',
          color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400',
        },
        {
          id: 'admin-pkks',
          label: 'Portofolio PKKS',
          icon: ClipboardCheck,
          targetPath: '/dashboard?tab=admin&subtab=pkks',
          color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400',
        },
        {
          id: 'admin-perencanaan',
          label: 'RKJM / RKT / RKAS',
          icon: FileText,
          targetPath: '/dashboard?tab=admin&subtab=perencanaan',
          color: 'bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400',
        },
      ],
    },
    {
      id: 'admin_users',
      label: 'Manajemen Pengguna',
      shortLabel: 'Pengguna',
      icon: Users,
      targetPath: '/users',
      isActive: (p) => p.startsWith('/users'),
    },
    {
      id: 'admin_profil',
      label: 'Profil Saya',
      shortLabel: 'Profil',
      icon: User,
      targetPath: '/dashboard?tab=profil',
      isActive: (p, t) => t === 'profil' || p.startsWith('/profile'),
    },
  ];
}

export function getSiswaTabs(
  currentTab: string | null,
  isPetugasKelas: boolean = false,
  pendingBadgeCount: number = 0
): MobileBottomTabItem[] {
  return [
    {
      id: 'siswa_beranda',
      label: 'Beranda Siswa',
      shortLabel: 'Beranda',
      icon: Home,
      targetPath: '/dashboard?tab=ringkasan',
      isActive: (p, t) => (p === '/dashboard' || p === '/dashboard/') && (!t || t === 'ringkasan'),
    },
    {
      id: 'siswa_presensi',
      label: 'Presensi Siswa',
      shortLabel: 'Presensi',
      icon: CheckCircle2,
      targetPath: '/dashboard?tab=kehadiran',
      isActive: (p, t) => (p === '/dashboard' && t === 'kehadiran') || p.startsWith('/attendance/my-attendance') || p.startsWith('/my-attendance'),
    },
    {
      id: 'siswa_menu',
      label: 'Menu Layanan Siswa',
      shortLabel: 'Menu Siswa',
      icon: LayoutGrid,
      targetPath: '/dashboard?tab=ringkasan',
      badge: pendingBadgeCount > 0 ? String(pendingBadgeCount) : undefined,
      isActive: (p, t) => Boolean(t && ['classroom', 'jadwal', 'ekskul', 'kaih', 'p5', 'presensi-kelas', 'cbt', 'pkl', 'catatan', 'berkas', 'koperasi', 'kotak-saran'].includes(t)),
      children: [
        { id: 'ringkasan', label: 'Ringkasan Beranda', icon: Home, targetPath: '/dashboard?tab=ringkasan', color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400', category: 'operasional' },
        { id: 'classroom', label: 'Classroom', icon: GraduationCap, targetPath: '/dashboard?tab=classroom', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400', category: 'akademik' },
        { id: 'kehadiran', label: 'Presensi & Kehadiran', icon: CheckCircle2, targetPath: '/dashboard?tab=kehadiran', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400', category: 'operasional' },
        { id: 'cbt', label: 'Ujian CBT Online', icon: Laptop, targetPath: '/dashboard?tab=cbt', color: 'bg-purple-50 dark:bg-purple-950/70 text-purple-600 dark:text-purple-400', category: 'akademik' },
        { id: 'catatan', label: 'Catatan BK & Disiplin', icon: FileText, targetPath: '/dashboard?tab=catatan', color: 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400', category: 'operasional' },
        { id: 'berkas', label: 'Berkas Dokumen & Nilai', icon: BookOpen, targetPath: '/dashboard?tab=berkas', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400', category: 'akademik' },
        { id: 'koperasi', label: 'Koperasi Siswa (Anggota)', icon: PiggyBank, targetPath: '/dashboard?tab=koperasi', color: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400', category: 'layanan' },
        { id: 'kotak-saran', label: 'Kotak Saran', icon: MessageSquare, targetPath: '/dashboard?tab=kotak-saran', color: 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400', category: 'layanan' },
        ...(isPetugasKelas ? [
          { id: 'petugas_ops', label: 'Petugas Presensi', icon: CheckCircle2, targetPath: '/attendance/ops', color: 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400', category: 'operasional' }
        ] : []),
      ],
    },
    {
      id: 'siswa_disiplin',
      label: 'Catatan Kedisiplinan',
      shortLabel: 'Disiplin',
      icon: FileText,
      targetPath: '/dashboard?tab=catatan',
      isActive: (p, t) => (p === '/dashboard' && t === 'catatan') || p.startsWith('/bpbk/konseling') || p.startsWith('/kesiswaan/pelanggaran'),
    },
    {
      id: 'saya',
      label: 'Profil Saya',
      shortLabel: 'Saya',
      icon: User,
      targetPath: '/dashboard?tab=profil',
      isActive: (p, t) => (p === '/dashboard' && t === 'profil') || p.startsWith('/profile'),
    },
  ];
}
