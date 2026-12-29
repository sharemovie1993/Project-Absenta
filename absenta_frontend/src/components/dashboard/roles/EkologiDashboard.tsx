import React, { useCallback, useMemo, useState } from 'react';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FileSpreadsheet,
  Leaf,
  Printer,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { InfraErrorBoundary } from '@/components/superadmin/infra/InfraErrorBoundary';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { ekologiApi } from '@/api/kesiswaan/ekologi.api';
import {
  EkologiMonitoringView,
  exportEkologiRekapRows,
} from '@/components/kesiswaan/ekologi/EkologiMonitoringView';
import { EKOLOGI_ROLE_VISIBLE_TABS, type EkologiSubTabId } from '@/components/kesiswaan/ekologi/ekologiRoles';
import {
  UniversalEcosystemTopbar,
  UniversalMobileSubtabSidebar,
  useMobileSubtabSidebar,
} from './common';
import {
  EKOLOGI_CATEGORIES,
  EKOLOGI_SUBTAB_TITLES,
  getEkologiNavTabs,
} from './ekologi/ekologiNavigation.config';

export interface EkologiDashboardProps {
  user?: {
    id?: string;
    full_name?: string;
    [key: string]: unknown;
  };
}

const VALID_SUBTABS = new Set<EkologiSubTabId>(EKOLOGI_ROLE_VISIBLE_TABS.koordinator);
const ProkerDivisiView = React.lazy(() =>
  import('@/components/proker/ProkerDivisiView').then((m) => ({ default: m.ProkerDivisiView }))
);

