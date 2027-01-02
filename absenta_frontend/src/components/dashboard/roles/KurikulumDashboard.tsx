import React, { useState, useMemo, useEffect, useCallback, Suspense } from 'react';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Calendar,
  Users,
  Layers,
  Clock,
  FileText,
  CheckCircle2,
  Award,
  ArrowLeft,
  SlidersHorizontal,
  RefreshCw,
  BookOpen,
  CalendarDays,
  ArrowRightLeft,
  Printer,
  ShieldCheck,
  Zap,
  Settings,
  BarChart2,
  UserCheck,
  Settings2,
  Laptop,
  Network,
  Monitor,
} from 'lucide-react';
import { Loader } from '@/components/ui';
import { cn } from '@/lib/utils';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { useJenjang } from '@/hooks/useJenjang';
import { useCapabilities } from '@/hooks/useCapabilities';
import { kurikulumApi } from '@/api/kurikulum.api';
import { guruApi, kelasApi, mapelApi } from '@/api/academic.api';
import { getJadwalKBM } from '@/api/attendance/jadwalKBM.api';
import {
  safeArr,
  safeTotal,
  buildDistribusi,
  buildBeban,
  detectConflicts,
  STATUS_COLORS,
  type RowItem,
  type SupervisiRecentItem,
  type PerangkatRecentItem,
  type JadwalEntry,
} from '@/components/kurikulum/dashboard/DashboardComponents';
import { KurikulumDashboardSkeleton } from './kurikulum/KurikulumDashboardSkeleton';
const KurikulumTvModeLayout = React.lazy(() =>
  import('./kurikulum/KurikulumTvModeLayout').then((m) => ({ default: m.KurikulumTvModeLayout }))
);
import { TvModeToggle } from '@/components/ui/TvModeToggle';
import { useTvStore } from '@/store/tvStore';
import type { KurikulumTabId, KurikulumNavTabItem } from './kurikulum/types';
import {
  KURIKULUM_CATEGORIES,
  getKurikulumNavTabs
} from './kurikulum/kurikulumNavigation.config';
import { 
  UniversalMobileSubtabSidebar, 
  useMobileSubtabSidebar,
  UniversalEcosystemTopbar,
} from './common';
import toast from 'react-hot-toast';

// Tab Subcomponents (Code-Split via React.lazy untuk eliminasi bundle overhead & zero network leak)
import { KurikulumBerandaTab } from './kurikulum/tabs/KurikulumBerandaTab';
const PpidManagementView = React.lazy(() => import('@/components/ppid/PpidManagementView').then((m) => ({ default: m.PpidManagementView })));
const KotakSaranView = React.lazy(() => import('@/components/saran/KotakSaranView').then((m) => ({ default: m.KotakSaranView })));
const PkksPortfolioView = React.lazy(() => import('@/components/pkks/PkksPortfolioView').then((m) => ({ default: m.PkksPortfolioView })));
const WebSekolahBeritaView = React.lazy(() =>
  import('@/components/management/web-sekolah/WebSekolahBeritaView').then((m) => ({ default: m.WebSekolahBeritaView }))
);
const ProkerDivisiView = React.lazy(() =>
  import('@/components/proker/ProkerDivisiView').then((m) => ({ default: m.ProkerDivisiView }))
);
const PerencanaanSekolahView = React.lazy(() => import('@/components/perencanaan/PerencanaanSekolahView').then((m) => ({ default: m.PerencanaanSekolahView })));
const KurikulumJadwalTab = React.lazy(() => import('./kurikulum/tabs/KurikulumJadwalTab').then((m) => ({ default: m.KurikulumJadwalTab })));
const KurikulumGuruMapelTab = React.lazy(() => import('./kurikulum/tabs/KurikulumGuruMapelTab').then((m) => ({ default: m.KurikulumGuruMapelTab })));
const KurikulumStrukturTab = React.lazy(() => import('./kurikulum/tabs/KurikulumStrukturTab').then((m) => ({ default: m.KurikulumStrukturTab })));
const KurikulumPiketTab = React.lazy(() => import('./kurikulum/tabs/KurikulumPiketTab').then((m) => ({ default: m.KurikulumPiketTab })));
const KurikulumPerangkatTab = React.lazy(() => import('./kurikulum/tabs/KurikulumPerangkatTab').then((m) => ({ default: m.KurikulumPerangkatTab })));
const KurikulumSupervisiTab = React.lazy(() => import('./kurikulum/tabs/KurikulumSupervisiTab').then((m) => ({ default: m.KurikulumSupervisiTab })));
const KurikulumRaporTab = React.lazy(() => import('./kurikulum/tabs/KurikulumRaporTab').then((m) => ({ default: m.KurikulumRaporTab })));
const KurikulumTitimangsaRaporTab = React.lazy(() => import('./kurikulum/tabs/KurikulumTitimangsaRaporTab').then((m) => ({ default: m.KurikulumTitimangsaRaporTab })));
const KurikulumKalenderTab = React.lazy(() => import('./kurikulum/tabs/KurikulumKalenderTab').then((m) => ({ default: m.KurikulumKalenderTab })));
const KurikulumJamKbmTab = React.lazy(() => import('./kurikulum/tabs/KurikulumJamKbmTab').then((m) => ({ default: m.KurikulumJamKbmTab })));
const KurikulumDelegasiTab = React.lazy(() => import('./kurikulum/tabs/KurikulumDelegasiTab').then((m) => ({ default: m.KurikulumDelegasiTab })));
const KurikulumCetakTab = React.lazy(() => import('./kurikulum/tabs/KurikulumCetakTab').then((m) => ({ default: m.KurikulumCetakTab })));
const KurikulumRekapKbmTab = React.lazy(() => import('./kurikulum/tabs/KurikulumRekapKbmTab').then((m) => ({ default: m.KurikulumRekapKbmTab })));
const KbmGuruExceptionBackfillModal = React.lazy(() =>
  import('@/components/attendance/staging/KbmGuruExceptionBackfillModal').then((m) => ({
    default: m.KbmGuruExceptionBackfillModal,
  }))
);
const KbmBackfillProgressView = React.lazy(() =>
  import('@/components/attendance/staging/KbmBackfillProgressView').then((m) => ({
    default: m.KbmBackfillProgressView,
  }))
);
const TeacherHolisticAnalyticsView = React.lazy(() =>
  import('@/components/dashboard/analytics/TeacherHolisticAnalyticsView').then((m) => ({
    default: m.TeacherHolisticAnalyticsView,
  }))
);
const KurikulumWaliKelasTab = React.lazy(() => import('./kurikulum/tabs/KurikulumWaliKelasTab').then((m) => ({ default: m.KurikulumWaliKelasTab })));
const KurikulumCbtTab = React.lazy(() => import('./kurikulum/tabs/KurikulumCbtTab').then((m) => ({ default: m.KurikulumCbtTab })));
const DivisiStrukturOrganisasiView = React.lazy(() =>
  import('@/components/academic/struktur/DivisiStrukturOrganisasiView').then((m) => ({ default: m.DivisiStrukturOrganisasiView }))
);
const EkologiMonitoringView = React.lazy(() =>
  import('@/components/kesiswaan/ekologi/EkologiMonitoringView').then((m) => ({ default: m.EkologiMonitoringView }))
);
const AcademicPlenoView = React.lazy(() =>
  import('@/components/academic/pleno/AcademicPlenoView').then((m) => ({ default: m.AcademicPlenoView }))
);
const DenahSpasialView = React.lazy(() =>
  import('@/components/spasial/DenahSpasialView').then((m) => ({ default: m.DenahSpasialView }))
);

