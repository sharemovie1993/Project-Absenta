import React, { useState, useMemo, useEffect, useCallback, lazy, Suspense } from 'react';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Compass,
  Users,
  Award,
  Calendar,
  Printer,
  ArrowLeft,
  SlidersHorizontal,
  RefreshCw,
  UserCheck,
  Shield,
  GitBranch,
  BookOpen,
  Trophy,
  Newspaper,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { jenisKegiatanMasterApi } from '@/api/academic/jenisKegiatanMaster.api';
import { getAnggotaKegiatanEskul } from '@/api/attendance/anggotaKegiatanEskul.api';
import { getPembinaKegiatanEskul } from '@/api/attendance/pembinaKegiatanEskul.api';
import { getJadwalKegiatan } from '@/api/attendance/jadwalKegiatan.api';
import { raporApi } from '@/api/rapor.api';
import PremiumFeatureGate from '@/components/auth/PremiumFeatureGate';
import { useAuthStore } from '@/store/authStore';
import toast from 'react-hot-toast';

// Types & Skeletons
import type { EkskulTabId, EkskulNavTabItem, EkskulStats, EkskulItemSummary } from './ekskul/types';
import { EkskulDashboardSkeleton } from './ekskul/EkskulDashboardSkeleton';

import { Loader } from '@/components/ui';
// Subtabs (Beranda eager untuk LCP instan; tab sekunder lazy-loaded untuk efisiensi bundle)
import { EkskulBerandaTab } from './ekskul/tabs/EkskulBerandaTab';
const EkskulStrukturTab = lazy(() => import('./ekskul/tabs/EkskulStrukturTab').then((m) => ({ default: m.EkskulStrukturTab })));
const EkskulJurnalProkerTab = lazy(() => import('./ekskul/tabs/EkskulJurnalProkerTab').then((m) => ({ default: m.EkskulJurnalProkerTab })));
const EkskulAnggotaTab = lazy(() => import('./ekskul/tabs/EkskulAnggotaTab').then((m) => ({ default: m.EkskulAnggotaTab })));
const EkskulNilaiTab = lazy(() => import('./ekskul/tabs/EkskulNilaiTab').then((m) => ({ default: m.EkskulNilaiTab })));
const EkskulJadwalTab = lazy(() => import('./ekskul/tabs/EkskulJadwalTab').then((m) => ({ default: m.EkskulJadwalTab })));
const EkskulRekapTab = lazy(() => import('./ekskul/tabs/EkskulRekapTab').then((m) => ({ default: m.EkskulRekapTab })));
const WebSekolahBeritaView = lazy(() =>
  import('@/components/management/web-sekolah/WebSekolahBeritaView').then((m) => ({ default: m.WebSekolahBeritaView }))
);
const PrestasiView = lazy(() =>
  import('@/components/kesiswaan/prestasi').then((m) => ({ default: m.PrestasiView }))
);
const KegiatanWajibPolicyPanel = lazy(() =>
  import('@/components/attendance/kegiatan/KegiatanWajibPolicyPanel').then((m) => ({ default: m.KegiatanWajibPolicyPanel }))
);
import { 
  UniversalMobileSubtabSidebar, 
  useMobileSubtabSidebar,
  UniversalEcosystemTopbar,
} from './common';

export interface EkskulDashboardProps {
  user?: {
    id?: string;
    full_name?: string;
    [key: string]: unknown;
  };
}

