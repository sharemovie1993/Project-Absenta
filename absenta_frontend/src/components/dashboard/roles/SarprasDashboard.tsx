import React, { useState, useMemo, useEffect, useCallback, Suspense } from 'react';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Layers,
  ArrowLeftRight,
  Wrench,
  Package,
  Printer,
  ArrowLeft,
  SlidersHorizontal,
  RefreshCw,
  Tv,
  Map,
  Network,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { requestWithFallback } from '@/api/apiUtils';
import type { StandardApiResponse } from '@/api/apiUtils';
import { sarprasApi } from '@/api/sarpras.api';
import PremiumFeatureGate from '@/components/auth/PremiumFeatureGate';
import { SarprasDashboardSkeleton } from './sarpras/SarprasDashboardSkeleton';
import type { SarprasTabId, SarprasNavTabItem, SarprasStats } from './sarpras/types';
import type { LoanRecord, RepairRecord } from '@/components/sarpras/dashboard/SarprasDashboardComponents';
import toast from 'react-hot-toast';

// Tab Subcomponents
import { SarprasBerandaTab } from './sarpras/tabs/SarprasBerandaTab';
import { SarprasInventarisTab } from './sarpras/tabs/SarprasInventarisTab';
import { SarprasPeminjamanTab } from './sarpras/tabs/SarprasPeminjamanTab';
import { SarprasPerbaikanTab } from './sarpras/tabs/SarprasPerbaikanTab';
import { SarprasKatalogTab } from './sarpras/tabs/SarprasKatalogTab';
import { SarprasRekapTab } from './sarpras/tabs/SarprasRekapTab';
import { SarprasDenahTab } from './sarpras/tabs/SarprasDenahTab';
import { DivisiStrukturOrganisasiView } from '@/components/academic/struktur/DivisiStrukturOrganisasiView';
const EkologiMonitoringView = React.lazy(() =>
  import('@/components/kesiswaan/ekologi/EkologiMonitoringView').then((m) => ({
    default: m.EkologiMonitoringView,
  }))
);
const ServiceCenterView = React.lazy(() =>
  import('@/pages/billing/ServiceCenterPage').then((m) => ({ default: m.ServiceCenterView }))
);
const KotakSaranView = React.lazy(() =>
  import('@/components/saran/KotakSaranView').then((m) => ({ default: m.KotakSaranView }))
);
const WebSekolahBeritaView = React.lazy(() =>
  import('@/components/management/web-sekolah/WebSekolahBeritaView').then((m) => ({ default: m.WebSekolahBeritaView }))
);
const ProkerDivisiView = React.lazy(() =>
  import('@/components/proker/ProkerDivisiView').then((m) => ({ default: m.ProkerDivisiView }))
);
const PkksPortfolioView = React.lazy(() =>
  import('@/components/pkks/PkksPortfolioView').then((m) => ({ default: m.PkksPortfolioView }))
);
import { 
  UniversalMobileSubtabSidebar, 
  useMobileSubtabSidebar,
  UniversalEcosystemTopbar,
} from './common';
import {
  SARPRAS_CATEGORIES,
  getSarprasNavTabs,
} from './sarpras/sarprasNavigation.config';

export interface SarprasDashboardProps {
  user?: {
    id?: string;
    full_name?: string;
    [key: string]: unknown;
  };
}

