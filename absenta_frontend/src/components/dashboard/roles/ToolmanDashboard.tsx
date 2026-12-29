import React, { useState, useMemo, useEffect, useCallback, lazy, Suspense } from 'react';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Wrench,
  AlertTriangle,
  Layers,
  Printer,
  ArrowLeft,
  SlidersHorizontal,
  RefreshCw,
  ScanLine,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { getToolmanStats } from '@/api/dashboard.api';
import { sarprasApi } from '@/api/sarpras.api';
import PremiumFeatureGate from '@/components/auth/PremiumFeatureGate';
import { ToolmanDashboardSkeleton } from './toolman/ToolmanDashboardSkeleton';
import type { ToolmanTabId, ToolmanNavTabItem, ToolmanStats } from './toolman/types';
import toast from 'react-hot-toast';

// Subtabs
import { ToolmanBerandaTab } from './toolman/tabs/ToolmanBerandaTab';
import { ToolmanPinjamTab } from './toolman/tabs/ToolmanPinjamTab';
import { ToolmanServisTab } from './toolman/tabs/ToolmanServisTab';
import { ToolmanAlatTab } from './toolman/tabs/ToolmanAlatTab';
import { ToolmanRekapTab } from './toolman/tabs/ToolmanRekapTab';
import { 
  UniversalMobileSubtabSidebar, 
  useMobileSubtabSidebar,
  UniversalEcosystemTopbar,
} from './common';

const QuickScanLoanModal = lazy(() =>
  import('@/components/sarpras/QuickScanLoanModal').then((m) => ({ default: m.QuickScanLoanModal }))
);

export interface ToolmanDashboardProps {
  user?: {
    id?: string;
    full_name?: string;
    [key: string]: unknown;
  };
}

const ProkerDivisiView = React.lazy(() =>
  import('@/components/proker/ProkerDivisiView').then((m) => ({ default: m.ProkerDivisiView }))
);

