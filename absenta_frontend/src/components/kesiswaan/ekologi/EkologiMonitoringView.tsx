import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  BarChart3,
  Eye,
  FileSpreadsheet,
  Leaf,
  MapPin,
  Network,
  Printer,
  Recycle,
  Sprout,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { cn } from '@/lib/utils';
import { ekologiApi, type EkologiRekapRow } from '@/api/kesiswaan/ekologi.api';
import {
  EKOLOGI_ROLE_VISIBLE_TABS,
  resolveEkologiPermissions,
  type EkologiRoleMode,
  type EkologiSubTabId,
} from './ekologiRoles';

// Lazy-load ALL heavy sub-tabs & print modal (Zero Initial Network Chunk Leak)
const EkologiOverviewSection = React.lazy(() =>
  import('./EkologiOverviewSection').then((m) => ({ default: m.EkologiOverviewSection }))
);
const EkologiZonaInspeksiSection = React.lazy(() =>
  import('./EkologiZonaInspeksiSection').then((m) => ({ default: m.EkologiZonaInspeksiSection }))
);
const EkologiBankSampahSection = React.lazy(() =>
  import('./EkologiBankSampahSection').then((m) => ({ default: m.EkologiBankSampahSection }))
);
const EkologiTanamanSection = React.lazy(() =>
  import('./EkologiTanamanSection').then((m) => ({ default: m.EkologiTanamanSection }))
);
const EkologiKaderAksiSection = React.lazy(() =>
  import('./EkologiKaderAksiSection').then((m) => ({ default: m.EkologiKaderAksiSection }))
);
const EkologiRekapConfigSection = React.lazy(() =>
  import('./EkologiRekapConfigSection').then((m) => ({ default: m.EkologiRekapConfigSection }))
);
const EkologiPortfolioPrintModal = React.lazy(() =>
  import('./EkologiPortfolioPrintModal').then((m) => ({ default: m.EkologiPortfolioPrintModal }))
);
const EkologiKepanitiaanSection = React.lazy(() =>
  import('./EkologiKepanitiaanSection').then((m) => ({ default: m.EkologiKepanitiaanSection }))
);

export type { EkologiRoleMode, EkologiSubTabId };

export interface UniversalEkologiViewProps {
  // 1. Context & Scope Injections
  jurusanId?: string;
  jurusanNama?: string;
  kelasId?: string;
  kelasNama?: string;
  guruId?: string;
  tahunPelajaranId?: string;
  tahunAjaran?: string;
  semesterId?: string;

  // 2. Role & Display Modifiers (Standard Universal Role-Ready View)
  roleMode?: EkologiRoleMode;
  defaultSubTab?: EkologiSubTabId;
  controlledSubTab?: EkologiSubTabId;
  onSelectSubTab?: (tabId: EkologiSubTabId) => void;
  isModal?: boolean;
  hideLayout?: boolean;
  hideHeader?: boolean;
  hideFilterToolbar?: boolean;
  hideSubTabs?: boolean;
  readOnly?: boolean;
  externalKelasOptions?: Array<{ value: string; label: string }>;
  externalPrintOpen?: boolean;
  onExternalPrintClose?: () => void;

  // 3. Callbacks
  onClose?: () => void;

  // Backward-compatible aliases
  isEmbedded?: boolean;
  lockedKelasId?: string;
  lockedKelasName?: string;
}

export type EkologiMonitoringViewProps = UniversalEkologiViewProps;

export async function exportEkologiRekapRows(rows: EkologiRekapRow[], kelasLabel?: string): Promise<void> {
  if (rows.length === 0) {
    toast.error('Pilih kelas pada filter terlebih dahulu untuk mengekspor Rekap Excel.');
    return;
  }
  try {
    const { exportDataToExcel } = await import('@/utils/export.utils');
    exportDataToExcel<EkologiRekapRow>(
      rows,
      [
        { header: 'NIS', accessor: (r) => r.nis, width: 14 },
        { header: 'Nama Siswa', accessor: (r) => r.nama_siswa, width: 28 },
        { header: 'Aksi Sah', accessor: (r) => r.total_aksi_verified, width: 12 },
        { header: 'Sampah (kg)', accessor: (r) => r.total_sampah_kg, width: 14 },
        { header: 'Rata Skor Zona', accessor: (r) => r.rata_skor_zona, width: 15 },
        { header: 'Skor Tanaman', accessor: (r) => r.skor_tanaman, width: 14 },
        { header: 'Skor Akhir', accessor: (r) => r.skor_akhir, width: 12 },
        { header: 'Predikat', accessor: (r) => r.predikat, width: 10 },
        { header: 'Narasi Rapor Kokurikuler', accessor: (r) => r.deskripsi_rapor, width: 55 },
      ],
      `Rekap_Ekologi_${(kelasLabel || 'Kelas').replace(/[^a-zA-Z0-9]/g, '_')}`,
      `REKAPITULASI EKOLOGI & ADIWIYATA — ${kelasLabel || 'KELAS'}`
    );
    toast.success('File Excel Rekap Ekologi berhasil diunduh.');
  } catch (err: any) {
    toast.error(err?.message || 'Gagal mengekspor Excel.');
  }
}

