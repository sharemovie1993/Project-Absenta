import React, { useState, useMemo, useEffect, useCallback, Suspense, lazy } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  Layers,
  Calendar,
  Settings,
  ShieldCheck,
  Building2,
  BookOpen,
  Key,
  History,
  SlidersHorizontal,
  RefreshCw,
  Award,
  Printer,
  ArrowLeft,
  ChevronRight,
  Database,
  Lock,
  Clock,
  LayoutGrid,
  Briefcase,
  UserCheck,
  FileText,
  Archive,
  Activity,
  Network,
  MoveVertical,
  ClipboardList,
  Cpu,
  Home,
  Scale,
  MessageCircle,
  QrCode,
  Sparkles,
  ChevronDown,
  MessageSquare,
  CreditCard,
  MapPin,
  ClipboardCheck,
  Globe,
  ShieldAlert,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import Button from '@/components/ui/Button';
import { Loader } from '@/components/ui/Loader';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useAuthStore } from '@/store/authStore';
import { useRoleDashboardSwitcherStore } from '@/store/roleDashboardSwitcherStore';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { getDashboardOverview } from '@/api/dashboard.api';
import { getAcademicStats } from '@/api/academic-stats.api';
import toast from 'react-hot-toast';
import { 
  AdminTabId, 
  AdminCategory, 
  AdminNavTabItem, 
  AdminCategoryConfig 
} from './admin/types';
import { AdminDashboardSkeleton } from './admin/AdminDashboardSkeleton';
import { useMobileSubtabSidebar } from './common/subtabSidebarStore';
import { UniversalMobileSubtabSidebar } from './common/UniversalMobileSubtabSidebar';
import { useAdaptiveNavHeatmap } from './common/useAdaptiveNavHeatmap';

// Default Tab Component (Directly imported with AdminDashboard to eliminate nested lazy waterfall delay)
import { AdminRingkasanTab } from './admin/tabs/AdminRingkasanTab';

// Lazy-loaded Universal Pages (Pilar 21B & TBT Optimization)
const SiswaPage = lazy(() => import('@/pages/academic/SiswaPage').then((m) => ({ default: m.SiswaPage })));
const DapodikIntegrationPage = lazy(() => import('@/pages/academic/DapodikIntegrationPage').then((m) => ({ default: m.DapodikIntegrationPage || m.default })));
const GuruPage = lazy(() => import('@/pages/academic/GuruPage').then((m) => ({ default: m.GuruPage })));
const KelasPage = lazy(() => import('@/pages/academic/KelasPage').then((m) => ({ default: m.KelasPage })));
const JurusanPage = lazy(() => import('@/pages/academic/JurusanPage').then((m) => ({ default: m.JurusanPage })));
const MapelPage = lazy(() => import('@/pages/academic/MapelPage').then((m) => ({ default: m.MapelPage })));
const TahunPelajaranPage = lazy(() => import('@/pages/academic/TahunPelajaranPage').then((m) => ({ default: m.TahunPelajaranPage })));
const UserPage = lazy(() => import('@/pages/users/UsersPage'));
const StrukturOrganisasiPage = lazy(() => import('@/pages/academic/struktur-organisasi/StrukturOrganisasiPage').then((m) => ({ default: m.StrukturOrganisasiPage || m.default })));
const StaffActivityLogPage = lazy(() => import('@/pages/academic/StaffActivityLogPage').then((m) => ({ default: m.StaffActivityLogPage })));
const SemesterPage = lazy(() => import('@/pages/academic/SemesterPage').then((m) => ({ default: m.SemesterPage })));
const DocumentCenterPage = lazy(() => import('@/pages/documents/DocumentCenterPage'));
const MemberDocsPage = lazy(() => import('@/pages/documents/MemberDocsPage'));
const JenisKegiatanMasterPage = lazy(() => import('@/pages/academic/JenisKegiatanMasterPage'));
const AcademicTransitionPage = lazy(() => import('@/pages/academic/transition/AcademicTransitionPage').then((m) => ({ default: m.AcademicTransitionPage })));
const RoleManagementPage = lazy(() => import('@/pages/management/RoleManagementPage').then((m) => ({ default: m.RoleManagementPage })));
const TenantSecurityCenterPage = lazy(() => import('@/pages/management/TenantSecurityCenterPage').then((m) => ({ default: m.TenantSecurityCenterPage })));
const SettingsPage = lazy(() => import('@/pages/settings/SettingsPage'));
const CetakBerkasPage = lazy(() => import('@/pages/academic/CetakBerkasPage').then((m) => ({ default: m.CetakBerkasPage })));
const StudentCardView = lazy(() => import('@/components/academic/student-card/StudentCardView').then((m) => ({ default: m.StudentCardView })));
const TenantSettingsView = lazy(() => import('@/components/tenant/TenantSettingsView').then((m) => ({ default: m.TenantSettingsView })));
const TenantAttendanceForm = lazy(() => import('@/components/attendance/settings/TenantAttendanceForm'));
const DeviceManagementView = lazy(() => import('@/components/attendance/device/DeviceManagementView').then((m) => ({ default: m.DeviceManagementView })));
const DenahSpasialView = lazy(() => import('@/components/spasial/DenahSpasialView').then((m) => ({ default: m.DenahSpasialView })));
const PlatformComplianceView = lazy(() => import('@/components/management/compliance/PlatformComplianceView').then((m) => ({ default: m.PlatformComplianceView || m.default })));
const WhatsappSettingsView = lazy(() => import('@/components/whatsapp/WhatsappSettingsView').then((m) => ({ default: m.WhatsappSettingsView || m.default })));
const HolisticAnalyticsDualTab = lazy(() =>
  import('@/components/dashboard/analytics/HolisticAnalyticsDualTab').then((m) => ({
    default: m.HolisticAnalyticsDualTab,
  }))
);
const PpidManagementView = lazy(() =>
  import('@/components/ppid/PpidManagementView').then((m) => ({ default: m.PpidManagementView }))
);
const KotakSaranView = lazy(() =>
  import('@/components/saran/KotakSaranView').then((m) => ({ default: m.KotakSaranView }))
);
const PkksPortfolioView = lazy(() =>
  import('@/components/pkks/PkksPortfolioView').then((m) => ({ default: m.PkksPortfolioView }))
);
const PerencanaanSekolahView = lazy(() =>
  import('@/components/perencanaan/PerencanaanSekolahView').then((m) => ({
    default: m.PerencanaanSekolahView,
  }))
);
const WebSekolahCmsPage = lazy(() => import('@/pages/management/WebSekolahCmsPage'));

