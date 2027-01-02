import React, { useMemo, useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BookOpen,
  Users,
  HeartHandshake,
  Building,
  Briefcase,
  FileText,
  SlidersHorizontal,
  RefreshCw,
  ArrowLeft,
  LayoutDashboard,
  Settings2,
  BarChart3,
  Leaf,
  Gavel,
  Shield,
  ChevronDown,
  Monitor,
  Scale,
  MessageCircle,
  ClipboardCheck,
} from 'lucide-react';
import { useTvStore } from '@/store/tvStore';
import { Loader } from '@/components/ui';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { cn } from '@/lib/utils';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { useExecutivePillarStore, type ExecutivePillar } from '@/store/executivePillarStore';
import {
  getAttendanceChart,
  getTeacherAttendanceChart,
  getKepsekEscalations,
  getDashboardOverview,
  getSarprasStats,
  getHubinStats,
  getBkkStats,
  getViolationStats,
  getTUStats,
} from '@/api/dashboard.api';
import { kesiswaanApi } from '@/api/kesiswaan.api';
import { getKetarunaanGuardStatus } from '@/api/kesiswaan/programKetarunaan.api';
import { getLeaderboardGuru } from '@/api/attendanceGerbang.api';
import { toLocalMonth } from '@/utils/attendance/time';
import { TeacherAttendanceLeaderboardModal } from '@/components/attendance/my_attendance/TeacherAttendanceLeaderboardModal';
import { KepsekDashboardSkeleton } from './kepsek/KepsekDashboardSkeleton';
const KepsekTvModeLayout = React.lazy(() =>
  import('./kepsek/KepsekTvModeLayout').then((m) => ({ default: m.KepsekTvModeLayout }))
);
import { TvModeToggle } from '@/components/ui/TvModeToggle';
import { useTvStore } from '@/store/tvStore';
import type { KepsekTabId, KepsekNavTabItem } from './kepsek/types';
import { 
  UniversalMobileSubtabSidebar, 
  UniversalEcosystemTopbar,
} from './common';
import { useMobileSubtabSidebar } from './common/subtabSidebarStore';
import toast from 'react-hot-toast';

// Subtabs
import { KepsekRingkasanTab } from './kepsek/tabs/KepsekRingkasanTab';
import { KepsekKbmTab } from './kepsek/tabs/KepsekKbmTab';
import { KepsekKesiswaanTab } from './kepsek/tabs/KepsekKesiswaanTab';
import { KepsekBkTab } from './kepsek/tabs/KepsekBkTab';
import { KepsekSarprasTab } from './kepsek/tabs/KepsekSarprasTab';
import { KepsekHubinTab } from './kepsek/tabs/KepsekHubinTab';
import { KepsekTuTab } from './kepsek/tabs/KepsekTuTab';
const TenantAttendanceForm = lazy(() => import('@/components/attendance/settings/TenantAttendanceForm'));
const HolisticAnalyticsDualTab = lazy(() =>
  import('@/components/dashboard/analytics/HolisticAnalyticsDualTab').then((m) => ({
    default: m.HolisticAnalyticsDualTab,
  }))
);
const EkologiMonitoringView = lazy(() =>
  import('@/components/kesiswaan/ekologi/EkologiMonitoringView').then((m) => ({
    default: m.EkologiMonitoringView,
  }))
);
const AcademicPlenoView = lazy(() =>
  import('@/components/academic/pleno/AcademicPlenoView').then((m) => ({
    default: m.AcademicPlenoView,
  }))
);
const KetarunaanStatistikTab = lazy(() =>
  import('@/components/kesiswaan/program-ketarunaan/KetarunaanStatistikTab').then((m) => ({
    default: m.KetarunaanStatistikTab,
  }))
);
const PpidManagementView = lazy(() =>
  import('@/components/ppid/PpidManagementView').then((m) => ({
    default: m.PpidManagementView,
  }))
);
const KotakSaranView = lazy(() =>
  import('@/components/saran/KotakSaranView').then((m) => ({
    default: m.KotakSaranView,
  }))
);
const PkksPortfolioView = lazy(() =>
  import('@/components/pkks/PkksPortfolioView').then((m) => ({
    default: m.PkksPortfolioView,
  }))
);
const PerencanaanSekolahView = lazy(() =>
  import('@/components/perencanaan/PerencanaanSekolahView').then((m) => ({
    default: m.PerencanaanSekolahView,
  }))
);
const ProkerDivisiView = lazy(() =>
  import('@/components/proker/ProkerDivisiView').then((m) => ({
    default: m.ProkerDivisiView,
  }))
);

