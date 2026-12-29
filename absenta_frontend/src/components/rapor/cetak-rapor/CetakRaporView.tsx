import React, { useMemo, useState, useCallback, useRef, useEffect, lazy, Suspense } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GraduationCap, Layers, X, Printer, Search, BarChart3, ChevronLeft, ChevronRight, Award, SlidersHorizontal, Loader2, Globe, Lock } from 'lucide-react';
import { SectionCard } from '../../ui/SectionCard';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { SearchableSelectOption } from '../../ui/SearchableSelect';
import { TabSwitcher, TabOption } from '../../ui/TabSwitcher';
import { raporApi } from '../../../api/rapor.api';
import { useAuthStore } from '../../../store/authStore';
import { useCapabilities } from '../../../hooks/useCapabilities';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { useKelasOptions } from '../../../hooks/useKelasOptions';
import { useSiswaOptions } from '../../../hooks/useSiswaOptions';
import { useAcademicContext } from '../../../hooks/useAcademicContext';
import { useStrukturKurikulumOptions } from '../../../hooks/useStrukturKurikulumOptions';
import { useJenjang } from '../../../hooks/useJenjang';
import { useGuruMe } from '../../../hooks/useGuruMe';
import { useRekapBulananSiswa } from '../../../hooks/attendance/useRekapAbsensi';
import { toast } from 'sonner';
import { useRaporPdf } from '../../../hooks/useRaporPdf';
import { cn } from '../../../lib/utils';

// Import Hardened Types, Subcomponents & Custom Hooks
import {
  LegerStudent,
  LegerPeriodOption,
  RawStudent,
  RawLegerEntry,
  AcademicYear,
  Semester,
  TranskripNilaiData,
  KokurikulerSourceType,
} from '../../../types/cetakRapor.types';
import { DokumenRaporActionControls } from './DokumenRaporActionControls';
import { AcademicOrchestratorTable } from './AcademicOrchestratorTable';
import {
  getStoredSertifikatSettings,
  mergeSertifikatSettings,
  saveStoredSertifikatSettings,
  type SertifikatPklPrintSettings,
} from '../../hubin/PengaturanCetakSertifikatModal';
import { hubinApi } from '@/api/hubin.api';
import type { UkkStudentItem } from '../../academic/ukk/UkkSertifikatModal';
import { CetakRaporHeaderCard } from './CetakRaporHeaderCard';
import { useRaporPklPrint, KelasOptionItem } from './useRaporPklPrint';
import { useRaporSummaryManager } from './useRaporSummaryManager';
import { useCetakRaporActions } from './useCetakRaporActions';
import { RaporReadinessBanner } from './RaporReadinessBanner';

// Lazy-loaded modals for architectural compliance & performance
const UkkSertifikatModal = lazy(() =>
  import('../../academic/ukk/UkkSertifikatModal').then((m) => ({ default: m.UkkSertifikatModal }))
);
const RaporSummaryModal = lazy(() =>
  import('./RaporSummaryModal').then((m) => ({ default: m.RaporSummaryModal }))
);
const TranskripModal = lazy(() =>
  import('./TranskripModal').then((m) => ({ default: m.TranskripModal }))
);
const RaporRenderProgressModal = lazy(() =>
  import('./RaporRenderProgressModal').then((m) => ({ default: m.RaporRenderProgressModal }))
);
const MonitoringMapelRombelModal = lazy(() =>
  import('../input-nilai/MonitoringMapelRombelModal').then((m) => ({ default: m.MonitoringMapelRombelModal }))
);
const InputNilaiView = lazy(() =>
  import('../input-nilai/InputNilaiView').then((m) => ({ default: m.InputNilaiView }))
);
const BiodataPrintModal = lazy(() =>
  import('./BiodataPrintModal').then((m) => ({ default: m.BiodataPrintModal }))
);
const P5PrintModal = lazy(() =>
  import('./P5PrintModal').then((m) => ({ default: m.P5PrintModal }))
);
const RaporSemesterPrintModal = lazy(() =>
  import('./RaporSemesterPrintModal').then((m) => ({ default: m.RaporSemesterPrintModal }))
);
const LegerPrintModal = lazy(() =>
  import('./LegerPrintModal').then((m) => ({ default: m.LegerPrintModal }))
);
const RaporPklPrintModal = lazy(() =>
  import('./RaporPklPrintModal').then((m) => ({ default: m.RaporPklPrintModal }))
);
const SertifikatPklPrintModal = lazy(() =>
  import('./SertifikatPklPrintModal').then((m) => ({ default: m.SertifikatPklPrintModal }))
);
const PengaturanCetakSertifikatModal = lazy(() =>
  import('../../hubin/PengaturanCetakSertifikatModal').then((m) => ({ default: m.PengaturanCetakSertifikatModal }))
);

// ── Smart Session & Context Persistence Constants ──
const CETAK_RAPOR_SESSION_KEY = 'absenta_rapor_cetak_context';

interface SavedCetakContext {
  tab?: 'wali_kelas' | 'supervisi';
  kelasId?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
}

