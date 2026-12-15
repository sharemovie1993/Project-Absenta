import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import type { InstructionData } from '../../../contexts/InstructionContext';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { 
  Printer,
  UserCheck,
  BookOpen,
  Layers,
  GraduationCap,
  Info,
  BarChart3,
  Lock,
  ShieldAlert,
  History,
  Sparkles,
  X
} from 'lucide-react';
import { TabSwitcher, TabOption } from '../../../components/ui/TabSwitcher';
import { useCapabilities } from '../../../hooks/useCapabilities';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { SectionCard } from '../../../components/ui/SectionCard';
import { Badge } from '../../../components/ui/Badge';
import { AcademicPageLayout } from '../../../components/academic/AcademicPageLayout';
import { SearchableSelectOption } from '../../../components/ui/SearchableSelect';
import { AcademicFilterToolbar, useAcademicFilter } from '../../../components/common/academic-filter';
import { raporApi, type TeamTeachingContext } from '../../../api/rapor.api';
import { useKelasOptions } from '../../../hooks/useKelasOptions';
import { useMapelOptions } from '../../../hooks/useMapelOptions';
import { useSiswaOptions } from '../../../hooks/useSiswaOptions';
import { useJenjang } from '../../../hooks/useJenjang';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

// Import Hardened Types & Schemas
import { TeacherTaskItem, ClassItem, SubjectItem } from '../../../types/inputNilai.types';

// Subcomponents & Custom Hook
import { TeacherProgressCard } from './TeacherProgressCard';
import { ScoreGridTable } from './ScoreGridTable';
import { CbtPullNilaiModal } from './CbtPullNilaiModal';
import { useScoreSheetManager, ApiSiswaRecord, ApiGradeRecord } from './useScoreSheetManager';
import { ClassSubjectProgressData, ClassSubjectItem } from '../cetak-rapor/ClassSubjectProgressCard';
import { MonitoringMapelRombelModal } from './MonitoringMapelRombelModal';
import { NilaiChangeLogModal } from './NilaiChangeLogModal';
import { ModuleFinalizationBar } from '../shared/ModuleFinalizationBar';

interface ClassSubjectProgressResponse {
  subjects?: ClassSubjectItem[];
  data?: {
    subjects?: ClassSubjectItem[];
  };
}

const INPUT_NILAI_SESSION_KEY = 'absenta_rapor_nilai_context';

interface SavedNilaiContext {
  tab?: 'my_tasks' | 'supervisi';
  kelasId?: string;
  mapelId?: string;
  jurusanId?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
}