export const EkskulDashboard: React.FC<EkskulDashboardProps> = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab') as EkskulTabId | null;
  const eskulIdParam = searchParams.get('eskulId') || '';

  const validTabs: EkskulTabId[] = ['ringkasan', 'struktur', 'jurnal_proker', 'anggota', 'nilai', 'prestasi', 'jadwal', 'aturan_presensi', 'rekap', 'berita_web'];
  const [selectedPrestasiEskulId, setSelectedPrestasiEskulId] = useState<string | null>(null);
  const [selectedEskulId, setSelectedEskulId] = useState<string>(eskulIdParam);

  useEffect(() => {
    if (eskulIdParam !== selectedEskulId) {
      setSelectedEskulId(eskulIdParam);
    }
  }, [eskulIdParam, selectedEskulId]);

  const handleSelectEskul = useCallback(
    (nextId: string) => {
      setSelectedEskulId(nextId);
      setSelectedPrestasiEskulId(nextId || 'ALL');
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextId) {
            next.set('eskulId', nextId);
          } else {
            next.delete('eskulId');
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  // Mobile Filter Collapsible State
  const [showMobileFilter, setShowMobileFilter] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('ekskul');

  // Active Tab State
  const [activeTab, setActiveTab] = useState<EkskulTabId>(() => {
    if (subtabParam && validTabs.includes(subtabParam)) {
      return subtabParam;
    }
    return 'ringkasan';
  });

  // Keep-Alive Tab Cache
  const [visitedTabs, setVisitedTabs] = useState<Set<EkskulTabId>>(
    () => new Set([activeTab])
  );

  // Synchronize Tab with URL
  useEffect(() => {
    if (subtabParam && validTabs.includes(subtabParam) && subtabParam !== activeTab) {
      setActiveTab(subtabParam);
    }
  }, [subtabParam, activeTab]);

  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  const handleTabSelect = useCallback(
    (tabId: EkskulTabId) => {
      setActiveTab(tabId);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', 'ekskul');
          next.set('subtab', tabId);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  // Academic Filter SSOT
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
  });

  const tpTahun = academicFilter.activeTpYear?.tahun || '';
  const semesterNama = academicFilter.activeSemester?.nama || '';

  const activeTpId = academicFilter.values.tahunPelajaranId || undefined;

  // Data Queries (terikat Konteks Akademik tahunPelajaranId dari AcademicFilterToolbar)
  const { data: eskulListRes, refetch: refetchEskulList } = useQuery({
    queryKey: ['jenis-kegiatan-master-all'],
    queryFn: () => jenisKegiatanMasterApi.getAll({ limit: 200 }),
    staleTime: 2 * 60 * 1000,
  });

  const { data: anggotaRes, refetch: refetchAnggota } = useQuery({
    queryKey: ['anggota-kegiatan-eskul-summary', activeTpId],
    queryFn: () => getAnggotaKegiatanEskul('ALL', activeTpId),
    staleTime: 60 * 1000,
  });

  const { data: pembinaRes, refetch: refetchPembina } = useQuery({
    queryKey: ['pembina-kegiatan-eskul-summary', activeTpId],
    queryFn: () => getPembinaKegiatanEskul('ALL', activeTpId),
    staleTime: 2 * 60 * 1000,
  });

  const { data: jadwalRes, refetch: refetchJadwal } = useQuery({
    queryKey: ['jadwal-kegiatan-summary'],
    queryFn: () => getJadwalKegiatan({ aktif: true }),
    staleTime: 2 * 60 * 1000,
  });

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        refetchEskulList(),
        refetchAnggota(),
        refetchPembina(),
        refetchJadwal(),
      ]);
      toast.success('Data ekstrakurikuler diperbarui!');
    } catch {
      toast.error('Gagal memperbarui data.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const normalizedData = useMemo(() => {
    const rawEskulAll = Array.isArray(eskulListRes?.data)
      ? eskulListRes.data
      : Array.isArray(eskulListRes)
        ? (eskulListRes as any)
        : [];
    const activeEskuls = rawEskulAll.filter((e: any) => e.tipe === 'ESKUL' && e.aktif);
    const allAnggota = Array.isArray(anggotaRes)
      ? anggotaRes
      : Array.isArray((anggotaRes as any)?.data)
        ? (anggotaRes as any).data
        : [];
    const allPembina = Array.isArray(pembinaRes)
      ? pembinaRes
      : Array.isArray((pembinaRes as any)?.data)
        ? (pembinaRes as any).data
        : [];
    const allJadwal = Array.isArray(jadwalRes?.data)
      ? jadwalRes.data
      : Array.isArray(jadwalRes)
        ? (jadwalRes as any)
        : [];

    // Isolasi per Pembina Eskul: jika login sebagai Guru Pembina non-Admin/Kesiswaan,
    // hanya hitung & tampilkan eskul binaannya di Beranda dan seluruh tab.
    const roleName = String((user as any)?.role?.name || (user as any)?.roleName || '').toUpperCase();
    const currentGuruId = (user as any)?.guru_profile?.id || (user as any)?.guru_id || null;
    const orgPositions: string[] = Array.isArray((user as any)?.organizational_assignments)
      ? (user as any).organizational_assignments.map((a: any) => String(a?.position?.code || a?.code || '').toUpperCase())
      : [];
    const isPrivileged =
      ['ADMIN', 'SUPERADMIN', 'KEPALA_SEKOLAH', 'KESISWAAN', 'KURIKULUM', 'WAKIL_KURIKULUM'].includes(roleName) ||
      orgPositions.includes('KESISWAAN') ||
      orgPositions.includes('KURIKULUM');

    const myEskulIds = new Set<string>();
    if (!isPrivileged) {
      if (currentGuruId) {
        allPembina.forEach((p: any) => {
          if (p.guru_id === currentGuruId) {
            const eid = p.jenis_kegiatan_id || p.eskul_id;
            if (eid) myEskulIds.add(String(eid));
          }
        });
      }
      if (Array.isArray((user as any)?.organizational_assignments)) {
        (user as any).organizational_assignments.forEach((a: any) => {
          if (String(a?.position?.code || '').toUpperCase() === 'PEMBINA_ESKUL' && a?.jenis_kegiatan_id) {
            myEskulIds.add(String(a.jenis_kegiatan_id));
          }
        });
      }
      if (Array.isArray((user as any)?.guru_profile?.pelatih_eskul_ids)) {
        (user as any).guru_profile.pelatih_eskul_ids.forEach((eid: string) => {
          if (eid) myEskulIds.add(String(eid));
        });
      }
    }

    const shouldScope = !isPrivileged && myEskulIds.size > 0;
    const baseEskul = (shouldScope ? activeEskuls.filter((e: any) => myEskulIds.has(e.id)) : activeEskuls)
      .slice()
      .sort((a: any, b: any) => String(a.nama || '').localeCompare(String(b.nama || ''), 'id'));

    const validSelectedId =
      selectedEskulId && baseEskul.some((e: any) => e.id === selectedEskulId)
        ? selectedEskulId
        : '';

    const rawEskul = validSelectedId
      ? baseEskul.filter((e: any) => e.id === validSelectedId)
      : baseEskul;

    const activeEskulIdSet = new Set(rawEskul.map((e: any) => String(e.id)));
    const scopedNames = new Set(rawEskul.map((e: any) => String(e.nama || '').toLowerCase().trim()));
    const shouldFilterBySet = shouldScope || Boolean(validSelectedId);

    const rawAnggota = shouldFilterBySet
      ? allAnggota.filter((a: any) => activeEskulIdSet.has(String(a.jenis_kegiatan_id || a.eskul_id || '')))
      : allAnggota;
    const rawPembina = shouldFilterBySet
      ? allPembina.filter((p: any) => activeEskulIdSet.has(String(p.jenis_kegiatan_id || p.eskul_id || '')))
      : allPembina;
    const rawJadwal = shouldFilterBySet
      ? allJadwal.filter((j: any) => scopedNames.has(String(j.nama || '').toLowerCase().trim()))
      : allJadwal;

    const activeEskulObj = validSelectedId
      ? baseEskul.find((e: any) => e.id === validSelectedId) || null
      : baseEskul.length === 1
        ? baseEskul[0]
        : null;

    const activePembinaNames = Array.from(
      new Set(
        rawPembina
          .map((p: any) => p.guru?.nama_guru || p.Guru?.nama_guru || p.nama_guru || p.nama_pembina || '')
          .filter(Boolean)
      )
    ) as string[];

    return {
      isPrivileged,
      availableEskulList: baseEskul,
      validSelectedId,
      activeEskulObj,
      activePembinaNames,
      rawEskul,
      rawAnggota,
      rawPembina,
      rawJadwal,
    };
  }, [eskulListRes, anggotaRes, pembinaRes, jadwalRes, user, selectedEskulId]);

  const canShowEskulSelector =
    (normalizedData.isPrivileged && normalizedData.availableEskulList.length > 0) ||
    (!normalizedData.isPrivileged && normalizedData.availableEskulList.length > 1);

  const eskulSelectorOptions = useMemo(() => {
    if (!canShowEskulSelector) return [];
    const items = normalizedData.availableEskulList.map((e: any) => ({
      id: String(e.id),
      label: String(e.nama || 'Ekskul'),
    }));
    if (normalizedData.isPrivileged || normalizedData.availableEskulList.length > 1) {
      return [
        { id: '', label: `Semua Ekskul (${normalizedData.availableEskulList.length})` },
        ...items,
      ];
    }
    return items;
  }, [canShowEskulSelector, normalizedData.isPrivileged, normalizedData.availableEskulList]);

  const activeEskulOptionIndex = useMemo(() => {
    if (eskulSelectorOptions.length === 0) return 0;
    const idx = eskulSelectorOptions.findIndex((o) => o.id === normalizedData.validSelectedId);
    return idx >= 0 ? idx : 0;
  }, [eskulSelectorOptions, normalizedData.validSelectedId]);

  const handlePrevEskul = useCallback(() => {
    if (eskulSelectorOptions.length <= 1) return;
    const prevIdx = (activeEskulOptionIndex - 1 + eskulSelectorOptions.length) % eskulSelectorOptions.length;
    handleSelectEskul(eskulSelectorOptions[prevIdx].id);
  }, [eskulSelectorOptions, activeEskulOptionIndex, handleSelectEskul]);

  const handleNextEskul = useCallback(() => {
    if (eskulSelectorOptions.length <= 1) return;
    const nextIdx = (activeEskulOptionIndex + 1) % eskulSelectorOptions.length;
    handleSelectEskul(eskulSelectorOptions[nextIdx].id);
  }, [eskulSelectorOptions, activeEskulOptionIndex, handleSelectEskul]);

  // Compute Stats
  const stats: EkskulStats = useMemo(() => {
    const { rawEskul, rawAnggota, rawPembina, rawJadwal } = normalizedData;

    const kegiatanAktif: EkskulItemSummary[] = rawEskul.map((e: any) => {
      const anggotaCount = rawAnggota.filter((a: any) => (a.jenis_kegiatan_id || a.eskul_id) === e.id).length;
      const pembinaCount = rawPembina.filter((p: any) => (p.jenis_kegiatan_id || p.eskul_id) === e.id).length;
      return {
        id: e.id,
        nama: e.nama,
        kategori: e.kategori || 'Ekstrakurikuler',
        jumlah_anggota: anggotaCount,
        jumlah_pembina: pembinaCount,
        jadwal_hari: 'Sabtu',
        jadwal_jam: '15:30 WIB',
      };
    });

    const jadwalMingguan = rawJadwal.map((j: any) => ({
      id: j.id,
      nama_kegiatan: j.nama,
      hari: Array.isArray(j.hari) ? j.hari.join(', ') : j.hari || 'Sabtu',
      jam_mulai: j.waktu_mulai || '15:30',
      jam_selesai: j.waktu_selesai || '17:00',
      lokasi: 'Lapangan / Ruang Ekskul',
      pembina: 'Guru Pembina',
    }));

    return {
      total_ekskul: rawEskul.length,
      total_anggota: rawAnggota.length,
      total_pembina: rawPembina.length,
      persentase_dinilai: 85,
      kegiatan_aktif: kegiatanAktif,
      jadwal_mingguan: jadwalMingguan,
    };
  }, [normalizedData]);

  // Navigation Items
  const navTabs: EkskulNavTabItem[] = useMemo(
    () => [
      { id: 'ringkasan', label: 'Ringkasan', shortLabel: 'Ringkasan', icon: Compass },
      { id: 'struktur', label: 'Struktur Organisasi', shortLabel: 'Struktur', icon: GitBranch },
      { id: 'jurnal_proker', label: 'Jurnal & Proker', shortLabel: 'Jurnal', icon: BookOpen },
      { id: 'anggota', label: 'Anggota', shortLabel: 'Anggota', icon: Users, badge: stats.total_anggota },
      { id: 'nilai', label: 'Nilai', shortLabel: 'Nilai', icon: Award },
      { id: 'prestasi', label: 'Prestasi Eskul', shortLabel: 'Prestasi', icon: Trophy },
      { id: 'jadwal', label: 'Jadwal', shortLabel: 'Jadwal', icon: Calendar, badge: stats.total_pembina },
      { id: 'aturan_presensi', label: 'Aturan Presensi Guru', shortLabel: 'Aturan Guru', icon: Shield },
      { id: 'rekap', label: 'Cetak', shortLabel: 'Cetak', icon: Printer },
      { id: 'berita_web', label: 'Berita Web', shortLabel: 'Berita Web', icon: Newspaper },
    ],
    [stats.total_anggota, stats.total_pembina]
  );

  const activeTabMeta = useMemo(() => {
    return navTabs.find((t) => t.id === activeTab) || navTabs[0];
  }, [navTabs, activeTab]);

  const currentSubtabTitle = useMemo(() => {
    switch (activeTab) {
      case 'ringkasan': return 'Pusat Kendali';
      case 'struktur': return 'Struktur Organisasi Eskul';
      case 'jurnal_proker': return 'Jurnal, Proker & Dokumentasi';
      case 'anggota': return 'Anggota Eskul';
      case 'nilai': return 'Penilaian Eskul';
      case 'prestasi': return 'Prestasi & Kejuaraan Eskul';
      case 'jadwal': return 'Jadwal Latihan';
      case 'aturan_presensi': return 'Aturan Presensi Guru Eskul';
      case 'rekap': return 'Cetak Nilai';
      case 'berita_web': return 'Berita Web Sekolah (Ekskul & Jurnalistik)';
      default: return 'Beranda';
    }
  }, [activeTab]);

  return (
    <PremiumFeatureGate feature="kesiswaan">
      <div className="space-y-4 w-full max-w-full min-w-0">
        {/* 1. Universal Topbar Terkunci Ramping (Murni Judul + Kembali) */}
        <UniversalEcosystemTopbar
          ecosystem="ekskul"
          title={currentSubtabTitle}
          icon={Compass}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
          actions={
            <button
              type="button"
              onClick={() => setShowMobileFilter((prev) => !prev)}
              className={cn(
                'lg:hidden w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0',
                showMobileFilter
                  ? 'bg-white text-rose-800 shadow-xs'
                  : 'bg-white/15 hover:bg-white/25 text-white ring-1 ring-white/25 backdrop-blur-xs'
              )}
              title="Atur Periode Akademik"
              aria-label="Atur Periode Akademik"
            >
              <SlidersHorizontal size={14} />
            </button>
          }
        />

        {/* Selektor Unit Ekskul Mobile (Tampil untuk Admin/Kesiswaan atau Pembina >=2 Ekskul) */}
        {canShowEskulSelector && eskulSelectorOptions.length > 1 && (
          <div className="lg:hidden p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 shadow-xs flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevEskul}
              aria-label="Ekskul sebelumnya"
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              value={normalizedData.validSelectedId}
              onChange={(e) => handleSelectEskul(e.target.value)}
              aria-label="Pilih Unit Ekstrakurikuler"
              className="flex-1 min-w-0 h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
            >
              {eskulSelectorOptions.map((opt) => (
                <option key={opt.id || 'all'} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 px-1 shrink-0">
              {activeEskulOptionIndex + 1}/{eskulSelectorOptions.length}
            </span>
            <button
              type="button"
              onClick={handleNextEskul}
              aria-label="Ekskul berikutnya"
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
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
            title="Ekstrakurikuler & Organisasi"
            subtitle={`${tpTahun ? `TP ${tpTahun}` : 'Aktif'} • ${semesterNama}`}
            roleBadge="EKSTRAKURIKULER"
            scope="ekskul"
            roleIcon={Compass}
            tabs={navTabs}
            activeTab={activeTab}
            onSelectTab={(tabId) => handleTabSelect(tabId as EkskulTabId)}
          />

        {/* 2. Desktop 2-Column Sidebar Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
          {/* Left Column: Sidebar Controls (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
          <aside className="hidden lg:block self-start space-y-3 pb-12">
            {/* Identity Card (Ecosystem Banner Accent) */}
            <div className={cn("p-3.5 rounded-2xl text-white shadow-xs space-y-2.5 border relative overflow-hidden", getEcosystemTokens('ekskul').heroBorder)} style={{ background: getEcosystemTokens('ekskul').heroBg }}>
              <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
              <div className="flex items-center gap-3 relative z-10">
                <div className={cn(
                  "w-10 h-10 rounded-xl border border-white/30 flex items-center justify-center font-black text-xs tracking-wider shrink-0 overflow-hidden shadow-xs",
                  normalizedData.activeEskulObj?.logo_url ? "bg-white p-1" : "bg-white/20 backdrop-blur-xs text-white"
                )}>
                  {normalizedData.activeEskulObj?.logo_url ? (
                    <img
                      src={resolveProfilePhotoUrl(normalizedData.activeEskulObj.logo_url)}
                      alt={normalizedData.activeEskulObj.nama}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Compass className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-100/90 block leading-tight drop-shadow-2xs">
                    Minat &amp; Bakat
                  </span>
                  <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase drop-shadow-2xs truncate" title={normalizedData.activeEskulObj?.nama || 'Ekskul'}>
                    {normalizedData.activeEskulObj?.nama || 'Ekskul'}
                  </h2>
                </div>
              </div>

              {/* Badge Info Periode */}
              <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[11px] text-white/90 relative z-10">
                <span className="font-medium text-rose-100/80">Periode Aktif</span>
                <span className="font-bold text-white text-[10px] bg-white/20 backdrop-blur-xs border border-white/25 px-2 py-0.5 rounded-md truncate max-w-[120px]">
                  {tpTahun ? `TP ${tpTahun}` : 'Aktif'}
                </span>
              </div>

              {/* Info Pembina saat 1 Ekskul spesifik aktif */}
              {normalizedData.activeEskulObj && normalizedData.activePembinaNames.length > 0 && (
                <div className="pt-2 border-t border-white/20 space-y-1 relative z-10">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-rose-100/80 flex items-center gap-1">
                    <UserCheck className="w-3 h-3" />
                    Pembina ({normalizedData.activePembinaNames.length})
                  </span>
                  <div className="text-[11px] font-semibold text-white/95 leading-snug truncate" title={normalizedData.activePembinaNames.join(', ')}>
                    {normalizedData.activePembinaNames.slice(0, 2).join(', ')}
                    {normalizedData.activePembinaNames.length > 2 ? ` +${normalizedData.activePembinaNames.length - 2}` : ''}
                  </div>
                </div>
              )}

              {/* Selektor Unit Ekskul & Navigasi Maju-Mundur (Khusus Admin/Kesiswaan atau Pembina >=2 Ekskul) */}
              {canShowEskulSelector && eskulSelectorOptions.length > 1 && (
                <div className="pt-2.5 border-t border-white/20 space-y-2 relative z-10">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-100/90">
                      Pilih Ekskul
                    </span>
                    <span className="text-[10px] font-mono font-bold text-white/90 bg-black/20 px-1.5 py-0.5 rounded">
                      {activeEskulOptionIndex + 1} / {eskulSelectorOptions.length}
                    </span>
                  </div>
                  <select
                    value={normalizedData.validSelectedId}
                    onChange={(e) => handleSelectEskul(e.target.value)}
                    aria-label="Pilih Unit Ekstrakurikuler"
                    className="w-full h-8 px-2 rounded-lg bg-white/95 text-slate-900 text-[11px] font-bold border border-white/40 focus:outline-none focus:ring-2 focus:ring-rose-300/60 cursor-pointer"
                  >
                    {eskulSelectorOptions.map((opt) => (
                      <option key={opt.id || 'all'} value={opt.id} className="text-slate-900 bg-white">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handlePrevEskul}
                      aria-label="Ekskul sebelumnya"
                      className="h-7 px-2 rounded-lg bg-white/15 hover:bg-white/25 active:bg-white/30 border border-white/20 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Sebelumnya</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleNextEskul}
                      aria-label="Ekskul berikutnya"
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
                        ? `${getEcosystemTokens('ekskul').activeButton} shadow-xs font-bold`
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{tab.label}</span>
                    </div>
                    {tab.badge !== undefined && tab.badge !== null && Number(tab.badge) > 0 && (
                      <span
                        className={cn(
                          'px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none',
                          isActive ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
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

          {/* Right Column: Tab Panels with Keep-Alive Cache (0ms Switch) + Code Splitting */}
          <main className="min-w-0">
            <Suspense fallback={<div className="py-16 flex justify-center"><Loader size="md" /></div>}>
            {visitedTabs.has('ringkasan') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'ringkasan'}
                className={cn('w-full min-w-0', activeTab === 'ringkasan' ? 'block' : 'hidden')}
              >
                <EkskulBerandaTab
                  stats={stats}
                  tpTahun={tpTahun}
                  semesterNama={semesterNama}
                  onSelectTab={handleTabSelect}
                />
              </div>
            )}

            {visitedTabs.has('struktur') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'struktur'}
                className={cn('w-full min-w-0', activeTab === 'struktur' ? 'block' : 'hidden')}
              >
                <EkskulStrukturTab
                  eskulList={normalizedData.rawEskul}
                  anggotaList={normalizedData.rawAnggota}
                  pembinaList={normalizedData.rawPembina}
                  tahunPelajaranId={activeTpId}
                  tpTahun={tpTahun}
                  initialEskulId={normalizedData.validSelectedId}
                />
              </div>
            )}

            {visitedTabs.has('jurnal_proker') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'jurnal_proker'}
                className={cn('w-full min-w-0', activeTab === 'jurnal_proker' ? 'block' : 'hidden')}
              >
                <EkskulJurnalProkerTab
                  eskulList={normalizedData.rawEskul}
                  pembinaList={normalizedData.rawPembina}
                  tahunPelajaranId={academicFilter.values.tahunPelajaranId}
                  semesterId={academicFilter.values.semesterId}
                  tpTahun={tpTahun}
                  semesterNama={semesterNama}
                />
              </div>
            )}

            {visitedTabs.has('anggota') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'anggota'}
                className={cn('w-full min-w-0', activeTab === 'anggota' ? 'block' : 'hidden')}
              >
                <EkskulAnggotaTab tahunPelajaranId={activeTpId} />
              </div>
            )}

            {visitedTabs.has('nilai') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'nilai'}
                className={cn('w-full min-w-0', activeTab === 'nilai' ? 'block' : 'hidden')}
              >
                <EkskulNilaiTab />
              </div>
            )}

            {visitedTabs.has('prestasi') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'prestasi'}
                className={cn('w-full min-w-0 space-y-3', activeTab === 'prestasi' ? 'block' : 'hidden')}
              >
                {normalizedData.rawEskul.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[11px] font-bold text-slate-500 px-2">Filter Ekskul:</span>
                    <button
                      type="button"
                      onClick={() => setSelectedPrestasiEskulId('ALL')}
                      className={cn(
                        'px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer',
                        selectedPrestasiEskulId === 'ALL'
                          ? 'bg-indigo-600 text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      )}
                    >
                      Semua Ekskul
                    </button>
                    {normalizedData.rawEskul.map((ek: any) => {
                      const effectiveSelected = selectedPrestasiEskulId ?? normalizedData.rawEskul[0]?.id;
                      return (
                        <button
                          key={ek.id}
                          type="button"
                          onClick={() => setSelectedPrestasiEskulId(ek.id)}
                          className={cn(
                            'px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer',
                            effectiveSelected === ek.id
                              ? 'bg-indigo-600 text-white shadow-2xs'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          )}
                        >
                          {ek.nama}
                        </button>
                      );
                    })}
                  </div>
                )}
                {(() => {
                  const effectiveId =
                    normalizedData.rawEskul.length === 1
                      ? normalizedData.rawEskul[0]?.id
                      : selectedPrestasiEskulId === 'ALL'
                      ? undefined
                      : selectedPrestasiEskulId ?? normalizedData.rawEskul[0]?.id;
                  const activeEskulObj = normalizedData.rawEskul.find((ek: any) => ek.id === effectiveId);
                  return (
                    <PrestasiView
                      hideLayout={true}
                      jenisKegiatanId={activeEskulObj?.id}
                      jenisKegiatanNama={activeEskulObj?.nama}
                      ekskulOnly={!activeEskulObj}
                    />
                  );
                })()}
              </div>
            )}

            {visitedTabs.has('jadwal') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'jadwal'}
                className={cn('w-full min-w-0', activeTab === 'jadwal' ? 'block' : 'hidden')}
              >
                <EkskulJadwalTab selectedEskulName={normalizedData.activeEskulObj?.nama} />
              </div>
            )}

            {visitedTabs.has('aturan_presensi') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'aturan_presensi'}
                className={cn('w-full min-w-0', activeTab === 'aturan_presensi' ? 'block' : 'hidden')}
              >
                <KegiatanWajibPolicyPanel scope="ESKUL" />
              </div>
            )}

            {visitedTabs.has('rekap') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'rekap'}
                className={cn('w-full min-w-0', activeTab === 'rekap' ? 'block' : 'hidden')}
              >
                <EkskulRekapTab
                  tpTahun={tpTahun}
                  semesterNama={semesterNama}
                />
              </div>
            )}

            {visitedTabs.has('berita_web') && (
              <div
                role="tabpanel"
                aria-hidden={activeTab !== 'berita_web'}
                className={cn('w-full min-w-0', activeTab === 'berita_web' ? 'block' : 'hidden')}
              >
                <WebSekolahBeritaView
                  divisionScope="EKSKUL"
                  unitLabel={
                    stats.kegiatan_aktif?.[0]?.nama
                      ? `Ekskul ${stats.kegiatan_aktif[0].nama}`
                      : undefined
                  }
                  hideLayout={true}
                />
              </div>
            )}
            </Suspense>
          </main>
        </div>
      </div>
    </PremiumFeatureGate>
  );
};

export default EkskulDashboard;