const SectionFallback: React.FC = () => (
  <div className="py-12 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 text-center text-xs text-slate-400 animate-pulse">
    Memuat komponen Ekologi &amp; Adiwiyata...
  </div>
);

const ROLE_HEADER_META: Record<EkologiRoleMode, { badge: string; subtitle: string }> = {
  koordinator: {
    badge: 'Koordinator Ekologi',
    subtitle: 'Kendali penuh 6 Aspek PRLH (PermenLHK P.52/2019), Kader, Inspeksi & Rapor Kokurikuler.',
  },
  kesiswaan: {
    badge: 'Kesiswaan',
    subtitle: 'Pembinaan karakter ekologis, verifikasi aksi siswa, kader Adiwiyata & Rapor Kokurikuler.',
  },
  walas: {
    badge: 'Wali Kelas',
    subtitle: 'Pantau capaian ekologi kelas, verifikasi aksi siswa & sempurnakan narasi Rapor Kokurikuler (transaksi dicatat Tim Ekologi).',
  },
  kaprog: {
    badge: 'Kepala Program',
    subtitle: 'Monitoring budaya lingkungan, bengkel/lab ramah lingkungan, & capaian PRLH program keahlian.',
  },
  sarpras: {
    badge: 'Sarana & Prasarana',
    subtitle: 'Master zona ruang, sanitasi, konservasi air/energi, fasilitas Bank Sampah & penghijauan.',
  },
  kurikulum: {
    badge: 'Kurikulum (Pantau Rapor)',
    subtitle: 'Monitoring kesiapan nilai & narasi Kokurikuler Ekologi untuk integrasi Rapor semester.',
  },
  kepsek: {
    badge: 'Kepala Sekolah (Eksekutif)',
    subtitle: 'Ringkasan capaian GPBLHS sekolah, rasio kader, Green Class & Portofolio Adiwiyata.',
  },
};

