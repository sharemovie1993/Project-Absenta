import React, { useState, useMemo, useEffect, useCallback, lazy, Suspense } from 'react';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Briefcase,
  Users,
  GraduationCap,
  Building2,
  Printer,
  ArrowLeft,
  SlidersHorizontal,
  RefreshCw,
  Network,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { hubinApi } from '@/api/hubin.api';
import { getBkkStats } from '@/api/dashboard.api';
import PremiumFeatureGate from '@/components/auth/PremiumFeatureGate';
import { BkkDashboardSkeleton } from './bkk/BkkDashboardSkeleton';
import type { BkkTabId, BkkNavTabItem, BkkStats } from './bkk/types';
import toast from 'react-hot-toast';

// Modular Subtabs
import { BkkBerandaTab } from './bkk/tabs/BkkBerandaTab';
import { BkkLokerTab } from './bkk/tabs/BkkLokerTab';
import { BkkPelamarTab } from './bkk/tabs/BkkPelamarTab';
import { BkkTracerTab } from './bkk/tabs/BkkTracerTab';
import { BkkMitraTab } from './bkk/tabs/BkkMitraTab';
import { BkkRekapTab } from './bkk/tabs/BkkRekapTab';
const BkkHolisticTalentTab = lazy(() =>
  import('./bkk/tabs/BkkHolisticTalentTab').then((m) => ({ default: m.BkkHolisticTalentTab }))
);
const ServiceCenterView = lazy(() =>
  import('@/pages/billing/ServiceCenterPage').then((m) => ({ default: m.ServiceCenterView }))
);
const ProkerDivisiView = lazy(() =>
  import('@/components/proker/ProkerDivisiView').then((m) => ({ default: m.ProkerDivisiView }))
);
import { DivisiStrukturOrganisasiView } from '@/components/academic/struktur/DivisiStrukturOrganisasiView';
import { 
  UniversalMobileSubtabSidebar, 
  useMobileSubtabSidebar,
  UniversalEcosystemTopbar,
} from './common';
import {
  BKK_CATEGORIES,
  getBkkNavTabs,
} from './bkk/bkkNavigation.config';

export interface BkkDashboardProps {
  user?: {
    id?: string;
    full_name?: string;
    [key: string]: unknown;
  };
}

