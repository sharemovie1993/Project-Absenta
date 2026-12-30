import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { 
  LayoutDashboard,
  ArrowLeft,
  Users, 
  CalendarCheck, 
  BookOpen, 
  FileCheck2, 
  ShieldAlert, 
  Award, 
  FileSpreadsheet,
  GraduationCap,
  Printer,
  SlidersHorizontal,
  Shield,
  Radio,
} from 'lucide-react';
import { raporApi } from '@/api/rapor.api';
import {
  getDapodikStagingMeta,
  getDapodikStudentComparison,
  DEFAULT_DAPODIK_COMPARE_OPTIONS,
} from '@/api/dapodik.api';
import { isClassEquivalent } from '@/utils/dapodik/dapodikClassUtils';
import { WalasDashboardSkeleton } from './walikelas/WalasDashboardSkeleton';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { useWalasDashboardData } from './walikelas/useWalasDashboardData';
import type { WaliKelasTabId } from './walikelas/types';
import { WalasBerandaTab, type WalasSubjectProgressSummary } from './walikelas/tabs/WalasBerandaTab';
import { WalasSiswaTab } from './walikelas/tabs/WalasSiswaTab';
import { WalasCekDapodikTab } from './walikelas/tabs/WalasCekDapodikTab';
import { WalasStrukturTab } from './walikelas/tabs/WalasStrukturTab';
import { WalasPresensiTab } from './walikelas/tabs/WalasPresensiTab';
import { WalasDeteksiDiniTab } from './walikelas/tabs/WalasDeteksiDiniTab';
import { TeacherRadarRemedialSubTab } from '@/components/dashboard/staff/beranda/TeacherRadarRemedialSubTab';
import { WalasJurnalTab } from './walikelas/tabs/WalasJurnalTab';
import { WalasIzinTab } from './walikelas/tabs/WalasIzinTab';
import { WalasDisiplinTab } from './walikelas/tabs/WalasDisiplinTab';
import { WalasPrestasiTab } from './walikelas/tabs/WalasPrestasiTab';
const KaihMonitoringView = React.lazy(() =>
  import('@/components/kesiswaan/kaih/KaihMonitoringView').then((m) => ({ default: m.KaihMonitoringView }))
);
const EkologiMonitoringView = React.lazy(() =>
  import('@/components/kesiswaan/ekologi/EkologiMonitoringView').then((m) => ({ default: m.EkologiMonitoringView }))
);
import { WalasCetakRaporTab } from './walikelas/tabs/WalasCetakRaporTab';
import { 
  UniversalMobileSubtabSidebar, 
  useMobileSubtabSidebar,
  UniversalEcosystemTopbar,
} from './common';
import {
  WALAS_CATEGORIES,
  getWalasNavTabs,
} from './walikelas/walasNavigation.config';
import { cn } from '@/lib/utils';

const SessionManagerModule = React.lazy(() =>
  import('@/pages/attendance/ops/components/SessionManagerModule').then((m) => ({ default: m.SessionManagerModule }))
);
const StudentHolisticAnalyticsView = React.lazy(() =>
  import('@/components/dashboard/analytics/StudentHolisticAnalyticsView').then((m) => ({
    default: m.StudentHolisticAnalyticsView,
  }))
);
const DenahSpasialView = React.lazy(() =>
  import('@/components/spasial/DenahSpasialView').then((m) => ({
    default: m.DenahSpasialView,
  }))
);
const ProkerDivisiView = React.lazy(() =>
  import('@/components/proker/ProkerDivisiView').then((m) => ({
    default: m.ProkerDivisiView,
  }))
);

export interface WaliKelasDashboardProps {
  waliKelasNama?: string;
  kelasId?: string;
  user?: {
    id?: string;
    full_name?: string;
    [key: string]: unknown;
  };
}

