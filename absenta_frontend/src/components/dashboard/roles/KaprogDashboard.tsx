import React, { useState, useMemo, useCallback, useEffect, Suspense, lazy } from 'react';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  LayoutDashboard,
  GraduationCap,
  Briefcase, 
  CalendarCheck, 
  Users, 
  Wrench, 
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Layers,
  Award,
  ShieldAlert,
  Trophy,
  Printer,
  Scale,
  ClipboardCheck,
  UserCheck,
  ArrowUpRight
} from 'lucide-react';
import { Button, Badge, Loader } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { hubinApi } from '@/api/hubin.api';
import { getKaprogStats } from '@/api/dashboard.api';
import { getJurusanList } from '@/api/academic/jurusan.api';
import { useAuthStore } from '@/store/authStore';
import { useCapabilities } from '@/hooks/useCapabilities';
import type { EditingMitraSlot } from '@/components/hubin/nilai-pkl/PklDeskripsiTpModal';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import toast from 'react-hot-toast';

// Code-splitting modal views to optimize initial dashboard bundle (Pilar 21B & TBT Optimization)
const PenempatanPklView = lazy(() => import('@/components/hubin/penempatan/PenempatanPklView').then(m => ({ default: m.PenempatanPklView })));
const KelasView = lazy(() => import('@/components/academic/kelas/KelasView').then(m => ({ default: m.KelasView })));
const NilaiPklView = lazy(() => import('@/components/hubin/nilai-pkl/NilaiPklView').then(m => ({ default: m.NilaiPklView })));
const AbsensiPklView = lazy(() => import('@/components/hubin/absensi/AbsensiPklView').then(m => ({ default: m.AbsensiPklView })));
const PklDeskripsiTpModal = lazy(() => import('@/components/hubin/nilai-pkl/PklDeskripsiTpModal').then(m => ({ default: m.PklDeskripsiTpModal })));
const PklMatriksTpPrintModal = lazy(() => import('@/components/hubin/nilai-pkl/PklMatriksTpPrintModal').then(m => ({ default: m.PklMatriksTpPrintModal })));
const KaprogGuruDetailModal = lazy(() => import('./kaprog/KaprogGuruDetailModal').then(m => ({ default: m.KaprogGuruDetailModal })));
const SlotRemapPanel = lazy(() => import('@/components/academic/guru-mapel/SlotRemapPanel').then(m => ({ default: m.SlotRemapPanel })));

// Subkomponen Modular Ter-Hardening (Pilar 21B - God File Guard)
import { KaprogBerandaTab } from './kaprog/tabs/KaprogBerandaTab';
import { KaprogSiswaTab } from './kaprog/tabs/KaprogSiswaTab';
import { KaprogPklTab } from './kaprog/tabs/KaprogPklTab';
import { KaprogPlotingPklTab } from './kaprog/tabs/KaprogPlotingPklTab';
import { KaprogRekapPresensiPklTab } from './kaprog/tabs/KaprogRekapPresensiPklTab';
import { KaprogNilaiPklTab } from './kaprog/tabs/KaprogNilaiPklTab';
import { KaprogPlotingPengujiTab } from './kaprog/tabs/KaprogPlotingPengujiTab';
import { KaprogNilaiSidangTab } from './kaprog/tabs/KaprogNilaiSidangTab';
import { KaprogKehadiranTab } from './kaprog/tabs/KaprogKehadiranTab';
import { KaprogPelanggaranTab } from './kaprog/tabs/KaprogPelanggaranTab';
import { KaprogPrestasiTab } from './kaprog/tabs/KaprogPrestasiTab';
import { KaprogGuruTab } from './kaprog/tabs/KaprogGuruTab';
import { KaprogSaranaTab } from './kaprog/tabs/KaprogSaranaTab';
import { KaprogUkkTab } from './kaprog/tabs/KaprogUkkTab';
import { KaprogCetakRaporTab } from './kaprog/tabs/KaprogCetakRaporTab';
import { 
  UniversalMobileSubtabSidebar, 
  useMobileSubtabSidebar,
  UniversalEcosystemTopbar,
} from './common';
import { 
  KaprogTabId, 
  KaprogCategory,
  NavTabItem, 
  KelasKehadiranItem, 
  SiswaAtRiskItem, 
  PelanggaranSiswaItem,
  GuruProduktifItem, 
  SaranaItem, 
  ResolvedJurusan 
} from './kaprog/types';
import {
  KAPROG_CATEGORIES,
  getKaprogNavTabs
} from './kaprog/kaprogNavigation.config';

const HolisticAnalyticsDualTab = React.lazy(() =>
  import('@/components/dashboard/analytics/HolisticAnalyticsDualTab').then((m) => ({
    default: m.HolisticAnalyticsDualTab,
  }))
);
const EkologiMonitoringView = React.lazy(() =>
  import('@/components/kesiswaan/ekologi/EkologiMonitoringView').then((m) => ({
    default: m.EkologiMonitoringView,
  }))
);
const ExpoGuestbookView = React.lazy(() =>
  import('@/components/academic/expo/ExpoGuestbookView').then((m) => ({
    default: m.ExpoGuestbookView,
  }))
);
const WebSekolahBeritaView = React.lazy(() =>
  import('@/components/management/web-sekolah/WebSekolahBeritaView').then((m) => ({
    default: m.WebSekolahBeritaView,
  }))
);
const ProkerDivisiView = React.lazy(() =>
  import('@/components/proker/ProkerDivisiView').then((m) => ({
    default: m.ProkerDivisiView,
  }))
);

export interface KaprogDashboardProps {
  user?: {
    id?: string;
    kaprog_jurusan?: { id?: string; nama?: string; singkatan?: string; kode?: string; logo_url?: string | null };
    [key: string]: unknown;
  };
  kaprogJurusan?: { id?: string; nama?: string; singkatan?: string; kode?: string; logo_url?: string | null } | null;
}