export interface AdminDashboardProps {
  user?: {
    id?: string;
    full_name?: string;
    name?: string;
    role?: any;
    [key: string]: unknown;
  };
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ user: propUser }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const { user: authUser } = useAuthStore();
  const currentUser = propUser || authUser;

  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab') as AdminTabId | null;

  const validTabs: AdminTabId[] = [
    'ringkasan',
    'analitik',
    'audit',
    'kepatuhan',
    'kepatuhan_sistem',
    'tahun_pelajaran',
    'semester',
    'jurusan',
    'kelas',
    'mapel',
    'guru',
    'siswa',
    'dapodik',
    'dokumen',
    'berkas_ptk',
    'jenis_kegiatan',
    'struktur_organisasi',
    'kenaikan_kelas',
    'cetak_berkas',
    'kartu_pelajar',
    'users',
    'roles',
    'security_center',
    'sekolah',
    'aturan_absensi',
    'perangkat_absensi',
    'denah_sekolah',
    'wa_gateway',
    'whatsapp',
    'ppid',
    'kotak_saran',
    'pkks',
    'perencanaan',
    'web_sekolah',
    'pengaturan',
  ];

  // Mobile Filter Collapsible State
  const [showMobileFilter, setShowMobileFilter] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('admin');

  // Active Tab State
  const [activeTab, setActiveTab] = useState<AdminTabId>(() => {
    if (subtabParam) {
      if (subtabParam === 'whatsapp') return 'wa_gateway';
      if (subtabParam === 'kepatuhan_sistem') return 'kepatuhan';
      if (validTabs.includes(subtabParam)) return subtabParam;
    }
    return 'ringkasan';
  });

  // Keep-Alive Cache: Catat tab yang pernah dibuka agar TIDAK DIHANCURKAN saat pindah tab (Instant 0ms Switch)
  const [visitedTabs, setVisitedTabs] = useState<Set<AdminTabId>>(() => new Set([activeTab]));

  useEffect(() => {
    if (subtabParam) {
      let resolved = subtabParam;
      if (subtabParam === 'whatsapp') resolved = 'wa_gateway';
      if (subtabParam === 'kepatuhan_sistem') resolved = 'kepatuhan';
      if (validTabs.includes(resolved)) {
        setActiveTab((curr) => (curr !== resolved ? resolved : curr));
        setVisitedTabs((prev) => (prev.has(resolved) ? prev : new Set(prev).add(resolved)));
      }
    } else if (!subtabParam) {
      setActiveTab('ringkasan');
      setVisitedTabs((prev) => (prev.has('ringkasan') ? prev : new Set(prev).add('ringkasan')));
    }
  }, [subtabParam]);

  const navHeatmap = useAdaptiveNavHeatmap('admin');

  const handleTabSelect = useCallback(
    (tabId: AdminTabId) => {
      navHeatmap.trackClick(tabId);
      setActiveTab(tabId);
      setVisitedTabs((prev) => (prev.has(tabId) ? prev : new Set(prev).add(tabId)));

      const currentSubtab = searchParams.get('subtab') || 'ringkasan';
      if (currentSubtab !== tabId) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            const parentTab = prev.get('tab') || 'admin';
            next.set('tab', parentTab);
            if (tabId === 'ringkasan') {
              next.delete('subtab');
            } else {
              next.set('subtab', tabId);
            }
            return next;
          },
          { replace: true }
        );
      }
    },
    [searchParams, setSearchParams]
  );

  // State deferral untuk query below-the-fold & opsi filter periode
  // Mengadopsi Pola "Idle Until Urgent" (Philip Walton, Google Chrome Team)
  // Menghindari persaingan thread CPU di awal mount agar TBT, LCP, dan FCP tetap optimal
  const [isDeferredReady, setIsDeferredReady] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') {
      setIsDeferredReady(true);
      return;
    }

    let isDone = false;
    const makeReady = () => {
      if (isDone) return;
      isDone = true;
      setIsDeferredReady(true);
    };

    // Urgent: Pengguna mulai berinteraksi dengan layar (tap, click, ketik)
    const userEvents = ['mousedown', 'touchstart', 'keydown'];
    userEvents.forEach((evt) => window.addEventListener(evt, makeReady, { once: true, passive: true }));

    // Idle Delay: Tunda minimal 4 detik agar fase FCP/LCP awal selesai tanpa beban parsing opsi
    const timer = setTimeout(() => {
      if ('requestIdleCallback' in window) {
        (window as unknown as { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(makeReady);
      } else {
        makeReady();
      }
    }, 4000);

    return () => {
      userEvents.forEach((evt) => window.removeEventListener(evt, makeReady));
      clearTimeout(timer);
    };
  }, []);

  // Academic Filter SSOT (Sama persis dengan Kurikulum & Kaprog)
  // Pada mobile: Opsi filter disembunyikan dalam drawer/collapse, hanya aktif saat dibuka atau di desktop
  const isFilterNeeded = !isMobile || showMobileFilter;
  const academicFilter = useAcademicFilter({
    enableTp: isDeferredReady && isFilterNeeded,
    enableSemester: isDeferredReady && isFilterNeeded,
  });

  const semNama = academicFilter.selectedSemesterNama || academicFilter.activeSemester?.nama_semester?.replace(/\s*⭐\s*/g, '').trim() || '';
  const tpTahun = academicFilter.selectedTahunPelajaranNama || academicFilter.activeTpYear?.tahun || '';

  // Data Fetching dengan React Query (Pilar 31 Optimasi Data Fetching - Lazy Per-Tab)
  const isRingkasanActive = activeTab === 'ringkasan';
  const needsAcademicFilter = useMemo(
    () => new Set(['ringkasan', 'analitik', 'kelas', 'siswa', 'pkks', 'perencanaan', 'rkas', 'rkjm']).has(activeTab),
    [activeTab]
  );

  const { data: overviewRes, isLoading: isOverviewLoading } = useQuery({
    queryKey: ['admin-overview-stats'],
    queryFn: async () => {
      const res = await getDashboardOverview();
      try { localStorage.setItem('absenta_cached_admin_overview', JSON.stringify(res)); } catch {}
      return res;
    },
    initialData: () => {
      try {
        const raw = localStorage.getItem('absenta_cached_admin_overview');
        return raw ? JSON.parse(raw) : undefined;
      } catch { return undefined; }
    },
    enabled: isRingkasanActive,
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { data: academicRes, isLoading: isAcademicLoading } = useQuery({
    queryKey: ['academic-stats'],
    queryFn: async () => {
      const res = await getAcademicStats();
      try { localStorage.setItem('absenta_cached_academic_stats', JSON.stringify(res)); } catch {}
      return res;
    },
    initialData: () => {
      try {
        const raw = localStorage.getItem('absenta_cached_academic_stats');
        return raw ? JSON.parse(raw) : undefined;
      } catch { return undefined; }
    },
    enabled: isRingkasanActive,
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setIsDeferredReady(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-overview-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-attendance-chart'] }),
        queryClient.invalidateQueries({ queryKey: ['academic-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-recent-logs'] }),
      ]);
      toast.success('Data dashboard admin berhasil diperbarui');
    } catch {
      toast.error('Gagal memperbarui data');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Nav Tabs Definition (Dikategorisasi berdasarkan Separation of Concerns ala Kurikulum & Kaprog)
  const navTabs: AdminNavTabItem[] = useMemo(
    () => [
      // ⚡ KATEGORI 1: PUSAT KONTROL & AUDIT
      {
        id: 'ringkasan',
        label: 'Ringkasan',
        shortLabel: 'Ringkasan',
        category: 'kontrol',
        icon: LayoutDashboard,
      },
      {
        id: 'analitik',
        label: 'Analitik Holistik',
        shortLabel: 'Analitik',
        category: 'kontrol',
        icon: LayoutDashboard,
        badge: '360°',
      },
      {
        id: 'audit',
        label: 'Log Aktivitas',
        shortLabel: 'Log',
        category: 'kontrol',
        icon: History,
      },
      {
        id: 'kepatuhan',
        label: 'Kepatuhan Sistem',
        shortLabel: 'Kepatuhan',
        category: 'kontrol',
        icon: ShieldCheck,
      },
      {
        id: 'ppid',
        label: 'Layanan PPID',
        shortLabel: 'PPID',
        category: 'kontrol',
        icon: Scale,
        badge: 'KIP',
      },
      {
        id: 'kotak_saran',
        label: 'Kotak Saran',
        shortLabel: 'Kotak Saran',
        category: 'kontrol',
        icon: MessageCircle,
      },
      {
        id: 'pkks',
        label: 'Portofolio PKKS',
        shortLabel: 'PKKS',
        category: 'kontrol',
        icon: ClipboardCheck,
        badge: 'GTK',
      },
      {
        id: 'perencanaan',
        label: 'RKJM / RKT / RKAS',
        shortLabel: 'RKJM/RKAS',
        category: 'kontrol',
        icon: FileText,
        badge: 'SNP',
      },

      // ⚙️ KATEGORI 2: DATA MASTER AKADEMIK (PERSIS MODUL AKADEMIK)
      {
        id: 'tahun_pelajaran',
        label: 'Tahun Ajaran',
        shortLabel: 'Tahun Ajaran',
        category: 'master',
        icon: Calendar,
      },
      {
        id: 'semester',
        label: 'Semester',
        shortLabel: 'Semester',
        category: 'master',
        icon: Clock,
      },
      {
        id: 'jurusan',
        label: 'Jurusan',
        shortLabel: 'Jurusan',
        category: 'master',
        icon: Briefcase,
      },
      {
        id: 'kelas',
        label: 'Daftar Kelas',
        shortLabel: 'Kelas',
        category: 'master',
        icon: Users,
      },
      {
        id: 'mapel',
        label: 'Mata Pelajaran',
        shortLabel: 'Mapel',
        category: 'master',
        icon: BookOpen,
      },
      {
        id: 'guru',
        label: 'Guru & Staf',
        shortLabel: 'Guru',
        category: 'master',
        icon: UserCheck,
      },
      {
        id: 'siswa',
        label: 'Data Siswa',
        shortLabel: 'Siswa',
        category: 'master',
        icon: GraduationCap,
      },
      {
        id: 'dapodik',
        label: 'Integrasi Dapodik',
        shortLabel: 'Dapodik',
        category: 'master',
        icon: Database,
      },
      {
        id: 'dokumen',
        label: 'Dokumen',
        shortLabel: 'Dokumen',
        category: 'master',
        icon: FileText,
      },
      {
        id: 'berkas_ptk',
        label: 'Berkas PTK',
        shortLabel: 'Berkas',
        category: 'master',
        icon: Archive,
      },
      {
        id: 'jenis_kegiatan',
        label: 'Jenis Kegiatan',
        shortLabel: 'Kegiatan',
        category: 'master',
        icon: Activity,
      },
      {
        id: 'struktur_organisasi',
        label: 'Struktur Organisasi',
        shortLabel: 'Struktur',
        category: 'master',
        icon: Network,
      },
      {
        id: 'kenaikan_kelas',
        label: 'Kenaikan Kelas',
        shortLabel: 'Kenaikan',
        category: 'master',
        icon: MoveVertical,
      },
      {
        id: 'cetak_berkas',
        label: 'Cetak Berkas',
        shortLabel: 'Cetak',
        category: 'master',
        icon: ClipboardList,
      },
      {
        id: 'kartu_pelajar',
        label: 'Kartu Pelajar & ID',
        shortLabel: 'Kartu ID',
        category: 'master',
        icon: CreditCard,
      },

      // 🔒 KATEGORI 3: HAK AKSES & AKUN
      {
        id: 'users',
        label: 'Akun Pengguna',
        shortLabel: 'Akun',
        category: 'keamanan',
        icon: Key,
      },
      {
        id: 'roles',
        label: 'Peran & Akses',
        shortLabel: 'Peran',
        category: 'keamanan',
        icon: ShieldCheck,
      },
      {
        id: 'security_center',
        label: 'Security Center',
        shortLabel: 'Security',
        category: 'keamanan',
        icon: ShieldAlert,
      },

      // 🛠️ KATEGORI 4: SISTEM & DOKUMEN
      {
        id: 'sekolah',
        label: 'Profil Sekolah & Kop',
        shortLabel: 'Profil',
        category: 'sistem',
        icon: Printer,
      },
      {
        id: 'aturan_absensi',
        label: 'Aturan Absensi',
        shortLabel: 'Aturan',
        category: 'sistem',
        icon: Clock,
      },
      {
        id: 'perangkat_absensi',
        label: 'Perangkat Absensi',
        shortLabel: 'Perangkat',
        category: 'sistem',
        icon: Cpu,
      },
      {
        id: 'denah_sekolah',
        label: 'Denah Sekolah & Rapor',
        shortLabel: 'Denah',
        category: 'sistem',
        icon: MapPin,
      },
      {
        id: 'wa_gateway',
        label: 'WhatsApp Gateway',
        shortLabel: 'WhatsApp',
        category: 'sistem',
        icon: MessageSquare,
      },
      {
        id: 'web_sekolah',
        label: 'Web Sekolah Publik',
        shortLabel: 'Web Sekolah',
        category: 'sistem',
        icon: Globe,
        badge: 'CMS',
      },
      {
        id: 'pengaturan',
        label: 'Pengaturan Sistem',
        shortLabel: 'Pengaturan',
        category: 'sistem',
        icon: Settings,
      },
    ],
    []
  );

  // Kategori Menu Sidebar
  const categories: AdminCategoryConfig[] = useMemo(
    () => [
      {
        id: 'kontrol',
        label: 'Kontrol',
        icon: LayoutDashboard,
        iconColor: 'text-indigo-600 dark:text-indigo-400',
      },
      {
        id: 'master',
        label: 'Master',
        icon: Database,
        iconColor: 'text-blue-600 dark:text-blue-400',
      },
      {
        id: 'keamanan',
        label: 'Keamanan',
        icon: Lock,
        iconColor: 'text-purple-600 dark:text-purple-400',
      },
      {
        id: 'sistem',
        label: 'Sistem',
        icon: Settings,
        iconColor: 'text-amber-600 dark:text-amber-400',
      },
    ],
    []
  );

  const isInitialLoading = isOverviewLoading && isAcademicLoading;

  if (isInitialLoading) {
    return <AdminDashboardSkeleton />;
  }

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* ── 1. Header Toolbar Mobile & Desktop (Konsep Standar Kurikulum & Kaprog) ── */}
      <div className="lg:hidden bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 sm:p-4 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (window.history.state && window.history.state.idx > 0) {
                  navigate(-1);
                } else {
                  navigate('/dashboard?tab=ringkasan');
                }
              }}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-90 transition-all shrink-0 cursor-pointer"
              title="Kembali ke Portal"
              aria-label="Kembali"
            >
              <ArrowLeft size={18} className="stroke-[2.2]" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  <span className="sm:hidden">Admin</span>
                  <span className="hidden sm:inline">Dashboard Administrator</span>
                </h1>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium truncate hidden sm:inline">
                  &bull; {tpTahun ? `TP ${tpTahun}` : ''} {semNama}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden md:block">
                Pusat Kendali Data Master, Hak Akses Akun, & Operasional Sekolah
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Tombol Pilih Dashboard Divisi (Khusus Mobile) */}
            <button
              type="button"
              onClick={() => useRoleDashboardSwitcherStore.getState().open()}
              className="lg:hidden px-2 sm:px-2.5 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
              title="Pilih Dashboard Divisi Sekolah"
              aria-label="Pilih Dashboard Divisi"
            >
              <Sparkles size={13} className="text-amber-500" />
              <span>Ganti Divisi</span>
              <ChevronDown size={13} className="opacity-70" />
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Segarkan Data"
            >
              <RefreshCw size={13} className={cn(isRefreshing && 'animate-spin')} />
              <span className="hidden sm:inline">Segarkan</span>
            </button>

            {/* Tombol Toggle Filter Periode (Khusus Mobile) */}
            <button
              type="button"
              onClick={() => setShowMobileFilter((prev) => !prev)}
              className={cn(
                'lg:hidden p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer',
                showMobileFilter
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              )}
              title="Atur Periode Akademik"
            >
              <SlidersHorizontal size={13} />
              <span className="hidden sm:inline">Periode</span>
            </button>
          </div>
        </div>

        {/* Collapsible Academic Filter Toolbar Mobile (Dinamis per sub-tab) */}
        {showMobileFilter && needsAcademicFilter && (
          <div className="lg:hidden mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 animate-in fade-in slide-in-from-top-2 duration-200">
            <AcademicFilterToolbar
              {...academicFilter.toolbarProps}
              variant="compact"
              className="w-full"
            />
          </div>
        )}

        {/* Dedicated Universal Mobile Subtab Sidebar Drawer */}
        <UniversalMobileSubtabSidebar
              isOpen={isMobileSidebarOpen}
              onClose={() => setIsMobileSidebarOpen(false)}
              title="Panel Administrator"
              subtitle={`${tpTahun ? `TP ${tpTahun}` : 'Aktif'} • ${semNama}`}
              roleBadge="ADMINISTRATOR"
              scope="admin"
              roleIcon={ShieldCheck}
              tabs={navTabs}
              activeTab={activeTab}
              onSelectTab={(tabId) => handleTabSelect(tabId as AdminTabId)}
              categories={categories}
              headerExtra={
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSidebarOpen(false);
                    useRoleDashboardSwitcherStore.getState().open();
                  }}
                  className="w-full p-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-950/70 dark:to-purple-950/70 text-indigo-700 dark:text-indigo-300 hover:brightness-105 flex items-center justify-between shadow-2xs transition-all cursor-pointer group select-none"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
                      <Sparkles size={14} />
                    </div>
                    <div className="text-left min-w-0">
                      <p className="text-xs font-black leading-tight text-slate-900 dark:text-white truncate">
                        Pusat Dashboard Divisi
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        Pilih 12+ Dashboard Sekolah
                      </p>
                    </div>
                  </div>
                  <ChevronRight size={15} className="text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>
              }
              footerExtra={
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSidebarOpen(false);
                    navigate('/dashboard');
                  }}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-[0.98]"
                >
                  <Home size={15} className="stroke-[2.2]" />
                  <span>Beranda Portal</span>
                </button>
              }
            />
      </div>

      {/* ── 2. Desktop 2-Column Layout (>= lg: Left Sidebar Controls + Wide Main Content Canvas) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
        {/* Left Column: Sidebar Controls (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
        <aside className="hidden lg:block self-start space-y-3 pb-12">
          {/* Identitas Admin Ringkas & Minimalis (SSOT Ecosystem Hero Palette) */}
          <div
            className={cn(
              "p-3.5 rounded-2xl text-white shadow-xs space-y-2.5 border relative overflow-hidden",
              getEcosystemTokens('admin').heroBorder
            )}
            style={{ background: getEcosystemTokens('admin').heroBg }}
          >
            <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
            <div className="flex items-center gap-2.5 relative z-10">
              <div className="w-9 h-9 rounded-xl bg-white/95 border border-white/40 text-slate-800 flex items-center justify-center font-black text-xs tracking-wider shrink-0 overflow-hidden shadow-xs">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block leading-tight">
                  Pusat Kendali
                </span>
                <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase">
                  Administrator
                </h2>
              </div>
            </div>

            {/* Badge Info Periode */}
            <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[11px] text-white/80 relative z-10">
              <span className="font-medium text-slate-300">Periode Aktif</span>
              <span className="font-bold text-white font-mono text-[10px] bg-white/20 backdrop-blur-xs px-2 py-0.5 rounded-md truncate max-w-[120px]">
                {tpTahun ? `TP ${tpTahun}` : 'Aktif'}
              </span>
            </div>
          </div>

          {/* Academic Filter Toolbar (Dinamis — hanya tampil pada tab yang membutuhkan Periode Akademik) */}
          {needsAcademicFilter && (
            <AcademicFilterToolbar
              {...academicFilter.toolbarProps}
              variant="sidebar"
            />
          )}

          {/* Navigasi Menu Vertikal Terkelompok (Separation of Concerns ala Kurikulum & Kaprog) */}
          <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2.5">
            {/* Pintasan Cepat: Beranda Portal */}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 transition-all cursor-pointer text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Home className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="truncate">Beranda Portal</span>
                </div>
                <ChevronRight size={13} className="text-slate-400 opacity-60 shrink-0" />
              </button>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800/80 mx-1.5" />

            {categories?.map((cat, idx) => {
              const catTabs = navTabs.filter((t) => t.category === cat.id);
              if (catTabs.length === 0) return null;
              const CatIcon = cat.icon;

              return (
                <React.Fragment key={cat.id}>
                  {idx > 0 && (
                    <div className="border-t border-slate-100 dark:border-slate-800/80 mx-1.5" />
                  )}

                  <div className="space-y-0.5">
                    {/* Header Kategori */}
                    <div className="px-2.5 pt-1 pb-1 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      <span className={cn('flex items-center gap-1.5', cat.iconColor)}>
                        <CatIcon className="w-3 h-3" />
                        {cat.label}
                      </span>
                      <span className={cn('text-[9px] px-1.5 py-0.2 rounded font-bold', cat.badgeColor)}>
                        {cat.badge}
                      </span>
                    </div>

                    {/* Tombol Sub-tab dalam Kategori */}
                    {catTabs?.map((tab) => {
                      const Icon = tab.icon;
                      const isActive = activeTab === tab.id;
                      const heatDot = !isActive ? navHeatmap.getHeatDotClassName(tab.id) : null;

                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => handleTabSelect(tab.id)}
                          title={navHeatmap.getHeatTitle(tab.id, tab.label)}
                          className={cn(
                            'w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left',
                            isActive
                              ? `${getEcosystemTokens('admin').activeButton} shadow-xs font-bold`
                              : navHeatmap.getHeatClassName(tab.id)
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate">{tab.label}</span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {heatDot && (
                              <span
                                className={cn('w-1.5 h-1.5 rounded-full shrink-0', heatDot)}
                                aria-hidden="true"
                              />
                            )}
                            {tab.badge !== undefined && (
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-bold min-w-5 text-center transition-colors shrink-0',
                                  isActive
                                    ? 'bg-white/20 text-white'
                                    : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300'
                                )}
                              >
                                {tab.badge}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </React.Fragment>
              );
            })}

            {navHeatmap.totalClicks > 0 && (
              <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800/80 px-2 flex items-center justify-between text-[10px] text-slate-400">
                <span>Warna adaptif aktif</span>
                <button
                  type="button"
                  onClick={navHeatmap.resetHeatmap}
                  className="font-bold text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                >
                  Reset
                </button>
              </div>
            )}
          </nav>
        </aside>

        {/* Right Column: Main Content Canvas */}
        <main className="min-w-0 space-y-4">
          {/* TAB 1: RINGKASAN EKSEKUTIF */}
          {visitedTabs.has('ringkasan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ringkasan'}
              className={cn('w-full min-w-0', activeTab === 'ringkasan' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<AdminDashboardSkeleton />}>
                <AdminRingkasanTab
                  user={currentUser}
                  stats={overviewRes?.data}
                  academicStats={academicRes?.data}
                  loading={isOverviewLoading || isAcademicLoading}
                  tpTahun={tpTahun}
                  semNama={semNama}
                  onNavigateSubtab={handleTabSelect}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 2: AUDIT & LOG AKTIVITAS */}
          {visitedTabs.has('audit') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'audit'}
              className={cn('w-full min-w-0', activeTab === 'audit' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Log Audit...</span>
                  </div>
                }
              >
                <StaffActivityLogPage />
              </Suspense>
            </div>
          )}

          {/* TAB: SECURITY CENTER SEKOLAH (KHUSUS ADMIN) */}
          {visitedTabs.has('security_center') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'security_center'}
              className={cn('w-full min-w-0', activeTab === 'security_center' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Security Center...</span>
                  </div>
                }
              >
                <TenantSecurityCenterPage />
              </Suspense>
            </div>
          )}

          {/* TAB 3: KEPATUHAN SISTEM & EVALUASI ADOPSI */}
          {(visitedTabs.has('kepatuhan') || visitedTabs.has('kepatuhan_sistem')) && (
            <div
              key="tab-kepatuhan"
              role="tabpanel"
              aria-hidden={activeTab !== 'kepatuhan' && activeTab !== 'kepatuhan_sistem'}
              className={cn('w-full min-w-0', (activeTab === 'kepatuhan' || activeTab === 'kepatuhan_sistem') ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Pusat Evaluasi Kepatuhan Sistem...</span>
                  </div>
                }
              >
                <PlatformComplianceView hideLayout={true} initialTab="GURU" />
              </Suspense>
            </div>
          )}

          {/* TAB: TAHUN AJARAN */}
          {visitedTabs.has('tahun_pelajaran') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'tahun_pelajaran'}
              className={cn('w-full min-w-0', activeTab === 'tahun_pelajaran' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Tahun Ajaran...</span>
                  </div>
                }
              >
                <TahunPelajaranPage />
              </Suspense>
            </div>
          )}

          {/* TAB: SEMESTER */}
          {visitedTabs.has('semester') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'semester'}
              className={cn('w-full min-w-0', activeTab === 'semester' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Data Semester...</span>
                  </div>
                }
              >
                <SemesterPage />
              </Suspense>
            </div>
          )}

          {/* TAB: PROGRAM KEAHLIAN / JURUSAN */}
          {visitedTabs.has('jurusan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'jurusan'}
              className={cn('w-full min-w-0', activeTab === 'jurusan' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Program Keahlian / Jurusan...</span>
                  </div>
                }
              >
                <JurusanPage />
              </Suspense>
            </div>
          )}

          {/* TAB: DAFTAR KELAS & ROMBEL */}
          {visitedTabs.has('kelas') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kelas'}
              className={cn('w-full min-w-0', activeTab === 'kelas' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Data Kelas & Rombel...</span>
                  </div>
                }
              >
                <KelasPage />
              </Suspense>
            </div>
          )}

          {/* TAB: MATA PELAJARAN */}
          {visitedTabs.has('mapel') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'mapel'}
              className={cn('w-full min-w-0', activeTab === 'mapel' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Kurikulum Mata Pelajaran...</span>
                  </div>
                }
              >
                <MapelPage />
              </Suspense>
            </div>
          )}

          {/* TAB: GURU & STAF */}
          {visitedTabs.has('guru') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'guru'}
              className={cn('w-full min-w-0', activeTab === 'guru' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Master Guru & Staf...</span>
                  </div>
                }
              >
                <GuruPage />
              </Suspense>
            </div>
          )}

          {/* TAB: DATA SISWA */}
          {visitedTabs.has('siswa') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'siswa'}
              className={cn('w-full min-w-0', activeTab === 'siswa' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Master Data Siswa...</span>
                  </div>
                }
              >
                <SiswaPage />
              </Suspense>
            </div>
          )}

          {/* TAB: INTEGRASI DAPODIK */}
          {visitedTabs.has('dapodik') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'dapodik'}
              className={cn('w-full min-w-0', activeTab === 'dapodik' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Integrasi & Audit Dapodik...</span>
                  </div>
                }
              >
                <DapodikIntegrationPage />
              </Suspense>
            </div>
          )}

          {/* TAB: DOKUMEN */}
          {visitedTabs.has('dokumen') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'dokumen'}
              className={cn('w-full min-w-0', activeTab === 'dokumen' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Dokumen Sekolah...</span>
                  </div>
                }
              >
                <DocumentCenterPage />
              </Suspense>
            </div>
          )}

          {/* TAB: BERKAS PTK */}
          {visitedTabs.has('berkas_ptk') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'berkas_ptk'}
              className={cn('w-full min-w-0', activeTab === 'berkas_ptk' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Berkas PTK...</span>
                  </div>
                }
              >
                <MemberDocsPage />
              </Suspense>
            </div>
          )}

          {/* TAB: JENIS KEGIATAN */}
          {visitedTabs.has('jenis_kegiatan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'jenis_kegiatan'}
              className={cn('w-full min-w-0', activeTab === 'jenis_kegiatan' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Jenis Kegiatan...</span>
                  </div>
                }
              >
                <JenisKegiatanMasterPage />
              </Suspense>
            </div>
          )}

          {/* TAB: STRUKTUR ORGANISASI */}
          {visitedTabs.has('struktur_organisasi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'struktur_organisasi'}
              className={cn('w-full min-w-0', activeTab === 'struktur_organisasi' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Struktur Organisasi...</span>
                  </div>
                }
              >
                <StrukturOrganisasiPage />
              </Suspense>
            </div>
          )}

          {/* TAB: KENAIKAN KELAS */}
          {visitedTabs.has('kenaikan_kelas') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kenaikan_kelas'}
              className={cn('w-full min-w-0', activeTab === 'kenaikan_kelas' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Kenaikan Kelas & Transisi...</span>
                  </div>
                }
              >
                <AcademicTransitionPage />
              </Suspense>
            </div>
          )}

          {/* TAB: CETAK BERKAS */}
          {visitedTabs.has('cetak_berkas') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'cetak_berkas'}
              className={cn('w-full min-w-0', activeTab === 'cetak_berkas' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Cetak Berkas Akademik...</span>
                  </div>
                }
              >
                <CetakBerkasPage />
              </Suspense>
            </div>
          )}

          {/* TAB: EDITOR & CETAK KARTU PELAJAR / PEGAWAI (INLINE UNIVERSAL VIEW) */}
          {visitedTabs.has('kartu_pelajar') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kartu_pelajar'}
              className={cn('w-full min-w-0', activeTab === 'kartu_pelajar' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Editor Kartu Pelajar &amp; Pegawai...</span>
                  </div>
                }
              >
                <StudentCardView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {/* TAB: AKUN PENGGUNA */}
          {visitedTabs.has('users') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'users'}
              className={cn('w-full min-w-0', activeTab === 'users' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Manajemen Akun Pengguna...</span>
                  </div>
                }
              >
                <UserPage />
              </Suspense>
            </div>
          )}

          {/* TAB: PERAN & HAK AKSES */}
          {visitedTabs.has('roles') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'roles'}
              className={cn('w-full min-w-0', activeTab === 'roles' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Manajemen Peran & Hak Akses...</span>
                  </div>
                }
              >
                <RoleManagementPage />
              </Suspense>
            </div>
          )}

          {/* TAB: IDENTITAS SEKOLAH & KOP SURAT */}
          {visitedTabs.has('sekolah') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'sekolah'}
              className={cn('w-full min-w-0', activeTab === 'sekolah' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Pengaturan Profil &amp; Kop Sekolah...</span>
                  </div>
                }
              >
                <TenantSettingsView hideLayout={true} initialSection="profil" />
              </Suspense>
            </div>
          )}

          {/* TAB: ATURAN JAM & PRESENSI SEKOLAH */}
          {visitedTabs.has('aturan_absensi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'aturan_absensi'}
              className={cn('w-full min-w-0', activeTab === 'aturan_absensi' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Pengaturan Jam Absensi...</span>
                  </div>
                }
              >
                <TenantAttendanceForm hideLayout={true} />
              </Suspense>
            </div>
          )}

          {/* TAB: PERANGKAT ABSENSI (IOT ESP32 / RFID - INLINE UNIVERSAL VIEW) */}
          {visitedTabs.has('perangkat_absensi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'perangkat_absensi'}
              className={cn('w-full min-w-0', activeTab === 'perangkat_absensi' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Manajemen Perangkat Absensi...</span>
                  </div>
                }
              >
                <DeviceManagementView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {/* TAB: DENAH SEKOLAH & PEMBAGIAN RAPOR (INLINE UNIVERSAL VIEW) */}
          {visitedTabs.has('denah_sekolah') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'denah_sekolah'}
              className={cn('w-full min-w-0', activeTab === 'denah_sekolah' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Studio Denah Sekolah &amp; Pembagian Rapor...</span>
                  </div>
                }
              >
                <DenahSpasialView hideLayout={true} readOnly={false} />
              </Suspense>
            </div>
          )}

          {/* TAB: WHATSAPP GATEWAY */}
          {(visitedTabs.has('wa_gateway') || visitedTabs.has('whatsapp')) && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'wa_gateway' && activeTab !== 'whatsapp'}
              className={cn('w-full min-w-0', (activeTab === 'wa_gateway' || activeTab === 'whatsapp') ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Pengaturan WhatsApp Gateway...</span>
                  </div>
                }
              >
                <WhatsappSettingsView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {/* TAB: ANALITIK HOLISTIK (SISWA & GURU) */}
          {visitedTabs.has('analitik') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'analitik'}
              className={cn('w-full min-w-0', activeTab === 'analitik' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Analitik Holistik Sekolah...</span>
                  </div>
                }
              >
                <HolisticAnalyticsDualTab defaultScope="1M" />
              </Suspense>
            </div>
          )}

          {/* TAB: PENGATURAN SISTEM */}
          {visitedTabs.has('pengaturan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'pengaturan'}
              className={cn('w-full min-w-0', activeTab === 'pengaturan' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Pengaturan Sistem...</span>
                  </div>
                }
              >
                <SettingsPage hideLayout={true} />
              </Suspense>
            </div>
          )}

          {/* TAB: LAYANAN PPID */}
          {visitedTabs.has('ppid') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ppid'}
              className={cn('w-full min-w-0', activeTab === 'ppid' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Layanan PPID...</span>
                  </div>
                }
              >
                <PpidManagementView roleContext="ADMIN" />
              </Suspense>
            </div>
          )}

          {/* TAB: KOTAK SARAN DIGITAL (PKKS) */}
          {visitedTabs.has('kotak_saran') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kotak_saran'}
              className={cn('w-full min-w-0', activeTab === 'kotak_saran' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Kotak Saran...</span>
                  </div>
                }
              >
                <KotakSaranView hideLayout defaultMode="kelola" />
              </Suspense>
            </div>
          )}

          {/* TAB: PORTOFOLIO & SIKLUS PKKS KEMENDIKDASMEN */}
          {visitedTabs.has('pkks') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'pkks'}
              className={cn('w-full min-w-0', activeTab === 'pkks' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="default" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Portofolio PKKS...</span>
                  </div>
                }
              >
                <PkksPortfolioView
                  hideLayout
                  tahunPelajaranId={academicFilter.values.tahunPelajaranId || undefined}
                  semesterId={academicFilter.values.semesterId || undefined}
                />
              </Suspense>
            </div>
          )}

          {/* TAB: PERENCANAAN SEKOLAH (RKJM, RKT & RKAS — SSOT PILAR 2 PKKS) */}
          {visitedTabs.has('perencanaan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'perencanaan'}
              className={cn('w-full min-w-0', activeTab === 'perencanaan' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="default" />
                    <span className="text-xs text-slate-500 font-medium">Memuat RKJM / RKT / RKAS...</span>
                  </div>
                }
              >
                <PerencanaanSekolahView
                  hideLayout
                  tahunPelajaranId={academicFilter.values.tahunPelajaranId || undefined}
                />
              </Suspense>
            </div>
          )}

          {/* TAB: CMS WEB SEKOLAH PUBLIK */}
          {visitedTabs.has('web_sekolah') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'web_sekolah'}
              className={cn('w-full min-w-0', activeTab === 'web_sekolah' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="default" />
                    <span className="text-xs text-slate-500 font-medium">Memuat CMS Web Sekolah...</span>
                  </div>
                }
              >
                <WebSekolahCmsPage />
              </Suspense>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
