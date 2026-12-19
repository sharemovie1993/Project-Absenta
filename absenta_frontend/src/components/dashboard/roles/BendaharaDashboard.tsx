import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Coins,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Menu,
  Plus,
  Printer,
  ReceiptText,
  Trash2,
  Wallet,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { cn } from '@/lib/utils';
import { useCapabilities } from '@/hooks/useCapabilities';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { Button, Loader, Modal } from '@/components/ui';
import { UniversalMobileSubtabSidebar } from './common/UniversalMobileSubtabSidebar';
import { useMobileSubtabSidebar, type UniversalSubtabCategory, type UniversalSubtabItem } from './common/subtabSidebarStore';
import {
  perencanaanApi,
  SUMBER_DANA_LABELS,
  type BkuTransaksiItem,
  type SumberDanaCode,
} from '@/api/perencanaan.api';

const PerencanaanSekolahView = lazy(() =>
  import('@/components/perencanaan/PerencanaanSekolahView').then((m) => ({
    default: m.PerencanaanSekolahView,
  }))
);
const BkuPrintModal = lazy(() => import('@/components/bendahara/BkuPrintModal'));

export interface BendaharaDashboardProps {
  defaultFundScope?: 'ALL' | 'BOS' | 'BOPD';
}

type BendaharaTab = 'ringkasan' | 'bku' | 'rkas';

const VALID_TABS: BendaharaTab[] = ['ringkasan', 'bku', 'rkas'];

const formatRp = (val: number): string =>
  `Rp ${Math.round(val || 0).toLocaleString('id-ID')}`;