export const SarprasDashboard: React.FC<SarprasDashboardProps> = ({ user }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab') as SarprasTabId | null;

  const validTabs: SarprasTabId[] = [
    'ringkasan',
    'inventaris',
    'peminjaman',
    'perbaikan',
    'katalog',
    'rekap',
    'ekologi',
    'denah',
    'struktur_organisasi',
    'kotak_saran',
    'pkks',
    'langganan',
  ];

  // Mobile Filter Collapsible State
  const [showMobileFilter, setShowMobileFilter] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('sarpras');

  // Active Tab State
  const [activeTab, setActiveTab] = useState<SarprasTabId>(() => {
    if (subtabParam && validTabs.includes(subtabParam)) {
      return subtabParam;
    }
    return 'ringkasan';
  });

  // Keep-Alive Cache: Instant 0ms Tab Switching
  const [visitedTabs, setVisitedTabs] = useState<Set<SarprasTabId>>(() => new Set([activeTab]));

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
    (tabId: SarprasTabId) => {
      setActiveTab(tabId);
      setVisitedTabs((prev) => (prev.has(tabId) ? prev : new Set(prev).add(tabId)));

      const currentSubtab = searchParams.get('subtab') || 'ringkasan';
      if (currentSubtab !== tabId) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            const parentTab = prev.get('tab') || 'sarpras';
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

  const semNama = academicFilter.selectedSemesterNama || '';
  const tpTahun = academicFilter.selectedTahunPelajaranNama || '';

  // Data Queries
  const { data: stats = null, isLoading: loadingStats } = useQuery<SarprasStats | null>({
    queryKey: ['sarpras-stats'],
    queryFn: async () => {
      const statsRes = await requestWithFallback<StandardApiResponse<SarprasStats>>('get', '/sarpras/assets/stats');
      return statsRes.success && statsRes.data ? statsRes.data : null;
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: loans = [], isLoading: loadingLoans } = useQuery<LoanRecord[]>({
    queryKey: ['sarpras-loans-recent'],
    queryFn: async () => {
      const loansRes = await sarprasApi.getLoans({ limit: 50 });
      if (loansRes.success && loansRes.data) {
        return Array.isArray(loansRes.data) ? loansRes.data : (loansRes.data?.list || []);
      }
      return [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: repairs = [], isLoading: loadingRepairs } = useQuery<RepairRecord[]>({
    queryKey: ['sarpras-repairs-active'],
    queryFn: async () => {
      const repairsRes = await sarprasApi.getRepairs({ limit: 50, status: 'PROSES' });
      if (repairsRes.success && repairsRes.data) {
        return Array.isArray(repairsRes.data) ? repairsRes.data : (repairsRes.data?.list || []);
      }
      return [];
    },
    staleTime: 5 * 60 * 1000,
  });

  // Navigation Items Desktop Sidebar (SSOT Kanonikal - 100% DRY)
  const navTabs = useMemo(
    () =>
      getSarprasNavTabs({
        totalAset: stats?.total,
        borrowedAset: stats?.borrowed,
        repairAset: stats?.repair,
      }),
    [stats?.total, stats?.borrowed, stats?.repair]
  );

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sarpras-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['sarpras-loans-recent'] }),
        queryClient.invalidateQueries({ queryKey: ['sarpras-repairs-active'] }),
      ]);
      toast.success('Data sarpras berhasil diperbarui');
    } catch {
      toast.error('Gagal memperbarui data');
    } finally {
      setIsRefreshing(false);
    }
  };

  const currentSubtabTitle = useMemo(() => {
    switch (activeTab) {
      case 'ringkasan': return 'Pusat Kendali';
      case 'inventaris': return 'Aset & Inventaris';
      case 'peminjaman': return 'Peminjaman Alat';
      case 'perbaikan': return 'Servis & Perbaikan';
      case 'katalog': return 'Katalog Sarpras';
      case 'rekap': return 'Cetak Dokumen';
      case 'denah': return 'Denah Gedung';
      case 'ekologi': return 'Zona Ekologi & Konservasi';
      case 'struktur_organisasi': return 'Struktur Organisasi';
      case 'kotak_saran': return 'Kotak Saran';
      case 'pkks': return 'Portofolio & Siklus PKKS';
      case 'langganan': return 'Paket Langganan';
      default: return 'Beranda';
    }
  }, [activeTab]);

  if (loadingStats && !stats && activeTab === 'ringkasan') {
    return <SarprasDashboardSkeleton />;
  }

  return (
    <PremiumFeatureGate
      moduleName="SARPRAS"
      isLocked={activeTab === 'langganan' ? false : undefined}
      featureName="Dashboard Sarana & Prasarana"
      description="Pantau seluruh aset sekolah, status peminjaman, dan jadwal pemeliharaan barang dalam satu dashboard terintegrasi."
    >
      <div className="space-y-4 w-full max-w-full min-w-0">
        {/* 1. Universal Topbar Terkunci Ramping (Murni Judul + Kembali) */}
        <UniversalEcosystemTopbar
          ecosystem="sarpras"
          title={currentSubtabTitle}
          icon={Layers}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
          actions={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => navigate('/sarpras/dashboard')}
                className="w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer bg-white/15 hover:bg-white/25 text-white ring-1 ring-white/25 backdrop-blur-xs shrink-0"
                title="Buka Mode TV Monitor Sarpras"
              >
                <Tv size={14} />
              </button>
              <button
                type="button"
                onClick={() => setShowMobileFilter((prev) => !prev)}
                className={cn(
                  'lg:hidden w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0',
                  showMobileFilter
                    ? 'bg-white text-teal-800 shadow-xs'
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
            title="Dashboard Sarpras"
            subtitle={`${tpTahun ? `TP ${tpTahun}` : 'Aktif'} • ${semNama}`}
            roleBadge="SARPRAS"
            scope="sarpras"
            roleIcon={Package}
            tabs={navTabs}
            activeTab={activeTab}
            onSelectTab={(tabId) => handleTabSelect(tabId as SarprasTabId)}
            categories={SARPRAS_CATEGORIES}
          />

        {/* 2. Desktop 2-Column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
          {/* Left Column: Sidebar Controls (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
          <aside className="hidden lg:block self-start space-y-3 pb-12">
            {/* Identitas Sarpras Ringkas (Ecosystem Banner Accent) */}
            <div className={cn("p-3.5 rounded-2xl text-white shadow-xs space-y-2.5 border relative overflow-hidden", getEcosystemTokens('sarpras').heroBorder)} style={{ background: getEcosystemTokens('sarpras').heroBg }}>
              <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
              <div className="flex items-center gap-3 relative z-10">
                <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs border border-white/30 text-white flex items-center justify-center font-black text-xs tracking-wider shrink-0 overflow-hidden shadow-xs">
                  <Package className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-100/90 block leading-tight drop-shadow-2xs">
                    Fasilitas Sekolah
                  </span>
                  <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase drop-shadow-2xs">
                    Sarpras
                  </h2>
                </div>
              </div>

              {/* Badge Info Periode */}
              <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[11px] text-white/90 relative z-10">
                <span className="font-medium text-teal-100/80">Periode Aktif</span>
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

            {/* Navigasi Menu Vertikal Sidebar */}
            <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
              {navTabs?.map((tab) => {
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
                        ? `${getEcosystemTokens('sarpras').activeButton} shadow-xs font-bold`
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{tab.label}</span>
                    </div>
                    {tab.badge && (
                      <span
                        className={cn(
                          'px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none',
                          isActive ? 'bg-white/20 text-white' : tab.badgeColor || 'bg-slate-200 text-slate-700'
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

          {/* Right Column: Dynamic Subtab Viewports (Keep-Alive Cache) */}
          <main className="min-w-0 flex-1 space-y-4">
            {/* TAB 1: BERANDA RINGKASAN SARPRAS */}
            {visitedTabs.has('ringkasan') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'ringkasan'}
                className={cn('w-full min-w-0', activeTab === 'ringkasan' ? 'block' : 'hidden')}
              >
                <SarprasBerandaTab
                  stats={stats}
                  loans={loans}
                  repairs={repairs}
                  loading={loadingStats}
                  onTabSelect={handleTabSelect}
                />
              </div>
            )}

            {/* TAB 2: INVENTARIS ASET */}
            {visitedTabs.has('inventaris') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'inventaris'}
                className={cn('w-full min-w-0', activeTab === 'inventaris' ? 'block' : 'hidden')}
              >
                <SarprasInventarisTab />
              </div>
            )}

            {/* TAB 3: PEMINJAMAN BARANG */}
            {visitedTabs.has('peminjaman') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'peminjaman'}
                className={cn('w-full min-w-0', activeTab === 'peminjaman' ? 'block' : 'hidden')}
              >
                <SarprasPeminjamanTab />
              </div>
            )}

            {/* TAB 4: PERBAIKAN & KERUSAKAN */}
            {visitedTabs.has('perbaikan') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'perbaikan'}
                className={cn('w-full min-w-0', activeTab === 'perbaikan' ? 'block' : 'hidden')}
              >
                <SarprasPerbaikanTab />
              </div>
            )}

            {/* TAB 5: KATALOG STANDAR */}
            {visitedTabs.has('katalog') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'katalog'}
                className={cn('w-full min-w-0', activeTab === 'katalog' ? 'block' : 'hidden')}
              >
                <SarprasKatalogTab />
              </div>
            )}

            {/* TAB 6: CETAK BERKAS / DIR */}
            {visitedTabs.has('rekap') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'rekap'}
                className={cn('w-full min-w-0', activeTab === 'rekap' ? 'block' : 'hidden')}
              >
                <SarprasRekapTab />
              </div>
            )}

            {/* TAB 7: MASTER DENAH SPASIAL KAMPUS */}
            {visitedTabs.has('denah') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'denah'}
                className={cn('w-full min-w-0', activeTab === 'denah' ? 'block' : 'hidden')}
              >
                <SarprasDenahTab />
              </div>
            )}

            {/* TAB: STRUKTUR ORGANISASI SARPRAS */}
            {visitedTabs.has('ekologi') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'ekologi'}
                className={cn('w-full min-w-0', activeTab === 'ekologi' ? 'block' : 'hidden')}
              >
                <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat Zona Ekologi...</div>}>
                  <EkologiMonitoringView hideLayout roleMode="sarpras" defaultSubTab="transaksi" />
                </Suspense>
              </div>
            )}

            {/* TAB: STRUKTUR ORGANISASI SARPRAS */}
            {visitedTabs.has('struktur_organisasi') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'struktur_organisasi'}
                className={cn('w-full min-w-0', activeTab === 'struktur_organisasi' ? 'block' : 'hidden')}
              >
                <DivisiStrukturOrganisasiView
                  divisionCode="SARPRAS"
                  divisionTitle="Struktur Organisasi Sarpras"
                  hideLayout={true}
                />
              </div>
            )}

            {/* TAB: KOTAK SARAN DIGITAL (DISPOSISI SARPRAS) */}
            {visitedTabs.has('kotak_saran') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'kotak_saran'}
                className={cn('w-full min-w-0', activeTab === 'kotak_saran' ? 'block' : 'hidden')}
              >
                <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat Kotak Saran...</div>}>
                  <KotakSaranView hideLayout defaultMode="kelola" defaultUnitFilter={['SARPRAS']} />
                </Suspense>
              </div>
            )}

            {/* TAB: PENGELOLA BERITA WEB SEKOLAH (DIVISI SARPRAS) */}
            {visitedTabs.has('berita_web') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'berita_web'}
                className={cn('w-full min-w-0', activeTab === 'berita_web' ? 'block' : 'hidden')}
              >
                <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat Berita Web Sekolah...</div>}>
                  <WebSekolahBeritaView divisionScope="SARPRAS" hideLayout={true} />
                </Suspense>
              </div>
            )}

            {/* TAB: PROGRAM KERJA DIVISI SARPRAS */}
            {visitedTabs.has('proker_divisi') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'proker_divisi'}
                className={cn('w-full min-w-0', activeTab === 'proker_divisi' ? 'block' : 'hidden')}
              >
                <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat Program Kerja...</div>}>
                  <ProkerDivisiView
                    divisionScope="SARPRAS"
                    tahunPelajaranId={academicFilter.values.tahunPelajaranId || undefined}
                    hideLayout={true}
                  />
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
                <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat Portofolio PKKS...</div>}>
                  <PkksPortfolioView
                    hideLayout
                    tahunPelajaranId={academicFilter.values.tahunPelajaranId || undefined}
                    semesterId={academicFilter.values.semesterId || undefined}
                  />
                </Suspense>
              </div>
            )}

            {/* TAB: PAKET LANGGANAN SARANA & PRASARANA */}
            {visitedTabs.has('langganan') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'langganan'}
                className={cn('w-full min-w-0', activeTab === 'langganan' ? 'block' : 'hidden')}
              >
                <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat paket langganan...</div>}>
                  <ServiceCenterView
                    hideLayout={true}
                    lockedCategory="SARPRAS"
                    embeddedTitle="Paket Langganan Sarana & Prasarana"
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