export const EkologiMonitoringView: React.FC<UniversalEkologiViewProps> = React.memo(({
  jurusanId,
  jurusanNama,
  kelasId,
  kelasNama,
  tahunPelajaranId,
  semesterId,
  roleMode = 'koordinator',
  defaultSubTab,
  controlledSubTab,
  onSelectSubTab,
  isModal = false,
  hideLayout = false,
  hideHeader = false,
  hideFilterToolbar = false,
  hideSubTabs = false,
  readOnly = false,
  externalKelasOptions,
  externalPrintOpen,
  onExternalPrintClose,
  onClose,
  isEmbedded = false,
  lockedKelasId,
  lockedKelasName,
}) => {
  const effectiveLockedKelasId = hideFilterToolbar ? lockedKelasId : (kelasId || lockedKelasId);
  const effectiveLockedKelasName = kelasNama || lockedKelasName;
  const effectiveReadOnly = readOnly || roleMode === 'kepsek' || roleMode === 'kurikulum';
  const isCompactLayout = hideLayout || isEmbedded || hideHeader;

  const perms = useMemo(
    () => resolveEkologiPermissions(roleMode, effectiveReadOnly),
    [roleMode, effectiveReadOnly]
  );

  const visibleSubTabIds = useMemo(
    () => EKOLOGI_ROLE_VISIBLE_TABS[roleMode] || EKOLOGI_ROLE_VISIBLE_TABS.koordinator,
    [roleMode]
  );

  const initialTab: EkologiSubTabId =
    controlledSubTab && visibleSubTabIds.includes(controlledSubTab)
      ? controlledSubTab
      : defaultSubTab && visibleSubTabIds.includes(defaultSubTab)
      ? defaultSubTab
      : visibleSubTabIds[0];

  const [internalSubTab, setInternalSubTab] = useState<EkologiSubTabId>(initialTab);
  const activeSubTab: EkologiSubTabId =
    controlledSubTab && visibleSubTabIds.includes(controlledSubTab) ? controlledSubTab : internalSubTab;

  const [visitedSubTabs, setVisitedSubTabs] = useState<Set<EkologiSubTabId>>(
    () => new Set([initialTab])
  );
  const [isPrintOpen, setIsPrintOpen] = useState(false);

  useEffect(() => {
    if (controlledSubTab && visibleSubTabIds.includes(controlledSubTab)) {
      setVisitedSubTabs((prev) => (prev.has(controlledSubTab) ? prev : new Set(prev).add(controlledSubTab)));
    }
  }, [controlledSubTab, visibleSubTabIds]);

  const handleSelectSubTab = useCallback(
    (tabId: EkologiSubTabId) => {
      if (onSelectSubTab) {
        onSelectSubTab(tabId);
      } else {
        setInternalSubTab(tabId);
      }
      setVisitedSubTabs((prev) => (prev.has(tabId) ? prev : new Set(prev).add(tabId)));
    },
    [onSelectSubTab]
  );

  const isReadOnlyKelas = Boolean(effectiveLockedKelasId);

  const filter = useAcademicFilter({
    enableTp: !hideFilterToolbar && !tahunPelajaranId,
    enableSemester: !hideFilterToolbar && !semesterId,
    enableKelas: !hideFilterToolbar && !isReadOnlyKelas,
    initialTpId: tahunPelajaranId || '',
    initialSemesterId: semesterId || '',
    initialKelasId: effectiveLockedKelasId || '',
    jurusanId: jurusanId || undefined,
    allowAllKelas: !isReadOnlyKelas,
  });

  const resolvedKelasOptions = externalKelasOptions ?? filter.kelasOptions;
  const effectiveTpId = tahunPelajaranId || filter.values.tahunPelajaranId || undefined;
  const effectiveSemesterId = semesterId || filter.values.semesterId || undefined;
  const effectiveKelasId = kelasId || lockedKelasId || filter.values.kelasId || undefined;
  const effectiveKelasLabel =
    effectiveLockedKelasName || filter.selectedKelasLabel || (jurusanNama ? `Jurusan ${jurusanNama}` : '');

  const { data: overview, isLoading: loadingOverview } = useQuery({
    queryKey: ['ekologi-overview', effectiveTpId, effectiveSemesterId, effectiveKelasId, jurusanId],
    queryFn: () =>
      ekologiApi.getOverview({
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemesterId,
        kelas_id: effectiveKelasId,
        jurusan_id: effectiveKelasId ? undefined : jurusanId,
      }),
  });

  const { data: rekapData } = useQuery({
    queryKey: ['ekologi-rekap', effectiveTpId, effectiveSemesterId, effectiveKelasId],
    queryFn: () =>
      ekologiApi.getRekap({
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemesterId,
        kelas_id: effectiveKelasId,
      }),
    enabled: Boolean(effectiveKelasId),
  });

  const handleExportExcel = async () => {
    if (!effectiveKelasId) {
      toast.error('Pilih kelas pada filter terlebih dahulu untuk mengekspor Rekap Excel.');
      return;
    }
    await exportEkologiRekapRows(rekapData?.rows || [], effectiveKelasLabel);
  };

  const allSubTabs: Array<{ id: EkologiSubTabId; label: string; icon: React.FC<{ className?: string }> }> = useMemo(
    () => [
      { id: 'overview', label: 'Overview & PRLH', icon: BarChart3 },
      { id: 'zona', label: 'Zona & Inspeksi', icon: MapPin },
      { id: 'sampah', label: 'Bank Sampah 3R', icon: Recycle },
      { id: 'tanaman', label: 'Pohon & Kebun Asuh', icon: Sprout },
      { id: 'kader_aksi', label: 'Kader & Verifikasi Aksi', icon: Users },
      {
        id: 'rekap',
        label: perms.canManageConfig ? 'Rekap Rapor & Pengaturan' : 'Rekap Rapor',
        icon: Award,
      },
      { id: 'kepanitiaan', label: 'Tim & Kepanitiaan', icon: Network },
    ],
    [perms.canManageConfig]
  );

  const subTabs = useMemo(
    () => allSubTabs.filter((t) => visibleSubTabIds.includes(t.id)),
    [allSubTabs, visibleSubTabIds]
  );

  const roleMeta = ROLE_HEADER_META[roleMode];
  const headerTitle = effectiveLockedKelasName
    ? `Ekologi & Adiwiyata — ${effectiveLockedKelasName}`
    : jurusanNama
    ? `Ekologi & Adiwiyata — ${jurusanNama}`
    : 'Gerakan Peduli & Berbudaya Lingkungan Hidup di Sekolah (GPBLHS)';

  const showFilterToolbar = !hideFilterToolbar && (!tahunPelajaranId || !semesterId || !isReadOnlyKelas);
  const isHeadlessShell = hideHeader && !showFilterToolbar && (hideSubTabs || subTabs.length <= 1);
  const isPrintModalOpen = Boolean(externalPrintOpen || isPrintOpen);
  const handleClosePrintModal = () => {
    setIsPrintOpen(false);
    onExternalPrintClose?.();
  };

  return (
    <div className={cn(isHeadlessShell ? 'space-y-0' : 'space-y-3', isModal && 'p-1 sm:p-1.5')}>
      {/* Compact Header Bar (Disembunyikan saat dijalankan dari Sidebar EkologiDashboard) */}
      {!hideHeader && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-emerald-50/90 via-teal-50/60 to-white dark:from-emerald-950/35 dark:via-teal-950/25 dark:to-slate-900 px-3 py-2 rounded-xl border border-emerald-200/70 dark:border-emerald-900/50">
          <div className="flex items-center gap-2.5 min-w-0">
            {!isCompactLayout && (
              <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                <Leaf className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  {headerTitle}
                </h3>
                <Badge className="bg-emerald-600 text-white text-[10px] px-2 py-0.2">{roleMeta.badge}</Badge>
                {effectiveReadOnly && (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0.2 border-emerald-300 text-emerald-700 dark:text-emerald-300">
                    <Eye className="w-2.5 h-2.5 mr-1" /> Mode Pantau
                  </Badge>
                )}
                {overview && overview.kpi.total_aksi_pending > 0 && visibleSubTabIds.includes('kader_aksi') && (
                  <button
                    type="button"
                    onClick={() => handleSelectSubTab('kader_aksi')}
                    className="px-2 py-0.2 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200 text-[10px] font-bold cursor-pointer hover:bg-amber-200"
                  >
                    {overview.kpi.total_aksi_pending} Aksi Menunggu
                  </button>
                )}
              </div>
              {!isCompactLayout && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{roleMeta.subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportExcel}
              className="h-7 px-2.5 text-[11px] rounded-lg border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300 cursor-pointer"
            >
              <FileSpreadsheet className="w-3 h-3 mr-1" />
              Excel
            </Button>
            {perms.canPrintPortfolio && (
              <Button
                size="sm"
                onClick={() => setIsPrintOpen(true)}
                className="h-7 px-2.5 text-[11px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                <Printer className="w-3 h-3 mr-1" />
                Portofolio PDF
              </Button>
            )}
            {isModal && onClose && (
              <Button size="sm" variant="ghost" onClick={onClose} className="h-7 px-2 text-[11px]">
                <X className="w-3.5 h-3.5 mr-0.5" /> Tutup
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Unified Academic Filter Toolbar (Compact Variant) */}
      {showFilterToolbar && <AcademicFilterToolbar {...filter.toolbarProps} variant="compact" />}

      {/* Compact Modular Sub-Tab Navigation */}
      {!hideSubTabs && subTabs.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectSubTab(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-bold transition-all cursor-pointer',
                  isActive
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                )}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {tab.id === 'kader_aksi' && overview && overview.kpi.total_aksi_pending > 0 && (
                  <span
                    className={cn(
                      'ml-0.5 px-1.5 py-0.2 rounded-full text-[10px]',
                      isActive ? 'bg-white/20 text-white' : 'bg-amber-500 text-white'
                    )}
                  >
                    {overview.kpi.total_aksi_pending}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Keep-Alive Sub-Tab Content Panes (Lazy-Mount + Zero DOM Destruction + Zero Initial Leak) */}
      {visitedSubTabs.has('overview') && (
        <div className={cn('w-full', activeSubTab === 'overview' ? 'block animate-in fade-in duration-100' : 'hidden')}>
          <Suspense fallback={<SectionFallback />}>
            <EkologiOverviewSection
              overview={overview}
              isLoading={loadingOverview}
              onJumpToAksi={visibleSubTabIds.includes('kader_aksi') ? () => handleSelectSubTab('kader_aksi') : undefined}
              canInputInspeksi={perms.canInputInspeksi}
              isSingleClassScope={isReadOnlyKelas}
            />
          </Suspense>
        </div>
      )}

      {visitedSubTabs.has('zona') && (
        <div className={cn('w-full', activeSubTab === 'zona' ? 'block animate-in fade-in duration-100' : 'hidden')}>
          <Suspense fallback={<SectionFallback />}>
            <EkologiZonaInspeksiSection
              tahunPelajaranId={effectiveTpId}
              semesterId={effectiveSemesterId}
              kelasId={effectiveKelasId}
              jurusanId={effectiveKelasId ? undefined : jurusanId}
              kelasOptions={resolvedKelasOptions}
              isReadOnlyKelas={isReadOnlyKelas}
              canInputInspeksi={perms.canInputInspeksi}
              canManageMasterZona={perms.canManageMasterZona}
            />
          </Suspense>
        </div>
      )}

      {visitedSubTabs.has('sampah') && (
        <div className={cn('w-full', activeSubTab === 'sampah' ? 'block animate-in fade-in duration-100' : 'hidden')}>
          <Suspense fallback={<SectionFallback />}>
            <EkologiBankSampahSection
              tahunPelajaranId={effectiveTpId}
              semesterId={effectiveSemesterId}
              kelasId={effectiveKelasId}
              jurusanId={effectiveKelasId ? undefined : jurusanId}
              kelasOptions={resolvedKelasOptions}
              isReadOnlyKelas={isReadOnlyKelas}
              canManageSampah={perms.canManageSampah}
            />
          </Suspense>
        </div>
      )}

      {visitedSubTabs.has('tanaman') && (
        <div className={cn('w-full', activeSubTab === 'tanaman' ? 'block animate-in fade-in duration-100' : 'hidden')}>
          <Suspense fallback={<SectionFallback />}>
            <EkologiTanamanSection
              tahunPelajaranId={effectiveTpId}
              kelasId={effectiveKelasId}
              jurusanId={effectiveKelasId ? undefined : jurusanId}
              kelasOptions={resolvedKelasOptions}
              isReadOnlyKelas={isReadOnlyKelas}
              canManageTanaman={perms.canManageTanaman}
            />
          </Suspense>
        </div>
      )}

      {visitedSubTabs.has('kader_aksi') && (
        <div className={cn('w-full', activeSubTab === 'kader_aksi' ? 'block animate-in fade-in duration-100' : 'hidden')}>
          <Suspense fallback={<SectionFallback />}>
            <EkologiKaderAksiSection
              tahunPelajaranId={effectiveTpId}
              semesterId={effectiveSemesterId}
              kelasId={effectiveKelasId}
              jurusanId={effectiveKelasId ? undefined : jurusanId}
              kelasOptions={resolvedKelasOptions}
              isReadOnlyKelas={isReadOnlyKelas}
              canManageKader={perms.canManageKader}
              canVerifyAksi={perms.canVerifyAksi}
            />
          </Suspense>
        </div>
      )}

      {visitedSubTabs.has('rekap') && (
        <div className={cn('w-full', activeSubTab === 'rekap' ? 'block animate-in fade-in duration-100' : 'hidden')}>
          <Suspense fallback={<SectionFallback />}>
            <EkologiRekapConfigSection
              tahunPelajaranId={effectiveTpId}
              semesterId={effectiveSemesterId}
              kelasId={effectiveKelasId}
              isReadOnlyKelas={isReadOnlyKelas}
              canEditRekap={perms.canEditRekap}
              canLockRekap={perms.canLockRekap}
              canManageConfig={perms.canManageConfig}
            />
          </Suspense>
        </div>
      )}

      {visitedSubTabs.has('kepanitiaan') && (
        <div className={cn('w-full', activeSubTab === 'kepanitiaan' ? 'block animate-in fade-in duration-100' : 'hidden')}>
          <Suspense fallback={<SectionFallback />}>
            <EkologiKepanitiaanSection canManageKepanitiaan={perms.canManageKepanitiaan} />
          </Suspense>
        </div>
      )}

      {/* Modal Cetak Portofolio Adiwiyata PDF (Lazy Loaded) */}
      {isPrintModalOpen && (
        <Suspense fallback={null}>
          <EkologiPortfolioPrintModal
            isOpen={isPrintModalOpen}
            onClose={handleClosePrintModal}
            tahunPelajaranId={effectiveTpId}
            semesterId={effectiveSemesterId}
            kelasId={effectiveKelasId}
            jurusanId={effectiveKelasId ? undefined : jurusanId}
            kelasLabel={effectiveKelasLabel}
          />
        </Suspense>
      )}
    </div>
  );
});

EkologiMonitoringView.displayName = 'EkologiMonitoringView';
