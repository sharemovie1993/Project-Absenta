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
  ChevronLeft,
  ChevronRight,
  UserCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { getToolmanStats } from '@/api/dashboard.api';
import { getJurusanList } from '@/api/academic/jurusan.api';
import { useCapabilities } from '@/hooks/useCapabilities';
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
  const { isAdmin } = useCapabilities();
  const canSwitchJurusan = Boolean(isAdmin);
  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab') as ToolmanTabId | null;
  const jurusanIdParam = searchParams.get('jurusanId') || '';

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

  // Khusus Admin: daftar jurusan untuk selektor Lab/Bengkel + navigasi maju-mundur
  const { data: adminJurusanListRes } = useQuery({
    queryKey: ['toolman-admin-jurusan-list'],
    queryFn: () => getJurusanList(1, 100),
    enabled: canSwitchJurusan,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const adminJurusanOptions = useMemo(() => {
    if (!canSwitchJurusan) return [];
    const sorted = [...(adminJurusanListRes?.data || [])].sort((a, b) =>
      (a.nama || '').localeCompare(b.nama || '', 'id')
    );
    return [
      { id: '', label: 'Semua Lab / Bengkel' },
      ...sorted.map((j) => ({
        id: j.id,
        label: `${j.nama}${j.singkatan || j.kode ? ` (${j.singkatan || j.kode})` : ''}`,
      })),
    ];
  }, [canSwitchJurusan, adminJurusanListRes]);

  const [selectedAdminJurusanId, setSelectedAdminJurusanId] = useState<string>(jurusanIdParam);

  useEffect(() => {
    if (!canSwitchJurusan) return;
    if (jurusanIdParam !== selectedAdminJurusanId) {
      setSelectedAdminJurusanId(jurusanIdParam);
    }
  }, [canSwitchJurusan, jurusanIdParam, selectedAdminJurusanId]);

  const handleSelectAdminJurusan = useCallback((nextId: string) => {
    if (!canSwitchJurusan) return;
    setSelectedAdminJurusanId(nextId);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextId) {
        next.set('jurusanId', nextId);
      } else {
        next.delete('jurusanId');
      }
      return next;
    }, { replace: true });
  }, [canSwitchJurusan, setSearchParams]);

  const activeAdminOptionIndex = useMemo(() => {
    if (!canSwitchJurusan || adminJurusanOptions.length === 0) return 0;
    const idx = adminJurusanOptions.findIndex((o) => o.id === selectedAdminJurusanId);
    return idx >= 0 ? idx : 0;
  }, [canSwitchJurusan, adminJurusanOptions, selectedAdminJurusanId]);

  const handlePrevJurusan = useCallback(() => {
    if (!canSwitchJurusan || adminJurusanOptions.length <= 1) return;
    const prevIdx = (activeAdminOptionIndex - 1 + adminJurusanOptions.length) % adminJurusanOptions.length;
    handleSelectAdminJurusan(adminJurusanOptions[prevIdx].id);
  }, [canSwitchJurusan, adminJurusanOptions, activeAdminOptionIndex, handleSelectAdminJurusan]);

  const handleNextJurusan = useCallback(() => {
    if (!canSwitchJurusan || adminJurusanOptions.length <= 1) return;
    const nextIdx = (activeAdminOptionIndex + 1) % adminJurusanOptions.length;
    handleSelectAdminJurusan(adminJurusanOptions[nextIdx].id);
  }, [canSwitchJurusan, adminJurusanOptions, activeAdminOptionIndex, handleSelectAdminJurusan]);

  const effectiveJurusanId = canSwitchJurusan ? (selectedAdminJurusanId || undefined) : undefined;

  // Data Queries (Scoped per Jurusan/Bengkel)
  const {
    data: toolmanStatsData,
    isLoading: loadingStats,
    refetch: refetchStats,
  } = useQuery<ToolmanStats | null>({
    queryKey: ['dashboard', 'toolman', 'stats', effectiveJurusanId || 'ALL'],
    queryFn: async () => {
      try {
        const dashRes = await getToolmanStats(
          effectiveJurusanId ? { jurusan_id: effectiveJurusanId } : undefined
        );
        const rawDash = dashRes?.data || {};

        return {
          tools_borrowed: rawDash.tools_borrowed ?? rawDash.toolsBorrowed ?? 0,
          tools_available: rawDash.tools_available ?? rawDash.toolsAvailable ?? 0,
          damaged_reports: rawDash.damaged_reports ?? rawDash.damagedReports ?? 0,
          total_tools: rawDash.total_tools ?? 0,
          unit_info: rawDash.unit_info ?? null,
          toolman_officers: rawDash.toolman_officers ?? [],
          active_loans: rawDash.active_loans ?? [],
          pending_maintenance: rawDash.pending_maintenance ?? [],
        };
      } catch {
        return null;
      }
    },
    staleTime: 2 * 60 * 1000,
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

        {/* Selektor Jurusan / Bengkel Mobile (Khusus Admin — Tidak Tampil untuk Toolman) */}
        {canSwitchJurusan && adminJurusanOptions.length > 1 && (
          <div className="lg:hidden p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-teal-900/50 shadow-xs flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevJurusan}
              aria-label="Bengkel/Jurusan sebelumnya"
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              value={selectedAdminJurusanId}
              onChange={(e) => handleSelectAdminJurusan(e.target.value)}
              aria-label="Pilih Lab atau Bengkel Jurusan"
              className="flex-1 min-w-0 h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            >
              {adminJurusanOptions.map((opt) => (
                <option key={opt.id || 'all'} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 px-1 shrink-0">
              {activeAdminOptionIndex + 1}/{adminJurusanOptions.length}
            </span>
            <button
              type="button"
              onClick={handleNextJurusan}
              aria-label="Bengkel/Jurusan berikutnya"
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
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
                  <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase drop-shadow-2xs truncate" title={stats?.unit_info?.nama || 'Toolman'}>
                    {stats?.unit_info?.singkatan || stats?.unit_info?.nama || 'Toolman'}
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

              {/* Info Petugas Toolman yang Ditugaskan pada Jurusan/Bengkel Terpilih */}
              {stats?.toolman_officers && stats.toolman_officers.length > 0 && (
                <div className="pt-2 border-t border-white/20 space-y-1 relative z-10">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-teal-100/80 flex items-center gap-1">
                    <UserCheck className="w-3 h-3" />
                    Petugas Toolman ({stats.toolman_officers.length})
                  </span>
                  <div className="text-[11px] font-semibold text-white/95 leading-snug truncate" title={stats.toolman_officers.map((o) => o.name).join(', ')}>
                    {stats.toolman_officers.slice(0, 2).map((o) => o.name).join(', ')}
                    {stats.toolman_officers.length > 2 ? ` +${stats.toolman_officers.length - 2}` : ''}
                  </div>
                </div>
              )}

              {/* Selektor Jurusan/Bengkel & Navigasi Maju-Mundur (Khusus Admin — Tidak Tampil untuk Toolman) */}
              {canSwitchJurusan && adminJurusanOptions.length > 1 && (
                <div className="pt-2.5 border-t border-white/20 space-y-2 relative z-10">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-100/90">
                      Pilih Lab / Jurusan
                    </span>
                    <span className="text-[10px] font-mono font-bold text-white/90 bg-black/20 px-1.5 py-0.5 rounded">
                      {activeAdminOptionIndex + 1} / {adminJurusanOptions.length}
                    </span>
                  </div>
                  <select
                    value={selectedAdminJurusanId}
                    onChange={(e) => handleSelectAdminJurusan(e.target.value)}
                    aria-label="Pilih Lab atau Bengkel Jurusan"
                    className="w-full h-8 px-2 rounded-lg bg-white/95 text-slate-900 text-[11px] font-bold border border-white/40 focus:outline-none focus:ring-2 focus:ring-teal-300/60 cursor-pointer"
                  >
                    {adminJurusanOptions.map((opt) => (
                      <option key={opt.id || 'all'} value={opt.id} className="text-slate-900 bg-white">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handlePrevJurusan}
                      aria-label="Bengkel/Jurusan sebelumnya"
                      className="h-7 px-2 rounded-lg bg-white/15 hover:bg-white/25 active:bg-white/30 border border-white/20 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Sebelumnya</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleNextJurusan}
                      aria-label="Bengkel/Jurusan berikutnya"
                      className="h-7 px-2 rounded-lg bg-white/15 hover:bg-white/25 active:bg-white/30 border border-white/20 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <span>Berikutnya</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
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