const getSavedCetakContext = (): SavedCetakContext | null => {
  try {
    const raw = sessionStorage.getItem(CETAK_RAPOR_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const saveCetakContext = (ctx: SavedCetakContext) => {
  try {
    sessionStorage.setItem(CETAK_RAPOR_SESSION_KEY, JSON.stringify(ctx));
  } catch {}
};

interface ExtendedUserContext {
  guru_profile?: {
    wali_kelas_di?: {
      id?: string;
    };
  };
  wali_kelas_kelas_id?: string;
  kelas_id?: string;
  assigned_kelas_id?: string;
}

export interface UniversalCetakRaporViewProps {
  // Context & Scope Injections
  jurusanId?: string;
  jurusanNama?: string;
  kelasId?: string;
  kelasNama?: string;
  guruId?: string;
  tahunPelajaranId?: string;
  tahunAjaran?: string;
  semesterId?: string;

  // Display Modifiers
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  sertifikatPklOnly?: boolean;
  defaultTab?: 'wali_kelas' | 'supervisi';

  // Event Callbacks
  onClose?: () => void;
  onNavigateDetail?: (id: string) => void;
}

export const CetakRaporView: React.FC<UniversalCetakRaporViewProps> = React.memo(({
  jurusanId: propJurusanId,
  jurusanNama: propJurusanNama,
  kelasId: propKelasId,
  kelasNama: propKelasNama,
  guruId: propGuruId,
  tahunPelajaranId: propTahunPelajaranId,
  tahunAjaran: propTahunAjaran,
  semesterId: propSemesterId,
  isModal = false,
  hideLayout = false,
  readOnly = false,
  sertifikatPklOnly = false,
  defaultTab: propDefaultTab,
  onClose,
  onNavigateDetail,
}) => {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const location = useLocation();
  const isCurrentRoute = location.pathname.toLowerCase().replace(/\/$/, '') === '/rapor/cetak';
  const { isHomeroomTeacher, isKurikulum, isKepalaSekolah, isAdmin, isKaprog, isHubin, walikelasKelas, walikelasKelasIds } = useCapabilities();
  const canSupervise = isAdmin || isKurikulum || isKepalaSekolah || isKaprog || isHubin;
  const queryClient = useQueryClient();

  // ── User Auth & Wali Kelas Operational Context ──
  const { user } = useAuthStore();
  const { guruProfile } = useGuruMe();

  const userKelasId = useMemo(() => {
    if (propKelasId) return propKelasId;
    if (walikelasKelas?.id) return walikelasKelas.id;
    if (walikelasKelasIds && walikelasKelasIds.length > 0) return walikelasKelasIds[0];
    const extUser = user as unknown as ExtendedUserContext | null;
    const direct = guruProfile?.wali_kelas_di?.id || extUser?.guru_profile?.wali_kelas_di?.id;
    if (direct) return direct;
    return (
      extUser?.wali_kelas_kelas_id ||
      extUser?.kelas_id ||
      extUser?.assigned_kelas_id ||
      null
    );
  }, [propKelasId, walikelasKelas, walikelasKelasIds, guruProfile, user]);

  const waliKelasNama = propKelasNama || walikelasKelas?.nama_kelas || (walikelasKelas as unknown as { nama?: string })?.nama || 'Kelas Binaan';
  const hasWaliKelas = Boolean(userKelasId);

  // Priority Scope Hierarchy:
  // 1. Explicit Supervisi Context (sertifikatPklOnly / propJurusanId / propDefaultTab === 'supervisi') -> bukan Wali Kelas murni
  // 2. Explicit Scoped Wali Kelas Prop (propKelasId tanpa propJurusanId) -> terkunci sebagai Wali Kelas (mis. Dashboard Wali Kelas)
  // 3. Role Supervisi (canSupervise: Admin, Kurikulum, Kepsek, Kaprog, Hubin) -> bukan Wali Kelas murni
  // 4. Fallback: Guru yang hanya menjabat Wali Kelas tanpa role supervisi -> true
  const isPureWaliKelas = useMemo(() => {
    if (sertifikatPklOnly || propJurusanId || propDefaultTab === 'supervisi') return false;
    if (propKelasId && !propJurusanId) return true;
    if (canSupervise) return false;
    return isHomeroomTeacher || Boolean(userKelasId);
  }, [sertifikatPklOnly, propJurusanId, propDefaultTab, propKelasId, canSupervise, isHomeroomTeacher, userKelasId]);

  // ── URL Search Params & Initial Context (Once-Only Guard) ──
  const [searchParams, setSearchParams] = useSearchParams();
  const lastSyncedParamsRef = useRef<string>('');

  const initialContextRef = useRef<{
    tab: 'wali_kelas' | 'supervisi';
    kelasId: string;
    tpId: string;
    semId: string;
  } | null>(null);

  if (!initialContextRef.current) {
    const saved = isCurrentRoute ? getSavedCetakContext() : null;
    const urlTab = isCurrentRoute ? (searchParams.get('tab') as 'wali_kelas' | 'supervisi' | null) : null;
    let initialTab: 'wali_kelas' | 'supervisi' = sertifikatPklOnly ? 'supervisi' : (propDefaultTab || 'wali_kelas');
    if (!sertifikatPklOnly && !propDefaultTab) {
      if (propJurusanId) {
        initialTab = 'supervisi';
      } else if (!hasWaliKelas && canSupervise) {
        initialTab = 'supervisi';
      }
    }
    const validTab = sertifikatPklOnly
      ? 'supervisi'
      : urlTab && ['wali_kelas', 'supervisi'].includes(urlTab) ? urlTab : saved?.tab || initialTab;

    const initialKelas =
      propKelasId ||
      (isCurrentRoute ? (searchParams.get('kelas_id') || searchParams.get('kelas')) : '') ||
      (validTab === 'wali_kelas' && userKelasId ? userKelasId : saved?.kelasId || '');

    const initialTp =
      propTahunPelajaranId ||
      (isCurrentRoute ? (searchParams.get('tahun_pelajaran_id') || searchParams.get('tp_id')) : '') ||
      saved?.tahunPelajaranId ||
      '';

    const initialSem =
      propSemesterId ||
      (isCurrentRoute ? (searchParams.get('semester_id') || searchParams.get('sem_id')) : '') ||
      saved?.semesterId ||
      '';

    initialContextRef.current = {
      tab: validTab,
      kelasId: initialKelas,
      tpId: initialTp,
      semId: initialSem,
    };
  }

  const initialContext = initialContextRef.current;

  // ── State ──
  const [activeRoleTab, setActiveRoleTab] = useState<'wali_kelas' | 'supervisi'>(initialContext.tab);
  const [selectedKelas, setSelectedKelas] = useState<string>(initialContext.kelasId);
  const [searchQuery, setSearchQuery] = useState('');
  const [sertifikatSettings, setSertifikatSettings] = useState<SertifikatPklPrintSettings>(() =>
    getStoredSertifikatSettings()
  );

  // SSOT DB-First per Tahun Pelajaran: Sinkronkan pengaturan template sertifikat dari DB sesuai TP terpilih
  const { data: globalHubinSettings } = useQuery({
    queryKey: ['hubin-settings-global', selectedTahunPelajaran || 'active'],
    queryFn: () =>
      hubinApi.getSettings(selectedTahunPelajaran ? { tahun_pelajaran_id: selectedTahunPelajaran } : {}),
    enabled: Boolean(sertifikatPklOnly || isCertSettingsOpen || selectedSertifikatPklStudent),
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (globalHubinSettings?.sertifikatTemplateConfig && typeof globalHubinSettings.sertifikatTemplateConfig === 'object') {
      const merged = mergeSertifikatSettings(globalHubinSettings.sertifikatTemplateConfig);
      setSertifikatSettings(merged);
      saveStoredSertifikatSettings(merged);
    }
  }, [globalHubinSettings?.sertifikatTemplateConfig]);
  const [selectedTranskripStudent, setSelectedTranskripStudent] = useState<LegerStudent | null>(null);
  const [selectedBiodataStudent, setSelectedBiodataStudent] = useState<LegerStudent | null>(null);
  const [selectedP5Student, setSelectedP5Student] = useState<LegerStudent | null>(null);
  const [selectedSemesterStudent, setSelectedSemesterStudent] = useState<{
    student: LegerStudent;
    tahunPelajaranId?: string;
    semesterId?: string;
  } | null>(null);
  const [selectedRaporPklStudent, setSelectedRaporPklStudent] = useState<LegerStudent | null>(null);
  const [selectedSertifikatPklStudent, setSelectedSertifikatPklStudent] = useState<LegerStudent | null>(null);
  const [selectedUkkStudent, setSelectedUkkStudent] = useState<LegerStudent | null>(null);
  const [isUkkModalOpen, setIsUkkModalOpen] = useState(false);
  const [showMonitoringModal, setShowMonitoringModal] = useState(false);
  const [inlineNilaiTarget, setInlineNilaiTarget] = useState<{
    kelasId: string;
    mapelId: string;
    tpId?: string;
    semesterId?: string;
  } | null>(null);
  const [isCertSettingsOpen, setIsCertSettingsOpen] = useState(false);

  // ── Pagination State (Default 25 item per halaman) ──
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Reset page when filter / rombel / search query changes
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedKelas, searchQuery, activeRoleTab]);

  // Tab Options (Disimplifikasi 1-2 kata agar kompak dan tidak overflow)
  const tabOptions: TabOption[] = useMemo(() => {
    const opts: TabOption[] = [];

    // Khusus Hubin Sertifikat PKL: murni scope supervisi global, tanpa konteks view lain (Wali Kelas, dll.)
    if (sertifikatPklOnly) {
      opts.push({
        id: 'supervisi',
        label: 'Supervisi Sertifikat PKL',
        icon: Award,
      });
      return opts;
    }

    // Jika dipanggil dari Kaprog view, fokus ke supervisi jurusan
    if (propJurusanId) {
      opts.push({
        id: 'supervisi',
        label: propJurusanNama ? `Supervisi ${propJurusanNama}` : 'Supervisi Jurusan',
        icon: Layers,
      });
      return opts;
    }

    if (hasWaliKelas) {
      opts.push({
        id: 'wali_kelas',
        label: 'Kelas Binaan',
        icon: GraduationCap,
      });
    }

    if (canSupervise) {
      opts.push({
        id: 'supervisi',
        label: 'Supervisi',
        icon: Layers,
      });
    }

    return opts;
  }, [sertifikatPklOnly, hasWaliKelas, canSupervise, propJurusanId, propJurusanNama]);

  const handleRoleTabChange = useCallback((id: string) => {
    if (sertifikatPklOnly) return;
    const newTab = id as 'wali_kelas' | 'supervisi';
    setActiveRoleTab(newTab);

    if (newTab === 'wali_kelas' && userKelasId) {
      setSelectedKelas(userKelasId);
      toast.info(`Beralih ke Kelas Binaan (${waliKelasNama})`);
    } else if (newTab === 'supervisi') {
      toast.info('Beralih ke Mode Supervisi Seluruh Rombel');
    }
  }, [sertifikatPklOnly, userKelasId, waliKelasNama]);

  // ── Centralized System Hooks ──
  const { isJenjangSmk: hookIsSmk } = useJenjang();
  const isJenjangSmk = hookIsSmk ?? true;
  const { rawList: classList, isLoading: isLoadingClasses } = useKelasOptions({
    filterByJenjang: false,
    onlyActive: false,
  });
  const { rawList: studentList } = useSiswaOptions({
    kelasId: selectedKelas,
    onlyActive: false,
    enabled: Boolean(selectedKelas),
  });

  const typedClassList = useMemo<KelasOptionItem[]>(() => {
    let list = (classList as unknown as KelasOptionItem[]) || [];

    // Khusus halaman Sertifikat PKL (Dashboard Hubin): fokus hanya rombel tingkat XII (dan XIII untuk SMK 4 tahun)
    if (sertifikatPklOnly) {
      const pklEligible = list.filter((k) => {
        const tingkatNum = Number(k.tingkat);
        if (!Number.isNaN(tingkatNum) && tingkatNum > 0) {
          return tingkatNum >= 12;
        }
        const namaUpper = (k.nama_kelas || k.nama || '').trim().toUpperCase();
        return namaUpper.startsWith('XII') || namaUpper.startsWith('12') || namaUpper.startsWith('13');
      });
      if (pklEligible.length > 0) {
        list = pklEligible;
      }
    }

    if (!propJurusanId) return list;
    // Filter rombel berdasarkan jurusanId jika diinjeksi (e.g. dari Kaprog Dashboard)
    return list.filter((k) => {
      const kJurusanId = k.jurusan_id || k.jurusan?.id;
      return kJurusanId === propJurusanId;
    });
  }, [classList, propJurusanId, sertifikatPklOnly]);

  // Auto-select class logic
  useEffect(() => {
    if (propKelasId) {
      if (selectedKelas !== propKelasId) setSelectedKelas(propKelasId);
      return;
    }
    if (!sertifikatPklOnly && activeRoleTab === 'wali_kelas' && userKelasId) {
      if (selectedKelas !== userKelasId) setSelectedKelas(userKelasId);
      return;
    }
    if ((typedClassList ?? []).length > 0) {
      const isCurrentValid = selectedKelas && typedClassList.some((k) => k.id === selectedKelas);
      if (!isCurrentValid) {
        setSelectedKelas(typedClassList[0].id);
      }
    }
  }, [propKelasId, sertifikatPklOnly, activeRoleTab, userKelasId, selectedKelas, typedClassList]);

  // ── Konteks Akademik (TP + Semester) — via hook reusable ──
  const {
    selectedTahunPelajaran,
    setSelectedTahunPelajaran,
    selectedSemester,
    setSelectedSemester,
    handleTpChange: handleAcademicTpChange,
    handleSemesterChange,
    tpOptions,
    semesterOptions,
    isLoadingTp,
    isLoadingSem,
    activeYear: academicActiveYear,
    activeSemester: academicActiveSemester,
  } = useAcademicContext({
    initialTpId: initialContext.tpId,
    initialSemId: initialContext.semId,
  });

  // ── Two-Way Reactive URL & Smart Session Persistence (Hanya aktif di rute mandiri) ──
  useEffect(() => {
    if (!isCurrentRoute) return;

    const currentTab = activeRoleTab;
    const currentKelas = selectedKelas;
    const currentTp = selectedTahunPelajaran || academicActiveYear?.id || '';
    const currentSem = selectedSemester || academicActiveSemester?.id || '';

    // 1. Simpan konteks ke Session Storage
    saveCetakContext({
      tab: currentTab,
      kelasId: currentKelas,
      tahunPelajaranId: currentTp,
      semesterId: currentSem,
    });

    // 2. Sinkronkan ke URL searchParams secara aman tanpa reload menggunakan functional updater
    setSearchParams((prevParams) => {
      const newParams = new URLSearchParams(prevParams);
      if (currentTab) newParams.set('tab', currentTab);
      else newParams.delete('tab');

      if (currentKelas) newParams.set('kelas_id', currentKelas);
      else newParams.delete('kelas_id');

      if (currentTp) newParams.set('tahun_pelajaran_id', currentTp);
      else newParams.delete('tahun_pelajaran_id');

      if (currentSem) newParams.set('semester_id', currentSem);
      else newParams.delete('semester_id');

      // Hapus legacy params
      newParams.delete('kelas');
      newParams.delete('tp_id');
      newParams.delete('sem_id');

      const nextQueryString = newParams.toString();
      if (prevParams.toString() === nextQueryString) {
        return prevParams;
      }
      lastSyncedParamsRef.current = nextQueryString;
      return newParams;
    }, { replace: true });
  }, [
    isCurrentRoute,
    activeRoleTab,
    selectedKelas,
    selectedTahunPelajaran,
    selectedSemester,
    academicActiveYear?.id,
    academicActiveSemester?.id,
    setSearchParams,
  ]);

  // Sinkronisasi state HANYA saat tombol Back/Forward browser ditekan (popstate) di rute mandiri
  useEffect(() => {
    if (!isCurrentRoute) return;

    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const urlTab = params.get('tab') as 'wali_kelas' | 'supervisi' | null;
      const urlKelas = params.get('kelas_id') || params.get('kelas') || '';
      const urlTp = params.get('tahun_pelajaran_id') || params.get('tp_id') || '';
      const urlSem = params.get('semester_id') || params.get('sem_id') || '';

      if (urlTab && ['wali_kelas', 'supervisi'].includes(urlTab)) {
        setActiveRoleTab(urlTab);
      }
      setSelectedKelas(urlKelas);
      if (urlTp) setSelectedTahunPelajaran(urlTp);
      if (urlSem) setSelectedSemester(urlSem);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isCurrentRoute, setSelectedTahunPelajaran, setSelectedSemester]);

  const activeYear = useMemo<AcademicYear | null>(() => {
    if (selectedTahunPelajaran) {
      const found = tpOptions?.find((t) => t.value === selectedTahunPelajaran)?.raw as { id: string; tahun?: string; nama?: string; is_active?: boolean } | undefined;
      if (found) {
        return { id: found.id, nama: found.tahun || found.nama || '', is_active: Boolean(found.is_active) };
      }
      return { id: selectedTahunPelajaran, nama: academicActiveYear?.tahun || '', is_active: selectedTahunPelajaran === academicActiveYear?.id };
    }
    if (!academicActiveYear) return null;
    return { id: academicActiveYear.id, nama: academicActiveYear.tahun, is_active: true };
  }, [selectedTahunPelajaran, tpOptions, academicActiveYear]);

  const activeSemester = useMemo<Semester | null>(() => {
    if (selectedSemester) {
      const found = semesterOptions?.find((s) => s.value === selectedSemester)?.raw as Semester | undefined;
      if (found) {
        return { id: found.id, nama: found.nama_semester || (found as any).nama || '', is_active: Boolean(found.is_active) };
      }
      return { id: selectedSemester, nama: academicActiveSemester?.nama_semester || '', is_active: selectedSemester === academicActiveSemester?.id };
    }
    if (!academicActiveSemester) return null;
    return { id: academicActiveSemester.id, nama: academicActiveSemester.nama_semester, is_active: true };
  }, [selectedSemester, semesterOptions, academicActiveSemester]);

  // Query Settings Rapor (untuk saklar kokurikuler, arsip sumatif, dll)
  const effectiveTpId = selectedTahunPelajaran || academicActiveYear?.id;
  const effectiveSemId = selectedSemester || academicActiveSemester?.id;

  const { data: settingsRes } = useQuery({
    queryKey: ['rapor-settings', effectiveTpId, effectiveSemId],
    queryFn: () =>
      raporApi.getRaporSettings({
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemId,
      }),
    enabled: Boolean(effectiveTpId),
  });

  const { data: p5ProjekRes, isLoading: isLoadingP5Projek } = useQuery({
    queryKey: ['rapor-p5-projek', effectiveTpId, effectiveSemId],
    queryFn: () =>
      raporApi.getP5Projek({
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemId,
      }),
    enabled: Boolean(effectiveTpId && effectiveSemId && !sertifikatPklOnly),
    staleTime: 5 * 60 * 1000,
  });

  const p5ProjekList = useMemo<any[]>(() => {
    const raw = (p5ProjekRes as any)?.data ?? p5ProjekRes ?? [];
    return Array.isArray(raw) ? raw : [];
  }, [p5ProjekRes]);

  const isP5Available = !isLoadingP5Projek && p5ProjekList.length > 0;
  const p5UnavailableReason = isLoadingP5Projek
    ? 'Memeriksa ketersediaan program Projek P5...'
    : 'Program Projek P5 belum dibuat di Setting Rapor (tab Tim Fasilitator Projek P5) untuk periode ini.';

  const tampilkanKokurikuler = useMemo(() => {
    if (settingsRes?.data?.tampilkan_kokurikuler !== undefined) {
      return Boolean(settingsRes.data.tampilkan_kokurikuler);
    }
    const currentYearObj = tpOptions?.find((t) => t.value === effectiveTpId)?.raw as { tahun?: string; nama?: string } | undefined;
    const rawYear = currentYearObj?.tahun || currentYearObj?.nama || academicActiveYear?.tahun || '';
    const match = rawYear.match(/^(\d{4})/);
    const startYear = match ? parseInt(match[1], 10) : 2025;
    return startYear >= 2025;
  }, [settingsRes, tpOptions, effectiveTpId, academicActiveYear]);

  const modeCetakRapor = useMemo<'CP_ONLY' | 'SUMATIF_AND_CP' | 'SUMATIF_ONLY'>(() => {
    return settingsRes?.data?.mode_cetak_rapor || 'CP_ONLY';
  }, [settingsRes]);

  // Hook cetak PDF terpadu
  const {
    printLeger,
    printBiodata,
    printRaporSemester,
    printRaporSumatif,
    printP5,
    printSkl,
  } = useRaporPdf({
    tahunPelajaranId: activeYear?.id,
    semesterId: activeSemester?.id,
    tahunPelajaranNama: activeYear?.nama || academicActiveYear?.tahun,
    semesterNama: activeSemester?.nama || academicActiveSemester?.nama_semester,
  });

  // ── Hook Struktur Kurikulum Rombel ──
  const currentKelasObj = useMemo<KelasOptionItem | undefined>(() => {
    return (typedClassList ?? []).find((k) => k.id === selectedKelas);
  }, [typedClassList, selectedKelas]);

  const kokurikulerSource = useMemo<KokurikulerSourceType>(() => {
    if (!tampilkanKokurikuler) return 'NONAKTIF';

    const romanToDigit: Record<string, string> = {
      I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6',
      VII: '7', VIII: '8', IX: '9', X: '10', XI: '11', XII: '12', XIII: '13',
    };
    const kelasNameStr = (currentKelasObj?.nama_kelas || waliKelasNama || '').trim();
    const parsedFromName = kelasNameStr.match(/^(XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I|\d{1,2})\b/i)?.[1] || '';
    const rawTingkat = String(
      currentKelasObj?.tingkat ?? (walikelasKelas as any)?.tingkat ?? parsedFromName
    )
      .trim()
      .toUpperCase();
    const normalizedTingkat = romanToDigit[rawTingkat] || rawTingkat;
    const perTingkatConfig = (settingsRes?.data?.kokurikuler_per_tingkat || null) as Record<string, string> | null;
    const rawSource = String(
      (normalizedTingkat && perTingkatConfig?.[normalizedTingkat]) ||
        (rawTingkat && perTingkatConfig?.[rawTingkat]) ||
        'MANUAL'
    )
      .trim()
      .toUpperCase();

    const validSources: KokurikulerSourceType[] = ['KETARUNAAN', 'KAIH', 'EKOLOGI', 'MANUAL', 'P5', 'NONAKTIF'];
    return validSources.includes(rawSource as KokurikulerSourceType)
      ? (rawSource as KokurikulerSourceType)
      : 'MANUAL';
  }, [tampilkanKokurikuler, currentKelasObj, walikelasKelas, waliKelasNama, settingsRes]);

  const { totalJp: kurikulumTotalJp, rawList: kurikulumStrukturList } = useStrukturKurikulumOptions({
    tahunPelajaranId: activeYear?.id,
    tingkat: currentKelasObj?.tingkat,
    jurusanId: currentKelasObj?.jurusan_id || currentKelasObj?.jurusan?.id || propJurusanId,
  });

  // ── Leger Universal Document Print Modal State ──
  const [isLegerPrintModalOpen, setIsLegerPrintModalOpen] = useState(false);
  const [legerPrintTarget, setLegerPrintTarget] = useState<LegerPeriodOption | null>(null);

  const handleOpenLegerPrintModal = useCallback((target?: LegerPeriodOption) => {
    const targetKelasId = target?.kelasId || selectedKelas;
    const targetTpId = target?.tahunPelajaranId || activeYear?.id;
    const targetSemId = target?.semesterId || activeSemester?.id;
    if (!targetKelasId || !targetTpId || !targetSemId) {
      toast.error('Pilih kelas, tahun pelajaran, dan semester terlebih dahulu');
      return;
    }
    setLegerPrintTarget(target || null);
    setIsLegerPrintModalOpen(true);
  }, [selectedKelas, activeYear?.id, activeSemester?.id]);

  // ── Leger query ──
  const { data: leger, isLoading: isLoadingLeger } = useQuery({
    queryKey: ['leger', selectedKelas, activeYear?.id, activeSemester?.id],
    queryFn: () =>
      raporApi.getLeger({
        kelas_id: selectedKelas,
        tahun_pelajaran_id: activeYear?.id ?? '',
        semester_id: activeSemester?.id ?? '',
      }),
    enabled: !!selectedKelas && !!activeYear?.id && !!activeSemester?.id,
  });

  // ── Transkrip query ──
  const { data: transkripData, isLoading: isLoadingTranskrip } = useQuery({
    queryKey: ['transkrip-siswa', selectedTranskripStudent?.id],
    queryFn: () => raporApi.getTranskripNilai(selectedTranskripStudent!.id),
    enabled: !!selectedTranskripStudent?.id,
  });

  // ── Class Subject Progress (Kelengkapan Nilai Mapel Kelas Binaan) ──
  const { data: classProgressRes, isLoading: isLoadingClassProgress } = useQuery({
    queryKey: ['class-subject-progress', selectedKelas, activeYear?.id, activeSemester?.id],
    queryFn: () =>
      raporApi.getClassSubjectProgress(selectedKelas, {
        tahun_pelajaran_id: activeYear?.id,
        semester_id: activeSemester?.id,
      }),
    enabled: !!selectedKelas && !!activeYear?.id && !!activeSemester?.id,
  });
  const classProgressData = classProgressRes?.data || null;

  // ── Enhanced Kelas Options with Wali Kelas Label & Highlighting ──
  const kelasOptions = useMemo<SearchableSelectOption[]>(() => {
    const all = typedClassList ?? [];
    const targetList =
      !sertifikatPklOnly && isPureWaliKelas && userKelasId && all.some((k) => k.id === userKelasId)
        ? all.filter((k) => k.id === userKelasId)
        : all;

    return (targetList ?? [])?.map((k) => {
      const isWali = !sertifikatPklOnly && Boolean(userKelasId && k.id === userKelasId);
      const namePart = k.nama_kelas || k.nama || k.nama_lengkap || 'Rombel';
      const tingkatPart = k.tingkat ? `Kelas ${k.tingkat} - ` : '';
      const jurusanPart = k.jurusan?.kode_jurusan ? ` (${k.jurusan.kode_jurusan})` : (k.kode_jurusan ? ` (${k.kode_jurusan})` : '');
      const label = `${tingkatPart}${namePart}${jurusanPart}${isWali ? ' ⭐' : ''}`;
      return {
        value: k.id,
        label,
        raw: k,
      };
    });
  }, [typedClassList, userKelasId, isPureWaliKelas, sertifikatPklOnly]);

  // ── Filtered students with defensive optional chaining & strict typing ──
  const filteredStudents = useMemo<LegerStudent[]>(() => {
    if (!selectedKelas) return [];

    const safeLegerStudents: RawLegerEntry[] = Array.isArray(leger?.data?.students)
      ? (leger.data.students as RawLegerEntry[])
      : [];
    const safeStudentList: RawStudent[] = Array.isArray(studentList) ? studentList : [];

    // Prioritaskan daftar siswa dari leger jika ada (karena leger menghormati konteks Tahun Pelajaran & Semester historis)
    const baseList: Array<{
      id: string;
      nama_siswa?: string;
      nama?: string;
      nama_lengkap?: string;
      nis?: string;
      sakit?: number;
      izin?: number;
      alpa?: number;
    }> =
      safeLegerStudents.length > 0
        ? (safeLegerStudents ?? [])?.map((ls) => ({
            id: ls.siswa_id ?? ls.id ?? '',
            nama_siswa: ls.nama_siswa ?? ls.nama ?? '',
            nis: ls.nis ?? '',
            sakit: ls.sakit,
            izin: ls.izin,
            alpa: ls.alpa,
          }))
        : safeStudentList;

    if (!(baseList ?? []).length) return [];

    const q = searchQuery.toLowerCase().trim();

    return (baseList ?? [])
      ?.map((s): LegerStudent => {
        const found = (safeLegerStudents ?? [])?.find(
          (ls) => (ls.siswa_id ?? ls.id) === s.id
        );
        const nama = found?.nama_siswa ?? s.nama_siswa ?? s.nama ?? s.nama_lengkap ?? '—';
        const nis = found?.nis ?? s.nis ?? '—';
        return {
          id: s.id,
          nama_siswa: nama,
          nis,
          nisn: (found as any)?.nisn || (s as any)?.nisn || '',
          sekolah_asal: (found as any)?.sekolah_asal || (s as any)?.sekolah_asal || null,
          is_pindahan: (found as any)?.is_pindahan ?? false,
          rank: found?.rank ?? '—',
          rata_rata: found?.rata_rata ?? 0,
          sakit: found?.sakit ?? s.sakit ?? 0,
          izin: found?.izin ?? s.izin ?? 0,
          alpa: found?.alpa ?? s.alpa ?? 0,
          catatan_wali: found?.catatan_wali ?? '',
          keputusan_transisi: found?.keputusan_transisi ?? '',
          catatan_kokurikuler: found?.catatan_kokurikuler ?? '',
          referensi_absensi_harian: found?.referensi_absensi_harian || { sakit: 0, izin: 0, alpa: 0 },
          dokumen_eligibility: (found as any)?.dokumen_eligibility,
          pkl_readiness: (found as any)?.pkl_readiness ?? null,
          riwayat_semester: (found as any)?.riwayat_semester || [],
        };
      })
      .filter((s) => {
        if (!q) return true;
        return (
          s.nama_siswa.toLowerCase().includes(q) || s.nis.toLowerCase().includes(q)
        );
      });
  }, [selectedKelas, studentList, leger, searchQuery]);

  // ── Client-side Pagination Derived Data ──
  const totalStudents = filteredStudents.length;
  const eligibleSertifikatCount = useMemo(
    () => filteredStudents.filter((s) => Boolean(s.dokumen_eligibility?.sertifikat_pkl?.eligible)).length,
    [filteredStudents]
  );
  const notReadySertifikatCount = totalStudents - eligibleSertifikatCount;
  const totalPages = Math.max(1, Math.ceil(totalStudents / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;

  const paginatedStudents = useMemo(() => {
    return filteredStudents.slice(startIndex, startIndex + pageSize);
  }, [filteredStudents, startIndex, pageSize]);

  const isGenap = useMemo(() => {
    const currentSemObj = semesterOptions?.find((s) => s.value === effectiveSemId)?.raw as Semester | undefined;
    const semName = (currentSemObj?.nama_semester || (currentSemObj as any)?.nama || academicActiveSemester?.nama_semester || academicActiveSemester?.nama || '').toLowerCase();
    const semNum = (currentSemObj as any)?.semester || (academicActiveSemester as any)?.semester;
    return semName.includes('genap') || semName.includes('2') || semNum === 2;
  }, [semesterOptions, effectiveSemId, academicActiveSemester]);

  // ── Custom Hook: Summary & Form Validation Manager ──
  const {
    isSummaryModalOpen,
    setIsSummaryModalOpen,
    selectedStudent,
    summaryForm,
    formErrors,
    handleOpenSummaryModal,
    handleSummaryFormChange,
    handleSummarySubmit,
    isSavingSummary,
  } = useRaporSummaryManager({
    selectedKelas,
    activeYear,
    activeSemester,
    isGenap,
    kokurikulerSource,
  });

  // ── Rekap Absensi custom hook untuk modal summary ──
  const { data: rekapSiswaData } = useRekapBulananSiswa(selectedStudent?.id, undefined, activeYear?.id);

  // ── Custom Hook: Cetak & Export Actions Manager ──
  const {
    pdfLoading,
    setPdfLoading,
    isBatchPrinting,
    handlePrintRapor,
    handlePrintP5,
    handleExportLeger,
    handleBatchPrintRapor,
  } = useCetakRaporActions({
    selectedKelas,
    activeYear,
    activeSemester,
    currentKelasObj,
    filteredStudents,
  });

  // ── Hook Cetak Rapor & Sertifikat PKL Terpadu ──
  const rawWalas = (leger as any)?.data?.walas || (leger as any)?.walas;
  const currentWalasNama = rawWalas?.nama && rawWalas.nama !== 'Wali Kelas' ? rawWalas.nama : undefined;
  const currentWalasNip = rawWalas?.nip && rawWalas.nip !== '-' ? rawWalas.nip : undefined;

  const {
    handlePrintRaporPkl,
    handleBatchPrintRaporPkl,
    handlePrintSertifikatPkl,
    handleBatchPrintSertifikatPkl,
    isBatchPklPrinting,
    isBatchSertifikatPrinting,
    showLogoKananSertifikat,
    toggleShowLogoKananSertifikat,
  } = useRaporPklPrint({
    selectedKelas,
    classList: typedClassList,
    activeYear,
    activeSemester,
    user,
    setPdfLoading,
    waliKelasNama: currentWalasNama,
    waliKelasNip: currentWalasNip,
    students: filteredStudents,
  });

  const ukkStudentsList = useMemo<UkkStudentItem[]>(() => {
    return filteredStudents.map((s) => ({
      id: s.id,
      nama_siswa: s.nama_siswa,
      nis: s.nis,
      kelas: currentKelasObj?.nama_kelas || waliKelasNama,
      isCompleted: true,
    }));
  }, [filteredStudents, currentKelasObj?.nama_kelas, waliKelasNama]);

  // ── Kontrol Publikasi Rapor ke Portal Orang Tua (Mode Terkendali) ──
  const [isUpdatingParentPublish, setIsUpdatingParentPublish] = useState(false);

  const { data: parentPublishRes } = useQuery({
    queryKey: ['rapor-parent-publish', selectedKelas, activeYear?.id, activeSemester?.id],
    queryFn: () =>
      raporApi.getParentPublishStatus({
        kelas_id: selectedKelas,
        tahun_pelajaran_id: activeYear!.id,
        semester_id: activeSemester!.id,
      }),
    enabled: !sertifikatPklOnly && Boolean(selectedKelas && activeYear?.id && activeSemester?.id),
    staleTime: 30 * 1000,
  });

  const parentPublishData = useMemo(() => {
    const raw = (parentPublishRes as any)?.data ?? parentPublishRes;
    return raw && typeof raw === 'object'
      ? {
          is_published: Boolean(raw.is_published),
          published_at: raw.published_at || null,
          published_by_name: raw.published_by_name || null,
          held_student_ids: Array.isArray(raw.held_student_ids) ? (raw.held_student_ids as string[]) : [],
          hold_reasons: (raw.hold_reasons && typeof raw.hold_reasons === 'object' ? raw.hold_reasons : {}) as Record<string, string>,
          allow_pdf_download: raw.allow_pdf_download !== false,
        }
      : {
          is_published: false,
          published_at: null,
          published_by_name: null,
          held_student_ids: [] as string[],
          hold_reasons: {} as Record<string, string>,
          allow_pdf_download: true,
        };
  }, [parentPublishRes]);

  const {
    data: readinessRes,
    isLoading: isLoadingReadiness,
    refetch: refetchReadiness,
  } = useQuery({
    queryKey: ['rapor-print-readiness', selectedKelas, activeYear?.id, activeSemester?.id],
    queryFn: () =>
      raporApi.getPrintReadiness({
        kelas_id: selectedKelas,
        tahun_pelajaran_id: activeYear!.id,
        semester_id: activeSemester!.id,
      }),
    enabled: !sertifikatPklOnly && Boolean(selectedKelas && activeYear?.id && activeSemester?.id),
    staleTime: 30 * 1000,
  });
  const readinessData = readinessRes?.data || null;

  const guardedBatchPrintRapor = useCallback(() => {
    if (readinessData && !readinessData.allow_official_print) {
      toast.error(
        `Cetak massal rapor terkunci sampai modul berikut dikunci: ${readinessData.blocking_reasons.join('; ')}`
      );
      return;
    }
    handleBatchPrintRapor();
  }, [readinessData, handleBatchPrintRapor]);

  const handleToggleClassParentPublish = useCallback(async () => {
    if (!selectedKelas || !activeYear?.id || !activeSemester?.id || isUpdatingParentPublish) return;
    const nextState = !parentPublishData.is_published;
    if (nextState && readinessData && !readinessData.allow_official_print) {
      toast.error(
        `Publikasi Portal Orang Tua ditahan: ${readinessData.blocking_reasons.join('; ')}`
      );
      return;
    }
    if (
      nextState &&
      !window.confirm(
        `Publikasikan e-Rapor kelas ${currentKelasObj?.nama_kelas || waliKelasNama} ke Portal Orang Tua untuk semester ini?\n\nPastikan seluruh nilai dan catatan sudah final. Anda tetap dapat menahan (Hold) per siswa apabila diperlukan konsultasi khusus.`
      )
    ) {
      return;
    }

    setIsUpdatingParentPublish(true);
    try {
      await raporApi.updateParentPublishStatus({
        kelas_id: selectedKelas,
        tahun_pelajaran_id: activeYear.id,
        semester_id: activeSemester.id,
        is_published: nextState,
      });
      await queryClient.invalidateQueries({
        queryKey: ['rapor-parent-publish', selectedKelas, activeYear.id, activeSemester.id],
      });
      toast.success(
        nextState
          ? 'Rapor kelas ini resmi dipublikasikan ke Portal Orang Tua.'
          : 'Publikasi Portal Orang Tua dikunci kembali.'
      );
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengubah status publikasi Portal Orang Tua.');
    } finally {
      setIsUpdatingParentPublish(false);
    }
  }, [selectedKelas, activeYear?.id, activeSemester?.id, isUpdatingParentPublish, parentPublishData.is_published, readinessData, currentKelasObj?.nama_kelas, waliKelasNama, queryClient]);

  const handleToggleStudentParentHold = useCallback(
    async (student: LegerStudent) => {
      if (!selectedKelas || !activeYear?.id || !activeSemester?.id || isUpdatingParentPublish) return;
      if (!parentPublishData.is_published) {
        toast.info('Aktifkan toggle "Publikasi ke Orang Tua" terlebih dahulu sebelum mengatur rilis/tahan per siswa.');
        return;
      }
      const isCurrentlyHeld = parentPublishData.held_student_ids.includes(student.id);
      setIsUpdatingParentPublish(true);
      try {
        await raporApi.updateParentPublishStatus({
          kelas_id: selectedKelas,
          tahun_pelajaran_id: activeYear.id,
          semester_id: activeSemester.id,
          toggle_hold_siswa_id: student.id,
          hold: !isCurrentlyHeld,
        });
        await queryClient.invalidateQueries({
          queryKey: ['rapor-parent-publish', selectedKelas, activeYear.id, activeSemester.id],
        });
        toast.success(
          !isCurrentlyHeld
            ? `Rapor ${student.nama_siswa} ditahan (Hold) untuk konsultasi wali kelas.`
            : `Rapor ${student.nama_siswa} kembali dirilis ke Portal Orang Tua.`
        );
      } catch (err: any) {
        toast.error(err?.response?.data?.message || err?.message || 'Gagal mengubah status rilis siswa.');
      } finally {
        setIsUpdatingParentPublish(false);
      }
    },
    [selectedKelas, activeYear?.id, activeSemester?.id, isUpdatingParentPublish, parentPublishData.is_published, parentPublishData.held_student_ids, queryClient]
  );

  const parentPublishToggleControl = !sertifikatPklOnly && !readOnly && Boolean(selectedKelas && activeYear?.id && activeSemester?.id) ? (
    <button
      type="button"
      onClick={handleToggleClassParentPublish}
      disabled={isUpdatingParentPublish}
      className={cn(
        'h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer shrink-0 disabled:opacity-60',
        parentPublishData.is_published
          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80'
          : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/80 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70'
      )}
      title={
        parentPublishData.is_published
          ? 'Rapor kelas ini sudah tampil di Portal Orang Tua (klik untuk mengunci kembali)'
          : 'Rapor masih terkunci bagi orang tua (klik untuk mempublikasikan ke Portal Orang Tua)'
      }
    >
      {isUpdatingParentPublish ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
      ) : parentPublishData.is_published ? (
        <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
      ) : (
        <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
      )}
      <span className="whitespace-nowrap">
        {parentPublishData.is_published ? 'Portal Ortu: Terbit' : 'Portal Ortu: Terkunci'}
      </span>
      {parentPublishData.is_published && parentPublishData.held_student_ids.length > 0 && (
        <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 text-[10px] font-extrabold">
          {parentPublishData.held_student_ids.length} Ditahan
        </span>
      )}
      <span
        aria-hidden="true"
        className={cn(
          'relative inline-flex h-4 w-7 items-center rounded-full transition-colors ml-0.5',
          parentPublishData.is_published ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
        )}
      >
        <span
          className={cn(
            'inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform',
            parentPublishData.is_published ? 'translate-x-3.5' : 'translate-x-0.5'
          )}
        />
      </span>
    </button>
  ) : null;

  const legerPeriodOptions = useMemo<LegerPeriodOption[]>(() => {
    const rawOptions = ((leger as any)?.data?.riwayat_leger || (leger as any)?.riwayat_leger) as
      | LegerPeriodOption[]
      | undefined;
    if (Array.isArray(rawOptions) && rawOptions.length > 0) {
      return rawOptions;
    }

    const fallbackList: LegerPeriodOption[] = [];
    const sampleRiwayat = filteredStudents.find((s) => (s.riwayat_semester?.length || 0) > 0)?.riwayat_semester || [];
    const activeKlsNama = currentKelasObj?.nama_kelas || waliKelasNama;

    sampleRiwayat.forEach((rw) => {
      const isCur = rw.tahunPelajaranId === activeYear?.id && rw.semesterId === activeSemester?.id;
      fallbackList.push({
        key: `${selectedKelas}::${rw.tahunPelajaranId}::${rw.semesterId}`,
        source: 'COHORT',
        semesterNumber: rw.semesterNumber,
        semesterNama: rw.semesterNama,
        semesterLabel: rw.semesterNama.includes('Genap') ? 'Genap' : 'Ganjil',
        tingkatLabel: rw.tingkatLabel,
        tahunPelajaranId: rw.tahunPelajaranId,
        tahunPelajaranTahun: rw.tahunPelajaranTahun,
        semesterId: rw.semesterId,
        kelasId: selectedKelas,
        kelasNama: activeKlsNama,
        siswaDinilaiCount: rw.hasNilaiRapor ? filteredStudents.length : 0,
        hasData: rw.hasNilaiRapor || isCur,
        isCurrent: isCur,
      });
    });

    if (
      fallbackList.length === 0 &&
      selectedKelas &&
      activeYear?.id &&
      activeSemester?.id
    ) {
      const tpLabel = activeYear.nama || academicActiveYear?.tahun || '';
      const semLabel = activeSemester.nama || academicActiveSemester?.nama_semester || '';
      fallbackList.push({
        key: `${selectedKelas}::${activeYear.id}::${activeSemester.id}`,
        source: 'COHORT',
        semesterNama: semLabel,
        semesterLabel: semLabel,
        tahunPelajaranId: activeYear.id,
        tahunPelajaranTahun: tpLabel,
        semesterId: activeSemester.id,
        kelasId: selectedKelas,
        kelasNama: activeKlsNama,
        siswaDinilaiCount: filteredStudents.length,
        hasData: true,
        isCurrent: true,
      });
    }

    return fallbackList;
  }, [
    leger,
    filteredStudents,
    selectedKelas,
    currentKelasObj?.nama_kelas,
    waliKelasNama,
    activeYear?.id,
    activeYear?.nama,
    activeSemester?.id,
    activeSemester?.nama,
    academicActiveYear?.tahun,
    academicActiveSemester?.nama_semester,
  ]);

  const dokumenActionControls = (
    <DokumenRaporActionControls
      totalStudents={filteredStudents.length}
      isLoading={isLoadingLeger}
      hasLegerData={Boolean(leger?.data || filteredStudents.length > 0)}
      legerPeriodOptions={legerPeriodOptions}
      onPrintLeger={handleOpenLegerPrintModal}
      onExportLeger={handleExportLeger}
    />
  );

  return (
    <div className={cn("space-y-4 w-full max-w-full min-w-0 pb-10 animate-in fade-in duration-300", isModal && "p-2 sm:p-4")}>
      {/* Modal / Standalone Header jika isModal diaktifkan */}
      {isModal && (
        <div className="flex items-center justify-between gap-4 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/60 dark:border-indigo-800/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-black">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                Cetak Rapor & Leger {propJurusanNama ? `• ${propJurusanNama}` : ''} {propKelasNama ? `• ${propKelasNama}` : ''}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pencetakan rapor individual, batch cetak buku rapor, dan rekapitulasi leger nilai.
              </p>
            </div>
          </div>
          {onClose && (
            <Button variant="ghost" size="sm" onClick={onClose} className="rounded-xl">
              <X className="w-4 h-4 mr-1.5" />
              Tutup
            </Button>
          )}
        </div>
      )}

      {/* Unified Selector Header & Streamlined Toolbar */}
      {activeRoleTab === 'wali_kelas' ? (
        <div className="space-y-2">
          {/* Persona Switcher jika user memiliki multi-role (Wali Kelas + Supervisi) */}
          {tabOptions.length > 1 && (
            <div className="flex items-center justify-between pb-0.5">
              <TabSwitcher
                options={tabOptions}
                activeTab={activeRoleTab}
                onChange={handleRoleTabChange}
              />
            </div>
          )}

          {/* Streamlined High-Density Action Bar (Wali Kelas Context) */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 p-2 sm:p-2.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
            {/* Kiri: Label Dokumen Rapor, Jumlah Siswa, & Cari Siswa */}
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/60 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold shrink-0">
                <Layers className="w-3.5 h-3.5" />
                <span>Dokumen Rapor</span>
              </div>

              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shrink-0">
                {filteredStudents.length} Siswa
              </span>

              <div className="relative flex-1 min-w-[160px] sm:max-w-xs">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  id="search-siswa-walas"
                  type="text"
                  placeholder="Ketik nama / NIS..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs font-medium pl-8.5 pr-7 py-1.5 h-9 text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-2xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
                    title="Hapus pencarian"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Kanan: Toggle Portal Ortu, Cetak Leger, & Rincian Mapel */}
            <div className="flex items-center justify-between sm:justify-end gap-2 flex-wrap shrink-0">
              {parentPublishToggleControl}
              {dokumenActionControls}

              <Button
                variant="outline"
                onClick={() => setShowMonitoringModal(true)}
                className="border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 bg-indigo-50/60 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-xl font-bold text-xs h-9 px-3 flex items-center gap-1.5 cursor-pointer shrink-0"
                title="Lihat Rincian Status Pengisian Nilai Mapel Rombel Ini"
              >
                <BarChart3 className="w-3.5 h-3.5 text-indigo-500" />
                <span className="hidden sm:inline">Rincian Mapel</span>
                <span className="sm:hidden text-[11px]">Mapel</span>
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Supervisi Mode: Selector Header Card dengan Dropdown Pilihan Kelas */}
          {isMobile ? (
            <div className="bg-white dark:bg-slate-900 p-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2">
              <div className="flex items-center gap-1.5 w-full">
                <div className="relative flex-1 min-w-0">
                  <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    id="search-siswa-mobile"
                    type="text"
                    placeholder="Cari siswa, NIS..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs font-medium pl-9 pr-7 py-2 h-9 text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-2xs"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                <Button
                  variant="outline"
                  onClick={() => setShowMonitoringModal(true)}
                  className="border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 bg-indigo-50/60 dark:bg-indigo-950/40 rounded-xl font-bold text-xs h-9 px-2.5 flex items-center gap-1 shrink-0 cursor-pointer"
                  title="Lihat Rincian Status Pengisian Nilai Mapel"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-indigo-500" />
                  <span className="text-[11px]">Mapel</span>
                </Button>
              </div>
            </div>
          ) : (
            <CetakRaporHeaderCard
              selectedKelas={selectedKelas}
              onSelectKelas={setSelectedKelas}
              activeRoleTab={activeRoleTab}
              kelasOptions={kelasOptions}
              isLoadingClasses={isLoadingClasses}
              selectedTahunPelajaran={selectedTahunPelajaran}
              selectedSemester={selectedSemester}
              onTahunPelajaranChange={handleAcademicTpChange}
              onSemesterChange={handleSemesterChange}
              tpOptions={tpOptions}
              semesterOptions={semesterOptions}
              isLoadingTp={isLoadingTp}
              isLoadingSem={isLoadingSem}
              tabOptions={tabOptions}
              onRoleTabChange={handleRoleTabChange}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              hasLegerData={Boolean(leger?.data || filteredStudents.length > 0)}
              isLoadingLeger={isLoadingLeger}
              totalStudents={filteredStudents.length}
              isBatchPrinting={isBatchPrinting}
              onBatchPrintRapor={guardedBatchPrintRapor}
              onPrintLeger={handleOpenLegerPrintModal}
              onExportLeger={handleExportLeger}
              isJenjangSmk={isJenjangSmk}
              onBatchPrintRaporPkl={handleBatchPrintRaporPkl}
              isBatchPklPrinting={isBatchPklPrinting}
              isPureWaliKelas={isPureWaliKelas}
              currentKelasNama={currentKelasObj?.nama_kelas}
              kurikulumStrukturListLength={kurikulumStrukturList?.length}
              kurikulumTotalJp={kurikulumTotalJp}
              modeCetakRapor={modeCetakRapor}
              onOpenMonitoringModal={() => setShowMonitoringModal(true)}
              onNavigateInputNilai={() => {
                if (onNavigateDetail) {
                  onNavigateDetail(selectedKelas);
                } else {
                  navigate(
                    `/rapor/nilai?kelas_id=${selectedKelas || ''}&tahun_pelajaran_id=${selectedTahunPelajaran || ''}&semester_id=${selectedSemester || ''}`
                  );
                }
              }}
            />
          )}

          {/* View Mode Switcher: Orkestrator Dokumen vs Buku Leger Nilai (atau Action Bar Khusus Sertifikat PKL) */}
          {sertifikatPklOnly ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleBatchPrintSertifikatPkl}
                  disabled={isBatchSertifikatPrinting || eligibleSertifikatCount === 0}
                  className="h-8 px-3 text-xs font-bold rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white shadow-xs cursor-pointer gap-1.5"
                >
                  {isBatchSertifikatPrinting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Award className="w-3.5 h-3.5" />}
                  <span>Cetak Massal Sertifikat PKL ({eligibleSertifikatCount}/{filteredStudents.length} Siap)</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsCertSettingsOpen(true)}
                  className="h-8 px-3 text-xs font-semibold rounded-xl border-slate-200 dark:border-slate-700 cursor-pointer gap-1.5"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                  <span>Pengaturan Kop &amp; PIC Sertifikat</span>
                </Button>
                <button
                  type="button"
                  onClick={toggleShowLogoKananSertifikat}
                  className={cn(
                    'h-8 px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer',
                    showLogoKananSertifikat
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                      : 'bg-slate-50 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                  )}
                >
                  Logo Kanan Kop: {showLogoKananSertifikat ? 'Aktif' : 'Nonaktif'}
                </button>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap px-1 shrink-0">
                <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                  {eligibleSertifikatCount} Siap Cetak
                </span>
                {notReadySertifikatCount > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                    {notReadySertifikatCount} Belum Siap
                  </span>
                )}
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold px-1.5">
                  {filteredStudents.length} Siswa
                </span>
              </div>
            </div>
          ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/60 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold shrink-0">
                <Layers className="w-3.5 h-3.5" />
                <span>Dokumen Rapor</span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold px-2.5 py-1 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shrink-0">
                {filteredStudents.length} Siswa
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {parentPublishToggleControl}
              {dokumenActionControls}
            </div>
          </div>
          )}
        </>
      )}

      {/* Indikator Kesiapan Cetak Rapor (Tuntas & Kunci Modul + Mode Arsip Backfill) */}
      {!sertifikatPklOnly && selectedKelas && (
        <RaporReadinessBanner
          readiness={readinessData}
          isLoading={isLoadingReadiness}
          onRefetch={() => refetchReadiness()}
        />
      )}

      {/* Main View: Academic Document Orchestrator Table */}
      <AcademicOrchestratorTable
        students={paginatedStudents}
        startIndex={startIndex}
        isLoading={isLoadingLeger}
        isJenjangSmk={isJenjangSmk}
        sertifikatPklOnly={sertifikatPklOnly}
        pdfLoading={pdfLoading}
        modeCetakRapor={modeCetakRapor}
        isP5Available={isP5Available}
        p5UnavailableReason={p5UnavailableReason}
        parentPublishState={sertifikatPklOnly ? undefined : parentPublishData}
        isTogglingParentPublish={isUpdatingParentPublish}
        onToggleStudentParentHold={!sertifikatPklOnly && !readOnly ? handleToggleStudentParentHold : undefined}
        onPrintBiodata={(sId) => {
          const s = filteredStudents.find((x) => x.id === sId) || ({ id: sId } as any);
          setSelectedBiodataStudent(s);
        }}
        onPrintRaporSemester={(sId, tpId, semId) => {
          const s = filteredStudents.find((x) => x.id === sId) || ({ id: sId } as any);
          setSelectedSemesterStudent({
            student: s,
            tahunPelajaranId: tpId || activeYear?.id,
            semesterId: semId || activeSemester?.id,
          });
        }}
        onPrintRaporSumatif={(sId, tpId, semId) => printRaporSumatif(sId, tpId, semId)}
        onPrintP5={(sId) => {
          if (!isP5Available) {
            toast.error(p5UnavailableReason);
            return;
          }
          const s = filteredStudents.find((x) => x.id === sId) || ({ id: sId } as any);
          setSelectedP5Student(s);
        }}
        onPrintRaporPkl={(s) => setSelectedRaporPklStudent(s)}
        onPrintSertifikatPkl={(s) => setSelectedSertifikatPklStudent(s)}
        onPrintSertifikatUkk={(s) => {
          setSelectedUkkStudent(s);
          setIsUkkModalOpen(true);
        }}
        onPrintSkl={(sId) => printSkl(sId)}
        onOpenTranskrip={(s) => setSelectedTranskripStudent(s)}
        onOpenSummaryModal={(s) => handleOpenSummaryModal(s)}
      />

      {/* Baris Kontrol Paginasi Standar (Default 25 item per hal) */}
      {filteredStudents.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xs">
          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-start">
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Menampilkan{' '}
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {filteredStudents.length === 0 ? 0 : startIndex + 1}
              </span>
              {' - '}
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {Math.min(startIndex + pageSize, totalStudents)}
              </span>{' '}
              dari{' '}
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {totalStudents}
              </span>{' '}
              siswa
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Per Hal:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                {[10, 25, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1.5 self-end sm:self-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={safeCurrentPage <= 1}
              className="h-8 px-2.5 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-800 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5 mr-1" />
              <span>Sebelumnya</span>
            </Button>
            <div className="px-3 py-1 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200/50 dark:border-indigo-800/50 rounded-xl text-xs font-black text-indigo-600 dark:text-indigo-400">
              {safeCurrentPage} / {totalPages}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={safeCurrentPage >= totalPages}
              className="h-8 px-2.5 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-800 disabled:opacity-40"
            >
              <span>Berikutnya</span>
              <ChevronRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* Modal Universal Sertifikat UKK (Lazy-Loaded) */}
      {isJenjangSmk && isUkkModalOpen && (
        <Suspense fallback={null}>
          <UkkSertifikatModal
            isOpen={isUkkModalOpen}
            onClose={() => {
              setIsUkkModalOpen(false);
              setSelectedUkkStudent(null);
            }}
            siswaId={selectedUkkStudent?.id || filteredStudents[0]?.id}
            namaSiswa={selectedUkkStudent?.nama_siswa || filteredStudents[0]?.nama_siswa}
            kelasNama={currentKelasObj?.nama_kelas || waliKelasNama}
            studentsList={ukkStudentsList}
          />
        </Suspense>
      )}

      {/* Summary Modal (Lazy-Loaded) */}
      <Suspense fallback={null}>
        <RaporSummaryModal
          isOpen={isSummaryModalOpen}
          onClose={() => setIsSummaryModalOpen(false)}
          selectedStudent={selectedStudent}
          rekapSiswaData={rekapSiswaData}
          summaryForm={summaryForm}
          formErrors={formErrors}
          onFormChange={handleSummaryFormChange}
          onSubmit={handleSummarySubmit}
          isSaving={isSavingSummary}
          tampilkanKokurikuler={tampilkanKokurikuler && kokurikulerSource !== 'NONAKTIF'}
          kokurikulerSource={kokurikulerSource}
          isGenap={isGenap}
        />
      </Suspense>

      {/* Monitoring & Rincian Mapel Rombel Modal (Lazy-Loaded) */}
      <Suspense fallback={null}>
        <MonitoringMapelRombelModal
          isOpen={showMonitoringModal}
          onClose={() => setShowMonitoringModal(false)}
          data={classProgressData}
          isLoading={isLoadingClassProgress}
          selectedKelas={selectedKelas}
          kelasOptions={isPureWaliKelas ? [] : kelasOptions}
          onSelectKelas={setSelectedKelas}
          onSelectMapel={(mId, kId) => {
            setShowMonitoringModal(false);
            setInlineNilaiTarget({
              kelasId: kId || selectedKelas,
              mapelId: mId,
              tpId: effectiveTpId || undefined,
              semesterId: effectiveSemId || undefined,
            });
          }}
          activeYearNama={activeYear?.nama}
          activeSemesterNama={activeSemester?.nama}
          kelasNama={currentKelasObj?.nama_kelas || waliKelasNama}
          isWaliKelas={isPureWaliKelas}
        />
      </Suspense>

      {/* Inline Input Nilai Modal dari Rincian Mapel */}
      <Modal
        isOpen={Boolean(inlineNilaiTarget)}
        onClose={() => {
          setInlineNilaiTarget(null);
          queryClient.invalidateQueries({ queryKey: ['class-subject-progress'] });
          queryClient.invalidateQueries({ queryKey: ['rapor-leger'] });
          queryClient.invalidateQueries({ queryKey: ['leger'] });
        }}
        size="full"
        title="Lembar Nilai Mata Pelajaran"
      >
        <div className="p-2.5 sm:p-3 max-h-[86vh] overflow-y-auto">
          {inlineNilaiTarget && (
            <Suspense
              fallback={
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memuat lembar nilai...</span>
                </div>
              }
            >
              <InputNilaiView
                isModal
                hideLayout
                initialKelasId={inlineNilaiTarget.kelasId}
                initialMapelId={inlineNilaiTarget.mapelId}
                initialTpId={inlineNilaiTarget.tpId}
                initialSemesterId={inlineNilaiTarget.semesterId}
                onClose={() => {
                  setInlineNilaiTarget(null);
                  queryClient.invalidateQueries({ queryKey: ['class-subject-progress'] });
                  queryClient.invalidateQueries({ queryKey: ['rapor-leger'] });
                  queryClient.invalidateQueries({ queryKey: ['leger'] });
                }}
              />
            </Suspense>
          )}
        </div>
      </Modal>

      {/* Biodata & Sampul Rapor Print Modal (Universal Document Printing) */}
      <Suspense fallback={null}>
        <BiodataPrintModal
          isOpen={!!selectedBiodataStudent}
          onClose={() => setSelectedBiodataStudent(null)}
          selectedStudent={selectedBiodataStudent}
          students={filteredStudents}
          onSelectStudent={(s) => setSelectedBiodataStudent(s)}
          tahunPelajaranId={activeYear?.id}
          semesterId={activeSemester?.id}
          tahunPelajaranNama={activeYear?.nama || academicActiveYear?.tahun}
          semesterNama={activeSemester?.nama || academicActiveSemester?.nama_semester}
        />
      </Suspense>

      {/* Rapor Projek P5 Print Modal (Universal Document Printing) */}
      <Suspense fallback={null}>
        <P5PrintModal
          isOpen={!!selectedP5Student}
          onClose={() => setSelectedP5Student(null)}
          selectedStudent={selectedP5Student}
          students={filteredStudents}
          onSelectStudent={(s) => setSelectedP5Student(s)}
          tahunPelajaranId={activeYear?.id}
          semesterId={activeSemester?.id}
          tahunPelajaranNama={activeYear?.nama || academicActiveYear?.tahun}
          semesterNama={activeSemester?.nama || academicActiveSemester?.nama_semester}
          kelasId={selectedKelas}
          kelasNama={currentKelasObj?.nama_kelas || waliKelasNama}
        />
      </Suspense>

      {/* Rapor Semester 1 - 6 CK1-CK2 Print Modal (Universal Document Printing) */}
      <Suspense fallback={null}>
        <RaporSemesterPrintModal
          isOpen={!!selectedSemesterStudent}
          onClose={() => setSelectedSemesterStudent(null)}
          selectedStudent={selectedSemesterStudent?.student || null}
          students={filteredStudents}
          onSelectStudent={(s) => {
            setSelectedSemesterStudent((prev) =>
              prev ? { ...prev, student: s } : { student: s }
            );
          }}
          initialTahunPelajaranId={selectedSemesterStudent?.tahunPelajaranId || activeYear?.id}
          initialSemesterId={selectedSemesterStudent?.semesterId || activeSemester?.id}
          tahunPelajaranNama={activeYear?.nama || academicActiveYear?.tahun}
          semesterNama={activeSemester?.nama || academicActiveSemester?.nama_semester}
          isJenjangSmk={isJenjangSmk}
          kelasId={selectedKelas}
        />
      </Suspense>

      {/* Buku Leger Nilai Landscape Print Modal (Universal Document Printing) */}
      <Suspense fallback={null}>
        {isLegerPrintModalOpen && (
          <LegerPrintModal
            isOpen={isLegerPrintModalOpen}
            onClose={() => {
              setIsLegerPrintModalOpen(false);
              setLegerPrintTarget(null);
            }}
            kelasId={selectedKelas}
            kelasNama={currentKelasObj?.nama_kelas || waliKelasNama}
            tahunPelajaranId={activeYear?.id}
            semesterId={activeSemester?.id}
            tahunPelajaranNama={activeYear?.nama || academicActiveYear?.tahun}
            semesterNama={activeSemester?.nama || academicActiveSemester?.nama_semester}
            waliKelasNama={currentWalasNama}
            waliKelasNip={currentWalasNip}
            initialLegerData={(leger as any)?.data || leger || null}
            periodOptions={legerPeriodOptions}
            initialTarget={legerPrintTarget}
          />
        )}
      </Suspense>

      {/* Rapor PKL 2 Halaman Print Modal (Universal Document Printing) */}
      <Suspense fallback={null}>
        <RaporPklPrintModal
          isOpen={!!selectedRaporPklStudent}
          onClose={() => setSelectedRaporPklStudent(null)}
          selectedStudent={selectedRaporPklStudent}
          students={filteredStudents}
          onSelectStudent={(s) => setSelectedRaporPklStudent(s)}
          selectedKelas={selectedKelas}
          tahunPelajaranId={activeYear?.id}
          semesterId={activeSemester?.id}
          tahunPelajaranNama={activeYear?.nama || academicActiveYear?.tahun}
          semesterNama={activeSemester?.nama || academicActiveSemester?.nama_semester}
          waliKelasNama={currentWalasNama}
          waliKelasNip={currentWalasNip}
        />
      </Suspense>

      {/* Sertifikat PKL Piagam & Transkrip Print Modal (Universal Document Printing) */}
      <Suspense fallback={null}>
        <SertifikatPklPrintModal
          isOpen={!!selectedSertifikatPklStudent}
          onClose={() => setSelectedSertifikatPklStudent(null)}
          selectedStudent={selectedSertifikatPklStudent}
          students={filteredStudents}
          onSelectStudent={(s) => setSelectedSertifikatPklStudent(s)}
          selectedKelas={selectedKelas}
          tahunPelajaranId={activeYear?.id}
          semesterId={activeSemester?.id}
          tahunPelajaranNama={activeYear?.nama || academicActiveYear?.tahun}
          semesterNama={activeSemester?.nama || academicActiveSemester?.nama_semester}
          showLogoKananInitial={showLogoKananSertifikat}
        />
        {isCertSettingsOpen && (
          <PengaturanCetakSertifikatModal
            isOpen={isCertSettingsOpen}
            onClose={() => setIsCertSettingsOpen(false)}
            tahunPelajaranId={selectedTahunPelajaran || undefined}
            currentSettings={sertifikatSettings}
            onSave={(newSettings) => {
              setSertifikatSettings(newSettings);
              if (toggleShowLogoKananSertifikat && newSettings.showLogoKanan !== showLogoKananSertifikat) {
                toggleShowLogoKananSertifikat();
              }
            }}
          />
        )}
      </Suspense>

      {/* Transkrip Modal (Lazy-Loaded) */}
      <Suspense fallback={null}>
        <TranskripModal
          isOpen={!!selectedTranskripStudent}
          onClose={() => setSelectedTranskripStudent(null)}
          selectedStudent={selectedTranskripStudent}
          transkripData={(transkripData?.data || transkripData || null) as unknown as TranskripNilaiData}
          isLoading={isLoadingTranskrip}
        />
      </Suspense>

      {/* Rapor Render Progress Modal (Interactive Non-Silent Feedback) */}
      <Suspense fallback={null}>
        <RaporRenderProgressModal />
      </Suspense>
    </div>
  );
});

CetakRaporView.displayName = 'CetakRaporView';
