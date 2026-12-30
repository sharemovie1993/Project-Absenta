import React, { useState, useMemo, useEffect, useCallback, Suspense, lazy } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Wallet,
  ShieldCheck,
  Users,
  ArrowRight,
  PiggyBank,
} from 'lucide-react';
import { Loader, Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { useAuthStore } from '@/store/authStore';
import { useCapabilities } from '@/hooks/useCapabilities';
import { getTuStats } from '@/api/dashboard.api';
import { TuBerandaTab } from './tu/tabs/TuBerandaTab';
import type { TuTabId, TuStatsData } from './tu/types';
import { DivisiStrukturOrganisasiView } from '@/components/academic/struktur/DivisiStrukturOrganisasiView';
import {
  UniversalMobileSubtabSidebar,
  useMobileSubtabSidebar,
  UniversalEcosystemTopbar,
} from './common';
import {
  getTuNavTabs,
  getVisibleTuCategories,
} from './tu/tuNavigation.config';

// Code-splitting Universal Views (Pilar 21B & TBT Optimization)
const SuratMasukView = lazy(() =>
  import('@/components/correspondence/surat-masuk/SuratMasukView').then((m) => ({ default: m.SuratMasukView }))
);
const SuratKeluarView = lazy(() =>
  import('@/components/correspondence/surat-keluar/SuratKeluarView').then((m) => ({ default: m.SuratKeluarView }))
);
const PpidManagementView = lazy(() =>
  import('@/components/ppid/PpidManagementView').then((m) => ({ default: m.PpidManagementView }))
);
const KotakSaranView = lazy(() =>
  import('@/components/saran/KotakSaranView').then((m) => ({ default: m.KotakSaranView }))
);
const PkksPortfolioView = lazy(() =>
  import('@/components/pkks/PkksPortfolioView').then((m) => ({ default: m.PkksPortfolioView }))
);
const WebSekolahBeritaView = lazy(() =>
  import('@/components/management/web-sekolah/WebSekolahBeritaView').then((m) => ({ default: m.WebSekolahBeritaView }))
);
const ProkerDivisiView = lazy(() =>
  import('@/components/proker/ProkerDivisiView').then((m) => ({ default: m.ProkerDivisiView }))
);
const PerencanaanSekolahView = lazy(() =>
  import('@/components/perencanaan/PerencanaanSekolahView').then((m) => ({
    default: m.PerencanaanSekolahView,
  }))
);
const SiswaView = lazy(() =>
  import('@/components/academic/siswa/SiswaView').then((m) => ({ default: m.SiswaView }))
);
const KelasView = lazy(() =>
  import('@/components/academic/kelas/KelasView').then((m) => ({ default: m.KelasView }))
);
const BukuIndukView = lazy(() =>
  import('@/components/academic/buku-induk/BukuIndukView').then((m) => ({ default: m.BukuIndukView }))
);
const SuratKeteranganView = lazy(() =>
  import('@/components/correspondence/surat-keterangan/SuratKeteranganView').then((m) => ({
    default: m.SuratKeteranganView,
  }))
);
const MutasiSiswaView = lazy(() =>
  import('@/components/correspondence/mutasi/MutasiSiswaView').then((m) => ({ default: m.MutasiSiswaView }))
);
const BastIjazahView = lazy(() =>
  import('@/components/correspondence/bast-ijazah/BastIjazahView').then((m) => ({ default: m.BastIjazahView }))
);
const DknView = lazy(() =>
  import('@/components/correspondence/dkn/DknView').then((m) => ({ default: m.DknView }))
);
const KepegawaianDashboard = lazy(() =>
  import('./KepegawaianDashboard').then((m) => ({ default: m.KepegawaianDashboard }))
);
const DapodikIntegrationView = lazy(() =>
  import('@/components/academic/dapodik/DapodikIntegrationView').then((m) => ({ default: m.DapodikIntegrationView }))
);
const RapatManagementView = lazy(() =>
  import('@/components/management/rapat/RapatManagementView').then((m) => ({ default: m.RapatManagementView }))
);

// Reused Sarpras Universal Tabs untuk TU_SARPRAS & TU_KEPALA
const SarprasInventarisTab = lazy(() =>
  import('./sarpras/tabs/SarprasInventarisTab').then((m) => ({ default: m.SarprasInventarisTab }))
);
const SarprasPeminjamanTab = lazy(() =>
  import('./sarpras/tabs/SarprasPeminjamanTab').then((m) => ({ default: m.SarprasPeminjamanTab }))
);
const SarprasPerbaikanTab = lazy(() =>
  import('./sarpras/tabs/SarprasPerbaikanTab').then((m) => ({ default: m.SarprasPerbaikanTab }))
);
const SarprasDenahTab = lazy(() =>
  import('./sarpras/tabs/SarprasDenahTab').then((m) => ({ default: m.SarprasDenahTab }))
);

// Modals untuk 1-click Action Center dari Beranda
const SuratKeteranganModal = lazy(() =>
  import('@/components/correspondence/surat-keterangan/SuratKeteranganModal').then((m) => ({
    default: m.SuratKeteranganModal,
  }))
);
const MutasiKeluarModal = lazy(() =>
  import('@/components/correspondence/mutasi/MutasiKeluarModal').then((m) => ({ default: m.MutasiKeluarModal }))
);
const BastIjazahModal = lazy(() =>
  import('@/components/correspondence/bast-ijazah/BastIjazahModal').then((m) => ({ default: m.BastIjazahModal }))
);
const DknPrintModal = lazy(() =>
  import('@/components/correspondence/dkn/DknPrintModal').then((m) => ({ default: m.DknPrintModal }))
);

export interface TataUsahaDashboardProps {
  user?: Record<string, unknown>;
  /** Sembunyikan Desktop Hero Banner internal saat dirender di dalam UnifiedStaffDashboard (anti double-hero) */
  hideHero?: boolean;
}

export const TataUsahaDashboard: React.FC<TataUsahaDashboardProps> = ({ user: propUser, hideHero = false }) => {
  const navigate = useNavigate();
  const { user: authUser } = useAuthStore();
  const currentUser = (propUser || authUser) as {
    name?: string;
    full_name?: string;
    nip?: string;
    jabatan?: string;
    role?: { name?: string };
  } | null;

  const {
    can,
    isAdmin,
    isTUKepala,
    isTUPersuratan,
    isTUKepegawaian,
    isTUKeuangan,
    isTUSarpras,
    isTUKesiswaan,
    isTUPerpustakaan,
    isTUKurikulum,
    isTUHumas,
    isTUIt,
    isTULayananKhusus,
  } = useCapabilities();

  const canTuCap = useCallback(
    (capability: string) =>
      isAdmin ||
      (capability === 'tu.library.clearance' && isTUPerpustakaan) ||
      (capability === 'tu.kurikulum.dkn.view' && isTUKurikulum) ||
      can(capability),
    [isAdmin, isTUPerpustakaan, isTUKurikulum, can]
  );

  // Identitas Unit Kerja Dinamis sesuai Jabatan TU (Single Unified Shell)
  const tuIdentity = useMemo(() => {
    const activeRoles: string[] = [];
    if (isTUKepala) activeRoles.push('Koordinator Tata Usaha');
    if (isTUPersuratan) activeRoles.push('Staf Persuratan & Arsip');
    if (isTUKepegawaian) activeRoles.push('Staf Kepegawaian & Dapodik');
    if (isTUKeuangan) activeRoles.push('Staf Keuangan & SPP');
    if (isTUSarpras) activeRoles.push('Staf Logistik & Aset');
    if (isTUKesiswaan) activeRoles.push('Staf Administrasi Kesiswaan');
    if (isTUPerpustakaan) activeRoles.push('Staf Perpustakaan');
    if (isTUKurikulum) activeRoles.push('Staf Administrasi Kurikulum');
    if (isTUHumas) activeRoles.push('Staf Humas & Front Office');
    if (isTUIt) activeRoles.push('Teknisi IT & Operator CBT');
    if (isTULayananKhusus) activeRoles.push('Petugas Layanan Khusus');

    if (isTUKepala) {
      return {
        unitTitle: 'Unit Tata Usaha & Supervisi',
        sidebarCode: 'KOR TU',
        roleLabel: activeRoles.join(' • '),
      };
    }
    if (activeRoles.length > 1) {
      return {
        unitTitle: 'Unit Tata Usaha Terpadu',
        sidebarCode: 'TU MULTI',
        roleLabel: activeRoles.join(' • '),
      };
    }
    if (isTUPersuratan) {
      return {
        unitTitle: 'Unit Persuratan & Kearsipan',
        sidebarCode: 'PERSURATAN',
        roleLabel: activeRoles[0],
      };
    }
    if (isTUKepegawaian) {
      return {
        unitTitle: 'Unit Kepegawaian & Dapodik',
        sidebarCode: 'KEPEGAWAIAN',
        roleLabel: activeRoles[0],
      };
    }
    if (isTUKeuangan) {
      return {
        unitTitle: 'Unit Keuangan & SPP Sekolah',
        sidebarCode: 'KEUANGAN',
        roleLabel: activeRoles[0],
      };
    }
    if (isTUSarpras) {
      return {
        unitTitle: 'Unit Logistik & Inventaris KIB',
        sidebarCode: 'SARPRAS TU',
        roleLabel: activeRoles[0],
      };
    }
    if (isTUKesiswaan) {
      return {
        unitTitle: 'Unit Administrasi Kesiswaan',
        sidebarCode: 'KESISWAAN TU',
        roleLabel: activeRoles[0],
      };
    }
    if (isTUPerpustakaan) {
      return {
        unitTitle: 'Unit Perpustakaan Sekolah',
        sidebarCode: 'PERPUSTAKAAN',
        roleLabel: activeRoles[0],
      };
    }
    if (isTUKurikulum) {
      return {
        unitTitle: 'Unit Administrasi Kurikulum',
        sidebarCode: 'ADM KURIKULUM',
        roleLabel: activeRoles[0],
      };
    }
    if (isTUHumas) {
      return {
        unitTitle: 'Unit Humas & Front Office',
        sidebarCode: 'HUMAS TU',
        roleLabel: activeRoles[0],
      };
    }
    if (isTUIt) {
      return {
        unitTitle: 'Unit Infrastruktur IT & CBT',
        sidebarCode: 'IT / CBT',
        roleLabel: activeRoles[0],
      };
    }
    if (isTULayananKhusus) {
      return {
        unitTitle: 'Unit Layanan Khusus TU',
        sidebarCode: 'LAYANAN TU',
        roleLabel: activeRoles[0],
      };
    }
    return {
      unitTitle: 'Unit Tata Usaha & Administrasi',
      sidebarCode: isAdmin ? 'ADMIN TU' : 'TATA USAHA',
      roleLabel: isAdmin ? 'Administrator Tata Usaha' : (currentUser?.jabatan || currentUser?.role?.name || 'Staf Tata Usaha'),
    };
  }, [isTUKepala, isTUPersuratan, isTUKepegawaian, isTUKeuangan, isTUSarpras, isTUKesiswaan, isTUPerpustakaan, isTUKurikulum, isTUHumas, isTUIt, isTULayananKhusus, isAdmin, currentUser]);

  // Konteks Akademik Standard Platform (useAcademicFilter SSOT)
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
  });

  const activeTpId = academicFilter.values.tahunPelajaranId;
  const activeSemesterId = academicFilter.values.semesterId;

  // Query Data Statistik TU Terpadu
  const { data: statsResponse } = useQuery({
    queryKey: ['tu-dashboard-stats', { activeTpId, activeSemesterId }],
    queryFn: () =>
      getTuStats({
        tahun_pelajaran_id: activeTpId,
        semester_id: activeSemesterId,
      }),
  });

  const tuStats: TuStatsData = useMemo(() => statsResponse?.data || {}, [statsResponse?.data]);

  // Definisi Navigasi Tabs TU Terfilter Berdasarkan Capabilities (DRY SSOT)
  const navTabs = useMemo(
    () =>
      getTuNavTabs(
        {
          suratMasukBaru: tuStats?.suratMasuk?.baru,
          suratKeluarDraft: tuStats?.suratKeluar?.draft,
          suratKeteranganBulanIni: tuStats?.persuratan?.suratKeteranganBulanIni,
          mutasiTotal: tuStats?.mutasi?.total,
          sisaIjazah: tuStats?.ijazah?.sisaBrankas,
          totalSiswaAktif: tuStats?.bukuInduk?.totalSiswaAktif,
          totalPtk: tuStats?.kepegawaian?.totalPtk,
        },
        canTuCap
      ),
    [tuStats, canTuCap]
  );

  const visibleCategories = useMemo(() => getVisibleTuCategories(navTabs), [navTabs]);
  const allowedTabIds = useMemo(() => new Set<TuTabId>(navTabs?.map((t) => t.id) || []), [navTabs]);

  // Default Landing Tab Berbasis Fokus Kerja Jabatan TU (Zero-Click to Main Job)
  // Untuk jabatan tunggal, langsung arahkan ke ruang kerja utamanya; untuk TU_KEPALA / TU MULTI / Admin tetap ke 'beranda'.
  const defaultTuTab = useMemo<TuTabId>(() => {
    if (isAdmin || isTUKepala) return 'beranda';
    const specializedRoles = [
      isTUKeuangan,
      isTUPersuratan,
      isTUKepegawaian,
      isTUSarpras,
      isTUKesiswaan,
      isTUHumas,
      isTUKurikulum,
      isTUPerpustakaan,
      isTUIt,
      isTULayananKhusus,
    ].filter(Boolean).length;

    if (specializedRoles !== 1) return 'beranda';

    if (isTUKeuangan && allowedTabIds.has('keuangan-spp')) return 'keuangan-spp';
    if (isTUPersuratan && allowedTabIds.has('surat-masuk')) return 'surat-masuk';
    if (isTUKepegawaian && allowedTabIds.has('kepegawaian')) return 'kepegawaian';
    if (isTUSarpras && allowedTabIds.has('sarpras-inventaris')) return 'sarpras-inventaris';
    if (isTUKesiswaan && allowedTabIds.has('data-siswa')) return 'data-siswa';
    if (isTUHumas && allowedTabIds.has('ppid')) return 'ppid';
    if (isTUKurikulum && allowedTabIds.has('dkn')) return 'dkn';
    if (isTUPerpustakaan && allowedTabIds.has('bast-ijazah')) return 'bast-ijazah';
    return 'beranda';
  }, [
    isAdmin,
    isTUKepala,
    isTUKeuangan,
    isTUPersuratan,
    isTUKepegawaian,
    isTUSarpras,
    isTUKesiswaan,
    isTUHumas,
    isTUKurikulum,
    isTUPerpustakaan,
    isTUIt,
    isTULayananKhusus,
    allowedTabIds,
  ]);

  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab') as TuTabId | null;

  // Active Tab State (Divalidasi terhadap tab yang boleh diakses user)
  const [activeTab, setActiveTab] = useState<TuTabId>(() => {
    if (subtabParam && allowedTabIds.has(subtabParam)) {
      return subtabParam;
    }
    return defaultTuTab;
  });

  // Keep-Alive Cache: Catat tab yang pernah dibuka agar TIDAK DIHANCURKAN saat switch tab
  const [visitedTabs, setVisitedTabs] = useState<Set<TuTabId>>(() => new Set([activeTab]));

  useEffect(() => {
    if (subtabParam && allowedTabIds.has(subtabParam)) {
      setActiveTab((curr) => (curr !== subtabParam ? subtabParam : curr));
      setVisitedTabs((prev) => (prev.has(subtabParam) ? prev : new Set(prev).add(subtabParam)));
    } else if (!subtabParam || !allowedTabIds.has(subtabParam)) {
      setActiveTab(defaultTuTab);
      setVisitedTabs((prev) => (prev.has(defaultTuTab) ? prev : new Set(prev).add(defaultTuTab)));
    }
  }, [subtabParam, allowedTabIds, defaultTuTab]);

  const handleTabSelect = useCallback(
    (tabId: TuTabId) => {
      if (!allowedTabIds.has(tabId)) return;
      setActiveTab(tabId);
      setVisitedTabs((prev) => (prev.has(tabId) ? prev : new Set(prev).add(tabId)));

      const currentSubtab = (searchParams.get('subtab') as TuTabId | null) || defaultTuTab;
      if (currentSubtab !== tabId) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            const parentTab = prev.get('tab') || 'tu';
            next.set('tab', parentTab);
            if (tabId === defaultTuTab) {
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
    [allowedTabIds, searchParams, setSearchParams, defaultTuTab]
  );

  // Floating Modals State (1-Click Action Center)
  const { isMobileSidebarOpen, setIsMobileSidebarOpen } = useMobileSubtabSidebar('tu');
  const [isSuratKetModalOpen, setIsSuratKetModalOpen] = useState(false);
  const [isMutasiModalOpen, setIsMutasiModalOpen] = useState(false);
  const [isBastModalOpen, setIsBastModalOpen] = useState(false);
  const [isDknModalOpen, setIsDknModalOpen] = useState(false);

  const userName = currentUser?.name || currentUser?.full_name || 'Pengguna Tata Usaha';
  const userNip = currentUser?.nip || '-';

  const currentSubtabTitle = useMemo(() => {
    switch (activeTab) {
      case 'beranda': return 'Ringkasan Tata Usaha';
      case 'surat-masuk': return 'Surat Masuk';
      case 'surat-keluar': return 'Surat Keluar';
      case 'surat-keterangan': return 'Surat Keterangan';
      case 'mutasi': return 'Mutasi Siswa';
      case 'bast-ijazah': return 'BAST Ijazah & Clearance';
      case 'dkn': return 'Kumpulan Nilai (DKN)';
      case 'data-siswa': return 'Master Data Siswa';
      case 'buku-induk': return 'Buku Induk & Klapper';
      case 'kepegawaian': return 'Data PTK & Kepegawaian';
      case 'dapodik': return 'Sinkronisasi Dapodik';
      case 'keuangan-spp': return 'Keuangan & SPP Sekolah';
      case 'sarpras-inventaris': return 'Inventaris Aset (KIB)';
      case 'sarpras-peminjaman': return 'Peminjaman Sarpras';
      case 'sarpras-perbaikan': return 'Pemeliharaan & Perbaikan';
      case 'sarpras-denah': return 'Denah Spasial Aset';
      case 'struktur_organisasi': return 'Struktur Organisasi TU';
      case 'ppid': return 'Layanan PPID';
      case 'kotak_saran': return 'Kotak Saran';
      case 'pkks': return 'Portofolio & Siklus PKKS';
      case 'perencanaan': return 'Perencanaan Sekolah (RKJM • RKT • RKAS)';
      default: return 'Tata Usaha';
    }
  }, [activeTab]);

  return (
    <div className="space-y-6">
      {/* ─── 1A. MOBILE TOPBAR TERKUNCI RAMPING ─── */}
      <UniversalEcosystemTopbar
        ecosystem="tu"
        title={currentSubtabTitle}
        icon={Building2}
        className="lg:hidden"
      />

      {/* Standalone Compact Filter Mobile (Dinamis per sub-tab) */}
      {['beranda', 'buku-induk', 'mutasi', 'dkn', 'bast-ijazah', 'data-siswa', 'data-kelas', 'keuangan-spp', 'pkks', 'perencanaan'].includes(activeTab) && (
        <div className="lg:hidden p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <AcademicFilterToolbar
            {...academicFilter.toolbarProps}
            variant="compact"
            className="w-full"
          />
        </div>
      )}

      {/* ─── 1B. DESKTOP HEADER BANNER: IDENTITAS RESMI DINAMIS (Hanya saat standalone, anti double-hero) ─── */}
      {!hideHero && (
      <div className="hidden lg:block bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white p-5 sm:p-6 rounded-2xl shadow-lg relative overflow-hidden">
        <div className="absolute right-0 top-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center font-black text-xl sm:text-2xl text-white shadow-inner shrink-0">
              {userName.substring(0, 2).toUpperCase()}
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-500/30 text-blue-200 border border-blue-400/30">
                  <Building2 className="w-3.5 h-3.5" /> {tuIdentity.unitTitle}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  <CheckCircle2 className="w-3 h-3" /> Sistem Aktif
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">{userName}</h1>
              <p className="text-xs sm:text-sm text-blue-200/90 font-medium">
                {userNip !== '-' ? `NIP: ${userNip} • ` : ''}{tuIdentity.roleLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap md:flex-col items-start md:items-end gap-1.5 text-xs">
            <div className="flex items-center gap-2 bg-white/10 backdrop-blur-sm px-3 py-1.5 rounded-xl border border-white/15">
              <Calendar className="w-3.5 h-3.5 text-blue-300" />
              <span className="font-semibold text-white">
                TP {academicFilter.selectedTpNama || '2026/2027'} &bull; {academicFilter.selectedSemNama || 'Semester Ganjil'}
              </span>
            </div>
            <span className="text-[10px] text-blue-200/70 font-mono">Permendiknas No. 24/2008</span>
          </div>
        </div>
      </div>
      )}

      {/* ─── MOBILE CONTROLS (< lg): MOBILE SUBTAB SIDEBAR ─── */}
      <div className="lg:hidden space-y-3">
        <UniversalMobileSubtabSidebar
          isOpen={isMobileSidebarOpen}
          onClose={() => setIsMobileSidebarOpen(false)}
          title="Unit Tata Usaha"
          subtitle={`TP ${academicFilter.selectedTpNama || '2026/2027'} • ${academicFilter.selectedSemNama || 'Semester Ganjil'}`}
          roleBadge={tuIdentity.sidebarCode}
          scope="tu"
          roleIcon={Building2}
          tabs={navTabs}
          activeTab={activeTab}
          onSelectTab={(tabId) => handleTabSelect(tabId as TuTabId)}
          categories={visibleCategories}
          footerExtra={
            <button
              type="button"
              onClick={() => {
                setIsMobileSidebarOpen(false);
                navigate('/dashboard?tab=koperasi-saya');
              }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 border border-emerald-200/80 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-2 text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-[0.98]"
            >
              <PiggyBank size={15} className="stroke-[2.2]" />
              <span>Buka Koperasi Saya (Portal Anggota)</span>
            </button>
          }
        />
      </div>

      {/* ─── 2. DESKTOP 2-COLUMN SPLIT-PANE LAYOUT ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
        {/* LEFT COLUMN: SIDEBAR CONTROLS (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
        <aside className="hidden lg:block self-start space-y-3 pb-12">
          {/* Identitas TU (SSOT Ecosystem Hero Palette) */}
          <div
            className={cn(
              "p-3.5 rounded-2xl text-white shadow-xs space-y-2.5 border relative overflow-hidden",
              getEcosystemTokens('tu').heroBorder
            )}
            style={{ background: getEcosystemTokens('tu').heroBg }}
          >
            <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
            <div className="flex items-center gap-2.5 relative z-10">
              <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-xs border border-white/30 text-white flex items-center justify-center font-black text-xs tracking-wider shrink-0 overflow-hidden shadow-xs">
                TU
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-100/90 block leading-tight drop-shadow-2xs">
                  Unit Kerja
                </span>
                <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase drop-shadow-2xs">
                  TATA USAHA
                </h2>
              </div>
            </div>

            <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[11px] text-white/90 relative z-10">
              <span className="font-medium text-blue-100/80">Kode Layanan</span>
              <span className="font-bold text-white font-mono text-[10px] bg-white/20 backdrop-blur-xs border border-white/25 px-2 py-0.5 rounded-md">
                {tuIdentity.sidebarCode}
              </span>
            </div>
          </div>

          {/* Academic Filter Toolbar (Dinamis — hanya tampil pada tab TU yang terikat Periode Akademik) */}
          {['beranda', 'buku-induk', 'mutasi', 'dkn', 'bast-ijazah', 'data-siswa', 'data-kelas', 'keuangan-spp', 'pkks', 'perencanaan'].includes(activeTab) && (
            <AcademicFilterToolbar
              {...academicFilter.toolbarProps}
              variant="sidebar"
            />
          )}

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
                      ? `${getEcosystemTokens('tu').activeButton} shadow-xs font-bold`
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

        {/* RIGHT COLUMN: WIDE MAIN CONTENT CANVAS */}
        <main className="min-w-0 space-y-4">
          {visitedTabs.has('beranda') && (
            <div className={activeTab === 'beranda' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <TuBerandaTab
                stats={tuStats}
                canAccess={canTuCap}
                onSelectTab={handleTabSelect}
                onNavigatePath={(path) => navigate(path)}
                onOpenSuratKeterangan={() => setIsSuratKetModalOpen(true)}
                onOpenMutasi={() => setIsMutasiModalOpen(true)}
                onOpenBastIjazah={() => setIsBastModalOpen(true)}
                onOpenDknPrint={() => setIsDknModalOpen(true)}
              />
            </div>
          )}

          {allowedTabIds.has('surat-masuk') && visitedTabs.has('surat-masuk') && (
            <div className={activeTab === 'surat-masuk' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <SuratMasukView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('surat-keluar') && visitedTabs.has('surat-keluar') && (
            <div className={activeTab === 'surat-keluar' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <SuratKeluarView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('surat-keterangan') && visitedTabs.has('surat-keterangan') && (
            <div className={activeTab === 'surat-keterangan' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <SuratKeteranganView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('mutasi') && visitedTabs.has('mutasi') && (
            <div className={activeTab === 'mutasi' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <MutasiSiswaView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('bast-ijazah') && visitedTabs.has('bast-ijazah') && (
            <div className={activeTab === 'bast-ijazah' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <BastIjazahView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('dkn') && visitedTabs.has('dkn') && (
            <div className={activeTab === 'dkn' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <DknView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('data-siswa') && visitedTabs.has('data-siswa') && (
            <div className={activeTab === 'data-siswa' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <SiswaView
                  hideLayout={true}
                  roleScope="global"
                  tahunPelajaranId={activeTpId}
                  semesterId={activeSemesterId}
                />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('data-kelas') && visitedTabs.has('data-kelas') && (
            <div className={activeTab === 'data-kelas' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <KelasView
                  tahunPelajaranId={activeTpId}
                  semesterId={activeSemesterId}
                />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('buku-induk') && visitedTabs.has('buku-induk') && (
            <div className={activeTab === 'buku-induk' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <BukuIndukView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('kepegawaian') && visitedTabs.has('kepegawaian') && (
            <div className={activeTab === 'kepegawaian' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <KepegawaianDashboard user={currentUser} hideLayout={true} />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('dapodik') && visitedTabs.has('dapodik') && (
            <div className={activeTab === 'dapodik' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <DapodikIntegrationView hideLayout={true} />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('rapat') && visitedTabs.has('rapat') && (
            <div className={activeTab === 'rapat' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <RapatManagementView />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('keuangan-spp') && visitedTabs.has('keuangan-spp') && (
            <div className={activeTab === 'keuangan-spp' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Wallet className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Modul Keuangan & Tagihan SPP Sekolah
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Namespace kapabilitas <code className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">tu.finance.*</code> aktif sesuai penetapan SK jabatan Anda.
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 self-start">
                    <ShieldCheck className="w-3.5 h-3.5" /> Akses Terotorisasi
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Kapabilitas Aktif (`tu.finance.*`)
                    </div>
                    <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 list-disc pl-4">
                      <li>Kelola Tagihan SPP Siswa (`tu.finance.invoices.*`)</li>
                      <li>Pencatatan & Riwayat Pembayaran (`tu.finance.payments.*`)</li>
                      <li>Laporan Keuangan Sekolah (`tu.finance.reports.view`)</li>
                    </ul>
                  </div>

                  <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-blue-900 dark:text-blue-200">
                        Referensi Data Siswa & PTK
                      </div>
                      <p className="text-xs text-blue-800/80 dark:text-blue-300/80 mt-1">
                        Gunakan data induk siswa dan guru untuk rekonsiliasi tagihan SPP sambil menunggu aktivasi antarmuka transaksi SPP penuh.
                      </p>
                    </div>
                    {canTuCap('academic.students.view.list') && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate('/academic/siswa')}
                        className="self-start text-xs font-semibold bg-white dark:bg-slate-900"
                      >
                        <Users className="w-3.5 h-3.5 mr-1.5" />
                        Lihat Data Siswa
                        <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {allowedTabIds.has('sarpras-inventaris') && visitedTabs.has('sarpras-inventaris') && (
            <div className={activeTab === 'sarpras-inventaris' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <SarprasInventarisTab />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('sarpras-peminjaman') && visitedTabs.has('sarpras-peminjaman') && (
            <div className={activeTab === 'sarpras-peminjaman' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <SarprasPeminjamanTab />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('sarpras-perbaikan') && visitedTabs.has('sarpras-perbaikan') && (
            <div className={activeTab === 'sarpras-perbaikan' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <SarprasPerbaikanTab />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('sarpras-denah') && visitedTabs.has('sarpras-denah') && (
            <div className={activeTab === 'sarpras-denah' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <SarprasDenahTab />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('struktur_organisasi') && visitedTabs.has('struktur_organisasi') && (
            <div className={activeTab === 'struktur_organisasi' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <DivisiStrukturOrganisasiView
                divisionCode="TU_KEPALA"
                divisionTitle="Struktur Organisasi Tata Usaha"
                tahunPelajaranId={activeTpId}
                hideLayout={true}
              />
            </div>
          )}

          {allowedTabIds.has('ppid') && visitedTabs.has('ppid') && (
            <div className={activeTab === 'ppid' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <PpidManagementView roleContext="TU" />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('berita_web') && visitedTabs.has('berita_web') && (
            <div className={activeTab === 'berita_web' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <WebSekolahBeritaView
                  divisionScope={
                    isAdmin || isTUKepala || isTUHumas || can('public.portal.articles.approve')
                      ? 'ALL'
                      : 'TU'
                  }
                  isModerator={isAdmin || isTUKepala || isTUHumas || can('public.portal.articles.approve')}
                  hideLayout={true}
                />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('proker_divisi') && visitedTabs.has('proker_divisi') && (
            <div className={activeTab === 'proker_divisi' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <ProkerDivisiView
                  divisionScope="TU"
                  tahunPelajaranId={activeTpId || undefined}
                  hideLayout={true}
                />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('kotak_saran') && visitedTabs.has('kotak_saran') && (
            <div className={activeTab === 'kotak_saran' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <KotakSaranView hideLayout defaultMode="kelola" defaultUnitFilter={['TU', 'TU_KEUANGAN', 'TU_PERPUSTAKAAN', 'TU_IT', 'TU_LAYANAN_KHUSUS']} />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('pkks') && visitedTabs.has('pkks') && (
            <div className={activeTab === 'pkks' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <PkksPortfolioView
                  hideLayout
                  tahunPelajaranId={activeTpId || undefined}
                  semesterId={activeSemesterId || undefined}
                />
              </Suspense>
            </div>
          )}

          {allowedTabIds.has('perencanaan') && visitedTabs.has('perencanaan') && (
            <div className={activeTab === 'perencanaan' ? 'block animate-in fade-in duration-100' : 'hidden'}>
              <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
                <PerencanaanSekolahView
                  hideLayout
                  tahunPelajaranId={activeTpId || undefined}
                />
              </Suspense>
            </div>
          )}
        </main>
      </div>

      {/* ─── FLOATING MODALS (1-CLICK ACTION CENTER DARI BERANDA) ─── */}
      {isSuratKetModalOpen && (
        <Suspense fallback={null}>
          <SuratKeteranganModal
            isOpen={isSuratKetModalOpen}
            onClose={() => setIsSuratKetModalOpen(false)}
          />
        </Suspense>
      )}

      {isMutasiModalOpen && (
        <Suspense fallback={null}>
          <MutasiKeluarModal
            isOpen={isMutasiModalOpen}
            onClose={() => setIsMutasiModalOpen(false)}
          />
        </Suspense>
      )}

      {isBastModalOpen && (
        <Suspense fallback={null}>
          <BastIjazahModal
            isOpen={isBastModalOpen}
            onClose={() => setIsBastModalOpen(false)}
            siswaId=""
          />
        </Suspense>
      )}

      {isDknModalOpen && (
        <Suspense fallback={null}>
          <DknPrintModal
            isOpen={isDknModalOpen}
            onClose={() => setIsDknModalOpen(false)}
            tahunPelajaran={academicFilter.selectedTpNama}
          />
        </Suspense>
      )}
    </div>
  );
};

export default TataUsahaDashboard;