export interface KepalaSekolahDashboardProps {
  user?: {
    id?: string;
    full_name?: string;
    [key: string]: unknown;
  };
}

export const KepalaSekolahDashboard: React.FC<KepalaSekolahDashboardProps> = React.memo(() => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentMonth = useMemo(() => toLocalMonth(), []);

  // Zustand Global Store: 0ms Synchronous Mobile & Desktop Synchronization
  const { currentPillar, setPillar } = useExecutivePillarStore();

  const validTabs: KepsekTabId[] = ['ringkasan', 'analitik', 'kbm', 'kesiswaan', 'ketarunaan', 'ekologi', 'bk', 'sarpras', 'hubin', 'tu', 'ppid', 'kotak_saran', 'pkks', 'perencanaan', 'proker_divisi', 'pleno', 'aturan_absensi'];
  const subtabParam = searchParams.get('subtab') as KepsekTabId | null;

  // Mobile Filter Collapsible & Refresh State
  const [showMobileFilter, setShowMobileFilter] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isTeacherLeaderboardOpen, setIsTeacherLeaderboardOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set(['kesiswaan']));
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('kepsek');
  const isTvMode = useTvStore((s) => s.isTvMode);

  // Active Tab State with Fallback Priority: searchParam -> currentPillar -> 'ringkasan'
  const [activeTab, setActiveTab] = useState<KepsekTabId>(() => {
    if (subtabParam && validTabs.includes(subtabParam)) return subtabParam;
    if (currentPillar && validTabs.includes(currentPillar)) return currentPillar;
    return 'ringkasan';
  });

  // Keep-Alive Cache: Instant 0ms Tab Switching
  const [visitedTabs, setVisitedTabs] = useState<Set<KepsekTabId>>(() => new Set([activeTab]));

  // Sync when subtabParam changes
  useEffect(() => {
    if (subtabParam && validTabs.includes(subtabParam)) {
      setActiveTab((curr) => (curr !== subtabParam ? subtabParam : curr));
      setPillar(subtabParam);
      setVisitedTabs((prev) => (prev.has(subtabParam) ? prev : new Set(prev).add(subtabParam)));
    } else if (!subtabParam) {
      if (currentPillar && validTabs.includes(currentPillar)) {
        setActiveTab(currentPillar);
        setVisitedTabs((prev) => (prev.has(currentPillar) ? prev : new Set(prev).add(currentPillar)));
      }
    }
  }, [subtabParam, currentPillar, setPillar]);

  useEffect(() => {
    if (activeTab === 'kesiswaan' || activeTab === 'ketarunaan' || activeTab === 'ekologi') {
      setExpandedGroups((prev) => (prev.has('kesiswaan') ? prev : new Set(prev).add('kesiswaan')));
    }
  }, [activeTab]);

  const toggleGroupExpand = useCallback((groupId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }, []);

  const handleTabSelect = useCallback(
    (tabId: KepsekTabId) => {
      setActiveTab(tabId);
      setPillar(tabId);
      setVisitedTabs((prev) => (prev.has(tabId) ? prev : new Set(prev).add(tabId)));

      const currentSubtab = searchParams.get('subtab') || 'ringkasan';
      if (currentSubtab !== tabId) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            const parentTab = prev.get('tab') || 'kepsek';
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
    [searchParams, setSearchParams, setPillar]
  );

  // Academic Filter SSOT
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
  });

  const tpTahun = academicFilter.selectedTahunPelajaranNama || '';
  const semNama = academicFilter.selectedSemesterNama || 'Ganjil';

  // 1. Data Queries
  const { data: overviewData, isLoading: loadingOverview, refetch: refetchOverview } = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: () => getDashboardOverview(),
    staleTime: 60_000,
  });

  const { data: chartData } = useQuery({
    queryKey: ['attendance-chart', currentMonth],
    queryFn: () => getAttendanceChart(currentMonth),
    staleTime: 5 * 60_000,
  });

  const { data: teacherChartData } = useQuery({
    queryKey: ['teacher-attendance-chart', currentMonth],
    queryFn: () => getTeacherAttendanceChart(currentMonth),
    staleTime: 5 * 60_000,
  });

  const { data: escalationsData } = useQuery({
    queryKey: ['kepsek-escalations'],
    queryFn: () => getKepsekEscalations(10),
    staleTime: 60_000,
  });

  const { data: sarprasData } = useQuery({
    queryKey: ['kepsek-sarpras-stats'],
    queryFn: () => getSarprasStats(),
    staleTime: 5 * 60_000,
  });

  const { data: hubinData } = useQuery({
    queryKey: ['kepsek-hubin-stats'],
    queryFn: () => getHubinStats(),
    staleTime: 5 * 60_000,
  });

  const { data: bkkData } = useQuery({
    queryKey: ['kepsek-bkk-stats'],
    queryFn: () => getBkkStats(),
    staleTime: 5 * 60_000,
  });

  const { data: violationData } = useQuery({
    queryKey: ['kepsek-violations-stats'],
    queryFn: () => getViolationStats(),
    staleTime: 2 * 60_000,
  });

  const { data: pelanggaranData } = useQuery({
    queryKey: ['kepsek-pelanggaran-list'],
    queryFn: () => kesiswaanApi.getPelanggaran({ limit: 10 }),
    staleTime: 2 * 60_000,
  });

  const { data: tuData } = useQuery({
    queryKey: ['kepsek-tu-stats'],
    queryFn: () => getTUStats(),
    staleTime: 2 * 60_000,
  });

  const { data: teacherLeaderboardRes } = useQuery({
    queryKey: ['kepsek-teacher-leaderboard'],
    queryFn: () => getLeaderboardGuru(50, 'PENDIDIK', { timeframe: 'this_month' }),
    staleTime: 60_000,
  });

  const { data: studentLeaderboardRes, isLoading: isLoadingStudentLb } = useQuery({
    queryKey: ['kepsek-student-leaderboard'],
    queryFn: () => kesiswaanApi.getLeaderboard(),
    staleTime: 60_000,
  });

  const { data: ketarunaanGuard } = useQuery({
    queryKey: ['ketarunaan-guard'],
    queryFn: getKetarunaanGuardStatus,
    enabled: visitedTabs.has('ketarunaan'),
    staleTime: 60_000,
    retry: false,
  });

  const stats = overviewData?.data;
  const escalations = useMemo(() => escalationsData?.data || [], [escalationsData?.data]);
  const teacherLeaderboard = useMemo(() => teacherLeaderboardRes?.data || [], [teacherLeaderboardRes?.data]);
  const studentLeaderboard = useMemo(() => studentLeaderboardRes?.data || [], [studentLeaderboardRes?.data]);

  const careStudents = useMemo(() => {
    const list = Array.isArray(pelanggaranData?.data) ? pelanggaranData.data : pelanggaranData?.data?.list || [];
    if (!list.length) return [];
    const studentPoints: Record<string, { id: string; name: string; class: string; points: number }> = {};

    list.forEach((v: any) => {
      const id = v.siswa_id || v.id;
      if (!id) return;
      if (!studentPoints[id]) {
        studentPoints[id] = {
          id,
          name: v.Siswa?.nama_siswa || v.nama_siswa || 'Siswa',
          class: v.Siswa?.Kelas?.nama_kelas || v.nama_kelas || '-',
          points: 0,
        };
      }
      studentPoints[id].points += v.poin || 0;
    });

    return Object.values(studentPoints)
      .sort((a, b) => b.points - a.points)
      .slice(0, 5);
  }, [pelanggaranData]);

  // Navigation Items Desktop Sidebar
  const navTabs: KepsekNavTabItem[] = useMemo(
    () => [
      {
        id: 'ringkasan',
        label: 'Ringkasan',
        shortLabel: 'Ringkasan',
        icon: Award,
      },
      {
        id: 'analitik',
        label: 'Analitik Holistik',
        shortLabel: 'Analitik',
        icon: BarChart3,
      },
      {
        id: 'kbm',
        label: 'KBM',
        shortLabel: 'KBM',
        icon: BookOpen,
        badge: (stats?.total_sesi_aktif || 0) > 0 ? `${stats.total_sesi_aktif}` : undefined,
        badgeColor: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300',
      },
      {
        id: 'kesiswaan',
        label: 'Kesiswaan',
        shortLabel: 'Kesiswaan',
        icon: Users,
        badge: (violationData?.data?.total_today || 0) > 0 ? `${violationData.data.total_today}` : undefined,
        badgeColor: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
        children: [
          {
            id: 'kesiswaan',
            label: 'Disiplin & Poin',
            shortLabel: 'Disiplin',
            icon: Users,
            badge: (violationData?.data?.total_today || 0) > 0 ? `${violationData.data.total_today}` : undefined,
            badgeColor: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
          },
          {
            id: 'ketarunaan',
            label: 'Ketarunaan',
            shortLabel: 'Ketarunaan',
            icon: Shield,
          },
          {
            id: 'ekologi',
            label: 'Ekologi & Adiwiyata',
            shortLabel: 'Ekologi',
            icon: Leaf,
          },
        ],
      },
      {
        id: 'bk',
        label: 'Konseling BK',
        shortLabel: 'BK',
        icon: HeartHandshake,
      },
      {
        id: 'sarpras',
        label: 'Sarpras',
        shortLabel: 'Sarpras',
        icon: Building,
      },
      {
        id: 'hubin',
        label: 'Hubin & PKL',
        shortLabel: 'Hubin',
        icon: Briefcase,
      },
      {
        id: 'tu',
        label: 'Tata Usaha',
        shortLabel: 'TU',
        icon: FileText,
      },
      {
        id: 'ppid',
        label: 'PPID (Atasan)',
        shortLabel: 'PPID',
        icon: Scale,
      },
      {
        id: 'kotak_saran',
        label: 'Kotak Saran',
        shortLabel: 'Saran',
        icon: MessageCircle,
      },
      {
        id: 'pkks',
        label: 'Portofolio PKKS',
        shortLabel: 'PKKS',
        icon: ClipboardCheck,
      },
      {
        id: 'perencanaan',
        label: 'RKJM / RKT / RKAS',
        shortLabel: 'RKJM/RKAS',
        icon: FileText,
      },
      {
        id: 'proker_divisi',
        label: 'Program Kerja Divisi',
        shortLabel: 'Proker',
        icon: ClipboardCheck,
      },
      {
        id: 'pleno',
        label: 'Sidang Pleno',
        shortLabel: 'Pleno',
        icon: Gavel,
      },
      {
        id: 'aturan_absensi',
        label: 'Aturan Presensi',
        shortLabel: 'Aturan',
        icon: Settings2,
      },
    ],
    [stats?.total_sesi_aktif, violationData?.data?.total_today]
  );

  const mobileNavTabs = useMemo(() => {
    const flattened: KepsekNavTabItem[] = [];
    navTabs.forEach((tab) => {
      if (tab.children && tab.children.length > 0) {
        tab.children.forEach((child) => flattened.push(child));
      } else {
        flattened.push(tab);
      }
    });
    return flattened;
  }, [navTabs]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        refetchOverview(),
        queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] }),
        queryClient.invalidateQueries({ queryKey: ['kepsek-escalations'] }),
        queryClient.invalidateQueries({ queryKey: ['kepsek-teacher-leaderboard'] }),
        ...(visitedTabs.has('ketarunaan') ? [queryClient.invalidateQueries({ queryKey: ['ketarunaan-stats'] })] : []),
      ]);
      toast.success('Data eksekutif berhasil disinkronkan');
    } catch {
      toast.error('Gagal memperbarui data');
    } finally {
      setIsRefreshing(false);
    }
  };

  const activeTabMeta = useMemo(() => {
    return mobileNavTabs.find((t) => t.id === activeTab) || mobileNavTabs[0];
  }, [mobileNavTabs, activeTab]);

  const currentSubtabTitle = useMemo(() => {
    switch (activeTab) {
      case 'ringkasan': return 'Pengawasan Eksekutif';
      case 'analitik': return 'Analitik Holistik Siswa & Guru';
      case 'kbm': return 'Pengawasan KBM';
      case 'kesiswaan': return 'Pengawasan Kesiswaan';
      case 'ketarunaan': return 'Ringkasan Program Ketarunaan';
      case 'ekologi': return 'Pengawasan Ekologi & Adiwiyata';
      case 'bk': return 'Pengawasan Konseling';
      case 'sarpras': return 'Pengawasan Sarpras';
      case 'hubin': return 'Pengawasan Kemitraan';
      case 'tu': return 'Pengawasan Tata Usaha';
      case 'ppid': return 'Layanan PPID (Atasan)';
      case 'kotak_saran': return 'Kotak Saran';
      case 'pkks': return 'Portofolio & Siklus PKKS';
      case 'perencanaan': return 'Perencanaan Sekolah (RKJM • RKT • RKAS)';
      case 'proker_divisi': return 'Monitoring & Pengesahan Program Kerja Divisi';
      case 'pleno': return 'Sidang Pleno Kenaikan';
      case 'aturan_absensi': return 'Aturan Presensi';
      default: return 'Kepala Sekolah';
    }
  }, [activeTab]);

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* 1. Universal Topbar Terkunci Ramping (Murni Judul + Kembali) */}
      <UniversalEcosystemTopbar
        ecosystem="kepsek"
        title={currentSubtabTitle}
        icon={Award}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
        actions={
          <div className="flex items-center gap-2">
            <TvModeToggle />
            <button
              type="button"
              onClick={() => setShowMobileFilter((prev) => !prev)}
              className={cn(
                'lg:hidden w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0',
                showMobileFilter
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              )}
              title="Atur Periode Akademik"
              aria-label="Atur Periode Akademik"
            >
              <SlidersHorizontal size={14} />
            </button>
          </div>
        }
      />

      {/* Standalone Collapsible Mobile Filter Toolbar (Dinamis per sub-tab) */}
      {showMobileFilter && ['ringkasan', 'kbm', 'kesiswaan', 'ketarunaan', 'bk', 'hubin', 'ekologi', 'analitik', 'pleno', 'pkks', 'perencanaan'].includes(activeTab) && (
        <div className="lg:hidden p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
          <AcademicFilterToolbar
            {...academicFilter.toolbarProps}
            variant="compact"
            className="w-full"
          />
        </div>
      )}

      {/* Executive Fullscreen TV Mode Overlay (Lazy-loaded hanya saat Mode TV aktif) */}
      {isTvMode && (
        <React.Suspense fallback={null}>
          <KepsekTvModeLayout
            stats={stats}
            chartData={chartData}
            escalations={escalations}
            sarprasData={sarprasData}
            hubinData={hubinData}
            bkkData={bkkData}
            tuData={tuData}
            violationData={violationData}
            teacherLeaderboard={teacherLeaderboard}
            careStudents={careStudents}
            tpTahun={tpTahun}
            semNama={semNama}
            onRefresh={handleRefresh}
          />
        </React.Suspense>
      )}

      {/* Dedicated Universal Mobile Subtab Sidebar Drawer */}
      <UniversalMobileSubtabSidebar
        isOpen={isMobileSidebarOpen}
        onClose={() => setIsMobileSidebarOpen(false)}
        title="Overview Kepala Sekolah"
        subtitle={`${tpTahun ? `TP ${tpTahun}` : 'Aktif'} • ${semNama}`}
        roleBadge="KEPALA SEKOLAH"
        scope="kepsek"
        roleIcon={Award}
        tabs={mobileNavTabs}
        activeTab={activeTab}
        onSelectTab={(tabId) => handleTabSelect(tabId as KepsekTabId)}
      />

      {/* 2. Desktop 2-Column Sidebar Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
        {/* Left Column: Sidebar Controls (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
        <aside className="hidden lg:block self-start space-y-3 pb-12">
          {/* Identity Mini Card (SSOT Ecosystem Hero Palette) */}
          <div
            className={cn(
              "p-3.5 rounded-2xl text-white shadow-xs space-y-2.5 border relative overflow-hidden",
              getEcosystemTokens('kepsek').heroBorder
            )}
            style={{ background: getEcosystemTokens('kepsek').heroBg }}
          >
            <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
            <div className="flex items-center gap-2.5 relative z-10">
              <div className="w-9 h-9 rounded-xl bg-white/95 border border-white/40 text-slate-900 flex items-center justify-center font-black text-xs tracking-wider shrink-0 overflow-hidden shadow-xs">
                <Award className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-200 block leading-tight">
                  Pimpinan Sekolah
                </span>
                <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase">
                  Kepala Sekolah
                </h2>
              </div>
            </div>

            {/* Badge Info Periode */}
            <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[11px] text-white/80 relative z-10">
              <span className="font-medium text-sky-200">Periode Aktif</span>
              <span className="font-bold text-white font-mono text-[10px] bg-white/20 backdrop-blur-xs px-2 py-0.5 rounded-md truncate max-w-[120px]">
                {tpTahun ? `TP ${tpTahun}` : 'Aktif'}
              </span>
            </div>

            {/* Tombol Mode TV Eksekutif (Desktop) */}
            <button
              type="button"
              onClick={() => {
                if (document.documentElement.requestFullscreen) {
                  document.documentElement.requestFullscreen().catch(() => {});
                }
                useTvStore.getState().setTvMode(true);
              }}
              className="w-full mt-1 py-2 px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer relative z-10 shadow-xs"
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span>Buka Mode TV</span>
            </button>
          </div>

          {/* Academic Filter Toolbar (Dinamis — hanya tampil pada tab yang terikat Periode Akademik) */}
          {['ringkasan', 'kbm', 'kesiswaan', 'ketarunaan', 'bk', 'hubin', 'ekologi', 'analitik', 'pleno', 'pkks', 'perencanaan'].includes(activeTab) && (
            <AcademicFilterToolbar
              {...academicFilter.toolbarProps}
              variant="sidebar"
            />
          )}

          {/* Desktop Vertical Nav Menu Terkelompok per Kategori (Tenang & Bebas Badge Pelangi) */}
          <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
            {[
              { title: 'Eksekutif', ids: ['ringkasan', 'analitik'] },
              { title: 'Pengawasan Divisi', ids: ['kbm', 'kesiswaan', 'bk', 'sarpras', 'hubin', 'tu'] },
              { title: 'Tata Kelola & Kebijakan', ids: ['ppid', 'kotak_saran', 'pkks', 'perencanaan', 'proker_divisi', 'pleno', 'aturan_absensi'] },
            ].map((section, sIdx) => {
              const sectionTabs = (navTabs || []).filter((t) => section.ids.includes(t.id));
              if (sectionTabs.length === 0) return null;
              return (
                <React.Fragment key={section.title}>
                  {sIdx > 0 && <div className="border-t border-slate-100 dark:border-slate-800/80 mx-1.5" />}
                  <div className="space-y-0.5">
                    <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {section.title}
                    </div>
                    {sectionTabs.map((tab) => {
                      const Icon = tab.icon;
                      if (tab.children && tab.children.length > 0) {
                        const isExpanded = expandedGroups.has(tab.id);
                        const hasActiveChild = tab.children.some((child) => child.id === activeTab);

                        return (
                          <div key={tab.id} className="space-y-0.5">
                            <button
                              type="button"
                              onClick={() => toggleGroupExpand(tab.id)}
                              aria-expanded={isExpanded}
                              className={cn(
                                'w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left',
                                hasActiveChild
                                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              )}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Icon className="w-4 h-4 shrink-0" />
                                <span className="truncate">{tab.label}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {tab.badge && (
                                  <span
                                    className={cn(
                                      'px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none',
                                      tab.badgeColor || 'bg-slate-200 text-slate-700'
                                    )}
                                  >
                                    {tab.badge}
                                  </span>
                                )}
                                <ChevronDown
                                  className={cn(
                                    'w-3.5 h-3.5 text-slate-400 transition-transform duration-200',
                                    isExpanded && 'rotate-180'
                                  )}
                                />
                              </div>
                            </button>

                            {isExpanded && (
                              <div className="ml-3.5 pl-2.5 border-l border-slate-200/80 dark:border-slate-700/80 space-y-0.5">
                                {tab.children?.map((child) => {
                                  const ChildIcon = child.icon;
                                  const isChildActive = activeTab === child.id;
                                  return (
                                    <button
                                      key={child.id}
                                      type="button"
                                      onClick={() => handleTabSelect(child.id)}
                                      className={cn(
                                        'w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer text-left',
                                        isChildActive
                                          ? `${getEcosystemTokens('kepsek').activeButton} shadow-xs font-bold`
                                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                      )}
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <ChildIcon className="w-3.5 h-3.5 shrink-0" />
                                        <span className="truncate">{child.label}</span>
                                      </div>
                                      {child.badge && (
                                        <span
                                          className={cn(
                                            'px-1.5 py-0.5 rounded-full text-[9.5px] font-bold leading-none shrink-0',
                                            isChildActive ? 'bg-white/20 text-white' : child.badgeColor || 'bg-slate-200 text-slate-700'
                                          )}
                                        >
                                          {child.badge}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      }

                      const isActive = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => handleTabSelect(tab.id)}
                          className={cn(
                            'w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left',
                            isActive
                              ? `${getEcosystemTokens('kepsek').activeButton} shadow-xs font-bold`
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate">{tab.label}</span>
                          </div>
                          {tab.badge && (
                            <span
                              className={cn(
                                'px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none shrink-0',
                                isActive ? 'bg-white/20 text-white' : tab.badgeColor || 'bg-slate-200 text-slate-700'
                              )}
                            >
                              {tab.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </React.Fragment>
              );
            })}
          </nav>
        </aside>

        {/* Right Column: Dynamic Subtab Viewports (Keep-Alive Cache) */}
        <main className="min-w-0 flex-1 space-y-4">
          {/* TAB 1: RINGKASAN 360° */}
          {visitedTabs.has('ringkasan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ringkasan'}
              className={cn('w-full min-w-0', activeTab === 'ringkasan' ? 'block' : 'hidden')}
            >
              {loadingOverview && !stats ? (
                <KepsekDashboardSkeleton />
              ) : (
                <KepsekRingkasanTab
                  stats={stats}
                  chartData={chartData}
                  teacherChartData={teacherChartData}
                  escalations={escalations}
                  sarprasData={sarprasData}
                  hubinData={hubinData}
                  teacherLeaderboard={teacherLeaderboard}
                  onTabSelect={handleTabSelect}
                  onOpenTeacherLeaderboard={() => setIsTeacherLeaderboardOpen(true)}
                />
              )}
            </div>
          )}

          {/* TAB 2: KBM & KURIKULUM */}
          {visitedTabs.has('kbm') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kbm'}
              className={cn('w-full min-w-0', activeTab === 'kbm' ? 'block' : 'hidden')}
            >
              <KepsekKbmTab
                stats={stats}
                teacherLeaderboard={teacherLeaderboard}
                onOpenTeacherLeaderboard={() => setIsTeacherLeaderboardOpen(true)}
              />
            </div>
          )}

          {/* TAB 3: KESISWAAN & DISIPLIN */}
          {visitedTabs.has('kesiswaan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kesiswaan'}
              className={cn('w-full min-w-0', activeTab === 'kesiswaan' ? 'block' : 'hidden')}
            >
              <KepsekKesiswaanTab
                violationData={violationData}
                pelanggaranData={pelanggaranData}
                escalations={escalations}
                careStudents={careStudents}
                studentLeaderboard={studentLeaderboard}
                isLoadingStudentLb={isLoadingStudentLb}
              />
            </div>
          )}

          {/* TAB 3B: RINGKASAN PROGRAM KETARUNAAN (CHILD DARI BLOK KESISWAAN) */}
          {visitedTabs.has('ketarunaan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ketarunaan'}
              className={cn('w-full min-w-0', activeTab === 'ketarunaan' ? 'block' : 'hidden')}
            >
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
                <Suspense
                  fallback={
                    <div className="py-20 flex flex-col items-center justify-center gap-3">
                      <Loader size="lg" />
                      <span className="text-xs text-slate-500 font-medium">Memuat Ringkasan Program Ketarunaan...</span>
                    </div>
                  }
                >
                  <KetarunaanStatistikTab
                    jadwalKegiatanId={ketarunaanGuard?.jadwal_kegiatan_id ?? null}
                    tahunPelajaranId={academicFilter.values.tahunPelajaranId || undefined}
                    semesterId={academicFilter.values.semesterId || undefined}
                  />
                </Suspense>
              </div>
            </div>
          )}

          {/* TAB 4: BP / BK (KONSELING & EWS) */}
          {visitedTabs.has('bk') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'bk'}
              className={cn('w-full min-w-0', activeTab === 'bk' ? 'block' : 'hidden')}
            >
              <KepsekBkTab />
            </div>
          )}

          {/* TAB 5: SARPRAS & FASILITAS */}
          {visitedTabs.has('sarpras') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'sarpras'}
              className={cn('w-full min-w-0', activeTab === 'sarpras' ? 'block' : 'hidden')}
            >
              <KepsekSarprasTab sarprasData={sarprasData} />
            </div>
          )}

          {/* TAB 6: HUBIN & MITRA DUDI */}
          {visitedTabs.has('hubin') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'hubin'}
              className={cn('w-full min-w-0', activeTab === 'hubin' ? 'block' : 'hidden')}
            >
              <KepsekHubinTab hubinData={hubinData} bkkData={bkkData} />
            </div>
          )}

          {/* TAB 7: TATA USAHA & PERSURATAN */}
          {visitedTabs.has('tu') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'tu'}
              className={cn('w-full min-w-0', activeTab === 'tu' ? 'block' : 'hidden')}
            >
              <KepsekTuTab tuData={tuData} stats={stats} />
            </div>
          )}

          {/* TAB: PPID (ATASAN PPID — KEPALA SEKOLAH) */}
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
                <PpidManagementView roleContext="KEPSEK" />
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
                <KotakSaranView hideLayout defaultMode="kelola" defaultUnitFilter={['KEPALA_SEKOLAH', 'KEPSEK']} />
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

          {visitedTabs.has('proker_divisi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'proker_divisi'}
              className={cn('w-full min-w-0', activeTab === 'proker_divisi' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="default" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Program Kerja Divisi...</span>
                  </div>
                }
              >
                <ProkerDivisiView
                  divisionScope="ALL"
                  isApprover={true}
                  tahunPelajaranId={academicFilter.values.tahunPelajaranId || undefined}
                  hideLayout={true}
                />
              </Suspense>
            </div>
          )}

          {/* TAB: EKOLOGI & ADIWIYATA (EXECUTIVE OVERSIGHT) */}
          {visitedTabs.has('ekologi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ekologi'}
              className={cn('w-full min-w-0', activeTab === 'ekologi' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Pengawasan Ekologi &amp; Adiwiyata...</span>
                  </div>
                }
              >
                <EkologiMonitoringView hideLayout roleMode="kepsek" readOnly />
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

          {/* TAB: SIDANG PLENO KENAIKAN KELAS */}
          {visitedTabs.has('pleno') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'pleno'}
              className={cn('w-full min-w-0', activeTab === 'pleno' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Sidang Pleno Kenaikan Kelas...</span>
                  </div>
                }
              >
                <AcademicPlenoView
                  hideLayout={true}
                  tahunPelajaranId={academicFilter.values.tahunPelajaranId || undefined}
                  semesterId={academicFilter.values.semesterId || undefined}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 8: KEBIJAKAN & ATURAN PRESENSI (HASIL PLENO) */}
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
                    <span className="text-xs text-slate-500 font-medium">Memuat Kebijakan Presensi Sekolah...</span>
                  </div>
                }
              >
                <TenantAttendanceForm hideLayout={true} />
              </Suspense>
            </div>
          )}
        </main>
      </div>

      {/* Modal Klasemen Kedisiplinan & Kinerja PTK */}
      <TeacherAttendanceLeaderboardModal
        isOpen={isTeacherLeaderboardOpen}
        onClose={() => setIsTeacherLeaderboardOpen(false)}
        teacherLeaderboard={teacherLeaderboard}
      />
    </div>
  );
});

KepalaSekolahDashboard.displayName = 'KepalaSekolahDashboard';

export default KepalaSekolahDashboard;
