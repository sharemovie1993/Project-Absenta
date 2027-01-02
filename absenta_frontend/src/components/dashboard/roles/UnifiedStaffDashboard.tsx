import React, { useMemo, useState, useEffect, Suspense } from 'react';
import { cn } from '../../../lib/utils';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { EcosystemProvider, resolveEcosystemFromTab } from '@/context/EcosystemContext';
import { getEcosystemTokens } from '@/config/bottomNavEcosystems.config';
import { useAuthStore } from '../../../store/authStore';
import { useCapabilities } from '../../../hooks/useCapabilities';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { sendGuruAppTelemetryPing } from '@/services/appTelemetryService';

import { useSessionWindowAlert } from '../../../hooks/attendance/useSessionWindowAlert';
import { 
  User, 
  BookOpen, 
  Users,
  Activity,
  Calendar,
  AlertTriangle,
  ShieldAlert,
  Mail,
  FileText,
  Wallet,
  Package,
  GraduationCap,
  CheckCircle2,
  ShieldCheck,
  Clock,
  TrendingUp,
  ChevronRight,
  ChevronLeft,
  RefreshCw,
  Edit3,
  Key,
  Check,
  ArrowRight,
  Sparkles,
  Award,
  LayoutList,
  Fingerprint,
  MessageCircle,
  Building,
  Briefcase,
  UserCheck,
  ClipboardList,
  ClipboardCheck,
  ShoppingCart,
  ShoppingBag,
  HeartHandshake,
  X,
  QrCode,
  MapPin,
  Flag,
  Zap,
  CheckSquare,
  Wrench,
  Compass,
  Medal,
  Moon,
  Leaf,
  Globe
} from 'lucide-react';

// Components
import { type QuickAction } from '../shared/QuickActionGrid';
const Modal = React.lazy(() => import('../../ui/Modal'));
import Badge from '../../ui/Badge';
import Button from '../../ui/Button';
import { Loader } from '../../ui/Loader';
import { StaffPortalAppLauncher } from '../portal/StaffPortalAppLauncher';
import { resolveSmartDashboardMode } from '../../../helpers/dashboardModeHelper';
import { useWaliKelasOptions } from '../../../hooks/useWaliKelasOptions';
import { usePiketIzinKeluarOptions } from '../../../hooks/usePiketIzinKeluarOptions';
import { useNavStore } from '../../../store/navStore';
import { useMobileSubtabSidebarStore } from './common/subtabSidebarStore';
import { useGuruMe } from '../../../hooks/useGuruMe';
import { normalizeTeacherIdentity } from '../../../utils/academic/academicIdentityNormalizer';

// Lazy-Loaded Heavy Modals (Zero Network Leak on Initial Load)
const JurnalKbmModal = React.lazy(() => import('../../kurikulum/JurnalKbmModal').then(m => ({ default: m.JurnalKbmModal })));
const SesiAttendanceList = React.lazy(() => import('../../attendance/sesi/SesiAttendanceList').then(m => ({ default: m.SesiAttendanceList })));

// Staff Dashboard Modular Tabs (Code-Split via React.lazy)
const StaffBerandaTab = React.lazy(() => import('../staff/tabs/StaffBerandaTab').then(m => ({ default: m.StaffBerandaTab })));
const StaffKbmAbsenTab = React.lazy(() => import('../staff/tabs/StaffKbmAbsenTab').then(m => ({ default: m.StaffKbmAbsenTab })));
const StaffActionHubTab = React.lazy(() => import('../staff/tabs/StaffActionHubTab').then(m => ({ default: m.StaffActionHubTab })));
const StaffRekapMapelTab = React.lazy(() => import('../staff/tabs/StaffRekapMapelTab').then(m => ({ default: m.StaffRekapMapelTab })));
// Wali Kelas Dashboard — clean modular design (replaces legacy StaffWaliKelasTab)
const WaliKelasDashboard = React.lazy(() => import('./WaliKelasDashboard').then(m => ({ default: m.WaliKelasDashboard })));
const StaffPiketOperasionalTab = React.lazy(() => import('../staff/tabs/StaffPiketOperasionalTab').then(m => ({ default: m.StaffPiketOperasionalTab })));
const StaffProfilGuruTab = React.lazy(() => import('../staff/tabs/StaffProfilGuruTab').then(m => ({ default: m.StaffProfilGuruTab })));
const DenahSpasialView = React.lazy(() => import('@/components/spasial/DenahSpasialView').then(m => ({ default: m.DenahSpasialView })));
const StaffManualInputTab = React.lazy(() => import('../staff/tabs/StaffManualInputTab').then(m => ({ default: m.StaffManualInputTab })));
// Kaprog Dashboard — clean 3-zone design (replaced StaffKaprogTab)
const KaprogDashboard = React.lazy(() => import('./KaprogDashboard').then(m => ({ default: m.KaprogDashboard })));
// Admin Dashboard — clean role-patterned architecture
const AdminDashboard = React.lazy(() => import('./AdminDashboard').then(m => ({ default: m.AdminDashboard })));
// Kurikulum Dashboard — clean role-patterned architecture
const KurikulumDashboard = React.lazy(() => import('./KurikulumDashboard').then(m => ({ default: m.KurikulumDashboard })));
// Kesiswaan Dashboard — clean role-patterned architecture
const KesiswaanDashboard = React.lazy(() => import('./KesiswaanDashboard').then(m => ({ default: m.KesiswaanDashboard })));
// Sarpras Dashboard — clean role-patterned architecture
const SarprasDashboard = React.lazy(() => import('./SarprasDashboard').then(m => ({ default: m.SarprasDashboard })));
// Hubin Dashboard — clean role-patterned architecture
const HubinDashboard = React.lazy(() => import('./HubinDashboard').then(m => ({ default: m.HubinDashboard })));
// Koperasi Dashboard — clean role-patterned architecture
const KoperasiDashboard = React.lazy(() => import('./KoperasiDashboard').then(m => ({ default: m.KoperasiDashboard })));
const BendaharaDashboard = React.lazy(() => import('./BendaharaDashboard').then(m => ({ default: m.BendaharaDashboard })));
// Koperasi Member View — universal role-ready view untuk anggota koperasi (Guru / Staf)
const UniversalCoopMemberView = React.lazy(() => import('@/components/cooperative/dashboard/UniversalCoopMemberView').then(m => ({ default: m.UniversalCoopMemberView })));
// BPBK Dashboard — clean role-patterned architecture
const BpbkDashboard = React.lazy(() => import('./BpbkDashboard').then(m => ({ default: m.BpbkDashboard })));
// BKK Dashboard — clean role-patterned architecture
const BkkDashboard = React.lazy(() => import('./BkkDashboard').then(m => ({ default: m.BkkDashboard })));
// Toolman Dashboard — clean role-patterned architecture
const ToolmanDashboard = React.lazy(() => import('./ToolmanDashboard').then(m => ({ default: m.ToolmanDashboard })));
// Ekskul Dashboard — clean role-patterned architecture
const EkskulDashboard = React.lazy(() => import('./EkskulDashboard').then(m => ({ default: m.EkskulDashboard })));
// Ketarunaan Dashboard — clean role-patterned architecture
const KetarunaanDashboard = React.lazy(() => import('./KetarunaanDashboard').then(m => ({ default: m.KetarunaanDashboard })));
// Dhuha Dashboard — clean role-patterned architecture
const DhuhaDashboard = React.lazy(() => import('./DhuhaDashboard').then(m => ({ default: m.DhuhaDashboard })));
// Ekologi & Adiwiyata Dashboard — clean role-patterned architecture
const EkologiDashboard = React.lazy(() => import('./EkologiDashboard').then(m => ({ default: m.EkologiDashboard })));
// Pembimbing PKL Dashboard — clean role-patterned architecture
const PembimbingPklDashboard = React.lazy(() => import('./PembimbingPklDashboard').then(m => ({ default: m.PembimbingPklDashboard })));
// Satpam / Gerbang Dashboard — clean role-patterned architecture
const SatpamDashboard = React.lazy(() => import('./SatpamDashboard').then(m => ({ default: m.SatpamDashboard })));
// Informasi Umum Sekolah (Public-to-Staff: Analitik Holistik & Progres Rapor tanpa filter)
const InformasiUmumDashboardTab = React.lazy(() => import('../analytics/InformasiUmumDashboardTab').then(m => ({ default: m.InformasiUmumDashboardTab })));
const KotakSaranView = React.lazy(() => import('@/components/saran/KotakSaranView').then(m => ({ default: m.KotakSaranView })));

// Executive Principal Dashboard — dirender di tab Overview Eksekutif untuk KEPALA_SEKOLAH
const KepalaSekolahDashboard = React.lazy(() => import('./KepalaSekolahDashboard').then(m => ({ default: m.KepalaSekolahDashboard })));
// Tata Usaha Dashboard — unified capability-driven command center untuk seluruh jabatan TU
const TataUsahaDashboard = React.lazy(() => import('./TataUsahaDashboard').then(m => ({ default: m.TataUsahaDashboard })));

const CatatPelanggaranModal = React.lazy(() => import('../../kesiswaan/modals/CatatPelanggaranModal').then(m => ({ default: m.CatatPelanggaranModal })));
const TindakMasalPelanggaranModal = React.lazy(() => import('../../kesiswaan/modals/TindakMasalPelanggaranModal').then(m => ({ default: m.TindakMasalPelanggaranModal })));
const TeacherSosialisasiScanModal = React.lazy(() =>
  import('../staff/modals/TeacherSosialisasiScanModal').then((m) => ({ default: m.TeacherSosialisasiScanModal }))
);
const RapatSosialisasiPanel = React.lazy(() =>
  import('@/components/management/compliance/RapatSosialisasiPanel').then((m) => ({ default: m.RapatSosialisasiPanel }))
);
const RapatManagementView = React.lazy(() =>
  import('@/components/management/rapat/RapatManagementView').then((m) => ({ default: m.RapatManagementView }))
);
import { sosialisasiApi, sosialisasiQueryKeys } from '@/api/academic/sosialisasi.api';
import { rapatApi, rapatQueryKeys } from '@/api/academic/rapat.api';
import {
  isSosialisasiInSchedule,
  normalizeActiveMeetingForScanner,
  findMyMeetingAttendance,
  isUserInvitedToActiveRapat,
} from '@/helpers/sosialisasiHelper';

// Hooks & APIs
import { useStaffTimeline } from '../../../hooks/useStaffTimeline';
import { toLocalDate } from '../../../utils/attendance/time';

