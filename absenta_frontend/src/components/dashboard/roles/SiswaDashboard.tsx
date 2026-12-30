import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  LayoutList,
  MessageCircle,
  LayoutGrid,
  Compass,
  CheckCircle2,
  FileText,
  FolderOpen,
  User,
  ArrowLeft,
  RefreshCw,
  QrCode,
  Trophy,
  ShieldCheck,
  Flame,
  Sparkles,
  Briefcase,
  Laptop,
  Calendar,
  X,
  ClipboardCheck,
  ShoppingBag,
  GraduationCap,
  Leaf,
  ClipboardList,
  MapPin,
} from 'lucide-react';
import { renderApiValue } from '@/components/ui';
import { cn } from '@/lib/utils';
import { changePassword } from '@/api/auth.api';
import { cbtApi, cbtQueryKeys } from '@/api/cbt.api';
import { cbtOfflineStorage } from '@/utils/cbtOfflineStorage';
import type { CbtStudentExamItem } from '@/types/cbt.types';
import {
  useCbtOperationMode,
  isStudentExamInFocusWindow,
} from '@/components/cbt/cbtModeHelper';
import { DEFAULT_CONFIG } from '@/components/academic/student-card/constants';
import { calculateProfileCompleteness, type SectionEditType } from '@/components/academic/siswa/profileCompleteness';
import { useGerbangAttendanceData } from '@/hooks/attendance/useGerbangAttendanceData';
import { sosialisasiApi, sosialisasiQueryKeys } from '@/api/academic/sosialisasi.api';
import { kaihApi } from '@/api/kaih.api';
import { ekologiApi } from '@/api/kesiswaan/ekologi.api';
import { p5Api } from '@/api/p5.api';
import { bkAsesmenDigitalApi, bkAsesmenDigitalQueryKeys } from '@/api/bkAsesmenDigital.api';
import { getMyActionHub, type UnifiedActionItem } from '@/api/dashboard.api';
import { isSosialisasiInSchedule } from '@/helpers/sosialisasiHelper';
import { sendStudentAppTelemetryPing } from '@/services/appTelemetryService';

// Types & Skeletons
import type { SiswaTabId, SiswaNavTabItem } from './siswa/types';
import { SiswaDashboardSkeleton } from './siswa/SiswaDashboardSkeleton';
import { useSiswaDashboardData } from './siswa/useSiswaDashboardData';
import { 
  UniversalMobileSubtabSidebar, 
  useMobileSubtabSidebar,
  type UniversalSubtabCategory,
  UniversalEcosystemTopbar,
} from './common';

// Components
import { SiswaHeaderBanner } from './siswa/components/SiswaHeaderBanner';
import { GlobalSchoolPhaseBanner } from '../shared/kbm/GlobalSchoolPhaseBanner';
import { StudentRefleksiKelasCard } from './siswa/StudentRefleksiKelasCard';

// Subtabs
import { SiswaRingkasanTab } from './siswa/tabs/SiswaRingkasanTab';
import { SiswaJadwalTab } from './siswa/tabs/SiswaJadwalTab';
import { SiswaEkskulTab } from './siswa/tabs/SiswaEkskulTab';
const SiswaKaihTab = lazy(() =>
  import('./siswa/tabs/SiswaKaihTab').then((m) => ({ default: m.SiswaKaihTab }))
);
const SiswaEkologiTab = lazy(() =>
  import('./siswa/tabs/SiswaEkologiTab').then((m) => ({ default: m.SiswaEkologiTab }))
);
const ClassroomHubView = lazy(() =>
  import('@/components/classroom/ClassroomHubView').then((m) => ({ default: m.ClassroomHubView }))
);
const SiswaP5Tab = lazy(() =>
  import('./siswa/tabs/SiswaP5Tab').then((m) => ({ default: m.SiswaP5Tab }))
);
const SiswaAsesmenBkTab = lazy(() =>
  import('./siswa/tabs/SiswaAsesmenBkTab').then((m) => ({ default: m.SiswaAsesmenBkTab }))
);
import { SiswaPklTab } from './siswa/tabs/SiswaPklTab';
import { SiswaCbtTab } from './siswa/tabs/SiswaCbtTab';
const KotakSaranView = lazy(() =>
  import('@/components/saran/KotakSaranView').then((m) => ({ default: m.KotakSaranView }))
);
import { SiswaKehadiranTab } from './siswa/tabs/SiswaKehadiranTab';
import { SiswaCatatanTab } from './siswa/tabs/SiswaCatatanTab';
import { SiswaBerkasTab } from './siswa/tabs/SiswaBerkasTab';
import { SiswaProfilTab } from './siswa/tabs/SiswaProfilTab';

// Modals
import { SiswaChangePasswordModal } from './siswa/modals/SiswaChangePasswordModal';
import { SiswaLeaderboardModal } from './siswa/modals/SiswaLeaderboardModal';
import { SiswaPrestasiModal } from './siswa/modals/SiswaPrestasiModal';
import { SiswaKehadiranModal } from './siswa/modals/SiswaKehadiranModal';
import { SiswaBelumAbsenModal } from './siswa/modals/SiswaBelumAbsenModal';
import { SiswaCardModal } from '../../academic/siswa/dashboard/SiswaCardModal';
import Modal from '@/components/ui/Modal';

const TeacherSosialisasiScanModal = lazy(() =>
  import('../staff/modals/TeacherSosialisasiScanModal').then((m) => ({ default: m.TeacherSosialisasiScanModal }))
);

const AbsensiPklView = lazy(() =>
  import('../../hubin/absensi/AbsensiPklView').then((m) => ({ default: m.AbsensiPklView }))
);

const SiswaOnboardingModal = lazy(() =>
  import('@/components/academic/siswa/SiswaOnboardingModal').then((m) => ({ default: m.SiswaOnboardingModal }))
);

const SiswaExamDispatchModal = lazy(() =>
  import('@/components/cbt/sesi/SiswaExamDispatchModal').then((m) => ({ default: m.SiswaExamDispatchModal }))
);

const SessionManagerModule = lazy(() =>
  import('@/pages/attendance/ops/components/SessionManagerModule').then((m) => ({ default: m.SessionManagerModule }))
);
const DenahSpasialView = lazy(() =>
  import('@/components/spasial/DenahSpasialView').then((m) => ({ default: m.DenahSpasialView }))
);

const UniversalCoopMemberView = lazy(() =>
  import('@/components/cooperative/dashboard/UniversalCoopMemberView').then((m) => ({ default: m.UniversalCoopMemberView }))
);