const TabFallback: React.FC<{ label?: string }> = ({ label = 'Memuat modul kurikulum...' }) => (
  <div className="py-20 flex flex-col items-center justify-center gap-3">
    <Loader size="default" />
    <span className="text-xs text-slate-500 font-medium">{label}</span>
  </div>
);
const TenantAttendanceForm = React.lazy(() => import('@/components/attendance/settings/TenantAttendanceForm'));
const KurikulumEvaluasiKinerjaTab = React.lazy(() => import('./kurikulum/tabs/KurikulumEvaluasiKinerjaTab'));
const RapatSosialisasiPanel = React.lazy(() =>
  import('@/components/management/compliance/RapatSosialisasiPanel').then((m) => ({ default: m.RapatSosialisasiPanel }))
);
const MonitoringKbmWidget = React.lazy(() =>
  import('@/components/dashboard/shared/MonitoringKbmWidget').then((m) => ({ default: m.MonitoringKbmWidget }))
);
const WhatsAppChatLogView = React.lazy(() =>
  import('@/components/notifications/chatlog/WhatsAppChatLogView').then((m) => ({ default: m.WhatsAppChatLogView }))
);

export interface KurikulumDashboardProps {
  user?: {
    id?: string;
    full_name?: string;
    [key: string]: unknown;
  };
}