export const KaprogDashboard: React.FC<KaprogDashboardProps> = ({
  user: propUser,
  kaprogJurusan: propJurusan,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user: authUser } = useAuthStore();

  const currentUser = propUser || authUser;
  const { isPembimbingPkl, isAdmin } = useCapabilities();
  const canSwitchJurusan = Boolean(isAdmin);

  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab') as KaprogTabId | null;
  const jurusanIdParam = searchParams.get('jurusanId') || '';

  // Active Tab State (beranda | siswa | pkl | ploting_pkl | presensi_pkl | nilai_pkl | ploting_penguji | sidang_pkl | kehadiran | pelanggaran | prestasi | guru | sarana | ukk | rapor)
  const [activeTab, setActiveTab] = useState<KaprogTabId>(() => {
    if (subtabParam === 'sidang_pkl') return 'nilai_pkl';
    if (subtabParam && ['beranda', 'analitik', 'siswa', 'prestasi', 'ekologi', 'pkl', 'ploting_pkl', 'presensi_pkl', 'nilai_pkl', 'ploting_penguji', 'sidang_pkl', 'kehadiran', 'pelanggaran', 'guru', 'sarana', 'ukk', 'rapor', 'slot_nilai'].includes(subtabParam)) {
      return subtabParam;
    }
    return 'beranda';
  });

  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('kaprog');

  // Keep-Alive Cache: Catat tab yang pernah dibuka agar TIDAK DIHANCURKAN saat pindah tab (Instant 0ms Switch)
  const [visitedTabs, setVisitedTabs] = useState<Set<KaprogTabId>>(() => new Set([activeTab]));

  useEffect(() => {
    const effectiveParam = subtabParam === 'sidang_pkl' ? 'nilai_pkl' : subtabParam;
    if (effectiveParam && ['beranda', 'analitik', 'siswa', 'prestasi', 'ekologi', 'pkl', 'ploting_pkl', 'presensi_pkl', 'nilai_pkl', 'ploting_penguji', 'sidang_pkl', 'kehadiran', 'pelanggaran', 'guru', 'sarana', 'ukk', 'rapor', 'slot_nilai'].includes(effectiveParam)) {
      setActiveTab((curr) => {
        if (curr !== effectiveParam) return effectiveParam;
        return curr;
      });
      setVisitedTabs((prev) => (prev.has(effectiveParam) ? prev : new Set(prev).add(effectiveParam)));
    } else if (!subtabParam) {
      setActiveTab('beranda');
      setVisitedTabs((prev) => (prev.has('beranda') ? prev : new Set(prev).add('beranda')));
    }
  }, [subtabParam]);

  // Search filter inside PKL tab
  const [mitraFilter, setMitraFilter] = useState('');

  // Floating Modal state for inline TP Editing
  const [activeEditingSlot, setActiveEditingSlot] = useState<EditingMitraSlot | null>(null);

  // Floating Modal state for Guru Penugasan & Kontak
  const [selectedGuruPenugasan, setSelectedGuruPenugasan] = useState<GuruProduktifItem | null>(null);

  // Floating Modal state for Scoped PKL Plotting View
  const [isPlottingPklModalOpen, setIsPlottingPklModalOpen] = useState(false);

  const handleClosePlottingModal = useCallback(() => {
    setIsPlottingPklModalOpen(false);
    queryClient.invalidateQueries({ queryKey: ['kaprog-pkl-summary'] });
    queryClient.invalidateQueries({ queryKey: ['kaprog-stats'] });
  }, [queryClient]);

  // Floating Modal state for Scoped Struktur Kelas View
  const [isStrukturKelasModalOpen, setIsStrukturKelasModalOpen] = useState(false);

  const handleCloseStrukturKelasModal = useCallback(() => {
    setIsStrukturKelasModalOpen(false);
    queryClient.invalidateQueries({ queryKey: ['kaprog-stats'] });
    queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
  }, [queryClient]);

  // Floating Modal state for Scoped Rekap & Nilai PKL View
  const [isRekapNilaiModalOpen, setIsRekapNilaiModalOpen] = useState(false);

  const handleCloseRekapNilaiModal = useCallback(() => {
    setIsRekapNilaiModalOpen(false);
    queryClient.invalidateQueries({ queryKey: ['kaprog-pkl-summary'] });
    queryClient.invalidateQueries({ queryKey: ['kaprog-stats'] });
    queryClient.invalidateQueries({ queryKey: ['pkl-rekap'] });
  }, [queryClient]);

  // Floating Modal state for Scoped Monitoring & Presensi PKL View
  const [isMonitoringPklModalOpen, setIsMonitoringPklModalOpen] = useState(false);

  const handleCloseMonitoringPklModal = useCallback(() => {
    setIsMonitoringPklModalOpen(false);
    queryClient.invalidateQueries({ queryKey: ['kaprog-pkl-summary'] });
    queryClient.invalidateQueries({ queryKey: ['kaprog-stats'] });
    queryClient.invalidateQueries({ queryKey: ['absensi-pkl-history'] });
  }, [queryClient]);

  // Floating Modal state for Pratinjau Cetak Matriks TP PKL
  const [isPrintMatriksModalOpen, setIsPrintMatriksModalOpen] = useState(false);

  // Konteks Akademik Standard Platform (useAcademicFilter SSOT)
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
  });

  const academic = useMemo(() => ({
    selectedTahunPelajaran: academicFilter.values.tahunPelajaranId,
    selectedSemester: academicFilter.values.semesterId,
    activeYear: academicFilter.activeTpYear?.tahun || academicFilter.activeTpYear?.nama || '',
    activeYearObj: academicFilter.activeTpYear,
    activeSemester: academicFilter.activeSemester,
    tpOptions: academicFilter.tpOptions,
    semesterOptions: academicFilter.semesterOptions,
    handleTpChange: academicFilter.handleTpChange,
    handleSemesterChange: academicFilter.setSemesterId,
    isLoadingTp: academicFilter.isLoadingTp,
    isLoadingSem: academicFilter.isLoadingSem,
  }), [academicFilter]);

  // Strict Mode: Filter UI HANYA untuk membaca data historis
  const isViewingHistorical = Boolean(
    academic.activeYearObj?.id &&
    academic.selectedTahunPelajaran &&
    academic.selectedTahunPelajaran !== academic.activeYearObj.id
  );

  // --------------------------------------------------------------------------
  // Identitas Jurusan Kaprog Terkunci (RBAC & SK Assignment - Zero Cross-Jurusan)
  // Khusus Admin: tersedia selektor seluruh jurusan + navigasi maju-mundur
  // --------------------------------------------------------------------------
  const assignedJurusan = useMemo(() => {
    return propJurusan || (currentUser as { kaprog_jurusan?: { id?: string; nama?: string; singkatan?: string; kode?: string; logo_url?: string | null } })?.kaprog_jurusan || null;
  }, [propJurusan, currentUser]);

  const { data: adminJurusanListRes } = useQuery({
    queryKey: ['kaprog-admin-jurusan-list'],
    queryFn: () => getJurusanList(1, 100),
    enabled: canSwitchJurusan,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const adminJurusanList = useMemo(() => {
    if (!canSwitchJurusan) return [];
    const list = adminJurusanListRes?.data || [];
    return [...list].sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id'));
  }, [canSwitchJurusan, adminJurusanListRes]);

  const [selectedAdminJurusanId, setSelectedAdminJurusanId] = useState<string>(jurusanIdParam);

  useEffect(() => {
    if (!canSwitchJurusan) return;
    if (jurusanIdParam && jurusanIdParam !== selectedAdminJurusanId) {
      setSelectedAdminJurusanId(jurusanIdParam);
    }
  }, [canSwitchJurusan, jurusanIdParam, selectedAdminJurusanId]);

  const handleSelectAdminJurusan = useCallback((nextId: string) => {
    if (!canSwitchJurusan || !nextId) return;
    setSelectedAdminJurusanId(nextId);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('jurusanId', nextId);
      return next;
    }, { replace: true });
  }, [canSwitchJurusan, setSearchParams]);

  const jurusanId = useMemo(() => {
    if (canSwitchJurusan) {
      if (selectedAdminJurusanId && adminJurusanList.some((j) => j.id === selectedAdminJurusanId)) {
        return selectedAdminJurusanId;
      }
      if (adminJurusanList.length > 0) {
        return adminJurusanList[0].id;
      }
    }
    return assignedJurusan?.id;
  }, [canSwitchJurusan, selectedAdminJurusanId, adminJurusanList, assignedJurusan?.id]);

  const activeAdminJurusanIndex = useMemo(() => {
    if (!canSwitchJurusan || adminJurusanList.length === 0) return -1;
    const idx = adminJurusanList.findIndex((j) => j.id === jurusanId);
    return idx >= 0 ? idx : 0;
  }, [canSwitchJurusan, adminJurusanList, jurusanId]);

  const handlePrevJurusan = useCallback(() => {
    if (!canSwitchJurusan || adminJurusanList.length <= 1) return;
    const prevIdx = (activeAdminJurusanIndex - 1 + adminJurusanList.length) % adminJurusanList.length;
    handleSelectAdminJurusan(adminJurusanList[prevIdx].id);
  }, [canSwitchJurusan, adminJurusanList, activeAdminJurusanIndex, handleSelectAdminJurusan]);

  const handleNextJurusan = useCallback(() => {
    if (!canSwitchJurusan || adminJurusanList.length <= 1) return;
    const nextIdx = (activeAdminJurusanIndex + 1) % adminJurusanList.length;
    handleSelectAdminJurusan(adminJurusanList[nextIdx].id);
  }, [canSwitchJurusan, adminJurusanList, activeAdminJurusanIndex, handleSelectAdminJurusan]);

  // --------------------------------------------------------------------------
  // Data Fetching: 1. PKL Summary (Dual-Layer Cache)
  // --------------------------------------------------------------------------
  const {
    data: pklSummaryRes,
    isLoading: pklLoading,
    isFetching: pklFetching,
    refetch: refetchPkl,
  } = useQuery({
    queryKey: ['kaprog-pkl-summary', jurusanId, academic.selectedTahunPelajaran, academic.selectedSemester],
    queryFn: () => hubinApi.getKaprogSummary({
      jurusan_id: jurusanId,
      tahun_pelajaran_id: academic.selectedTahunPelajaran || undefined,
      semester_id: academic.selectedSemester || undefined,
    }).catch(() => null),
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // --------------------------------------------------------------------------
  // Data Fetching: 2. Kaprog Role Stats (Scoped Real Data Engine - Auto-Sync)
  // --------------------------------------------------------------------------
  const {
    data: kaprogStatsRes,
    isLoading: statsLoading,
    refetch: refetchStats,
  } = useQuery({
    queryKey: ['kaprog-stats', jurusanId, academic.selectedTahunPelajaran, academic.selectedSemester],
    queryFn: () => getKaprogStats({
      jurusan_id: jurusanId,
      tahun_pelajaran_id: academic.selectedTahunPelajaran || undefined,
      semester_id: academic.selectedSemester || undefined,
    }).catch(() => null),
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const pklSummaryData = pklSummaryRes?.data || null;
  const kaprogStatsData = kaprogStatsRes?.data || kaprogStatsRes || null;

  // Konteks Akademik Aktif (Tahun Pelajaran & Semester)
  const konteksAkademik = useMemo(() => {
    return kaprogStatsData?.konteksAkademik || null;
  }, [kaprogStatsData]);

  // Resolved Jurusan Info (Terkunci Sesuai SK Kaprog, atau Jurusan Terpilih khusus Admin)
  const resolvedJurusan: ResolvedJurusan = useMemo(() => {
    const base = kaprogStatsData?.jurusan || pklSummaryData?.jurusan || {};
    const adminPicked = canSwitchJurusan && activeAdminJurusanIndex >= 0
      ? adminJurusanList[activeAdminJurusanIndex]
      : null;
    const assign = adminPicked || assignedJurusan || {};
    return {
      id: assign.id || base.id || 'jurusan-default',
      nama: assign.nama || base.nama || 'Program Keahlian',
      singkatan: assign.singkatan || base.singkatan || 'KAPROG',
      kode: assign.kode || base.kode || assign.singkatan || base.singkatan || 'KPR',
      logo_url: (assign as any)?.logo_url || base.logo_url || (assign as any)?.logoUrl || (base as any)?.logoUrl || null,
    };
  }, [canSwitchJurusan, activeAdminJurusanIndex, adminJurusanList, assignedJurusan, kaprogStatsData, pklSummaryData]);

  // Status Perumusan TP Mitra (Dari API Riil Hubin)
  const tpStatus = useMemo(() => {
    return (
      pklSummaryData?.tpStatus ||
      kaprogStatsData?.pklSummary?.tpStatus || {
        totalMitra: 0,
        filledMitra: 0,
        pendingMitra: 0,
        completionPercentage: 0,
      }
    );
  }, [pklSummaryData, kaprogStatsData]);

  // Status Penilaian Siswa PKL (Dari API Riil Hubin)
  const penilaianStatus = useMemo(() => {
    return (
      pklSummaryData?.penilaianStatus ||
      kaprogStatsData?.pklSummary?.penilaianStatus || {
        totalSiswaPkl: 0,
        sudahDinilaiDudi: 0,
        belumDinilaiDudi: 0,
        sudahSidang: 0,
        belumSidang: 0,
      }
    );
  }, [pklSummaryData, kaprogStatsData]);

  // Daftar Perusahaan Mitra PKL
  const mitraList = useMemo(() => {
    return (
      pklSummaryData?.allMitraList ||
      pklSummaryData?.mitraList ||
      kaprogStatsData?.pklSummary?.allMitraList ||
      kaprogStatsData?.pklSummary?.mitraList ||
      []
    );
  }, [pklSummaryData, kaprogStatsData]);

  // Filtered Mitra List berdasarkan keyword search
  const filteredMitraList = useMemo(() => {
    if (!mitraFilter.trim()) return mitraList;
    const query = mitraFilter.toLowerCase();
    return (mitraList || [])?.filter(
      (m: { nama_mitra?: string; bidang_usaha?: string; rombel_list?: string[] }) =>
        m.nama_mitra?.toLowerCase().includes(query) ||
        m.bidang_usaha?.toLowerCase().includes(query) ||
        m.rombel_list?.some((r: string) => r.toLowerCase().includes(query))
    );
  }, [mitraList, mitraFilter]);

  // Daftar Kehadiran Siswa per Kelas Rombel (Data Riil Backend)
  const kelasKehadiranList: KelasKehadiranItem[] = useMemo(() => {
    return kaprogStatsData?.kehadiranKelas || [];
  }, [kaprogStatsData]);

  // Daftar Siswa Butuh Perhatian Khusus (Flag At-Risk Presensi)
  const atRiskStudents: SiswaAtRiskItem[] = useMemo(() => {
    return kaprogStatsData?.siswaAtRisk || [];
  }, [kaprogStatsData]);

  // Catatan Kedisiplinan & Pelanggaran Siswa Kejuruan (Opsi 2)
  const pelanggaranList: PelanggaranSiswaItem[] = useMemo(() => {
    return kaprogStatsData?.pelanggaranSiswa || [];
  }, [kaprogStatsData]);

  // Daftar Guru Produktif Mengajar Hari Ini (Data Riil Jadwal & Sesi KBM)
  const guruProduktifList: GuruProduktifItem[] = useMemo(() => {
    return kaprogStatsData?.guruProduktif || [];
  }, [kaprogStatsData]);

  // Sarana & Lab Bengkel Jurusan
  const saranaCounts = useMemo(() => {
    if (kaprogStatsData?.saranaBengkel) {
      return {
        total: kaprogStatsData.saranaBengkel.totalAlat || 0,
        dipinjam: kaprogStatsData.saranaBengkel.dipinjam || 0,
        rusak: kaprogStatsData.saranaBengkel.rusak || 0,
      };
    }
    return { total: 0, dipinjam: 0, rusak: 0 };
  }, [kaprogStatsData]);

  const saranaList: SaranaItem[] = useMemo(() => {
    return kaprogStatsData?.saranaBengkel?.items || [];
  }, [kaprogStatsData]);

  // Actionable Counter: Siswa Jurusan yang Belum Dinilai DUDI
  const belumNilaiDudiCount = useMemo(() => {
    if (penilaianStatus?.belumDinilaiDudi !== undefined && penilaianStatus?.belumDinilaiDudi !== null) {
      return Number(penilaianStatus.belumDinilaiDudi);
    }
    const total = Number(penilaianStatus?.totalSiswaPkl || 0);
    const sudah = Number(penilaianStatus?.sudahDinilaiDudi || 0);
    return Math.max(0, total - sudah);
  }, [penilaianStatus]);

  // Actionable Counter: Siswa Jurusan yang Belum Mengikuti / Dinilai Sidang PKL
  const belumSidangCount = useMemo(() => {
    if (penilaianStatus?.belumSidang !== undefined && penilaianStatus?.belumSidang !== null) {
      return Number(penilaianStatus.belumSidang);
    }
    const total = Number(penilaianStatus?.totalSiswaPkl || 0);
    const sudah = Number(penilaianStatus?.sudahSidang || 0);
    return Math.max(0, total - sudah);
  }, [penilaianStatus]);

  // Tabs Navigation Definition (SSOT Kanonikal - 100% DRY)
  const navTabs: NavTabItem[] = useMemo(
    () =>
      getKaprogNavTabs({
        saranaRusak: saranaCounts.rusak,
        atRiskStudents: atRiskStudents.length,
        pelanggaran: (pelanggaranList || []).length,
        pendingMitra: tpStatus.pendingMitra,
        belumNilaiDudi: belumNilaiDudiCount,
        belumSidang: belumSidangCount,
      }),
    [
      saranaCounts.rusak,
      atRiskStudents.length,
      pelanggaranList,
      tpStatus.pendingMitra,
      belumNilaiDudiCount,
      belumSidangCount,
    ]
  );

  const categories = KAPROG_CATEGORIES;

  // Cache Invalidation Helper: Sinkronisasi Real-Time ke seluruh Modul Rapor & Hubin
  const invalidateAllPklAndRaporQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['kaprog-pkl-summary'] });
    queryClient.invalidateQueries({ queryKey: ['kaprog-stats'] });
    queryClient.invalidateQueries({ queryKey: ['hubin-penempatan-student-pkl'] });
    queryClient.invalidateQueries({ queryKey: ['hubin-penempatan'] });
    queryClient.invalidateQueries({ queryKey: ['pkl-penempatan'] });
    queryClient.invalidateQueries({ queryKey: ['pkl-leger'] });
    queryClient.invalidateQueries({ queryKey: ['pkl-rekap'] });
    queryClient.invalidateQueries({ queryKey: ['rapor-data'] });
    queryClient.invalidateQueries({ queryKey: ['rapor-leger'] });
    queryClient.invalidateQueries({ queryKey: ['deskripsi-tp-list'] });
    // Sinkronkan kanal peringatan "Tugas Saya" di Beranda Guru (Formulasi TP DUDI Kajur)
    queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
  }, [queryClient]);

  // Mutation: Simpan Deskripsi TP Inline
  const saveTpMutation = useMutation({
    mutationFn: (payload: { mitra_id: string; jurusan_id?: string; tahun_pelajaran_id?: string; deskripsi_tp: string }) =>
      hubinApi.upsertSettingDeskripsiPkl({
        mitra_id: payload.mitra_id,
        deskripsi_tp: payload.deskripsi_tp,
        jurusan_id: payload.jurusan_id || resolvedJurusan?.id,
        tahun_pelajaran_id: payload.tahun_pelajaran_id || academic.selectedTahunPelajaran || undefined,
      }),
    onSuccess: () => {
      toast.success('Deskripsi Tujuan Pembelajaran berhasil disimpan');
      setActiveEditingSlot(null);
      invalidateAllPklAndRaporQueries();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      const msg = err.response?.data?.message || 'Gagal menyimpan deskripsi TP';
      toast.error(msg);
    },
  });

  // Mutation: Rollover Deskripsi TP Massal dari Tahun Sebelumnya
  const rolloverTpMutation = useMutation({
    mutationFn: () =>
      hubinApi.rolloverDeskripsiTp({
        jurusan_id: resolvedJurusan?.id,
        to_tahun_pelajaran_id: academic.selectedTahunPelajaran || undefined,
      }),
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Berhasil menyalin seluruh rumusan TP dari tahun sebelumnya');
      invalidateAllPklAndRaporQueries();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      const msg = err.response?.data?.message || 'Gagal melakukan rollover TP';
      toast.error(msg);
    },
  });

  // Mutation: Hapus Deskripsi TP
  const deleteTpMutation = useMutation({
    mutationFn: (savedId: string) => hubinApi.deleteSettingDeskripsiPkl(savedId),
    onSuccess: () => {
      toast.success('Deskripsi TP berhasil dihapus');
      setActiveEditingSlot(null);
      invalidateAllPklAndRaporQueries();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      const msg = err.response?.data?.message || 'Gagal menghapus deskripsi TP';
      toast.error(msg);
    },
  });

  // Handlers dibungkus useCallback (Pilar 3: Optimasi DOM Churn & Keep-Alive Tab Registration)
  const handleTabSelect = useCallback((tabId: KaprogTabId) => {
    setActiveTab(tabId);
    setVisitedTabs((prev) => (prev.has(tabId) ? prev : new Set(prev).add(tabId)));

    const currentSubtab = searchParams.get('subtab') || 'beranda';
    if (currentSubtab !== tabId) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        const parentTab = prev.get('tab') || 'kaprog';
        next.set('tab', parentTab);
        if (tabId === 'beranda') {
          next.delete('subtab');
        } else {
          next.set('subtab', tabId);
        }
        return next;
      }, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleSelectEditingSlot = useCallback((slot: EditingMitraSlot) => {
    setActiveEditingSlot(slot);
  }, []);

  const handleCloseEditingSlot = useCallback(() => {
    setActiveEditingSlot(null);
  }, []);

  const handleSelectGuru = useCallback((guru: GuruProduktifItem) => {
    setSelectedGuruPenugasan(guru);
  }, []);

  const handleCloseGuruModal = useCallback(() => {
    setSelectedGuruPenugasan(null);
  }, []);

  const handleNavigateToSesi = useCallback(() => {
    setSelectedGuruPenugasan(null);
    navigate('/attendance/sesi');
  }, [navigate]);

  const handleSaveTp = useCallback(
    (payload: { mitra_id: string; jurusan_id?: string; tahun_pelajaran_id?: string; deskripsi_tp: string }) => {
      saveTpMutation.mutate(payload);
    },
    [saveTpMutation]
  );

  const handleDeleteTp = useCallback(
    (savedId: string) => {
      deleteTpMutation.mutate(savedId);
    },
    [deleteTpMutation]
  );

  const isLoadingTotal = pklLoading && statsLoading;

  const currentSubtabTitle = useMemo(() => {
    switch (activeTab) {
      case 'beranda': return 'Pusat Kendali';
      case 'analitik': return 'Analitik Jurusan';
      case 'siswa': return 'Data Siswa';
      case 'pkl': return 'Formulasi TP DUDI';
      case 'ploting_pkl': return 'Ploting Siswa PKL';
      case 'presensi_pkl': return 'Absensi PKL';
      case 'nilai_pkl': return 'Nilai & Sidang';
      case 'ploting_penguji': return 'Ploting Penguji';
      case 'sidang_pkl': return 'Nilai & Sidang';
      case 'kehadiran': return 'Presensi Jurusan';
      case 'pelanggaran': return 'Pelanggaran Siswa';
      case 'prestasi': return 'Prestasi Siswa';
      case 'ekologi': return 'Ekologi & Adiwiyata';
      case 'guru': return 'Guru Produktif';
      case 'sarana': return 'Sarana Bengkel';
      case 'ukk': return 'Uji Kompetensi (UKK)';
      case 'slot_nilai': return 'Pemetaan Slot Nilai';
      case 'rapor': return 'Rapor & Nilai';
      default: return 'Pusat Kendali';
    }
  }, [activeTab]);

  return (
    <div className="w-full max-w-full min-w-0 space-y-5">
      {/* 1. Universal Topbar Terkunci Ramping (Murni Judul + Kembali) */}
      <UniversalEcosystemTopbar
        ecosystem="kaprog"
        title={currentSubtabTitle}
        icon={Briefcase}
        onRefresh={() => {
          refetchPkl();
          refetchStats();
        }}
        isRefreshing={isLoadingTotal}
        className="lg:hidden"
      />

      {/* Standalone Compact Filter Toolbar Mobile (Terpisah) */}
      <div className="lg:hidden space-y-2">
        {canSwitchJurusan && adminJurusanList.length > 0 && (
          <div className="p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900/50 shadow-xs flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevJurusan}
              disabled={adminJurusanList.length <= 1}
              aria-label="Jurusan sebelumnya"
              title="Jurusan Sebelumnya"
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/50 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              value={jurusanId || ''}
              onChange={(e) => handleSelectAdminJurusan(e.target.value)}
              aria-label="Pilih Program Keahlian / Jurusan"
              className="flex-1 min-w-0 h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
            >
              {adminJurusanList.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.nama}{j.singkatan || j.kode ? ` (${j.singkatan || j.kode})` : ''}
                </option>
              ))}
            </select>
            <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 px-1 shrink-0">
              {activeAdminJurusanIndex + 1}/{adminJurusanList.length}
            </span>
            <button
              type="button"
              onClick={handleNextJurusan}
              disabled={adminJurusanList.length <= 1}
              aria-label="Jurusan berikutnya"
              title="Jurusan Berikutnya"
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/50 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <AcademicFilterToolbar
            {...academicFilter.toolbarProps}
            variant="compact"
            className="w-full"
          />
        </div>
      </div>

      {/* Dedicated Universal Mobile Subtab Sidebar Drawer */}
      <UniversalMobileSubtabSidebar
        isOpen={isMobileSidebarOpen}
        onClose={() => setIsMobileSidebarOpen(false)}
        title={resolvedJurusan?.nama || 'Program Keahlian'}
        subtitle={resolvedJurusan?.singkatan ? `${resolvedJurusan.singkatan} • Kejuruan` : 'Manajemen Jurusan'}
        roleBadge="KAPROG"
        scope="kaprog"
        roleIcon={Briefcase}
        logoUrl={resolvedJurusan?.logo_url || undefined}
        tabs={navTabs}
        activeTab={activeTab}
        onSelectTab={(tabId) => handleTabSelect(tabId as KaprogTabId)}
        categories={categories}
      />

      {/* 2. Desktop 2-Column Layout (>= lg: Left Sidebar Controls + Wide Main Content Canvas) */}
      <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
        {/* Left Column: Sidebar Controls (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
        <aside className="hidden lg:block self-start space-y-3 pb-12">
          {/* Identitas Jurusan Ringkas & Minimalis (Ecosystem Banner Accent) */}
          <div className={cn("p-3.5 rounded-2xl text-white shadow-xs space-y-2.5 border relative overflow-hidden", getEcosystemTokens('kaprog').heroBorder)} style={{ background: getEcosystemTokens('kaprog').heroBg }}>
            <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" aria-hidden="true" />
            <div className="flex items-center gap-3 relative z-10">
              <div className="w-10 h-10 rounded-xl bg-white/95 border border-white/40 text-amber-600 flex items-center justify-center font-black text-xs tracking-wider shrink-0 overflow-hidden shadow-xs">
                {(resolvedJurusan as any)?.logo_url ? (
                  <img 
                    src={(resolvedJurusan as any).logo_url} 
                    alt={resolvedJurusan?.nama || 'Logo Jurusan'} 
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  resolvedJurusan?.singkatan?.toUpperCase() || 'KUL'
                )}
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-100/90 block leading-tight drop-shadow-2xs">
                  Program Keahlian
                </span>
                <h2 className="text-[13px] font-black text-white tracking-wide leading-tight uppercase drop-shadow-2xs" title={resolvedJurusan?.nama}>
                  {resolvedJurusan?.nama || 'KULINER'}
                </h2>
              </div>
            </div>

            {/* Badge Info Wewenang Kejuruan Terkunci */}
            <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[11px] text-white/90 relative z-10">
              <span className="font-medium text-amber-100/80">Kode Bidang</span>
              <span className="font-bold text-white font-mono text-[10px] bg-white/20 backdrop-blur-xs border border-white/25 px-2 py-0.5 rounded-md">
                {resolvedJurusan?.kode || resolvedJurusan?.singkatan || 'KPR'}
              </span>
            </div>

            {/* Selektor Jurusan & Navigasi Maju-Mundur (Khusus Admin — Tidak Tampil untuk Kaprog) */}
            {canSwitchJurusan && adminJurusanList.length > 0 && (
              <div className="pt-2.5 border-t border-white/20 space-y-2 relative z-10">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-100/90">
                    Pilih Jurusan (Admin)
                  </span>
                  <span className="text-[10px] font-mono font-bold text-white/90 bg-black/20 px-1.5 py-0.5 rounded">
                    {activeAdminJurusanIndex + 1} / {adminJurusanList.length}
                  </span>
                </div>
                <select
                  value={jurusanId || ''}
                  onChange={(e) => handleSelectAdminJurusan(e.target.value)}
                  aria-label="Pilih Program Keahlian / Jurusan"
                  className="w-full h-8 px-2 rounded-lg bg-white/95 text-slate-900 text-[11px] font-bold border border-white/40 focus:outline-none focus:ring-2 focus:ring-amber-300/60 cursor-pointer"
                >
                  {adminJurusanList.map((j) => (
                    <option key={j.id} value={j.id} className="text-slate-900 bg-white">
                      {j.nama}{j.singkatan || j.kode ? ` (${j.singkatan || j.kode})` : ''}
                    </option>
                  ))}
                </select>
                {adminJurusanList.length > 1 && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handlePrevJurusan}
                      aria-label="Jurusan sebelumnya"
                      className="h-7 px-2 rounded-lg bg-white/15 hover:bg-white/25 active:bg-white/30 border border-white/20 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Sebelumnya</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleNextJurusan}
                      aria-label="Jurusan berikutnya"
                      className="h-7 px-2 rounded-lg bg-white/15 hover:bg-white/25 active:bg-white/30 border border-white/20 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <span>Berikutnya</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Academic Filter Toolbar (Sidebar Variant SSOT) */}
          <AcademicFilterToolbar
            {...academicFilter.toolbarProps}
            variant="sidebar"
          />

          {/* Navigasi Menu Vertikal Terkelompok (Separation of Concerns ala Kurikulum) */}
          <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2.5">
            {categories.map((cat, idx) => {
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
                      <span className={cn('flex items-center gap-1.5', cat.iconColor)}>
                        <CatIcon className="w-3 h-3" />
                        {cat.label}
                      </span>
                      <span className={cn('text-[9px] px-1.5 py-0.2 rounded font-bold', cat.badgeColor)}>
                        {cat.badge}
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
                              ? `${getEcosystemTokens('kaprog').activeButton} shadow-xs font-bold`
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

                    {/* Quick Access ke Dashboard Bimbingan PKL Pribadi jika Kaprog juga menjadi Pembimbing Siswa */}
                    {cat.id === 'pkl' && isPembimbingPkl && (
                      <button
                        type="button"
                        onClick={() => navigate('/dashboard?tab=pembimbing_pkl')}
                        className="w-full mt-2 flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800/80 hover:bg-teal-100 dark:hover:bg-teal-900/80 transition-all cursor-pointer shadow-2xs select-none"
                        title="Buka Meja Kerja Guru Pembimbing PKL Pribadi"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Briefcase className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                          <span className="truncate">Meja Bimbingan Saya</span>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                      </button>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Area */}
        <main className="min-w-0 space-y-4">
          {/* Quick Access Banner ke Meja Bimbingan PKL Pribadi bagi Kaprog */}
          {isPembimbingPkl && ['pkl', 'presensi_pkl', 'nilai_pkl', 'ploting_penguji', 'sidang_pkl'].includes(activeTab) && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-gradient-to-r from-teal-50 via-teal-50/60 to-emerald-50 dark:from-teal-950/40 dark:via-teal-950/20 dark:to-emerald-950/30 border border-teal-200/80 dark:border-teal-800/60 shadow-2xs">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
                  <Briefcase size={18} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <span>Peran Guru Pembimbing PKL Anda</span>
                    <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-teal-200/60 dark:bg-teal-900/60 text-teal-800 dark:text-teal-200">Aktif</span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                    Tab ini untuk manajemen satu jurusan. Untuk menilai & membimbing siswa bimbingan Anda, buka meja bimbingan pribadi.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('/dashboard?tab=pembimbing_pkl')}
                className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shrink-0 flex items-center justify-center gap-1.5 transition-all shadow-xs active:scale-95 cursor-pointer"
              >
                <span>Bimbingan Saya</span>
                <ArrowUpRight size={13} />
              </button>
            </div>
          )}
          {isLoadingTotal ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3">
              <Loader size="md" />
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                Memuat data operasional kejuruan...
              </p>
            </div>
          ) : (
            <div className="relative w-full min-w-0">
              {/* Keep-Alive + Lazy-Mounted Tab Panes for True Instant Switching (<16ms, Zero DOM Destruction) */}
            {visitedTabs.has('beranda') && (
              <div
                key="tab-beranda"
                className={cn('w-full', activeTab === 'beranda' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogBerandaTab
                  jurusanNama={resolvedJurusan?.nama}
                  jurusanKode={resolvedJurusan?.kode || resolvedJurusan?.singkatan || undefined}
                  penilaianStatus={penilaianStatus}
                  tpStatus={tpStatus}
                  belumNilaiDudiCount={belumNilaiDudiCount}
                  belumSidangCount={belumSidangCount}
                  kelasKehadiranList={kelasKehadiranList}
                  atRiskStudents={atRiskStudents}
                  pelanggaranList={pelanggaranList}
                  guruProduktifList={guruProduktifList}
                  saranaCounts={saranaCounts}
                  isReadOnly={isViewingHistorical}
                  onOpenPenempatan={() => handleTabSelect('ploting_pkl')}
                  onOpenStrukturKelas={() => setIsStrukturKelasModalOpen(true)}
                  onOpenRekapNilai={() => handleTabSelect('nilai_pkl')}
                  onOpenMonitoringPkl={() => handleTabSelect('presensi_pkl')}
                  onSelectTab={handleTabSelect}
                />
              </div>
            )}

            {visitedTabs.has('siswa') && (
              <div
                key="tab-siswa"
                className={cn('w-full', activeTab === 'siswa' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogSiswaTab
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  kelasList={kelasKehadiranList}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  semesterId={academic.selectedSemester}
                />
              </div>
            )}

            {visitedTabs.has('pkl') && (
              <div
                key="tab-pkl"
                className={cn('w-full', activeTab === 'pkl' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogPklTab
                  penilaianStatus={penilaianStatus}
                  tpStatus={tpStatus}
                  mitraFilter={mitraFilter}
                  setMitraFilter={setMitraFilter}
                  filteredMitraList={filteredMitraList}
                  onSelectEditingSlot={handleSelectEditingSlot}
                  onOpenPlottingModal={() => handleTabSelect('ploting_pkl')}
                  onOpenRekapNilai={() => handleTabSelect('nilai_pkl')}
                  onOpenSidangPkl={() => handleTabSelect('nilai_pkl')}
                  onOpenMonitoringPkl={() => handleTabSelect('presensi_pkl')}
                  onOpenPrintMatriksModal={() => setIsPrintMatriksModalOpen(true)}
                  onRolloverAllTp={() => rolloverTpMutation.mutate()}
                  isRolloverLoading={rolloverTpMutation.isPending}
                  isReadOnly={isViewingHistorical}
                  jurusanNama={resolvedJurusan?.nama}
                />
              </div>
            )}

            {visitedTabs.has('ploting_pkl') && (
              <div
                key="tab-ploting-pkl"
                className={cn('w-full', activeTab === 'ploting_pkl' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogPlotingPklTab
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  semesterId={academic.selectedSemester}
                />
              </div>
            )}

            {visitedTabs.has('presensi_pkl') && (
              <div
                key="tab-presensi-pkl"
                className={cn('w-full', activeTab === 'presensi_pkl' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogRekapPresensiPklTab
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  semesterId={academic.selectedSemester}
                />
              </div>
            )}

            {visitedTabs.has('nilai_pkl') && (
              <div
                key="tab-nilai-pkl"
                className={cn('w-full', activeTab === 'nilai_pkl' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogNilaiPklTab
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  semesterId={academic.selectedSemester}
                />
              </div>
            )}

            {visitedTabs.has('ploting_penguji') && (
              <div
                key="tab-ploting-penguji"
                className={cn('w-full', activeTab === 'ploting_penguji' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogPlotingPengujiTab
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  semesterId={academic.selectedSemester}
                  guruProduktifList={guruProduktifList}
                />
              </div>
            )}

            {visitedTabs.has('sidang_pkl') && (
              <div
                key="tab-sidang-pkl"
                className={cn('w-full', activeTab === 'sidang_pkl' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogNilaiSidangTab
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  semesterId={academic.selectedSemester}
                  guruProduktifList={guruProduktifList}
                />
              </div>
            )}

            {visitedTabs.has('kehadiran') && (
              <div
                key="tab-kehadiran"
                className={cn('w-full', activeTab === 'kehadiran' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogKehadiranTab
                  kelasKehadiranList={kelasKehadiranList}
                  atRiskStudents={atRiskStudents}
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  semesterId={academic.selectedSemester}
                />
              </div>
            )}

            {visitedTabs.has('pelanggaran') && (
              <div
                key="tab-pelanggaran"
                className={cn('w-full', activeTab === 'pelanggaran' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogPelanggaranTab
                  pelanggaranList={pelanggaranList}
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  kelasList={kelasKehadiranList}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  semesterId={academic.selectedSemester}
                />
              </div>
            )}

            {visitedTabs.has('prestasi') && (
              <div
                key="tab-prestasi"
                className={cn('w-full', activeTab === 'prestasi' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogPrestasiTab
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  tahunAjaran={academic.activeYear}
                  semesterId={academic.selectedSemester}
                />
              </div>
            )}

            {visitedTabs.has('ekologi') && (
              <div
                key="tab-ekologi"
                className={cn('w-full', activeTab === 'ekologi' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat Ekologi &amp; Adiwiyata...</div>}>
                  <EkologiMonitoringView
                    hideLayout
                    roleMode="kaprog"
                    jurusanId={resolvedJurusan?.id}
                    jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                    tahunPelajaranId={academic.selectedTahunPelajaran}
                    semesterId={academic.selectedSemester}
                  />
                </Suspense>
              </div>
            )}

            {visitedTabs.has('guru') && (
              <div
                key="tab-guru"
                className={cn('w-full', activeTab === 'guru' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogGuruTab
                  guruProduktifList={guruProduktifList}
                  resolvedJurusan={resolvedJurusan}
                  onSelectGuru={handleSelectGuru}
                />
              </div>
            )}

            {visitedTabs.has('sarana') && (
              <div
                key="tab-sarana"
                className={cn('w-full', activeTab === 'sarana' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogSaranaTab
                  saranaCounts={saranaCounts}
                  saranaList={saranaList}
                />
              </div>
            )}

            {visitedTabs.has('expo') && (
              <div
                className={cn('w-full', activeTab === 'expo' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <Suspense fallback={<div className="py-10 flex justify-center"><Loader /></div>}>
                  <ExpoGuestbookView jurusanId={resolvedJurusan?.id} hideLayout />
                </Suspense>
              </div>
            )}

            {visitedTabs.has('berita_web') && (
              <div
                className={cn('w-full', activeTab === 'berita_web' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <Suspense fallback={<div className="py-10 flex justify-center"><Loader /></div>}>
                  <WebSekolahBeritaView
                    divisionScope="KAPROG"
                    unitLabel={resolvedJurusan?.nama ? `Program Keahlian ${resolvedJurusan.nama}` : undefined}
                    hideLayout={true}
                  />
                </Suspense>
              </div>
            )}

            {visitedTabs.has('proker_divisi') && (
              <div
                className={cn('w-full', activeTab === 'proker_divisi' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <Suspense fallback={<div className="py-10 flex justify-center"><Loader /></div>}>
                  <ProkerDivisiView
                    divisionScope="KAPROG"
                    unitId={resolvedJurusan?.id}
                    unitLabel={resolvedJurusan?.nama ? `Program Keahlian ${resolvedJurusan.nama}` : undefined}
                    tahunPelajaranId={academic.selectedTahunPelajaran || undefined}
                    tahunAjaranLabel={academic.activeYear || undefined}
                    hideLayout={true}
                  />
                </Suspense>
              </div>
            )}

            {visitedTabs.has('ukk') && (
              <div
                key="tab-ukk"
                className={cn('w-full', activeTab === 'ukk' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogUkkTab
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  tahunAjaran={academic.activeYear}
                  semesterId={academic.selectedSemester}
                />
              </div>
            )}

            {visitedTabs.has('analitik') && (
              <div
                key="tab-analitik"
                className={cn('w-full', activeTab === 'analitik' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <React.Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
                  <HolisticAnalyticsDualTab defaultScope="1M" fixedJurusanId={resolvedJurusan?.id} />
                </React.Suspense>
              </div>
            )}

            {visitedTabs.has('slot_nilai') && (
              <div
                key="tab-slot-nilai"
                className={cn('w-full', activeTab === 'slot_nilai' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <Suspense fallback={<div className="py-10 flex justify-center"><Loader /></div>}>
                  <SlotRemapPanel
                    tahunPelajaranId={academic.selectedTahunPelajaran}
                    semesterId={academic.selectedSemester}
                    jurusanId={resolvedJurusan?.id}
                    showPolicyToggle={false}
                  />
                </Suspense>
              </div>
            )}

            {visitedTabs.has('rapor') && (
              <div
                key="tab-rapor"
                className={cn('w-full', activeTab === 'rapor' ? 'block animate-in fade-in duration-100' : 'hidden')}
              >
                <KaprogCetakRaporTab
                  jurusanId={resolvedJurusan?.id}
                  jurusanNama={resolvedJurusan?.nama || 'Kejuruan'}
                  tahunPelajaranId={academic.selectedTahunPelajaran}
                  tahunAjaran={academic.activeYear}
                  semesterId={academic.selectedSemester}
                />
              </div>
            )}
          </div>
          )}
        </main>
      </div>

      {/* 5. Floating Modal Formulasi TP PKL */}
      {activeEditingSlot && (
        <Suspense fallback={<div className="p-8 flex justify-center"><Loader /></div>}>
          <PklDeskripsiTpModal
            isOpen={!!activeEditingSlot}
            onClose={handleCloseEditingSlot}
            slot={activeEditingSlot}
            kaprogJurusan={resolvedJurusan}
            tahunPelajaranId={academic.selectedTahunPelajaran}
            onSave={handleSaveTp}
            onDelete={handleDeleteTp}
            isSaving={saveTpMutation.isPending}
            isDeleting={deleteTpMutation.isPending}
          />
        </Suspense>
      )}

      {/* 6. Floating Modal Guru Penugasan & Kontak Cepat */}
      {selectedGuruPenugasan && (
        <Suspense fallback={<div className="p-8 flex justify-center"><Loader /></div>}>
          <KaprogGuruDetailModal
            guru={selectedGuruPenugasan}
            onClose={handleCloseGuruModal}
            onNavigateToSesi={handleNavigateToSesi}
          />
        </Suspense>
      )}

      {/* 7. Modal Reusable View: Plotting & Penempatan Siswa PKL Scoped Jurusan */}
      {isPlottingPklModalOpen && (
        <Modal
          isOpen={isPlottingPklModalOpen}
          onClose={handleClosePlottingModal}
          size="full"
          className="w-[98vw] max-w-[98vw] 2xl:max-w-[1720px]"
          title={
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                <ClipboardList className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Penempatan & Plotting Siswa PKL
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/40">
                    {resolvedJurusan?.nama || 'Kejuruan'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Kelola penempatan siswa ke mitra industri, tunjuk pembimbing, dan pantau masa penempatan jurusan Anda.
                </p>
              </div>
            </div>
          }
        >
          <div className="p-4 sm:p-5 max-h-[85vh] overflow-y-auto">
            <Suspense fallback={<div className="p-12 flex justify-center"><Loader size="lg" /></div>}>
              <PenempatanPklView
                isModal={true}
                jurusanId={resolvedJurusan?.id}
                jurusanNama={resolvedJurusan?.nama}
                initialTpId={academic.selectedTahunPelajaran}
                onClose={handleClosePlottingModal}
              />
            </Suspense>
          </div>
        </Modal>
      )}

      {/* 8. Modal Reusable View: Struktur Rombel & Kelas Belajar Scoped Jurusan */}
      {isStrukturKelasModalOpen && (
        <Modal
          isOpen={isStrukturKelasModalOpen}
          onClose={handleCloseStrukturKelasModal}
          size="full"
          className="w-[98vw] max-w-[98vw] 2xl:max-w-[1720px]"
          title={
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Struktur Rombel & Kelas Belajar
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/40">
                    {resolvedJurusan?.nama || 'Kejuruan'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Daftar rombel, penetapan wali kelas, dan struktur kelas khusus program keahlian Anda.
                </p>
              </div>
            </div>
          }
        >
          <div className="p-4 sm:p-5 max-h-[85vh] overflow-y-auto">
            <Suspense fallback={<div className="p-12 flex justify-center"><Loader size="lg" /></div>}>
              <KelasView
                isModal={true}
                jurusanId={resolvedJurusan?.id}
                jurusanNama={resolvedJurusan?.nama}
                onClose={handleCloseStrukturKelasModal}
              />
            </Suspense>
          </div>
        </Modal>
      )}

      {/* 9. Modal Reusable View: Rekap & Entri Nilai PKL Scoped Jurusan */}
      {isRekapNilaiModalOpen && (
        <Modal
          isOpen={isRekapNilaiModalOpen}
          onClose={handleCloseRekapNilaiModal}
          size="full"
          className="w-[98vw] max-w-[98vw] 2xl:max-w-[1720px]"
          title={
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Rekapitulasi & Nilai Siswa PKL
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/40">
                    {resolvedJurusan?.nama || 'Kejuruan'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Rekap nilai industri, nilai sidang, presensi DUDI, dan sertifikasi khusus program keahlian Anda.
                </p>
              </div>
            </div>
          }
        >
          <div className="p-4 sm:p-5 max-h-[85vh] overflow-y-auto">
            <Suspense fallback={<div className="p-12 flex justify-center"><Loader size="lg" /></div>}>
              <NilaiPklView
                isModal={true}
                jurusanId={resolvedJurusan?.id}
                jurusanNama={resolvedJurusan?.nama}
                tahunPelajaranId={academic.selectedTahunPelajaran}
                semesterId={academic.selectedSemester}
                onClose={handleCloseRekapNilaiModal}
              />
            </Suspense>
          </div>
        </Modal>
      )}

      {/* 10. Modal Reusable View: Monitoring & Presensi PKL Scoped Jurusan */}
      {isMonitoringPklModalOpen && (
        <Modal
          isOpen={isMonitoringPklModalOpen}
          onClose={handleCloseMonitoringPklModal}
          size="full"
          className="w-[98vw] max-w-[98vw] 2xl:max-w-[1720px]"
          title={
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Monitoring & Presensi Siswa PKL
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/40">
                    {resolvedJurusan?.nama || 'Kejuruan'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Monitoring kehadiran harian, jurnal kegiatan siswa, dan status verifikasi bimbingan PKL kejuruan.
                </p>
              </div>
            </div>
          }
        >
          <div className="p-4 sm:p-5 max-h-[85vh] overflow-y-auto">
            <Suspense fallback={<div className="p-12 flex justify-center"><Loader size="lg" /></div>}>
              <AbsensiPklView
                isModal={true}
                jurusanId={resolvedJurusan?.id}
                jurusanNama={resolvedJurusan?.nama}
                initialTpId={academic.selectedTahunPelajaran}
                onClose={handleCloseMonitoringPklModal}
              />
            </Suspense>
          </div>
        </Modal>
      )}

      {/* 11. Modal Universal Print Matriks TP PKL Kejuruan */}
      {isPrintMatriksModalOpen && (
        <Suspense fallback={<div className="p-8 flex justify-center"><Loader /></div>}>
          <PklMatriksTpPrintModal
            isOpen={isPrintMatriksModalOpen}
            onClose={() => setIsPrintMatriksModalOpen(false)}
            jurusanId={resolvedJurusan?.id}
            jurusanNama={resolvedJurusan?.nama}
            tahunPelajaran={academic.activeYear}
            mitraList={filteredMitraList}
            kaprogNama={(currentUser as any)?.nama || undefined}
            kaprogNip={(currentUser as any)?.nip || undefined}
          />
        </Suspense>
      )}
    </div>
  );
};

export default KaprogDashboard;