export const ToolmanDashboard: React.FC<ToolmanDashboardProps> = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab') as ToolmanTabId | null;

  const validTabs: ToolmanTabId[] = ['ringkasan', 'pinjam', 'servis', 'alat', 'rekap', 'proker_divisi'];

  // Mobile Filter Collapsible State & Quick Scan Modal
  const [showMobileFilter, setShowMobileFilter] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isQuickScanOpen, setIsQuickScanOpen] = useState(false);
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('toolman');

  // Active Tab State
  const [activeTab, setActiveTab] = useState<ToolmanTabId>(() => {
    if (subtabParam && validTabs.includes(subtabParam)) {
      return subtabParam;
    }
    return 'ringkasan';
  });

  // Keep-Alive Cache: Instant 0ms Tab Switching
  const [visitedTabs, setVisitedTabs] = useState<Set<ToolmanTabId>>(() => new Set([activeTab]));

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
    (tabId: ToolmanTabId) => {
      setActiveTab(tabId);
      setVisitedTabs((prev) => (prev.has(tabId) ? prev : new Set(prev).add(tabId)));

      const currentSubtab = searchParams.get('subtab') || 'ringkasan';
      if (currentSubtab !== tabId) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            const parentTab = prev.get('tab') || 'toolman';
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

  const tpTahun = academicFilter.selectedTahunPelajaranNama || '';

  // Data Queries
  const {
    data: toolmanStatsData,
    isLoading: loadingStats,
    refetch: refetchStats,
  } = useQuery<ToolmanStats | null>({
    queryKey: ['dashboard', 'toolman', 'stats'],
    queryFn: async () => {
      try {
        const [dashRes, loansRes, repairsRes, inventoryRes] = await Promise.allSettled([
          getToolmanStats(),
          sarprasApi.getLoans({ status: 'ACTIVE', limit: 5 }),
          sarprasApi.getRepairs({ status: 'PROSES', limit: 5 }),
          sarprasApi.getInventory({ limit: 1 }),
        ]);

        const rawDash = dashRes.status === 'fulfilled' ? dashRes.value?.data || {} : {};
        const rawLoans = loansRes.status === 'fulfilled' ? loansRes.value?.data?.list || [] : [];
        const rawRepairs = repairsRes.status === 'fulfilled' ? repairsRes.value?.data?.list || [] : [];
        const rawTotalTools = inventoryRes.status === 'fulfilled' ? inventoryRes.value?.data?.pagination?.total || 0 : 0;

        return {
          tools_borrowed: rawDash.tools_borrowed ?? rawLoans.length,
          tools_available: rawDash.tools_available ?? Math.max(0, rawTotalTools - rawLoans.length),
          damaged_reports: rawDash.damaged_reports ?? rawRepairs.length,
          total_tools: rawDash.total_tools ?? rawTotalTools,
          active_loans: rawLoans.map((l: any) => ({
            id: l.id,
            nama_peminjam: l.Peminjam?.full_name || 'Siswa/Guru',
            nama_alat: l.Asset?.nama || 'Alat Praktik',
            kode_alat: l.Asset?.kode,
            tanggal_pinjam: l.tanggal_pinjam,
            status: l.status,
          })),
          pending_maintenance: rawRepairs.map((r: any) => ({
            id: r.id,
            nama_alat: r.Asset?.nama || 'Perkakas Lab',
            teknisi: r.teknisi,
            status: r.status,
            tanggal_mulai: r.tanggal_mulai,
          })),
        };
      } catch {
        return null;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const stats = toolmanStatsData;

  // Navigation Items Desktop Sidebar
  const navTabs: ToolmanNavTabItem[] = useMemo(
    () => [
      {
        id: 'ringkasan',
        label: 'Ringkasan',
        shortLabel: 'Ringkasan',
        icon: LayoutDashboard,
      },
      {
        id: 'pinjam',
        label: 'Peminjaman',
        shortLabel: 'Peminjaman',
        icon: Wrench,
        badge: (stats?.tools_borrowed ?? 0) > 0 ? `${stats?.tools_borrowed}` : undefined,
        badgeColor: 'bg-amber-500 text-white',
      },
      {
        id: 'servis',
        label: 'Perbaikan',
        shortLabel: 'Perbaikan',
        icon: AlertTriangle,
        badge: (stats?.damaged_reports ?? 0) > 0 ? `${stats?.damaged_reports}` : undefined,
        badgeColor: 'bg-rose-500 text-white',
      },
      {
        id: 'alat',
        label: 'Inventaris',
        shortLabel: 'Inventaris',
        icon: Layers,
        badge: (stats?.total_tools ?? 0) > 0 ? `${stats?.total_tools}` : undefined,
        badgeColor: 'bg-emerald-500 text-white',
      },
      {
        id: 'rekap',
        label: 'Cetak',
        shortLabel: 'Cetak',
        icon: Printer,
      },
      {
        id: 'proker_divisi',
        label: 'Program Kerja',
        shortLabel: 'Proker',
        icon: Layers,
      },
    ],
    [stats]
  );

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        refetchStats(),
        queryClient.invalidateQueries({ queryKey: ['dashboard', 'toolman'] }),
        queryClient.invalidateQueries({ queryKey: ['sarpras-loans'] }),
        queryClient.invalidateQueries({ queryKey: ['sarpras-repairs'] }),
      ]);
      toast.success('Data peralatan berhasil disinkronkan');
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
      case 'ringkasan': return 'Pusat Kendali';
      case 'pinjam': return 'Peminjaman Alat';
      case 'servis': return 'Servis Perkakas';
      case 'alat': return 'Inventaris Bengkel';
      case 'rekap': return 'Kartu Kontrol';
      default: return 'Beranda';
    }
  }, [activeTab]);

  return (
    <PremiumFeatureGate
      moduleName="SARPRAS"
      featureName="Manajemen Toolman & Lab"
      description="Pusat sirkulasi peminjaman perkakas, pemeliharaan peralatan bengkel/lab, dan kartu kontrol kesiapan alat praktik kejuruan."
    >
      <div className="space-y-4 w-full max-w-full min-w-0">
        {/* 1. Universal Topbar Terkunci Ramping (Murni Judul + Kembali) */}
        <UniversalEcosystemTopbar
          ecosystem="toolman"
          title={currentSubtabTitle}
          icon={Wrench}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
          actions={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsQuickScanOpen(true)}
                className="w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer bg-white/15 hover:bg-white/25 text-white ring-1 ring-white/25 backdrop-blur-xs shrink-0"
                title="Scan Barcode Peminjaman Cepat"
              >
                <ScanLine size={14} />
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
          title="Toolman & Bengkel"
          subtitle={`${tpTahun ? `TP ${tpTahun}` : 'Aktif'} • Sirkulasi Alat`}
          roleBadge="TOOLMAN"
          scope="toolman"
          roleIcon={Wrench}
          tabs={navTabs}
          activeTab={activeTab}
          onSelectTab={(tabId) => handleTabSelect(tabId as ToolmanTabId)}
        />

        {/* 2. Desktop 2-Column Sidebar Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
          {/* Left Column: Sidebar Controls (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
          <aside className="hidden lg:block self-start space-y-3 pb-12">
            {/* Identity Card (Ecosystem Banner Accent) */}
            <div className={cn("p-3.5 rounded-2xl text-white shadow-xs space-y-2.5 border relative overflow-hidden", getEcosystemTokens('toolman').heroBorder)} style={{ background: getEcosystemTokens('toolman').heroBg }}>
              <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
              <div className="flex items-center gap-3 relative z-10">
                <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs border border-white/30 text-white flex items-center justify-center font-black text-xs tracking-wider shrink-0 overflow-hidden shadow-xs">
                  <Wrench className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-100/90 block leading-tight drop-shadow-2xs">
                    Teknisi Lab
                  </span>
                  <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase drop-shadow-2xs">
                    Toolman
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

            {/* Desktop Vertical Nav Menu */}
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
                        ? `${getEcosystemTokens('toolman').activeButton} shadow-xs font-bold`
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
            {/* TAB 1: BERANDA RINGKASAN TOOLMAN */}
            {visitedTabs.has('ringkasan') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'ringkasan'}
                className={cn('w-full min-w-0', activeTab === 'ringkasan' ? 'block' : 'hidden')}
              >
                {loadingStats && !stats ? (
                  <ToolmanDashboardSkeleton />
                ) : (
                  <ToolmanBerandaTab
                    stats={stats}
                    loading={loadingStats}
                    onTabSelect={handleTabSelect}
                    onOpenQuickScan={() => setIsQuickScanOpen(true)}
                  />
                )}
              </div>
            )}

            {/* TAB 2: PEMINJAMAN ALAT */}
            {visitedTabs.has('pinjam') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'pinjam'}
                className={cn('w-full min-w-0', activeTab === 'pinjam' ? 'block' : 'hidden')}
              >
                <ToolmanPinjamTab />
              </div>
            )}

            {/* TAB 3: SERVIS & PERBAIKAN */}
            {visitedTabs.has('servis') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'servis'}
                className={cn('w-full min-w-0', activeTab === 'servis' ? 'block' : 'hidden')}
              >
                <ToolmanServisTab />
              </div>
            )}

            {/* TAB 4: INVENTARIS PERKAKAS */}
            {visitedTabs.has('alat') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'alat'}
                className={cn('w-full min-w-0', activeTab === 'alat' ? 'block' : 'hidden')}
              >
                <ToolmanAlatTab />
              </div>
            )}

            {/* TAB 5: CETAK DOKUMEN ALAT */}
            {visitedTabs.has('rekap') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'rekap'}
                className={cn('w-full min-w-0', activeTab === 'rekap' ? 'block' : 'hidden')}
              >
                <ToolmanRekapTab />
              </div>
            )}

            {/* TAB 6: PROGRAM KERJA TOOLMAN / BENGKEL */}
            {visitedTabs.has('proker_divisi') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'proker_divisi'}
                className={cn('w-full min-w-0', activeTab === 'proker_divisi' ? 'block' : 'hidden')}
              >
                <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat Program Kerja...</div>}>
                  <ProkerDivisiView divisionScope="TOOLMAN" hideLayout={true} />
                </Suspense>
              </div>
            )}
          </main>
        </div>

        {/* Quick Scan Modal */}
        <Suspense fallback={null}>
          <QuickScanLoanModal
            isOpen={isQuickScanOpen}
            onClose={() => setIsQuickScanOpen(false)}
            onSuccess={() => {
              setIsQuickScanOpen(false);
              queryClient.invalidateQueries({ queryKey: ['dashboard', 'toolman'] });
            }}
          />
        </Suspense>
      </div>
    </PremiumFeatureGate>
  );
};

export default ToolmanDashboard;
