import React, { useMemo, useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { motion } from 'framer-motion';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { 
  BookOpen, 
  Users, 
  ClipboardList, 
  Clock, 
  ArrowRight, 
  ArrowLeft, 
  CheckCircle2, 
  ShieldCheck, 
  Loader, 
  GraduationCap,
  FileEdit,
  FileText,
  Radio,
  BarChart2,
  CheckSquare,
  Award,
  Trophy,
  Eye,
  MapPin,
  MessageCircle,
  Lock,
  LayoutDashboard,
  Calendar,
  Laptop,
  Rocket,
  QrCode,
  LayoutGrid,
  Briefcase,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { 
  UniversalEcosystemTopbar,
  type UniversalSubtabItem 
} from '@/components/dashboard/roles/common';
import { useCbtOperationMode } from '@/components/cbt/cbtModeHelper';
import { useQuery } from '@tanstack/react-query';
import { piketApi } from '../../../../api/piket.api';
import { kurikulumApi } from '../../../../api/kurikulum.api';
import { getRekapBulananGuruMe } from '../../../../api/attendance/rekap.api';
import { getLeaderboardGuru } from '@/api/attendanceGerbang.api';
import { getMyActionHub } from '../../../../api/dashboard.api';
import type { TimelineItem } from './StaffKbmAbsenTab';
import type { KbmOperationalPeriodSummary } from '@/components/dashboard/shared/kbm/KbmOperationalNoticeBanner';
import { GlobalSchoolPhaseBanner } from '@/components/dashboard/shared/kbm/GlobalSchoolPhaseBanner';
import { TeacherDynamicPhaseCanvas } from '../components/TeacherDynamicPhaseCanvas';
import { StaffWeeklyScheduleWidget } from '../../widgets/StaffWeeklyScheduleWidget';
import { BebanMengajarWidget } from '../widgets/BebanMengajarWidget';
import { TeacherLeaderboardWidget } from '../widgets/TeacherLeaderboardWidget';
import { TeacherInputProgressLeaderboardWidget } from '../widgets/TeacherInputProgressLeaderboardWidget';
import { useTenant } from '../../../../hooks/useTenant';
import { useSchoolPhase } from '@/hooks/useSchoolPhase';
import { useTahunPelajaranOptions, useSemesterOptions } from '@/components/common';
import { toLocalDate, formatLocalTimeFromISO } from '../../../../utils/attendance/time';
import { useMyPengawasCbt } from '@/hooks/useMyPengawasCbt';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import { useMobileAccountSheetStore } from '@/store/mobileAccountSheetStore';
import { useMobileSubtabSidebarStore } from '@/components/dashboard/roles/common/subtabSidebarStore';
import { safeArr } from '@/components/kurikulum/dashboard/DashboardComponents';
import { HubCard, HubActionGrid, type HubActionItem } from '@/components/ui/hub';

// Subkomponen High-Density Beranda
import { TeacherDailyStatusStrip } from '../beranda/TeacherDailyStatusStrip';
import { TeacherOpsMicroGrid } from '../beranda/TeacherOpsMicroGrid';
import { TeacherActionHubWidget } from '../beranda/TeacherActionHubWidget';
import { TeacherSidebarNav } from '../beranda/TeacherSidebarNav';
import { TeacherSubTabId } from '../beranda/TeacherSubNavPills';
import { DirectKbmFeed } from '../beranda/DirectKbmFeed';
import { TeacherCbtDutyCard } from '@/components/cbt/bank-soal/TeacherCbtDutyCard';
import { raporApi } from '@/api/rapor.api';
import { hubinApi } from '@/api/hubin.api';
import { cbtApi } from '@/api/cbt.api';
import { sosialisasiApi, sosialisasiQueryKeys } from '@/api/academic/sosialisasi.api';
import { rapatApi, rapatQueryKeys } from '@/api/academic/rapat.api';
import {
  normalizeActiveMeetingForScanner,
  findMyMeetingAttendance,
  isUserInvitedToActiveRapat,
} from '@/helpers/sosialisasiHelper';

// Code-Split Sub-Tabs & Heavy Modals (Zero Network Leak on Initial Load)
const TeacherAttendanceLeaderboardModal = lazy(() =>
  import('@/components/attendance/my_attendance/TeacherAttendanceLeaderboardModal').then((m) => ({ default: m.TeacherAttendanceLeaderboardModal }))
);
const TeacherSosialisasiScanModal = lazy(() =>
  import('../modals/TeacherSosialisasiScanModal').then((m) => ({ default: m.TeacherSosialisasiScanModal }))
);
const TeacherBukuNilaiSubTab = lazy(() =>
  import('../beranda/TeacherBukuNilaiSubTab').then((m) => ({ default: m.TeacherBukuNilaiSubTab }))
);
const TeacherRadarRemedialSubTab = lazy(() =>
  import('../beranda/TeacherRadarRemedialSubTab').then((m) => ({ default: m.TeacherRadarRemedialSubTab }))
);
const PengajuanIzinGuruModal = lazy(() =>
  import('../profil/PengajuanIzinGuruModal').then((m) => ({ default: m.PengajuanIzinGuruModal }))
);

// Universal Role-Ready Views (In-Place Sub-Tab)
const PerangkatAjarView = lazy(() =>
  import('@/components/kurikulum/perangkat-ajar/PerangkatAjarView').then((m) => ({ default: m.PerangkatAjarView }))
);
const SupervisiAkademikView = lazy(() =>
  import('@/components/kurikulum/supervisi/SupervisiAkademikView').then((m) => ({ default: m.SupervisiAkademikView }))
);
const StaffRekapMapelTab = lazy(() =>
  import('./StaffRekapMapelTab').then((m) => ({ default: m.StaffRekapMapelTab }))
);
const ClassroomHubView = lazy(() =>
  import('@/components/classroom/ClassroomHubView').then((m) => ({ default: m.ClassroomHubView }))
);
const NilaiPklView = lazy(() =>
  import('@/components/hubin/nilai-pkl/NilaiPklView').then((m) => ({ default: m.NilaiPklView }))
);
const CbtBankSoalView = lazy(() =>
  import('@/components/cbt/bank-soal/CbtBankSoalView').then((m) => ({ default: m.CbtBankSoalView }))
);
const CbtJadwalView = lazy(() =>
  import('@/components/cbt/jadwal/CbtJadwalView').then((m) => ({ default: m.CbtJadwalView }))
);
const CbtPengawasTeacherView = lazy(() =>
  import('@/components/cbt/sesi/CbtPengawasTeacherView').then((m) => ({ default: m.CbtPengawasTeacherView }))
);
const CbtPengawasDispatchModal = lazy(() =>
  import('@/components/cbt/sesi/CbtPengawasDispatchModal').then((m) => ({ default: m.CbtPengawasDispatchModal }))
);

// Lazy load GateInputModule untuk satpam
const GateInputModule = lazy(() =>
  import('../../../../pages/attendance/ops/components/GateInputModule').then((m) => ({ default: m.GateInputModule }))
);

interface StaffBerandaTabProps {
  user?: any;
  guruId?: string;
  guruNama?: string;
  waliKelasNama?: string;
  waliKelasId?: string;
  isWaliKelas?: boolean;
  isPembimbingPkl?: boolean;
  isKaprog?: boolean;
  kaprogJurusan?: { id?: string; nama?: string; singkatan?: string } | null;
  hasGerbangDuty?: boolean;
  isPureGerbang?: boolean;
  isPendidik?: boolean;
  assignedRoleTabs?: Array<{ id: string; label: string; fullLabel?: string; icon?: React.ComponentType<any> }>;
  timelineItems?: TimelineItem[];
  operationalPeriods?: KbmOperationalPeriodSummary[];
  onNavigateTab: (tabId: string) => void;
  onOpenAttendance?: (sesi: any) => void;
  onOpenJournal?: (sesi: any) => void;
}

export const StaffBerandaTab: React.FC<StaffBerandaTabProps> = React.memo(({
  user,
  guruId,
  guruNama,
  waliKelasNama,
  waliKelasId,
  isWaliKelas = false,
  isPembimbingPkl = false,
  isKaprog = false,
  kaprogJurusan,
  hasGerbangDuty = false,
  isPureGerbang = false,
  isPendidik = true,
  assignedRoleTabs = [],
  timelineItems = [],
  operationalPeriods = [],
  onNavigateTab,
  onOpenAttendance,
  onOpenJournal,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { tenantId } = useTenant();
  const { activeYear: activeTp } = useTahunPelajaranOptions();
  const { activeSemester } = useSemesterOptions();
  const [showIzinModal, setShowIzinModal] = useState(false);
  const [isScanSosialisasiOpen, setIsScanSosialisasiOpen] = useState(false);
  const [isLeaderboardModalOpen, setIsLeaderboardModalOpen] = useState(false);
  const [manualLeaderboardView, setManualLeaderboardView] = useState<'nilai_backfill' | 'kbm' | null>(null);
  const [overviewAnalyticsTab, setOverviewAnalyticsTab] = useState<'klasemen' | 'beban'>('klasemen');
  const { phase: schoolPhase } = useSchoolPhase();

  const isInputOrBackfillPhase = useMemo(() => {
    const phaseCode = schoolPhase?.primary_phase || 'NORMAL_KBM';
    const isBackfillGuardActive = Boolean(schoolPhase?.backfill_guard_active);
    return (
      isBackfillGuardActive ||
      Boolean(schoolPhase?.is_kbm_suspended) ||
      ['PASCA_ASAS', 'CLASSMEETING', 'LIBUR_RESMI', 'UJIAN_SEKOLAH', 'UKK', 'NON_KBM'].includes(phaseCode)
    );
  }, [schoolPhase?.primary_phase, schoolPhase?.is_kbm_suspended, schoolPhase?.backfill_guard_active]);

  const activeLeaderboardView =
    manualLeaderboardView ?? (isInputOrBackfillPhase ? 'nilai_backfill' : 'kbm');
  const [teacherCbtMode, setTeacherCbtMode] = useState<'bank' | 'sesi'>(() => {
    const m = searchParams.get('mode');
    if (m === 'sesi' || searchParams.has('sesi_id')) return 'sesi';
    return 'bank';
  });

  // Sinkronisasi mode sesi jika terdapat parameter URL
  useEffect(() => {
    const m = searchParams.get('mode');
    if (m === 'sesi' || searchParams.has('sesi_id')) {
      setTeacherCbtMode('sesi');
    }
  }, [searchParams]);
  const { isOrkestrasi, eventName, activeEvent } = useCbtOperationMode();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // User Profil & Avatar Data untuk Mobile Topbar Header
  const rawPhoto = user?.profile_photo_url || (user as any)?.avatar || (user?.guru_profile as any)?.foto_url;
  const userPhoto = rawPhoto ? resolveProfilePhotoUrl(rawPhoto) : null;
  const initialChar = (user?.full_name || guruNama || (user as any)?.name || 'G').slice(0, 1).toUpperCase();
  const displayName = guruNama || user?.full_name || (user as any)?.name || 'Bapak/Ibu Guru';

  // Status apakah guru merupakan pendidik pengajar aktif
  const isActualTeachingStaff = isPendidik && !isPureGerbang && !hasGerbangDuty;

  // Sub-tab Navigation State via Search Params (DRY & Direct-Linkable)
  const subTabParam = (searchParams.get('subtab') as TeacherSubTabId) || 'agenda';

  const handleSubTabChange = useCallback((newSubTab: TeacherSubTabId) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (newSubTab === 'agenda') {
        next.delete('subtab');
      } else {
        next.set('subtab', newSubTab);
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);


  // Presensi Kehadiran Guru Bulan Ini
  const { data: rekapGuruRes, isLoading: loadingRekap } = useQuery({
    queryKey: ['attendance-rekap-guru-me-bulanan'],
    queryFn: () => getRekapBulananGuruMe().catch(() => ({ success: true, data: null })),
    staleTime: 5 * 60 * 1000,
  });

  const rekapStats = rekapGuruRes?.data?.statistik || {
    HADIR: 0,
    TERLAMBAT: 0,
    DISPEN: 0,
    IZIN: 0,
    SAKIT: 0,
    JAM_MASUK: null,
  };

  // Klasemen Kedisiplinan & Poin Kinerja Guru Bulan Ini (Gamifikasi Motivasi Diri)
  const { data: leaderboardRes, isLoading: loadingLeaderboard } = useQuery({
    queryKey: ['teacher-discipline-leaderboard-beranda', 'PENDIDIK', 'this_month', activeTp?.id, activeSemester?.id],
    queryFn: () =>
      getLeaderboardGuru(50, 'PENDIDIK', {
        timeframe: 'this_month',
        ...(activeTp?.id ? { tahun_pelajaran_id: activeTp.id } : {}),
        ...(activeSemester?.id ? { semester_id: activeSemester.id } : {}),
      }).catch(() => ({ success: true, message: '', data: [] })),
    staleTime: 60 * 1000,
  });

  const leaderboardList = leaderboardRes?.data || [];

  const myLeaderboardRank = useMemo(() => {
    if (!leaderboardList.length) return null;
    const effectiveId = guruId || user?.id;
    const effectiveName = (guruNama || user?.full_name || (user as any)?.name || '').trim().toLowerCase();
    const idx = leaderboardList.findIndex((item) => {
      if (effectiveId && item.id === effectiveId) return true;
      if (effectiveName && item.nama?.trim().toLowerCase() === effectiveName) return true;
      return false;
    });
    return idx !== -1 ? { rank: idx + 1, points: leaderboardList[idx].points, data: leaderboardList[idx] } : null;
  }, [leaderboardList, guruId, user, guruNama]);

  // Query Beban Mengajar Guru (KBM JP & Ekuivalensi)
  const { data: bebanGuruRes, isLoading: loadingBeban } = useQuery({
    queryKey: ['kurikulum-beban-guru-all'],
    queryFn: () => kurikulumApi.getBebanMengajar().catch(() => ({ success: true, data: [] })),
    enabled: isActualTeachingStaff,
    staleTime: 5 * 60 * 1000,
  });

  // Query Perangkat Ajar Guru Sendiri (Untuk Notification Badges di Sidebar)
  const { data: myPerangkatRes } = useQuery({
    queryKey: ['my-perangkat-workspace', guruId, activeTp?.id, activeSemester?.id],
    queryFn: () =>
      kurikulumApi
        .getPerangkatAjar({
          guru_id: guruId,
          ...(activeTp?.id ? { tahun_pelajaran_id: activeTp.id } : {}),
          ...(activeSemester?.id ? { semester_id: activeSemester.id } : {}),
        })
        .catch(() => ({ success: true, data: [] })),
    enabled: Boolean(guruId && activeTp?.id) && isActualTeachingStaff,
    staleTime: 3 * 60 * 1000,
  });

  const perangkatList = safeArr<any>(myPerangkatRes?.data || myPerangkatRes);
  const rejectedPerangkatCount = perangkatList.filter((p: any) => p.status?.toUpperCase() === 'REJECTED').length;

  // Pusat Tindakan & Peringatan Terpadu Guru (Cross-Divisional Action Hub)
  const { data: actionHubRes, isLoading: loadingActionHub } = useQuery({
    queryKey: ['my-action-hub-dashboard'],
    queryFn: () => getMyActionHub().catch(() => ({ success: true, data: { summary: { total: 0, critical: 0, today: 0, upcoming: 0 }, actions: [] } })),
    enabled: isActualTeachingStaff,
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const actionHubData = actionHubRes?.data || { summary: { total: 0, critical: 0, today: 0, upcoming: 0 }, actions: [] };

  // Query Radar Remedial (Untuk alert badge di sidebar - khusus menghitung siswa yang perlu remedial)
  const { data: radarRes } = useQuery({
    queryKey: ['rapor-radar-remedial-badge', guruId],
    queryFn: () => raporApi.getRadarRemedial({ guru_id: guruId }).catch(() => ({ success: true, data: null })),
    enabled: isActualTeachingStaff,
    staleTime: 3 * 60 * 1000,
  });

  const remedialCount = radarRes?.data?.stats?.total_perlu_remedial || 0;

  // ── Query Adaptif: Guru Sebagai Penguji Sidang PKL ──
  const effectiveGuruId = guruId || user?.guru_profile?.id || user?.id;
  const userCaps: string[] = Array.isArray((user as any)?.capabilities) ? (user as any).capabilities : [];
  const rawRole = String(user?.role?.name || (typeof user?.role === 'string' ? user.role : (user as any)?.roleName) || '').toUpperCase();
  const canReadHubinRekap =
    ['ADMIN', 'SUPER_ADMIN', 'DEVELOPER'].includes(rawRole) ||
    userCaps.includes('hubin.pkl.view.list') ||
    userCaps.includes('hubin.guidance.manage') ||
    userCaps.includes('*');

  const { data: mySidangData } = useQuery({
    queryKey: ['my-penguji-sidang-students', effectiveGuruId],
    queryFn: async () => {
      if (!effectiveGuruId || !canReadHubinRekap) return [];
      const res = await hubinApi.getRekapPklSiswa({
        status: 'ELIGIBLE',
      }).catch(() => null);
      const list: any[] = Array.isArray(res) ? res : res?.data?.list || res?.data || [];
      return list.filter((item: any) => {
        const pId = item.nilai_json?.penguji_id;
        // KETAT: Sub-tab Sidang PKL HANYA muncul untuk guru yang BENAR-BENAR terdaftar di ploting penguji (penguji_id).
        // Tidak boleh ada fallback ke pembimbing penempatan PKL maupun pencocokan nama tekstual longgar.
        return Boolean(pId && pId === effectiveGuruId);
      });
    },
    enabled: Boolean(effectiveGuruId) && isActualTeachingStaff && canReadHubinRekap,
    retry: false,
    staleTime: 3 * 60 * 1000,
  });

  const isPengujiSidang = (mySidangData?.length ?? 0) > 0;
  const pengujiSidangUnexaminedCount = useMemo(() => {
    if (!mySidangData) return 0;
    return mySidangData.filter((item: any) => {
      const n = item.nilai_json?.nilai_sidang;
      return n === null || n === undefined || n === '' || Number(n) === 0;
    }).length;
  }, [mySidangData]);

  // ── Query Sesi Aktif Rapat Sekolah (RapatMaster) & Rapat Sosialisasi Platform ──
  const { data: activeRapatData, refetch: refetchActiveRapat } = useQuery({
    queryKey: [...rapatQueryKeys.active(), user?.id],
    queryFn: () => rapatApi.getActiveMeeting().catch(() => null),
    staleTime: 60 * 1000,
  });

  const { data: sosialisasiData, refetch: refetchSosialisasi } = useQuery({
    queryKey: sosialisasiQueryKeys.active(),
    queryFn: () => sosialisasiApi.getActiveSession().catch(() => null),
    staleTime: 60 * 1000,
  });

  const normalizedGlobalRapat = useMemo(
    () => normalizeActiveMeetingForScanner(activeRapatData),
    [activeRapatData]
  );
  const currentNip = String((user?.guru_profile as any)?.nip || (user as any)?.nip || '').trim();
  const currentNuptk = String((user?.guru_profile as any)?.nuptk || (user as any)?.nuptk || '').trim();
  const isWaliKelasUser = useMemo(
    () =>
      Boolean(
        (user as any)?.walikelas_kelas ||
          (user?.guru_profile as any)?.wali_kelas_di ||
          ((user as any)?.position_codes || []).some((c: string) =>
            ['WALIKELAS', 'WALI_KELAS', 'WALI'].includes(String(c).toUpperCase())
          )
      ),
    [user]
  );
  const isInvitedToGlobalRapat = useMemo(
    () =>
      isUserInvitedToActiveRapat(activeRapatData, {
        guruId: effectiveGuruId,
        nipClean: currentNip,
        nuptkClean: currentNuptk,
        isWaliKelas: isWaliKelasUser,
      }),
    [activeRapatData, effectiveGuruId, currentNip, currentNuptk, isWaliKelasUser]
  );
  const isGlobalRapatActive = Boolean(normalizedGlobalRapat) && isInvitedToGlobalRapat;
  const isSosialisasiActive = sosialisasiData?.session?.status === 'AKTIF';
  const effectiveRapatSession = useMemo(
    () => (isGlobalRapatActive ? normalizedGlobalRapat : isSosialisasiActive ? sosialisasiData?.session || null : null),
    [isGlobalRapatActive, normalizedGlobalRapat, isSosialisasiActive, sosialisasiData?.session]
  );
  const isMeetingScanAvailable = isGlobalRapatActive || isSosialisasiActive;

  const myAttendanceItem = useMemo(() => {
    const attendees = isGlobalRapatActive ? activeRapatData?.attendees : sosialisasiData?.attendees;
    return findMyMeetingAttendance(attendees, effectiveGuruId, currentNip, currentNuptk);
  }, [isGlobalRapatActive, activeRapatData?.attendees, sosialisasiData?.attendees, effectiveGuruId, currentNip, currentNuptk]);
  const isMyAttendanceDone = Boolean(myAttendanceItem?.is_hadir);

  // ── Query Adaptif: Guru Sebagai Pengawas Ruang / Proktor Ujian CBT (SSOT useMyPengawasCbt) ──
  const {
    isPengawasCbt,
    pengawasCbtActiveCount,
    myPengawasCbtData,
    isLoading: isPengawasCbtLoading,
    refetch: refetchPengawasCbt,
  } = useMyPengawasCbt(effectiveGuruId);

  const validSubTabs: TeacherSubTabId[] = useMemo(() => [
    'agenda',
    'classroom',
    'jadwal',
    'tugas',
    'perangkat',
    'cbt',
    'pengawas_cbt',
    'nilai',
    'remedial',
    'rekap',
    'supervisi',
    ...(isPengujiSidang ? ['sidang_guru' as const] : []),
  ], [isPengujiSidang]);

  const activeSubTab = validSubTabs.includes(subTabParam) ? subTabParam : 'agenda';

  const [selectedPengawasJadwalId, setSelectedPengawasJadwalId] = useState<string | undefined>(() => {
    return searchParams.get('pengawas_jadwal_id') || searchParams.get('sesi_id') || undefined;
  });

  // Filter jadwal pengawasan live / beririsan
  const livePengawasSchedules = useMemo(() => {
    if (!myPengawasCbtData || myPengawasCbtData.length === 0) return [];
    return myPengawasCbtData.filter((item) => {
      if (item.status === 'COMPLETED' || item.status === 'ARCHIVED') return false;
      if (item.status === 'ACTIVE' || item.status === 'PAUSED') return true;
      const start = new Date(item.tanggal_mulai).getTime();
      const end = new Date(item.tanggal_selesai).getTime();
      return !Number.isNaN(start) && !Number.isNaN(end) && nowMs >= start && nowMs <= end;
    });
  }, [myPengawasCbtData, nowMs]);

  const [showPengawasDispatchModal, setShowPengawasDispatchModal] = useState(false);
  const [rekapFilterTarget, setRekapFilterTarget] = useState<{
    kelasId: string;
    mapelId: string;
    nonce: number;
  } | null>(null);

  // Auto prompt modal pengarahan menuju meja pengawas saat ada event ujian live atau sudah masuk jam
  useEffect(() => {
    if (activeSubTab === 'pengawas_cbt') {
      setShowPengawasDispatchModal(false);
      return;
    }

    if (livePengawasSchedules.length > 0) {
      const allDismissed = livePengawasSchedules.every((s) => {
        const key = `cbt_pengawas_dispatch_${activeEvent?.id || (s.setting_keamanan as any)?.event_id || 'default'}_${s.id}_${s.status || 'DRAFT'}`;
        return sessionStorage.getItem(key) === 'true';
      });
      if (!allDismissed) {
        setShowPengawasDispatchModal(true);
      }
    } else {
      setShowPengawasDispatchModal(false);
    }
  }, [livePengawasSchedules, activeSubTab, activeEvent?.id]);

  const handleEnterMejaPengawas = useCallback((_jadwalId: string) => {
    setSelectedPengawasJadwalId(undefined);
    setShowPengawasDispatchModal(false);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', 'ringkasan');
      next.set('subtab', 'pengawas_cbt');
      next.delete('pengawas_jadwal_id');
      next.delete('sesi_id');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // Resolusi Judul & Icon Subtab untuk Universal Ecosystem Topbar
  const { currentSubtabTitle, currentSubtabIcon } = useMemo(() => {
    switch (activeSubTab) {
      case 'agenda':
        return {
          currentSubtabTitle: 'Beranda Pendidik',
          currentSubtabIcon: LayoutDashboard,
        };
      case 'classroom':
        return {
          currentSubtabTitle: 'Classroom',
          currentSubtabIcon: BookOpen,
        };
      case 'jadwal':
        return {
          currentSubtabTitle: 'Jadwal Mengajar Guru',
          currentSubtabIcon: Calendar,
        };
      case 'tugas':
        return {
          currentSubtabTitle: 'Pusat Tugas & Peringatan',
          currentSubtabIcon: CheckSquare,
        };
      case 'perangkat':
        return {
          currentSubtabTitle: 'Perangkat Ajar Saya',
          currentSubtabIcon: FileText,
        };
      case 'cbt':
        return {
          currentSubtabTitle: 'Bank Soal CBT',
          currentSubtabIcon: Laptop,
        };
      case 'pengawas_cbt':
        return {
          currentSubtabTitle: 'Pengawas Ujian CBT',
          currentSubtabIcon: Eye,
        };
      case 'sidang_guru':
        return {
          currentSubtabTitle: 'Penguji Sidang PKL',
          currentSubtabIcon: Award,
        };
      case 'nilai':
        return {
          currentSubtabTitle: 'Buku Nilai Guru',
          currentSubtabIcon: GraduationCap,
        };
      case 'remedial':
        return {
          currentSubtabTitle: 'Radar Remedial Siswa',
          currentSubtabIcon: Radio,
        };
      case 'rekap':
        return {
          currentSubtabTitle: 'Rekap Jurnal & Absensi',
          currentSubtabIcon: BarChart2,
        };
      case 'supervisi':
        return {
          currentSubtabTitle: 'Supervisi Akademik',
          currentSubtabIcon: Award,
        };
      default:
        return {
          currentSubtabTitle: 'Ruang Pendidik',
          currentSubtabIcon: BookOpen,
        };
    }
  }, [activeSubTab, guruNama]);

  const teacherBeban = useMemo(() => {
    const list = Array.isArray(bebanGuruRes?.data)
      ? bebanGuruRes.data
      : Array.isArray(bebanGuruRes)
      ? bebanGuruRes
      : [];
    if (!list.length) return null;
    return list.find((b: any) =>
      (guruId && b.id === guruId) ||
      (guruNama && b.nama_guru?.toLowerCase().trim() === guruNama.toLowerCase().trim())
    );
  }, [bebanGuruRes, guruId, guruNama]);

  // Kalkulasi JP Mengajar Hari Ini
  const { totalJp, totalMinutes } = useMemo(() => {
    let jpCount = 0;
    let minutes = 0;

    timelineItems.forEach((item) => {
      const slots = (item.slot_selesai && item.slot_mulai) 
        ? (item.slot_selesai - item.slot_mulai + 1) 
        : 2;
      jpCount += slots;

      if (item.jam_mulai && item.jam_selesai) {
        const [hMulai, mMulai] = item.jam_mulai.split(':').map(Number);
        const [hSelesai, mSelesai] = item.jam_selesai.split(':').map(Number);
        const duration = (hSelesai * 60 + mSelesai) - (hMulai * 60 + mMulai);
        if (duration > 0) minutes += duration;
      }
    });

    return {
      totalJp: jpCount,
      totalMinutes: minutes > 0 ? minutes : jpCount * 45
    };
  }, [timelineItems]);

  // Active & Next KBM Session
  const activeKbm = useMemo(() => {
    return timelineItems.find((i) => i.isLive && !i.isFinished);
  }, [timelineItems]);

  const nextKbm = useMemo(() => {
    return timelineItems.find((i) => !i.isLive && !i.isFinished);
  }, [timelineItems]);

  const isAllFinished = useMemo(() => {
    return timelineItems.length > 0 && timelineItems.every((i) => i.isFinished);
  }, [timelineItems]);

  // Hutang Jurnal KBM (Sesi yang selesai tapi belum ada jurnal)
  const unfilledJournalsCount = useMemo(() => {
    return timelineItems.filter((i) => i.isFinished && !i.session?.jurnal_kbm).length;
  }, [timelineItems]);

  // Fallback handler jika modal dihandle langsung oleh komponen
  const handleOpenAttendance = useCallback((item: TimelineItem) => {
    if (onOpenAttendance) {
      onOpenAttendance(item.session || { id: item.id, kelas_nama: item.kelas_nama, kegiatan: item.kegiatan });
    } else {
      navigate('/attendance/ops?tab=sesi');
    }
  }, [onOpenAttendance, navigate]);

  const handleOpenJournal = useCallback((item: TimelineItem) => {
    if (onOpenJournal) {
      onOpenJournal(item);
    } else {
      navigate('/kurikulum/jurnal');
    }
  }, [onOpenJournal, navigate]);

  // Pintasan Aksi Operasional Guru (Shopee-Grade Headerless Quick Action Slider)
  const teacherQuickActions: HubActionItem[] = useMemo(() => [
    {
      id: 'classroom',
      label: 'Classroom',
      icon: BookOpen,
      iconColorClass: 'text-indigo-600 dark:text-indigo-400',
      onClick: () => handleSubTabChange('classroom'),
    },
    {
      id: 'jadwal',
      label: 'Jadwal Mengajar',
      icon: Calendar,
      iconColorClass: 'text-indigo-600 dark:text-indigo-400',
      onClick: () => handleSubTabChange('jadwal'),
    },
    {
      id: 'jurnal',
      label: 'Isi Jurnal KBM',
      icon: FileEdit,
      iconColorClass: unfilledJournalsCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400',
      badge: unfilledJournalsCount > 0 ? unfilledJournalsCount : undefined,
      onClick: () => {
        const targetSession = timelineItems.find((i: any) => !i.isFinished || !i.session?.jurnal_kbm) || timelineItems[0];
        if (targetSession) {
          handleOpenJournal(targetSession);
        } else {
          navigate('/kurikulum/jurnal');
        }
      },
    },
    {
      id: 'perangkat',
      label: 'Perangkat Ajar',
      icon: FileText,
      iconColorClass: 'text-teal-600 dark:text-teal-400',
      badge: rejectedPerangkatCount > 0 ? rejectedPerangkatCount : undefined,
      onClick: () => handleSubTabChange('perangkat'),
    },
    {
      id: 'nilai',
      label: 'Buku Nilai',
      icon: GraduationCap,
      iconColorClass: 'text-blue-600 dark:text-blue-400',
      onClick: () => handleSubTabChange('nilai'),
    },
    {
      id: 'remedial',
      label: 'Radar Remedial',
      icon: Radio,
      iconColorClass: 'text-rose-600 dark:text-rose-400',
      badge: remedialCount > 0 ? remedialCount : undefined,
      onClick: () => handleSubTabChange('remedial'),
    },
    {
      id: 'rekap',
      label: 'Rekap Mapel',
      icon: BarChart2,
      iconColorClass: 'text-indigo-600 dark:text-indigo-400',
      onClick: () => handleSubTabChange('rekap'),
    },
    {
      id: 'supervisi',
      label: 'Supervisi Saya',
      icon: ShieldCheck,
      iconColorClass: 'text-purple-600 dark:text-purple-400',
      onClick: () => handleSubTabChange('supervisi'),
    },
    {
      id: 'tugas',
      label: 'Tugas Saya',
      icon: CheckSquare,
      iconColorClass: 'text-amber-600 dark:text-amber-400',
      badge: (actionHubData.summary?.total || 0) > 0 ? actionHubData.summary?.total : undefined,
      onClick: () => handleSubTabChange('tugas'),
    },
    {
      id: 'pengawas_cbt',
      label: 'Pengawas CBT',
      icon: Eye,
      iconColorClass: 'text-emerald-600 dark:text-emerald-400',
      badge: pengawasCbtActiveCount > 0 ? pengawasCbtActiveCount : undefined,
      onClick: () => handleSubTabChange('pengawas_cbt'),
    },
    ...(isPengujiSidang ? [
      {
        id: 'sidang_guru',
        label: 'Sidang PKL',
        icon: Award,
        iconColorClass: 'text-amber-600 dark:text-amber-400',
        badge: pengujiSidangUnexaminedCount > 0 ? pengujiSidangUnexaminedCount : undefined,
        onClick: () => handleSubTabChange('sidang_guru'),
      }
    ] : []),
    ...(isMeetingScanAvailable ? [
      {
        id: 'sosialisasi_scan',
        label: 'Scan QR Rapat',
        icon: QrCode,
        iconColorClass: isMyAttendanceDone ? 'text-emerald-600 dark:text-emerald-400' : 'text-violet-600 dark:text-violet-400',
        badge: isMyAttendanceDone ? 'Hadir' : 'Wajib',
        onClick: () => setIsScanSosialisasiOpen(true),
      }
    ] : []),
    {
      id: 'denah_sekolah',
      label: 'Denah Sekolah',
      icon: MapPin,
      iconColorClass: 'text-teal-600 dark:text-teal-400',
      onClick: () => navigate('/dashboard?tab=informasi_umum&subtab=denah'),
    },
    {
      id: 'kotak_saran',
      label: 'Kotak Saran',
      icon: MessageCircle,
      iconColorClass: 'text-indigo-600 dark:text-indigo-400',
      onClick: () => navigate('/dashboard?tab=informasi_umum&subtab=kotak_saran'),
    },
    {
      id: 'leaderboard',
      label: 'Klasemen Guru',
      icon: Trophy,
      iconColorClass: 'text-amber-500 dark:text-amber-400',
      badge: myLeaderboardRank?.rank ? `#${myLeaderboardRank.rank}` : undefined,
      onClick: () => setIsLeaderboardModalOpen(true),
    },
  ], [
    unfilledJournalsCount,
    timelineItems,
    handleOpenJournal,
    navigate,
    rejectedPerangkatCount,
    remedialCount,
    actionHubData.summary?.total,
    isPengawasCbt,
    pengawasCbtActiveCount,
    isPengujiSidang,
    pengujiSidangUnexaminedCount,
    isMeetingScanAvailable,
    isGlobalRapatActive,
    isMyAttendanceDone,
    handleSubTabChange,
    myLeaderboardRank,
  ]);

  // ── Navigasi Subtab Standar Universal Mobile Subtab Sidebar (Shopee-Grade Drawer) ──
  const navTabs: UniversalSubtabItem[] = useMemo(() => [
    {
      id: 'agenda',
      label: 'Ringkasan',
      shortLabel: 'Ringkasan',
      icon: LayoutDashboard,
      badge: unfilledJournalsCount > 0 ? unfilledJournalsCount : undefined,
      badgeColor: 'bg-amber-500 text-white',
      category: 'pembelajaran',
    },
    {
      id: 'classroom',
      label: 'Classroom',
      shortLabel: 'Classroom',
      icon: BookOpen,
      category: 'pembelajaran',
    },
    {
      id: 'jadwal',
      label: 'Jadwal Mengajar',
      shortLabel: 'Jadwal',
      icon: Calendar,
      category: 'pembelajaran',
    },
    {
      id: 'tugas',
      label: 'Tugas',
      shortLabel: 'Tugas',
      icon: CheckSquare,
      badge: (actionHubData.summary?.total || 0) > 0 ? actionHubData.summary?.total : undefined,
      badgeColor: (actionHubData.summary?.critical || 0) > 0 ? 'bg-rose-500 text-white' : 'bg-indigo-500 text-white',
      category: 'pembelajaran',
    },
    {
      id: 'perangkat',
      label: 'Perangkat',
      shortLabel: 'Perangkat',
      icon: FileText,
      badge: rejectedPerangkatCount > 0 ? rejectedPerangkatCount : undefined,
      badgeColor: 'bg-rose-500 text-white',
      category: 'pembelajaran',
    },
    {
      id: 'cbt',
      label: 'CBT',
      shortLabel: 'CBT',
      icon: Laptop,
      category: 'pembelajaran',
    },
    {
      id: 'pengawas_cbt',
      label: 'Pengawas',
      shortLabel: 'Pengawas',
      icon: Eye,
      badge: pengawasCbtActiveCount > 0 ? pengawasCbtActiveCount : undefined,
      badgeColor: 'bg-emerald-500 text-white',
      category: 'pembelajaran',
    },
    {
      id: 'nilai',
      label: 'Nilai',
      shortLabel: 'Nilai',
      icon: GraduationCap,
      category: 'evaluasi',
    },
    {
      id: 'remedial',
      label: 'Remedial',
      shortLabel: 'Remedial',
      icon: Radio,
      badge: remedialCount > 0 ? remedialCount : undefined,
      badgeColor: 'bg-rose-500 text-white',
      category: 'evaluasi',
    },
    {
      id: 'rekap',
      label: 'Rekap',
      shortLabel: 'Rekap',
      icon: BarChart2,
      category: 'evaluasi',
    },
    {
      id: 'supervisi',
      label: 'Supervisi',
      shortLabel: 'Supervisi',
      icon: ShieldCheck,
      category: 'evaluasi',
    },
    ...(isPengujiSidang ? [
      {
        id: 'sidang_guru',
        label: 'Sidang',
        shortLabel: 'Sidang',
        icon: Award,
        badge: pengujiSidangUnexaminedCount > 0 ? pengujiSidangUnexaminedCount : undefined,
        badgeColor: 'bg-amber-500 text-white',
        category: 'evaluasi',
      }
    ] : []),
  ], [
    unfilledJournalsCount,
    actionHubData.summary?.total,
    actionHubData.summary?.critical,
    rejectedPerangkatCount,
    isPengawasCbt,
    pengawasCbtActiveCount,
    remedialCount,
    isPengujiSidang,
    pengujiSidangUnexaminedCount,
  ]);

  const navCategories = useMemo(() => [
    { id: 'pembelajaran', label: 'Operasional KBM' },
    { id: 'evaluasi', label: 'Penilaian & Supervisi' },
  ], []);

  return (
    <motion.div
      key="tab-ringkasan-kbm-integrated"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.15 }}
      className="max-w-full"
    >
      {/* ────────────────────────────────────────────────────────────────── */}
      {/* 2-COLUMN LAYOUT ALA KAPROG / KURIKULUM (Left Sidebar + Right Main)  */}
      {/* ────────────────────────────────────────────────────────────────── */}
      {isActualTeachingStaff ? (
        <div className="w-full max-w-full min-w-0">

          {/* ── 1. UNIVERSAL ECOSYSTEM TOPBAR (Standar Industri Absenta: Ruang Pendidik) ── */}
          <UniversalEcosystemTopbar
            ecosystem="portal"
            title={currentSubtabTitle}
            icon={currentSubtabIcon}
            hideBack={activeSubTab === 'agenda'}
            onBack={() => handleSubTabChange('agenda')}
            className="lg:hidden"
          />

          {/* 2. Desktop 2-Column Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-5 items-start">
            {/* Kolom Kiri: Sidebar Sub-Menu Guru (Desktop sticky, tersembunyi di mobile) */}
            <aside className="hidden lg:block self-start space-y-3 pb-12">
              <TeacherSidebarNav
                activeSubTab={activeSubTab}
                onChangeSubTab={handleSubTabChange}
                guruNama={guruNama}
                perangkatRejectedCount={rejectedPerangkatCount}
                unfilledJournalsCount={unfilledJournalsCount}
                actionHubTotalCount={actionHubData.summary?.total || 0}
                actionHubCriticalCount={actionHubData.summary?.critical || 0}
                remedialAlertCount={remedialCount}
                totalJp={totalJp}
                currentBebanJp={teacherBeban?.total_calculated_jp ?? teacherBeban?.current_jp ?? 0}
                targetBebanJp={teacherBeban?.max_jp ?? 24}
                isPengujiSidang={isPengujiSidang}
                pengujiSidangUnexaminedCount={pengujiSidangUnexaminedCount}
                isPengawasCbt={isPengawasCbt}
                pengawasCbtActiveCount={pengawasCbtActiveCount}
              />
            </aside>

          {/* Kolom Kanan: Main Content Canvas */}
          <main className="min-w-0 space-y-4">
            {/* Desktop Subtab Header (Ketika guru membuka subtab non-agenda di Desktop) */}
            {activeSubTab !== 'agenda' && (
              <div className="hidden lg:flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleSubTabChange('agenda')}
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-all cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
                    title="Kembali ke Beranda Pendidik"
                  >
                    <ArrowLeft size={16} />
                    <span>Kembali</span>
                  </button>
                  <div className="h-6 w-px bg-slate-200 dark:bg-slate-700" />
                  <div>
                    <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider block">
                      Ruang Pendidik • Sub-Modul
                    </span>
                    <h1 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">
                      {currentSubtabTitle}
                    </h1>
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB 1: RINGKASAN & BERANDA PENDIDIK */}
            {activeSubTab === 'agenda' && (
              <div className="space-y-3 sm:space-y-4">
                {/* Daily Status Strip */}
                {/* Biodata Ringkas Guru, Jabatan Sekolah & Peringkat Klasemen (Khusus Mobile, Desktop di Hero) */}
                <HubCard className="md:hidden" bodyClassName="p-3 sm:p-4">
                  <div className="flex items-stretch gap-3 sm:gap-4">
                    <PersonPhoto
                      name={displayName}
                      foto={rawPhoto || (user?.guru_profile as any)?.foto || (myLeaderboardRank?.data as any)?.foto}
                      variant="portrait"
                      size="sm"
                      badgeLabel="Guru"
                    />
                    <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                            {displayName}
                          </h2>
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {((teacherBeban as any)?.nip || (user?.guru_profile as any)?.nip || (myLeaderboardRank?.data as any)?.nip)
                              ? `NIP. ${(teacherBeban as any)?.nip || (user?.guru_profile as any)?.nip || (myLeaderboardRank?.data as any)?.nip}`
                              : 'Pendidik'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsLeaderboardModalOpen(true)}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 text-[11px] font-black hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer"
                          title="Lihat Klasemen Kinerja Guru"
                        >
                          <Trophy size={12} className="text-amber-500 shrink-0" />
                          <span>
                            {myLeaderboardRank?.rank ? `#${myLeaderboardRank.rank}` : '#-'}
                          </span>
                          <span className="font-mono opacity-80">
                            ({myLeaderboardRank?.points ?? 0} Pts)
                          </span>
                        </button>
                      </div>

                      {/* Posisi Jabatan di Sekolah */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Briefcase size={12} className="text-indigo-500 shrink-0" />
                        {(() => {
                          const posLabels: string[] = [];
                          const rawPos = (teacherBeban as any)?.positions;
                          if (Array.isArray(rawPos)) {
                            rawPos.forEach((p: any) => {
                              const lbl = p?.nama_jabatan || p?.name || p?.position_name || p?.code;
                              if (lbl && !posLabels.includes(lbl)) posLabels.push(lbl);
                            });
                          }
                          if (isKaprog && !posLabels.some((l) => l.toLowerCase().includes('kaprog'))) {
                            posLabels.push(`Kaprog${kaprogJurusan ? ` ${kaprogJurusan}` : ''}`);
                          }
                          if (waliKelasNama && !posLabels.some((l) => l.toLowerCase().includes('wali'))) {
                            posLabels.push(`Wali Kelas ${waliKelasNama}`);
                          }
                          if (isPembimbingPkl && !posLabels.some((l) => l.toLowerCase().includes('pkl'))) {
                            posLabels.push('Pembimbing PKL');
                          }
                          if (posLabels.length === 0) {
                            posLabels.push((user?.guru_profile as any)?.jabatan || 'Guru Mata Pelajaran');
                          }
                          return posLabels.map((lbl, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70"
                            >
                              {lbl}
                            </span>
                          ));
                        })()}
                      </div>
                    </div>
                  </div>
                </HubCard>

                {/* 🌍 Global School Phase Strip (Mode Ringkas untuk Beranda Pendidik) */}
                <GlobalSchoolPhaseBanner compact={true} />

                {/* Status Kesiapan / Bebas Tugas Bank Soal CBT Guru (Saat Event CBT Aktif) */}
                <TeacherCbtDutyCard
                  guruId={effectiveGuruId}
                  variant="compact"
                  onNavigateToCbt={() => handleSubTabChange('cbt')}
                />

                {/* Pintasan Aksi Operasional Guru (Khusus Mobile/Tablet — Desktop sudah punya Sidebar Kiri) */}
                <HubCard className="lg:hidden" bodyClassName="py-2.5 sm:py-3 px-2 sm:px-3">
                  <HubActionGrid items={teacherQuickActions} variant="slider" />
                </HubCard>

                {/* Direct KBM Execution Feed (Sesi Mengajar Langsung di Layar) */}
                <DirectKbmFeed
                  timelineItems={timelineItems}
                  operationalPeriods={operationalPeriods}
                  guruId={guruId}
                  guruNama={guruNama}
                  onOpenAttendance={handleOpenAttendance}
                  onOpenJournal={handleOpenJournal}
                />

                {/* Zona 2 & 3: Fokus Fase Aktif + Panel Analitik Terpadu (Beban Mengajar vs Klasemen) */}
                <div className="space-y-3 sm:space-y-4">
                  <TeacherDynamicPhaseCanvas
                    guruId={effectiveGuruId}
                    guruNama={guruNama}
                    unfilledJournalsCount={unfilledJournalsCount}
                    remedialCount={remedialCount}
                    rejectedPerangkatCount={rejectedPerangkatCount}
                    pengawasCbtActiveCount={pengawasCbtActiveCount}
                    isWaliKelas={isWaliKelas}
                    waliKelasNama={waliKelasNama}
                    onSelectSubtab={(subtab) => handleSubTabChange(subtab as any)}
                    onOpenRekapFilter={(targetKelasId, targetMapelId) => {
                      setRekapFilterTarget({
                        kelasId: targetKelasId,
                        mapelId: targetMapelId,
                        nonce: Date.now(),
                      });
                      handleSubTabChange('rekap');
                    }}
                  />

                  {/* Zona 3: Segmented Secondary Analytics Panel (1-Tab Active = Klasemen atau Beban/Presensi) */}
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => setOverviewAnalyticsTab('klasemen')}
                        className={cn(
                          'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer',
                          overviewAnalyticsTab === 'klasemen'
                            ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        )}
                      >
                        <Trophy size={13} className="shrink-0" />
                        <span>Klasemen</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOverviewAnalyticsTab('beban')}
                        className={cn(
                          'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer',
                          overviewAnalyticsTab === 'beban'
                            ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        )}
                      >
                        <Award size={13} className="shrink-0" />
                        <span>Beban &amp; Presensi</span>
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {teacherBeban?.total_calculated_jp ?? teacherBeban?.current_jp ?? 0} JP
                        </span>
                      </button>
                    </div>

                    {overviewAnalyticsTab === 'beban' ? (
                      <BebanMengajarWidget
                        currentJp={teacherBeban?.total_calculated_jp ?? teacherBeban?.current_jp ?? 0}
                        kbmJp={teacherBeban?.current_jp ?? 0}
                        ekuivalenJp={teacherBeban?.ekuivalen_position_jp ?? 0}
                        targetJp={teacherBeban?.max_jp ?? 24}
                        teacherName={guruNama}
                        positions={teacherBeban?.positions || []}
                        hadirBulanIni={rekapStats.HADIR || 0}
                        terlambatBulanIni={rekapStats.TERLAMBAT || 0}
                        dinasLuarBulanIni={rekapStats.DISPEN || 0}
                        izinBulanIni={(rekapStats.IZIN || 0) + (rekapStats.SAKIT || 0)}
                        isLoading={loadingBeban || loadingRekap}
                        onOpenAjukanIzin={() => setShowIzinModal(true)}
                      />
                    ) : activeLeaderboardView === 'nilai_backfill' ? (
                      <TeacherInputProgressLeaderboardWidget
                        currentGuruId={effectiveGuruId || guruId}
                        currentUserName={guruNama || user?.full_name || (user as any)?.name}
                        onNavigateInputNilai={() => handleSubTabChange('nilai')}
                        onNavigateBackfill={() => handleSubTabChange('rekap')}
                        hideQuickCtas={true}
                        onSwitchToKbm={() => setManualLeaderboardView('kbm')}
                      />
                    ) : (
                      <TeacherLeaderboardWidget
                        leaderboard={leaderboardList}
                        isLoading={loadingLeaderboard}
                        currentUserId={user?.id}
                        currentGuruId={guruId}
                        currentUserName={guruNama || user?.full_name || (user as any)?.name}
                        onOpenLeaderboard={() => setIsLeaderboardModalOpen(true)}
                        onSwitchToNilaiBackfill={() => setManualLeaderboardView('nilai_backfill')}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB JADWAL MENGAJAR (Matriks Jadwal Pelajaran Mingguan & Beban Mengajar Khusus Guru) */}
            {activeSubTab === 'jadwal' && (
              <div className="space-y-4">
                <StaffWeeklyScheduleWidget
                  guruId={guruId}
                  guruNama={guruNama}
                />

                <BebanMengajarWidget
                  currentJp={teacherBeban?.total_calculated_jp ?? teacherBeban?.current_jp ?? 0}
                  kbmJp={teacherBeban?.current_jp ?? 0}
                  ekuivalenJp={teacherBeban?.ekuivalen_position_jp ?? 0}
                  targetJp={teacherBeban?.max_jp ?? 24}
                  teacherName={guruNama}
                  positions={teacherBeban?.positions || []}
                  hadirBulanIni={rekapStats.HADIR || 0}
                  terlambatBulanIni={rekapStats.TERLAMBAT || 0}
                  dinasLuarBulanIni={rekapStats.DISPEN || 0}
                  izinBulanIni={(rekapStats.IZIN || 0) + (rekapStats.SAKIT || 0)}
                  isLoading={loadingBeban || loadingRekap}
                  onOpenAjukanIzin={() => setShowIzinModal(true)}
                />
              </div>
            )}

            {/* SUB-TAB TUGAS SAYA (Action Hub Full View: Langsung Menampilkan Bento Grid Tanpa Redudansi Judul) */}
            {activeSubTab === 'tugas' && (
              <div className="space-y-4">
                <TeacherActionHubWidget
                  hideHeader={true}
                  actions={actionHubData.actions || []}
                  summary={actionHubData.summary || { total: 0, critical: 0, today: 0, upcoming: 0 }}
                  isLoading={loadingActionHub}
                  onOpenJournal={handleOpenJournal}
                  onOpenSesiAttendance={onOpenAttendance}
                  onNavigateTab={onNavigateTab}
                />
              </div>
            )}

            {/* SUB-TAB 2: PERANGKAT AJAR SAYA (Universal Role-Ready View In-Place) */}
            {activeSubTab === 'perangkat' && (
              <Suspense
                fallback={
                  <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center gap-3">
                    <Loader className="animate-spin text-emerald-600" size={32} />
                    <p className="text-xs text-slate-500 font-semibold">Memuat Meja Perangkat Ajar...</p>
                  </div>
                }
              >
                <PerangkatAjarView guruId={effectiveGuruId} hideLayout={true} roleContext="GURU" />
              </Suspense>
            )}

            {/* SUB-TAB CBT: FOKUS GURU MEMBUAT BANK SOAL, MENYUSUN BUTIR SOAL, & AKTIVASI SESI UJIAN */}
            {activeSubTab === 'cbt' && (
              <div className="space-y-4">
                {/* 2-Pill Modern Switcher: Bank Soal Saya vs Sesi Ujian Kelas Binaan */}
                <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-2xl w-fit border border-slate-200/60 dark:border-slate-700/60 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setTeacherCbtMode('bank')}
                    className={cn(
                      'px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer',
                      teacherCbtMode === 'bank'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    )}
                  >
                    <BookOpen size={14} />
                    <span>Bank Soal Saya</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTeacherCbtMode('sesi')}
                    className={cn(
                      'px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer',
                      teacherCbtMode === 'sesi'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    )}
                  >
                    <Rocket size={14} />
                    <span>Sesi Ujian Kelas Binaan</span>
                  </button>
                </div>

                {teacherCbtMode === 'bank' ? (
                  <Suspense
                    fallback={
                      <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center gap-3">
                        <Loader className="animate-spin text-indigo-600" size={32} />
                        <p className="text-xs text-slate-500 font-semibold">Memuat Bank Soal Guru...</p>
                      </div>
                    }
                  >
                    <CbtBankSoalView
                      guruId={effectiveGuruId}
                      hideLayout={true}
                      roleContext="GURU"
                      onScheduleSuccess={() => setTeacherCbtMode('sesi')}
                    />
                  </Suspense>
                ) : (
                  <Suspense
                    fallback={
                      <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center gap-3">
                        <Loader className="animate-spin text-indigo-600" size={32} />
                        <p className="text-xs text-slate-500 font-semibold">Memuat Sesi Ujian Kelas Binaan...</p>
                      </div>
                    }
                  >
                    <CbtJadwalView
                      guruId={effectiveGuruId}
                      hideLayout={true}
                    />
                  </Suspense>
                )}
              </div>
            )}

            {/* SUB-TAB 3: BUKU NILAI & ASESMEN SISWA */}
            {activeSubTab === 'nilai' && (
              <Suspense
                fallback={
                  <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center gap-3">
                    <Loader className="animate-spin text-indigo-600" size={32} />
                    <p className="text-xs text-slate-500 font-semibold">Memuat Buku Nilai &amp; Asesmen...</p>
                  </div>
                }
              >
                <TeacherBukuNilaiSubTab guruId={effectiveGuruId} guruNama={guruNama} />
              </Suspense>
            )}

            {/* SUB-TAB 4: RADAR REMEDIAL SISWA (EARLY DETECTION HUB) */}
            {activeSubTab === 'remedial' && (
              <Suspense
                fallback={
                  <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center gap-3">
                    <Loader className="animate-spin text-rose-600" size={32} />
                    <p className="text-xs text-slate-500 font-semibold">Memuat Radar Remedial Siswa...</p>
                  </div>
                }
              >
                <TeacherRadarRemedialSubTab guruId={effectiveGuruId} />
              </Suspense>
            )}

            {/* SUB-TAB 4: REKAPITULASI PRESENSI MAPEL */}
            {activeSubTab === 'rekap' && (
              <Suspense
                fallback={
                  <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center gap-3">
                    <Loader className="animate-spin text-indigo-600" size={32} />
                    <p className="text-xs text-slate-500 font-semibold">Memuat Rekapitulasi Mapel...</p>
                  </div>
                }
              >
                <StaffRekapMapelTab
                  user={user}
                  initialKelasId={rekapFilterTarget?.kelasId}
                  initialMapelId={rekapFilterTarget?.mapelId}
                  filterNonce={rekapFilterTarget?.nonce}
                />
              </Suspense>
            )}

            {/* SUB-TAB 5: SUPERVISI AKADEMIK SAYA */}
            {activeSubTab === 'supervisi' && (
              <Suspense
                fallback={
                  <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center gap-3">
                    <Loader className="animate-spin text-amber-600" size={32} />
                    <p className="text-xs text-slate-500 font-semibold">Memuat Catatan Supervisi Akademik...</p>
                  </div>
                }
              >
                <SupervisiAkademikView guruId={effectiveGuruId} hideLayout={true} readOnly={true} roleContext="GURU" />
              </Suspense>
            )}

            {/* SUB-TAB 6A: MEJA PENGAWAS & PROKTOR UJIAN CBT (ADAPTIF: PRA-UJIAN & MEJA MONITORING) */}
            {activeSubTab === 'pengawas_cbt' && (
              <Suspense
                fallback={
                  <div className="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center gap-3">
                    <Loader className="animate-spin text-emerald-600" size={32} />
                    <p className="text-xs text-slate-500 font-semibold">Memuat Layar Pengawas CBT...</p>
                  </div>
                }
              >
                <CbtPengawasTeacherView
                  guruId={effectiveGuruId}
                  guruNama={guruNama}
                  eventName={eventName}
                  initialJadwalId={selectedPengawasJadwalId}
                  myPengawasData={myPengawasCbtData}
                  isLoading={isPengawasCbtLoading}
                  onRefresh={refetchPengawasCbt}
                />
              </Suspense>
            )}

            {/* SUB-TAB CLASSROOM: RUANG KELAS DIGITAL GURU */}
            {activeSubTab === 'classroom' && (
              <Suspense
                fallback={
                  <div className="h-64 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
                }
              >
                <ClassroomHubView
                  guruId={effectiveGuruId}
                  hideLayout={true}
                  onNavigateCbt={() => handleSubTabChange('cbt')}
                />
              </Suspense>
            )}

            {/* SUB-TAB 6B: MEJA PENGUJI SIDANG PKL (ADAPTIF - HANYA MUNCUL JIKA TERPLOTING) */}
            {activeSubTab === 'sidang_guru' && isPengujiSidang && (
              <div className="space-y-4">
                <div className="p-3.5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-800/70 rounded-2xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold shadow-xs shrink-0 relative">
                      <GraduationCap size={20} />
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-200 animate-ping absolute -top-0.5 -right-0.5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-amber-950 dark:text-amber-100 flex items-center gap-2">
                        <span>Meja Penguji Sidang PKL</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-500 text-white animate-pulse">
                          TIM PENGUJI
                        </span>
                      </h4>
                      <p className="text-xs text-amber-900/80 dark:text-amber-200/80">
                        Menampilkan {mySidangData?.length ?? 0} siswa PKL yang diploting kepada Anda untuk dinilai sidang &amp; laporannya.
                      </p>
                    </div>
                  </div>
                  {pengujiSidangUnexaminedCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-900/60 shrink-0">
                      {pengujiSidangUnexaminedCount} Siswa Belum Dinilai
                    </span>
                  )}
                </div>

                <Suspense
                  fallback={
                    <div className="p-12 text-center text-xs text-slate-400">
                      <div className="animate-spin w-8 h-8 mx-auto text-indigo-600 mb-2 border-2 border-current border-t-transparent rounded-full" />
                      Memuat lembar penilaian sidang PKL...
                    </div>
                  }
                >
                  <NilaiPklView
                    initialTab="sidang"
                    pengujiGuruId={effectiveGuruId}
                    isPengujiOnly={true}
                    hideScopeBanner={true}
                    hideHeaderStats={true}
                    hideCetakRapor={true}
                    hideLocalFilters={true}
                    className="w-full"
                  />
                </Suspense>
              </div>
            )}
          </main>
        </div>
      </div>
    ) : (isPureGerbang || hasGerbangDuty) ? (
        /* TERMINAL SCANNER (Khusus Staf Satpam / Gerbang Non-Guru) */
        <div className="space-y-4">
          <Suspense
            fallback={
              <div className="p-12 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col items-center justify-center gap-3">
                <Loader className="animate-spin text-rose-600" size={36} />
              </div>
            }
          >
            <GateInputModule />
          </Suspense>
        </div>
      ) : (
        /* BERANDA PEGAWAI HARIAN — PTK TENAGA KEPENDIDIKAN (TU / STAF NON-MENGAJAR) */
        <div className="space-y-4">
          {/* Fase Sekolah Ringkas */}
          <GlobalSchoolPhaseBanner compact={true} />

          {/* 1. Header Sambutan & Ringkasan Kehadiran Pribadi Bulan Ini */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold mb-2">
                  <Sparkles size={12} />
                  <span>Beranda Tenaga Kependidikan</span>
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white truncate">
                  Selamat Datang, {guruNama || user?.full_name || 'Staf'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                  {assignedRoleTabs.length > 0 ? (
                    <>
                      Anda bertugas pada unit kerja{' '}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {assignedRoleTabs.map((rt) => rt.label).join(', ')}
                      </span>
                      . Pantau kehadiran harian, buka ruang kerja jabatan, dan selesaikan tugas kedinasan Anda di sini.
                    </>
                  ) : (
                    'Pantau status kehadiran harian, tugas kedinasan, dan akses layanan kepegawaian sekolah Anda di sini.'
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {isMeetingScanAvailable && (
                  <button
                    type="button"
                    onClick={() => setIsScanSosialisasiOpen(true)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-2xs',
                      isMyAttendanceDone
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-violet-600 hover:bg-violet-700 text-white'
                    )}
                  >
                    <QrCode size={14} />
                    <span>{isMyAttendanceDone ? 'Hadir Rapat' : 'Scan QR Rapat'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowIzinModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                >
                  <FileEdit size={14} className="text-amber-600" />
                  <span>Ajukan Izin / Cuti</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('profil')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                >
                  <Users size={14} />
                  <span>Profil &amp; Berkas</span>
                </button>
              </div>
            </div>

            {/* KPI Kehadiran Pribadi Bulan Ini */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/50">
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 block">
                  Hadir Bulan Ini
                </span>
                <span className="text-lg font-black text-emerald-800 dark:text-emerald-200 tabular-nums">
                  {loadingRekap ? '…' : rekapStats.HADIR || 0}
                  <span className="text-[11px] font-semibold ml-1 opacity-75">hari</span>
                </span>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/50">
                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 block">
                  Terlambat
                </span>
                <span className="text-lg font-black text-amber-800 dark:text-amber-200 tabular-nums">
                  {loadingRekap ? '…' : rekapStats.TERLAMBAT || 0}
                  <span className="text-[11px] font-semibold ml-1 opacity-75">hari</span>
                </span>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/60 dark:border-sky-800/50">
                <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 block">
                  Dinas Luar
                </span>
                <span className="text-lg font-black text-sky-800 dark:text-sky-200 tabular-nums">
                  {loadingRekap ? '…' : rekapStats.DISPEN || 0}
                  <span className="text-[11px] font-semibold ml-1 opacity-75">hari</span>
                </span>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-800/50">
                <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 block">
                  Izin / Sakit
                </span>
                <span className="text-lg font-black text-rose-800 dark:text-rose-200 tabular-nums">
                  {loadingRekap ? '…' : (rekapStats.IZIN || 0) + (rekapStats.SAKIT || 0)}
                  <span className="text-[11px] font-semibold ml-1 opacity-75">hari</span>
                </span>
              </div>
            </div>
          </div>

          {/* 2. Kartu Ruang Kerja & Penugasan Unit Struktural Aktif */}
          {assignedRoleTabs.length > 0 && (
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Briefcase size={16} className="text-indigo-600 dark:text-indigo-400" />
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Ruang Kerja &amp; Penugasan Saya
                  </h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {assignedRoleTabs.length} Unit Aktif
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {assignedRoleTabs.map((rt) => {
                  const RoleIcon = rt.icon || Briefcase;
                  return (
                    <button
                      key={rt.id}
                      type="button"
                      onClick={() => onNavigateTab(rt.id)}
                      className="group p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all text-left flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center shrink-0 text-indigo-600 dark:text-indigo-400 group-hover:scale-105 transition-transform shadow-2xs">
                          <RoleIcon size={18} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {rt.label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {rt.fullLabel || `Buka ruang kerja ${rt.label}`}
                          </div>
                        </div>
                      </div>
                      <ArrowRight
                        size={16}
                        className="text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:translate-x-0.5 transition-all shrink-0"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Pintasan Layanan Pegawai */}
          <HubCard bodyClassName="py-2.5 sm:py-3 px-2 sm:px-3">
            <HubActionGrid
              variant="slider"
              items={[
                {
                  id: 'tendik-info',
                  label: 'Informasi',
                  icon: LayoutDashboard,
                  iconColorClass: 'text-indigo-600 dark:text-indigo-400',
                  onClick: () => onNavigateTab('informasi_umum'),
                },
                {
                  id: 'tendik-denah',
                  label: 'Denah Sekolah',
                  icon: MapPin,
                  iconColorClass: 'text-teal-600 dark:text-teal-400',
                  onClick: () => navigate('/dashboard?tab=informasi_umum&subtab=denah'),
                },
                {
                  id: 'tendik-saran',
                  label: 'Kotak Saran',
                  icon: MessageCircle,
                  iconColorClass: 'text-sky-600 dark:text-sky-400',
                  onClick: () => navigate('/dashboard?tab=informasi_umum&subtab=kotak_saran'),
                },
                {
                  id: 'tendik-koperasi',
                  label: 'Koperasi Saya',
                  icon: Wallet,
                  iconColorClass: 'text-emerald-600 dark:text-emerald-400',
                  onClick: () => onNavigateTab('koperasi'),
                },
                {
                  id: 'tendik-izin',
                  label: 'Ajukan Izin',
                  icon: FileEdit,
                  iconColorClass: 'text-amber-600 dark:text-amber-400',
                  onClick: () => setShowIzinModal(true),
                },
                {
                  id: 'tendik-profil',
                  label: 'Profil & Berkas',
                  icon: Users,
                  iconColorClass: 'text-violet-600 dark:text-violet-400',
                  onClick: () => onNavigateTab('profil'),
                },
              ]}
            />
          </HubCard>

          {/* 4. Daftar Tugas & Disposisi */}
          <TeacherActionHubWidget
            summary={actionHubData.summary}
            actions={actionHubData.actions}
            isLoading={false}
            onOpenJournal={handleOpenJournal}
            onOpenSesiAttendance={onOpenAttendance}
            onNavigateTab={onNavigateTab}
          />
        </div>
      )}

      {/* Modal Pengarahan Menuju Meja Pengawas CBT saat Sesi Live Aktif */}
      {showPengawasDispatchModal && (
        <Suspense fallback={null}>
          <CbtPengawasDispatchModal
            isOpen={showPengawasDispatchModal}
            onClose={() => setShowPengawasDispatchModal(false)}
            liveSchedules={livePengawasSchedules}
            guruNama={guruNama || displayName}
            eventId={activeEvent?.id}
            eventName={eventName}
            onEnterMejaPengawas={handleEnterMejaPengawas}
          />
        </Suspense>
      )}

      {/* Modal Pengajuan Izin Mandiri Guru */}
      {showIzinModal && (
        <Suspense fallback={null}>
          <PengajuanIzinGuruModal
            isOpen={showIzinModal}
            onClose={() => setShowIzinModal(false)}
          />
        </Suspense>
      )}

      {/* Modal Scanner QR Presensi Rapat & Sosialisasi Mandiri Guru */}
      {isScanSosialisasiOpen && (
        <Suspense fallback={null}>
          <TeacherSosialisasiScanModal
            isOpen={isScanSosialisasiOpen}
            onClose={() => setIsScanSosialisasiOpen(false)}
            guruId={effectiveGuruId}
            guruNama={displayName}
            guruNip={(user?.guru_profile as any)?.nip || (user as any)?.nip}
            tenantId={tenantId}
            activeSession={effectiveRapatSession}
            isAlreadyAttended={isMyAttendanceDone}
            waktuHadir={myAttendanceItem?.waktu_hadir}
            onSuccess={() => {
              refetchActiveRapat();
              refetchSosialisasi();
            }}
          />
        </Suspense>
      )}

      {/* Modal Klasemen Kedisiplinan & Kinerja Guru Lengkap */}
      {isLeaderboardModalOpen && (
        <Suspense fallback={null}>
          <TeacherAttendanceLeaderboardModal
            isOpen={isLeaderboardModalOpen}
            onClose={() => setIsLeaderboardModalOpen(false)}
            teacherLeaderboard={leaderboardList}
            currentUserId={user?.id || guruId}
            currentUserName={guruNama || displayName}
          />
        </Suspense>
      )}
    </motion.div>
  );
});

StaffBerandaTab.displayName = 'StaffBerandaTab';