export const EkologiDashboard: React.FC<EkologiDashboardProps> = React.memo(() => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const [isPrintOpen, setIsPrintOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const { isMobileSidebarOpen, setIsMobileSidebarOpen } = useMobileSubtabSidebar('ekologi');

  const rawParam = searchParams.get('subtab') || 'overview';
  const normalizedSubtab = (
    rawParam === 'zona' || rawParam === 'sampah' || rawParam === 'tanaman' ? 'transaksi' : rawParam
  ) as EkologiSubTabId;
  const activeTab: EkologiSubTabId = VALID_SUBTABS.has(normalizedSubtab) ? normalizedSubtab : 'overview';

  const filter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
    enableKelas: true,
    allowAllKelas: true,
  });

  const effectiveTpId = filter.values.tahunPelajaranId || undefined;
  const effectiveSemesterId = filter.values.semesterId || undefined;
  const effectiveKelasId = filter.values.kelasId || undefined;

  // QueryKey identik dengan EkologiMonitoringView sehingga otomatis di-deduplikasi React Query
  const { data: overview, isFetching: fetchingOverview } = useQuery({
    queryKey: ['ekologi-overview', effectiveTpId, effectiveSemesterId, effectiveKelasId, undefined],
    queryFn: () =>
      ekologiApi.getOverview({
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemesterId,
        kelas_id: effectiveKelasId,
      }),
  });

  const pendingAksiCount = overview?.kpi?.total_aksi_pending || 0;
  const totalKader = overview?.kpi?.total_kader || 0;
  const rasioKader = overview?.kpi?.rasio_kader_persen || 0;

  const navTabs = useMemo(() => getEkologiNavTabs(pendingAksiCount), [pendingAksiCount]);

  const handleTabSelect = useCallback(
    (tabId: EkologiSubTabId) => {
      const currentSubtab = searchParams.get('subtab') || 'overview';
      if (currentSubtab !== tabId) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set('tab', prev.get('tab') || 'ekologi');
            if (tabId === 'overview') {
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

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ekologi-overview'] }),
        queryClient.invalidateQueries({ queryKey: ['ekologi-aksi'] }),
        queryClient.invalidateQueries({ queryKey: ['ekologi-zonas'] }),
        queryClient.invalidateQueries({ queryKey: ['ekologi-inspeksi'] }),
        queryClient.invalidateQueries({ queryKey: ['ekologi-bank-sampah'] }),
        queryClient.invalidateQueries({ queryKey: ['ekologi-tanaman'] }),
        queryClient.invalidateQueries({ queryKey: ['ekologi-kaders'] }),
        queryClient.invalidateQueries({ queryKey: ['ekologi-rekap'] }),
        queryClient.invalidateQueries({ queryKey: ['ekologi-kepanitiaan'] }),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  }, [queryClient]);

  const handleExportExcel = useCallback(async () => {
    if (!effectiveKelasId) {
      await exportEkologiRekapRows([], '');
      return;
    }
    setIsExporting(true);
    try {
      const data = await queryClient.fetchQuery({
        queryKey: ['ekologi-rekap', effectiveTpId, effectiveSemesterId, effectiveKelasId],
        queryFn: () =>
          ekologiApi.getRekap({
            tahun_pelajaran_id: effectiveTpId,
            semester_id: effectiveSemesterId,
            kelas_id: effectiveKelasId,
          }),
      });
      await exportEkologiRekapRows(data?.rows || [], filter.selectedKelasLabel);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyiapkan ekspor Excel.');
    } finally {
      setIsExporting(false);
    }
  }, [effectiveKelasId, effectiveTpId, effectiveSemesterId, filter.selectedKelasLabel, queryClient]);

  const currentSubtabTitle = EKOLOGI_SUBTAB_TITLES[activeTab] || 'Ekologi & Adiwiyata';

  return (
    <InfraErrorBoundary>
      <div className="w-full max-w-full min-w-0 space-y-4 lg:space-y-0 pb-10">
        {/* 1. Mobile-Only Topbar (< lg) */}
        <UniversalEcosystemTopbar
          ecosystem="ekologi"
          title={currentSubtabTitle}
          icon={Leaf}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing || fetchingOverview}
          className="lg:hidden"
          actions={
            <button
              type="button"
              onClick={() => setIsMobileFilterOpen((prev) => !prev)}
              className="p-2 rounded-xl bg-white/20 hover:bg-white/30 text-white transition-colors cursor-pointer"
              title="Filter Akademik & Aksi Cepat"
              aria-label="Filter Akademik & Aksi Cepat"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          }
        />

        {/* Mobile Collapsible Filter & Quick Action Card */}
        {isMobileFilterOpen && (
          <div className="lg:hidden p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
            <AcademicFilterToolbar
              {...filter.toolbarProps}
              variant="compact"
              className="w-full"
            />
            <div className="flex items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                size="sm"
                onClick={() => setIsPrintOpen(true)}
                className="flex-1 h-8 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" />
                Portofolio PDF
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleExportExcel}
                disabled={isExporting}
                className="flex-1 h-8 text-[11px] border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                Ekspor Excel
              </Button>
            </div>
          </div>
        )}

        {/* Dedicated Universal Mobile Subtab Sidebar Drawer */}
        <UniversalMobileSubtabSidebar
          isOpen={isMobileSidebarOpen}
          onClose={() => setIsMobileSidebarOpen(false)}
          title="Ekologi & Adiwiyata"
          subtitle="GPBLHS • Panca Waluya"
          roleBadge="EKOLOGI"
          scope="ekologi"
          roleIcon={Leaf}
          tabs={navTabs}
          activeTab={activeTab}
          onSelectTab={(tabId) => handleTabSelect(tabId as EkologiSubTabId)}
          categories={EKOLOGI_CATEGORIES}
        />

        {/* 2. Desktop 2-Column Sticky Sidebar Layout (>= lg, standar WaliKelas / Kaprog) */}
        <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-5 items-start">
          {/* Left Sticky Sidebar */}
          <aside className="hidden lg:block self-start space-y-2.5 pb-12">
            {/* Compact Emerald Identity Mini Card */}
            <div className={cn("p-3 rounded-2xl text-white shadow-xs space-y-2 border relative overflow-hidden", getEcosystemTokens('ekologi').heroBorder)} style={{ background: getEcosystemTokens('ekologi').heroBg }}>
              <div
                className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none"
                aria-hidden="true"
              />
              <div className="flex items-center gap-2.5 relative z-10">
                <div className="w-9 h-9 rounded-xl bg-white/20 border border-white/30 text-white flex items-center justify-center shrink-0 shadow-2xs">
                  <Leaf className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-100/90 block leading-tight">
                    Koordinator Ekologi
                  </span>
                  <h2 className="text-xs font-black text-white tracking-wide truncate uppercase">
                    Adiwiyata &amp; GPBLHS
                  </h2>
                </div>
              </div>

              <div className="pt-1.5 border-t border-white/20 flex items-center justify-between text-[10.5px] text-white/90 relative z-10">
                <span className="font-medium text-emerald-100/85">Kader Aktif</span>
                <span className="font-bold text-white font-mono text-[10px] bg-white/20 border border-white/25 px-2 py-0.5 rounded-md">
                  {totalKader} ({rasioKader}%)
                </span>
              </div>
            </div>

            {/* Academic Filter Toolbar (Sidebar Variant SSOT) */}
            <AcademicFilterToolbar
              {...filter.toolbarProps}
              variant="sidebar"
            />

            {/* Vertical Categorized Sub-Tab Navigation */}
            <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
              {EKOLOGI_CATEGORIES.map((cat, idx) => {
                const catTabs = navTabs.filter((t) => t.category === cat.id);
                if (catTabs.length === 0) return null;
                const CatIcon = cat.icon;

                return (
                  <React.Fragment key={cat.id}>
                    {idx > 0 && (
                      <div className="border-t border-slate-100 dark:border-slate-800/80 mx-1.5" />
                    )}

                    <div className="space-y-0.5">
                      <div className="px-2.5 pt-1 pb-0.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        <span className={cn('flex items-center gap-1.5', cat.iconColor)}>
                          <CatIcon className="w-3 h-3" />
                          {cat.label}
                        </span>
                        {cat.badge && (
                          <span className={cn('text-[9px] px-1.5 py-0.2 rounded font-bold', cat.badgeColor)}>
                            {cat.badge}
                          </span>
                        )}
                      </div>

                      {catTabs.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.id;

                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => handleTabSelect(tab.id)}
                            className={cn(
                              'w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left',
                              isActive
                                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-xs font-bold'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{tab.label}</span>
                            </div>

                            {tab.badge !== undefined && (
                              <span
                                className={cn(
                                  'px-1.5 py-0.2 rounded-full text-[10px] font-bold min-w-4 text-center shrink-0',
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
                    </div>
                  </React.Fragment>
                );
              })}
            </nav>

            {/* Compact Quick Actions (PDF, Excel & Refresh) */}
            <div className="p-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1.5">
              <Button
                type="button"
                size="sm"
                onClick={() => setIsPrintOpen(true)}
                className="w-full h-8 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" />
                Cetak Portofolio PDF
              </Button>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleExportExcel}
                  disabled={isExporting}
                  className="flex-1 h-7 text-[11px] font-semibold rounded-xl border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-300 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 mr-1" />
                  Excel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleRefresh}
                  disabled={isRefreshing || fetchingOverview}
                  className="h-7 px-2.5 rounded-xl border-slate-200 dark:border-slate-800 cursor-pointer"
                  title="Muat ulang data Ekologi"
                  aria-label="Muat ulang data Ekologi"
                >
                  <RefreshCw className={cn('w-3.5 h-3.5', (isRefreshing || fetchingOverview) && 'animate-spin')} />
                </Button>
              </div>
            </div>
          </aside>

          {/* Right Wide Main Content Canvas (100% DRY via Universal EkologiMonitoringView) */}
          <main className="min-w-0">
            {activeTab === 'proker_divisi' ? (
              <React.Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat Program Kerja...</div>}>
                <ProkerDivisiView
                  divisionScope="EKOLOGI"
                  tahunPelajaranId={effectiveTpId || undefined}
                  hideLayout={true}
                />
              </React.Suspense>
            ) : (
              <EkologiMonitoringView
                roleMode="koordinator"
                tahunPelajaranId={effectiveTpId}
                semesterId={effectiveSemesterId}
                kelasId={effectiveKelasId}
                kelasNama={filter.selectedKelasLabel}
                externalKelasOptions={filter.kelasOptions}
                controlledSubTab={activeTab}
                onSelectSubTab={handleTabSelect}
                hideHeader
                hideFilterToolbar
                hideSubTabs
                externalPrintOpen={isPrintOpen}
                onExternalPrintClose={() => setIsPrintOpen(false)}
              />
            )}
          </main>
        </div>
      </div>
    </InfraErrorBoundary>
  );
});

EkologiDashboard.displayName = 'EkologiDashboard';