export const BendaharaDashboard: React.FC<BendaharaDashboardProps> = ({ defaultFundScope }) => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isBendaharaBos, isBendaharaBopd, isAdmin, isKepsek } = useCapabilities();
  const filter = useAcademicFilter({ enableTp: true });
  const effectiveTpId = filter.values.tahunPelajaranId || undefined;
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } =
    useMobileSubtabSidebar('bendahara');

  const canSwitchAllFunds = isAdmin || isKepsek || (isBendaharaBos && isBendaharaBopd);

  const initialScope: 'ALL' | 'BOS' | 'BOPD' = useMemo(() => {
    if (defaultFundScope) return defaultFundScope;
    if (isBendaharaBos && !isBendaharaBopd && !isAdmin && !isKepsek) return 'BOS';
    if (isBendaharaBopd && !isBendaharaBos && !isAdmin && !isKepsek) return 'BOPD';
    return 'ALL';
  }, [defaultFundScope, isBendaharaBos, isBendaharaBopd, isAdmin, isKepsek]);

  const subtabParam = searchParams.get('subtab') as BendaharaTab | null;
  const [activeTab, setActiveTab] = useState<BendaharaTab>(
    subtabParam && VALID_TABS.includes(subtabParam) ? subtabParam : 'ringkasan'
  );
  const [visitedTabs, setVisitedTabs] = useState<Set<BendaharaTab>>(
    () => new Set([subtabParam && VALID_TABS.includes(subtabParam) ? subtabParam : 'ringkasan'])
  );

  useEffect(() => {
    if (subtabParam && VALID_TABS.includes(subtabParam) && subtabParam !== activeTab) {
      setActiveTab(subtabParam);
      setVisitedTabs((prev) => new Set(prev).add(subtabParam));
    }
  }, [subtabParam, activeTab]);

  const handleSelectTab = (tabId: BendaharaTab) => {
    setActiveTab(tabId);
    setVisitedTabs((prev) => new Set(prev).add(tabId));
    setIsMobileSidebarOpen(false);
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'bendahara');
    if (tabId === 'ringkasan') next.delete('subtab');
    else next.set('subtab', tabId);
    setSearchParams(next, { replace: true });
  };

  const [fundScope, setFundScope] = useState<'ALL' | 'BOS' | 'BOPD'>(initialScope);
  const [triwulanFilter, setTriwulanFilter] = useState<number | undefined>(undefined);
  const [isBkuModalOpen, setIsBkuModalOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);

  // Modal CRUD form state BKU
  const [jenis, setJenis] = useState<'PENERIMAAN' | 'PENGELUARAN'>('PENGELUARAN');
  const [metode, setMetode] = useState<'BANK' | 'TUNAI'>('BANK');
  const [sumberDana, setSumberDana] = useState<SumberDanaCode>(
    initialScope === 'BOPD' ? 'BOPD' : 'BOS_REGULER'
  );
  const [rkasId, setRkasId] = useState('');
  const [tanggal, setTanggal] = useState(() => new Date().toISOString().slice(0, 10));
  const [nomorBukti, setNomorBukti] = useState('');
  const [uraian, setUraian] = useState('');
  const [nominal, setNominal] = useState(0);
  const [pajakPpn, setPajakPpn] = useState(0);
  const [pajakPph, setPajakPph] = useState(0);
  const [ntpnPajak, setNtpnPajak] = useState('');

  useEffect(() => {
    if (fundScope === 'BOPD') setSumberDana('BOPD');
    else if (fundScope === 'BOS' && sumberDana === 'BOPD') setSumberDana('BOS_REGULER');
  }, [fundScope, sumberDana]);

  const { data: bku, isLoading } = useQuery({
    queryKey: ['bendahara-bku-workspace', effectiveTpId, fundScope, triwulanFilter],
    queryFn: () =>
      perencanaanApi.getBkuWorkspace({
        tahunPelajaranId: effectiveTpId,
        sumberDana: fundScope,
        triwulan: triwulanFilter,
      }),
    staleTime: 60 * 1000,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['bendahara-bku-workspace'] });
    void queryClient.invalidateQueries({ queryKey: ['perencanaan-workspace'] });
    void queryClient.invalidateQueries({ queryKey: ['pkks-workspace'] });
  };

  const createBkuMut = useMutation({
    mutationFn: (payload: Partial<BkuTransaksiItem>) => perencanaanApi.createBku(payload),
    onSuccess: () => {
      toast.success('Transaksi BKU tersimpan & realisasi RKAS otomatis diperbarui');
      setUraian('');
      setNomorBukti('');
      setNominal(0);
      setPajakPpn(0);
      setPajakPph(0);
      setNtpnPajak('');
      setRkasId('');
      setIsBkuModalOpen(false);
      invalidateAll();
    },
    onError: () => toast.error('Gagal menyimpan transaksi BKU'),
  });

  const deleteBkuMut = useMutation({
    mutationFn: (id: string) => perencanaanApi.deleteBku(id),
    onSuccess: () => {
      toast.success('Transaksi BKU dihapus & realisasi RKAS disinkronkan');
      invalidateAll();
    },
  });

  const tpId = bku?.tahun_pelajaran?.id || effectiveTpId || '';
  const tpNama = bku?.tahun_pelajaran?.tahun || 'Aktif';
  const canEdit = Boolean(bku?.can_manage);

  const fundScopeLabel =
    fundScope === 'BOS'
      ? 'Dana BOS'
      : fundScope === 'BOPD'
        ? 'Dana BOPD'
        : 'BOS & BOPD';

  const signerPositionCode: 'BENDAHARA_BOS' | 'BENDAHARA_BOPD' =
    fundScope === 'BOPD' || (isBendaharaBopd && !isBendaharaBos)
      ? 'BENDAHARA_BOPD'
      : 'BENDAHARA_BOS';

  const categories: UniversalSubtabCategory[] = useMemo(
    () => [
      { id: 'kontrol', label: 'Kontrol', icon: Wallet },
      { id: 'penatausahaan', label: 'Penatausahaan', icon: ReceiptText },
    ],
    []
  );

  const navTabs: UniversalSubtabItem[] = useMemo(
    () => [
      { id: 'ringkasan', label: 'Ringkasan', shortLabel: 'Ringkasan', category: 'kontrol', icon: Wallet },
      {
        id: 'bku',
        label: 'Buku Kas Umum',
        shortLabel: 'BKU',
        category: 'penatausahaan',
        icon: ReceiptText,
        badge: bku?.transactions.length || undefined,
      },
      {
        id: 'rkas',
        label: 'RKJM / RKT / RKAS',
        shortLabel: 'RKAS',
        category: 'penatausahaan',
        icon: FileSpreadsheet,
      },
    ],
    [bku?.transactions.length]
  );

  const handleSubmitBku = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tpId) {
      toast.error('Tahun pelajaran aktif belum ditemukan');
      return;
    }
    if (!uraian.trim() || nominal <= 0) {
      toast.error('Uraian dan nominal transaksi wajib diisi');
      return;
    }
    createBkuMut.mutate({
      tahun_pelajaran_id: tpId,
      rkas_anggaran_id: jenis === 'PENGELUARAN' && rkasId ? rkasId : null,
      sumber_dana: sumberDana,
      jenis,
      metode,
      tanggal,
      nomor_bukti: nomorBukti.trim() || null,
      uraian: uraian.trim(),
      nominal,
      pajak_ppn: pajakPpn,
      pajak_pph: pajakPph,
      ntpn_pajak: ntpnPajak.trim() || null,
    });
  };

  if (isLoading || !bku) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3">
        <Loader text="Memuat Dashboard Bendahara BOS / BOPD..." />
      </div>
    );
  }

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* Mobile Header Bar */}
      <div className="flex lg:hidden items-center justify-between gap-2 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={openMobileSidebar}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer"
        >
          <Menu className="w-4 h-4" />
          <span>Menu Bendahara</span>
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPrintOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> BKU
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setIsBkuModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Transaksi
            </button>
          )}
        </div>
      </div>

      {/* Universal Mobile Subtab Sidebar Drawer */}
      <UniversalMobileSubtabSidebar
        isOpen={isMobileSidebarOpen}
        onClose={() => setIsMobileSidebarOpen(false)}
        title="Bendahara Sekolah"
        subtitle={`${fundScopeLabel} • TP ${tpNama}`}
        roleBadge="BENDAHARA"
        scope="bendahara"
        roleIcon={Landmark}
        tabs={navTabs}
        activeTab={activeTab}
        onSelectTab={(tabId) => handleSelectTab(tabId as BendaharaTab)}
        categories={categories}
      />

      {/* Desktop 2-Column Layout (Identik dengan Kaprog / Kurikulum / Admin) */}
      <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
        {/* Left Sidebar Controls */}
        <aside className="hidden lg:block sticky top-20 max-h-[calc(100vh-5.5rem)] overflow-y-auto overscroll-contain role-dashboard-sidebar-scroll pr-1.5 space-y-3 pb-12">
          {/* Identity Card */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-700 via-teal-700 to-slate-800 text-white shadow-xs space-y-2.5 border border-emerald-600/40">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-100/90 block leading-tight">
                  Penatausahaan
                </span>
                <h2 className="text-xs font-black text-white uppercase truncate">
                  Bendahara {fundScopeLabel}
                </h2>
              </div>
            </div>

            {canSwitchAllFunds && (
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-white/10 text-[10px] font-bold">
                {(
                  [
                    { id: 'ALL' as const, label: 'Semua' },
                    { id: 'BOS' as const, label: 'BOS' },
                    { id: 'BOPD' as const, label: 'BOPD' },
                  ]
                )?.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFundScope(opt.id)}
                    className={cn(
                      'py-1 rounded-md cursor-pointer transition-colors text-center',
                      fundScope === opt.id ? 'bg-white text-emerald-900' : 'text-white/80 hover:text-white'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Academic Filter Toolbar (Sidebar Variant SSOT) */}
          <AcademicFilterToolbar {...filter.toolbarProps} variant="sidebar" />

          {/* Sidebar Navigation Menu */}
          <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2.5">
            {categories?.map((cat, idx) => {
              const catTabs = navTabs.filter((t) => t.category === cat.id);
              if (catTabs.length === 0) return null;
              return (
                <React.Fragment key={cat.id}>
                  {idx > 0 && <div className="border-t border-slate-100 dark:border-slate-800/80 mx-1.5" />}
                  <div className="space-y-0.5">
                    <div className="px-2.5 pt-1 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {cat.label}
                    </div>
                    {catTabs?.map((t) => {
                      const Icon = t.icon;
                      const isActive = activeTab === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleSelectTab(t.id as BendaharaTab)}
                          className={cn(
                            'w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer text-left',
                            isActive
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          )}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{t.label}</span>
                          </span>
                          {t.badge !== undefined && (
                            <span
                              className={cn(
                                'px-1.5 py-0.5 rounded-full text-[10px] font-black',
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                              )}
                            >
                              {t.badge}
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

        {/* Main Content Canvas */}
        <main className="min-w-0 w-full space-y-4">
          {/* TAB 1: RINGKASAN */}
          {visitedTabs.has('ringkasan') && (
            <div className={cn('space-y-4', activeTab === 'ringkasan' ? 'block' : 'hidden')}>
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-black text-slate-900 dark:text-white">
                    Ringkasan Penatausahaan — {fundScopeLabel}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tahun Pelajaran {tpNama} • Terintegrasi otomatis ke RKAS &amp; Pilar 2 PKKS
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPrintOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak BKU</span>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setIsBkuModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Catat Transaksi</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-[11px] font-bold text-slate-500">Pagu RKAS ({fundScope})</div>
                  <div className="text-lg font-black text-slate-900 dark:text-white truncate">
                    {formatRp(bku.summary.total_pagu_rkas)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Serapan: <strong className="text-emerald-600">{bku.summary.persen_serapan}%</strong>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                    <ArrowDownCircle className="w-3.5 h-3.5 text-emerald-600" /> Dana Diterima
                  </div>
                  <div className="text-lg font-black text-emerald-700 dark:text-emerald-400 truncate">
                    {formatRp(bku.summary.total_penerimaan)}
                  </div>
                  <div className="text-[11px] text-slate-500">Pencairan masuk rekening</div>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                    <ArrowUpCircle className="w-3.5 h-3.5 text-rose-500" /> Realisasi Belanja
                  </div>
                  <div className="text-lg font-black text-rose-600 dark:text-rose-400 truncate">
                    {formatRp(bku.summary.total_pengeluaran)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Pajak: {formatRp(bku.summary.total_pajak_ppn + bku.summary.total_pajak_pph)}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5 text-indigo-600" /> Saldo Kas Akhir
                  </div>
                  <div className="text-lg font-black text-indigo-700 dark:text-indigo-400 truncate">
                    {formatRp(bku.summary.saldo_akhir)}
                  </div>
                  <div className="text-[11px] text-slate-500">{bku.summary.total_transaksi} transaksi</div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-700 dark:text-slate-200">Progres Serapan RKAS</span>
                  <span className="text-emerald-600">{bku.summary.persen_serapan}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, bku.summary.persen_serapan)}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: BUKU KAS UMUM (BKU) */}
          {visitedTabs.has('bku') && (
            <div className={cn('space-y-4', activeTab === 'bku' ? 'block' : 'hidden')}>
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-black text-slate-900 dark:text-white">
                      Buku Kas Umum ({bku.transactions.length} Transaksi)
                    </h2>
                    <p className="text-[11px] text-slate-500">{fundScopeLabel} • TP {tpNama}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                      {([undefined, 1, 2, 3, 4] as const)?.map((tw) => (
                        <button
                          key={tw ?? 'all'}
                          type="button"
                          onClick={() => setTriwulanFilter(tw)}
                          className={cn(
                            'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer',
                            triwulanFilter === tw
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          )}
                        >
                          {tw ? `TW ${tw}` : 'Semua'}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintOpen(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> Cetak
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setIsBkuModalOpen(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Catat Transaksi
                      </button>
                    )}
                  </div>
                </div>

                {bku.transactions.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">
                    Belum ada transaksi BKU tercatat pada filter ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {bku.transactions?.map((tx) => (
                      <div
                        key={tx.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded text-[10px] font-bold',
                                tx.jenis === 'PENERIMAAN'
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              )}
                            >
                              {tx.jenis}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                              {SUMBER_DANA_LABELS[tx.sumber_dana] || tx.sumber_dana}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {new Date(tx.tanggal).toLocaleDateString('id-ID')} • TW {tx.triwulan}
                              {tx.nomor_bukti ? ` • ${tx.nomor_bukti}` : ''}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">{tx.uraian}</div>
                          {tx.RkasAnggaran?.uraian && (
                            <div className="text-[11px] text-slate-500">RKAS: {tx.RkasAnggaran.uraian}</div>
                          )}
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div
                              className={cn(
                                'text-xs font-black font-mono',
                                tx.jenis === 'PENERIMAAN' ? 'text-emerald-600' : 'text-rose-600'
                              )}
                            >
                              {tx.jenis === 'PENERIMAAN' ? '+' : '-'} {formatRp(tx.nominal)}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              Saldo: {formatRp(tx.saldo_berjalan || 0)}
                            </div>
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => deleteBkuMut.mutate(tx.id)}
                              aria-label="Hapus transaksi BKU"
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: RKJM / RKT / RKAS (REUSE PerencanaanSekolahView) */}
          {visitedTabs.has('rkas') && (
            <div className={cn(activeTab === 'rkas' ? 'block' : 'hidden')}>
              <Suspense fallback={<Loader text="Memuat RKJM / RKT / RKAS..." />}>
                <PerencanaanSekolahView hideLayout tahunPelajaranId={effectiveTpId} />
              </Suspense>
            </div>
          )}
        </main>
      </div>

      {/* MODAL CRUD: CATAT TRANSAKSI BKU */}
      <Modal
        isOpen={isBkuModalOpen}
        onClose={() => setIsBkuModalOpen(false)}
        title={`Catat Transaksi BKU — ${fundScopeLabel}`}
        size="2xl"
      >
        <form onSubmit={handleSubmitBku} className="space-y-3.5 max-h-[80vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Jenis Transaksi
              </label>
              <select
                value={jenis}
                onChange={(e) => setJenis(e.target.value as 'PENERIMAAN' | 'PENGELUARAN')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold"
              >
                <option value="PENGELUARAN">Pengeluaran (Belanja)</option>
                <option value="PENERIMAAN">Penerimaan (Dana Masuk)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Sumber Dana
              </label>
              <select
                value={sumberDana}
                onChange={(e) => setSumberDana(e.target.value as SumberDanaCode)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              >
                {Object.entries(SUMBER_DANA_LABELS)?.map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tanggal
              </label>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Metode &amp; No. Bukti / SPJ
              </label>
              <div className="flex gap-1.5">
                <select
                  value={metode}
                  onChange={(e) => setMetode(e.target.value as 'BANK' | 'TUNAI')}
                  className="w-24 px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold"
                >
                  <option value="BANK">Bank</option>
                  <option value="TUNAI">Tunai</option>
                </select>
                <input
                  type="text"
                  value={nomorBukti}
                  onChange={(e) => setNomorBukti(e.target.value)}
                  placeholder="BKU-001"
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
            </div>
          </div>

          {jenis === 'PENGELUARAN' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tautkan ke Komponen RKAS (Otomatis Update Serapan)
              </label>
              <select
                value={rkasId}
                onChange={(e) => {
                  const id = e.target.value;
                  setRkasId(id);
                  const found = bku.rkas_options.find((r) => r.id === id);
                  if (found) {
                    setSumberDana(found.sumber_dana);
                    if (!uraian.trim()) setUraian(found.uraian);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              >
                <option value="">-- Opsional: Pilih Komponen RKAS --</option>
                {bku.rkas_options?.map((r) => (
                  <option key={r.id} value={r.id}>
                    [{SUMBER_DANA_LABELS[r.sumber_dana]}] {r.uraian} (Pagu: {formatRp(r.total_anggaran)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Uraian Transaksi
              </label>
              <input
                type="text"
                value={uraian}
                onChange={(e) => setUraian(e.target.value)}
                placeholder="Misal: Pembelian Bahan Praktik TKJ / Pencairan Tahap 1"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Nominal (Rp)
              </label>
              <input
                type="number"
                min={0}
                value={nominal}
                onChange={(e) => setNominal(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold"
              />
            </div>
          </div>

          {jenis === 'PENGELUARAN' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Pajak PPN (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={pajakPpn}
                  onChange={(e) => setPajakPpn(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Pajak PPh 21/22/23 (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={pajakPph}
                  onChange={(e) => setPajakPph(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  NTPN Pajak (Opsional)
                </label>
                <input
                  type="text"
                  value={ntpnPajak}
                  onChange={(e) => setNtpnPajak(e.target.value)}
                  placeholder="16 digit NTPN..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsBkuModalOpen(false)}
              className="rounded-xl text-xs font-bold"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={createBkuMut.isPending}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              {createBkuMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Simpan Transaksi</span>
            </Button>
          </div>
        </form>
      </Modal>

      {printOpen && (
        <Suspense fallback={<Loader text="Menyiapkan Pratinjau Cetak BKU..." />}>
          <BkuPrintModal
            isOpen={printOpen}
            onClose={() => setPrintOpen(false)}
            bku={bku}
            fundScopeLabel={fundScopeLabel}
            signerPositionCode={signerPositionCode}
            triwulanFilter={triwulanFilter}
          />
        </Suspense>
      )}
    </div>
  );
};

export default BendaharaDashboard;