export const WaliKelasDashboard: React.FC<WaliKelasDashboardProps> = ({
  waliKelasNama: initialKelasNama,
  kelasId: initialKelasId,
  user,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const subtabParam = searchParams.get('subtab') as WaliKelasTabId | null;

  const validTabs: WaliKelasTabId[] = [
    'ringkasan', 'analitik', 'siswa', 'cek-dapodik', 'struktur', 'presensi', 'kegiatan', 'deteksi', 'ketuntasan', 'jurnal', 'izin', 'disiplin', 'prestasi', 'kaih', 'ekologi', 'rapor', 'denah', 'proker_divisi'
  ];

  // Mobile Filter Collapsible State
  const [showMobileFilter, setShowMobileFilter] = useState(false);
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('walas');

  // Active Tab State
  const [activeTab, setActiveTab] = useState<WaliKelasTabId>(() => {
    if (subtabParam && validTabs.includes(subtabParam)) {
      return subtabParam;
    }
    return 'ringkasan';
  });

  // Keep-Alive Cache: Catat tab yang pernah dibuka agar TIDAK DIHANCURKAN saat pindah tab (Instant 0ms Switch)
  const [visitedTabs, setVisitedTabs] = useState<Set<WaliKelasTabId>>(() => new Set([activeTab]));

  useEffect(() => {
    if (subtabParam && validTabs.includes(subtabParam)) {
      setActiveTab((curr) => {
        if (curr !== subtabParam) return subtabParam;
        return curr;
      });
      setVisitedTabs((prev) => (prev.has(subtabParam) ? prev : new Set(prev).add(subtabParam)));
    } else if (!subtabParam) {
      setActiveTab('ringkasan');
      setVisitedTabs((prev) => (prev.has('ringkasan') ? prev : new Set(prev).add('ringkasan')));
    }
  }, [subtabParam]);

  const handleTabSelect = useCallback((tabId: WaliKelasTabId) => {
    setActiveTab(tabId);
    setVisitedTabs((prev) => (prev.has(tabId) ? prev : new Set(prev).add(tabId)));

    const currentSubtab = searchParams.get('subtab') || 'ringkasan';
    if (currentSubtab !== tabId) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        const parentTab = prev.get('tab') || 'binaan';
        next.set('tab', parentTab);
        if (tabId === 'ringkasan') {
          next.delete('subtab');
        } else {
          next.set('subtab', tabId);
        }
        return next;
      }, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Konteks Akademik Standard Platform (useAcademicFilter SSOT)
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
  });

  const [selectedKelasId, setSelectedKelasId] = useState<string | undefined>(initialKelasId);

  // Sync initial props
  useEffect(() => {
    if (initialKelasId && !selectedKelasId) {
      setSelectedKelasId(initialKelasId);
    }
  }, [initialKelasId, selectedKelasId]);

  // SSOT Walas Data Query terintegrasi dengan filter akademik
  const { 
    data: walasData, 
    isLoading, 
    isFetching 
  } = useWalasDashboardData({
    targetKelasId: selectedKelasId,
    tahunPelajaranId: academicFilter.values.tahunPelajaranId,
    semesterId: academicFilter.values.semesterId,
    enabled: true,
  });

  // Effective Class Info
  const activeKelasId = selectedKelasId || walasData?.kelasInfo?.id;
  const activeKelasNama = walasData?.kelasInfo?.nama_kelas || initialKelasNama || 'KELAS BINAAN';
  const kelasList = walasData?.kelas_binaan_list || [];
  const effectiveTpId = academicFilter.values.tahunPelajaranId || walasData?.academicContext?.selectedTahunPelajaranId;
  const effectiveSemId = academicFilter.values.semesterId || walasData?.academicContext?.selectedSemesterId;

  // Query Radar Ketuntasan Nilai Rombel Walas (Khusus Counter Siswa Perlu Remedial)
  const { data: radarWalasRes } = useQuery({
    queryKey: ['rapor-radar-remedial-badge-walas', activeKelasId, effectiveTpId, effectiveSemId],
    queryFn: () => raporApi.getRadarRemedial({
      kelas_id: activeKelasId,
      role_mode: 'walas',
      tahun_pelajaran_id: effectiveTpId,
      semester_id: effectiveSemId,
      kkm: 70,
    }).catch(() => ({ success: true, data: null })),
    enabled: Boolean(activeKelasId),
    staleTime: 60 * 1000,
  });

  const walasPerluRemedialCount = radarWalasRes?.data?.stats?.total_perlu_remedial || 0;
  const walasBelumDinilaiCount = radarWalasRes?.data?.stats?.total_belum_dinilai || 0;

  // Query Kelengkapan Input Nilai Mapel Rombel (Deteksi Mapel Kosong / Belum Input)
  const { data: subjectProgressRes, isLoading: isSubjectProgressLoading } = useQuery({
    queryKey: ['rapor-class-subject-progress-walas', activeKelasId, effectiveTpId, effectiveSemId],
    queryFn: () =>
      raporApi
        .getClassSubjectProgress(activeKelasId!, {
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
        })
        .catch(() => ({ success: true, data: null })),
    enabled: Boolean(activeKelasId),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const walasSubjectProgress = useMemo<WalasSubjectProgressSummary | null>(() => {
    const raw = subjectProgressRes?.data;
    if (!raw) return null;
    const subjects: Array<{ nama_mapel?: string; status?: string }> = Array.isArray(raw.subjects) ? raw.subjects : [];
    return {
      totalMapel: Number(raw.total_mapel) || 0,
      mapelCompleted: Number(raw.mapel_completed) || 0,
      mapelPartial: Number(raw.mapel_partial) || 0,
      mapelEmpty: Number(raw.mapel_empty) || 0,
      percentage: Number(raw.percentage) || 0,
      emptyMapelNames: subjects
        .filter((s) => s.status === 'empty' && s.nama_mapel)
        .map((s) => s.nama_mapel as string),
      partialMapelNames: subjects
        .filter((s) => s.status === 'partial' && s.nama_mapel)
        .map((s) => s.nama_mapel as string),
    };
  }, [subjectProgressRes]);

  // Query Cek Dapodik Staging & Jumlah Siswa dengan Data Berbeda (MISMATCH) di Kelas Binaan
  const hasActiveKelasName = Boolean(activeKelasId && activeKelasNama && activeKelasNama !== 'KELAS BINAAN');
  const { data: dapodikStagingMetaRes } = useQuery({
    queryKey: ['dapodik-staging-meta'],
    queryFn: () => getDapodikStagingMeta().catch(() => ({ success: false, data: null as any })),
    enabled: hasActiveKelasName,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { data: dapodikComparisonRes } = useQuery({
    queryKey: ['dapodik-student-comparison', DEFAULT_DAPODIK_COMPARE_OPTIONS, 'STAGING'],
    queryFn: () =>
      getDapodikStudentComparison(DEFAULT_DAPODIK_COMPARE_OPTIONS, false, 'STAGING').catch(() => ({
        success: false,
        data: null as any,
      })),
    enabled: Boolean(
      hasActiveKelasName &&
      dapodikStagingMetaRes?.data?.exists &&
      dapodikStagingMetaRes.data.totalStudents > 0
    ),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const walasDapodikMismatchCount = useMemo(() => {
    const rawStudents = dapodikComparisonRes?.data?.students;
    if (!Array.isArray(rawStudents) || !hasActiveKelasName) {
      return 0;
    }
    return rawStudents.reduce((count, s) => {
      const absKelas =
        s.absentaRaw?.SiswaAkademik?.[0]?.kelas?.nama_kelas ||
        (s.absentaRaw as any)?.Kelas?.nama_kelas;
      const dapRombel = s.dapodikRaw?.nama_rombel || s.dapodikRaw?.rombel;
      const sRombel = s.rombel;
      const inClass =
        isClassEquivalent(absKelas, activeKelasNama) ||
        isClassEquivalent(dapRombel, activeKelasNama) ||
        isClassEquivalent(sRombel, activeKelasNama);
      return inClass && s.status === 'MISMATCH' ? count + 1 : count;
    }, 0);
  }, [dapodikComparisonRes, hasActiveKelasName, activeKelasNama]);

  // Tab Definitions with dynamic badges matching Kaprog's nav tabs (SSOT Kanonikal - 100% DRY)
  const navTabs = useMemo(() => {
    // 1. Data Siswa: total siswa di rombel
    const totalSiswa = walasData?.kelasInfo?.totalSiswa || (walasData?.kelasInfo as any)?.total_siswa || 0;

    // 2. Presensi: Siswa tidak hadir hari ini atau early warning alert at-risk
    const alfa = walasData?.kehadiranStats?.alfa ?? 0;
    const sakit = walasData?.kehadiranStats?.sakit ?? 0;
    const izin = walasData?.kehadiranStats?.izin ?? 0;
    const terlambat = walasData?.kehadiranStats?.terlambat ?? 0;
    const tidakHadirToday = alfa + sakit + izin + terlambat;
    const atRiskCount = walasData?.earlyWarningAlerts?.length ?? 0;

    // 3. Jurnal Walas: total jurnal walas tercatat
    const totalJurnal = walasData?.totalJurnalWalasTercatat || (walasData as any)?.jurnalCount || 0;

    // 4. Persetujuan Izin: izin pending
    const pendingIzin = (walasData as any)?.izinPendingCount ?? (walasData as any)?.permohonanIzinSummary?.pending ?? 0;

    // 5. Pelanggaran Siswa: total pelanggaran siswa rombel periode ini
    const totalPelanggaran = (walasData as any)?.totalPelanggaranPeriodeIni ?? (walasData as any)?.pelanggaranSummary?.totalCases ?? 0;

    // 6. Prestasi Siswa: total prestasi siswa rombel periode ini
    const totalPrestasi = (walasData as any)?.totalPrestasiPeriodeIni ?? (walasData as any)?.prestasiCount ?? 0;

    return getWalasNavTabs({
      totalSiswa,
      tidakHadirToday,
      atRiskCount,
      remedialCount: walasPerluRemedialCount,
      dapodikMismatchCount: walasDapodikMismatchCount,
      totalJurnal,
      pendingIzin,
      totalPelanggaran,
      totalPrestasi,
    });
  }, [walasData, walasPerluRemedialCount, walasDapodikMismatchCount]);

  const handleClassChange = (newKelasId: string) => {
    setSelectedKelasId(newKelasId);
  };

  const currentSubtabTitle = useMemo(() => {
    switch (activeTab) {
      case 'ringkasan': return 'Ringkasan Rombel';
      case 'analitik': return 'Analitik Kelas Binaan';
      case 'siswa': return 'Data Siswa';
      case 'cek-dapodik': return 'Cek Dapodik';
      case 'struktur': return 'Struktur Kelas';
      case 'presensi': return 'Rekap';
      case 'deteksi': return 'Deteksi Kerawanan';
      case 'ketuntasan': return 'Ketuntasan Belajar';
      case 'jurnal': return 'Jurnal KBM';
      case 'izin': return 'Verifikasi Izin';
      case 'disiplin': return 'Kedisiplinan';
      case 'prestasi': return 'Prestasi Siswa';
      case 'kaih': return '7 Kebiasaan (KAIH)';
      case 'ekologi': return 'Ekologi & Adiwiyata';
      case 'rekap': return 'Rekap Absensi';
      case 'rapor': return 'Rapor & Leger';
      default: return 'Kelas Binaan';
    }
  }, [activeTab]);

  return (
    <div className="w-full max-w-full min-w-0 space-y-5 pb-28 sm:pb-8">
      {/* 1. Universal Topbar Terkunci Ramping (Murni Judul + Kembali) */}
      <UniversalEcosystemTopbar
        ecosystem="walas"
        title={currentSubtabTitle}
        icon={GraduationCap}
        className="lg:hidden"
        actions={
          <div className="flex items-center gap-1.5">
            {kelasList.length > 1 && (
              <select
                value={activeKelasId || ''}
                onChange={(e) => handleClassChange(e.target.value)}
                className="text-[11px] font-bold rounded-xl bg-white/20 text-white border border-white/30 px-2 py-1 backdrop-blur-xs cursor-pointer focus:outline-none"
              >
                {kelasList.map((k) => (
                  <option key={k.id} value={k.id} className="text-slate-900 bg-white">
                    {k.nama}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowMobileFilter((prev) => !prev)}
              className={cn(
                "w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0",
                showMobileFilter
                  ? "bg-white text-sky-800 shadow-xs"
                  : "bg-white/15 hover:bg-white/25 text-white ring-1 ring-white/25 backdrop-blur-xs"
              )}
              title="Atur Periode Akademik"
              aria-label="Atur Periode Akademik"
            >
              <SlidersHorizontal size={14} />
            </button>
          </div>
        }
      />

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
        title={activeKelasNama}
        subtitle={`${academicFilter.selectedTahunPelajaranNama || '2026/2027'} • ${academicFilter.selectedSemesterNama || 'Ganjil'}`}
        roleBadge="WALI KELAS"
        scope="walas"
        roleIcon={GraduationCap}
        tabs={navTabs}
        activeTab={activeTab}
        onSelectTab={(tabId) => handleTabSelect(tabId as WaliKelasTabId)}
        categories={WALAS_CATEGORIES}
      />

      {/* 2. Desktop 2-Column Layout (>= lg: Left Sidebar Controls + Wide Main Content Canvas) */}
      <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
        {/* Left Column: Sidebar Controls (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
        <aside className="hidden lg:block self-start space-y-3 pb-12">
          {/* Identitas Rombel Ringkas & Minimalis (Ecosystem Banner Accent) */}
          <div className={cn("p-3.5 rounded-2xl text-white shadow-xs flex items-center gap-3 border relative overflow-hidden", getEcosystemTokens('walas').heroBorder)} style={{ background: getEcosystemTokens('walas').heroBg }}>
            <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs border border-white/30 text-white flex items-center justify-center font-black text-xs tracking-wider shrink-0 overflow-hidden shadow-xs relative z-10">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1 relative z-10">
              <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase drop-shadow-2xs">
                {activeKelasNama}
              </h2>
              {kelasList.length > 1 ? (
                <select
                  value={activeKelasId || ''}
                  onChange={(e) => handleClassChange(e.target.value)}
                  className="w-full text-[11px] text-sky-100/90 bg-transparent border-0 p-0 focus:ring-0 cursor-pointer font-medium"
                >
                  {kelasList.map((k) => (
                    <option key={k.id} value={k.id} className="bg-slate-900 text-white">
                      {k.nama} ({k.tahun_pelajaran?.nama || 'TP'})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-[11px] text-sky-100/80 truncate drop-shadow-2xs">
                  {walasData?.wali_kelas?.nama ? `Walas: ${walasData.wali_kelas.nama}` : 'Wali Kelas'}
                </p>
              )}
            </div>
          </div>

          {/* Academic Filter Toolbar (Sidebar Variant SSOT) */}
          <AcademicFilterToolbar
            {...academicFilter.toolbarProps}
            variant="sidebar"
          />

          {/* Navigasi Menu Vertikal Berstandar Kaprog */}
          <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabSelect(tab.id)}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left',
                    isActive
                      ? `${getEcosystemTokens('walas').activeButton} shadow-xs font-bold`
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </div>
                  {tab.badge !== undefined && (
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[11px] font-bold min-w-5 text-center transition-colors',
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                      )}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Area */}
        <main className="min-w-0 space-y-4">
          {isLoading && !walasData ? (
            <WalasDashboardSkeleton />
          ) : (
            <div className="relative w-full min-w-0">
              {/* Keep-Alive + Lazy-Mounted Tab Panes for True Instant Switching (<16ms, Zero DOM Destruction) */}
              {visitedTabs.has('ringkasan') && (
                <div
                  key="tab-ringkasan"
                  className={cn('w-full', activeTab === 'ringkasan' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasBerandaTab
                    data={walasData}
                    isLoading={isLoading}
                    remedialCount={walasPerluRemedialCount}
                    unassessedCount={walasBelumDinilaiCount}
                    subjectProgress={walasSubjectProgress}
                    isSubjectProgressLoading={isSubjectProgressLoading}
                    dapodikMismatchCount={walasDapodikMismatchCount}
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    onSelectTab={handleTabSelect}
                    onOpenJurnalModal={() => handleTabSelect('jurnal')}
                  />
                </div>
              )}

              {visitedTabs.has('siswa') && (
                <div
                  key="tab-siswa"
                  className={cn('w-full', activeTab === 'siswa' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasSiswaTab
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    tahunPelajaranId={academicFilter.values.tahunPelajaranId || walasData?.academicContext?.selectedTahunPelajaranId}
                    semesterId={academicFilter.values.semesterId || walasData?.academicContext?.selectedSemesterId}
                    data={walasData}
                  />
                </div>
              )}

              {visitedTabs.has('cek-dapodik') && (
                <div
                  key="tab-cek-dapodik"
                  className={cn('w-full', activeTab === 'cek-dapodik' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasCekDapodikTab
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    data={walasData}
                  />
                </div>
              )}

              {visitedTabs.has('struktur') && (
                <div
                  key="tab-struktur"
                  className={cn('w-full', activeTab === 'struktur' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasStrukturTab
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    data={walasData}
                  />
                </div>
              )}

              {visitedTabs.has('presensi') && (
                <div
                  key="tab-presensi"
                  className={cn('w-full', activeTab === 'presensi' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasPresensiTab
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    data={walasData}
                    onOpenRujukanModal={() => handleTabSelect('disiplin')}
                    onNavigateToDeteksi={() => handleTabSelect('deteksi')}
                  />
                </div>
              )}

              {visitedTabs.has('kegiatan') && (
                <div
                  key="tab-kegiatan"
                  className={cn('w-full space-y-4', activeTab === 'kegiatan' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/20">
                        <CalendarCheck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                            Pemantauan Sesi Kegiatan &amp; KBM Kelas {activeKelasNama || ''}
                          </h4>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-300/60 dark:border-amber-700/60">
                            Read-Only (Wali Kelas)
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          Wali Kelas dapat memantau kartu sesi kegiatan (Apel, Upacara, Ketarunaan, Pembiasaan) serta rincian kehadiran siswa kelas binaan secara langsung.
                        </p>
                      </div>
                    </div>
                  </div>

                  <React.Suspense
                    fallback={
                      <div className="h-64 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                    }
                  >
                    <SessionManagerModule
                      selectedKelasId={activeKelasId || ''}
                      setSelectedKelasId={() => {}}
                      kelasOptions={activeKelasId ? [{ label: activeKelasNama || 'Kelas Binaan', value: activeKelasId }] : []}
                      isPetugasSiswa={false}
                      canCreateSession={false}
                      managedKelasIds={activeKelasId ? [activeKelasId] : []}
                      user={user as any}
                      hideLayout={true}
                      hideKelas={true}
                      defaultTab="KEGIATAN"
                      readOnly={true}
                    />
                  </React.Suspense>
                </div>
              )}

              {visitedTabs.has('deteksi') && (
                <div
                  key="tab-deteksi"
                  className={cn('w-full', activeTab === 'deteksi' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasDeteksiDiniTab
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    data={walasData}
                    onOpenRujukanModal={() => handleTabSelect('disiplin')}
                  />
                </div>
              )}

              {visitedTabs.has('ketuntasan') && (
                <div
                  key="tab-ketuntasan"
                  className={cn('w-full', activeTab === 'ketuntasan' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <TeacherRadarRemedialSubTab
                    roleMode="walas"
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    tahunPelajaranId={academicFilter.values.tahunPelajaranId || walasData?.academicContext?.selectedTahunPelajaranId}
                    semesterId={academicFilter.values.semesterId || walasData?.academicContext?.selectedSemesterId}
                  />
                </div>
              )}

              {visitedTabs.has('jurnal') && (
                <div
                  key="tab-jurnal"
                  className={cn('w-full', activeTab === 'jurnal' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasJurnalTab
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    data={walasData}
                  />
                </div>
              )}

              {visitedTabs.has('izin') && (
                <div
                  key="tab-izin"
                  className={cn('w-full', activeTab === 'izin' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasIzinTab
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    data={walasData}
                  />
                </div>
              )}

              {visitedTabs.has('disiplin') && (
                <div
                  key="tab-disiplin"
                  className={cn('w-full', activeTab === 'disiplin' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasDisiplinTab
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    data={walasData}
                  />
                </div>
              )}

              {visitedTabs.has('prestasi') && (
                <div
                  key="tab-prestasi"
                  className={cn('w-full', activeTab === 'prestasi' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasPrestasiTab
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    data={walasData}
                  />
                </div>
              )}

              {visitedTabs.has('kaih') && (
                <div
                  key="tab-kaih"
                  className={cn('w-full', activeTab === 'kaih' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <React.Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
                    <KaihMonitoringView
                      isEmbedded
                      lockedKelasId={activeKelasId}
                      lockedKelasName={activeKelasNama}
                    />
                  </React.Suspense>
                </div>
              )}

              {visitedTabs.has('ekologi') && (
                <div
                  key="tab-ekologi"
                  className={cn('w-full', activeTab === 'ekologi' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <React.Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
                    <EkologiMonitoringView
                      hideLayout
                      roleMode="walas"
                      kelasId={activeKelasId}
                      kelasNama={activeKelasNama}
                      tahunPelajaranId={academicFilter.values.tahunPelajaranId || undefined}
                      semesterId={academicFilter.values.semesterId || undefined}
                    />
                  </React.Suspense>
                </div>
              )}



              {visitedTabs.has('analitik') && (
                <div
                  key="tab-analitik"
                  className={cn('w-full', activeTab === 'analitik' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <React.Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
                    <StudentHolisticAnalyticsView defaultScope="1M" fixedKelasId={activeKelasId} />
                  </React.Suspense>
                </div>
              )}

              {visitedTabs.has('rapor') && (
                <div
                  key="tab-rapor"
                  className={cn('w-full', activeTab === 'rapor' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <WalasCetakRaporTab
                    kelasId={activeKelasId}
                    kelasNama={activeKelasNama}
                    tahunPelajaranId={academicFilter.values.tahunPelajaranId || walasData?.academicContext?.selectedTahunPelajaranId}
                    semesterId={academicFilter.values.semesterId || walasData?.academicContext?.selectedSemesterId}
                  />
                </div>
              )}

              {visitedTabs.has('denah') && (
                <div
                  key="tab-denah"
                  className={cn('w-full', activeTab === 'denah' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <React.Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs h-[68vh] min-h-[460px] max-h-[780px]">
                      <DenahSpasialView
                        hideLayout={true}
                        readOnly={true}
                        highlightKelasId={activeKelasId}
                        highlightKelasNama={activeKelasNama}
                        eventName="Denah Sekolah & Pembagian Rapor"
                      />
                    </div>
                  </React.Suspense>
                </div>
              )}

              {visitedTabs.has('proker_divisi') && (
                <div
                  key="tab-proker_divisi"
                  className={cn('w-full', activeTab === 'proker_divisi' ? 'block animate-in fade-in duration-100' : 'hidden')}
                >
                  <React.Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
                    <ProkerDivisiView
                      divisionScope="WALIKELAS"
                      unitId={activeKelasId || undefined}
                      unitLabel={activeKelasNama ? `Wali Kelas ${activeKelasNama}` : undefined}
                      tahunPelajaranId={academicFilter.values.tahunPelajaranId || undefined}
                      hideLayout={true}
                    />
                  </React.Suspense>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default WaliKelasDashboard;
