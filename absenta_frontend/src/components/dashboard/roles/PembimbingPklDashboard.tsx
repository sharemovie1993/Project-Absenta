import React, { useState, useMemo, useEffect, useCallback, lazy, Suspense } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Briefcase, Users, Clock, Calendar, CalendarCheck, Award, Printer,
  ArrowLeft, SlidersHorizontal, RefreshCw, Building2, CheckCircle2, ChevronRight, UserCheck, ShieldCheck, ArrowUpRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { hubinApi, type SiswaPkl } from '@/api/hubin.api';
import PremiumFeatureGate from '@/components/auth/PremiumFeatureGate';
import { useCapabilities } from '@/hooks/useCapabilities';
import { Badge, Button } from '@/components/ui';
import toast from 'react-hot-toast';

// Types & Skeletons
import type { PklTabId, PklNavTabItem, PklDashboardStats, SiswaBimbinganItem, KunjunganMonitoringItem } from './pembimbing-pkl/types';
import { PembimbingPklDashboardSkeleton } from './pembimbing-pkl/PembimbingPklDashboardSkeleton';

// Lazy-loaded Subtabs with Suspense (Pilar 21B & TBT Optimization)
const PklRingkasanTab = lazy(() => import('./pembimbing-pkl/tabs/PklRingkasanTab').then(m => ({ default: m.PklRingkasanTab })));
const PklBimbinganTab = lazy(() => import('./pembimbing-pkl/tabs/PklBimbinganTab').then(m => ({ default: m.PklBimbinganTab })));
const PklJurnalTab = lazy(() => import('./pembimbing-pkl/tabs/PklJurnalTab').then(m => ({ default: m.PklJurnalTab })));
const PklMonitoringTab = lazy(() => import('./pembimbing-pkl/tabs/PklMonitoringTab').then(m => ({ default: m.PklMonitoringTab })));
const PklPenilaianTab = lazy(() => import('./pembimbing-pkl/tabs/PklPenilaianTab').then(m => ({ default: m.PklPenilaianTab })));
const PklRekapTab = lazy(() => import('./pembimbing-pkl/tabs/PklRekapTab').then(m => ({ default: m.PklRekapTab })));
import { extractLogbooksFromPenempatan, rejectLogbookAction, mapSiswaBimbingan } from './pembimbing-pkl/logbookUtils';
import { evaluateDudiCompleteness } from '@/components/hubin/nilai-pkl/types';
import { 
  UniversalMobileSubtabSidebar, 
  useMobileSubtabSidebar,
  UniversalEcosystemTopbar,
} from './common';

const AbsensiPklView = lazy(() =>
  import('@/components/hubin/absensi/AbsensiPklView').then((m) => ({ default: m.AbsensiPklView }))
);

const RekapAbsensiPklView = lazy(() =>
  import('@/components/hubin/absensi/RekapAbsensiPklView').then((m) => ({ default: m.RekapAbsensiPklView }))
);

const SiswaBimbinganDetailModal = lazy(() =>
  import('@/components/hubin/SiswaBimbinganDetailModal').then((m) => ({ default: m.SiswaBimbinganDetailModal }))
);

export interface PembimbingPklDashboardProps {
  user?: {
    id?: string;
    full_name?: string;
    guru_profile?: {
      id?: string;
      nama_lengkap?: string;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
}

export const PembimbingPklDashboard: React.FC<PembimbingPklDashboardProps> = ({ user }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isHubin, isAdmin } = useCapabilities();
  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab') as PklTabId | null;

  const validTabs: PklTabId[] = ['ringkasan', 'bimbingan', 'verifikasi_absensi', 'absensi', 'jurnal', 'monitoring', 'penilaian', 'rekap'];

  // Mobile Filter Collapsible State
  const [showMobileFilter, setShowMobileFilter] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedDetailSiswa, setSelectedDetailSiswa] = useState<SiswaBimbinganItem | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<'presensi' | 'logbook'>('presensi');