export const SiswaDashboard: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') as SiswaTabId | null;
  const validTabs: SiswaTabId[] = ['ringkasan', 'classroom', 'jadwal', 'denah', 'ekskul', 'kaih', 'ekologi', 'p5', 'pkl', 'cbt', 'asesmen-bk', 'kehadiran', 'catatan', 'berkas', 'profil', 'presensi-kelas', 'koperasi', 'kotak-saran'];
  const activeTab: SiswaTabId = rawTab && validTabs.includes(rawTab) ? rawTab : 'ringkasan';

  const { activeEvent, eventName } = useCbtOperationMode();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const examPollIntervalMs = useMemo(() => 45000 + Math.floor(Math.random() * 15000), []);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Deteksi Event Ujian CBT Aktif Siswa lebih awal agar modul non-ujian tidak ikut di-fetch saat ada ujian
  const { data: studentExams = [], isLoading: isExamsLoading } = useQuery<CbtStudentExamItem[]>({
    queryKey: cbtQueryKeys.myExams(),
    queryFn: cbtApi.getMyExams,
    staleTime: 30 * 1000,
    refetchInterval: examPollIntervalMs,
  });

  // Silent Encrypted Pre-Fetch di Beranda Siswa (jalan diam-diam 1.5 detik setelah beranda termuat)
  useEffect(() => {
    if (!cbtOfflineStorage.isEncryptedPrefetchSupported() || !studentExams || studentExams.length === 0) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      cbtOfflineStorage
        .prefetchEncryptedExamBundles(studentExams, cbtApi.getEncryptedBundle, () => cancelled)
        .catch(() => null);
    }, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [studentExams]);

  const activeStudentExams = useMemo(() => {
    if (!studentExams || studentExams.length === 0) return [];
    return studentExams.filter((item) => isStudentExamInFocusWindow(item, nowMs));
  }, [studentExams, nowMs]);

  const examAlertSignature = useMemo(() => {
    if (activeStudentExams.length === 0) return '';
    return `${activeEvent?.id || 'none'}:${activeStudentExams
      .map((e) => `${e.id}:${e.status_jadwal}`)
      .sort()
      .join('|')}`;
  }, [activeEvent?.id, activeStudentExams]);

  const hasActiveStudentExam = activeStudentExams.length > 0;
  const isExamLockdown = hasActiveStudentExam;
  const effectiveTab: SiswaTabId =
    isExamLockdown && activeTab !== 'cbt'
      ? 'cbt'
      : isExamsLoading
      ? 'cbt'
      : activeTab;

  const [isRefreshing, setIsRefreshing] = useState(false);
  const { isMobileSidebarOpen, setIsMobileSidebarOpen, openMobileSidebar } = useMobileSubtabSidebar('siswa');

  // Keep-Alive Tab Cache
  const [visitedTabs, setVisitedTabs] = useState<Set<SiswaTabId>>(() => new Set([effectiveTab]));

  useEffect(() => {
    if (isExamLockdown && activeTab !== 'cbt') {
      setSearchParams({ tab: 'cbt' }, { replace: true });
    }
  }, [isExamLockdown, activeTab, setSearchParams]);

  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.has(effectiveTab)) return prev;
      const next = new Set(prev);
      next.add(effectiveTab);
      return next;
    });
  }, [effectiveTab]);

  // Telemetry: Laporkan status aplikasi mobile siswa secara otomatis
  useEffect(() => {
    sendStudentAppTelemetryPing();
  }, []);

  const handleTabChange = useCallback(
    (newTab: SiswaTabId | string) => {
      if (isExamLockdown && newTab !== 'cbt') {
        toast('Mode Fokus Ujian: Hanya Ujian CBT yang diizinkan.', { icon: '🔒' });
        setSearchParams({ tab: 'cbt' }, { replace: true });
        return;
      }
      setSearchParams({ tab: newTab });
    },
    [isExamLockdown, setSearchParams]
  );

  // Data hook (optimized with effectiveTab-driven lazy query loading)
  const data = useSiswaDashboardData(effectiveTab);

  // Modals state
  const [showDigitalCardModal, setShowDigitalCardModal] = useState(false);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);
  const [showPrestasiModal, setShowPrestasiModal] = useState(false);
  const [showKehadiranModal, setShowKehadiranModal] = useState(false);
  const [showBelumAbsenModal, setShowBelumAbsenModal] = useState(false);
  const [showPklModal, setShowPklModal] = useState(false);
  const [cardSide, setCardSide] = useState<'front' | 'back'>('front');

  // Rapat Sosialisasi State (Presensi Siswa via Scan)
  const [isScanSosialisasiOpen, setIsScanSosialisasiOpen] = useState(false);
  const { data: sosialisasiData, refetch: refetchSosialisasi } = useQuery({
    queryKey: sosialisasiQueryKeys.active(),
    queryFn: () => sosialisasiApi.getActiveSession().catch(() => null),
    enabled: !isExamsLoading && !hasActiveStudentExam,
    staleTime: 60 * 1000,
  });

  const isSosialisasiActive = sosialisasiData?.session?.status === 'AKTIF';
  const isSosialisasiLive = useMemo(() => {
    return isSosialisasiActive && isSosialisasiInSchedule(sosialisasiData?.session);
  }, [isSosialisasiActive, sosialisasiData?.session]);

  const [isSosialisasiDismissed, setIsSosialisasiDismissed] = useState(false);
  const handleDismissSosialisasi = () => {
    setIsSosialisasiDismissed(true);
    try {
      if (sosialisasiData?.session?.id) {
        sessionStorage.setItem(`absenta_dismiss_sosialisasi_${sosialisasiData.session.id}`, 'true');
      }
    } catch {}
  };

  useEffect(() => {
    if (sosialisasiData?.session?.id) {
      try {
        const isDismissed = sessionStorage.getItem(`absenta_dismiss_sosialisasi_${sosialisasiData.session.id}`) === 'true';
        setIsSosialisasiDismissed(isDismissed);
      } catch {}
    }
  }, [sosialisasiData?.session?.id]);

  const shouldShowSosialisasiBanner = isSosialisasiLive && !isSosialisasiDismissed && Boolean(sosialisasiData?.session);

  const myStudentAttendance = useMemo(() => {
    if (!sosialisasiData?.attendees) return null;
    const studentId = data.siswaProfile?.id || data.user?.siswa_id || data.user?.id;
    const currentNisn = data.currentNisn;
    return sosialisasiData.attendees.find(
      (a: any) =>
        (studentId && (a.guru_id === studentId || a.id === studentId)) ||
        (currentNisn && (a.nip === currentNisn || a.guru_id === currentNisn))
    );
  }, [sosialisasiData?.attendees, data]);
  const isStudentAttended = Boolean(myStudentAttendance?.is_hadir);

  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [showOnboardingModal, setShowOnboardingModal] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionEditType>('pribadi');

  // Password change state
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);

  const handleOpenEditSection = (section: SectionEditType) => {
    setActiveSection(section);
    setShowOnboardingModal(true);
  };

  const handleOpenPklModal = useCallback(() => {
    setShowPklModal(true);
  }, []);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword || !newPassword) {
      toast.error('Password lama dan password baru harus diisi');
      return;
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      toast.error('Konfirmasi password baru tidak cocok');
      return;
    }
    setPasswordSubmitting(true);
    try {
      await changePassword({
        current_password: oldPassword,
        new_password: newPassword,
      });
      toast.success('Password berhasil diperbarui!');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowChangePasswordModal(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengubah password');
    } finally {
      setPasswordSubmitting(false);
    }
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await data.refetchProfile();
      toast.success('Data dashboard siswa berhasil diperbarui!');
    } catch {
      toast.error('Gagal memperbarui data');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Gerbang data for Belum Absen modal
  const {
    notPresent: notPresentData = [],
    notPresentLoading,
    miniStats: miniStatsData = { masuk: 0, keluar: 0 },
    fetchNotPresent: refetchNotPresent,
    refreshStats: refetchMiniStats,
    removePendingStudent,
  } = useGerbangAttendanceData({
    tenantId: data.tenantId,
    selectedKelasId: data.siswaProfile?.kelas_id || '',
    enabled: showBelumAbsenModal,
  });

  const [showExamDispatchModal, setShowExamDispatchModal] = useState(false);
  const [isExamDismissedByUser, setIsExamDismissedByUser] = useState(false);

  // Reset status dismiss bila event aktif berganti atau sesi berubah status (mis. DRAFT -> ACTIVE)
  useEffect(() => {
    setIsExamDismissedByUser(false);
  }, [examAlertSignature]);

  // 1. Deteksi & Buka Modal Pengarahan Ujian (Prioritas Utama saat Ada Ujian Aktif / Masuk Jam)
  useEffect(() => {
    // ── GUARD ANTI-FLICKER: Tunggu query ujian selesai loading sebelum menentukan modal! ──
    if (isExamsLoading) return;

    if (hasActiveStudentExam) {
      // Pastikan modal onboarding profil selalu ditutup rapat saat ada ujian aktif
      setShowOnboardingModal(false);

      if (!isExamDismissedByUser) {
        setShowExamDispatchModal(true);
      } else {
        setShowExamDispatchModal(false);
      }
    } else {
      setShowExamDispatchModal(false);
    }
  }, [hasActiveStudentExam, isExamsLoading, isExamDismissedByUser]);

  // 2. Onboarding auto prompt profil dinonaktifkan sementara agar tidak mengganggu siswa
  useEffect(() => {
    setShowOnboardingModal(false);
  }, []);

  // Tab items config & categories (dibatasi penuh ke Ujian CBT saat ada ujian aktif)
  const categories: UniversalSubtabCategory[] = useMemo(() => {
    if (isExamLockdown) {
      return [
        { id: 'akademik', label: 'UJIAN CBT', icon: Laptop },
      ];
    }
    return [
      { id: 'operasional', label: 'OPERASIONAL SISWA', icon: LayoutList },
      { id: 'akademik', label: 'AKADEMIK & PENILAIAN', icon: Laptop },
      { id: 'layanan', label: 'LAYANAN & INFORMASI', icon: LayoutGrid },
    ];
  }, [isExamLockdown]);

  const { data: kaihConfig } = useQuery({
    queryKey: ['kaih-program-config'],
    queryFn: () => kaihApi.getConfig(),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  });

  const { data: ekologiConfig } = useQuery({
    queryKey: ['ekologi-program-config'],
    queryFn: () => ekologiApi.getConfig(),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  });

  const { data: p5StudentData } = useQuery({
    queryKey: ['p5-student-dashboard'],
    queryFn: () => p5Api.getStudentDashboard(),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const hasActiveP5 = (p5StudentData?.projects?.length ?? 0) > 0;

  const { data: bkDigitalSessionsRes } = useQuery({
    queryKey: bkAsesmenDigitalQueryKeys.studentSessions(),
    queryFn: () => bkAsesmenDigitalApi.getStudentSessions(),
    enabled: !isExamLockdown && !isExamsLoading,
    staleTime: 60 * 1000,
    retry: false,
  });
  const pendingBkAsesmenCount = useMemo(() => {
    const list = bkDigitalSessionsRes?.data || [];
    return list.filter(
      (s) => s.status === 'ACTIVE' && s.schedule_state === 'OPEN' && s.attempt?.status !== 'SUBMITTED'
    ).length;
  }, [bkDigitalSessionsRes?.data]);

  const { data: siswaActionHubRes } = useQuery({
    queryKey: ['my-action-hub-dashboard'],
    queryFn: () =>
      getMyActionHub().catch(() => ({
        success: true,
        data: { summary: { total: 0, critical: 0, today: 0, upcoming: 0 }, actions: [] },
      })),
    enabled: !isExamLockdown && !isExamsLoading,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const siswaActionHubItems: UnifiedActionItem[] = siswaActionHubRes?.data?.actions || [];

  const navTabs: SiswaNavTabItem[] = useMemo(() => {
    if (isExamLockdown) {
      return [
        { id: 'cbt', label: 'Ujian CBT', shortLabel: 'Ujian', icon: Laptop, category: 'akademik' },
      { id: 'denah', label: 'Denah Sekolah', shortLabel: 'Denah', icon: MapPin, category: 'akademik' },
      ];
    }

    const tabs: SiswaNavTabItem[] = [
      { id: 'ringkasan', label: 'Ringkasan', shortLabel: 'Ringkasan', icon: LayoutList, category: 'operasional' },
    ];
    if (data.isPetugasKelas) {
      tabs.push({
        id: 'presensi-kelas',
        label: 'Presensi Kelas',
        shortLabel: 'Presensi',
        icon: ClipboardCheck,
        category: 'operasional',
      });
    }
    tabs.push(
      { id: 'classroom', label: 'Classroom', shortLabel: 'Classroom', icon: GraduationCap, category: 'akademik' },
      { id: 'jadwal', label: 'Jadwal Pelajaran', shortLabel: 'Jadwal', icon: Calendar, category: 'akademik' },
      { id: 'ekskul', label: 'Ekstrakurikuler', shortLabel: 'Ekskul', icon: Compass, category: 'akademik' }
    );
    if (kaihConfig?.effectively_open) {
      tabs.push({ id: 'kaih', label: '7 Kebiasaan (KAIH)', shortLabel: '7 KAIH', icon: Sparkles, category: 'akademik' });
    }
    if (ekologiConfig?.is_enabled !== false) {
      tabs.push({ id: 'ekologi', label: 'Ekologi & Adiwiyata', shortLabel: 'Ekologi', icon: Leaf, category: 'akademik' });
    }
    if (hasActiveP5) {
      tabs.push({
        id: 'p5',
        label: 'Projek P5',
        shortLabel: 'P5',
        icon: Trophy,
        badge: p5StudentData?.projects?.length,
        category: 'akademik',
      });
    }
    if (data.isAktifPkl || data.myPenempatan) {
      tabs.push({
        id: 'pkl',
        label: 'PKL',
        shortLabel: 'PKL',
        icon: Briefcase,
        badge: data.pendingJurnalCount > 0 ? data.pendingJurnalCount : undefined,
        category: 'operasional',
      });
    }
    tabs.push(
      { id: 'cbt', label: 'Ujian CBT', shortLabel: 'Ujian', icon: Laptop, category: 'akademik' },
      { id: 'denah', label: 'Denah Sekolah', shortLabel: 'Denah', icon: MapPin, category: 'akademik' },
      { id: 'kehadiran', label: 'Presensi', shortLabel: 'Presensi', icon: CheckCircle2, category: 'operasional' },
      { id: 'catatan', label: 'Disiplin', shortLabel: 'Disiplin', icon: FileText, badge: data.pelanggaranCount, category: 'operasional' },
      { id: 'berkas', label: 'Dokumen', shortLabel: 'Dokumen', icon: FolderOpen, category: 'akademik' },
      {
        id: 'asesmen-bk',
        label: 'Asesmen BK',
        shortLabel: 'Asesmen BK',
        icon: ClipboardList,
        badge: pendingBkAsesmenCount > 0 ? pendingBkAsesmenCount : undefined,
        category: 'layanan',
      },
      { id: 'koperasi', label: 'Koperasi Siswa', shortLabel: 'Koperasi', icon: ShoppingBag, category: 'layanan' },
      { id: 'kotak-saran', label: 'Kotak Saran', shortLabel: 'Saran', icon: MessageCircle, category: 'layanan' },
      { id: 'profil', label: 'Profil', shortLabel: 'Profil', icon: User, category: 'layanan' }
    );
    return tabs;
  }, [isExamLockdown, data.isPetugasKelas, data.isAktifPkl, data.myPenempatan, data.pendingJurnalCount, data.pelanggaranCount, kaihConfig?.effectively_open, ekologiConfig?.is_enabled, hasActiveP5, p5StudentData?.projects?.length, pendingBkAsesmenCount]);

  const activeTabMeta = useMemo(() => {
    return navTabs.find((t) => t.id === activeTab) || navTabs[0];
  }, [navTabs, activeTab]);

  const renderValueOrUnconnectedBadge = (val: any, customConnectedText?: React.ReactNode) => {
    return renderApiValue(val, customConnectedText, data.isApiConnected);
  };

  const currentSubtabTitle = useMemo(() => {
    switch (activeTab) {
      case 'ringkasan': return 'Pusat Kendali';
      case 'classroom': return 'Classroom';
      case 'presensi-kelas': return 'Presensi Kelas (Petugas)';
      case 'jadwal': return 'Jadwal Pelajaran';
      case 'ekskul': return 'Ekstrakurikuler Saya';
      case 'kaih': return '7 Kebiasaan Anak Indonesia Hebat';
      case 'ekologi': return 'Ekologi & Adiwiyata (GPBLHS)';
      case 'p5': return 'Projek P5 (Profil Pelajar Pancasila)';
      case 'kehadiran': return 'Riwayat Presensi';
      case 'pkl': return 'Praktik Kerja (PKL)';
      case 'cbt': return 'Ujian Online (CBT)';
      case 'denah': return 'Denah Sekolah & Pembagian Rapor';
      case 'asesmen-bk': return 'Asesmen Digital BK';
      case 'catatan': return 'Poin & Kedisiplinan';
      case 'berkas': return 'Berkas Akademik';
      case 'koperasi': return 'Koperasi Siswa';
      case 'kotak-saran': return 'Kotak Saran Digital';
      case 'profil': return 'Profil Saya';
      default: return 'Portal Siswa';
    }
  }, [activeTab]);

  return (
    <div className="space-y-4 sm:space-y-5 pb-20 w-full max-w-full min-w-0">
      {/* 1. Universal Topbar Terkunci Ramping (Murni Judul + Kembali) */}
      {activeTab !== 'koperasi' && (
        <UniversalEcosystemTopbar
          ecosystem="siswa"
          title={currentSubtabTitle}
          icon={User}
          onRefresh={handleManualRefresh}
          isRefreshing={isRefreshing}
          actions={
            !isExamLockdown ? (
              <button
                type="button"
                onClick={() => setShowDigitalCardModal(true)}
                className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-blue-600 dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer shrink-0"
                title="Buka Kartu Pelajar Digital"
                aria-label="Kartu Digital"
              >
                <QrCode size={15} />
              </button>
            ) : undefined
          }
        />
      )}

      {/* Dedicated Universal Mobile Subtab Sidebar Drawer */}
      <UniversalMobileSubtabSidebar
        isOpen={isMobileSidebarOpen}
        onClose={() => setIsMobileSidebarOpen(false)}
        title={data.studentName || 'Portal Siswa'}
        subtitle={`Kelas ${data.currentClassName} • NISN: ${data.nisn || '-'}`}
        roleBadge="SISWA"
        scope="siswa"
        roleIcon={User}
        tabs={navTabs}
        activeTab={activeTab}
        onSelectTab={(tabId) => handleTabChange(tabId as SiswaTabId)}
        categories={categories}
      />

      {/* 2. Desktop 2-Column Sidebar Layout */}
      <div className={cn(
        "grid grid-cols-1 gap-6 items-start",
        activeTab !== 'koperasi' && "lg:grid-cols-[230px_minmax(0,1fr)]"
      )}>
        {/* Left Column: Sidebar Controls (Desktop sticky & independent scroll with elegant sleek scrollbar) */}
        <aside className={cn(
          "hidden self-start space-y-3 pb-12",
          activeTab !== 'koperasi' ? "lg:block" : "lg:hidden"
        )}>
          {/* Identity Hero Card (Selaras Pola Ecosystem Dashboard: Admin/Guru/Kaprog) */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 dark:from-blue-900 dark:via-indigo-950 dark:to-slate-900 border border-blue-500/30 dark:border-indigo-800/60 shadow-sm text-white relative overflow-hidden space-y-2.5">
            <div className="pointer-events-none absolute -top-8 -right-8 w-24 h-24 rounded-full bg-white/10 blur-xl" />

            <div className="flex items-center gap-3 relative z-10">
              <div className="relative shrink-0">
                {data.studentPhotoUrl ? (
                  <img
                    src={data.studentPhotoUrl}
                    alt={data.studentName}
                    className="w-11 h-11 rounded-xl object-cover ring-2 ring-white/30 bg-white/10"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-white/20 backdrop-blur-xs text-white font-black text-sm flex items-center justify-center ring-2 ring-white/30">
                    {data.studentInitials}
                  </div>
                )}
                <div className="absolute -bottom-1 -right-1 px-1.5 py-0.2 rounded-full text-[8px] font-black bg-amber-400 text-slate-950 ring-1 ring-blue-700 shadow-2xs">
                  Lv.{data.gamification.level}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-100/90 block truncate leading-tight">
                  Kelas {data.currentClassName}
                </span>
                <h2 className="text-[13px] font-black text-white truncate leading-tight mt-0.5" title={data.studentName}>
                  {data.studentName}
                </h2>
                {data.currentNisn && (
                  <span className="text-[10px] font-mono text-blue-100/80 block truncate mt-0.5">
                    NISN {data.currentNisn}
                  </span>
                )}
              </div>
            </div>

            {/* Badge Ekskul / Peran Siswa (filter key 'kelas' agar tidak duplikat dengan label kelas di atas nama) */}
            {(() => {
              const sidebarBadges = (data.studentBadges || []).filter((b: any) => b.key !== 'kelas');
              if (sidebarBadges.length === 0 && !data.primaryRoleTitle) return null;
              return (
                <div className="flex flex-wrap gap-1 relative z-10">
                  {sidebarBadges.length > 0 ? (
                    sidebarBadges.slice(0, 3).map((b: any, idx: number) => (
                      <span
                        key={b.key || idx}
                        className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9.5px] font-bold bg-white/15 border border-white/20 text-white/95 truncate max-w-full"
                      >
                        {b.label}
                      </span>
                    ))
                  ) : (
                    data.primaryRoleTitle && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9.5px] font-bold bg-white/15 border border-white/20 text-white/95 truncate max-w-full">
                        {data.primaryRoleTitle}
                      </span>
                    )
                  )}
                </div>
              );
            })()}

            {/* Streak & XP Strip */}
            <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[10.5px] relative z-10">
              <span className="flex items-center gap-1 text-amber-200 font-bold">
                <Flame size={12} className="shrink-0" />
                <span>{data.gamification?.streakDays ?? 0} Hari Streak</span>
              </span>
              <span className="font-mono font-extrabold text-white bg-white/15 px-1.5 py-0.5 rounded-md text-[10px]">
                {data.gamification?.points ?? data.gamification?.xp ?? 0} XP
              </span>
            </div>

            {/* Aksi Cepat Kartu Digital (Desktop) */}
            {!isExamLockdown && (
              <button
                type="button"
                onClick={() => setShowDigitalCardModal(true)}
                className="w-full h-8 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 active:bg-white/30 border border-white/25 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer relative z-10"
              >
                <QrCode size={13} />
                <span>Kartu Digital</span>
              </button>
            )}
          </div>

          {/* Desktop Vertical Nav Menu Terkelompok per Kategori (Selaras Pola Guru/Admin/Kaprog) */}
          <nav className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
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
                    <div className="px-2.5 pt-1 pb-0.5 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      <CatIcon className="w-3 h-3 text-blue-500/80 dark:text-blue-400/80 shrink-0" />
                      <span className="truncate">{cat.label}</span>
                    </div>
                    {catTabs.map((tab) => {
                      const Icon = tab.icon;
                      const isActive = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => handleTabChange(tab.id)}
                          className={cn(
                            'w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left',
                            isActive
                              ? 'bg-blue-600 text-white shadow-xs font-extrabold'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate">{tab.label}</span>
                          </div>
                          {tab.badge !== undefined && tab.badge !== null && Number(tab.badge) > 0 && (
                            <span
                              className={cn(
                                'px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none shrink-0',
                                isActive ? 'bg-white/20 text-white' : 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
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

          {/* Banner Mode Fokus Ujian saat Ada Ujian Aktif */}
          {isExamLockdown && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200 text-[11px] font-semibold leading-relaxed">
              <span className="font-black block mb-0.5">🔒 Mode Fokus Ujian Aktif</span>
              Navigasi dibatasi ke <strong>Ujian CBT</strong> &amp; <strong>Profil</strong> selama ujian berlangsung.
            </div>
          )}

          {/* Quick Shortcuts Card (Leaderboard & Discipline) - disembunyikan saat Mode Fokus Ujian */}
          {!isExamLockdown && (
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Status Kedisiplinan
            </span>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-emerald-500" />
                <span>Skor Disiplin</span>
              </span>
              <span className="text-xs font-black font-mono text-emerald-600 dark:text-emerald-400">
                {data.currentDisciplineScore}/100
              </span>
            </div>
            {data.myRank.rank > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Trophy size={14} className="text-amber-500" />
                  <span>Peringkat</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowLeaderboardModal(true)}
                  className="text-xs font-black font-mono text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  #{data.myRank.rank} di Kelas
                </button>
              </div>
            )}
          </div>
          )}
        </aside>

        {/* Right Column: Main Content & Subtabs */}
        <main className="space-y-4 min-w-0">
          {/* Banner Presensi Sosialisasi Siswa (Hanya Muncul Sesuai Jadwal Jam Rapat & Bisa Ditutup) */}
          {shouldShowSosialisasiBanner && sosialisasiData?.session && (
            <div className="p-3.5 sm:p-4 bg-gradient-to-r from-violet-600/15 via-indigo-600/15 to-purple-600/15 dark:from-violet-950/60 dark:via-indigo-950/60 dark:to-purple-950/50 border border-violet-300 dark:border-violet-700/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3 min-w-0">
                <div className={cn(
                  "w-10 h-10 rounded-xl flex items-center justify-center font-bold shrink-0 shadow-xs",
                  isStudentAttended ? "bg-emerald-500 text-white" : "bg-violet-600 text-white"
                )}>
                  {isStudentAttended ? <CheckCircle2 size={22} /> : <QrCode size={22} />}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-violet-100 dark:bg-violet-900/60 text-violet-800 dark:text-violet-200">
                      Sosialisasi Platform
                    </span>
                    <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {sosialisasiData.session.nama_acara}
                    </h4>
                    <span className={cn(
                      "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase",
                      isStudentAttended
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 animate-pulse"
                    )}>
                      {isStudentAttended ? "Sudah Hadir" : "Wajib Presensi"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {isStudentAttended
                      ? `Kehadiran Anda telah berhasil dicatat pada rapat sosialisasi ini.`
                      : `${sosialisasiData.session.tempat} • Pukul ${sosialisasiData.session.waktu_mulai} - ${sosialisasiData.session.waktu_selesai} WIB`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setIsScanSosialisasiOpen(true)}
                  className={cn(
                    "px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95",
                    isStudentAttended
                      ? "bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50"
                      : "bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-600/30 font-extrabold"
                  )}
                >
                  <QrCode size={16} />
                  <span>{isStudentAttended ? "Lihat Status Presensi" : "Scan QR Presensi"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDismissSosialisasi}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                  title="Tutup banner ini"
                  aria-label="Tutup banner"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          )}

          {/* Header Identity Banner: Hanya tampil di Mobile/Tablet agar tidak duplikat dengan Sidebar Hero Card di Desktop */}
          {activeTab !== 'cbt' && activeTab !== 'koperasi' && (
            <div className="lg:hidden">
              <SiswaHeaderBanner
                studentName={data.studentName}
                studentInitials={data.studentInitials}
                studentPhotoUrl={data.studentPhotoUrl}
                currentNisn={data.currentNisn}
                currentJurusan={data.currentJurusan}
                currentClassName={data.currentClassName}
                isPetugasKelas={data.isPetugasKelas}
                studentBadges={data.studentBadges}
                gamification={data.gamification}
                onOpenDigitalCard={() => setShowDigitalCardModal(true)}
                onOpenBelumAbsen={() => setShowBelumAbsenModal(true)}
                onOpenPresensiKelas={() => handleTabChange('presensi-kelas')}
              />
            </div>
          )}

          {/* Strip Aksi Cepat Petugas Kelas khusus Desktop (ringkas 1 baris tanpa duplikasi kartu profil) */}
          {data.isPetugasKelas && !isExamLockdown && activeTab !== 'cbt' && activeTab !== 'koperasi' && (
            <div className="hidden lg:flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/60">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-800 dark:text-indigo-200">
                <ClipboardCheck size={15} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Aksi Cepat Petugas Kelas {data.currentClassName}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleTabChange('presensi-kelas')}
                  className="h-7 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                >
                  Presensi Kelas
                </button>
                <button
                  type="button"
                  onClick={() => setShowBelumAbsenModal(true)}
                  className="h-7 px-3 rounded-lg bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-[11px] font-bold transition-colors cursor-pointer"
                >
                  Cek Belum Absen
                </button>
              </div>
            </div>
          )}

          {/* 🌍 GLOBAL SCHOOL PHASE BANNER (Di bawah Header Profil Siswa agar hierarki rapi) */}
          {activeTab !== 'cbt' && activeTab !== 'koperasi' && (
            <GlobalSchoolPhaseBanner />
          )}

          {/* Subtab Panels with Keep-Alive Cache */}
          {visitedTabs.has('ringkasan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ringkasan'}
              className={cn('w-full min-w-0', activeTab === 'ringkasan' ? 'block' : 'hidden')}
            >
              <StudentRefleksiKelasCard />
              {siswaActionHubItems.length > 0 && (
                <div className="mb-4 rounded-2xl border border-amber-200/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 p-3.5 space-y-2.5 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      Action Hub Siswa ({siswaActionHubItems.length})
                    </span>
                    <span className="text-[10.5px] font-semibold text-amber-700/80 dark:text-amber-300/80">
                      Perlu dilengkapi segera
                    </span>
                  </div>
                  <div className="space-y-2">
                    {siswaActionHubItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200/70 dark:border-amber-800/60 bg-white dark:bg-slate-900 p-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                                item.urgency === 'CRITICAL'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                                  : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                              )}
                            >
                              {item.badgeText}
                            </span>
                            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </h4>
                          </div>
                          <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
                            {item.subtitle}
                          </p>
                          {item.progress && (
                            <div className="flex items-center gap-2 pt-0.5">
                              <div className="flex-1 max-w-[220px] h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={cn(
                                    'h-full rounded-full transition-all',
                                    item.progress.variant === 'rose'
                                      ? 'bg-rose-500'
                                      : 'bg-amber-500'
                                  )}
                                  style={{ width: `${Math.min(100, Math.max(0, item.progress.percent))}%` }}
                                />
                              </div>
                              <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                                {item.progress.label}
                              </span>
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleTabChange('profil')}
                          className="shrink-0 h-8 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                        >
                          {item.action.label}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <SiswaRingkasanTab
                isAktifPkl={data.isAktifPkl}
                todayFormattedDate={data.todayFormattedDate}
                todayIso={data.todayIso}
                todayPklAbsensi={data.todayPklAbsensi}
                pklHadir={data.pklHadir}
                pklSisaHari={data.pklSisaHari}
                dailyRecap={data.dailyRecap}
                monthStats={data.monthStats}
                gamification={data.gamification}
                myRank={data.myRank}
                kelasLeaderboardStudents={data.kelasLeaderboardStudents}
                currentClassName={data.currentClassName}
                currentUserId={data.user?.siswa_id || data.user?.id}
                studentName={data.studentName}
                onOpenLeaderboard={() => setShowLeaderboardModal(true)}
                todayKbmSchedule={data.todayKbmSchedule}
                operationalPeriods={data.operationalPeriods}
                isLoadingSchedule={data.isLoadingSchedule}
                disciplineHistory={data.disciplineHistory}
                totalPoinPrestasi={data.totalPoinPrestasi}
                totalPoinPelanggaran={data.totalPoinPelanggaran}
                currentDisciplineScore={data.currentDisciplineScore}
                onOpenPrestasiModal={() => setShowPrestasiModal(true)}
                onOpenKehadiranModal={() => setShowKehadiranModal(true)}
                onOpenPklModal={handleOpenPklModal}
                onNavigateTab={handleTabChange}
                studentExams={studentExams}
              />
            </div>
          )}

          {visitedTabs.has('classroom') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'classroom'}
              className={cn('w-full min-w-0', activeTab === 'classroom' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<div className="h-64 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
                <ClassroomHubView hideLayout={true} onNavigateCbt={() => handleTabChange('cbt')} />
              </Suspense>
            </div>
          )}

          {visitedTabs.has('jadwal') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'jadwal'}
              className={cn('w-full min-w-0', activeTab === 'jadwal' ? 'block' : 'hidden')}
            >
              <SiswaJadwalTab
                kelasId={data.siswaProfile?.kelas_id}
                kelasNama={data.currentClassName}
              />
            </div>
          )}

          {visitedTabs.has('ekskul') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ekskul'}
              className={cn('w-full min-w-0', activeTab === 'ekskul' ? 'block' : 'hidden')}
            >
              <SiswaEkskulTab
                studentProfile={{
                  id: data.siswaProfile?.id || (data.user as any)?.siswa_id,
                  nis: (data.siswaProfile as any)?.nis || (data.user as any)?.username,
                  nisn: data.nisn,
                  nama: data.studentName,
                  nama_siswa: data.studentName,
                  kelas_id: data.siswaProfile?.kelas_id,
                  kelas_nama: data.currentClassName,
                  foto: data.studentPhotoUrl,
                  foto_url: data.studentPhotoUrl,
                  ekskul_1: (data.siswaProfile as any)?.ekskul_1,
                  ekskul_2: (data.siswaProfile as any)?.ekskul_2,
                  ekskuls: (data.siswaProfile as any)?.ekskuls,
                }}
              />
            </div>
          )}

          {visitedTabs.has('kaih') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kaih'}
              className={cn('w-full min-w-0', activeTab === 'kaih' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat Jurnal 7 Kebiasaan...</div>}>
                <SiswaKaihTab />
              </Suspense>
            </div>
          )}

          {visitedTabs.has('ekologi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'ekologi'}
              className={cn('w-full min-w-0', activeTab === 'ekologi' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat Portal Ekologi &amp; Adiwiyata...</div>}>
                <SiswaEkologiTab />
              </Suspense>
            </div>
          )}

          {visitedTabs.has('p5') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'p5'}
              className={cn('w-full min-w-0', activeTab === 'p5' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat Workspace Projek P5...</div>}>
                <SiswaP5Tab />
              </Suspense>
            </div>
          )}

          {visitedTabs.has('pkl') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'pkl'}
              className={cn('w-full min-w-0', activeTab === 'pkl' ? 'block' : 'hidden')}
            >
              <SiswaPklTab
                myPenempatan={data.myPenempatan}
                isAktifPkl={data.isAktifPkl}
                todayPklAbsensi={data.todayPklAbsensi}
                pklHadir={data.pklHadir}
                pklSisaHari={data.pklSisaHari}
                pendingJurnals={data.pendingJurnals}
                pendingJurnalCount={data.pendingJurnalCount}
                studentName={data.studentName}
                className={data.currentClassName}
                onRefreshData={() => {
                  data.refetchPklAbsensi();
                  data.refetchProfile();
                }}
              />
            </div>
          )}

          {visitedTabs.has('cbt') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'cbt'}
              className={cn('w-full min-w-0', activeTab === 'cbt' ? 'block' : 'hidden')}
            >
              <SiswaCbtTab />
            </div>
          )}

          {visitedTabs.has('asesmen-bk') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'asesmen-bk'}
              className={cn('w-full min-w-0', activeTab === 'asesmen-bk' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat Asesmen Digital BK...</div>}>
                <SiswaAsesmenBkTab />
              </Suspense>
            </div>
          )}

          {visitedTabs.has('kotak-saran') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kotak-saran'}
              className={cn('w-full min-w-0', activeTab === 'kotak-saran' ? 'block' : 'hidden')}
            >
              <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat Kotak Saran...</div>}>
                <KotakSaranView hideLayout />
              </Suspense>
            </div>
          )}

          {visitedTabs.has('kehadiran') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'kehadiran'}
              className={cn('w-full min-w-0', activeTab === 'kehadiran' ? 'block' : 'hidden')}
            >
              <SiswaKehadiranTab
                gamification={data.gamification}
                handlePrevMonth={data.handlePrevMonth}
                handleNextMonth={data.handleNextMonth}
                selectedMonthFormatted={data.selectedMonthFormatted}
                calendarGridData={data.calendarGridData}
                todayIso={data.todayIso}
                selectedDate={data.selectedDate}
                onSelectDate={data.setSelectedDate}
                sessionAttendanceHistory={data.sessionAttendanceHistory}
                todayKbmSchedule={data.todayKbmSchedule}
                isLoadingSchedule={data.isLoadingSchedule}
                isApiConnected={data.isApiConnected}
                kelasId={data.siswaProfile?.kelas_id || ''}
                siswaId={data.siswaProfile?.id || (data.user as any)?.siswa_id || data.user?.id || ''}
                studentName={data.studentName}
                studentNis={data.currentNisn}
                kelasNama={data.currentClassName}
                jurusanNama={data.currentJurusan}
              />
            </div>
          )}

          {visitedTabs.has('catatan') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'catatan'}
              className={cn('w-full min-w-0', activeTab === 'catatan' ? 'block' : 'hidden')}
            >
              <SiswaCatatanTab
                bukuCatatanList={data.bukuCatatanList}
                catatanFilter={data.catatanFilter}
                setCatatanFilter={data.setCatatanFilter}
                filteredBukuCatatan={data.filteredBukuCatatan}
                totalPoinPrestasi={data.totalPoinPrestasi}
                totalPoinPelanggaran={data.totalPoinPelanggaran}
                netPoin={data.netPoin}
              />
            </div>
          )}

          {visitedTabs.has('berkas') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'berkas'}
              className={cn('w-full min-w-0', activeTab === 'berkas' ? 'block' : 'hidden')}
            >
              <SiswaBerkasTab
                siswaId={data.siswaProfile?.id}
                siswaName={data.studentName}
                nis={data.siswaProfile?.nis}
                nisn={data.currentNisn}
              />
            </div>
          )}

          {visitedTabs.has('profil') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'profil'}
              className={cn('w-full min-w-0', activeTab === 'profil' ? 'block' : 'hidden')}
            >
              <SiswaProfilTab
                siswaProfile={data.siswaProfile}
                user={data.user}
                studentPhotoUrl={data.studentPhotoUrl}
                studentInitials={data.studentInitials}
                currentClassName={data.currentClassName}
                currentJurusan={data.currentJurusan}
                currentNisn={data.currentNisn}
                currentNik={data.currentNik}
                currentOrtu={data.currentOrtu}
                qrCodeDataUrl={data.qrCodeDataUrl}
                renderValueOrUnconnectedBadge={renderValueOrUnconnectedBadge}
                handleOpenEditSection={handleOpenEditSection}
                setShowDigitalCardModal={setShowDigitalCardModal}
                handlePasswordSubmit={handlePasswordSubmit}
                oldPassword={oldPassword}
                setOldPassword={setOldPassword}
                newPassword={newPassword}
                setNewPassword={setNewPassword}
                confirmPassword={confirmPassword}
                setConfirmPassword={setConfirmPassword}
                passwordSubmitting={passwordSubmitting}
              />
            </div>
          )}

          {visitedTabs.has('presensi-kelas') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'presensi-kelas'}
              className={cn('w-full min-w-0', activeTab === 'presensi-kelas' ? 'block' : 'hidden')}
            >
              <Suspense fallback={
                <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <RefreshCw className="animate-spin text-amber-500 mx-auto" size={24} />
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Memuat Meja Kerja Petugas Presensi Kelas...</p>
                </div>
              }>
                <SessionManagerModule
                  selectedKelasId={data.siswaProfile?.kelas_id || ''}
                  setSelectedKelasId={() => {}}
                  kelasOptions={[{ label: data.currentClassName, value: data.siswaProfile?.kelas_id || '' }]}
                  isPetugasSiswa={true}
                  canCreateSession={true}
                  managedKelasIds={data.siswaProfile?.kelas_id ? [data.siswaProfile.kelas_id] : []}
                  user={data.user as any}
                  hideLayout={true}
                  hideKelas={true}
                />
              </Suspense>
            </div>
          )}

          {/* 🛍️ TAB KOPERASI SISWA: PORTAL ANGGOTA KOPERASI SISWA */}
          {visitedTabs.has('koperasi') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'koperasi'}
              className={cn('w-full min-w-0', activeTab === 'koperasi' ? 'block' : 'hidden')}
            >
              <Suspense fallback={
                <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <RefreshCw className="animate-spin text-emerald-500 mx-auto" size={24} />
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Memuat Portal Koperasi Siswa...</p>
                </div>
              }>
                <UniversalCoopMemberView
                  hideLayout={true}
                  onBack={() => handleTabChange('ringkasan')}
                  backLabel="Kembali ke Portal Siswa"
                />
              </Suspense>
            </div>
          )}

          {/* 🗺️ TAB DENAH SEKOLAH & PEMBAGIAN RAPOR */}
          {visitedTabs.has('denah') && (
            <div
              role="tabpanel"
              aria-hidden={activeTab !== 'denah'}
              className={cn('w-full min-w-0', activeTab === 'denah' ? 'block' : 'hidden')}
            >
              <Suspense fallback={
                <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <RefreshCw className="animate-spin text-indigo-500 mx-auto" size={24} />
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Memuat Denah Sekolah &amp; Pembagian Rapor...</p>
                </div>
              }>
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs h-[68vh] min-h-[440px] max-h-[760px]">
                  <DenahSpasialView
                    hideLayout={true}
                    readOnly={true}
                    highlightKelasId={data.siswaProfile?.kelas_id}
                    highlightKelasNama={data.currentClassName}
                    eventName="Denah Sekolah & Pembagian Rapor"
                  />
                </div>
              </Suspense>
            </div>
          )}
        </main>
      </div>

      {/* 3. Modals */}
      <SiswaChangePasswordModal
        isOpen={showChangePasswordModal}
        onClose={() => setShowChangePasswordModal(false)}
        onSubmit={handlePasswordSubmit}
        oldPassword={oldPassword}
        setOldPassword={setOldPassword}
        newPassword={newPassword}
        setNewPassword={setNewPassword}
        confirmPassword={confirmPassword}
        setConfirmPassword={setConfirmPassword}
        isSubmitting={passwordSubmitting}
      />

      <SiswaLeaderboardModal
        isOpen={showLeaderboardModal}
        onClose={() => setShowLeaderboardModal(false)}
        students={data.kelasLeaderboardStudents}
        currentClassName={data.currentClassName}
        selectedMonthFormatted={data.selectedMonthFormatted}
        currentUserId={data.user?.siswa_id || data.user?.id}
        studentName={data.studentName}
      />

      <SiswaPrestasiModal
        isOpen={showPrestasiModal}
        onClose={() => setShowPrestasiModal(false)}
        bukuCatatanList={data.bukuCatatanList}
        totalPoinPrestasi={data.totalPoinPrestasi}
        prestasiCount={data.prestasiCount}
      />

      <SiswaKehadiranModal
        isOpen={showKehadiranModal}
        onClose={() => setShowKehadiranModal(false)}
        onNavigateToTab={handleTabChange}
        selectedMonthFormatted={data.selectedMonthFormatted}
        attendanceRate={data.gamification.attendanceRate}
        monthStats={data.monthStats}
      />

      <SiswaBelumAbsenModal
        isOpen={showBelumAbsenModal}
        onClose={() => {
          setShowBelumAbsenModal(false);
          refetchMiniStats();
          refetchNotPresent();
        }}
        currentClassName={data.currentClassName}
        kelasId={data.siswaProfile?.kelas_id || ''}
        notPresentData={notPresentData}
        notPresentLoading={notPresentLoading}
        miniStatsData={miniStatsData}
        onRefreshData={async () => {
          await refetchMiniStats();
          await refetchNotPresent();
        }}
        onRemovePendingStudent={removePendingStudent}
      />

      {showPklModal && (
        <Modal
          isOpen={showPklModal}
          onClose={() => {
            setShowPklModal(false);
            data.refetchPklAbsensi();
            data.refetchProfile();
          }}
          title="Presensi Masuk & Pulang PKL"
          size="2xl"
        >
          <div className="p-1 sm:p-2 max-h-[85vh] overflow-y-auto w-full min-w-0">
            <Suspense
              fallback={
                <div className="flex flex-col items-center justify-center p-12 gap-3">
                  <RefreshCw className="animate-spin text-indigo-500" size={28} />
                  <span className="text-xs font-bold text-slate-400">Memuat Kartu Presensi PKL...</span>
                </div>
              }
            >
              <AbsensiPklView
                isModal={true}
                hideLayout={true}
                onlyAttendanceCards={true}
                onClose={() => {
                  setShowPklModal(false);
                  data.refetchPklAbsensi();
                  data.refetchProfile();
                }}
              />
            </Suspense>
          </div>
        </Modal>
      )}

      <SiswaCardModal
        showDigitalCardModal={showDigitalCardModal}
        setShowDigitalCardModal={setShowDigitalCardModal}
        cardSide={cardSide}
        setCardSide={setCardSide}
        activeCardConfig={data.activeCardConfig}
        DEFAULT_CONFIG={DEFAULT_CONFIG}
        dynamicLogoUrl={data.dynamicLogoUrl}
        sekolahName={data.sekolahName}
        dynamicCardTitle="KARTU TANDA PELAJAR DIGITAL"
        studentPhotoUrl={data.studentPhotoUrl}
        studentName={data.studentName}
        currentNisn={data.currentNisn}
        currentClassName={data.currentClassName}
        currentJurusan={data.currentJurusan}
        qrCodeDataUrl={data.qrCodeDataUrl}
        dynamicRules="Gunakan QR Code ini untuk scan Tap Presensi Gerbang Sekolah & Akses Perpustakaan Digital."
      />

      {/* Modal Pengarahan Sesi Ujian CBT Aktif Siswa (Prioritas Utama saat Ada Ujian) */}
      <Suspense fallback={null}>
        {showExamDispatchModal && (
          <SiswaExamDispatchModal
            isOpen={showExamDispatchModal}
            onClose={() => {
              setShowExamDispatchModal(false);
              setIsExamDismissedByUser(true);
            }}
            activeExams={activeStudentExams}
            studentName={data.studentName}
            classNameTitle={data.currentClassName}
            eventName={eventName || activeEvent?.nama_event}
            onGoToCbtTab={() => handleTabChange('cbt')}
          />
        )}
      </Suspense>

      <Suspense fallback={null}>
        {showOnboardingModal && (
          <SiswaOnboardingModal
            isOpen={showOnboardingModal}
            onClose={() => setShowOnboardingModal(false)}
            initialSection={activeSection}
            siswaId={data.siswaProfile?.id}
            onSuccess={() => data.refetchProfile()}
          />
        )}
      </Suspense>

      {/* Modal Scanner Presensi Sosialisasi Siswa (Khusus Kehadiran Diri) */}
      {isScanSosialisasiOpen && (
        <Suspense fallback={null}>
          <TeacherSosialisasiScanModal
            isOpen={isScanSosialisasiOpen}
            onClose={() => setIsScanSosialisasiOpen(false)}
            guruId={data.siswaProfile?.id || data.user?.siswa_id || data.user?.id || ''}
            guruNama={data.studentName || 'Siswa'}
            guruNip={data.currentNisn || '-'}
            tenantId={data.tenantId}
            activeSession={sosialisasiData?.session}
            isAlreadyAttended={isStudentAttended}
            waktuHadir={myStudentAttendance?.waktu_hadir}
            onSuccess={() => refetchSosialisasi()}
          />
        </Suspense>
      )}
    </div>
  );
};

export default SiswaDashboard;