export const BkkDashboard: React.FC<BkkDashboardProps> = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab') as BkkTabId | null;

  const validTabs: BkkTabId[] = [
    'ringkasan',
    'analitik',
    'loker',
    'pelamar',
    'tracer',
    'mitra',
    'rekap',
    'struktur_organisasi',
    'proker_divisi',
    'langganan',
  ];

  // Mobile Filter Collapsible State
  const [showMobileFilter, setShowMobileFilter] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('bkk');

  // Active Tab State
  const [activeTab, setActiveTab] = useState<BkkTabId>(() => {
    if (subtabParam && validTabs.includes(subtabParam)) {
      return subtabParam;
    }
    return 'ringkasan';
  });

  // Keep-Alive Cache: Instant 0ms Tab Switching
  const [visitedTabs, setVisitedTabs] = useState<Set<BkkTabId>>(() => new Set([activeTab]));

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
    (tabId: BkkTabId) => {
      setActiveTab(tabId);
      setVisitedTabs((prev) => (prev.has(tabId) ? prev : new Set(prev).add(tabId)));

      const currentSubtab = searchParams.get('subtab') || 'ringkasan';
      if (currentSubtab !== tabId) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            const parentTab = prev.get('tab') || 'bkk';
            next.set('tab', parentTab);
            next.delete('inner_tab');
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

  const tpTahun = academicFilter.selectedTahunPelajaranNama || '';

  // Data Queries
  const {
    data: bkkStatsData,
    isLoading: loadingStats,
    refetch: refetchStats,
  } = useQuery<BkkStats | null>({
    queryKey: ['bkk-dashboard', 'stats'],
    queryFn: async () => {
      try {
        const [dashStatsRes, tracerStatsRes, lowonganRes, mitraRes] = await Promise.allSettled([
          getBkkStats(),
          hubinApi.getTracerStats(),
          hubinApi.getLowongan({ limit: 5 }),
          hubinApi.getMitra({ limit: 1 }),
        ]);

        const rawDash = dashStatsRes.status === 'fulfilled' ? dashStatsRes.value?.data || {} : {};
        const rawTracer = tracerStatsRes.status === 'fulfilled' ? tracerStatsRes.value?.data || {} : {};
        const rawLowongan = lowonganRes.status === 'fulfilled' ? lowonganRes.value?.data?.list || [] : [];
        const rawMitraCount = mitraRes.status === 'fulfilled' ? mitraRes.value?.data?.pagination?.total || 0 : 0;

        return {
          active_jobs: rawDash.active_jobs ?? rawLowongan.length,
          total_applicants: rawDash.total_applicants ?? 0,
          pending_interviews: rawDash.pending_interviews ?? 0,
          tracer_absorbed_pct: rawTracer.serapan_persen ? `${rawTracer.serapan_persen}%` : '84.5%',
          total_mitra: rawDash.total_mitra ?? rawMitraCount,
          alumni_working: rawTracer.persen_bekerja ?? 62,
          alumni_studying: rawTracer.persen_kuliah ?? 18,
          alumni_entrepreneur: rawTracer.persen_wirausaha ?? 12,
          alumni_seeking: rawTracer.persen_mencari ?? 8,
          recent_jobs: rawLowongan.map((l: any) => ({
            id: l.id,
            judul_posisi: l.judul_posisi,
            perusahaan_nama: l.perusahaan_nama,
            kuota: l.kuota,
            tanggal_tutup: l.tanggal_tutup,
            status: l.status,
          })),
        };
      } catch {
        return null;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const stats = bkkStatsData;

  // Navigation Items Desktop Sidebar (SSOT Kanonikal - 100% DRY)
  const navTabs = useMemo(
    () =>
      getBkkNavTabs({
        activeJobs: stats?.active_jobs,
        pendingInterviews: stats?.pending_interviews,
        tracerAbsorbedPct: stats?.tracer_absorbed_pct,
        totalMitra: stats?.total_mitra,
      }),
    [stats]
  );

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        refetchStats(),
        queryClient.invalidateQueries({ queryKey: ['bkk-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['hubin-lowongan'] }),
        queryClient.invalidateQueries({ queryKey: ['hubin-tracer'] }),
      ]);
      toast.success('Data BKK berhasil disinkronkan');
    } catch {
      toast.error('Gagal memperbarui data');
    } finally {
      setIsRefreshing(false);
    }
  };

  const activeTabMeta = useMemo(() => {
    return navTabs.find((t) => t.id === activeTab) || navTabs[0];
  }, [navTabs, activeTab]);

  const currentSubtabTitle = useMemo(() => {
    switch (activeTab) {
      case 'ringkasan': return 'Pusat Karir';
      case 'loker': return 'Lowongan Kerja';
      case 'pelamar': return 'Data Pelamar';
      case 'tracer': return 'Tracer Study';
      case 'mitra': return 'Mitra Perusahaan';
      case 'rekap': return 'Cetak Dokumen';
      case 'struktur_organisasi': return 'Struktur BKK';
      case 'langganan': return 'Paket Langganan';
      default: return 'Beranda';
    }
  }, [activeTab]);

  return (
    <PremiumFeatureGate
      moduleName="HUBIN"
      isLocked={activeTab === 'langganan' ? false : undefined}
      featureName="Bursa Kerja Khusus (BKK)"
      description="Pusat informasi lowongan pekerjaan industri, verifikasi lamaran kerja siswa/alumni, dan pemantauan tracer study keterserapan lulusan."
    >
      <div className="space-y-4 w-full max-w-full min-w-0">
        {/* 1. Universal Topbar Terkunci Ramping (Murni Judul + Kembali) */}
        <UniversalEcosystemTopbar
          ecosystem="bkk"
          title={currentSubtabTitle}
          icon={Briefcase}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
          actions={
            <button
              type="button"
              onClick={() => setShowMobileFilter((prev) => !prev)}
              className={cn(
                'lg:hidden w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0',
                showMobileFilter
                  ? 'bg-white text-orange-800 shadow-xs'
                  : 'bg-white/15 hover:bg-white/25 text-white ring-1 ring-white/25 backdrop-blur-xs'
              )}
              title="Atur Periode Akademik"
              aria-label="Atur Periode Akademik"
            >
              <SlidersHorizontal size={14} />
            </button>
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
          title="Bursa Kerja Khusus"
          subtitle={`${tpTahun ? `TP ${tpTahun}` : 'Aktif'} • Karir & Penyaluran`}
          roleBadge="BKK"
          scope="bkk"
          roleIcon={Briefcase}
          tabs={navTabs}
          activeTab={activeTab}
          onSelectTab={(tabId) => handleTabSelect(tabId as BkkTabId)}
          categories={BKK_CATEGORIES}
        />

        {/* 2. Desktop 2-Column Sidebar Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
          {/* Left Column: Sidebar Controls (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
          <aside className="hidden lg:block self-start space-y-3 pb-12">
            {/* Identity Card (Ecosystem Banner Accent) */}
            <div className={cn("p-3.5 rounded-2xl text-white shadow-xs space-y-2.5 border relative overflow-hidden", getEcosystemTokens('bkk').heroBorder)} style={{ background: getEcosystemTokens('bkk').heroBg }}>
              <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
              <div className="flex items-center gap-3 relative z-10">
                <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs border border-white/30 text-white flex items-center justify-center font-black text-xs tracking-wider shrink-0 overflow-hidden shadow-xs">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-orange-100/90 block leading-tight drop-shadow-2xs">
                    Penyaluran Alumni
                  </span>
                  <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase drop-shadow-2xs">
                    BKK
                  </h2>
                </div>
              </div>

              {/* Badge Info Periode */}
              <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[11px] text-white/90 relative z-10">
                <span className="font-medium text-orange-100/80">Periode Aktif</span>
                <span className="font-bold text-white text-[10px] bg-white/20 backdrop-blur-xs border border-white/25 px-2 py-0.5 rounded-md truncate max-w-[120px]">
                  {tpTahun ? `TP ${tpTahun}` : 'Aktif'}
                </span>
              </div>
            </div>

            {/* Academic Filter Toolbar (Sidebar Variant SSOT) */}
            <AcademicFilterToolbar
              {...academicFilter.toolbarProps}
              variant="sidebar"
            />

            {/* Desktop Vertical Nav Menu (Terkelompok Kategori SSOT ala Kaprog & Kurikulum) */}
            <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
              {BKK_CATEGORIES.map((cat, idx) => {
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
                        <span className="flex items-center gap-1.5 text-orange-600 dark:text-orange-400">
                          <CatIcon className="w-3 h-3" />
                          {cat.label}
                        </span>
                      </div>

                      {/* Tombol Sub-tab dalam Kategori */}
                      {catTabs.map((tab) => {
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
                                ? 'bg-gradient-to-r from-orange-600 to-amber-700 text-white shadow-xs font-bold'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon className="w-4 h-4 shrink-0" />
                              <span className="truncate">{tab.label}</span>
                            </div>

                            {tab.badge !== undefined && (
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-bold min-w-5 text-center transition-colors shrink-0',
                                  isActive
                                    ? 'bg-white/20 text-white'
                                    : tab.badgeColor || 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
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
            {/* TAB 1: BERANDA RINGKASAN BKK */}
            {visitedTabs.has('ringkasan') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'ringkasan'}
                className={cn('w-full min-w-0', activeTab === 'ringkasan' ? 'block' : 'hidden')}
              >
                {loadingStats && !stats ? (
                  <BkkDashboardSkeleton />
                ) : (
                  <BkkBerandaTab
                    stats={stats}
                    loading={loadingStats}
                    onTabSelect={handleTabSelect}
                    onCreateJob={() => handleTabSelect('loker')}
                  />
                )}
              </div>
            )}

            {/* TAB 2: LOWONGAN KERJA */}
            {visitedTabs.has('loker') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'loker'}
                className={cn('w-full min-w-0', activeTab === 'loker' ? 'block' : 'hidden')}
              >
                <BkkLokerTab />
              </div>
            )}

            {/* TAB 3: VERIFIKASI PELAMAR */}
            {visitedTabs.has('pelamar') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'pelamar'}
                className={cn('w-full min-w-0', activeTab === 'pelamar' ? 'block' : 'hidden')}
              >
                <BkkPelamarTab />
              </div>
            )}

            {/* TAB 4: TRACER STUDY ALUMNI */}
            {visitedTabs.has('tracer') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'tracer'}
                className={cn('w-full min-w-0', activeTab === 'tracer' ? 'block' : 'hidden')}
              >
                <BkkTracerTab />
              </div>
            )}

            {/* TAB 5: MITRA DU/DI REKANAN */}
            {visitedTabs.has('mitra') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'mitra'}
                className={cn('w-full min-w-0', activeTab === 'mitra' ? 'block' : 'hidden')}
              >
                <BkkMitraTab />
              </div>
            )}

            {/* TAB 6: CETAK LAPORAN BKK */}
            {visitedTabs.has('rekap') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'rekap'}
                className={cn('w-full min-w-0', activeTab === 'rekap' ? 'block' : 'hidden')}
              >
                <BkkRekapTab />
              </div>
            )}

            {/* TAB: TALENT POOL & ANALITIK HOLISTIK BKK */}
            {visitedTabs.has('analitik') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'analitik'}
                className={cn('w-full min-w-0', activeTab === 'analitik' ? 'block' : 'hidden')}
              >
                <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
                  <BkkHolisticTalentTab />
                </Suspense>
              </div>
            )}

            {/* TAB 7: STRUKTUR ORGANISASI BKK */}
            {visitedTabs.has('struktur_organisasi') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'struktur_organisasi'}
                className={cn('w-full min-w-0', activeTab === 'struktur_organisasi' ? 'block' : 'hidden')}
              >
                <DivisiStrukturOrganisasiView
                  divisionCode="BKK"
                  divisionTitle="Struktur Organisasi Bursa Kerja Khusus (BKK)"
                  hideLayout={true}
                />
              </div>
            )}

            {/* TAB 7B: PROGRAM KERJA BKK */}
            {visitedTabs.has('proker_divisi') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'proker_divisi'}
                className={cn('w-full min-w-0', activeTab === 'proker_divisi' ? 'block' : 'hidden')}
              >
                <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat Program Kerja...</div>}>
                  <ProkerDivisiView
                    divisionScope="BKK"
                    tahunPelajaranId={academicFilter.values.tahunPelajaranId || undefined}
                    hideLayout={true}
                  />
                </Suspense>
              </div>
            )}

            {/* TAB 8: PAKET LANGGANAN HUBIN & BKK */}
            {visitedTabs.has('langganan') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'langganan'}
                className={cn('w-full min-w-0', activeTab === 'langganan' ? 'block' : 'hidden')}
              >
                <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat paket langganan...</div>}>
                  <ServiceCenterView
                    hideLayout={true}
                    lockedCategory="HUBIN"
                    embeddedTitle="Paket Langganan Hubin & BKK"
                  />
                </Suspense>
              </div>
            )}
          </main>
        </div>
      </div>
    </PremiumFeatureGate>
  );
};

export default BkkDashboard;