export const UnifiedStaffDashboard: React.FC = () => {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  // ── 1. Role & Capability Detection ──────────────────────────────────────────
  const {
    can,
    isAdmin,
    isSarpras,
    isHubin,
    isKurikulum,
    isToolman,
    isKaprog,
    kaprogJurusan,
    isKabeng,
    isBpbk,
    isBkk,
    isGerbang,
    isPiketGuru,
    isPetugasKelas,
    isTU,
    isTUKepala,
    isTUKepegawaian,
    isTUPersuratan,
    isTUKeuangan,
    isTUSarpras,
    isTUKesiswaan,
    isTUPerpustakaan,
    isTUKurikulum,
    isTUHumas,
    isTUIt,
    isTULayananKhusus,
    isKepsek,
    isWaliKelas: isWaliKelasFromCaps,
    isKesiswaan,
    isPembinaEskul,
    isPelatihEskul,
    isKetarunaan,
    isPembinaDhuha,
    isEkologi,
    isKoperasi,
    isKoperasiHead,
    isKoperasiFinance,
    isKoperasiSecretary,
    isKoperasiStore,
    isKoperasiAuditor,
    isBendaharaBos,
    isBendaharaBopd,
    isBendahara,
    isPembimbingPkl: isPembimbingPklFromCaps,
    isFasilitatorP5,
    fasilitatorP5Count,
  } = useCapabilities();

  // ── 2. Base Data ──────────────────────────────────────────────────────────────
  const isGuruOrStaff = !isAdmin || Boolean(user?.guru_profile?.id);
  const { identity: teacherIdentity, guruProfile, refetch: refetchGuruProfile } = useGuruMe({ enabled: isGuruOrStaff });

  // Query P5 Projects for facilitator role
  const { data: myP5ProjectsRes } = useQuery({
    queryKey: ['my-p5-projects-hero', user?.id],
    queryFn: async () => {
      const { raporApi } = await import('../../../api/rapor.api');
      return raporApi.getMyP5Projects();
    },
    enabled: !!user?.id && !isAdmin && !isKepsek,
    staleTime: 5 * 60 * 1000,
  });

  const isFasilitatorP5Actual = isFasilitatorP5 || Boolean(myP5ProjectsRes?.data && myP5ProjectsRes.data.length > 0);
  const p5ProjectCount = Math.max(fasilitatorP5Count || 0, myP5ProjectsRes?.data?.length || 0);

  // Query Mandat Delegasi Ketua Koperasi (Real-time agar role non-koperasi langsung dapat akses Dashboard Koperasi)
  const { data: myCoopDelegation } = useQuery({
    queryKey: ['cooperative-my-delegation', user?.id],
    queryFn: async () => {
      const { default: api } = await import('@/lib/axiosInstance');
      const res = await api.get('/cooperative/settings/my-delegation').catch(() => null);
      return res?.data?.data || null;
    },
    enabled: !!user?.id && !isAdmin && !isKoperasiHead,
    staleTime: 60 * 1000,
  });
  const isDelegatedChairman = Boolean(myCoopDelegation?.isDelegated);

  const guruId = teacherIdentity.id || user?.guru_profile?.id || guruProfile?.id;
  const [isScanSosialisasiOpen, setIsScanSosialisasiOpen] = useState(false);

  // ── Query Sesi Aktif Rapat Sekolah (RapatMaster) & Rapat Sosialisasi Platform (Universal All Roles & All Dashboards) ──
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
  const nuptkClean = String((user?.guru_profile as any)?.nuptk || (user as any)?.nuptk || '').trim();
  const isWaliKelasUser = useMemo(
    () =>
      Boolean(
        isWaliKelasFromCaps ||
          (user as any)?.walikelas_kelas ||
          (user?.guru_profile as any)?.wali_kelas_di ||
          ((user as any)?.position_codes || []).some((c: string) =>
            ['WALIKELAS', 'WALI_KELAS', 'WALI'].includes(String(c).toUpperCase())
          )
      ),
    [isWaliKelasFromCaps, user]
  );
  const isInvitedToGlobalRapat = useMemo(
    () =>
      isUserInvitedToActiveRapat(activeRapatData, {
        guruId,
        nipClean: teacherIdentity.nipClean,
        nuptkClean,
        isWaliKelas: isWaliKelasUser,
      }),
    [activeRapatData, guruId, teacherIdentity.nipClean, nuptkClean, isWaliKelasUser]
  );
  const isGlobalRapatActive = Boolean(normalizedGlobalRapat) && isInvitedToGlobalRapat;
  const isSosialisasiActive = sosialisasiData?.session?.status === 'AKTIF';
  const isSosialisasiLive = useMemo(() => {
    return isSosialisasiActive && isSosialisasiInSchedule(sosialisasiData?.session);
  }, [isSosialisasiActive, sosialisasiData?.session]);

  const effectiveRapatSession = useMemo(
    () => (isGlobalRapatActive ? normalizedGlobalRapat : isSosialisasiActive ? sosialisasiData?.session || null : null),
    [isGlobalRapatActive, normalizedGlobalRapat, isSosialisasiActive, sosialisasiData?.session]
  );

  const isMeetingScanAvailable = isGlobalRapatActive || isSosialisasiActive;
  const isMeetingBannerLive = isGlobalRapatActive || isSosialisasiLive;

  const [isSosialisasiDismissed, setIsSosialisasiDismissed] = useState(false);
  const handleDismissSosialisasi = () => {
    setIsSosialisasiDismissed(true);
    try {
      if (effectiveRapatSession?.id) {
        sessionStorage.setItem(`absenta_dismiss_sosialisasi_${effectiveRapatSession.id}`, 'true');
      }
    } catch {}
  };

  useEffect(() => {
    sendGuruAppTelemetryPing();
  }, []);

  useEffect(() => {
    if (effectiveRapatSession?.id) {
      try {
        const isDismissed = sessionStorage.getItem(`absenta_dismiss_sosialisasi_${effectiveRapatSession.id}`) === 'true';
        setIsSosialisasiDismissed(isDismissed);
      } catch {}
    }
  }, [effectiveRapatSession?.id]);

  const shouldShowSosialisasiBanner = isMeetingBannerLive && !isSosialisasiDismissed && Boolean(effectiveRapatSession);

  const myAttendanceItem = useMemo(() => {
    const attendees = isGlobalRapatActive ? activeRapatData?.attendees : sosialisasiData?.attendees;
    return findMyMeetingAttendance(attendees, guruId, teacherIdentity.nipClean, nuptkClean);
  }, [isGlobalRapatActive, activeRapatData?.attendees, sosialisasiData?.attendees, guruId, teacherIdentity.nipClean, nuptkClean]);
  const isMyAttendanceDone = Boolean(myAttendanceItem?.is_hadir);

  const handleRefreshMeetingAttendance = () => {
    refetchActiveRapat();
    refetchSosialisasi();
  };

  const { timelineItems, operationalPeriods, isLoading: timelineLoading, refetch: refetchTimeline } = useStaffTimeline(guruId, {
    enabled: Boolean(guruId),
  });

  const jabatanList: string[] = useMemo(() => {
    const list = [...(guruProfile?.jabatan_list || [])];
    const userCodes = (user as any)?.position_codes || [];
    if (Array.isArray(userCodes)) {
      userCodes.forEach((code: string) => {
        if (code && !list.includes(code)) list.push(code);
      });
    }
    return list;
  }, [guruProfile?.jabatan_list, user]);

  const jabatan: string = teacherIdentity.jabatan || guruProfile?.jabatan || (user?.guru_profile as any)?.jabatan || '';

  const roleName = typeof user?.role === 'string' ? user.role : (user?.role as any)?.name;
  const isAdminRole = isAdmin || roleName === 'ADMIN' || roleName === 'SUPERADMIN';

  // Jenis PTK Detection: PENDIDIK vs TENAGA KEPENDIDIKAN
  const jenisPtk = (
    teacherIdentity.jenisPtk ||
    guruProfile?.jenis_ptk ||
    (user?.guru_profile as any)?.jenis_ptk ||
    ''
  ).toUpperCase();

  const isTuStaff = isTU ||
    jenisPtk === 'TENAGA_KEPENDIDIKAN' ||
    user?.guru_profile?.jenis_ptk === 'TENAGA_KEPENDIDIKAN' ||
    guruProfile?.jenis_ptk === 'TENAGA_KEPENDIDIKAN' ||
    jabatanList.some((j: string) => j.toUpperCase().startsWith('TU') || j.toUpperCase().includes('TATA USAHA'));

  // Petugas Gerbang Detection (Murni untuk staf satpam/gerbang, bukan Admin/Kepsek/Kurikulum)
  const isSecurityRole = roleName === 'GERBANG' ||
    roleName === 'PETUGAS_GERBANG' ||
    jabatanList.some((j: string) => j.toUpperCase().includes('GERBANG') || j.toUpperCase().includes('SATPAM') || j.toUpperCase().includes('SECURITY')) ||
    jabatan.toUpperCase().includes('GERBANG') ||
    jabatan.toUpperCase().includes('SATPAM') ||
    jabatan.toUpperCase().includes('SECURITY');

  const hasGerbangDuty = isGerbang || isSecurityRole || (
    !isAdminRole && !isKurikulum && !isKepsek && (
      can('attendance.gate.scan') ||
      can('attendance.gate.tap.entry') ||
      can('dashboard.view.gerbang')
    )
  );

  // True Pendidik (Guru Pengajar KBM)
  const isPendidik = (
    !isTuStaff &&
    !isSecurityRole &&
    (jenisPtk === 'PENDIDIK' || (!jenisPtk && (roleName === 'GURU' || isWaliKelasFromCaps)))
  );

  // 🎓 Deteksi Penugasan Pengajar Delegasi / Guru Pengganti (Khususnya jika Staf TU / Non-Pendidik memegang jadwal KBM)
  const hasTeachingDuty = useMemo(() => {
    return Array.isArray(timelineItems) && timelineItems.length > 0;
  }, [timelineItems]);

  const isEffectivePendidik = isPendidik || hasTeachingDuty;

  // 🔔 Global KBM Window Alert for Teacher & Proxy (works across all tabs in dashboard)
  useSessionWindowAlert({
    schedules: Array.isArray(timelineItems) ? (timelineItems as any) : [],
    enabled: isEffectivePendidik && !!guruId,
    roleLabel: hasTeachingDuty && isTuStaff ? 'guru pengganti' : 'guru',
  });

  const isPureGerbangStaff = isSecurityRole || (hasGerbangDuty && !isEffectivePendidik && !isAdminRole && !isKepsek && !isKurikulum);

  const isWaliKelas = Boolean(
    teacherIdentity.isWaliKelas ||
    (user as any)?.walikelas_kelas?.id ||
    (isWaliKelasFromCaps && Boolean((user as any)?.walikelas_kelas || teacherIdentity.waliKelasDi))
  );

  const isGlobalHubin = isHubin;
  // Pembimbing PKL: Murni hanya tampil untuk guru yang ter-ploting di penempatan siswa PKL aktif
  const isPembimbingPkl = !isKepsek && (
    (typeof (guruProfile as any)?.active_pkl_count === 'number' && Number((guruProfile as any).active_pkl_count) > 0) ||
    (typeof (user?.guru_profile as any)?.active_pkl_count === 'number' && Number((user?.guru_profile as any).active_pkl_count) > 0) ||
    (Boolean(teacherIdentity.isPembimbingPkl) && Number(teacherIdentity.activePklCount || 0) > 0) ||
    Boolean(isPembimbingPklFromCaps)
  );

  // Piket Guru: Murni hanya jika guru terdaftar dalam jadwal piket (bukan Kepsek / Kaprog / Hubin yang fokus di struktural unit)
  const isPiketGuruActual = !isKepsek && !isKaprog && !isHubin && (
    Boolean(isPiketGuru) ||
    teacherIdentity.isPiketGuru
  );

  const hasStructuralRole = isWaliKelas || isKurikulum || isKesiswaan || isKepsek
    || isSarpras || isHubin || isToolman || isKaprog || isKabeng
    || isBpbk || isBkk || isGerbang || isTU;

  // 🎯 DEFAULT TAB RESOLUTION (Posisi Netral: Apapun jabatannya, selalu mendarat di Beranda Dashboard)
  const defaultTabId = useMemo(() => {
    if (isAdminRole && !isKepsek) return 'admin';
    return 'ringkasan';
  }, [isAdminRole, isKepsek]);

  // Synchronize Active Tab with Query Param (?tab=...) atau Smart Default Tab (dengan guard akses)
  const rawRequestedTab = searchParams.get('tab');
  const requestedTab =
    rawRequestedTab === 'walas'
      ? 'binaan'
      : rawRequestedTab === 'jadwal' || rawRequestedTab === 'action_hub' || rawRequestedTab === 'rekap_mapel'
      ? 'ringkasan'
      : rawRequestedTab === 'kotak_saran' || rawRequestedTab === 'denah'
      ? 'informasi_umum'
      : rawRequestedTab;
  const activeTab = requestedTab || defaultTabId;

  // Sinkronisasi query param hanya untuk legacy tabs (hindari redirect post-mount saat ?tab= kosong agar navigasi tidak flicker)
  useEffect(() => {
    if (rawRequestedTab === 'jadwal') {
      setSearchParams({ tab: 'ringkasan', subtab: 'jadwal' }, { replace: true });
    } else if (rawRequestedTab === 'action_hub') {
      setSearchParams({ tab: 'ringkasan', subtab: 'tugas' }, { replace: true });
    } else if (rawRequestedTab === 'rekap_mapel') {
      setSearchParams({ tab: 'ringkasan', subtab: 'rekap' }, { replace: true });
    } else if (rawRequestedTab === 'kotak_saran') {
      setSearchParams({ tab: 'informasi_umum', subtab: 'kotak_saran' }, { replace: true });
    } else if (rawRequestedTab === 'denah') {
      setSearchParams({ tab: 'informasi_umum', subtab: 'denah' }, { replace: true });
    }
  }, [rawRequestedTab, setSearchParams]);

  // ── 3. Role-Specific Scoped Queries (Google Platform Standard: Scoped Lazy Query Execution) ───
  const { rawList: waliKelasAssignments } = useWaliKelasOptions({
    enabled: Boolean(isWaliKelas) || activeTab === 'binaan',
  });

  const waliKelasStrukturItem = useMemo(() => {
    const guruProfileId = (user as any)?.guru_profile?.id || (user as any)?.guru_profile_id || guruProfile?.id;
    const userId = user?.id || (user as any)?.userId;
    if (waliKelasAssignments && waliKelasAssignments.length > 0) {
      return waliKelasAssignments.find((item: any) => {
        const hasClass = Boolean(
          item.kelas_id || 
          item.Kelas?.id || 
          item.StrukturOrganisasi?.kelas_id || 
          item.StrukturOrganisasi?.Kelas?.id
        );
        if (!hasClass) return false;
        if (guruProfileId && (item.guru_id === guruProfileId || item.Guru?.id === guruProfileId)) return true;
        if (userId && (item.user_id === userId || item.Guru?.user_id === userId)) return true;
        return false;
      });
    }
    return null;
  }, [user, waliKelasAssignments, guruProfile]);

  const waliKelasId = useMemo(() => {
    if (waliKelasStrukturItem?.Kelas?.id) return waliKelasStrukturItem.Kelas.id;
    if (waliKelasStrukturItem?.StrukturOrganisasi?.Kelas?.id) return waliKelasStrukturItem.StrukturOrganisasi.Kelas.id;
    if (waliKelasStrukturItem?.StrukturOrganisasi?.kelas_id) return waliKelasStrukturItem.StrukturOrganisasi.kelas_id;
    if (waliKelasStrukturItem?.kelas_id) return waliKelasStrukturItem.kelas_id;
    if (teacherIdentity.waliKelasId) return teacherIdentity.waliKelasId;
    if (guruProfile?.wali_kelas_di?.id) return guruProfile.wali_kelas_di.id;
    if ((user as any)?.walikelas_kelas?.id) return (user as any).walikelas_kelas.id;
    return null;
  }, [waliKelasStrukturItem, teacherIdentity.waliKelasId, guruProfile, user]);

  const waliKelasNama = useMemo(() => {
    if (!isWaliKelas && !waliKelasStrukturItem && !waliKelasId) return null;
    if (waliKelasStrukturItem?.Kelas?.nama_kelas) return waliKelasStrukturItem.Kelas.nama_kelas;
    if (waliKelasStrukturItem?.StrukturOrganisasi?.Kelas?.nama_kelas) return waliKelasStrukturItem.StrukturOrganisasi.Kelas.nama_kelas;
    if (teacherIdentity.waliKelasDi) return teacherIdentity.waliKelasDi;
    if (guruProfile?.wali_kelas_di?.nama_kelas) return guruProfile.wali_kelas_di.nama_kelas;
    if ((user as any)?.walikelas_kelas?.nama_kelas) return (user as any).walikelas_kelas.nama_kelas;
    return null;
  }, [isWaliKelas, waliKelasStrukturItem, waliKelasId, teacherIdentity.waliKelasDi, guruProfile, user]);

  const handleTabChange = React.useCallback((newTab: string) => {
    useMobileSubtabSidebarStore.getState().close();
    if (newTab === 'p5_projek') {
      navigate('/rapor/p5');
      return;
    }
    setSearchParams({ tab: newTab }, { replace: true });
  }, [setSearchParams, navigate]);

  // ── Desktop Horizontal Tab Scroll Controls (Tombol Kiri / Kanan) ─────────────
  const desktopNavScrollRef = React.useRef<HTMLDivElement | null>(null);
  const [canScrollNavLeft, setCanScrollNavLeft] = useState(false);
  const [canScrollNavRight, setCanScrollNavRight] = useState(false);

  const updateDesktopNavScrollState = React.useCallback(() => {
    const el = desktopNavScrollRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollNavLeft(el.scrollLeft > 4);
    setCanScrollNavRight(maxScrollLeft > 4 && el.scrollLeft < maxScrollLeft - 4);
  }, []);

  const scrollDesktopNav = React.useCallback((direction: 'left' | 'right') => {
    const el = desktopNavScrollRef.current;
    if (!el) return;
    const step = Math.max(220, Math.round(el.clientWidth * 0.55));
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth',
    });
  }, []);

  // Tutup dan reset sidebar otomatis hanya saat activeTab benar-benar berubah setelah mount
  const prevActiveTabRef = React.useRef(activeTab);
  useEffect(() => {
    if (prevActiveTabRef.current !== activeTab) {
      prevActiveTabRef.current = activeTab;
      useMobileSubtabSidebarStore.getState().close();
    }
  }, [activeTab]);

  // Sinkronisasi CSS variable --ecosystem-accent (scrollbar & aksen global SSOT) setiap kali tab aktif berubah
  useEffect(() => {
    const resolvedEco =
      activeTab === 'ringkasan'
        ? isKepsek
          ? 'kepsek'
          : isPureGerbangStaff
          ? 'satpam'
          : 'portal'
        : resolveEcosystemFromTab(activeTab);
    const activeTokens = getEcosystemTokens(resolvedEco);
    if (typeof document !== 'undefined' && activeTokens?.accentHex) {
      document.documentElement.style.setProperty('--ecosystem-accent', activeTokens.accentHex);
    }
  }, [activeTab, isKepsek, isPureGerbangStaff]);

  // ⚡ Keep-Alive Lazy-Mount Tab Cache:
  // Tab hanya di-mount ke DOM saat pertama kali dikunjungi (Lazy),
  // dan dipertahankan di memori DOM saat beralih tab (Keep-Alive) agar state, form, & scroll position tidak hilang.
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(() => new Set([activeTab]));

  useEffect(() => {
    setVisitedTabs(prev => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  const { setActiveWorkspaceId } = useNavStore();

  // Sync NavStore activeWorkspaceId based on active tab
  useEffect(() => {
    if (activeTab === 'binaan') {
      setActiveWorkspaceId('WALIKELAS_WORKSPACE');
    }
  }, [activeTab, setActiveWorkspaceId]);

  const { data: classPresence, isLoading: classPresenceLoading } = useQuery({
    queryKey: ['attendance-today-me-class', waliKelasId],
    queryFn: async () => {
      const { kesiswaanApi } = await import('../../../api/kesiswaan.api');
      return kesiswaanApi.getRekapHarianSiswa({ kelas_id: waliKelasId }).catch(() => ({ success: true, data: [] }));
    },
    enabled: !!isWaliKelas && !!waliKelasId && (activeTab === 'binaan' || activeTab === 'ringkasan'),
    staleTime: 5 * 60 * 1000,
  });

  const { data: kbmStatsRes, isLoading: kbmLoading } = useQuery({
    queryKey: ['dashboard', 'kurikulum', 'kbm-stats'],
    queryFn: async () => {
      const { getDailyClassStats } = await import('../../../api/dashboard.api');
      return getDailyClassStats().catch(() => ({ success: true, data: null }));
    },
    enabled: (!!isKurikulum || !!isKepsek) && activeTab === 'ringkasan',
    staleTime: 5 * 60 * 1000,
  });

  const { data: teacherStatsRes, isLoading: teacherStatsLoading } = useQuery({
    queryKey: ['dashboard', 'kurikulum', 'teacher-stats'],
    queryFn: async () => {
      const { getDailyTeacherStats } = await import('../../../api/dashboard.api');
      return getDailyTeacherStats().catch(() => ({ success: true, data: null }));
    },
    enabled: (!!isKurikulum || !!isKepsek) && activeTab === 'ringkasan',
    staleTime: 5 * 60 * 1000,
  });

  const { data: escalationsRes } = useQuery({
    queryKey: ['dashboard', 'kepsek', 'escalations'],
    queryFn: async () => {
      const { getKepsekEscalations } = await import('../../../api/dashboard.api');
      return getKepsekEscalations().catch(() => ({ success: true, data: [] }));
    },
    enabled: !!isKepsek && activeTab === 'ringkasan',
    staleTime: 5 * 60 * 1000,
  });

  const { data: dailyPermitsRes, isLoading: permitsLoading } = useQuery({
    queryKey: ['dashboard', 'kesiswaan', 'daily-permits'],
    queryFn: async () => {
      const { piketApi } = await import('../../../api/piket.api');
      return piketApi.getDailyPermits().catch(() => ({ success: true, data: [] }));
    },
    enabled: !!isKesiswaan && (can('attendance.piket.view') || can('attendance.gate.scan')) && (activeTab === 'kelola' || activeTab === 'ringkasan'),
    staleTime: 2 * 60 * 1000,
  });

  const { data: violationsRes, isLoading: violationsLoading } = useQuery({
    queryKey: ['dashboard', 'kesiswaan', 'violations'],
    queryFn: async () => {
      const { kesiswaanApi } = await import('../../../api/kesiswaan.api');
      return kesiswaanApi.getPelanggaran({ limit: 100 }).catch(() => ({ success: true, data: { list: [] } }));
    },
    enabled: !!isKesiswaan && (activeTab === 'ringkasan' || activeTab === 'binaan'),
    staleTime: 5 * 60 * 1000,
  });

  const { data: kurikulumMonitoringRes, isLoading: kurikulumMonitoringLoading } = useQuery({
    queryKey: ['dashboard', 'kurikulum', 'monitoring-global', toLocalDate()],
    queryFn: async () => {
      const { kurikulumApi } = await import('../../../api/kurikulum.api');
      return kurikulumApi.getKbmGlobalMonitoring(toLocalDate()).catch(() => ({ success: true, data: null }));
    },
    enabled: !!isKurikulum && activeTab === 'ringkasan',
    staleTime: 60 * 1000,
    refetchInterval: 60000,
  });

  const { data: hubinStatsRes, isLoading: hubinStatsLoading } = useQuery({
    queryKey: ['dashboard', 'hubin', 'stats'],
    queryFn: async () => {
      const { hubinApi } = await import('../../../api/hubin.api');
      return hubinApi.getStats().catch(() => ({ success: true, data: null }));
    },
    enabled: !!isHubin && activeTab === 'ringkasan',
    staleTime: 5 * 60 * 1000,
  });

  const { data: sarprasStatsRes, isLoading: sarprasStatsLoading } = useQuery({
    queryKey: ['dashboard', 'sarpras', 'stats'],
    queryFn: async () => {
      const { getSarprasStats } = await import('../../../api/dashboard.api');
      return getSarprasStats().catch(() => ({ success: true, data: null }));
    },
    enabled: !!isSarpras && activeTab === 'ringkasan',
    staleTime: 5 * 60 * 1000,
  });

  const { data: gerbangStatsRes, isLoading: gerbangStatsLoading } = useQuery({
    queryKey: ['dashboard', 'gerbang', 'stats'],
    queryFn: async () => {
      const { getGerbangDashboardStats } = await import('../../../api/dashboard.api');
      return getGerbangDashboardStats().catch(() => ({ success: true, data: null }));
    },
    enabled: !!isGerbang && (can('attendance.gate.scan') || can('attendance.piket.view')) && (activeTab === 'kelola' || activeTab === 'ringkasan'),
    staleTime: 60 * 1000,
    refetchInterval: 60000,
  });

  const { data: kaprogStatsRes, isLoading: kaprogStatsLoading } = useQuery({
    queryKey: ['dashboard', 'kaprog', 'stats'],
    queryFn: async () => {
      const { getKaprogStats } = await import('../../../api/dashboard.api');
      return getKaprogStats().catch(() => ({ success: true, data: null }));
    },
    enabled: !!isKaprog && can('dashboard.view.kaprog') && activeTab === 'ringkasan',
    staleTime: 5 * 60 * 1000,
  });

  const { data: toolmanStatsRes, isLoading: toolmanStatsLoading } = useQuery({
    queryKey: ['dashboard', 'toolman', 'stats'],
    queryFn: async () => {
      const { getToolmanStats } = await import('../../../api/dashboard.api');
      return getToolmanStats().catch(() => ({ success: true, data: null }));
    },
    enabled: !!isToolman && can('dashboard.view.toolman') && activeTab === 'ringkasan',
    staleTime: 5 * 60 * 1000,
  });

  const { data: kabengStatsRes, isLoading: kabengStatsLoading } = useQuery({
    queryKey: ['dashboard', 'kabeng', 'stats'],
    queryFn: async () => {
      const { getKabengStats } = await import('../../../api/dashboard.api');
      return getKabengStats().catch(() => ({ success: true, data: null }));
    },
    enabled: !!isKabeng && can('dashboard.view.kabeng') && activeTab === 'ringkasan',
    staleTime: 5 * 60 * 1000,
  });

  const { data: bkkStatsRes, isLoading: bkkStatsLoading } = useQuery({
    queryKey: ['dashboard', 'bkk', 'stats'],
    queryFn: async () => {
      const { getBkkStats } = await import('../../../api/dashboard.api');
      return getBkkStats().catch(() => ({ success: true, data: null }));
    },
    enabled: !!isBkk && can('dashboard.view.bkk') && activeTab === 'ringkasan',
    staleTime: 5 * 60 * 1000,
  });

  // ── 4. UI State & Piket Operations ─────────────────────────────────────────────
  const { rawList: dailyPermits, refetch: refetchPermits } = usePiketIzinKeluarOptions({
    enabled: (Boolean(isPiketGuruActual) || Boolean(isKesiswaan)) && (activeTab === 'kelola' || activeTab === 'ringkasan'),
  });
  const [printedPermit, setPrintedPermit] = useState<any>(null);
  const [printPaperSize, setPrintPaperSize] = useState<string>('80mm');

  const { tenant: authTenant } = useAuthStore();

  const { data: tenantRes } = useQuery({
    queryKey: ['my-tenant'],
    queryFn: async () => {
      const { tenantApi } = await import('../../../api/tenants.api');
      const res = await tenantApi.getMyTenant();
      return res.data;
    },
    placeholderData: (user as any)?.tenant || authTenant,
    enabled: !!user?.tenant_id,
    staleTime: 2 * 60 * 1000,
  });
  const tenantInfo = tenantRes || authTenant || (user as any)?.tenant || null;

  const [selectedSesi, setSelectedSesi] = useState<any>(null);
  const [sessionForJournal, setSessionForJournal] = useState<any>(null);
  const [journalModalOpen, setJournalModalOpen] = useState(false);
  const [catatModalOpen, setCatatModalOpen] = useState(false);
  const [tindakMasalModalOpen, setTindakMasalModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // KBM & Absen Interactive Tab State (Adopsi Gambar Mockup KBM & Absen Guru)
  const [kbmSiswaList, setKbmSiswaList] = useState([
    { id: '1', nama: 'Fahrizal Rahmat', nisn: '0058291824', status: 'HADIR' },
    { id: '2', nama: 'Anisa Maharani', nisn: '0058291825', status: 'HADIR' },
    { id: '3', nama: 'Bagas Prasetyo', nisn: '0058291826', status: 'HADIR' },
    { id: '4', nama: 'Citra Dewi Permata', nisn: '0058291827', status: 'HADIR' },
    { id: '5', nama: 'Daffa Rizky Saputra', nisn: '0058291828', status: 'ALPA' },
    { id: '6', nama: 'Elvina Nurul Zahra', nisn: '0058291829', status: 'SAKIT' },
  ]);

  const [jurnalMateri, setJurnalMateri] = useState(
    'Materi: Pengenalan State Management & Router pada React & TypeScript. Praktek membuat aplikasi CRUD Sederhana.'
  );

  const handleMarkAllHadir = () => {
    setKbmSiswaList(prev => prev.map(s => ({ ...s, status: 'HADIR' })));
    toast.success('Semua siswa ditandai HADIR!');
  };

  const handleStatusChange = (id: string, status: string) => {
    setKbmSiswaList(prev => prev.map(s => s.id === id ? { ...s, status } : s));
  };

  const [dashboardMode, setDashboardMode] = useState<'portal' | 'desktop'>(() => {
    return resolveSmartDashboardMode(user);
  });

  useEffect(() => {
    if (user && !localStorage.getItem('absenta_dashboard_mode')) {
      setDashboardMode(resolveSmartDashboardMode(user));
    }
  }, [user]);

  useEffect(() => {
    const handleModeChange = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setDashboardMode(customEvent.detail);
      }
    };
    window.addEventListener('absenta-dashboard-mode-change', handleModeChange);
    return () => window.removeEventListener('absenta-dashboard-mode-change', handleModeChange);
  }, []);

  const handleToggleMode = (mode: 'portal' | 'desktop') => {
    setDashboardMode(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('absenta_dashboard_mode', mode);
      window.dispatchEvent(new CustomEvent('absenta-dashboard-mode-change', { detail: mode }));
    }
    toast.success(
      mode === 'portal'
        ? 'Beralih ke Mode Portal Apps 📱'
        : 'Beralih ke Mode Dashboard Desktop 🖥️'
    );
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refetchGuruProfile();
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Data dashboard guru berhasil diperbarui!');
    } catch (e) {
      toast.error('Gagal memperbarui data.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const classPresenceData = useMemo(
    () => (classPresence?.data || []) as Array<{ id: string; nama: string; status: string; poin?: number }>,
    [classPresence]
  );
  const hasClassPresenceData = classPresence !== undefined && !classPresenceLoading;

  const absentStudents = useMemo(
    () => classPresenceData.filter((s) => s.status !== 'HADIR' && s.status !== 'TERLAMBAT'),
    [classPresenceData]
  );

  const attendanceRate = useMemo(() => {
    if (!hasClassPresenceData || !classPresenceData.length) return 96.5;
    return (
      classPresenceData.filter((s) => s.status === 'HADIR' || s.status === 'TERLAMBAT').length /
      classPresenceData.length
    ) * 100;
  }, [classPresenceData, hasClassPresenceData]);

  const kbmHealthScore = useMemo(() => {
    if (kurikulumMonitoringRes?.data) {
      return kurikulumMonitoringRes.data.healthScore || 0;
    }
    const ka = kbmStatsRes?.data?.kelasAktif || 0;
    const kt = kbmStatsRes?.data?.totalKelas || 1;
    const gh = teacherStatsRes?.data?.guruHadir || 0;
    const gt = teacherStatsRes?.data?.totalGuru || 1;
    return Math.round((ka / kt) * 60 + (gh / gt) * 40);
  }, [kurikulumMonitoringRes, kbmStatsRes, teacherStatsRes]);

  const activeIzinCount = useMemo(() => {
    const list = dailyPermitsRes?.data || [];
    return list.filter((p: any) => p.status === 'DISETUJUI').length;
  }, [dailyPermitsRes]);

  const pointsToday = useMemo(() => {
    const list = violationsRes?.data?.list || [];
    const todayStr = new Date().toDateString();
    return list
      .filter((v: any) => new Date(v.tanggal).toDateString() === todayStr)
      .reduce((sum: number, v: any) => sum + v.poin, 0);
  }, [violationsRes]);

  const isKesiswaanLoading = permitsLoading || violationsLoading;

  const jabatanLabel = useMemo(() => {
    const parts: string[] = [];
    if (isKepsek) parts.push('Kepala Sekolah');
    if (isWaliKelas) parts.push(`Wali Kelas ${waliKelasNama || ''}`.trim());
    if (isKurikulum) parts.push('Tim Kurikulum');
    if (isKesiswaan) parts.push('Tim Kesiswaan');
    if (isSarpras)   parts.push('Pengelola Sarpras');
    if (isHubin)     parts.push('Hubin / PKL');
    if (isPembimbingPkl && !parts.includes('Pembimbing PKL')) parts.push('Pembimbing PKL');

    // Koperasi
    if (isBendaharaBos) parts.push('Bendahara BOS');
    if (isBendaharaBopd) parts.push('Bendahara BOPD');
    if (isKoperasiHead) parts.push('Ketua Koperasi');
    else if (isKoperasiFinance) parts.push('Bendahara Koperasi');
    else if (isKoperasiSecretary) parts.push('Sekretaris Koperasi');
    else if (isKoperasiAuditor) parts.push('Pengawas Koperasi');
    else if (isKoperasiStore) parts.push('Manajer Toko Koperasi');
    else if (isKoperasi) parts.push('Pengelola Koperasi');

    if (isToolman)   parts.push('Toolman Lab');
    if (isPembinaEskul) parts.push('Pembina Ekskul');
    else if (isPelatihEskul) parts.push('Pelatih Ekskul');
    if (isKaprog)    parts.push('Ketua Program');
    if (isKabeng)    parts.push('Kepala Bengkel');
    if (isBpbk)      parts.push('Guru BK');
    if (isBkk)       parts.push('Pengelola BKK');
    if (isGerbang)   parts.push('Petugas Gerbang');
    if (isTUKepala)  parts.push('Kepala Tata Usaha');
    else if (isTUKepegawaian) parts.push('TU Kepegawaian & Dapodik');
    else if (isTUPersuratan)  parts.push('TU Persuratan & Agenda');
    else if (isTUKeuangan)    parts.push('TU Keuangan & SPP');
    else if (isTUSarpras)     parts.push('TU Sarpras & Pengurus KIB');
    else if (isTUKesiswaan)   parts.push('TU Administrasi Kesiswaan');
    else if (isTUPerpustakaan) parts.push('TU Perpustakaan');
    else if (isTUKurikulum)    parts.push('TU Administrasi Kurikulum');
    else if (isTUHumas)        parts.push('TU Humas & Front Office');
    else if (isTUIt)           parts.push('Teknisi IT & Operator CBT');
    else if (isTULayananKhusus) parts.push('Petugas Layanan Khusus TU');
    else if (isTU)            parts.push('Staf Tata Usaha');
    if (parts.length > 0) {
      return parts.join(' & ');
    }
    if (jabatan) return jabatan;
    return isTuStaff ? 'Tenaga Kependidikan' : 'Guru Mata Pelajaran';
  }, [
    jabatan, isKepsek, isWaliKelas, waliKelasNama, isKurikulum, isKesiswaan, isSarpras,
    isHubin, isPembimbingPkl, isToolman, isPembinaEskul, isPelatihEskul, isKaprog, isKabeng, isBpbk, isBkk, isGerbang,
    isKoperasi, isKoperasiHead, isKoperasiFinance, isKoperasiSecretary, isKoperasiAuditor, isKoperasiStore,
    isTUKepala, isTUKepegawaian, isTUPersuratan, isTUKeuangan, isTUSarpras, isTUKesiswaan, isTUPerpustakaan, isTUKurikulum, isTUHumas, isTUIt, isTULayananKhusus, isTU, isTuStaff
  ]);

  const peranBadges = useMemo(() => {
    const badges: Array<{ label: string; icon?: any; color: string }> = [];

    if (isKepsek) {
      badges.push({
        label: 'Kepala Sekolah',
        icon: Award,
        color: 'bg-emerald-500/25 text-emerald-100 border-emerald-400/30',
      });
    }

    if (isWaliKelas) {
      badges.push({
        label: `Wali Kelas ${waliKelasNama || ''}`.trim(),
        icon: GraduationCap,
        color: 'bg-blue-500/25 text-blue-100 border-blue-400/30',
      });
    }

    if (isPembimbingPkl) {
      badges.push({
        label: 'Pembimbing PKL',
        icon: Briefcase,
        color: 'bg-cyan-500/25 text-cyan-100 border-cyan-400/30',
      });
    }

    if (isFasilitatorP5Actual) {
      badges.push({
        label: p5ProjectCount > 1 ? `Fasilitator P5 (${p5ProjectCount} Projek)` : 'Fasilitator P5',
        icon: Sparkles,
        color: 'bg-amber-500/25 text-amber-100 border-amber-400/30',
      });
    }

    // ── Koperasi Badges ───────────────────────────────────────────
    if (isKoperasiHead) {
      badges.push({
        label: 'Ketua Koperasi',
        icon: ShoppingCart,
        color: 'bg-amber-500/25 text-amber-100 border-amber-400/30',
      });
    }
    if (isKoperasiFinance) {
      badges.push({
        label: 'Bendahara Koperasi',
        icon: ShoppingCart,
        color: 'bg-emerald-500/25 text-emerald-100 border-emerald-400/30',
      });
    }
    if (isKoperasiSecretary) {
      badges.push({
        label: 'Sekretaris Koperasi',
        icon: ShoppingCart,
        color: 'bg-indigo-500/25 text-indigo-100 border-indigo-400/30',
      });
    }
    if (isKoperasiAuditor) {
      badges.push({
        label: 'Pengawas Koperasi',
        icon: ShoppingCart,
        color: 'bg-teal-500/25 text-teal-100 border-teal-400/30',
      });
    }
    if (isKoperasiStore) {
      badges.push({
        label: 'Manajer Toko Koperasi',
        icon: ShoppingCart,
        color: 'bg-orange-500/25 text-orange-100 border-orange-400/30',
      });
    }
    if (isKoperasi && !isKoperasiHead && !isKoperasiFinance && !isKoperasiSecretary && !isKoperasiAuditor && !isKoperasiStore) {
      badges.push({
        label: 'Pengelola Koperasi',
        icon: ShoppingCart,
        color: 'bg-amber-500/25 text-amber-100 border-amber-400/30',
      });
    }

    // ── Structural & Unit Badges ──────────────────────────────────
    if (isKurikulum) {
      badges.push({ label: 'Tim Kurikulum', icon: BookOpen, color: 'bg-purple-500/25 text-purple-100 border-purple-400/30' });
    }
    if (isKesiswaan) {
      badges.push({ label: 'Tim Kesiswaan', icon: Users, color: 'bg-pink-500/25 text-pink-100 border-pink-400/30' });
    }
    if (isSarpras) {
      badges.push({ label: 'Pengelola Sarpras', icon: Building, color: 'bg-orange-500/25 text-orange-100 border-orange-400/30' });
    }
    if (isHubin) {
      badges.push({ label: 'Hubin / PKL', icon: Briefcase, color: 'bg-teal-500/25 text-teal-100 border-teal-400/30' });
    }
    if (isKaprog) {
      badges.push({ label: 'Ketua Program Keahlian', icon: Award, color: 'bg-indigo-500/25 text-indigo-100 border-indigo-400/30' });
    }
    if (isKabeng) {
      badges.push({ label: 'Kepala Bengkel', icon: Activity, color: 'bg-rose-500/25 text-rose-100 border-rose-400/30' });
    }
    if (isToolman) {
      badges.push({ label: 'Toolman Lab', icon: Zap, color: 'bg-amber-500/25 text-amber-100 border-amber-400/30' });
    }
    if (isPembinaEskul) {
      badges.push({ label: 'Pembina Ekskul', icon: Compass, color: 'bg-indigo-500/25 text-indigo-100 border-indigo-400/30' });
    } else if (isPelatihEskul) {
      badges.push({ label: 'Pelatih Ekskul', icon: Compass, color: 'bg-rose-500/25 text-rose-100 border-rose-400/30' });
    }
    if (isBpbk) {
      badges.push({ label: 'Guru BK', icon: UserCheck, color: 'bg-emerald-500/25 text-emerald-100 border-emerald-400/30' });
    }
    if (isBkk) {
      badges.push({ label: 'Pengelola BKK', icon: Briefcase, color: 'bg-sky-500/25 text-sky-100 border-sky-400/30' });
    }
    if (isGerbang) {
      badges.push({ label: 'Petugas Gerbang', icon: ShieldCheck, color: 'bg-red-500/25 text-red-100 border-red-400/30' });
    }
    if (isTUKepala) {
      badges.push({ label: 'Kepala Tata Usaha', icon: FileText, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTUKepegawaian) {
      badges.push({ label: 'TU Kepegawaian & Dapodik', icon: FileText, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTUPersuratan) {
      badges.push({ label: 'TU Persuratan & Agenda', icon: FileText, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTUKeuangan) {
      badges.push({ label: 'TU Keuangan & SPP', icon: Wallet, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTUSarpras) {
      badges.push({ label: 'TU Sarpras & KIB', icon: Building, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTUKesiswaan) {
      badges.push({ label: 'TU Adm. Kesiswaan', icon: Users, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTUPerpustakaan) {
      badges.push({ label: 'TU Perpustakaan', icon: FileText, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTUKurikulum) {
      badges.push({ label: 'TU Adm. Kurikulum', icon: FileText, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTUHumas) {
      badges.push({ label: 'TU Humas & Front Office', icon: Users, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTUIt) {
      badges.push({ label: 'Teknisi IT & CBT', icon: FileText, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTULayananKhusus) {
      badges.push({ label: 'Layanan Khusus TU', icon: Building, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    } else if (isTU) {
      badges.push({ label: 'Staf Tata Usaha', icon: FileText, color: 'bg-violet-500/25 text-violet-100 border-violet-400/30' });
    }

    // ── Badge Pengajar Pengganti KBM (Teaching Proxy) ───────────────────
    if (isTuStaff && hasTeachingDuty) {
      badges.push({
        label: 'Guru Pengganti KBM',
        icon: Sparkles,
        color: 'bg-amber-500/25 text-amber-100 border-amber-400/30',
      });
    }

    if (badges.length === 0) {
      if (jabatan) {
        badges.push({ label: jabatan, color: 'bg-white/15 text-white border-white/20' });
      } else {
        badges.push({
          label: isTuStaff ? 'Tenaga Kependidikan' : 'Guru Mata Pelajaran',
          color: 'bg-white/15 text-white border-white/20',
        });
      }
    }
    return badges;
  }, [
    isKepsek, isWaliKelas, waliKelasNama, isPembimbingPkl, isFasilitatorP5Actual, p5ProjectCount,
    isKoperasi, isKoperasiHead, isKoperasiFinance, isKoperasiSecretary, isKoperasiAuditor, isKoperasiStore,
    isKurikulum, isKesiswaan, isPembinaEskul, isPelatihEskul, isSarpras, isHubin, isKaprog, isKabeng, isToolman, isBpbk, isBkk,
    isGerbang, isTUKepala, isTUKepegawaian, isTUPersuratan, isTUKeuangan, isTUSarpras, isTUKesiswaan, isTUPerpustakaan, isTUKurikulum, isTUHumas, isTUIt, isTULayananKhusus, isTU,
    jabatan, isTuStaff,
  ]);

  const teacherInitials = teacherIdentity.initials || 'GU';
  const nipText = teacherIdentity.nipClean;

  // Dynamic TU Tab Label & Badge (Sinkron: Staf tunggal = "TU [Bidang]", Kepala TU / Admin / Multi-bidang = "Tata Usaha")
  const tuTabMeta = useMemo(() => {
    if (isAdminRole || isTUKepala) {
      return { label: 'Tata Usaha', shortLabel: 'Tata Usaha', badge: isTUKepala ? 'KOR TU' : 'TU' };
    }
    const activeSpecialized: Array<{ label: string; shortLabel: string; badge: string }> = [];
    if (isTUKepegawaian) activeSpecialized.push({ label: 'TU Kepegawaian', shortLabel: 'TU Kepegawaian', badge: 'DAPODIK' });
    if (isTUPersuratan) activeSpecialized.push({ label: 'TU Persuratan', shortLabel: 'TU Persuratan', badge: 'SURAT' });
    if (isTUKeuangan) activeSpecialized.push({ label: 'TU Keuangan', shortLabel: 'TU Keuangan', badge: 'SPP' });
    if (isTUSarpras) activeSpecialized.push({ label: 'TU Sarpras', shortLabel: 'TU Sarpras', badge: 'KIB' });
    if (isTUKesiswaan) activeSpecialized.push({ label: 'TU Kesiswaan', shortLabel: 'TU Kesiswaan', badge: 'SISWA' });
    if (isTUPerpustakaan) activeSpecialized.push({ label: 'TU Perpustakaan', shortLabel: 'TU Perpus', badge: 'PUSTAKA' });
    if (isTUKurikulum) activeSpecialized.push({ label: 'TU Kurikulum', shortLabel: 'TU Kurikulum', badge: 'ADM KUR' });
    if (isTUHumas) activeSpecialized.push({ label: 'TU Humas', shortLabel: 'TU Humas', badge: 'HUMAS' });
    if (isTUIt) activeSpecialized.push({ label: 'TU IT & CBT', shortLabel: 'TU IT', badge: 'IT/CBT' });
    if (isTULayananKhusus) activeSpecialized.push({ label: 'TU Layanan Khusus', shortLabel: 'TU Layanan', badge: 'LAYANAN' });

    if (activeSpecialized.length === 1) {
      return activeSpecialized[0];
    }
    return { label: 'Tata Usaha', shortLabel: 'Tata Usaha', badge: 'TU' };
  }, [isAdminRole, isTUKepala, isTUKepegawaian, isTUPersuratan, isTUKeuangan, isTUSarpras, isTUKesiswaan, isTUPerpustakaan, isTUKurikulum, isTUHumas, isTUIt, isTULayananKhusus]);

  // Navigation Tabs Definition STRICTLY based on SK/Position Codes (Jabatan Nyata)
  // Urutan: 1. Beranda/Dashboard Utama > 2. Menu Jabatan > 3. Menu Umum
  const tabs = useMemo(() => {
    type NavTabDef = { id: string; label: string; fullLabel?: string; group: 'home' | 'role' | 'general'; icon: any };
    const homeTabs: NavTabDef[] = [];
    const roleTabs: NavTabDef[] = [];
    const generalTabs: NavTabDef[] = [];

    // 0. Tab khusus Admin
    if (isAdminRole && !isKepsek) {
      roleTabs.push({ id: 'admin', label: 'Admin', fullLabel: 'Ruang Kerja Admin', group: 'role', icon: ShieldCheck });
      roleTabs.push({ id: 'kepsek', label: 'Kepsek', fullLabel: 'Ruang Kerja Kepala Sekolah', group: 'role', icon: Award });
    }

    // 0.1 Tab Rapat Sekolah (Admin & Kurikulum ketika ada rapat aktif baik RapatMaster maupun Sosialisasi)
    if ((isGlobalRapatActive || isSosialisasiActive) && (isAdminRole || isKurikulum)) {
      homeTabs.push({
        id: 'sosialisasi_view',
        label: 'Rapat',
        fullLabel: 'Rapat Sekolah',
        group: 'home',
        icon: QrCode,
      });
    }

    // 1. Beranda Guru / Scan Gerbang / Overview Eksekutif Kepsek
    if (isKepsek) {
      homeTabs.push({
        id: 'ringkasan',
        label: 'Eksekutif',
        fullLabel: 'Overview Eksekutif Kepala Sekolah',
        group: 'home',
        icon: Award,
      });
    } else if (!isAdminRole) {
      homeTabs.push({
        id: 'ringkasan',
        label: isPureGerbangStaff ? 'Gerbang' : 'Beranda',
        fullLabel: isPureGerbangStaff ? 'Scan Gerbang' : (isPendidik || isEffectivePendidik) ? 'Beranda Guru' : 'Beranda Staf',
        group: 'home',
        icon: isPureGerbangStaff ? ShieldCheck : UserCheck,
      });
    }

    // 1.1 Input Manual (Khusus Petugas Gerbang / Piket)
    if ((hasGerbangDuty || isGerbang || isPureGerbangStaff) && (!isAdminRole || isEffectivePendidik) && !isKepsek) {
      homeTabs.push({
        id: 'manual_presensi',
        label: 'Input Manual',
        fullLabel: 'Input Presensi Manual',
        group: 'home',
        icon: ClipboardCheck,
      });
    }

    // 1.2 Informasi Umum (Hub Internal Sekolah: Pengumuman, Denah Sekolah, & Kotak Saran)
    generalTabs.push({
      id: 'informasi_umum',
      label: 'Informasi',
      fullLabel: 'Informasi Internal, Denah & Kotak Saran',
      group: 'general',
      icon: Globe,
    });

    // 3. Wali Kelas (Khusus Guru Wali Kelas Rombel Binaan)
    if ((isWaliKelas || Boolean(waliKelasId)) && !isKepsek) {
      roleTabs.push({
        id: 'binaan',
        label: 'Walas',
        fullLabel: waliKelasNama ? `Ruang Kerja Wali Kelas ${waliKelasNama}` : 'Ruang Kerja Wali Kelas',
        group: 'role',
        icon: GraduationCap,
      });
    }

    // 4.1 Kaprog (Ketua Program Keahlian / Jurusan & Admin)
    if ((isKaprog || isAdminRole) && !isKepsek) {
      roleTabs.push({
        id: 'kaprog',
        label: 'Kaprog',
        fullLabel: 'Ruang Kerja Ketua Program Keahlian',
        group: 'role',
        icon: Award,
      });
    }

    // 4.2 Kurikulum (Khusus Waka / Staf Kurikulum / Admin - Bukan Kaprog)
    if ((isKurikulum || (isAdminRole && !isKepsek) || can('dashboard.view.kurikulum') || can('curriculum.manage')) && !isKepsek && !isKaprog) {
      roleTabs.push({
        id: 'kurikulum',
        label: 'Kurikulum',
        fullLabel: 'Ruang Kerja Kurikulum',
        group: 'role',
        icon: BookOpen,
      });
    }

    // 4.3 Kesiswaan (Khusus Waka / Staf Kesiswaan / Admin)
    if ((isKesiswaan || (isAdminRole && !isKepsek) || can('kesiswaan.view') || can('kesiswaan.manage')) && !isKepsek) {
      roleTabs.push({
        id: 'kesiswaan',
        label: 'Kesiswaan',
        fullLabel: 'Ruang Kerja Kesiswaan',
        group: 'role',
        icon: ShieldAlert,
      });
    }

    // 4.4 Sarpras (Khusus Pengelola Sarpras / Toolman / Admin)
    if ((isSarpras || (isAdminRole && !isKepsek) || can('sarpras.view') || can('sarpras.manage')) && !isKepsek) {
      roleTabs.push({
        id: 'sarpras',
        label: 'Sarpras',
        fullLabel: 'Ruang Kerja Sarana & Prasarana',
        group: 'role',
        icon: Package,
      });
    }

    // 4.5 Hubin (Khusus Pengelola Hubin / PKL / Admin)
    if ((isHubin || (isAdminRole && !isKepsek) || can('hubin.view') || can('hubin.manage')) && !isKepsek) {
      roleTabs.push({
        id: 'hubin',
        label: 'Hubin',
        fullLabel: 'Ruang Kerja Hubin & Kemitraan',
        group: 'role',
        icon: Briefcase,
      });
    }

    // 4.6 Koperasi (Pengurus / Penerima Delegasi Ketua: Ruang Kerja Koperasi, Non-Pengurus: Koperasi Anggota)
    const isPengurusKoperasi = Boolean(
      isDelegatedChairman ||
      ((isKoperasi || isKoperasiHead || isKoperasiFinance || isKoperasiSecretary || isKoperasiAuditor || isKoperasiStore || (isAdminRole && !isKepsek) || can('coop.pos.access') || can('coop.manage')) && !isKepsek)
    );
    if (isPengurusKoperasi) {
      roleTabs.push({
        id: 'koperasi',
        label: isDelegatedChairman && !isKoperasiHead ? 'Koperasi (Plt)' : 'Koperasi',
        fullLabel: 'Ruang Kerja Pengurus Koperasi',
        group: 'role',
        icon: ShoppingCart,
      });
    } else if (!isKepsek) {
      generalTabs.push({
        id: 'koperasi-saya',
        label: 'Koperasi',
        fullLabel: 'Koperasi Saya (Anggota)',
        group: 'general',
        icon: ShoppingBag,
      });
    }

    // 4.6b Bendahara BOS / BOPD (Murni hanya untuk petugas yang di-assign BENDAHARA_BOS / BENDAHARA_BOPD, bukan TU Keuangan)
    if (isBendaharaBos || isBendaharaBopd || (isAdminRole && !isKepsek)) {
      const isBosOnly = isBendaharaBos && !isBendaharaBopd && !isAdminRole;
      const isBopdOnly = isBendaharaBopd && !isBendaharaBos && !isAdminRole;
      roleTabs.push({
        id: 'bendahara',
        label: isBosOnly ? 'BOS' : isBopdOnly ? 'BOPD' : 'BOS/BOPD',
        fullLabel: isBosOnly ? 'Ruang Kerja Bendahara BOS' : isBopdOnly ? 'Ruang Kerja Bendahara BOPD' : 'Ruang Kerja Bendahara BOS/BOPD',
        group: 'role',
        icon: Wallet,
      });
    }

    // 4.7 Konseling / BPBK (Khusus Guru BK / Konselor / Admin)
    if ((isBpbk || (isAdminRole && !isKepsek) || can('bpbk.view') || can('bpbk.manage')) && !isKepsek) {
      roleTabs.push({
        id: 'bpbk',
        label: 'BP/BK',
        fullLabel: 'Ruang Kerja Bimbingan Konseling',
        group: 'role',
        icon: HeartHandshake,
      });
    }

    // 4.8 BKK (Bursa Kerja Khusus & Penyaluran Alumni)
    if ((isBkk || (isAdminRole && !isKepsek) || can('dashboard.view.bkk') || can('bkk.view') || can('hubin.view') || can('hubin.manage')) && !isKepsek) {
      roleTabs.push({
        id: 'bkk',
        label: 'BKK',
        fullLabel: 'Ruang Kerja Bursa Kerja Khusus',
        group: 'role',
        icon: Award,
      });
    }

    // 4.9 Toolman (Teknisi Peralatan & Laboratorium / Bengkel)
    if ((isToolman || isKabeng || (isAdminRole && !isKepsek) || can('sarpras.view') || can('sarpras.manage')) && !isKepsek) {
      roleTabs.push({
        id: 'toolman',
        label: 'Toolman',
        fullLabel: 'Ruang Kerja Toolman / Bengkel',
        group: 'role',
        icon: Wrench,
      });
    }

    // 4.10 Ekstrakurikuler (Pembina Ekskul, Pelatih Guru Internal & Kesiswaan)
    if ((isPembinaEskul || isPelatihEskul || isKesiswaan || (isAdminRole && !isKepsek) || can('kesiswaan.view') || can('kesiswaan.manage')) && !isKepsek) {
      roleTabs.push({
        id: 'ekskul',
        label: 'Ekskul',
        fullLabel: 'Ruang Kerja Ekstrakurikuler',
        group: 'role',
        icon: Compass,
      });
    }

    // 4.10b Tim Ketarunaan (Pembina Taruna, Kesiswaan & Admin — Piket tidak memiliki akses)
    if ((isKetarunaan || isKesiswaan || (isAdminRole && !isKepsek) || can('dashboard.view.kesiswaan')) && !isKepsek) {
      roleTabs.push({
        id: 'ketarunaan',
        label: 'Ketarunaan',
        fullLabel: 'Ruang Kerja Tim Ketarunaan',
        group: 'role',
        icon: Medal,
      });
    }

    // 4.10c Pembiasaan Dhuha (Pembina Rohis, Kesiswaan & Admin)
    if ((isPembinaDhuha || isKesiswaan || (isAdminRole && !isKepsek) || can('dashboard.view.kesiswaan')) && !isKepsek) {
      roleTabs.push({
        id: 'dhuha',
        label: 'Dhuha',
        fullLabel: 'Ruang Kerja Pembiasaan Dhuha',
        group: 'role',
        icon: Moon,
      });
    }

    // 4.10d Ekologi & Adiwiyata (Hanya Koordinator/Pembina Ekologi terdaftar, Kesiswaan & Admin)
    if ((isEkologi || isKesiswaan || (isAdminRole && !isKepsek) || can('dashboard.view.ekologi')) && !isKepsek) {
      roleTabs.push({
        id: 'ekologi',
        label: 'Ekologi',
        fullLabel: 'Ruang Kerja Ekologi & Adiwiyata',
        group: 'role',
        icon: Leaf,
      });
    }

    // 4.11 Pembimbing PKL: Murni hanya untuk guru yang terdaftar di plotting PKL
    if (isPembimbingPkl && !isKepsek) {
      roleTabs.push({
        id: 'pembimbing_pkl',
        label: 'Bimbing PKL',
        fullLabel: 'Ruang Kerja Pembimbing PKL',
        group: 'role',
        icon: Briefcase,
      });
    }

    // 4.12 Pos Satpam & Gerbang Keamanan
    if ((isGerbang || isPureGerbangStaff || hasGerbangDuty || (isAdminRole && !isKepsek) || can('attendance.gate.scan')) && !isKepsek && !isPureGerbangStaff) {
      roleTabs.push({
        id: 'satpam',
        label: 'Gerbang',
        fullLabel: 'Pos Satpam & Gerbang',
        group: 'role',
        icon: ShieldCheck,
      });
    }

    // 5. Fasilitator P5 (Khusus Guru Fasilitator Projek P5)
    if (isFasilitatorP5Actual && !isKepsek) {
      roleTabs.push({ id: 'p5_projek', label: 'P5', fullLabel: 'Ruang Kerja Fasilitator P5', group: 'role', icon: Sparkles });
    }

    // 10. Tab Tata Usaha Terpadu (1 Shell Capability-Driven untuk seluruh jabatan TU termasuk Staf TU dasar)
    if ((isTuStaff || isTU || isTUKepala || isTUPersuratan || isTUKepegawaian || isTUKeuangan || isTUSarpras || isTUKesiswaan || isTUPerpustakaan || isTUKurikulum || isTUHumas || isTUIt || isTULayananKhusus || (isAdminRole && !isKepsek)) && !isKepsek) {
      roleTabs.push({
        id: 'kepegawaian',
        label: tuTabMeta.shortLabel || 'Tata Usaha',
        fullLabel: `Ruang Kerja ${tuTabMeta.label || 'Tata Usaha'}`,
        group: 'role',
        icon: Building,
      });
    }

    // 11. Piket & Gerbang: Murni hanya untuk guru yang terdaftar dalam jadwal piket atau petugas keamanan gerbang (bukan Kaprog/Kepsek)
    const canAccessPiket = isPureGerbangStaff || (isPiketGuruActual && !isKepsek && !isKaprog);
    if (canAccessPiket) {
      roleTabs.push({
        id: 'kelola',
        label: isPureGerbangStaff ? 'Keamanan' : 'Piket',
        fullLabel: isPureGerbangStaff ? 'Pos Keamanan' : 'Ruang Kerja Piket Guru',
        group: 'role',
        icon: isPureGerbangStaff ? ShieldCheck : ClipboardList,
      });
    }

    // 12. Profil Pengguna / Guru / Staf
    generalTabs.push({
      id: 'profil',
      label: 'Profil',
      fullLabel: isKepsek ? 'Profil Kepala Sekolah' : (isAdminRole && !isPendidik ? 'Profil Akun' : 'Profil Guru'),
      group: 'general',
      icon: User,
    });

    return [...homeTabs, ...roleTabs, ...generalTabs];
  }, [
    isAdminRole,
    isPureGerbangStaff,
    hasGerbangDuty,
    isGerbang,
    isTuStaff,
    isKurikulum,
    isWaliKelas,
    waliKelasNama,
    isKesiswaan,
    isKepsek,
    isPendidik,
    isEffectivePendidik,
    hasTeachingDuty,
    can,
    isPembimbingPkl,
    isKaprog,
    isFasilitatorP5Actual,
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
    isTU,
    tuTabMeta,
    isPiketGuruActual,
    isSarpras,
    isHubin,
    isKoperasi,
    isDelegatedChairman,
    isKoperasiHead,
    isKoperasiFinance,
    isKoperasiSecretary,
    isKoperasiAuditor,
    isKoperasiStore,
    isBpbk,
    isBkk,
    isToolman,
    isKabeng,
    isPembinaEskul,
    isPelatihEskul,
    isKetarunaan,
    isPembinaDhuha,
    isEkologi,
    isSosialisasiActive,
    isMyAttendanceDone,
  ]);

  const prevScrolledTabRef = React.useRef<string>(activeTab);

  useEffect(() => {
    const el = desktopNavScrollRef.current;
    if (!el) return;

    let rafId: number | null = null;
    const scheduleUpdate = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        updateDesktopNavScrollState();
      });
    };

    scheduleUpdate();
    if (prevScrolledTabRef.current !== activeTab) {
      prevScrolledTabRef.current = activeTab;
      const activeBtn = el.querySelector<HTMLElement>('[data-nav-tab-active="true"]');
      if (activeBtn) {
        activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    }

    const handleScroll = () => scheduleUpdate();
    el.addEventListener('scroll', handleScroll, { passive: true });
    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => scheduleUpdate())
      : null;
    resizeObserver?.observe(el);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', handleScroll);
      resizeObserver?.disconnect();
    };
  }, [tabs.length, activeTab, updateDesktopNavScrollState]);

  // Normalisasi tab aktif jika tab di URL tidak termasuk dalam daftar kapabilitas user
  useEffect(() => {
    // Tab binaan, kepsek, kaprog, kepegawaian, pembimbing_pkl, dan peran struktural lainnya valid jika user memiliki hak tersebut
    if (activeTab === 'ringkasan' || activeTab === 'informasi_umum' || activeTab === 'kotak_saran' || activeTab === 'denah' || activeTab === 'profil' || activeTab === 'koperasi-saya' || activeTab === 'rapat') return;
    if (activeTab === 'sosialisasi_view' && (isGlobalRapatActive || isSosialisasiActive) && (isAdminRole || isKurikulum)) return;
    if (activeTab === 'binaan' && (isWaliKelas || Boolean(waliKelasId))) return;
    if (activeTab === 'kepsek' && (isKepsek || isAdminRole)) return;
    if (activeTab === 'kaprog' && (isKaprog || isAdminRole)) return;
    if (activeTab === 'kepegawaian' && (isTuStaff || isTUKepala || isTUPersuratan || isTUKepegawaian || isTUKeuangan || isTUSarpras || isTU || isAdminRole)) return;
    if (activeTab === 'pembimbing_pkl' && isPembimbingPkl) return;
    if (activeTab === 'kelola' && !isKaprog && (isPiketGuruActual || isPureGerbangStaff)) return;
    if (activeTab === 'hubin' && (isHubin || isAdminRole || can('hubin.view') || can('hubin.manage') || can('dashboard.view.hubin'))) return;
    if (activeTab === 'kurikulum' && !isKaprog && (isKurikulum || isAdminRole || can('dashboard.view.kurikulum') || can('curriculum.manage'))) return;
    if (activeTab === 'kesiswaan' && (isKesiswaan || isAdminRole || can('kesiswaan.view') || can('kesiswaan.manage'))) return;
    if (activeTab === 'sarpras' && (isSarpras || isAdminRole || can('sarpras.view') || can('sarpras.manage'))) return;
    if (activeTab === 'bpbk' && (isBpbk || isAdminRole || can('bpbk.view') || can('bpbk.manage'))) return;
    if (activeTab === 'bkk' && (isBkk || isHubin || isAdminRole || can('bkk.view') || can('bkk.manage') || can('hubin.view'))) return;
    if (activeTab === 'toolman' && (isToolman || isKabeng || isAdminRole || can('sarpras.view') || can('sarpras.manage'))) return;
    if (activeTab === 'ekskul' && (isPembinaEskul || isPelatihEskul || isKesiswaan || isAdminRole || can('kesiswaan.view') || can('kesiswaan.manage'))) return;
    if (activeTab === 'koperasi' && (isKoperasi || isDelegatedChairman || isAdminRole || can('coop.pos.access') || can('coop.manage'))) return;
    if (activeTab === 'bendahara' && (isBendaharaBos || isBendaharaBopd || isAdminRole || isKepsek)) return;
    if (activeTab === 'satpam' && (hasGerbangDuty || isGerbang || isPureGerbangStaff || isAdminRole || can('attendance.gate.scan'))) return;

    // Tunggu sampai tabs siap sebelum melakukan fallback
    if (tabs.length === 0) return;

    if (!tabs.some(t => t.id === activeTab)) {
      const fallback = tabs.some(t => t.id === defaultTabId) ? defaultTabId : tabs[0].id;
      if (fallback && fallback !== activeTab) {
        setSearchParams({ tab: fallback }, { replace: true });
      }
    }
  }, [tabs, activeTab, defaultTabId, setSearchParams, isWaliKelas, waliKelasId, isKaprog, isBpbk, isTuStaff, isTUKepala, isTUPersuratan, isTUKepegawaian, isTUKeuangan, isTUSarpras, isTU, isAdminRole, isPembimbingPkl, isPembinaEskul, isPelatihEskul, isPiketGuruActual, isPureGerbangStaff]);

  // ── 6. Quick Actions ──────────────────────────────────────────────────────────
  const quickActions = useMemo(() => {
    const actions: QuickAction[] = [];

    if (isMeetingScanAvailable) {
      actions.push({
        label: isMyAttendanceDone ? 'Rapat (Hadir)' : 'Scan QR Rapat',
        icon: QrCode,
        onClick: () => setIsScanSosialisasiOpen(true),
        color: 'violet' as any,
      });
    }

    actions.push({
      label: 'Absensi Kelas',
      icon: CheckCircle2,
      onClick: () => {
        const sesiHariIni = timelineItems.find((item: any) => item.isLive) || timelineItems.find((item: any) => !item.isFinished) || timelineItems[0];
        const rawSesi = sesiHariIni?.session || sesiHariIni?._raw || sesiHariIni?.raw;
        if (rawSesi) {
          setSelectedSesi(rawSesi);
        } else {
          toast('Belum ada sesi KBM aktif. Mengarahkan ke Manajemen Sesi...', { icon: 'ℹ️' });
          navigate('/attendance/ops?tab=sesi');
        }
      },
      color: 'emerald'
    });

    actions.push({
      label: 'Jurnal KBM',
      icon: BookOpen,
      onClick: () => {
        const sesiHariIni = timelineItems.find((item: any) => item.isLive) || timelineItems.find((item: any) => !item.isFinished) || timelineItems[0];
        const rawSesi = sesiHariIni?.session || sesiHariIni?._raw || sesiHariIni?.raw;
        if (rawSesi) {
          setSessionForJournal(rawSesi);
          setJournalModalOpen(true);
        } else {
          toast('Belum ada sesi KBM aktif. Mengarahkan ke Manajemen Sesi...', { icon: 'ℹ️' });
          navigate('/attendance/ops?tab=sesi');
        }
      },
      color: 'indigo'
    });

    actions.push({
      label: 'Input Pelanggaran',
      icon: AlertTriangle,
      onClick: () => setCatatModalOpen(true),
      color: 'rose'
    });

    actions.push({
      label: 'Kehadiran Saya',
      icon: User,
      onClick: () => navigate('/attendance/my-attendance'),
      color: 'blue'
    });

    if (isPendidik || isEffectivePendidik || hasTeachingDuty) {
      actions.push({
        label: 'Rekap Mapel',
        icon: FileText,
        onClick: () => setSearchParams({ tab: 'ringkasan', subtab: 'rekap' }, { replace: true }),
        color: 'emerald'
      });
    }

    return actions;
  }, [timelineItems, navigate, isPendidik, isEffectivePendidik, hasTeachingDuty, isMeetingScanAvailable, isGlobalRapatActive, isMyAttendanceDone]);

  // PORTAL MODE REDIRECT
  if (dashboardMode === 'portal') {
    return (
      <>
        {/* Banner Presensi Rapat / Sosialisasi Global Portal Mode */}
        {shouldShowSosialisasiBanner && effectiveRapatSession && (
          <div className="mb-4 p-3.5 bg-gradient-to-r from-violet-600/15 via-indigo-600/15 to-purple-600/15 dark:from-violet-950/60 dark:via-indigo-950/60 dark:to-purple-950/50 border border-violet-300 dark:border-violet-700/80 rounded-2xl flex items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={cn(
                "w-9 h-9 rounded-xl flex items-center justify-center font-bold shrink-0 shadow-xs",
                isMyAttendanceDone ? "bg-emerald-500 text-white" : "bg-violet-600 text-white"
              )}>
                {isMyAttendanceDone ? <CheckCircle2 size={18} /> : <QrCode size={18} />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200">
                    Rapat Sekolah
                  </span>
                  <span className="text-xs font-bold truncate text-slate-900 dark:text-white">
                    {effectiveRapatSession.nama_acara}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {isMyAttendanceDone ? "Status: Sudah Hadir" : "Wajib Presensi • Ketuk tombol scan"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsScanSosialisasiOpen(true)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-violet-600 text-white active:scale-95 cursor-pointer"
              >
                {isMyAttendanceDone ? "Status" : "Scan QR"}
              </button>
              <button
                type="button"
                onClick={handleDismissSosialisasi}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                title="Tutup banner ini"
                aria-label="Tutup banner"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        <StaffPortalAppLauncher
          user={user}
          jabatanLabel={jabatanLabel}
          isWaliKelas={isWaliKelas}
          waliKelasId={waliKelasId}
          absentStudentsCount={absentStudents.length}
          quickActions={quickActions}
          onSwitchToDesktop={() => handleToggleMode('desktop')}
          onOpenJurnalModal={() => {
            const sesiHariIni = timelineItems.find((item: any) => item.isLive) || timelineItems.find((item: any) => !item.isFinished) || timelineItems[0];
            const rawSesi = sesiHariIni?.session || sesiHariIni?._raw || sesiHariIni?.raw;
            if (rawSesi) {
              setSessionForJournal(rawSesi);
              setJournalModalOpen(true);
            } else {
              toast('Belum ada sesi KBM aktif. Mengarahkan ke Manajemen Sesi...', { icon: 'ℹ️' });
              navigate('/attendance/ops?tab=sesi');
            }
          }}
          onOpenAbsenGuruModal={() => {
            const sesiHariIni = timelineItems.find((item: any) => item.isLive) || timelineItems.find((item: any) => !item.isFinished) || timelineItems[0];
            const rawSesi = sesiHariIni?.session || sesiHariIni?._raw || sesiHariIni?.raw;
            if (rawSesi) {
              setSelectedSesi(rawSesi);
            } else {
              toast('Belum ada sesi KBM aktif. Mengarahkan ke Absensi Kelas...', { icon: 'ℹ️' });
              navigate('/attendance/ops?tab=sesi');
            }
          }}
          onOpenCatatPelanggaranModal={() => setCatatModalOpen(true)}
          onOpenTindakMasalModal={() => setTindakMasalModalOpen(true)}
        />

        {/* Modals */}
        {journalModalOpen && sessionForJournal && (
          <Suspense fallback={null}>
            <JurnalKbmModal
              isOpen={journalModalOpen}
              onClose={() => { setJournalModalOpen(false); setSessionForJournal(null); }}
              sesiId={sessionForJournal?.session?.id || sessionForJournal?.sesi_id || sessionForJournal?.id || ''}
              sesi={sessionForJournal}
              initialData={
                sessionForJournal?.progres_materi ||
                sessionForJournal?.session?.progres ||
                sessionForJournal?.progres ||
                (sessionForJournal?.session?.jurnal_kbm
                  ? {
                      judul_materi: sessionForJournal.session.jurnal_kbm.judul_materi || sessionForJournal.session.jurnal_kbm.materi,
                      deskripsi: sessionForJournal.session.jurnal_kbm.deskripsi || sessionForJournal.session.jurnal_kbm.catatan,
                      pencapaian_persen: sessionForJournal.session.jurnal_kbm.pencapaian_persen,
                      kendala: sessionForJournal.session.jurnal_kbm.kendala,
                    }
                  : undefined)
              }
            />
          </Suspense>
        )}
        {selectedSesi && (
          <Suspense fallback={null}>
            <Modal isOpen={!!selectedSesi} onClose={() => setSelectedSesi(null)} title="Presensi Sesi KBM">
              <Suspense fallback={<div className="py-8 flex justify-center"><Loader /></div>}>
                <SesiAttendanceList sesiId={selectedSesi.id} sesi={selectedSesi} />
              </Suspense>
            </Modal>
          </Suspense>
        )}
        {catatModalOpen && (
          <React.Suspense fallback={null}>
            <CatatPelanggaranModal isOpen={catatModalOpen} onClose={() => setCatatModalOpen(false)} />
          </React.Suspense>
        )}
        {tindakMasalModalOpen && (
          <React.Suspense fallback={null}>
            <TindakMasalPelanggaranModal isOpen={tindakMasalModalOpen} onClose={() => setTindakMasalModalOpen(false)} />
          </React.Suspense>
        )}

        {/* Modal Scanner QR Presensi Rapat & Sosialisasi (Portal Mode) */}
        {isScanSosialisasiOpen && (
          <Suspense fallback={null}>
            <TeacherSosialisasiScanModal
              isOpen={isScanSosialisasiOpen}
              onClose={() => setIsScanSosialisasiOpen(false)}
              guruId={guruId || user?.id || ''}
              guruNama={teacherIdentity.namaLengkapGelar || teacherIdentity.nama || user?.full_name || 'Pengguna'}
              guruNip={teacherIdentity.nipClean}
              tenantId={user?.tenant_id}
              activeSession={effectiveRapatSession}
              isAlreadyAttended={isMyAttendanceDone}
              waktuHadir={myAttendanceItem?.waktu_hadir}
              onSuccess={handleRefreshMeetingAttendance}
            />
          </Suspense>
        )}
      </>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 pb-24 lg:pb-8 text-slate-800 dark:text-slate-100">
      
      {/* ────────────────────────────────────────────────────────────────────────── */}
      {/* TOP INTEGRATED HERO BANNER CARD & TAB NAV (Desktop: Always | Mobile: Hidden to conserve vertical space) */}
      {/* ────────────────────────────────────────────────────────────────────────── */}
      {(() => {
        // SSOT: Membaca palet warna langsung dari EcosystemColorTokens (bottomNavEcosystems.config.ts)
        // sehingga 1 perubahan warna otomatis sinkron antara Mode HP, BottomNav, Drawer, & Hero Desktop.
        const heroTokens = getEcosystemTokens(resolveEcosystemFromTab(activeTab));

        return (
      <div
        className={cn(
          "hidden md:block p-4 sm:p-6 rounded-3xl border text-white shadow-xl shadow-slate-900/15 space-y-4 relative overflow-hidden transition-all duration-500",
          heroTokens.heroBorder
        )}
        style={{ background: heroTokens.heroBg }}
      >
        {/* Subtle Executive Highlight */}
        <div
          className="pointer-events-none absolute inset-0 transition-all duration-500"
          style={{ background: heroTokens.heroGlow }}
          aria-hidden="true"
        />
        {/* Header Row: Foto Guru, Title, Jabatan, NIP & Presensi Kegiatan Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-4 min-w-0">
            <PersonPhoto
              name={teacherIdentity.namaLengkapGelar || teacherIdentity.nama || user?.full_name || ''}
              foto={
                teacherIdentity.fotoUrl ||
                guruProfile?.foto ||
                user?.profile_photo_url ||
                (user?.guru_profile as any)?.foto_url ||
                (user?.guru_profile as any)?.foto ||
                null
              }
              variant="portrait"
              size="sm"
              className="border-white/25 shadow-md"
            />
            <div className="space-y-1 min-w-0">
            {/* 1. NAMA */}
            <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-white tracking-tight drop-shadow-xs">
              {teacherIdentity.namaLengkapGelar || teacherIdentity.nama || user?.full_name || ''}
            </h1>

            {/* 2. NIP */}
            {nipText && nipText !== '-' && (
              <div className="pt-0.5">
                <span className="inline-block text-[11px] sm:text-xs font-mono font-bold text-slate-200 bg-white/10 backdrop-blur-md px-2.5 py-0.5 rounded-lg border border-white/15">
                  NIP: {nipText}
                </span>
              </div>
            )}

            {/* 3. JABATAN / PERAN (BADGES MODERN) */}
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              {peranBadges.map((badge, idx) => {
                const IconComponent = badge.icon;
                return (
                  <span
                    key={idx}
                    className={cn(
                      "inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold px-2.5 py-0.5 rounded-lg border backdrop-blur-md shadow-xs select-none",
                      badge.color
                    )}
                  >
                    {IconComponent && <IconComponent size={12} className="shrink-0 text-current opacity-90" />}
                    <span>{badge.label}</span>
                  </span>
                );
              })}
            </div>
            </div>
          </div>

          {/* Right Quick Actions: Denah, Kotak Saran & Presensi Kegiatan */}
          <div className="flex items-center gap-2 flex-wrap shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                useMobileSubtabSidebarStore.getState().close();
                setSearchParams({ tab: 'informasi_umum', subtab: 'denah' }, { replace: true });
              }}
              title="Buka Denah Sekolah & Pembagian Rapor"
              className={cn(
                "px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border backdrop-blur-md transition-all cursor-pointer active:scale-95",
                activeTab === 'informasi_umum' && searchParams.get('subtab') === 'denah'
                  ? "bg-white text-slate-900 border-white shadow-sm"
                  : "bg-white/10 hover:bg-white/20 text-white border-white/20"
              )}
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Denah</span>
            </button>
            <button
              type="button"
              onClick={() => {
                useMobileSubtabSidebarStore.getState().close();
                setSearchParams({ tab: 'informasi_umum', subtab: 'kotak_saran' }, { replace: true });
              }}
              title="Buka Kotak Saran & Aspirasi Internal"
              className={cn(
                "px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border backdrop-blur-md transition-all cursor-pointer active:scale-95",
                activeTab === 'informasi_umum' && searchParams.get('subtab') === 'kotak_saran'
                  ? "bg-white text-slate-900 border-white shadow-sm"
                  : "bg-white/10 hover:bg-white/20 text-white border-white/20"
              )}
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Saran</span>
            </button>
            {(isWaliKelas || isPetugasKelas) && (
              <button
                type="button"
                onClick={() => {
                  if (isWaliKelas) {
                    useMobileSubtabSidebarStore.getState().close();
                    setSearchParams({ tab: 'binaan', subtab: 'kegiatan' }, { replace: true });
                  } else {
                    navigate('/attendance/ops?tab=sesi&subtab=kegiatan');
                  }
                }}
                className="group relative px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-black text-xs flex items-center gap-2.5 shrink-0 shadow-md shadow-amber-950/30 border border-amber-300/30 transition-all duration-200 active:scale-95 cursor-pointer"
              >
                <div className="p-1.5 rounded-xl bg-white/20 backdrop-blur-md border border-white/20 group-hover:scale-110 transition-transform">
                  <Flag className="w-4 h-4 text-white" />
                </div>
                <div className="text-left">
                  <span className="text-[9px] font-black text-amber-100 uppercase tracking-wider block">
                    PRESENSI KEGIATAN
                  </span>
                  <span className="text-xs font-black text-white tracking-tight group-hover:underline">
                    Apel, Upacara &amp; Pembiasaan ➔
                  </span>
                </div>
              </button>
            )}
          </div>
        </div>

        {/* Tab Navigation Row Inset (Desktop) dengan Tombol Geser Kiri / Kanan */}
        <div className="hidden md:flex items-center gap-1.5 p-1.5 rounded-2xl bg-slate-950/80 backdrop-blur-md border border-white/10 relative z-10 shadow-lg">
          <button
            type="button"
            onClick={() => scrollDesktopNav('left')}
            disabled={!canScrollNavLeft}
            aria-label="Geser navigasi dashboard ke kiri"
            title="Geser ke kiri"
            className={cn(
              "w-8 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-all select-none",
              canScrollNavLeft
                ? "bg-white/10 hover:bg-white/20 text-white border-white/15 cursor-pointer active:scale-95 shadow-xs"
                : "bg-transparent text-slate-600 border-transparent opacity-35 cursor-default"
            )}
          >
            <ChevronLeft size={16} />
          </button>

          <div
            ref={desktopNavScrollRef}
            className="flex-1 min-w-0 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar scroll-smooth"
          >
            {tabs.map((tab, idx) => {
              const TabIcon = tab.icon;
              const isTabActive = activeTab === tab.id;

              // ── Aksen Warna Dinamis Tab Role Desktop Sesuai Ekosistem Divisi ──
              const getTabActiveStyle = (tId: string) => {
                switch (tId) {
                  case 'kaprog':
                    return { button: "bg-slate-900 text-amber-400 border border-amber-500/50 shadow-md shadow-amber-950/50", icon: "text-amber-400" };
                  case 'hubin':
                    return { button: "bg-slate-900 text-orange-400 border border-orange-500/50 shadow-md shadow-orange-950/50", icon: "text-orange-400" };
                  case 'pembimbing_pkl':
                    return { button: "bg-slate-900 text-teal-400 border border-teal-500/50 shadow-md shadow-teal-950/50", icon: "text-teal-400" };
                  case 'bkk':
                    return { button: "bg-slate-900 text-cyan-400 border border-cyan-500/50 shadow-md shadow-cyan-950/50", icon: "text-cyan-400" };
                  case 'binaan':
                    return { button: "bg-slate-900 text-sky-400 border border-sky-500/50 shadow-md shadow-sky-950/50", icon: "text-sky-400" };
                  case 'kesiswaan':
                  case 'ekskul':
                  case 'kelola':
                  case 'satpam':
                    return { button: "bg-slate-900 text-rose-400 border border-rose-500/50 shadow-md shadow-rose-950/50", icon: "text-rose-400" };
                  case 'sarpras':
                  case 'toolman':
                    return { button: "bg-slate-900 text-teal-400 border border-teal-500/50 shadow-md shadow-teal-950/50", icon: "text-teal-400" };
                  case 'kepegawaian':
                    return { button: "bg-slate-900 text-indigo-400 border border-indigo-500/50 shadow-md shadow-indigo-950/50", icon: "text-indigo-400" };
                  case 'bpbk':
                    return { button: "bg-slate-900 text-purple-400 border border-purple-500/50 shadow-md shadow-purple-950/50", icon: "text-purple-400" };
                  case 'koperasi':
                  case 'koperasi-saya':
                  case 'kurikulum':
                    return { button: "bg-slate-900 text-emerald-400 border border-emerald-500/50 shadow-md shadow-emerald-950/50", icon: "text-emerald-400" };
                  case 'admin':
                  case 'kepsek':
                    return { button: "bg-slate-900 text-indigo-300 border border-indigo-400/50 shadow-md shadow-indigo-950/50", icon: "text-indigo-300" };
                  case 'ringkasan':
                  default:
                    return { button: "bg-slate-900 text-blue-400 border border-blue-500/50 shadow-md shadow-blue-950/50", icon: "text-blue-400" };
                }
              };

              const activeStyle = getTabActiveStyle(tab.id);

              const showGroupDivider = idx > 0 && tabs[idx - 1]?.group !== tab.group;

              return (
                <React.Fragment key={tab.id || `tab-idx-${idx}`}>
                  {showGroupDivider && (
                    <div
                      className="h-5 w-px bg-white/20 mx-1 shrink-0"
                      aria-hidden="true"
                      title={tab.group === 'role' ? 'Menu Jabatan' : 'Menu Umum'}
                    />
                  )}
                  <button
                    type="button"
                    data-nav-tab-active={isTabActive ? 'true' : undefined}
                    onClick={() => handleTabChange(tab.id)}
                    title={tab.fullLabel || tab.label}
                    className={cn(
                      "px-3.5 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 select-none",
                      isTabActive
                        ? activeStyle.button
                        : "text-slate-300 hover:text-white hover:bg-white/10"
                    )}
                  >
                    <TabIcon size={15} className={isTabActive ? activeStyle.icon : "text-slate-400"} />
                    <span>{tab.label}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => scrollDesktopNav('right')}
            disabled={!canScrollNavRight}
            aria-label="Geser navigasi dashboard ke kanan"
            title="Geser ke kanan"
            className={cn(
              "w-8 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-all select-none",
              canScrollNavRight
                ? "bg-white/10 hover:bg-white/20 text-white border-white/15 cursor-pointer active:scale-95 shadow-xs"
                : "bg-transparent text-slate-600 border-transparent opacity-35 cursor-default"
            )}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
        );
      })()}

      {/* ────────────────────────────────────────────────────────────────── */}
      {/* ── BANNER RAPAT SEKOLAH / SOSIALISASI PLATFORM (MUNCUL SAAT AKTIF & BISA DITUTUP) ── */}
      {/* ────────────────────────────────────────────────────────────────── */}
      {shouldShowSosialisasiBanner && effectiveRapatSession && (
        <div className="p-3.5 sm:p-4 bg-gradient-to-r from-violet-600/15 via-indigo-600/15 to-purple-600/15 dark:from-violet-950/60 dark:via-indigo-950/60 dark:to-purple-950/50 border border-violet-300 dark:border-violet-700/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className={cn(
              "w-10 h-10 rounded-xl flex items-center justify-center font-bold shrink-0 shadow-xs",
              isMyAttendanceDone ? "bg-emerald-500 text-white" : "bg-violet-600 text-white"
            )}>
              {isMyAttendanceDone ? <CheckCircle2 size={22} /> : <QrCode size={22} />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-violet-100 dark:bg-violet-900/60 text-violet-800 dark:text-violet-200">
                  Rapat Sekolah
                </span>
                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  {effectiveRapatSession.nama_acara}
                </h4>
                <span className={cn(
                  "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase",
                  isMyAttendanceDone
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 animate-pulse"
                )}>
                  {isMyAttendanceDone ? "Sudah Hadir" : "Wajib Presensi"}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {isMyAttendanceDone
                  ? `Kehadiran Anda tercatat pada ${myAttendanceItem?.waktu_hadir ? new Date(myAttendanceItem.waktu_hadir).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : 'rapat ini'}`
                  : `${effectiveRapatSession.tempat} • Pukul ${effectiveRapatSession.waktu_mulai}${effectiveRapatSession.waktu_selesai ? ` - ${effectiveRapatSession.waktu_selesai}` : ''} WIB`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            {(isAdminRole || isKurikulum) && (
              <button
                type="button"
                onClick={() => handleTabChange('sosialisasi_view')}
                className="px-3 py-2 rounded-xl text-xs font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-100/50 dark:hover:bg-violet-900/30 transition-all cursor-pointer"
              >
                Kelola Rapat
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsScanSosialisasiOpen(true)}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95",
                isMyAttendanceDone
                  ? "bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50"
                  : "bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-600/30 font-extrabold"
              )}
            >
              <QrCode size={16} />
              <span>{isMyAttendanceDone ? "Lihat Status Presensi" : "Scan QR Presensi"}</span>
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

      {/* ────────────────────────────────────────────────────────────────── */}
      {/* TAB CONTENT AREA (Keep-Alive Lazy-Mount Engine: 0ms Switch)       */}
      {/* ────────────────────────────────────────────────────────────────── */}
      <div className="w-full min-w-0">
        {/* 🌐 TAB INFORMASI UMUM (HUB INTERNAL: PENGUMUMAN, DENAH SEKOLAH, & KOTAK SARAN) */}
        {visitedTabs.has('informasi_umum') && (
          <div
            key="tab-informasi_umum"
            role="tabpanel"
            aria-hidden={activeTab !== 'informasi_umum'}
            className={cn("w-full min-w-0", activeTab === 'informasi_umum' ? "block" : "hidden")}
          >
            <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
              <InformasiUmumDashboardTab highlightKelasNama={waliKelasNama || undefined} />
            </Suspense>
          </div>
        )}
        {/* ⚡ TAB KELOLA RAPAT SOSIALISASI (HANYA UNTUK ADMIN & KURIKULUM) */}
        {(isAdminRole || isKurikulum) && visitedTabs.has('sosialisasi_view') && (
          <div 
            key="tab-sosialisasi_view"
            role="tabpanel"
            aria-hidden={activeTab !== 'sosialisasi_view'}
            className={cn("w-full min-w-0", activeTab === 'sosialisasi_view' ? "block" : "hidden")}
          >
            <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
              <RapatSosialisasiPanel />
            </Suspense>
          </div>
        )}
        {/* 📋 TAB MANAJEMEN RAPAT & NOTULASI UNIVERSAL (AKSES DIRECT DARI ACTION HUB UNTUK NOTULIS / PIMPINAN / STAF) */}
        {visitedTabs.has('rapat') && (
          <div
            key="tab-rapat"
            role="tabpanel"
            aria-hidden={activeTab !== 'rapat'}
            className={cn("w-full min-w-0 space-y-3", activeTab === 'rapat' ? "block" : "hidden")}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleTabChange('ringkasan')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <span>← Kembali ke Beranda</span>
              </button>
            </div>
            <Suspense fallback={<div className="py-20 flex justify-center"><Loader /></div>}>
              <RapatManagementView />
            </Suspense>
          </div>
        )}
        {/* 📌 TAB 1: OVERVIEW EKSEKUTIF (KEPSEK) ATAU BERANDA GURU / STAF */}
        {visitedTabs.has('ringkasan') && (
          <EcosystemProvider ecosystem={isKepsek ? 'kepsek' : isPureGerbangStaff ? 'satpam' : 'portal'} as={React.Fragment}>
            <div 
            key="tab-ringkasan"
            role="tabpanel"
            aria-hidden={activeTab !== 'ringkasan'}
            className={cn("w-full min-w-0", activeTab === 'ringkasan' ? "block" : "hidden")}
          >
            {isKepsek ? (
              <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
                <KepalaSekolahDashboard />
              </Suspense>
            ) : isPureGerbangStaff ? (
              <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
                <SatpamDashboard />
              </Suspense>
            ) : (
              <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
                <StaffBerandaTab
                  user={user}
                  guruId={guruId}
                  guruNama={teacherIdentity.namaLengkapGelar || teacherIdentity.nama || user?.full_name || ''}
                  waliKelasNama={waliKelasNama}
                  waliKelasId={waliKelasId}
                  isWaliKelas={isWaliKelas}
                  isPembimbingPkl={isPembimbingPkl}
                  isKaprog={isKaprog}
                  kaprogJurusan={kaprogJurusan}
                  hasGerbangDuty={hasGerbangDuty}
                  isPureGerbang={isPureGerbangStaff}
                  isPendidik={isEffectivePendidik}
                  assignedRoleTabs={tabs.filter((t) => t.group === 'role')}
                  timelineItems={timelineItems || []}
                  operationalPeriods={operationalPeriods}
                  onNavigateTab={handleTabChange}
                  onOpenAttendance={(sesi) => setSelectedSesi(sesi)}
                  onOpenJournal={(sesi) => {
                    const resolvedSesiId = sesi?.session?.id || sesi?.sesi_id || (sesi && !('session' in sesi) ? sesi.id : undefined);
                    if (!resolvedSesiId) {
                      toast.error('Silakan buka sesi mengajar terlebih dahulu sebelum mengisi Jurnal KBM.');
                      return;
                    }
                    setSessionForJournal(sesi);
                    setJournalModalOpen(true);
                  }}
                />
              </Suspense>
            )}
          </div>
          </EcosystemProvider>
        )}

        {/* 🗓️ TAB 2: KBM & ABSEN */}
        {visitedTabs.has('jadwal') && (
          <EcosystemProvider ecosystem='kurikulum' as={React.Fragment}>
            <div 
            key="tab-jadwal"
            role="tabpanel"
            aria-hidden={activeTab !== 'jadwal'}
            className={cn("w-full min-w-0", activeTab === 'jadwal' ? "block" : "hidden")}
          >
            <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
              <StaffKbmAbsenTab
                guruId={guruId}
                guruNama={teacherIdentity.namaLengkapGelar || teacherIdentity.nama || user?.full_name || ''}
                timelineItems={timelineItems || []}
                operationalPeriods={operationalPeriods}
                isLoadingTimeline={timelineLoading}
                onRefreshTimeline={refetchTimeline}
              />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 👥 TAB 3: WALI KELAS — Role Dashboard Architecture */}
        {visitedTabs.has('binaan') && (
          <EcosystemProvider ecosystem='walas' as={React.Fragment}>
            <div 
            key="tab-binaan"
            role="tabpanel"
            aria-hidden={activeTab !== 'binaan'}
            className={cn("w-full min-w-0", activeTab === 'binaan' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-6 py-4">
                <div className="h-20 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="h-96 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
              </div>
            }>
              <WaliKelasDashboard
                waliKelasNama={waliKelasNama}
                kelasId={waliKelasId}
                user={user}
              />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🏆 TAB KAPROG: DASHBOARD KETUA PROGRAM KEAHLIAN — New Design */}
        {visitedTabs.has('kaprog') && (
          <EcosystemProvider ecosystem='kaprog' as={React.Fragment}>
            <div 
            key="tab-kaprog"
            role="tabpanel"
            aria-hidden={activeTab !== 'kaprog'}
            className={cn("w-full min-w-0", activeTab === 'kaprog' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-6 py-4">
                <div className="h-20 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1,2,3,4].map(i => <div key={i} className="h-28 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />)}
                </div>
                <div className="h-80 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
              </div>
            }>
              <KaprogDashboard
                user={user}
                kaprogJurusan={kaprogJurusan}
              />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 📚 TAB KURIKULUM: DASHBOARD KURIKULUM */}
        {visitedTabs.has('kurikulum') && (
          <EcosystemProvider ecosystem='kurikulum' as={React.Fragment}>
            <div 
            key="tab-kurikulum"
            role="tabpanel"
            aria-hidden={activeTab !== 'kurikulum'}
            className={cn("w-full min-w-0", activeTab === 'kurikulum' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <KurikulumDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🛡️ TAB KESISWAAN: DASHBOARD KESISWAAN */}
        {visitedTabs.has('kesiswaan') && (
          <EcosystemProvider ecosystem='kesiswaan' as={React.Fragment}>
            <div 
            key="tab-kesiswaan"
            role="tabpanel"
            aria-hidden={activeTab !== 'kesiswaan'}
            className={cn("w-full min-w-0", activeTab === 'kesiswaan' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <KesiswaanDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 📦 TAB SARPRAS: DASHBOARD SARPRAS */}
        {visitedTabs.has('sarpras') && (
          <EcosystemProvider ecosystem='sarpras' as={React.Fragment}>
            <div 
            key="tab-sarpras"
            role="tabpanel"
            aria-hidden={activeTab !== 'sarpras'}
            className={cn("w-full min-w-0", activeTab === 'sarpras' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <SarprasDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 💼 TAB HUBIN: DASHBOARD HUBIN */}
        {visitedTabs.has('hubin') && (
          <EcosystemProvider ecosystem='hubin' as={React.Fragment}>
            <div 
            key="tab-hubin"
            role="tabpanel"
            aria-hidden={activeTab !== 'hubin'}
            className={cn("w-full min-w-0", activeTab === 'hubin' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <HubinDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🛒 TAB KOPERASI: DASHBOARD KOPERASI */}
        {visitedTabs.has('koperasi') && (
          <EcosystemProvider ecosystem='koperasi' as={React.Fragment}>
            <div 
            key="tab-koperasi"
            role="tabpanel"
            aria-hidden={activeTab !== 'koperasi'}
            className={cn("w-full min-w-0", activeTab === 'koperasi' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <KoperasiDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🏛️ TAB BENDAHARA BOS / BOPD: WORKSPACE PENATAUSAHAAN KEUANGAN */}
        {visitedTabs.has('bendahara') && (
          <div
            key="tab-bendahara"
            role="tabpanel"
            aria-hidden={activeTab !== 'bendahara'}
            className={cn("w-full min-w-0", activeTab === 'bendahara' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4]?.map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <BendaharaDashboard />
            </Suspense>
          </div>
        )}

        {/* 🛍️ TAB KOPERASI SAYA: PORTAL ANGGOTA KOPERASI (GURU & STAF) */}
        {visitedTabs.has('koperasi-saya') && (
          <EcosystemProvider ecosystem='koperasi' as={React.Fragment}>
            <div 
              key="tab-koperasi-saya"
              role="tabpanel"
              aria-hidden={activeTab !== 'koperasi-saya'}
              className={cn("w-full min-w-0", activeTab === 'koperasi-saya' ? "block" : "hidden")}
            >
              <Suspense fallback={
                <div className="w-full space-y-4 py-4">
                  <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[1, 2, 3, 4].map(i => (
                      <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                    ))}
                  </div>
                </div>
              }>
                <UniversalCoopMemberView hideLayout={true} />
              </Suspense>
            </div>
          </EcosystemProvider>
        )}

        {/* 🤝 TAB BPBK / KONSELING: DASHBOARD KONSELING */}
        {visitedTabs.has('bpbk') && (
          <EcosystemProvider ecosystem='bpbk' as={React.Fragment}>
            <div 
            key="tab-bpbk"
            role="tabpanel"
            aria-hidden={activeTab !== 'bpbk'}
            className={cn("w-full min-w-0", activeTab === 'bpbk' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <BpbkDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🎓 TAB BKK: DASHBOARD BURSA KERJA KHUSUS */}
        {visitedTabs.has('bkk') && (
          <EcosystemProvider ecosystem='bkk' as={React.Fragment}>
            <div 
            key="tab-bkk"
            role="tabpanel"
            aria-hidden={activeTab !== 'bkk'}
            className={cn("w-full min-w-0", activeTab === 'bkk' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <BkkDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🔧 TAB TOOLMAN: DASHBOARD TEKNISI BENGKEL / LAB */}
        {visitedTabs.has('toolman') && (
          <EcosystemProvider ecosystem='toolman' as={React.Fragment}>
            <div 
            key="tab-toolman"
            role="tabpanel"
            aria-hidden={activeTab !== 'toolman'}
            className={cn("w-full min-w-0", activeTab === 'toolman' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <ToolmanDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🧭 TAB EKSKUL: DASHBOARD PEMBINA EKSTRAKURIKULER */}
        {visitedTabs.has('ekskul') && (
          <EcosystemProvider ecosystem='ekskul' as={React.Fragment}>
            <div 
            key="tab-ekskul"
            role="tabpanel"
            aria-hidden={activeTab !== 'ekskul'}
            className={cn("w-full min-w-0", activeTab === 'ekskul' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <EkskulDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🎖️ TAB KETARUNAAN: DASHBOARD TIM PEMBINA TARUNA */}
        {visitedTabs.has('ketarunaan') && (
          <EcosystemProvider ecosystem='ketarunaan' as={React.Fragment}>
            <div 
              key="tab-ketarunaan"
              role="tabpanel"
              aria-hidden={activeTab !== 'ketarunaan'}
              className={cn("w-full min-w-0", activeTab === 'ketarunaan' ? "block" : "hidden")}
            >
              <Suspense fallback={
                <div className="w-full space-y-4 py-4">
                  <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[1, 2, 3, 4].map(i => (
                      <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                    ))}
                  </div>
                </div>
              }>
                <KetarunaanDashboard user={user} />
              </Suspense>
            </div>
          </EcosystemProvider>
        )}

        {/* 🕌 TAB DHUHA: DASHBOARD PEMBIASAAN SHOLAT DHUHA & ROHIS */}
        {visitedTabs.has('dhuha') && (
          <EcosystemProvider ecosystem='dhuha' as={React.Fragment}>
            <div 
              key="tab-dhuha"
              role="tabpanel"
              aria-hidden={activeTab !== 'dhuha'}
              className={cn("w-full min-w-0", activeTab === 'dhuha' ? "block" : "hidden")}
            >
              <Suspense fallback={
                <div className="w-full space-y-4 py-4">
                  <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[1, 2, 3, 4].map(i => (
                      <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                    ))}
                  </div>
                </div>
              }>
                <DhuhaDashboard user={user} />
              </Suspense>
            </div>
          </EcosystemProvider>
        )}

        {/* 🌿 TAB EKOLOGI: DASHBOARD EKOLOGI & ADIWIYATA (GPBLHS) */}
        {visitedTabs.has('ekologi') && (
          <EcosystemProvider ecosystem='ekologi' as={React.Fragment}>
            <div 
              key="tab-ekologi"
              role="tabpanel"
              aria-hidden={activeTab !== 'ekologi'}
              className={cn("w-full min-w-0", activeTab === 'ekologi' ? "block" : "hidden")}
            >
              <Suspense fallback={
                <div className="w-full space-y-4 py-4">
                  <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[1, 2, 3, 4].map(i => (
                      <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                    ))}
                  </div>
                </div>
              }>
                <EkologiDashboard user={user} />
              </Suspense>
            </div>
          </EcosystemProvider>
        )}

        {/* 🏭 TAB PEMBIMBING PKL: DASHBOARD GURU PEMBIMBING SISWA MAGANG */}
        {visitedTabs.has('pembimbing_pkl') && (
          <EcosystemProvider ecosystem='pembimbing_pkl' as={React.Fragment}>
            <div 
            key="tab-pembimbing_pkl"
            role="tabpanel"
            aria-hidden={activeTab !== 'pembimbing_pkl'}
            className={cn("w-full min-w-0", activeTab === 'pembimbing_pkl' ? "block" : "hidden")}
          >
            <Suspense fallback={
              <div className="w-full space-y-4 py-4">
                <div className="h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
                  ))}
                </div>
              </div>
            }>
              <PembimbingPklDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🛡️ TAB: POS SATPAM & GERBANG KEAMANAN */}
        {visitedTabs.has('satpam') && (
          <EcosystemProvider ecosystem='satpam' as={React.Fragment}>
            <div
            key="tab-satpam"
            role="tabpanel"
            aria-hidden={activeTab !== 'satpam'}
            className={cn("w-full min-w-0", activeTab === 'satpam' ? "block" : "hidden")}
          >
            <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
              <SatpamDashboard />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🛡️ TAB ADMIN: DASHBOARD OPERASIONAL ADMIN/SUPERADMIN */}
        {visitedTabs.has('admin') && (
          <EcosystemProvider ecosystem='admin' as={React.Fragment}>
            <div 
            key="tab-admin"
            role="tabpanel"
            aria-hidden={activeTab !== 'admin'}
            className={cn("w-full min-w-0", activeTab === 'admin' ? "block" : "hidden")}
          >
            <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
              <AdminDashboard user={user} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🏆 TAB KEPSEK: DASHBOARD KEPALA SEKOLAH (AKSES ADMIN / EKSEKUTIF) */}
        {visitedTabs.has('kepsek') && (
          <EcosystemProvider ecosystem='kepsek' as={React.Fragment}>
            <div 
            key="tab-kepsek"
            role="tabpanel"
            aria-hidden={activeTab !== 'kepsek'}
            className={cn("w-full min-w-0", activeTab === 'kepsek' ? "block" : "hidden")}
          >
            <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
              <KepalaSekolahDashboard />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🧑‍💼 TAB 10: TATA USAHA TERPADU & KEPEGAWAIAN */}
        {visitedTabs.has('kepegawaian') && (
          <EcosystemProvider ecosystem='tu' as={React.Fragment}>
            <div 
            key="tab-kepegawaian"
            role="tabpanel"
            aria-hidden={activeTab !== 'kepegawaian'}
            className={cn("w-full min-w-0", activeTab === 'kepegawaian' ? "block" : "hidden")}
          >
            <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
              <TataUsahaDashboard user={user} hideHero={true} />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 🔍 TAB INPUT MANUAL: FORM PENCARIAN SISWA/GURU LUPA KARTU */}
        {visitedTabs.has('manual_presensi') && (
          <EcosystemProvider ecosystem='portal' as={React.Fragment}>
            <div 
            key="tab-manual_presensi"
            role="tabpanel"
            aria-hidden={activeTab !== 'manual_presensi'}
            className={cn("w-full min-w-0", activeTab === 'manual_presensi' ? "block" : "hidden")}
          >
            <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
              <StaffManualInputTab />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 📋 TAB 9: PIKET HARIAN & OPERASIONAL */}
        {visitedTabs.has('kelola') && (
          <EcosystemProvider ecosystem='piket' as={React.Fragment}>
            <div 
            key="tab-kelola"
            role="tabpanel"
            aria-hidden={activeTab !== 'kelola'}
            className={cn("w-full min-w-0", activeTab === 'kelola' ? "block" : "hidden")}
          >
            <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
              <StaffPiketOperasionalTab
                dailyPermits={dailyPermitsRes?.data || dailyPermits || []}
                refetchPermits={refetchPermits}
                printedPermit={printedPermit}
                setPrintedPermit={setPrintedPermit}
                printPaperSize={printPaperSize}
                setPrintPaperSize={setPrintPaperSize}
                tenantInfo={tenantInfo}
              />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}

        {/* 👤 TAB 10: PROFIL GURU */}
        {visitedTabs.has('profil') && (
          <EcosystemProvider ecosystem='portal' as={React.Fragment}>
            <div 
            key="tab-profil"
            role="tabpanel"
            aria-hidden={activeTab !== 'profil'}
            className={cn("w-full min-w-0", activeTab === 'profil' ? "block" : "hidden")}
          >
            <Suspense fallback={<div className="py-12 flex justify-center"><Loader /></div>}>
              <StaffProfilGuruTab
                user={user}
                teacherInitials={teacherInitials}
                nipText={nipText}
                waliKelasNama={waliKelasNama}
              />
            </Suspense>
          </div>
          </EcosystemProvider>
        )}
      </div>


      {/* Modals */}
      {journalModalOpen && sessionForJournal && (
        <Suspense fallback={null}>
          <JurnalKbmModal
            isOpen={journalModalOpen}
            onClose={() => { setJournalModalOpen(false); setSessionForJournal(null); }}
            sesiId={sessionForJournal?.session?.id || sessionForJournal?.sesi_id || sessionForJournal?.id || ''}
            sesi={sessionForJournal}
            initialData={
              sessionForJournal?.progres_materi ||
              sessionForJournal?.session?.progres ||
              sessionForJournal?.progres ||
              (sessionForJournal?.session?.jurnal_kbm
                ? {
                    judul_materi: sessionForJournal.session.jurnal_kbm.judul_materi || sessionForJournal.session.jurnal_kbm.materi,
                    deskripsi: sessionForJournal.session.jurnal_kbm.deskripsi || sessionForJournal.session.jurnal_kbm.catatan,
                    pencapaian_persen: sessionForJournal.session.jurnal_kbm.pencapaian_persen,
                    kendala: sessionForJournal.session.jurnal_kbm.kendala,
                  }
                : undefined)
            }
          />
        </Suspense>
      )}
      {selectedSesi && (
        <Suspense fallback={null}>
          <Modal isOpen={!!selectedSesi} onClose={() => setSelectedSesi(null)} title="Presensi Sesi KBM">
            <Suspense fallback={<div className="py-8 flex justify-center"><Loader /></div>}>
              <SesiAttendanceList sesiId={selectedSesi.id} sesi={selectedSesi} />
            </Suspense>
          </Modal>
        </Suspense>
      )}
      {catatModalOpen && (
        <React.Suspense fallback={null}>
          <CatatPelanggaranModal isOpen={catatModalOpen} onClose={() => setCatatModalOpen(false)} />
        </React.Suspense>
      )}
      {tindakMasalModalOpen && (
        <React.Suspense fallback={null}>
          <TindakMasalPelanggaranModal isOpen={tindakMasalModalOpen} onClose={() => setTindakMasalModalOpen(false)} />
        </React.Suspense>
      )}

      {/* Modal Scanner QR Presensi Rapat & Sosialisasi (Universal Semua Role) */}
      {isScanSosialisasiOpen && (
        <Suspense fallback={null}>
          <TeacherSosialisasiScanModal
            isOpen={isScanSosialisasiOpen}
            onClose={() => setIsScanSosialisasiOpen(false)}
            guruId={guruId || user?.id || ''}
            guruNama={teacherIdentity.namaLengkapGelar || teacherIdentity.nama || user?.full_name || 'Pengguna'}
            guruNip={teacherIdentity.nipClean}
            tenantId={user?.tenant_id}
            activeSession={effectiveRapatSession}
            isAlreadyAttended={isMyAttendanceDone}
            waktuHadir={myAttendanceItem?.waktu_hadir}
            onSuccess={handleRefreshMeetingAttendance}
          />
        </Suspense>
      )}
    </div>
  );
};

export default UnifiedStaffDashboard;