  // Active Tab State
  const [activeTab, setActiveTab] = useState<PklTabId>(() => (subtabParam && validTabs.includes(subtabParam) ? subtabParam : 'ringkasan'));
  const [visitedTabs, setVisitedTabs] = useState<Set<PklTabId>>(() => new Set([activeTab]));
  const [monitoringKey, setMonitoringKey] = useState(0);
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('pembimbing_pkl');

  // Synchronize Tab with URL & Keep-Alive Cache
  useEffect(() => {
    if (subtabParam && validTabs.includes(subtabParam) && subtabParam !== activeTab) {
      if (subtabParam === 'monitoring') {
        setMonitoringKey((k) => k + 1);
      }
      setActiveTab(subtabParam);
    }
  }, [subtabParam, activeTab]);

  useEffect(() => {
    setVisitedTabs((prev) => (prev.has(activeTab) ? prev : new Set(prev).add(activeTab)));
  }, [activeTab]);

  const handleTabSelect = useCallback(
    (tabId: PklTabId) => {
      if (tabId === 'monitoring') {
        setMonitoringKey((k) => k + 1);
      }
      setActiveTab(tabId);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', 'pembimbing_pkl');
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

  const tpId = academicFilter.values.tahunPelajaranId || academicFilter.activeTpYear?.id;
  const tpTahun = academicFilter.activeTpYear?.tahun || '';
  const semesterNama = (academicFilter.activeSemester as any)?.nama_semester || (academicFilter.activeSemester as any)?.nama || '';

  // Data Queries: Siswa Penempatan PKL untuk Pembimbing ini
  const guruId = user?.guru_profile?.id || user?.id;

  const { data: penempatanRes, isLoading, refetch: refetchPenempatan } = useQuery({
    queryKey: ['hubin-penempatan-pembimbing', guruId, tpId],
    queryFn: async () => {
      const res = await hubinApi.getPenempatan({
        pembimbing_id: guruId,
        tahun_pelajaran_id: tpId,
        limit: 100,
      });
      return Array.isArray(res?.data) ? res.data : [];
    },
    enabled: Boolean(guruId && tpId),
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refetchPenempatan();
      toast.success('Data bimbingan PKL diperbarui!');
    } catch {
      toast.error('Gagal memperbarui data.');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Compute Stats & Data Model
  const { stats, siswaList, logbookList, kunjunganList } = useMemo(() => {
    const rawList: SiswaPkl[] = Array.isArray(penempatanRes) ? penempatanRes : (penempatanRes as any)?.data || [];

    const rawMapById = new Map<string, any>();
    rawList.forEach((r: any) => rawMapById.set(r.id, r));

    const mappedSiswa = mapSiswaBimbingan(rawList).map((s) => {
      const raw = rawMapById.get(s.id);
      const evalRes = raw ? evaluateDudiCompleteness(raw) : { isComplete: false, missingFields: [] as string[] };
      return {
        ...s,
        is_nilai_complete: evalRes.isComplete,
        nilai_missing_reason: evalRes.isComplete
          ? undefined
          : Array.isArray((evalRes as any).missingFields) && (evalRes as any).missingFields.length > 0
          ? `Belum lengkap (${(evalRes as any).missingFields.length} komponen)`
          : 'Belum dinilai',
      };
    });

    const uniqueMitra = new Set(mappedSiswa.map((s) => s.nama_mitra));
    const activeCount = mappedSiswa.filter((s) => s.status === 'AKTIF').length;
    const completedCount = mappedSiswa.filter((s) => s.status === 'SELESAI').length;

    // Deduplikasi sesi supervisi fisik nyata (berdasarkan mitra, tanggal & tahap)
    const sessionMap = new Map<string, KunjunganMonitoringItem & { tanggal_iso: string }>();
    rawList.forEach((p) => {
      let list: any[] = [];
      if (Array.isArray(p.kunjungan_json)) list = p.kunjungan_json;
      else if (typeof p.kunjungan_json === 'string') {
        try { list = JSON.parse(p.kunjungan_json); } catch { list = []; }
      }
      list.forEach((k: any, idx: number) => {
        const mId = p.Mitra?.id || p.mitra_id || 'mitra';
        const dateKey = k.tanggal ? String(k.tanggal).slice(0, 16) : `visit-${idx}`;
        const tahapKey = k.tahap || 'MONITORING';
        const sessionKey = `${mId}_${dateKey}_${tahapKey}`;
        const studentName = p.Siswa?.nama_siswa || 'Siswa';

        if (!sessionMap.has(sessionKey)) {
          sessionMap.set(sessionKey, {
            id: k.id || sessionKey,
            penempatan_id: p.id,
            nama_mitra: p.Mitra?.nama || 'Mitra Industri DU/DI',
            tanggal_iso: k.tanggal || '',
            tanggal_kunjungan: k.tanggal
              ? new Date(k.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
              : 'Sesi Supervisi',
            tahap: tahapKey,
            tujuan: tahapKey,
            catatan_supervisi: k.catatan || 'Monitoring pelaksanaan PKL siswa.',
            total_siswa: 1,
            siswa_names: [studentName],
          });
        } else {
          const item = sessionMap.get(sessionKey)!;
          if (item.siswa_names && !item.siswa_names.includes(studentName)) {
            item.siswa_names.push(studentName);
            item.total_siswa = item.siswa_names.length;
          }
        }
      });
    });

    const uniqueVisitSessions: KunjunganMonitoringItem[] = Array.from(sessionMap.values())
      .sort((a, b) => new Date(b.tanggal_iso).getTime() - new Date(a.tanggal_iso).getTime());

    const pendingAbsensiCount = rawList.reduce((sum, p: any) => {
      const absList = p.AbsensiPkl || [];
      return sum + absList.filter((a: any) => !a.is_verified).length;
    }, 0);

    const realLogbooks = extractLogbooksFromPenempatan(rawList);

    // Hitung siswa yang belum dinilai lengkap (8 aspek DUDI + Nama Pimpinan + Nama Instruktur)
    const belumDinilaiCount = rawList.filter((p: any) => !evaluateDudiCompleteness(p).isComplete).length;
    const sudahDinilaiCount = rawList.length - belumDinilaiCount;

    // Hitung siswa yang belum pernah dikunjungi (HANYA siswa yang masih AKTIF di industri — jika sudah SELESAI/pulang tidak jadi PR kunjungan)
    const belumDikunjungiCount = rawList.filter((p: any) => {
      if (p.status !== 'AKTIF') return false;
      let list: any[] = [];
      if (Array.isArray(p.kunjungan_json)) list = p.kunjungan_json;
      else if (typeof p.kunjungan_json === 'string') {
        try { list = JSON.parse(p.kunjungan_json); } catch { list = []; }
      }
      return list.length === 0;
    }).length;

    // Deteksi Fase Operasional Lingkup PKL untuk Pembimbing:
    // - Jika semua siswa bimbingan sudah SELESAI (0 AKTIF) & masih ada yang belum dinilai -> PASCA_PKL_PENILAIAN
    // - Jika semua siswa sudah SELESAI & seluruh nilai lengkap -> PASCA_PKL_TUNTAS
    // - Selain itu -> BERLANGSUNG (fase monitoring lapangan)
    const pklPhase: 'BERLANGSUNG' | 'PASCA_PKL_PENILAIAN' | 'PASCA_PKL_TUNTAS' =
      mappedSiswa.length > 0 && activeCount === 0 && completedCount > 0
        ? belumDinilaiCount > 0
          ? 'PASCA_PKL_PENILAIAN'
          : 'PASCA_PKL_TUNTAS'
        : 'BERLANGSUNG';

    // Hitung siswa overdue: tanggal selesai PKL sudah lewat tapi status masih AKTIF (PR Penarikan/Selesai)
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const overdueCount = rawList.filter((p: any) => {
      if (p.status !== 'AKTIF' || !p.tanggal_selesai) return false;
      return new Date(p.tanggal_selesai) < today;
    }).length;

    const computedStats: PklDashboardStats = {
      total_siswa_bimbingan: mappedSiswa.length,
      siswa_aktif: activeCount,
      siswa_selesai: completedCount,
      total_mitra_industri: uniqueMitra.size,
      absensi_pending_verification: pendingAbsensiCount,
      jurnal_pending_review: realLogbooks.filter((l) => l.status_verifikasi === 'MENUNGGU_REVIEW').length,
      total_kunjungan_terlaksana: uniqueVisitSessions.length,
      persentase_dinilai: mappedSiswa.length > 0 ? Math.round((sudahDinilaiCount / mappedSiswa.length) * 100) : 0,
      siswa_bimbingan_list: mappedSiswa,
      kunjungan_terbaru: uniqueVisitSessions,
      siswa_belum_dinilai: belumDinilaiCount,
      siswa_sudah_dinilai: sudahDinilaiCount,
      siswa_belum_dikunjungi: belumDikunjungiCount,
      siswa_overdue: overdueCount,
      pkl_phase: pklPhase,
    };

    return { stats: computedStats, siswaList: mappedSiswa, logbookList: realLogbooks, kunjunganList: uniqueVisitSessions };
  }, [penempatanRes]);

  const selectedRawSiswa = useMemo(() => {
    if (!selectedDetailSiswa) return null;
    const rawList: SiswaPkl[] = Array.isArray(penempatanRes) ? penempatanRes : (penempatanRes as any)?.data || [];
    return rawList.find((r) => r.id === selectedDetailSiswa.id) || {
      id: selectedDetailSiswa.id,
      siswa_id: selectedDetailSiswa.siswa_id,
      Siswa: { id: selectedDetailSiswa.siswa_id, nama_siswa: selectedDetailSiswa.nama_siswa, nis: selectedDetailSiswa.nis, foto: (selectedDetailSiswa as any)?.foto, Kelas: { nama_kelas: selectedDetailSiswa.kelas } },
      Mitra: { id: selectedDetailSiswa.mitra_id, nama: selectedDetailSiswa.nama_mitra },
    };
  }, [selectedDetailSiswa, penempatanRes]);

  // Navigation Items: Badge HANYA untuk item yang MEMERLUKAN TINDAKAN (Actionable To-Do), BUKAN informasi statis
  const navTabs: PklNavTabItem[] = useMemo(
    () => [
      {
        id: 'ringkasan',
        label: 'Ringkasan',
        shortLabel: 'Ringkasan',
        icon: Briefcase,
        // Beranda bersih dari badge counter
      },
      {
        id: 'bimbingan',
        label: 'Bimbingan',
        shortLabel: 'Bimbingan',
        icon: Users,
        // Tindakan: Siswa overdue (lewat tanggal PKL tapi belum ditandai selesai)
        badge: (stats.siswa_overdue ?? 0) > 0 ? stats.siswa_overdue : undefined,
        badgeColor: 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 font-bold',
      },
      {
        id: 'verifikasi_absensi',
        label: 'Verifikasi',
        shortLabel: 'Verifikasi',
        icon: ShieldCheck,
        // Tindakan: Presensi harian yang menunggu verifikasi pembimbing
        badge: (stats.absensi_pending_verification ?? 0) > 0 ? stats.absensi_pending_verification : undefined,
        badgeColor: 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-400 font-black',
      },
      {
        id: 'absensi',
        label: 'Presensi',
        shortLabel: 'Presensi',
        icon: CalendarCheck,
        // Rekap analitik bersih dari badge counter
      },
      {
        id: 'jurnal',
        label: 'Jurnal',
        shortLabel: 'Jurnal',
        icon: Clock,
        // Tindakan: Jurnal siswa yang menunggu review pembimbing
        badge: (stats.jurnal_pending_review ?? 0) > 0 ? stats.jurnal_pending_review : undefined,
        badgeColor: 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 font-bold',
      },
      {
        id: 'monitoring',
        label: 'Monitoring',
        shortLabel: 'Monitoring',
        icon: Calendar,
        // Tindakan: Siswa/DU/DI yang BELUM PERNAH dikunjungi monitoring
        badge: (stats.siswa_belum_dikunjungi ?? 0) > 0 ? stats.siswa_belum_dikunjungi : undefined,
        badgeColor: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-400 font-bold',
      },
      {
        id: 'penilaian',
        label: 'Penilaian',
        shortLabel: 'Penilaian',
        icon: Award,
        // Tindakan: Siswa bimbingan yang BELUM DINILAI (PR Utama Penilaian)
        badge: (stats.siswa_belum_dinilai ?? 0) > 0 ? stats.siswa_belum_dinilai : undefined,
        badgeColor: 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-400 font-black',
      },
      {
        id: 'rekap',
        label: 'Cetak',
        shortLabel: 'Cetak',
        icon: Printer,
        // Pusat cetak utilitas on-demand, bersih dari badge counter
      },
    ],
    [
      stats.siswa_overdue,
      stats.absensi_pending_verification,
      stats.jurnal_pending_review,
      stats.siswa_belum_dikunjungi,
      stats.siswa_belum_dinilai,
    ]
  );

  const activeTabMeta = useMemo(() => {
    return navTabs.find((t) => t.id === activeTab) || navTabs[0];
  }, [navTabs, activeTab]);

  const handleApproveLogbook = useCallback(async (id: string) => {
    await hubinApi.verifyAbsensi(id);
    queryClient.invalidateQueries({ queryKey: ['hubin-penempatan-pembimbing'] });
  }, [queryClient]);

  const handleRejectLogbook = useCallback(async (id: string, notes: string) => {
    const rawList: SiswaPkl[] = Array.isArray(penempatanRes) ? penempatanRes : (penempatanRes as any)?.data || [];
    await rejectLogbookAction(rawList, id, notes);
    queryClient.invalidateQueries({ queryKey: ['hubin-penempatan-pembimbing'] });
  }, [penempatanRes, queryClient]);

  const handleBackNavigation = useCallback(() => {
    if (activeTab !== 'ringkasan') {
      handleTabSelect('ringkasan');
    } else {
      navigate('/dashboard?tab=ringkasan');
    }
  }, [activeTab, handleTabSelect, navigate]);

  const currentSubtabTitle = useMemo(() => {
    switch (activeTab) {
      case 'ringkasan': return 'Pusat Kendali';
      case 'bimbingan': return 'Siswa Bimbingan';
      case 'verifikasi_absensi': return 'Verifikasi Presensi';
      case 'absensi': return 'Rekap Presensi';
      case 'jurnal': return 'Jurnal & Logbook';
      case 'monitoring': return 'Monitoring Industri';
      case 'penilaian': return 'Penilaian PKL';
      case 'rekap': return 'Cetak Nilai';
      default: return 'Beranda';
    }
  }, [activeTab]);

  return (
    <PremiumFeatureGate feature="hubin">
      <div className="space-y-4 w-full max-w-full min-w-0">
        {/* 1. Universal Topbar Terkunci Ramping (Murni Judul + Kembali) */}
        <UniversalEcosystemTopbar
          ecosystem="pembimbing_pkl"
          title={currentSubtabTitle}
          icon={Briefcase}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
          onBack={handleBackNavigation}
          actions={
            <button
              type="button"
              onClick={() => setShowMobileFilter(!showMobileFilter)}
              className={cn(
                'sm:hidden w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0',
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
          <div className="sm:hidden p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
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
          title="Pembimbing PKL"
          subtitle={`${academicFilter.selectedTpNama || '2026/2027'} • DU/DI Kemitraan`}
          roleBadge="PEMBIMBING PKL"
          scope="pembimbing_pkl"
          roleIcon={Briefcase}
          tabs={navTabs}
          activeTab={activeTab}
          onSelectTab={(tabId) => handleTabSelect(tabId as PklTabId)}
        />

        {/* 2. Desktop 2-Column Sidebar Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-4 sm:gap-5 items-start">
          {/* Left Sidebar (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
          <aside className="hidden lg:block sticky top-20 max-h-[calc(100vh-5.5rem)] overflow-y-auto overscroll-contain role-dashboard-sidebar-scroll pr-1.5 space-y-3.5 pb-12">
            {/* Identitas Pembimbing PKL Ringkas (Ecosystem Banner Accent - Teal) */}
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-teal-600 via-teal-600 to-emerald-700 text-white shadow-xs space-y-2.5 border border-teal-500/40 relative overflow-hidden">
              <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
              <div className="flex items-center gap-3 relative z-10">
                <div className="w-10 h-10 rounded-xl bg-white/95 border border-white/40 text-teal-600 flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
                  <UserCheck size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-200 block leading-tight">
                    Pembimbing PKL
                  </span>
                  <h4 className="text-xs font-black text-white truncate">{user?.full_name || 'Guru Pembimbing'}</h4>
                </div>
              </div>

              {/* Status Banner */}
              <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[11px] text-white/80 relative z-10">
                <span className="font-medium text-teal-100">Tahun Pelajaran</span>
                <span className="font-bold text-white font-mono text-[10px] bg-white/20 backdrop-blur-xs px-2 py-0.5 rounded-md truncate">
                  {tpTahun || '2026/2027'} {semesterNama ? `• ${semesterNama}` : ''}
                </span>
              </div>
            </div>

            {/* Vertical Tab Navigation */}
            <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
              {navTabs.map((tab) => {
                const IconComp = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => handleTabSelect(tab.id)}
                    className={cn(
                      'w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left cursor-pointer',
                      isActive ? 'bg-gradient-to-r from-teal-600 to-emerald-700 text-white shadow-xs font-black' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <IconComp size={16} className={cn(isActive ? 'text-white' : 'text-slate-400')} />
                      <span className="truncate">{tab.label}</span>
                    </div>
                    {tab.badge !== undefined && tab.badge !== null && (
                      <span
                        className={cn(
                          'text-[10px] px-2 py-0.5 rounded-full font-bold',
                          isActive ? 'bg-white/25 text-white' : tab.badgeColor || 'bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300'
                        )}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                  );
                })}

                {/* Quick Shortcuts */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                  {/* Quick Access ke Dashboard Hubin Sekolah jika user juga Pengelola Hubin / Admin */}
                  {(isHubin || isAdmin) && (
                    <button
                      type="button"
                      onClick={() => navigate('/dashboard?tab=hubin')}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/80 hover:bg-amber-100 dark:hover:bg-amber-900/80 transition-all cursor-pointer shadow-2xs select-none"
                      title="Buka Dashboard Manajemen Hubin Sekolah"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Briefcase className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="truncate">Dashboard Hubin</span>
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    </button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate('/hubin/mitra')}
                    className="w-full justify-start text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 h-8 px-2"
                  >
                    <Building2 size={13} className="mr-2 text-slate-400" />
                    Katalog Mitra DU/DI
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate('/dashboard?tab=ringkasan')}
                    className="w-full justify-start text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 h-8 px-2"
                  >
                    <ArrowLeft size={13} className="mr-2 text-slate-400" />
                    Kembali ke Portal Guru
                  </Button>
                </div>
              </nav>
            </aside>

          {/* Right Main Body (Keep-Alive Subtabs) */}
          <main className="min-w-0 flex-1 space-y-4">
            {isLoading ? (
              <PembimbingPklDashboardSkeleton />
            ) : (
              <>
                {visitedTabs.has('ringkasan') && (
                  <div className={cn(activeTab === 'ringkasan' ? 'block' : 'hidden')}>
                    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat ringkasan bimbingan...</div>}><PklRingkasanTab stats={stats} tpTahun={tpTahun} semesterNama={semesterNama} onSelectTab={handleTabSelect} onOpenSiswaDetail={(s) => { setModalInitialTab('presensi'); setSelectedDetailSiswa(s); }} /></Suspense>
                  </div>
                )}
                {visitedTabs.has('bimbingan') && (
                  <div className={cn(activeTab === 'bimbingan' ? 'block' : 'hidden')}>
                    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat data bimbingan siswa...</div>}><PklBimbinganTab guruId={guruId} tahunPelajaranId={tpId} semesterId={academicFilter.values.semesterId} siswaList={siswaList} onOpenSiswaDetail={(s) => { setModalInitialTab('presensi'); setSelectedDetailSiswa(s); }} onOpenKunjunganModal={() => handleTabSelect('monitoring')} /></Suspense>
                  </div>
                )}
                {visitedTabs.has('verifikasi_absensi') && (
                  <div className={cn(activeTab === 'verifikasi_absensi' ? 'block' : 'hidden')}>
                    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat verifikasi absensi...</div>}>
                      <AbsensiPklView guruId={guruId} guruNama={user?.full_name || (user as any)?.name || user?.guru_profile?.nama_lengkap} initialTpId={tpId} hideLayout hideScopeBanner hideHeaderStats={false} forcedSubTab="HARIAN" hideSubTabSwitcher attendanceVerificationOnly isModal={false} />
                    </Suspense>
                  </div>
                )}
                {visitedTabs.has('absensi') && (
                  <div className={cn(activeTab === 'absensi' ? 'block' : 'hidden')}>
                    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat matriks presensi...</div>}>
                      <RekapAbsensiPklView guruId={guruId} guruNama={user?.full_name || (user as any)?.name || user?.guru_profile?.nama_lengkap} tahunPelajaranId={tpId} semesterId={academicFilter.values.semesterId} hideLayout className="w-full" />
                    </Suspense>
                  </div>
                )}
                {visitedTabs.has('jurnal') && (
                  <div className={cn(activeTab === 'jurnal' ? 'block' : 'hidden')}>
                    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat jurnal siswa...</div>}><PklJurnalTab
                      siswaList={siswaList}
                      logbookList={logbookList}
                      onApproveLogbook={handleApproveLogbook}
                      onRejectLogbook={handleRejectLogbook}
                      onOpenSiswaDetail={(pId) => {
                        const target = siswaList.find((s) => s.id === pId);
                        if (target) { setModalInitialTab('logbook'); setSelectedDetailSiswa(target); }
                      }}
                    /></Suspense>
                  </div>
                )}
                {visitedTabs.has('monitoring') && (
                  <div className={cn(activeTab === 'monitoring' ? 'block' : 'hidden')}>
                    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat monitoring industri...</div>}><PklMonitoringTab
                      key={monitoringKey}
                      guruId={guruId}
                      tahunPelajaranId={tpId}
                      semesterId={academicFilter.values.semesterId}
                      siswaList={siswaList}
                    /></Suspense>
                  </div>
                )}
                {visitedTabs.has('penilaian') && (
                  <div className={cn(activeTab === 'penilaian' ? 'block' : 'hidden')}>
                    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat lembar penilaian PKL...</div>}><PklPenilaianTab guruId={guruId} tahunPelajaranId={tpId} semesterId={academicFilter.values.semesterId} siswaList={siswaList} /></Suspense>
                  </div>
                )}
                {visitedTabs.has('rekap') && (
                  <div className={cn(activeTab === 'rekap' ? 'block' : 'hidden')}>
                    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat pusat cetak nilai...</div>}><PklRekapTab siswaList={siswaList} kunjunganList={kunjunganList} tpTahun={tpTahun} semesterNama={semesterNama} /></Suspense>
                  </div>
                )}
              </>
            )}
          </main>
        </div>

        {/* Modal Drill-Down Detail Siswa */}
        {selectedDetailSiswa && selectedRawSiswa && (
          <Suspense fallback={null}>
            <SiswaBimbinganDetailModal
              isOpen={Boolean(selectedDetailSiswa)}
              onClose={() => setSelectedDetailSiswa(null)}
              siswaPkl={selectedRawSiswa}
              initialTab={modalInitialTab}
            />
          </Suspense>
        )}
      </div>
    </PremiumFeatureGate>
  );
};