const getSavedNilaiContext = (): SavedNilaiContext | null => {
  try {
    const raw = sessionStorage.getItem(INPUT_NILAI_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const saveNilaiContext = (ctx: SavedNilaiContext) => {
  try {
    sessionStorage.setItem(INPUT_NILAI_SESSION_KEY, JSON.stringify(ctx));
  } catch {}
};

const INPUT_NILAI_INSTRUCTION: InstructionData = {
  title: 'Panduan Lembar Input Nilai e-Rapor',
  description: 'Pengisian Nilai Rapor Kurikulum Merdeka & K-13 secara terintegrasi.',
  items: [
    { text: 'Pilih Kelas dan Mata Pelajaran untuk membuka lembar pengisian.' },
    { text: 'Gunakan mode Sumatif atau Kategori sesuai format kurikulum sekolah.' },
    { text: 'Fitur 1-Klik Salin CP memudahkan pengisian capaian kompetensi massal.' },
    { text: 'Simpan nilai secara berkala atau unduh berkas format e-Rapor Kemendikbud.' },
  ],
};

const EMPTY_STUDENT_LIST: ApiSiswaRecord[] = Object.freeze([]);
const EMPTY_GRADES_LIST: ApiGradeRecord[] = Object.freeze([]);

export interface UniversalInputNilaiViewProps {
  initialKelasId?: string;
  initialMapelId?: string;
  initialJurusanId?: string;
  initialKodeJurusan?: string;
  initialJurusanNama?: string;
  initialTpId?: string;
  initialSemesterId?: string;
  initialTab?: 'my_tasks' | 'supervisi';
  lockedMode?: 'supervisi' | 'my_tasks';
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  onClose?: () => void;
}

export const InputNilaiView: React.FC<UniversalInputNilaiViewProps> = React.memo(({
  initialKelasId,
  initialMapelId,
  initialJurusanId,
  initialKodeJurusan,
  initialJurusanNama,
  initialTpId,
  initialSemesterId,
  initialTab,
  lockedMode,
  isModal = false,
  hideLayout = false,
  readOnly: explicitReadOnly,
  onClose,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const isCurrentRoute = !isModal && location.pathname.toLowerCase().replace(/\/$/, '') === '/rapor/nilai';
  const lastSyncedParamsRef = useRef<string>('');

  const initialContextRef = useRef<{
    tab: 'my_tasks' | 'supervisi';
    kelasId: string;
    mapelId: string;
    jurusanId: string;
    tpId: string;
    semId: string;
  } | null>(null);

  if (!initialContextRef.current) {
    const saved = getSavedNilaiContext();
    const urlTab = searchParams.get('tab') as 'my_tasks' | 'supervisi' | null;
    const validTab =
      lockedMode ||
      initialTab ||
      (urlTab && ['my_tasks', 'supervisi'].includes(urlTab) ? urlTab : (saved?.tab === 'supervisi' ? 'supervisi' : 'my_tasks'));

    initialContextRef.current = {
      tab: validTab,
      kelasId: initialKelasId || searchParams.get('kelas_id') || searchParams.get('kelas') || saved?.kelasId || '',
      mapelId: initialMapelId || searchParams.get('mapel_id') || searchParams.get('mapel') || saved?.mapelId || '',
      jurusanId: initialJurusanId || searchParams.get('jurusan_id') || saved?.jurusanId || '',
      tpId: initialTpId || searchParams.get('tahun_pelajaran_id') || searchParams.get('tp_id') || saved?.tahunPelajaranId || '',
      semId: initialSemesterId || searchParams.get('semester_id') || searchParams.get('sem_id') || saved?.semesterId || '',
    };
  }

  const initialContext = initialContextRef.current;

  const { 
    isAdmin, 
    isKurikulum, 
    isKepsek, 
    isWaliKelas,
    activeGuruId,
  } = useCapabilities();

  const canSupervise = isAdmin || isKurikulum || isKepsek;

  const [activeRoleTab, setActiveRoleTab] = useState<'my_tasks' | 'supervisi'>(initialContext.tab);
  const effectiveRoleTab = lockedMode || activeRoleTab;
  const isSupervisiMode = effectiveRoleTab === 'supervisi' && canSupervise;
  const [selectedKelas, setSelectedKelas] = useState<string>(initialKelasId || initialContext.kelasId);
  const [selectedMapel, setSelectedMapel] = useState<string>(initialMapelId || initialContext.mapelId);
  const [selectedJurusanId, setSelectedJurusanId] = useState<string>(initialJurusanId || initialContext.jurusanId);
  const selectedJenisNilai = '';
  const entryMode = 'sumatif' as const;

  const [showProgressDetail, setShowProgressDetail] = useState<boolean>(false);
  const [showMonitoringModal, setShowMonitoringModal] = useState<boolean>(false);
  const [isPullCbtModalOpen, setIsPullCbtModalOpen] = useState<boolean>(false);

  const [taskSearchQuery, setTaskSearchQuery] = useState<string>('');
  const [taskStatusFilter, setTaskStatusFilter] = useState<'all' | 'empty' | 'partial' | 'completed'>('all');

  // Sinkronisasi jika initialKelasId / initialMapelId / initialJurusanId berubah dari luar
  useEffect(() => {
    if (initialKelasId) setSelectedKelas(initialKelasId);
    if (initialMapelId) setSelectedMapel(initialMapelId);
    if (initialJurusanId !== undefined) setSelectedJurusanId(initialJurusanId || '');
  }, [initialKelasId, initialMapelId, initialJurusanId]);

  useJenjang();
  const { options: kelasOptions, rawList: classList } = useKelasOptions({
    filterByJenjang: false,
    onlyActive: false,
  });
  const { rawList: mapelList } = useMapelOptions();

  const classes: ClassItem[] = useMemo(() => (classList as unknown as ClassItem[]) || [], [classList]);
  const subjects: SubjectItem[] = useMemo(() => (mapelList as unknown as SubjectItem[]) || [], [mapelList]);

  const canSelectCrossPeriod = isSupervisiMode || isWaliKelas;
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
    enableCohort: canSelectCrossPeriod,
    enableKelas: canSelectCrossPeriod,
    enableMapel: canSelectCrossPeriod,
    initialTpId: initialContext.tpId,
    initialSemesterId: initialContext.semId,
    initialKelasId: initialContext.kelasId,
    initialMapelId: initialContext.mapelId,
    onTpChange: useCallback((newTpId: string) => {
      setSelectedKelas('');
      setSelectedMapel('');
      setSelectedJurusanId('');
      saveNilaiContext({
        tab: activeRoleTab,
        kelasId: '',
        mapelId: '',
        jurusanId: '',
        tahunPelajaranId: newTpId,
      });
    }, [activeRoleTab]),
    onKelasChange: useCallback((newKelasId: string) => {
      setSelectedKelas(newKelasId);
      setSelectedMapel('');
      const matchedKelas = (classes ?? []).find((c) => c.id === newKelasId);
      setSelectedJurusanId(matchedKelas?.jurusan_id || matchedKelas?.Jurusan?.id || '');
      setScores([]);
    }, [classes]),
    onMapelChange: useCallback((newMapelId: string) => {
      setSelectedMapel(newMapelId);
      setScores([]);
    }, []),
  });

  const {
    values: { tahunPelajaranId: selectedTahunPelajaran, semesterId: selectedSemester, kelasId: filterKelasId },
    activeTpYear: activeYear,
    activeSemester,
    tpOptions,
  } = academicFilter;

  // Sinkronisasi kelas jika diubah melalui pil cohort/filter di AcademicFilterToolbar
  useEffect(() => {
    if (filterKelasId && filterKelasId !== selectedKelas) {
      setSelectedKelas(filterKelasId);
    }
  }, [filterKelasId, selectedKelas]);

  const isCurrentTpActive = Boolean(activeYear?.is_active);

  const { data: teacherProgressData } = useQuery({
    queryKey: ['teacher-progress', activeYear?.id, activeSemester?.id],
    queryFn: async () => {
      try {
        return await raporApi.getTeacherProgress({
          tahun_pelajaran_id: activeYear?.id,
          semester_id: activeSemester?.id
        });
      } catch {
        return { data: null };
      }
    },
  });

  const effectiveTpId = selectedTahunPelajaran || activeYear?.id;
  const effectiveSemId = selectedSemester || activeSemester?.id;

  const progressInfo = useMemo(() => teacherProgressData?.data, [teacherProgressData]);
  const teachingTasks = useMemo(() => progressInfo?.tasks || [], [progressInfo]);
  const hasTeachingTasks = teachingTasks.length > 0;

  const selectedKelasObj = useMemo(() => (classes ?? []).find(k => k.id === selectedKelas), [classes, selectedKelas]);
  const activeTaskForSelection = useMemo(
    () => (teachingTasks ?? []).find((t: TeacherTaskItem) => t.kelas_id === selectedKelas && t.mapel_id === selectedMapel) || null,
    [teachingTasks, selectedKelas, selectedMapel]
  );

  const queryJurusanId = useMemo(
    () =>
      selectedJurusanId ||
      initialJurusanId ||
      activeTaskForSelection?.unit_jurusan_id ||
      activeTaskForSelection?.jurusan_id ||
      selectedKelasObj?.jurusan_id ||
      selectedKelasObj?.Jurusan?.id ||
      '',
    [selectedJurusanId, initialJurusanId, activeTaskForSelection, selectedKelasObj]
  );

  const { data: teamTeachingRes } = useQuery({
    queryKey: ['team-teaching-context', selectedKelas, selectedMapel, effectiveTpId, effectiveSemId, queryJurusanId],
    queryFn: async () => {
      if (!selectedKelas || !selectedMapel || !effectiveTpId || !effectiveSemId) return null;
      try {
        return await raporApi.getTeamTeachingContext({
          kelas_id: selectedKelas,
          mapel_id: selectedMapel,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
          ...(queryJurusanId ? { jurusan_id: queryJurusanId } : {}),
        });
      } catch {
        return null;
      }
    },
    enabled: Boolean(selectedKelas && selectedMapel && effectiveTpId && effectiveSemId),
    staleTime: 60 * 1000,
  });

  const teamTeachingContext = useMemo<TeamTeachingContext | null>(() => {
    if (!teamTeachingRes) return null;
    const raw = (teamTeachingRes as { data?: TeamTeachingContext } & TeamTeachingContext);
    return raw.data || raw || null;
  }, [teamTeachingRes]);

  const resolvedJurusanLabel = useMemo(() => {
    return (
      initialKodeJurusan ||
      initialJurusanNama ||
      activeTaskForSelection?.kode_jurusan ||
      activeTaskForSelection?.unit_kode_jurusan ||
      activeTaskForSelection?.nama_jurusan ||
      selectedKelasObj?.kode_jurusan ||
      selectedKelasObj?.Jurusan?.kode ||
      selectedKelasObj?.Jurusan?.singkatan ||
      selectedKelasObj?.Jurusan?.ProgramKeahlian?.kode ||
      selectedKelasObj?.nama_jurusan ||
      selectedKelasObj?.Jurusan?.nama ||
      teamTeachingContext?.jurusan_context?.kode ||
      teamTeachingContext?.kelas_info?.kode_jurusan ||
      teamTeachingContext?.jurusan_context?.nama ||
      teamTeachingContext?.kelas_info?.nama_jurusan ||
      ''
    );
  }, [initialKodeJurusan, initialJurusanNama, activeTaskForSelection, selectedKelasObj, teamTeachingContext]);

  const targetClassForSubjects = selectedKelas;

  const { data: classSubjectProgressRes, isLoading: isLoadingClassSubjects } = useQuery({
    queryKey: ['class-subject-progress', targetClassForSubjects, effectiveTpId, effectiveSemId],
    queryFn: async () => {
      if (!targetClassForSubjects) return null;
      try {
        return await raporApi.getClassSubjectProgress(targetClassForSubjects, {
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
        });
      } catch {
        return null;
      }
    },
    enabled: !!targetClassForSubjects && (activeRoleTab === 'supervisi' || showMonitoringModal || isRemedialWindow),
  });

  const classProgressData = useMemo<ClassSubjectProgressData | null>(() => {
    if (!classSubjectProgressRes) return null;
    const typed = classSubjectProgressRes as unknown as { data?: ClassSubjectProgressData } & ClassSubjectProgressData;
    return typed.data || typed;
  }, [classSubjectProgressRes]);

  const classSubjectList = useMemo<ClassSubjectItem[]>(() => {
    if (!classSubjectProgressRes) return [];
    const typedRes = classSubjectProgressRes as unknown as ClassSubjectProgressResponse;
    if (Array.isArray(typedRes.subjects)) {
      return typedRes.subjects;
    }
    if (typedRes.data && Array.isArray(typedRes.data.subjects)) {
      return typedRes.data.subjects;
    }
    return [];
  }, [classSubjectProgressRes]);

  const smartMapelOptions = useMemo<SearchableSelectOption[]>(() => {
    if ((classSubjectList ?? []).length > 0) {
      return (classSubjectList ?? []).map((s) => {
        const guruLabel = s.nama_guru ? ` • Pengampu: ${s.nama_guru}` : ' • Pengampu: Belum Ditentukan';
        const isCompleted = s.status === 'completed';
        const isPartial = s.status === 'partial';

        const rightBadge = isCompleted
          ? `${s.siswa_terisi}/${s.total_siswa} Selesai`
          : isPartial
          ? `${s.siswa_terisi}/${s.total_siswa} Proses`
          : `0/${s.total_siswa || 0} Kosong`;

        const rightBadgeClass = isCompleted
          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
          : isPartial
          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700';

        const statusDotClass = isCompleted
          ? 'bg-emerald-500'
          : isPartial
          ? 'bg-amber-500 animate-pulse'
          : 'bg-slate-300 dark:bg-slate-600';

        return {
          value: s.mapel_id,
          label: `${s.nama_mapel}${guruLabel}`,
          nama_mapel: s.nama_mapel,
          nama_guru: s.nama_guru,
          rightBadge,
          rightBadgeClass,
          statusDotClass,
        };
      });
    }
    if ((subjects ?? []).length > 0 && selectedKelas) {
      return (subjects ?? []).map((m) => ({
        value: m.id,
        label: m.nama_mapel,
        nama_mapel: m.nama_mapel,
      }));
    }
    return [];
  }, [classSubjectList, subjects, selectedKelas]);

  const currentClassSubjectDetail = useMemo(() => {
    if (!selectedMapel || !(classSubjectList ?? []).length) return null;
    return (classSubjectList ?? []).find((s) => s.mapel_id === selectedMapel) || null;
  }, [selectedMapel, classSubjectList]);

  const filteredTasks = useMemo(() => {
    if (!progressInfo?.tasks) return [];
    return (progressInfo.tasks ?? []).filter((t: TeacherTaskItem) => {
      if (taskStatusFilter !== 'all' && t.status !== taskStatusFilter) return false;
      if (taskSearchQuery.trim()) {
        const q = taskSearchQuery.toLowerCase();
        const matchKelas = t.nama_kelas?.toLowerCase().includes(q);
        const matchMapel = t.nama_mapel?.toLowerCase().includes(q);
        const matchJurusan = t.kode_jurusan?.toLowerCase().includes(q) || t.nama_jurusan?.toLowerCase().includes(q);
        if (!matchKelas && !matchMapel && !matchJurusan) return false;
      }
      return true;
    });
  }, [progressInfo, taskStatusFilter, taskSearchQuery]);

  const isSubjectTeacher = useMemo(() => {
    if (!selectedKelas || !selectedMapel) return false;
    const hasInPersonalTasks = (teachingTasks ?? []).some(
      (t: TeacherTaskItem) => t.kelas_id === selectedKelas && t.mapel_id === selectedMapel
    );
    if (hasInPersonalTasks) return true;
    if (teamTeachingContext?.is_team_teaching && (teamTeachingContext.editable_slots?.length ?? 0) > 0) {
      return true;
    }
    if (activeGuruId && currentClassSubjectDetail?.guru_id) {
      return activeGuruId === currentClassSubjectDetail.guru_id;
    }
    return false;
  }, [selectedKelas, selectedMapel, teachingTasks, teamTeachingContext, activeGuruId, currentClassSubjectDetail]);

  const [isModuleFinalLocked, setIsModuleFinalLocked] = useState(false);
  const [moduleLockedByName, setModuleLockedByName] = useState<string | null>(null);
  const [isChangeLogOpen, setIsChangeLogOpen] = useState(false);

  const { data: editPolicyData } = useQuery({
    queryKey: ['nilai-edit-policy', effectiveTpId, effectiveSemId, selectedKelas, selectedMapel],
    queryFn: () =>
      raporApi.getEditPolicy({
        tahun_pelajaran_id: effectiveTpId!,
        semester_id: effectiveSemId || undefined,
        kelas_id: selectedKelas || undefined,
        mapel_id: selectedMapel || undefined,
      }),
    enabled: Boolean(effectiveTpId),
  });

  const editPolicy = editPolicyData?.data;
  const isRemedialWindow = editPolicy?.mode === 'REMEDIAL_WINDOW';
  const isArchivedAcademic = editPolicy ? !editPolicy.can_edit : !isCurrentTpActive;
  const canEditInRemedial = isRemedialWindow && (isSubjectTeacher || isAdmin || isKurikulum || isWaliKelas);
  const isReadOnly =
    explicitReadOnly ??
    (isArchivedAcademic || (isRemedialWindow ? !canEditInRemedial : (!isSubjectTeacher || isModuleFinalLocked)));

  const readOnlyReason = useMemo(() => {
    if (!isReadOnly) return '';
    if (isArchivedAcademic) {
      if (editPolicy?.reason) return editPolicy.reason;
      const namaTp = activeYear?.nama || 'Tahun Pelajaran Terpilih';
      return `Mode Arsip Akademik (Tutup Buku): ${namaTp} berstatus Non-Aktif. Pengisian nilai dikunci permanen.`;
    }
    if (isModuleFinalLocked) {
      const selfHint = isSubjectTeacher
        ? ' Gunakan tombol "Buka Kunci" untuk merevisi, dengan menuliskan alasan yang akan tercatat.'
        : ' Hubungi Guru Pengampu mata pelajaran ini atau Waka Kurikulum untuk membuka kunci revisi.';
      return `Nilai mata pelajaran ini sudah ditandai Tuntas & Dikunci untuk Rapor${moduleLockedByName ? ` oleh ${moduleLockedByName}` : ''}.${selfHint}`;
    }
    const guruPengampu = currentClassSubjectDetail?.nama_guru;
    const guruLabel = guruPengampu ? `Guru Pengampu (${guruPengampu})` : 'Guru Pengampu mata pelajaran ini';
    if (activeRoleTab === 'supervisi') {
      return `Mode Supervisi (Hanya Baca): Pengisian nilai merupakan kewenangan ${guruLabel}.`;
    }
    return `Mode Hanya Baca (Read-Only): Anda tidak terdaftar sebagai Guru Pengampu mata pelajaran ini.`;
  }, [isReadOnly, isArchivedAcademic, isModuleFinalLocked, moduleLockedByName, activeYear?.nama, activeRoleTab, currentClassSubjectDetail?.nama_guru, isSubjectTeacher, editPolicy?.reason]);

  const tabOptions: TabOption[] = useMemo(() => {
    if (isModal) return [];
    const opts: TabOption[] = [];
    if (hasTeachingTasks || !canSupervise) {
      opts.push({ id: 'my_tasks', label: 'Tugas Saya', icon: BookOpen });
    }
    if (canSupervise) {
      opts.push({ id: 'supervisi', label: 'Supervisi', icon: Layers });
    }
    return opts;
  }, [isModal, hasTeachingTasks, canSupervise]);

  const [tabInitialized, setTabInitialized] = useState(false);
  useEffect(() => {
    if (!tabInitialized && teacherProgressData !== undefined) {
      setTabInitialized(true);
      if (initialContext.tab && initialContext.tab !== 'my_tasks') return;
      if (!hasTeachingTasks && canSupervise && !initialContext.kelasId) {
        setActiveRoleTab('supervisi');
      }
    }
  }, [tabInitialized, teacherProgressData, initialContext, hasTeachingTasks, canSupervise]);

  const handleRoleTabChange = useCallback((id: string) => {
    const newTab = id as 'my_tasks' | 'supervisi';
    setActiveRoleTab(newTab);
    if (newTab === 'my_tasks') {
      if ((teachingTasks ?? []).length > 0) {
        const isPersonal = (teachingTasks ?? []).some(
          (t) => t.kelas_id === selectedKelas && t.mapel_id === selectedMapel
        );
        if (!isPersonal) {
          setSelectedKelas(teachingTasks[0].kelas_id);
          setSelectedMapel(teachingTasks[0].mapel_id);
        }
      }
    }
  }, [teachingTasks, selectedKelas, selectedMapel]);

  // Two-Way URL persistence HANYA jika bukan modal dan berada di /rapor/nilai
  useEffect(() => {
    if (!isCurrentRoute) return;
    const currentTab = activeRoleTab;
    const currentKelas = selectedKelas;
    const currentMapel = selectedMapel;
    const currentJurusan = queryJurusanId;
    const currentTp = selectedTahunPelajaran || activeYear?.id || '';
    const currentSem = selectedSemester || activeSemester?.id || '';

    saveNilaiContext({
      tab: currentTab,
      kelasId: currentKelas,
      mapelId: currentMapel,
      jurusanId: currentJurusan,
      tahunPelajaranId: currentTp,
      semesterId: currentSem,
    });

    setSearchParams((prevParams) => {
      const newParams = new URLSearchParams(prevParams);
      if (currentTab) newParams.set('tab', currentTab);
      if (currentKelas) newParams.set('kelas_id', currentKelas);
      if (currentMapel) newParams.set('mapel_id', currentMapel);
      if (currentJurusan) newParams.set('jurusan_id', currentJurusan);
      else newParams.delete('jurusan_id');
      if (currentTp) newParams.set('tahun_pelajaran_id', currentTp);
      if (currentSem) newParams.set('semester_id', currentSem);
      return newParams;
    }, { replace: true });
  }, [isCurrentRoute, activeRoleTab, selectedKelas, selectedMapel, queryJurusanId, selectedTahunPelajaran, selectedSemester, activeYear?.id, activeSemester?.id, setSearchParams]);

  useEffect(() => {
    if (activeRoleTab === 'my_tasks' && !selectedKelas && !initialContext.kelasId && progressInfo?.tasks && progressInfo.tasks.length > 0) {
      setSelectedKelas(progressInfo.tasks[0].kelas_id);
      setSelectedMapel(progressInfo.tasks[0].mapel_id);
      setSelectedJurusanId(progressInfo.tasks[0].jurusan_id || progressInfo.tasks[0].unit_jurusan_id || '');
    }
  }, [activeRoleTab, selectedKelas, initialContext.kelasId, progressInfo]);

  const { rawList: studentListHook, isLoading: isLoadingStudents } = useSiswaOptions({
    kelasId: selectedKelas,
    tahunPelajaranId: effectiveTpId,
    semesterId: effectiveSemId,
    context: 'elevated',
    onlyActive: Boolean(activeYear?.is_active),
    enabled: Boolean(selectedKelas),
  });

  const { data: existingGradesData, isLoading: isLoadingGrades } = useQuery({
    queryKey: ['grades', selectedKelas, selectedMapel, selectedJenisNilai, activeYear?.id, activeSemester?.id],
    queryFn: () => raporApi.getNilai({
      kelas_id: selectedKelas,
      mapel_id: selectedMapel,
      jenis_nilai_id: selectedJenisNilai || undefined,
      tahun_pelajaran_id: activeYear?.id,
      semester_id: activeSemester?.id
    }),
    enabled: !!selectedKelas && !!selectedMapel && !!activeYear && !!activeSemester
  });

  const selectedKelasNama = useMemo(() => {
    if (!selectedKelas) return '';
    const found = (classes ?? []).find(k => k.id === selectedKelas);
    if (found) return found.nama_kelas || (found as any).nama || '';
    const fromTask = (teachingTasks ?? []).find(t => t.kelas_id === selectedKelas);
    if (fromTask) return fromTask.nama_kelas || '';
    if (teamTeachingContext?.kelas_info?.nama_kelas) return teamTeachingContext.kelas_info.nama_kelas;
    return '';
  }, [classes, selectedKelas, teachingTasks, teamTeachingContext]);
  const selectedMapelObj = useMemo(() => (subjects ?? []).find(m => m.id === selectedMapel), [subjects, selectedMapel]);

  const memoizedStudentList = useMemo(() => {
    if (!selectedKelas) return EMPTY_STUDENT_LIST;
    return (studentListHook as unknown as ApiSiswaRecord[]) || EMPTY_STUDENT_LIST;
  }, [selectedKelas, studentListHook]);

  const memoizedExistingGrades = useMemo(() => {
    if (!selectedKelas || !selectedMapel) return EMPTY_GRADES_LIST;
    return (existingGradesData?.data as unknown as ApiGradeRecord[]) || EMPTY_GRADES_LIST;
  }, [selectedKelas, selectedMapel, existingGradesData?.data]);

  const {
    scores,
    setScores,
    kkmThreshold,
    handleKkmThresholdChange,
    handleScoreChange,
    handleBulkPaste,
    handleCopyCpToAll,
    handleClearCpAll,
    handleKeyDownGrid,
    getScoreInputStyle,
    handleSaveSubmit,
    handleDownloadTemplate,
    handleExportEraporKemendikbud,
    handleUploadSubmit,
    isSaving,
    isUploading,
    saveSuccessMsg,
    setSaveSuccessMsg,
    autoSaveStatus,
    autoSaveErrorMsg,
    lastAutoSavedAt,
  } = useScoreSheetManager({
    selectedKelas,
    selectedMapel,
    selectedJenisNilai,
    entryMode,
    activeYear,
    activeSemester,
    classes,
    subjects,
    isReadOnly,
    readOnlyReason,
    teamTeachingContext,
    studentList: memoizedStudentList,
    existingGrades: memoizedExistingGrades,
  });

  const lockedSiswaMap = useMemo(() => {
    if (!isRemedialWindow) return undefined;
    const effectiveKkm = editPolicy?.kkm ?? kkmThreshold ?? 75;
    const map = new Map<string, string>();
    (memoizedStudentList ?? []).forEach((s: ApiSiswaRecord) => {
      const st = String((s as any).status || '').trim().toUpperCase();
      if (st && !['AKTIF', 'ACTIVE'].includes(st)) {
        map.set(s.id, st === 'LULUS' || st === 'ALUMNI' ? 'Sudah Lulus • Dikunci' : `${st} • Dikunci`);
      }
    });
    if (editPolicy?.remedial_only_incomplete !== false) {
      (memoizedExistingGrades ?? []).forEach((g: any) => {
        if (map.has(g.siswa_id)) return;
        const rawScore = g?.nilai_rapor_final ?? g?.nilai;
        if (rawScore !== null && rawScore !== undefined && Number(rawScore) >= effectiveKkm) {
          map.set(g.siswa_id, 'Tuntas • Dikunci');
        }
      });
    }
    return map;
  }, [isRemedialWindow, editPolicy?.remedial_only_incomplete, editPolicy?.kkm, kkmThreshold, memoizedExistingGrades, memoizedStudentList]);

  // Guru Mapel TIDAK BOLEH mencetak rapor atau melihat tombol monitoring (hanya untuk supervisi/wali kelas)
  const isGuruMapelContext = lockedMode === 'supervisi' ? false : (isModal || effectiveRoleTab === 'my_tasks');
  const canPrintRapor = (lockedMode === 'supervisi' || !isModal) && effectiveRoleTab === 'supervisi' && canSupervise;
  const canShowMonitoring = !isGuruMapelContext && canSupervise;

  const handleNavigateCetakRapor = useCallback(() => {
    if (!canPrintRapor) return;
    const params = new URLSearchParams();
    if (selectedKelas) params.set('kelas_id', selectedKelas);
    if (activeRoleTab === 'supervisi') params.set('tab', 'supervisi');
    if (selectedTahunPelajaran || activeYear?.id) {
      params.set('tahun_pelajaran_id', selectedTahunPelajaran || activeYear?.id || '');
    }
    if (selectedSemester || activeSemester?.id) {
      params.set('semester_id', selectedSemester || activeSemester?.id || '');
    }
    const q = params.toString();
    navigate(`/rapor/cetak${q ? `?${q}` : ''}`);
  }, [canPrintRapor, activeRoleTab, selectedKelas, selectedTahunPelajaran, activeYear?.id, selectedSemester, activeSemester?.id, navigate]);

  const mainContent = (
    <div className={cn(isModal ? "space-y-2" : "space-y-4")}>
      {/* Banner Mode Arsip Akademik */}
      {isArchivedAcademic && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Lock size={16} />
            </div>
            <div>
              <div className="font-bold flex items-center gap-2">
                <span>Mode Arsip Akademik (Tutup Buku)</span>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                  Hanya Baca
                </span>
              </div>
              <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                {editPolicy?.reason || `${activeYear?.nama || 'Tahun Pelajaran Terpilih'} berstatus Non-Aktif. Pengisian nilai dikunci.`}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Toolbar Filter Terstandar — tampil di halaman penuh, atau di dalam Modal untuk Wali Kelas / Supervisi / Masa Perbaikan */}
      {(!isModal || isWaliKelas || canSupervise || isRemedialWindow) && (
        <AcademicFilterToolbar
          {...academicFilter.toolbarProps}
          enableKelas={isSupervisiMode || isWaliKelas || isRemedialWindow}
          enableMapel={isSupervisiMode || isWaliKelas || isRemedialWindow}
          mapelOptions={smartMapelOptions}
          isLoadingMapel={isLoadingClassSubjects}
          values={{
            ...academicFilter.toolbarProps.values,
            kelasId: selectedKelas,
            mapelId: selectedMapel,
          }}
          actionsLeft={
            tabOptions.length > 1 ? (
              <div className="flex items-center justify-between w-full flex-wrap gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                    Tampilan
                  </span>
                  <TabSwitcher
                    options={tabOptions}
                    activeTab={activeRoleTab}
                    onChange={handleRoleTabChange}
                  />
                </div>

                {canShowMonitoring && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowMonitoringModal(true)}
                      className="flex items-center gap-1.5 px-2.5 sm:px-3 h-[32px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 font-bold text-xs shadow-2xs transition-all cursor-pointer shrink-0"
                      title="Buka Status Monitoring Pengisian Mapel Seluruh Rombel"
                    >
                      <BarChart3 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span>Monitoring</span>
                    </button>
                  </div>
                )}
              </div>
            ) : undefined
          }
          actionsRight={
            ((canShowMonitoring && tabOptions.length <= 1) || (selectedKelas && selectedMapel)) ? (
              <div className="self-end pb-0.5 flex items-center gap-2">
                {selectedKelas && selectedMapel && (
                  <button
                    type="button"
                    onClick={() => setIsChangeLogOpen(true)}
                    className="flex items-center gap-1.5 px-3 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold text-xs shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                    title="Lihat Riwayat Perubahan Nilai"
                  >
                    <History className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span>Riwayat Perubahan</span>
                  </button>
                )}
                {canShowMonitoring && tabOptions.length <= 1 && (
                  <button
                    type="button"
                    onClick={() => setShowMonitoringModal(true)}
                    className="flex items-center gap-1.5 px-3 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold text-xs shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                    title="Buka Status Monitoring Pengisian Mapel Seluruh Rombel"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span>Monitoring</span>
                  </button>
                )}
              </div>
            ) : undefined
          }
          bottomContent={
            !isModal && activeRoleTab === 'my_tasks' && (
              hasTeachingTasks ? (
                <TeacherProgressCard
                  embedded={true}
                  progressInfo={progressInfo}
                  showProgressDetail={showProgressDetail}
                  onToggleProgressDetail={() => setShowProgressDetail(!showProgressDetail)}
                  taskStatusFilter={taskStatusFilter}
                  onSetTaskStatusFilter={setTaskStatusFilter}
                  taskSearchQuery={taskSearchQuery}
                  onSetTaskSearchQuery={setTaskSearchQuery}
                  filteredTasks={filteredTasks}
                  selectedKelas={selectedKelas}
                  selectedMapel={selectedMapel}
                  onSelectTask={(kId, mId, kNama, mNama, jId) => {
                    setSelectedKelas(kId);
                    setSelectedMapel(mId);
                    setSelectedJurusanId(jId || '');
                    toast.info(`Memilih ${kNama} — ${mNama}`);
                  }}
                />
              ) : (
                <div className="py-4 text-center space-y-2">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Belum Ada Jadwal KBM pada Periode Ini
                  </p>
                  <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                    Tidak ditemukan jadwal mengajar aktif pada Tahun Pelajaran / Semester terpilih.
                  </p>
                </div>
              )
            )
          }
        />
      )}

      {!isReadOnly && selectedKelas && selectedMapel && autoSaveStatus !== 'idle' && (
        <div className="flex items-center justify-end px-1">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border',
              autoSaveStatus === 'saving'
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800'
                : autoSaveStatus === 'saved'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                : autoSaveStatus === 'error'
                ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
            )}
          >
            {autoSaveStatus === 'saving'
              ? '⏳ Menyimpan otomatis ke server...'
              : autoSaveStatus === 'saved'
              ? `✓ Tersimpan otomatis${lastAutoSavedAt ? ` pukul ${lastAutoSavedAt}` : ''}`
              : autoSaveStatus === 'error'
              ? `⚠ Auto-save tertunda${autoSaveErrorMsg ? `: ${autoSaveErrorMsg}` : ' (draft aman di perangkat, silakan klik Simpan)'}`
              : '● Perubahan tercatat — akan tersimpan otomatis dalam 2 detik...'}
          </span>
        </div>
      )}

      {saveSuccessMsg && (
        <div className="bg-emerald-600 text-white p-4 rounded-2xl shadow-xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center font-bold text-white text-sm">
              ✓
            </div>
            <div>
              <p className="text-xs font-bold">{saveSuccessMsg}</p>
              <p className="text-[10px] text-emerald-100">Nilai siap digunakan untuk penerbitan e-Rapor resmi Dinas.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSaveSuccessMsg(null)}
            className="text-xs font-bold bg-white/20 hover:bg-white/30 px-3 py-1.5 rounded-lg transition-all text-white"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Placeholder Saat Kelas / Mapel Belum Terpilih */}
      {(!selectedKelas || !selectedMapel) && (
        <div className="text-center py-12 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
            <BookOpen size={24} />
          </div>
          <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            Pilih Kelas dan Mata Pelajaran
          </h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Silakan pilih kelas rombel dan mata pelajaran di atas untuk membuka lembar pengisian nilai siswa e-Rapor.
          </p>
        </div>
      )}

      {/* Banner Masa Perbaikan Pasca-Semester */}
      {isRemedialWindow && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Sparkles size={16} />
            </div>
            <div>
              <div className="font-bold flex flex-wrap items-center gap-2">
                <span>Mode Masa Perbaikan Terbatas ({editPolicy?.nama_semester || 'Semester Sebelumnya'})</span>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                  Audit Aktif
                </span>
              </div>
              <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                {editPolicy?.reason}{' '}
                {editPolicy?.remedial_only_incomplete ? 'Siswa yang sudah tuntas (>= KKM) tetap dikunci.' : ''}{' '}
                {editPolicy?.remedial_max_score_cap !== null && editPolicy?.remedial_max_score_cap !== undefined
                  ? `Batas maksimal nilai perbaikan: ${editPolicy.remedial_max_score_cap}.`
                  : ''}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Grid Input Nilai */}
      {selectedKelas && selectedMapel && (
        <div className={cn(isModal ? "space-y-2" : "space-y-3")}>
          {!(!isModal || isWaliKelas || canSupervise || isRemedialWindow) && (
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setIsChangeLogOpen(true)}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-xs transition-colors"
              >
                <History size={14} className="text-indigo-500" />
                <span>Riwayat Perubahan</span>
              </button>
            </div>
          )}
          <ScoreGridTable
            scores={scores}
            lockedSiswaMap={lockedSiswaMap}
            entryMode={entryMode}
            subjectName={currentClassSubjectDetail?.nama_mapel || selectedMapelObj?.nama_mapel}
            className={selectedKelasNama || undefined}
            jurusanLabel={resolvedJurusanLabel || undefined}
            teacherName={currentClassSubjectDetail?.nama_guru || undefined}
            kkmThreshold={kkmThreshold}
            onKkmThresholdChange={handleKkmThresholdChange}
            onScoreChange={handleScoreChange}
            onBulkPaste={handleBulkPaste}
            onBatchScoresChange={setScores}
            onCopyCpToAll={handleCopyCpToAll}
            onClearCpAll={handleClearCpAll}
            onKeyDownGrid={handleKeyDownGrid}
            getScoreInputStyle={getScoreInputStyle}
            onSaveSubmit={handleSaveSubmit}
            onDownloadTemplate={handleDownloadTemplate}
            onExportEraporKemendikbud={handleExportEraporKemendikbud}
            onUploadSubmit={handleUploadSubmit}
            onOpenPullCbt={() => setIsPullCbtModalOpen(true)}
            onNavigateCetakRapor={canPrintRapor ? handleNavigateCetakRapor : undefined}
            finalizationAction={
              !isArchivedAcademic && (isSubjectTeacher || canSupervise) && activeYear?.id && activeSemester?.id ? (
                <ModuleFinalizationBar
                  compact
                  moduleKey="NILAI_MAPEL"
                  scopeKey={`${selectedKelas}::${selectedMapel}`}
                  tahunPelajaranId={activeYear.id}
                  semesterId={activeSemester.id}
                  kelasId={selectedKelas}
                  mapelId={selectedMapel}
                  entityLabel={`${currentClassSubjectDetail?.nama_mapel || selectedMapelObj?.nama_mapel || 'Mapel'} (${selectedKelasNama || 'Kelas'})`}
                  disabled={isSaving || isLoadingStudents || isLoadingGrades || (!isSubjectTeacher && !canSupervise)}
                  canSelfUnlock={isSubjectTeacher}
                  onLockStatusChange={(locked, byName) => {
                    setIsModuleFinalLocked(locked);
                    setModuleLockedByName(byName || null);
                  }}
                />
              ) : undefined
            }
            isUploading={isUploading}
            isSaving={isSaving}
            isLoading={isLoadingStudents || isLoadingGrades}
            isReadOnly={isReadOnly}
            readOnlyReason={readOnlyReason}
            teamTeachingContext={teamTeachingContext}
          />
        </div>
      )}

      {/* Modal Tarik Nilai CBT Langsung ke Grid */}
      {isPullCbtModalOpen && selectedKelas && selectedMapel && (
        <CbtPullNilaiModal
          isOpen={isPullCbtModalOpen}
          onClose={() => setIsPullCbtModalOpen(false)}
          kelasId={selectedKelas}
          mapelId={selectedMapel}
          tahunPelajaranId={activeYear?.id}
          semesterId={activeSemester?.id}
          kelasNama={selectedKelasNama || selectedKelasObj?.nama_kelas || undefined}
          mapelNama={currentClassSubjectDetail?.nama_mapel || selectedMapelObj?.nama_mapel || undefined}
          kkmThreshold={kkmThreshold}
          scores={scores}
          onApplyScores={setScores}
        />
      )}

      {/* Modal Riwayat Perubahan Nilai */}
      <NilaiChangeLogModal
        isOpen={isChangeLogOpen}
        onClose={() => setIsChangeLogOpen(false)}
        tahunPelajaranId={effectiveTpId}
        semesterId={effectiveSemId}
        kelasId={selectedKelas}
        mapelId={selectedMapel}
        kelasLabel={selectedKelasNama || undefined}
        mapelLabel={currentClassSubjectDetail?.nama_mapel || selectedMapelObj?.nama_mapel || undefined}
      />

      {/* Modal Monitoring */}
      <MonitoringMapelRombelModal
        isOpen={showMonitoringModal}
        onClose={() => setShowMonitoringModal(false)}
        data={classProgressData}
        isLoading={isLoadingClassSubjects}
        selectedKelas={targetClassForSubjects}
        kelasOptions={activeRoleTab === 'wali_kelas' ? [] : kelasOptions}
        onSelectKelas={(kId) => {
          setSelectedKelas(kId);
          setSelectedMapel('');
        }}
        onSelectMapel={(mId, kId) => {
          if (kId && kId !== selectedKelas) {
            setSelectedKelas(kId);
          }
          setSelectedMapel(mId);
          toast.info('Beralih ke lembar nilai mapel terpilih');
        }}
        activeYearNama={activeYear?.nama}
        activeSemesterNama={activeSemester?.nama}
        kelasNama={selectedKelasObj?.nama_kelas || undefined}
        isWaliKelas={activeRoleTab === 'wali_kelas'}
      />
    </div>
  );

  // Jika dipanggil sebagai Modal atau di dalam Sub-Tab
  if (isModal || hideLayout) {
    return (
      <div className={cn("w-full min-w-0", isModal ? "p-0" : "p-1")}>
        {mainContent}
      </div>
    );
  }

  // Jika dipanggil sebagai Standalone Route (/rapor/nilai)
  return (
    <AcademicPageLayout
      title="Lembar Input Nilai e-Rapor"
      description="Pengisian Nilai Rapor Kurikulum Merdeka & K-13 secara cepat, fleksibel, dan terintegrasi."
      breadcrumbs={[
        { label: 'Rapor', path: '/rapor/input-nilai' },
        { label: 'Input Nilai' }
      ]}
      instruction={INPUT_NILAI_INSTRUCTION}
      hardeningModuleKey="InputNilaiPage"
    >
      <SectionCard fullWidth className="flex flex-col w-full min-w-0 border-none shadow-none bg-transparent p-0">
        {mainContent}
      </SectionCard>
    </AcademicPageLayout>
  );
});

InputNilaiView.displayName = 'InputNilaiView';