export const KurikulumDashboard: React.FC<KurikulumDashboardProps> = ({ user }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab') as KurikulumTabId | null;
  const [kbmCommandCenterTeacherFilter, setKbmCommandCenterTeacherFilter] = useState<string>('ALL');

  const validTabs: KurikulumTabId[] = [
    'ringkasan',
    'analitik',
    'monitoring_kbm',
    'delegasi',
    'rekap_kbm',
    'backfill_guru',
    'progres_backfill',
    'perangkat',
    'supervisi',
    'evaluasi_kinerja',
    'sosialisasi',
    'cbt',
    'rapor',
    'pleno',
    'ekologi',
    'titimangsa_rapor',
    'kalender',
    'jam_kbm',
    'aturan_absensi',
    'struktur',
    'guru_mapel',
    'wali_kelas',
    'jadwal',
    'piket',
    'cetak',
    'denah_sekolah',
    'log_wa',
    'struktur_organisasi',
    'ppid',
    'kotak_saran',
    'pkks',
    'perencanaan',
    'berita_web',
    'proker_divisi',
  ];

  // Mobile Filter Collapsible State
  const [showMobileFilter, setShowMobileFilter] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('kurikulum');

  // Active Tab State
  const [activeTab, setActiveTab] = useState<KurikulumTabId>(() => {
    if (subtabParam && validTabs.includes(subtabParam)) {
      return subtabParam;
    }
    return 'ringkasan';
  });

  // Keep-Alive Cache: Catat tab yang pernah dibuka agar TIDAK DIHANCURKAN saat pindah tab (Instant 0ms Switch)
  const [visitedTabs, setVisitedTabs] = useState<Set<KurikulumTabId>>(() => new Set([activeTab]));

  useEffect(() => {
    if (subtabParam && validTabs.includes(subtabParam)) {
      setActiveTab((curr) => (curr !== subtabParam ? subtabParam : curr));
      setVisitedTabs((prev) => (prev.has(subtabParam) ? prev : new Set(prev).add(subtabParam)));
    } else if (!subtabParam) {
      setActiveTab('ringkasan');
      setVisitedTabs((prev) => (prev.has('ringkasan') ? prev : new Set(prev).add('ringkasan')));
    }
  }, [subtabParam]);

  const handleTabSelect = useCallback(
    (tabId: KurikulumTabId) => {
      setActiveTab(tabId);
      setVisitedTabs((prev) => (prev.has(tabId) ? prev : new Set(prev).add(tabId)));

      const currentSubtab = searchParams.get('subtab') || 'ringkasan';
      if (currentSubtab !== tabId) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            const parentTab = prev.get('tab') || 'kurikulum';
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

  // Academic Filter SSOT
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
  });

  const resolvedTahunPelajaranId = academicFilter.values.tahunPelajaranId;
  const resolvedSemesterId = academicFilter.values.semesterId;
  const semNama = academicFilter.selectedSemesterNama || academicFilter.activeSemester?.nama_semester?.replace(/\s*⭐\s*/g, '').trim() || '';
  const tpTahun = academicFilter.selectedTahunPelajaranNama || academicFilter.activeTpYear?.tahun || '';

  const { jenjang, kelompokOptions, tingkatList, teachingLoad } = useJenjang();
  const isVocational = useMemo(() => ['SMK', 'MAK'].includes(jenjang || ''), [jenjang]);
  const { can } = useCapabilities();
  const hasSupervisiAccess = can('curriculum.supervision.view.schedule');

  // Active Tab Scopes (Anti-Connection Storm: Hanya tembak query saat tab yang bersangkutan dibuka)
  const isBerandaActive = activeTab === 'ringkasan';
  const isGuruMapelActive = activeTab === 'guru_mapel';
  const isSupervisiActive = activeTab === 'supervisi';
  const isPerangkatActive = activeTab === 'perangkat';
  const isTvMode = useTvStore((s) => s.isTvMode);

  // Phase 5 Audit Check 3: Below-the-Fold Query Deferral agar initial LCP & TBT tidak terblokir
  const [isDeferredReady, setIsDeferredReady] = useState(false);
  useEffect(() => {
    const win = window as any;
    const handle = win.requestIdleCallback
      ? win.requestIdleCallback(() => setIsDeferredReady(true), { timeout: 400 })
      : setTimeout(() => setIsDeferredReady(true), 300);
    return () => {
      if (win.cancelIdleCallback && typeof handle === 'number') {
        win.cancelIdleCallback(handle);
      } else {
        clearTimeout(handle);
      }
    };
  }, []);

  // React Query Caching with Smart Tab-Scope Execution Guard
  const { data: guruR, isLoading: lGuru } = useQuery({
    queryKey: ['guru', 'all-dash-kuri'],
    queryFn: () => guruApi.getAll({ limit: 1000, jenis_ptk: 'PENDIDIK' }),
    enabled: isBerandaActive || isGuruMapelActive || isPerangkatActive,
    staleTime: 10 * 60 * 1000,
  });

  const { data: kelasR, isLoading: lKelas } = useQuery({
    queryKey: ['kelas', 'all-dash-kuri'],
    queryFn: () => kelasApi.getAll({ limit: 500, is_active: true } as Record<string, unknown>),
    enabled: isBerandaActive,
    staleTime: 10 * 60 * 1000,
  });

  const { data: mapelR, isLoading: lMapel } = useQuery({
    queryKey: ['mapel', 'all-dash-kuri'],
    queryFn: () => mapelApi.getAll({ limit: 500 }),
    enabled: isBerandaActive,
    staleTime: 10 * 60 * 1000,
  });

  const { data: strR, isLoading: lStr } = useQuery({
    queryKey: ['kurikulum', 'struktur-dash', resolvedTahunPelajaranId],
    queryFn: () => kurikulumApi.getStruktur({ tahun_pelajaran_id: resolvedTahunPelajaranId, limit: 500 }),
    enabled: isBerandaActive && !!resolvedTahunPelajaranId,
    staleTime: 5 * 60 * 1000,
  });

  const { data: supR, isLoading: lSup } = useQuery({
    queryKey: ['kurikulum', 'supervisi-dash', resolvedTahunPelajaranId, resolvedSemesterId],
    queryFn: () => kurikulumApi.getSupervisi({
      limit: 200,
      tahun_pelajaran_id: resolvedTahunPelajaranId,
      semester_id: resolvedSemesterId,
    }),
    enabled: ((isBerandaActive && isDeferredReady) || isSupervisiActive) && hasSupervisiAccess,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { data: jwR, isLoading: lJw } = useQuery({
    queryKey: ['attendance', 'jadwal-kbm-dash', resolvedSemesterId],
    queryFn: () => getJadwalKBM({ semester_id: resolvedSemesterId }),
    enabled: ((isBerandaActive && isDeferredReady) || isGuruMapelActive) && !!resolvedSemesterId,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { data: perangkatR, isLoading: lPerangkat } = useQuery({
    queryKey: ['kurikulum', 'perangkat-dash', resolvedTahunPelajaranId, resolvedSemesterId],
    queryFn: () =>
      kurikulumApi.getPerangkatAjar({
        tahun_pelajaran_id: resolvedTahunPelajaranId,
        semester_id: resolvedSemesterId,
      }),
    enabled: ((isBerandaActive && isDeferredReady) || isPerangkatActive) && !!resolvedTahunPelajaranId && !!resolvedSemesterId,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // Derived Stats
  const activeEducators = useMemo(() => {
    const raw = safeArr<{
      id: string;
      nama_guru: string;
      nip?: string;
      foto?: string | null;
      foto_url?: string | null;
      jenis_ptk?: string;
      User?: { is_active?: boolean; status?: string; foto?: string | null; foto_profil?: string | null };
    }>(guruR);

    return raw.filter((g) => {
      const ptk = (g.jenis_ptk || 'PENDIDIK').toUpperCase();
      const isPendidik = ptk === 'PENDIDIK' || ptk.includes('GURU');
      const u = g.User;
      const isUserActive = u
        ? u.is_active !== false &&
          u.status?.toUpperCase() !== 'INACTIVE' &&
          u.status?.toUpperCase() !== 'NONAKTIF' &&
          u.status?.toUpperCase() !== 'SUSPENDED'
        : true;
      return isPendidik && isUserActive;
    });
  }, [guruR]);

  const totalGuru = activeEducators.length;

  const activeClasses = useMemo(() => {
    const raw = safeArr<{
      id: string;
      nama_kelas: string;
      is_active?: boolean;
      status?: string;
    }>(kelasR);

    return raw.filter((k) => {
      const isActiveBool = k.is_active !== false;
      const statusText = (k.status || 'AKTIF').toUpperCase();
      return isActiveBool && (statusText === 'AKTIF' || statusText === 'ACTIVE');
    });
  }, [kelasR]);

  const totalKelas = activeClasses.length;
  const totalMapel = safeTotal(mapelR);

  const strRows = useMemo(() => {
    const raw = safeArr<RowItem>(strR);
    return raw.filter((r) => tingkatList.includes(Number(r.tingkat)));
  }, [strR, tingkatList]);

  const supRows = useMemo(() => safeArr<SupervisiRecentItem>(supR), [supR]);
  const distribusi = useMemo(
    () => buildDistribusi(strRows, kelompokOptions, isVocational),
    [strRows, kelompokOptions, isVocational]
  );
  const beban = useMemo(
    () => buildBeban(strRows, kelompokOptions, isVocational),
    [strRows, kelompokOptions, isVocational]
  );

  const teachersLoad = useMemo(() => {
    const teachers = activeEducators;
    const jadwalList = safeArr<{ guru_id?: string }>(jwR);
    if (teachers.length === 0) return [];

    const jwMap: Record<string, number> = {};
    for (const j of jadwalList) {
      if (j.guru_id) {
        jwMap[j.guru_id] = (jwMap[j.guru_id] || 0) + 1;
      }
    }

    return (teachers
      ?.map((t) => ({
        id: t.id,
        nama: t.nama_guru,
        nip: t.nip,
        jp: jwMap[t.id] || 0,
      })) || [])
      .sort((a, b) => b.jp - a.jp);
  }, [activeEducators, jwR]);

  const totalJpMinggu = useMemo(() => {
    return teachersLoad.reduce((acc, curr) => acc + curr.jp, 0);
  }, [teachersLoad]);

  const supSelesai = supRows.filter(
    (r) => r.status?.toUpperCase() === 'COMPLETED' || r.status?.toUpperCase() === 'SELESAI'
  ).length;
  const supTerjadwal = supRows.filter(
    (r) => r.status?.toUpperCase() === 'SCHEDULED' || r.status?.toUpperCase() === 'TERJADWAL'
  ).length;
  const supBelum = Math.max(0, supRows.length - supSelesai - supTerjadwal);
  const supPct = supRows.length > 0 ? Math.round((supSelesai / supRows.length) * 100) : 0;

  const pieData = [
    { name: 'Selesai', value: supSelesai, color: STATUS_COLORS.SELESAI },
    { name: 'Terjadwal', value: supTerjadwal, color: STATUS_COLORS.TERJADWAL },
    { name: 'Belum', value: supBelum, color: STATUS_COLORS.BELUM },
  ].filter((d) => d.value > 0);

  const recentSup: SupervisiRecentItem[] = [...supRows]
    .sort((a, b) => new Date(a.tanggal).getTime() - new Date(b.tanggal).getTime())
    .slice(0, 5);

  const conflicts = useMemo(() => {
    return detectConflicts(safeArr<JadwalEntry>(jwR)).slice(0, 15);
  }, [jwR]);

  const perangkatStats = useMemo(() => {
    const list = safeArr<{ status?: string; guru_id?: string }>(perangkatR);
    const total = list.length;
    const approved = list.filter((p) => p.status?.toUpperCase() === 'APPROVED').length;
    const rejected = list.filter((p) => p.status?.toUpperCase() === 'REJECTED').length;
    const pending = Math.max(0, total - approved - rejected);

    const uniqueApprovedTeachers = new Set(
      list.filter((p) => p.status?.toUpperCase() === 'APPROVED' && p.guru_id)?.map((p) => p.guru_id) || []
    );

    const teachersCount = activeEducators.length;
    const pctCompleteness =
      teachersCount > 0 ? Math.round((uniqueApprovedTeachers.size / teachersCount) * 100) : 0;

    return {
      total,
      approved,
      rejected,
      pending,
      pctCompleteness,
      uniqueApprovedTeachersCount: uniqueApprovedTeachers.size,
    };
  }, [perangkatR, activeEducators]);

  const recentPerangkat = useMemo((): PerangkatRecentItem[] => {
    return safeArr<PerangkatRecentItem>(perangkatR).slice(0, 5);
  }, [perangkatR]);

  const overloadCount = teachersLoad.filter((t) => t.jp > teachingLoad.maxJp).length;

  // Nav Tabs Definition (SSOT - 100% DRY)
  const navTabs: KurikulumNavTabItem[] = useMemo(
    () =>
      getKurikulumNavTabs({
        pendingPerangkat: perangkatStats.pending,
        overloadCount,
        conflicts: conflicts.length,
      }),
    [conflicts.length, overloadCount, perangkatStats.pending]
  );

  const kurikulumCategories = KURIKULUM_CATEGORIES;

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['guru'] }),
        queryClient.invalidateQueries({ queryKey: ['kelas'] }),
        queryClient.invalidateQueries({ queryKey: ['mapel'] }),
        queryClient.invalidateQueries({ queryKey: ['kurikulum'] }),
        queryClient.invalidateQueries({ queryKey: ['attendance', 'jadwal-kbm-dash'] }),
      ]);
      toast.success('Data kurikulum berhasil diperbarui');
    } catch {
      toast.error('Gagal memperbarui data');
    } finally {
      setIsRefreshing(false);
    }
  };

  const isInitialLoading = lGuru && lKelas && lMapel;

  const currentSubtabTitle = useMemo(() => {
    switch (activeTab) {
      case 'ringkasan': return 'Pusat Kendali';
      case 'analitik': return 'Analitik Kondisi Guru';
      case 'delegasi': return 'Delegasi Inval';
      case 'rekap_kbm': return 'Realisasi KBM';
      case 'backfill_guru': return 'Backfill Guru KBM';
      case 'progres_backfill': return 'Progres Backfill KBM';
      case 'perangkat': return 'Perangkat Ajar';
      case 'jadwal': return 'Jadwal Pelajaran';
      case 'plotting': return 'Plotting Guru';
      case 'atp': return 'Alur Tujuan (ATP)';
      case 'kosp': return 'Kurikulum Operasional';
      case 'struktur': return 'Struktur Modul';
      case 'supervisi': return 'Supervisi Guru';
      case 'evaluasi_kinerja': return 'Evaluasi Kinerja Guru';
      case 'sosialisasi': return 'Rapat Sekolah';
      case 'rekap': return 'Rekapitulasi KBM';
      case 'penilaian': return 'Buku Nilai & Rapor';
      case 'rapor': return 'Rapor & Penilaian';
      case 'pleno': return 'Sidang Pleno Kenaikan';
      case 'ekologi': return 'Pantau Rapor Ekologi';
      case 'kalender': return 'Kalender Akademik';
      case 'kokurikuler': return 'Kokurikuler (P5)';
      case 'pengumuman': return 'Pengumuman';
      case 'jam_kbm': return 'Jam Pelajaran';
      case 'ppid': return 'Usulkan Dokumen PPID';
      case 'kotak_saran': return 'Kotak Saran';
      case 'pkks': return 'Portofolio & Siklus PKKS';
      case 'perencanaan': return 'Perencanaan Sekolah (RKJM • RKT • RKAS)';
      case 'berita_web': return 'Berita Web Sekolah (Kurikulum)';
      case 'proker_divisi': return 'Program Kerja Bidang Kurikulum';
      case 'rekap_mapel': return 'Rekap Mapel';
      case 'settings': return 'Pengaturan';
      default: return 'Beranda';
    }
  }, [activeTab]);

  // Shell & sidebar langsung tampil instan (progressive hydration per kartu, zero full-page blocker)
  void isInitialLoading;
  void KurikulumDashboardSkeleton;

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* 1. Universal Topbar Terkunci Ramping (Murni Judul + Kembali) */}
      <UniversalEcosystemTopbar
        ecosystem="kurikulum"
        title={currentSubtabTitle}
        icon={BookOpen}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
        actions={
          <div className="flex items-center gap-2">
            <TvModeToggle className="!bg-white/15 hover:!bg-white/25 !border-white/25 !text-white" />
            <button
              type="button"
              onClick={() => setShowMobileFilter((prev) => !prev)}
              className={cn(
                'lg:hidden w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0',
                showMobileFilter
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'bg-white/15 hover:bg-white/25 text-white ring-1 ring-white/25 backdrop-blur-xs'
              )}
              title="Atur Periode Akademik"
              aria-label="Atur Periode Akademik"
            >
              <SlidersHorizontal size={14} />
            </button>
          </div>
        }
      />

      {/* Kurikulum Fullscreen TV Mode Overlay (Lazy-loaded hanya saat Mode TV aktif) */}
      {isTvMode && (
        <Suspense fallback={null}>
          <KurikulumTvModeLayout
            tpTahun={tpTahun}
            semNama={semNama}
            tahunPelajaranId={resolvedTahunPelajaranId}
            semesterId={resolvedSemesterId}
            totalGuru={totalGuru}
            totalKelas={totalKelas}
            totalMapel={totalMapel}
            totalJpMinggu={totalJpMinggu}
            distribusi={distribusi}
            teachersLoad={teachersLoad}
            conflicts={conflicts}
            perangkatStats={perangkatStats}
            recentPerangkat={recentPerangkat}
            supRows={supRows}
            supPct={supPct}
            pieData={pieData}
            recentSup={recentSup}
            onRefresh={handleRefresh}
          />
        </Suspense>
      )}

      {/* Standalone Collapsible Mobile Filter Toolbar (Terpisah secara mandiri) */}
      {showMobileFilter && (
        <div className="lg:hidden p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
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
        title="Dashboard Kurikulum"
        subtitle={`${tpTahun ? `TP ${tpTahun}` : 'Aktif'} • ${semNama}`}
        roleBadge="KURIKULUM"
        scope="kurikulum"
        roleIcon={BookOpen}
        tabs={navTabs}
        activeTab={activeTab}
        onSelectTab={(tabId) => handleTabSelect(tabId as KurikulumTabId)}
        categories={kurikulumCategories}
      />

      {/* 2. Desktop 2-Column Layout (>= lg: Left Sidebar Controls + Wide Main Content Canvas) */}
      <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
        {/* Left Column: Sidebar Controls (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
        <aside className="hidden lg:block self-start space-y-3 pb-12">
          {/* Identitas Kurikulum Ringkas & Minimalis (Ecosystem Banner Accent) */}
          <div className={cn("p-3.5 rounded-2xl text-white shadow-xs space-y-2.5 border relative overflow-hidden", getEcosystemTokens('kurikulum').heroBorder)} style={{ background: getEcosystemTokens('kurikulum').heroBg }}>
            <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
            <div className="flex items-center gap-3 relative z-10">
              <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs border border-white/30 text-white flex items-center justify-center font-black text-xs tracking-wider shrink-0 overflow-hidden shadow-xs">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-100/90 block leading-tight drop-shadow-2xs">
                  Bidang Akademik
                </span>
                <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase drop-shadow-2xs">
                  Kurikulum
                </h2>
              </div>
            </div>

            {/* Badge Info Periode */}
            <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[11px] text-white/90 relative z-10">
              <span className="font-medium text-emerald-100/80">Periode Aktif</span>
              <span className="font-bold text-white text-[10px] bg-white/20 backdrop-blur-xs border border-white/25 px-2 py-0.5 rounded-md truncate max-w-[120px]">
                {tpTahun ? `TP ${tpTahun}` : 'Aktif'}
              </span>
            </div>

            {/* Tombol Mode TV Kurikulum (Desktop) */}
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

          {/* Academic Filter Toolbar (Sidebar Variant SSOT) */}
          <AcademicFilterToolbar
            {...academicFilter.toolbarProps}
            variant="sidebar"
          />

          {/* Navigasi Menu Vertikal Sidebar tersegmentasi 5 Fokus Kerja (Pola Kaprog) */}
          <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2.5">
            {kurikulumCategories?.map((cat, idx) => {
              const catTabs = navTabs.filter((t) => t.category === cat.id);
              if (catTabs.length === 0) return null;
              const CatIcon = cat.icon;

              const badgeStyleMap: Record<string, { titleColor: string; pillBg: string }> = {
                kbm: { titleColor: 'text-amber-600 dark:text-amber-400', pillBg: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300' },
                mutu: { titleColor: 'text-teal-600 dark:text-teal-400', pillBg: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300' },
                asesmen_rapor: { titleColor: 'text-purple-600 dark:text-purple-400', pillBg: 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300' },
                plotting: { titleColor: 'text-blue-600 dark:text-blue-400', pillBg: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300' },
                tata_kelola: { titleColor: 'text-emerald-600 dark:text-emerald-400', pillBg: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' },
              };
              const style = badgeStyleMap[cat.id] || badgeStyleMap.kbm;

              return (
                <React.Fragment key={cat.id}>
                  {idx > 0 && <div className="border-t border-slate-100 dark:border-slate-800/80 mx-1.5" />}
                  <div className="space-y-0.5">
                    <div className="px-2.5 pt-1 pb-1 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      <span className={cn('flex items-center gap-1.5 truncate', style.titleColor)}>
                        <CatIcon className="w-3 h-3 shrink-0" />
                        <span className="truncate">{cat.label}</span>
                      </span>
                      <span className={cn('text-[9px] px-1.5 py-0.2 rounded font-bold shrink-0', style.pillBg)}>
                        {catTabs.length}
                      </span>
                    </div>
                    {catTabs?.map((tab) => {
                      const Icon = tab.icon;
                      const isActive = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => handleTabSelect(tab.id)}
                          className={cn(
                            'w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left',
                            isActive
                              ? `${getEcosystemTokens('kurikulum').activeButton} shadow-xs font-bold`
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate">{tab.label}</span>
                          </div>
                          {tab.badge !== undefined && (
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full text-[10px] font-bold min-w-5 text-center transition-colors shrink-0',
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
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

        {/* Right Column: Main Content Canvas */}
        <main className="min-w-0 space-y-4">
          {/* TAB 1: RINGKASAN / BERANDA */}
          {visitedTabs.has('ringkasan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ringkasan'}
              className={cn('w-full min-w-0', activeTab === 'ringkasan' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Analitik Beranda Kurikulum..." />}>
              <KurikulumBerandaTab
                semNama={semNama}
                tpTahun={tpTahun}
                tahunPelajaranId={resolvedTahunPelajaranId}
                semesterId={resolvedSemesterId}
                totalGuru={totalGuru}
                totalKelas={totalKelas}
                totalMapel={totalMapel}
                totalJpMinggu={totalJpMinggu}
                distribusi={distribusi}
                beban={beban}
                teachersLoad={teachersLoad}
                conflicts={conflicts}
                perangkatStats={perangkatStats}
                recentPerangkat={recentPerangkat}
                supRows={supRows}
                supPct={supPct}
                pieData={pieData}
                recentSup={recentSup}
                loading={lStr || lSup || lPerangkat}
                onTabSelect={handleTabSelect}
                onOpenCommandCenter={(preset) => {
                  if (preset?.teacherStatusFilter) {
                    setKbmCommandCenterTeacherFilter(preset.teacherStatusFilter);
                  } else {
                    setKbmCommandCenterTeacherFilter('ALL');
                  }
                  handleTabSelect('monitoring_kbm');
                }}
                onOpenTvMode={() => {
                  if (document.documentElement.requestFullscreen) {
                    document.documentElement.requestFullscreen().catch(() => {});
                  }
                  useTvStore.getState().setTvMode(true);
                }}
              />
              </Suspense>
            </div>
          )}

          {/* TAB 1B: LIVE KBM COMMAND CENTER */}
          {visitedTabs.has('monitoring_kbm') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'monitoring_kbm'}
              className={cn('w-full min-w-0', activeTab === 'monitoring_kbm' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Live KBM Command Center..." />}>
                <MonitoringKbmWidget
                  isExecutive={false}
                  defaultTeacherFilter={kbmCommandCenterTeacherFilter}
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  semesterId={resolvedSemesterId}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 1C: LOG & STATUS PESAN WA */}
          {visitedTabs.has('log_wa') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'log_wa'}
              className={cn('w-full min-w-0', activeTab === 'log_wa' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Log & Status Pesan WhatsApp..." />}>
                <WhatsAppChatLogView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {/* TAB 2: JADWAL KBM */}
          {visitedTabs.has('jadwal') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'jadwal'}
              className={cn('w-full min-w-0', activeTab === 'jadwal' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Jadwal Pelajaran Mingguan..." />}>
                <KurikulumJadwalTab
                  semesterId={resolvedSemesterId}
                  tahunPelajaranId={resolvedTahunPelajaranId}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 3: PLOTTING GURU & MAPEL */}
          {visitedTabs.has('guru_mapel') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'guru_mapel'}
              className={cn('w-full min-w-0', activeTab === 'guru_mapel' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Plotting Guru & Mata Pelajaran..." />}>
                <KurikulumGuruMapelTab
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  teachersLoad={teachersLoad}
                  loading={lGuru || lJw}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 4: STRUKTUR KURIKULUM */}
          {visitedTabs.has('struktur') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'struktur'}
              className={cn('w-full min-w-0', activeTab === 'struktur' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Struktur Kurikulum..." />}>
                <KurikulumStrukturTab
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  strRows={strRows}
                  kelompokOptions={kelompokOptions}
                  isVocational={isVocational}
                  loading={lStr}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 5: JADWAL PIKET */}
          {visitedTabs.has('piket') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'piket'}
              className={cn('w-full min-w-0', activeTab === 'piket' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Jadwal Piket Guru..." />}>
                <KurikulumPiketTab
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  semesterId={resolvedSemesterId}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 6: PERANGKAT AJAR */}
          {visitedTabs.has('perangkat') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'perangkat'}
              className={cn('w-full min-w-0', activeTab === 'perangkat' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Perangkat Ajar Kurikulum..." />}>
                <KurikulumPerangkatTab
                  perangkatStats={perangkatStats}
                  activeEducators={activeEducators}
                  perangkatList={safeArr(perangkatR)}
                  loading={lPerangkat || lGuru}
                  currentTargetTpId={resolvedTahunPelajaranId}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 7: SUPERVISI */}
          {visitedTabs.has('supervisi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'supervisi'}
              className={cn('w-full min-w-0', activeTab === 'supervisi' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Meja Supervisi Akademik..." />}>
                <KurikulumSupervisiTab
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  semesterId={resolvedSemesterId}
                  supRows={supRows}
                  supPct={supPct}
                  loading={lSup}
                />
              </Suspense>
            </div>
          )}

          {/* TAB EVALUASI KINERJA (UNIVERSAL ROLE-READY MODAL) */}
          {visitedTabs.has('evaluasi_kinerja') && (
            <div
              key="tab-evaluasi-kinerja"
              role="tabpanel"
              aria-hidden={activeTab !== 'evaluasi_kinerja'}
              className={cn('w-full min-w-0', activeTab === 'evaluasi_kinerja' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Evaluasi Kinerja Guru...</span>
                  </div>
                }
              >
                <KurikulumEvaluasiKinerjaTab
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  semesterId={resolvedSemesterId}
                />
              </Suspense>
            </div>
          )}

          {/* TAB RAPAT SOSIALISASI PLATFORM */}
          {visitedTabs.has('sosialisasi') && (
            <div
              key="tab-sosialisasi"
              role="tabpanel"
              aria-hidden={activeTab !== 'sosialisasi'}
              className={cn('w-full min-w-0', activeTab === 'sosialisasi' ? 'block' : 'hidden')}
            >
              <Suspense
                fallback={
                  <div className="py-20 flex flex-col items-center justify-center gap-3">
                    <Loader size="md" />
                    <span className="text-xs text-slate-500 font-medium">Memuat Rapat Sekolah...</span>
                  </div>
                }
              >
                <RapatSosialisasiPanel />
              </Suspense>
            </div>
          )}

          {/* TAB CBT & ASESMEN UJIAN */}
          {visitedTabs.has('cbt') && (
            <div
              key="tab-cbt"
              role="tabpanel"
              aria-hidden={activeTab !== 'cbt'}
              className={cn('w-full min-w-0', activeTab === 'cbt' ? 'block' : 'hidden')}
            >
              <KurikulumCbtTab />
            </div>
          )}

          {/* TAB 8: RAPOR */}
          {visitedTabs.has('rapor') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'rapor'}
              className={cn('w-full min-w-0', activeTab === 'rapor' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Pengaturan Rapor..." />}>
                <KurikulumRaporTab />
              </Suspense>
            </div>
          )}

          {/* TAB 8A: SIDANG PLENO KENAIKAN KELAS */}
          {visitedTabs.has('pleno') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'pleno'}
              className={cn('w-full min-w-0', activeTab === 'pleno' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Sidang Pleno Kenaikan Kelas..." />}>
                <AcademicPlenoView
                  hideLayout={true}
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  semesterId={resolvedSemesterId}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 8B: PANTAU RAPOR EKOLOGI */}
          {visitedTabs.has('ekologi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ekologi'}
              className={cn('w-full min-w-0', activeTab === 'ekologi' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Rapor Ekologi..." />}>
                <EkologiMonitoringView hideLayout roleMode="kurikulum" readOnly defaultSubTab="rekap" />
              </Suspense>
            </div>
          )}

          {/* TAB: ANALITIK KONDISI GURU (HOLISTIK) */}
          {visitedTabs.has('analitik') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'analitik'}
              className={cn('w-full min-w-0', activeTab === 'analitik' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Analitik Kondisi Guru..." />}>
                <TeacherHolisticAnalyticsView defaultScope="1M" />
              </Suspense>
            </div>
          )}

          {/* TAB REKAP REALISASI KBM */}
          {visitedTabs.has('rekap_kbm') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'rekap_kbm'}
              className={cn('w-full min-w-0', activeTab === 'rekap_kbm' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Rekapitulasi Realisasi KBM..." />}>
                <KurikulumRekapKbmTab
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  semesterId={resolvedSemesterId}
                />
              </Suspense>
            </div>
          )}

          {/* TAB BACKFILL KEHADIRAN GURU KBM */}
          {visitedTabs.has('backfill_guru') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'backfill_guru'}
              className={cn('w-full min-w-0', activeTab === 'backfill_guru' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Backfill Kehadiran Guru KBM..." />}>
                <KbmGuruExceptionBackfillModal
                  isOpen={activeTab === 'backfill_guru'}
                  embedded={true}
                  onClose={() => {}}
                />
              </Suspense>
            </div>
          )}

          {/* TAB MONITORING PROGRES BACKFILL KBM GURU (1 SEMESTER) */}
          {visitedTabs.has('progres_backfill') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'progres_backfill'}
              className={cn('w-full min-w-0', activeTab === 'progres_backfill' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Progres Backfill KBM Guru..." />}>
                <KbmBackfillProgressView
                  onOpenGuruBackfill={() => handleTabSelect('backfill_guru')}
                />
              </Suspense>
            </div>
          )}

          {/* TAB PENUGASAN WALI KELAS */}
          {visitedTabs.has('wali_kelas') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'wali_kelas'}
              className={cn('w-full min-w-0', activeTab === 'wali_kelas' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Penugasan Wali Kelas..." />}>
                <KurikulumWaliKelasTab
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  onTahunPelajaranChange={academicFilter.setTahunPelajaranId}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 9: DELEGASI & GURU INVAL */}
          {visitedTabs.has('delegasi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'delegasi'}
              className={cn('w-full min-w-0', activeTab === 'delegasi' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Delegasi Guru Inval..." />}>
                <KurikulumDelegasiTab
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  semesterId={resolvedSemesterId}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 10: KALENDER AKADEMIK */}
          {visitedTabs.has('kalender') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kalender'}
              className={cn('w-full min-w-0', activeTab === 'kalender' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Kalender Akademik..." />}>
                <KurikulumKalenderTab
                  tahunPelajaranId={resolvedTahunPelajaranId}
                  tahunPelajaranNama={tpTahun}
                />
              </Suspense>
            </div>
          )}

          {/* TAB 11: JAM KBM & SHIFT */}
          {visitedTabs.has('jam_kbm') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'jam_kbm'}
              className={cn('w-full min-w-0', activeTab === 'jam_kbm' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Master Jam KBM & Shift..." />}>
                <KurikulumJamKbmTab />
              </Suspense>
            </div>
          )}

          {/* TAB: ATURAN JAM & PRESENSI SEKOLAH (SUBTAB KHUSUS) */}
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

          {/* TAB TITIMANGSA RAPOR */}
          {visitedTabs.has('titimangsa_rapor') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'titimangsa_rapor'}
              className={cn('w-full min-w-0', activeTab === 'titimangsa_rapor' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Setting Rapor..." />}>
                <KurikulumTitimangsaRaporTab />
              </Suspense>
            </div>
          )}

          {/* TAB 12: CETAK BERKAS KURIKULUM */}
          {visitedTabs.has('cetak') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'cetak'}
              className={cn('w-full min-w-0', activeTab === 'cetak' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Cetak Berkas Kurikulum..." />}>
                <KurikulumCetakTab />
              </Suspense>
            </div>
          )}

          {/* TAB: STRUKTUR ORGANISASI KURIKULUM */}
          {visitedTabs.has('struktur_organisasi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'struktur_organisasi'}
              className={cn('w-full min-w-0', activeTab === 'struktur_organisasi' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Struktur Organisasi Kurikulum..." />}>
                <DivisiStrukturOrganisasiView
                  divisionCode="KURIKULUM"
                  divisionTitle="Struktur Organisasi Kurikulum"
                  hideLayout={true}
                />
              </Suspense>
            </div>
          )}

          {/* TAB: DENAH SEKOLAH & PEMBAGIAN RAPOR */}
          {visitedTabs.has('denah_sekolah') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'denah_sekolah'}
              className={cn('w-full min-w-0', activeTab === 'denah_sekolah' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Denah Sekolah & Pembagian Rapor..." />}>
                <DenahSpasialView hideLayout={true} readOnly={false} />
              </Suspense>
            </div>
          )}

          {/* TAB: USULKAN DOKUMEN KE PPID */}
          {visitedTabs.has('ppid') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ppid'}
              className={cn('w-full min-w-0', activeTab === 'ppid' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Usulan PPID..." />}>
                <PpidManagementView roleContext="KURIKULUM" mode="proposer" />
              </Suspense>
            </div>
          )}

          {/* TAB: PENGELOLA BERITA WEB SEKOLAH (DIVISI KURIKULUM) */}
          {visitedTabs.has('berita_web') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'berita_web'}
              className={cn('w-full min-w-0', activeTab === 'berita_web' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Berita Web Sekolah..." />}>
                <WebSekolahBeritaView divisionScope="KURIKULUM" hideLayout={true} />
              </Suspense>
            </div>
          )}

          {/* TAB: PROGRAM KERJA BIDANG KURIKULUM */}
          {visitedTabs.has('proker_divisi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'proker_divisi'}
              className={cn('w-full min-w-0', activeTab === 'proker_divisi' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Program Kerja..." />}>
                <ProkerDivisiView
                  divisionScope="KURIKULUM"
                  tahunPelajaranId={resolvedTahunPelajaranId || undefined}
                  hideLayout={true}
                />
              </Suspense>
            </div>
          )}

          {/* TAB: KOTAK SARAN DIGITAL (DISPOSISI KURIKULUM) */}
          {visitedTabs.has('kotak_saran') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kotak_saran'}
              className={cn('w-full min-w-0', activeTab === 'kotak_saran' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Kotak Saran..." />}>
                <KotakSaranView hideLayout defaultMode="kelola" defaultUnitFilter={['KURIKULUM']} />
              </Suspense>
            </div>
          )}

          {/* TAB: PORTOFOLIO & SIKLUS PKKS */}
          {visitedTabs.has('pkks') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'pkks'}
              className={cn('w-full min-w-0', activeTab === 'pkks' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat Portofolio PKKS..." />}>
                <PkksPortfolioView
                  hideLayout
                  tahunPelajaranId={resolvedTahunPelajaranId || undefined}
                  semesterId={resolvedSemesterId || undefined}
                />
              </Suspense>
            </div>
          )}

          {/* TAB: PERENCANAAN SEKOLAH (RKJM, RKT & RKAS) */}
          {visitedTabs.has('perencanaan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'perencanaan'}
              className={cn('w-full min-w-0', activeTab === 'perencanaan' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<TabFallback label="Memuat RKJM / RKT / RKAS..." />}>
                <PerencanaanSekolahView
                  hideLayout
                  tahunPelajaranId={resolvedTahunPelajaranId || undefined}
                />
              </Suspense>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
