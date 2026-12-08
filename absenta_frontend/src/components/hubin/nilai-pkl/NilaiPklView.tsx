import React, { useMemo, useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, GraduationCap, Award, AlertTriangle, Lock, Edit3 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button, SectionCard } from '@/components/ui';
import { HubCard } from '@/components/ui/hub';
import { hubinApi } from '@/api/hubin.api';
import { toast } from 'sonner';
import { useDudiOptions } from '@/hooks/useDudiOptions';
import { useJurusanOptions } from '@/hooks/useJurusanOptions';
import { useAcademicFilter } from '@/components/common/academic-filter';
import { useAuthStore } from '@/store/authStore';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useCapabilities } from '@/hooks/useCapabilities';
import { 
  scoreFieldSchema, 
  ScoreRow, 
  RawPklItem, 
  calculateNilaiAkhirPkl,
  calculateNilaiSidangFromAspects,
  evaluateDudiCompleteness,
  evaluateSidangCompleteness,
  HubinAssessmentSettings
} from './types';

// Subcomponents
import { PklUnifiedToolbar } from './PklUnifiedToolbar';
import { PklSpreadsheetSkeleton } from './PklSpreadsheetSkeleton';
import { cn } from '@/lib/utils';

const PklNilaiIndustriTab = lazy(() => import('./PklNilaiIndustriTab'));
const PklMonitoringDudiTab = lazy(() => import('./PklMonitoringDudiTab'));
const PklNilaiSidangTab = lazy(() => import('./PklNilaiSidangTab'));
const PklMonitoringSidangTab = lazy(() => import('./PklMonitoringSidangTab'));
const PklSkemaSettingsModal = lazy(() => import('./PklSkemaSettingsModal'));

export interface UniversalNilaiPklViewProps {
  jurusanId?: string;
  jurusanNama?: string;
  kelasId?: string;
  guruId?: string;
  pengujiGuruId?: string;
  isPengujiOnly?: boolean;
  tahunPelajaranId?: string;
  semesterId?: string;
  initialTab?: 'dudi' | 'sidang' | 'monitoring_sidang' | 'progres_pkl';
  activeTabOnly?: 'dudi' | 'sidang' | 'monitoring_sidang' | 'progres_pkl';
  layoutMode?: 'hubin' | 'rapor';
  isModal?: boolean;
  readOnly?: boolean;
  hideHeaderStats?: boolean;
  hideScopeBanner?: boolean;
  hideCetakRapor?: boolean;
  hideLocalFilters?: boolean;
  onClose?: () => void;
  className?: string;
}

export const NilaiPklView: React.FC<UniversalNilaiPklViewProps> = React.memo(({
  jurusanId: propJurusanId,
  jurusanNama: propJurusanNama,
  kelasId: propKelasId,
  guruId: propGuruId,
  pengujiGuruId: propPengujiGuruId,
  isPengujiOnly = false,
  tahunPelajaranId: propTpId,
  semesterId: propSemesterId,
  initialTab = 'dudi',
  activeTabOnly,
  layoutMode = 'hubin',
  isModal = false,
  readOnly = false,
  hideHeaderStats = false,
  hideScopeBanner = false,
  hideCetakRapor = false,
  hideLocalFilters = false,
  onClose,
  className
}) => {
  const isMobile = useIsMobile(768);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Settings Form State
  const [formMode, setFormMode] = useState<'DUDI_ONLY' | 'DUDI_SIDANG' | 'COMPOSITE'>('DUDI_ONLY');
  const [formWeightDudi, setFormWeightDudi] = useState<number>(70);
  const [formWeightLaporan, setFormWeightLaporan] = useState<number>(15);
  const [formWeightSidang, setFormWeightSidang] = useState<number>(15);

  // Role Scoping & Multi-Tenant Isolation
  const { user } = useAuthStore();
  const tenantId = user?.tenant_id || 'default';
  const { can, isKaprog: capIsKaprog, kaprogJurusan, isWaliKelas: capIsWaliKelas, walikelasKelas, activeGuruId: capActiveGuruId, isHubin } = useCapabilities();
  const { rawList: jurusanList } = useJurusanOptions();

  // Deteksi Konteks Pemanggilan Spesifik (Dedicated Mode)
  const isDedicatedGuidance = Boolean(propGuruId);
  const isDedicatedPenguji = Boolean(isPengujiOnly || propPengujiGuruId);

  // Mode Penguji Sidang Murni atau Meja Bimbingan Pribadi: Abaikan hak Kaprog/Wali Kelas agar antarmuka fokus 100% pada peran tersebut
  const isKaprog = (isDedicatedPenguji || isDedicatedGuidance) ? false : capIsKaprog;
  const isWaliKelas = (isDedicatedPenguji || isDedicatedGuidance) ? false : capIsWaliKelas;

  // Priority to explicit prop: Jika mode bimbingan / penguji, effectiveJurusanId TIDAK BOLEH fallback ke jurusan Kaprog!
  const effectiveJurusanId = (isDedicatedPenguji || isDedicatedGuidance)
    ? undefined 
    : (propJurusanId || (isKaprog && kaprogJurusan?.id ? kaprogJurusan.id : undefined));
  const effectiveJurusanNama = propJurusanNama || kaprogJurusan?.nama || 'Kejuruan';
  const isJurusanScoped = Boolean(effectiveJurusanId);

  const isPrivilegedHubin = !isDedicatedPenguji && !readOnly && (can('hubin.partners.manage') || user?.role?.name === 'ADMIN' || user?.role?.name === 'SUPERADMIN' || can('hubin.pkl.manage') || isKaprog || isHubin || Boolean(propJurusanId));
  const canManageAll = !isDedicatedPenguji && (isPrivilegedHubin || isWaliKelas);
  const effectiveHideCetakRapor = hideCetakRapor || isDedicatedPenguji;

  // Managerial Role: Waka Hubin & Kaprog (Bukan peran operasional guru pembimbing / penguji sidang)
  const isManagerialRole = !isDedicatedPenguji && !isDedicatedGuidance && (isHubin || isKaprog || can('hubin.partners.manage') || user?.role?.name === 'ADMIN' || user?.role?.name === 'SUPERADMIN');

  const [activeTab, setActiveTab] = useState<string>(() => {
    if (activeTabOnly) return activeTabOnly;
    if (initialTab) return initialTab;
    if (isManagerialRole) return 'progres_pkl';
    return 'dudi';
  });
  const [selectedKelas, setSelectedKelas] = useState(propKelasId || '');
  const [selectedMitra, setSelectedMitra] = useState('');
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  useEffect(() => {
    if (propKelasId) setSelectedKelas(propKelasId);
  }, [propKelasId]);

  const prevInitialTabRef = useRef(initialTab);
  useEffect(() => {
    if (activeTabOnly) {
      setActiveTab(activeTabOnly);
    } else if (initialTab && initialTab !== prevInitialTabRef.current) {
      prevInitialTabRef.current = initialTab;
      setActiveTab(initialTab);
    }
  }, [activeTabOnly, initialTab]);

  useEffect(() => {
    if (isManagerialRole && (activeTab === 'dudi' || activeTab === 'sidang')) {
      setActiveTab('progres_pkl');
    }
  }, [isManagerialRole, activeTab]);
  
  const typedUser = user as { guru_profile?: { id?: string }; guru_id?: string; Guru?: { id?: string } } | null;
  const activeGuruId = propGuruId || capActiveGuruId || typedUser?.guru_profile?.id || typedUser?.guru_id || typedUser?.Guru?.id || null;
  const canEditScheme = !readOnly && (can('hubin.partners.manage') || user?.role?.name === 'ADMIN' || user?.role?.name === 'SUPERADMIN');
  const canViewScheme = canEditScheme || can('hubin.guidance.manage') || Boolean(activeGuruId) || isKaprog || isWaliKelas || isHubin;
  
  const [guidanceScope, setGuidanceScope] = useState<'ALL' | 'MY_GUIDANCE'>(
    isDedicatedGuidance ? 'MY_GUIDANCE' : canManageAll ? 'ALL' : 'MY_GUIDANCE'
  );
  const [statusFilter, setStatusFilter] = useState<'ELIGIBLE' | 'AKTIF' | 'SELESAI' | 'ALL'>('ELIGIBLE');
  const [adminOverrideMode, setAdminOverrideMode] = useState(false);

  // Konteks View: Default adalah Monitoring (read-only) untuk seluruh siswa (scope ALL)
  // Operasional edit nilai hanya aktif jika:
  // 1. Pengguna berada di mode penguji khusus (isPengujiOnly)
  // 2. Filter aktif adalah bimbingan saya (MY_GUIDANCE)
  // 3. Admin Hubin secara eksplisit mengaktifkan Mode Koreksi (adminOverrideMode)
  const isOperatingAsGuidanceTeacher = guidanceScope === 'MY_GUIDANCE';
  const effectiveReadOnly = readOnly || (!isPengujiOnly && !isOperatingAsGuidanceTeacher && !adminOverrideMode);

  useEffect(() => {
    if (isMobile) {
      setStatusFilter('ELIGIBLE');
    }
  }, [isMobile]);

  useEffect(() => {
    if (propGuruId) {
      setGuidanceScope('MY_GUIDANCE');
    } else if (!canManageAll) {
      setGuidanceScope('MY_GUIDANCE');
    }
  }, [canManageAll, propGuruId]);

  // Academic Context Terpusat
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
    initialTpId: propTpId || '',
    initialSemesterId: propSemesterId || '',
    onTpChange: () => setSelectedKelas(''),
  });

  const {
    values: { tahunPelajaranId: selectedTp, semesterId: selectedSemester },
    handleTpChange: setSelectedTp,
    setSemesterId: setSelectedSemester,
    tpOptions,
    semesterOptions,
    isLoadingTp,
    isLoadingSem,
  } = academicFilter;

  useEffect(() => {
    if (propTpId && propTpId !== selectedTp) {
      setSelectedTp(propTpId);
    }
  }, [propTpId, selectedTp, setSelectedTp]);

  useEffect(() => {
    if (propSemesterId && propSemesterId !== selectedSemester) {
      setSelectedSemester(propSemesterId);
    }
  }, [propSemesterId, selectedSemester, setSelectedSemester]);

  // Single SSOT Query (Scoping Protected & Performance Optimized)
  const effectivePembimbingId = (isDedicatedGuidance && activeGuruId) ? activeGuruId : undefined;

  const { data: pklRekapResponse, isLoading: isLoadingRekap } = useQuery({
    queryKey: ['pkl-rekap', tenantId, selectedTp, selectedSemester, statusFilter, effectiveJurusanId, effectivePembimbingId || 'all'],
    queryFn: () =>
      hubinApi.getRekapPklSiswa({
        tahun_pelajaran_id: selectedTp || undefined,
        semester_id: selectedSemester || undefined,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        pembimbing_id: effectivePembimbingId,
      }),
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const rawList = useMemo<RawPklItem[]>(() => {
    const rawResponse = pklRekapResponse as { data?: RawPklItem[] | { list?: RawPklItem[] } } | RawPklItem[] | undefined;
    if (Array.isArray((rawResponse as { data?: RawPklItem[] })?.data)) {
      return (rawResponse as { data: RawPklItem[] }).data;
    }
    if (Array.isArray(rawResponse)) {
      return rawResponse;
    }
    return (rawResponse as { data?: { list?: RawPklItem[] } })?.data?.list || [];
  }, [pklRekapResponse]);

  const { data: hubinSettings } = useQuery({
    queryKey: ['hubin-settings', tenantId, selectedTp],
    queryFn: () => hubinApi.getSettings({ tahun_pelajaran_id: selectedTp || undefined }),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const effectiveSettings = useMemo((): HubinAssessmentSettings | undefined => {
    const raw = hubinSettings as { data?: HubinAssessmentSettings } & HubinAssessmentSettings | undefined;
    return raw?.data ?? raw;
  }, [hubinSettings]);

  const isCompositeMode = effectiveSettings?.assessmentMode === 'COMPOSITE' || effectiveSettings?.assessmentMode === 'DUDI_SIDANG';

  useEffect(() => {
    if (effectiveSettings) {
      setFormMode(effectiveSettings.assessmentMode || 'DUDI_ONLY');
      setFormWeightDudi(effectiveSettings.weightDudi ?? 70);
      setFormWeightLaporan(effectiveSettings.weightLaporan ?? 15);
      setFormWeightSidang(effectiveSettings.weightSidang ?? 15);
    }
  }, [effectiveSettings]);

  useEffect(() => {
    // Hanya alihkan ke dudi jika settings sudah terload pasti dan bukan dalam mode sidang-only serta BUKAN peran manajerial (Hubin/Kaprog)
    if (!isManagerialRole && effectiveSettings && !isCompositeMode && activeTab === 'sidang' && initialTab !== 'sidang' && activeTabOnly !== 'sidang' && !isPengujiOnly) {
      setActiveTab('dudi');
    }
  }, [effectiveSettings, isCompositeMode, activeTab, initialTab, activeTabOnly, isPengujiOnly, isManagerialRole]);

  const updateSettingsMutation = useMutation({
    mutationFn: (data: Parameters<typeof hubinApi.updateSettings>[0]) => hubinApi.updateSettings(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hubin-settings', tenantId] });
      queryClient.invalidateQueries({ queryKey: ['pkl-rekap', tenantId] });
      queryClient.invalidateQueries({ queryKey: ['rapor', tenantId] });
      toast.success('Pengaturan skema & bobot penilaian PKL berhasil disimpan!');
      setShowSettingsModal(false);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan bobot PKL');
    },
  });

  const [scores, setScores] = useState<ScoreRow[]>([]);

  useEffect(() => {
    if (Array.isArray(rawList)) {
      setScores(rawList?.map((item: RawPklItem) => {
        const jId = item.Siswa?.jurusan_id || (item.Siswa?.Kelas as any)?.jurusan_id || (item.SiswaAkademik?.kelas as any)?.jurusan_id || (item.Siswa as any)?.Jurusan?.id || '';
        const matchedJurusan = (item.Siswa as any)?.Jurusan || jurusanList.find((j) => j.id === jId);
        const nama_jurusan = matchedJurusan?.nama || (matchedJurusan as any)?.nama_jurusan || '';
        const singkatan_jurusan = matchedJurusan?.singkatan || (matchedJurusan as any)?.kode || (matchedJurusan as any)?.kode_jurusan || '';

        return {
          siswa_pkl_id: item.id || item.siswa_pkl_id || '',
          nama_siswa: item.Siswa?.nama_siswa || item.siswa_nama || '',
          nis: item.Siswa?.nis || item.nis || '',
          foto: item.Siswa?.foto || null,
          kelas_id: item.Siswa?.Kelas?.id || item.Siswa?.kelas_id || item.SiswaAkademik?.kelas_id || '',
          nama_kelas: item.Siswa?.Kelas?.nama_kelas || item.SiswaAkademik?.kelas?.nama_kelas || '',
          jurusan_id: jId,
          nama_jurusan,
          singkatan_jurusan,
          mitra_nama: item.Mitra?.nama || item.mitra_nama || '-',
          instruktur_nama: item.instruktur_nama || '',
          penanggung_jawab_nama: item.penanggung_jawab_nama || '',
          alamat_dudi: item.alamat_dudi || item.Mitra?.alamat || '',
          hard_kompetensi_teknis: item.hard_kompetensi_teknis ?? null,
          hard_sop_k3lh: item.hard_sop_k3lh ?? null,
          hard_alur_bisnis: item.hard_alur_bisnis ?? null,
          soft_kedisiplinan: item.soft_kedisiplinan ?? null,
          soft_kerajinan_inisiatif: item.soft_kerajinan_inisiatif ?? null,
          soft_kerjasama: item.soft_kerjasama ?? null,
          soft_kejujuran: item.soft_kejujuran ?? null,
          soft_tanggung_jawab: item.soft_tanggung_jawab ?? null,
          nilai_laporan: item.nilai_json?.nilai_laporan ?? null,
          nilai_sidang: item.nilai_json?.nilai_sidang ?? null,
          sidang_materi: item.nilai_json?.sidang_materi ?? null,
          sidang_komunikasi: item.nilai_json?.sidang_komunikasi ?? null,
          sidang_portofolio: item.nilai_json?.sidang_portofolio ?? null,
          sidang_sikap: item.nilai_json?.sidang_sikap ?? null,
          penguji_id: item.nilai_json?.penguji_id || null,
          penguji_nama: item.nilai_json?.penguji_nama || '',
          penguji_foto: item.penguji_foto || null,
          catatan_sidang: item.nilai_json?.catatan_sidang || '',
          ttd_siswa: item.nilai_json?.ttd_siswa || null,
          waktu_ttd_siswa: item.nilai_json?.waktu_ttd_siswa || null,
          tanggal_sidang: item.nilai_json?.tanggal_sidang || null,
          sidang_updated_at: (item as any).updated_at || null,
          file_portofolio: item.jurnal_json?.file_url || null,
          nilai_akhir_pkl: item.nilai_akhir_pkl ?? null,
          predikat_pkl: item.predikat_pkl || '-',
          catatan_pkl: item.catatan_pkl || '',
          sakit_pkl: item.sakit_pkl !== null && item.sakit_pkl !== undefined && item.sakit_pkl > 0 ? item.sakit_pkl : (item.auto_sakit ?? 0),
          izin_pkl: item.izin_pkl !== null && item.izin_pkl !== undefined && item.izin_pkl > 0 ? item.izin_pkl : (item.auto_izin ?? 0),
          alpa_pkl: item.alpa_pkl !== null && item.alpa_pkl !== undefined && item.alpa_pkl > 0 ? item.alpa_pkl : (item.auto_alpa ?? 0),
          auto_sakit: item.auto_sakit ?? 0,
          auto_izin: item.auto_izin ?? 0,
          auto_alpa: item.auto_alpa ?? 0,
          auto_hadir: item.auto_hadir ?? 0,
          nomor_sertifikat: item.nomor_sertifikat || '',
          deskripsi_tp: item.deskripsi_tp || '',
          status: item.status || 'AKTIF',
          pembimbing_id: item.Pembimbing?.id || item.pembimbing_id || '',
          pembimbing_nama: item.Pembimbing?.nama_guru || item.pembimbing_nama || '',
          pembimbing_nip: item.Pembimbing?.nip || '',
          pembimbing_foto: item.Pembimbing?.foto || item.pembimbing_foto || null,
          siswa_status: (item as any).siswa_status || (item.Siswa as any)?.status || 'AKTIF',
          siswa_alasan_keluar: (item as any).siswa_alasan_keluar || (item.Siswa as any)?.alasan_keluar || null,
          pkl_sanggah: (item as any).pkl_sanggah || (item.nilai_json as any)?.pkl_sanggah || null,
        };
      }));
    }
  }, [rawList, jurusanList]);

  const smartClassOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    let itemsForOptions = rawList;

    // LAYER 1: Penguji Sidang Priority (Meja Penguji Sidang)
    if (propPengujiGuruId || isPengujiOnly) {
      const pIdTarget = propPengujiGuruId || activeGuruId;
      itemsForOptions = rawList.filter((item) => (item.penguji_id === pIdTarget || (item as any).Penguji?.id === pIdTarget));
    }
    // LAYER 2: Guru Pembimbing PKL Priority (Meja Bimbingan Pribadi)
    // Kaprog yang membimbing siswa jurusan lain HARUS BISA melihat semua kelas bimbingannya tanpa terpotong!
    else if (guidanceScope === 'MY_GUIDANCE' && activeGuruId) {
      itemsForOptions = rawList.filter((item) => (item.Pembimbing?.id || item.pembimbing_id) === activeGuruId);
    }
    // LAYER 3: Kaprog Monitoring Priority (Meja Monitoring Jurusan)
    else if (guidanceScope === 'ALL' && isJurusanScoped) {
      const jIdTarget = effectiveJurusanId;
      const jSingkatan = (kaprogJurusan?.singkatan || '').toLowerCase();
      itemsForOptions = rawList.filter((item) => {
        const jId = item.Siswa?.jurusan_id || (item.Siswa?.Kelas as any)?.jurusan_id || (item.SiswaAkademik?.kelas as any)?.jurusan_id;
        if (jIdTarget && jId === jIdTarget) return true;
        const kName = (item.Siswa?.Kelas?.nama_kelas || item.SiswaAkademik?.kelas?.nama_kelas || '').toLowerCase();
        if (jSingkatan && kName.includes(jSingkatan)) return true;
        return false;
      });
    }
    // LAYER 4: Wali Kelas Monitoring Priority (Meja Kelas)
    else if (guidanceScope === 'ALL' && isWaliKelas && !isPrivilegedHubin && walikelasKelas?.id && !effectiveJurusanId) {
      itemsForOptions = rawList.filter((item) => {
        const kId = item.Siswa?.Kelas?.id || item.Siswa?.kelas_id || item.SiswaAkademik?.kelas_id;
        return kId === walikelasKelas.id;
      });
    }

    itemsForOptions.forEach((item) => {
      const kId = item.Siswa?.Kelas?.id || item.Siswa?.kelas_id || item.SiswaAkademik?.kelas_id;
      const kName = item.Siswa?.Kelas?.nama_kelas || item.SiswaAkademik?.kelas?.nama_kelas;
      if (kId && kName) {
        const existing = map.get(kId);
        if (existing) {
          existing.count++;
        } else {
          map.set(kId, { id: kId, name: kName, count: 1 });
        }
      }
    });

    return Array.from(map.values())
      ?.sort((a, b) => a.name.localeCompare(b.name))
      ?.map((k) => ({
        value: k.id,
        label: `${k.name} (${k.count} Siswa)`,
      })) || [];
  }, [rawList, guidanceScope, activeGuruId, propPengujiGuruId, isPengujiOnly, isJurusanScoped, effectiveJurusanId, kaprogJurusan, isWaliKelas, isPrivilegedHubin, walikelasKelas]);

  const displayedScores = useMemo(() => {
    let filtered = scores;

    // LAYER 1: Penguji Sidang Priority (Meja Penguji Sidang)
    if (propPengujiGuruId || isPengujiOnly) {
      const pIdTarget = propPengujiGuruId || activeGuruId;
      filtered = filtered.filter((s) => Boolean(s.penguji_id && s.penguji_id === pIdTarget));
    }
    // LAYER 2: Guru Pembimbing PKL Priority (Meja Bimbingan Pribadi)
    // Kaprog yang membimbing siswa jurusan lain HARUS BISA melihat semua siswa bimbingannya tanpa terpotong!
    else if (guidanceScope === 'MY_GUIDANCE' && activeGuruId) {
      filtered = filtered.filter((s) => s.pembimbing_id === activeGuruId);
    }
    // LAYER 3: Kaprog Monitoring Priority (Meja Monitoring Jurusan)
    else if (guidanceScope === 'ALL' && isJurusanScoped) {
      const jIdTarget = effectiveJurusanId;
      const jSingkatan = (kaprogJurusan?.singkatan || '').toLowerCase();
      filtered = filtered.filter((s) => {
        if (jIdTarget && (s as any).jurusan_id === jIdTarget) return true;
        const kelasLower = (s.nama_kelas || '').toLowerCase();
        if (jSingkatan && kelasLower.includes(jSingkatan)) return true;
        return false;
      });
    }
    // LAYER 4: Wali Kelas Monitoring Priority (Meja Kelas)
    else if (guidanceScope === 'ALL' && isWaliKelas && !isPrivilegedHubin && walikelasKelas?.id && !effectiveJurusanId) {
      filtered = filtered.filter((s) => s.kelas_id === walikelasKelas.id);
    }

    // Secondary Filter: Specific Kelas Selected
    if (selectedKelas) {
      filtered = filtered.filter((s) => s.kelas_id === selectedKelas);
    }

    return filtered;
  }, [scores, selectedKelas, guidanceScope, activeGuruId, propPengujiGuruId, isPengujiOnly, isWaliKelas, isPrivilegedHubin, walikelasKelas, isJurusanScoped, effectiveJurusanId, kaprogJurusan]);

  const kpiStats = useMemo(() => {
    const list = displayedScores || [];
    const total = list.length;
    const dudiLengkap = list.filter((s) => evaluateDudiCompleteness(s).isComplete).length;
    const sidangLengkap = list.filter((s) => evaluateSidangCompleteness(s).isComplete).length;
    const tuntas = list.filter((s) => {
      const dudiOk = evaluateDudiCompleteness(s).isComplete;
      const sidangOk = !isCompositeMode || evaluateSidangCompleteness(s).isComplete;
      return dudiOk && sidangOk && s.nilai_akhir_pkl !== null && s.nilai_akhir_pkl !== undefined && Number(s.nilai_akhir_pkl) > 0;
    }).length;
    const belumLengkap = Math.max(0, total - tuntas);

    return { total, dudiLengkap, sidangLengkap, tuntas, belumLengkap };
  }, [displayedScores, isCompositeMode]);

  const allScopedCount = useMemo(() => {
    if (guidanceScope === 'MY_GUIDANCE' && activeGuruId) {
      return rawList.filter((item: RawPklItem) => {
        const pId = item.Pembimbing?.id || item.pembimbing_id;
        return pId === activeGuruId;
      }).length;
    }
    if (isWaliKelas && !isPrivilegedHubin && walikelasKelas?.id && !effectiveJurusanId) {
      return rawList.filter((item: RawPklItem) => {
        const kId = item.Siswa?.Kelas?.id || item.Siswa?.kelas_id || item.SiswaAkademik?.kelas_id;
        return kId === walikelasKelas.id;
      }).length;
    }
    if (isJurusanScoped) {
      const jIdTarget = effectiveJurusanId;
      const jSingkatan = (kaprogJurusan?.singkatan || '').toLowerCase();
      return rawList.filter((item: RawPklItem) => {
        const jId = item.Siswa?.jurusan_id || (item.Siswa?.Kelas as any)?.jurusan_id || (item.SiswaAkademik?.kelas as any)?.jurusan_id;
        if (jIdTarget && jId === jIdTarget) return true;
        const kName = (item.Siswa?.Kelas?.nama_kelas || item.SiswaAkademik?.kelas?.nama_kelas || '').toLowerCase();
        if (jSingkatan && kName.includes(jSingkatan)) return true;
        return false;
      }).length;
    }
    return rawList.length;
  }, [rawList, guidanceScope, activeGuruId, isWaliKelas, isPrivilegedHubin, walikelasKelas, isJurusanScoped, effectiveJurusanId, kaprogJurusan]);

  const myGuidanceCountNilai = useMemo(() => {
    if (!activeGuruId) return 0;
    return rawList.filter((item: RawPklItem) => {
      const pId = item.Pembimbing?.id || item.pembimbing_id;
      return pId === activeGuruId;
    }).length;
  }, [rawList, activeGuruId]);

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedKelas, selectedTp, selectedSemester, guidanceScope, statusFilter]);

  const totalItems = displayedScores.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedScores = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return displayedScores.slice(start, start + itemsPerPage);
  }, [displayedScores, currentPage, itemsPerPage]);

  const saveBatchMutation = useMutation({
    mutationFn: hubinApi.upsertNilaiPklBatch,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pkl-rekap'] });
      queryClient.invalidateQueries({ queryKey: ['rapor'] });
      queryClient.invalidateQueries({ queryKey: ['penempatan-pkl'] });
      queryClient.invalidateQueries({ queryKey: ['kaprog-pkl-summary'] });
      queryClient.invalidateQueries({ queryKey: ['kaprog-stats'] });
      toast.success('Nilai PKL, identitas instruktur, dan presensi berhasil disimpan!');
    },
    onError: (err: any) => {
      console.error('Error saving batch nilai PKL:', err);
      const msg = err?.response?.data?.message || err?.message || 'Gagal menyimpan nilai PKL';
      toast.error(msg);
    }
  });

  const handleScoreChange = useCallback((siswaPklId: string, field: keyof ScoreRow, val: string | number | null) => {
    if (effectiveReadOnly) return;
    setScores(prev => {
      const clone = [...(prev || [])];
      const index = clone.findIndex(s => s.siswa_pkl_id === siswaPklId);
      if (index === -1) return prev;
      const target = { ...clone[index] };

      if (field.startsWith('hard_') || field.startsWith('soft_') || field === 'nilai_laporan' || field === 'nilai_sidang' || field.startsWith('sidang_')) {
        const parsedVal = val === '' || val === null ? null : Math.min(100, Math.max(0, parseFloat(String(val)) || 0));
        scoreFieldSchema.parse(parsedVal);
        (target as Record<string, unknown>)[field] = parsedVal;

        // Jika mengubah aspek sidang, hitung otomatis nilai_sidang
        if (field.startsWith('sidang_')) {
          target.nilai_sidang = calculateNilaiSidangFromAspects(target);
        }

        const calculated = calculateNilaiAkhirPkl(target, effectiveSettings);
        target.nilai_akhir_pkl = calculated.nilai_akhir_pkl;
        target.predikat_pkl = calculated.predikat_pkl;
      } else if (field === 'sakit_pkl' || field === 'izin_pkl' || field === 'alpa_pkl') {
        const numVal = val === '' || val === null || val === undefined ? 0 : Math.max(0, parseInt(String(val), 10) || 0);
        (target as Record<string, unknown>)[field] = numVal;
      } else {
        (target as Record<string, unknown>)[field] = val;
      }

      clone[index] = target;
      return clone;
    });
  }, [effectiveSettings, effectiveReadOnly]);

  const handleApplyToSameMitra = useCallback((mitraNama: string, instruktur?: string, pic?: string) => {
    if (effectiveReadOnly || !mitraNama || (!instruktur && !pic)) return;
    setScores(prev => prev?.map(s => {
      if (s.mitra_nama === mitraNama) {
        return {
          ...s,
          ...(instruktur !== undefined ? { instruktur_nama: instruktur } : {}),
          ...(pic !== undefined ? { penanggung_jawab_nama: pic } : {})
        };
      }
      return s;
    }) || []);
    toast.success(`Data pemilik & instruktur diterapkan ke seluruh siswa di ${mitraNama}`);
  }, [effectiveReadOnly]);

  const handleSyncFromDailyAttendance = useCallback(() => {
    if (effectiveReadOnly) return;
    setScores(prev => prev?.map(s => ({
      ...s,
      sakit_pkl: s.auto_sakit ?? 0,
      izin_pkl: s.auto_izin ?? 0,
      alpa_pkl: s.auto_alpa ?? 0,
    })) || []);
    toast.success('Presensi PKL (S/I/A) berhasil ditarik & disinkronkan dari data absensi harian siswa!');
  }, [effectiveReadOnly]);

  const handleNavigateCetakRapor = useCallback(() => {
    const params = new URLSearchParams();
    if (selectedKelas) params.set('kelas_id', selectedKelas);
    if (selectedTp) params.set('tahun_pelajaran_id', selectedTp);
    if (selectedSemester) params.set('semester_id', selectedSemester);
    const qs = params.toString();
    navigate(`/rapor/cetak${qs ? `?${qs}` : ''}`);
  }, [navigate, selectedKelas, selectedTp, selectedSemester]);

  const handleSaveBatch = useCallback(() => {
    if (effectiveReadOnly) return;
    const targetScores = isPengujiOnly ? displayedScores : scores;
    if (!targetScores || targetScores.length === 0) {
      toast.error('Tidak ada data siswa untuk disimpan');
      return;
    }
    // Strict Mode: Filter UI is ONLY for reading data. Do not pass filter state to grade batch write.
    saveBatchMutation.mutate({
      scores: targetScores?.map(s => ({
        siswa_pkl_id: s.siswa_pkl_id,
        hard_kompetensi_teknis: s.hard_kompetensi_teknis,
        hard_sop_k3lh: s.hard_sop_k3lh,
        hard_alur_bisnis: s.hard_alur_bisnis,
        soft_kedisiplinan: s.soft_kedisiplinan,
        soft_kerajinan_inisiatif: s.soft_kerajinan_inisiatif,
        soft_kerjasama: s.soft_kerjasama,
        soft_kejujuran: s.soft_kejujuran,
        soft_tanggung_jawab: s.soft_tanggung_jawab,
        nilai_laporan: s.nilai_laporan,
        nilai_sidang: s.nilai_sidang,
        sidang_materi: s.sidang_materi,
        sidang_komunikasi: s.sidang_komunikasi,
        sidang_portofolio: s.sidang_portofolio,
        sidang_sikap: s.sidang_sikap,
        penguji_id: s.penguji_id,
        penguji_nama: s.penguji_nama,
        catatan_sidang: s.catatan_sidang,
        nilai_akhir_pkl: s.nilai_akhir_pkl,
        predikat_pkl: s.predikat_pkl,
        catatan_pkl: s.catatan_pkl,
        sakit_pkl: Number(s.sakit_pkl) || 0,
        izin_pkl: Number(s.izin_pkl) || 0,
        alpa_pkl: Number(s.alpa_pkl) || 0,
        nomor_sertifikat: s.nomor_sertifikat,
        deskripsi_tp: s.deskripsi_tp,
        instruktur_nama: s.instruktur_nama,
        penanggung_jawab_nama: s.penanggung_jawab_nama,
        alamat_dudi: s.alamat_dudi,
        tahun_pelajaran_id: selectedTp || undefined,
        semester_id: selectedSemester || undefined
      })) || []
    });
  }, [scores, displayedScores, isPengujiOnly, selectedTp, selectedSemester, saveBatchMutation, effectiveReadOnly]);

  const handleClearScores = useCallback((target: 'dudi' | 'sidang', specificSiswaPklId?: string) => {
    if (effectiveReadOnly) return;

    const targetList = specificSiswaPklId 
      ? scores.filter(s => s.siswa_pkl_id === specificSiswaPklId)
      : displayedScores;

    if (targetList.length === 0) {
      toast.error('Tidak ada siswa yang dipilih');
      return;
    }

    const confirmMsg = specificSiswaPklId
      ? `Kosongkan nilai ${target === 'dudi' ? 'DUDI' : 'Sidang'} untuk ${targetList[0]?.nama_siswa || 'siswa ini'}?`
      : `Apakah Anda yakin ingin mengosongkan nilai ${target === 'dudi' ? 'DUDI' : 'Sidang'} untuk ${targetList.length} siswa yang sedang ditampilkan? Tindakan ini akan menghapus nilai dan mengembalikan status ke Aktif.`;

    if (!window.confirm(confirmMsg)) return;

    const targetIds = new Set(targetList.map(t => t.siswa_pkl_id));

    setScores(prev => {
      const clone = [...(prev || [])];
      return clone.map(s => {
        if (!targetIds.has(s.siswa_pkl_id)) return s;

        if (target === 'dudi') {
          return {
            ...s,
            hard_kompetensi_teknis: null,
            hard_sop_k3lh: null,
            hard_alur_bisnis: null,
            soft_kedisiplinan: null,
            soft_kerajinan_inisiatif: null,
            soft_kerjasama: null,
            soft_kejujuran: null,
            soft_tanggung_jawab: null,
            nilai_akhir_pkl: null,
            predikat_pkl: null,
            status: 'AKTIF',
          };
        } else {
          return {
            ...s,
            nilai_laporan: null,
            nilai_sidang: null,
            sidang_materi: null,
            sidang_komunikasi: null,
            sidang_portofolio: null,
            sidang_sikap: null,
            catatan_sidang: null,
          };
        }
      });
    });

    const payloadScores = targetList.map(s => {
      if (target === 'dudi') {
        return {
          ...s,
          hard_kompetensi_teknis: null,
          hard_sop_k3lh: null,
          hard_alur_bisnis: null,
          soft_kedisiplinan: null,
          soft_kerajinan_inisiatif: null,
          soft_kerjasama: null,
          soft_kejujuran: null,
          soft_tanggung_jawab: null,
          nilai_akhir_pkl: null,
          predikat_pkl: null,
        };
      } else {
        return {
          ...s,
          nilai_laporan: null,
          nilai_sidang: null,
          sidang_materi: null,
          sidang_komunikasi: null,
          sidang_portofolio: null,
          sidang_sikap: null,
          catatan_sidang: null,
        };
      }
    });

    saveBatchMutation.mutate({
      scores: payloadScores.map(s => ({
        siswa_pkl_id: s.siswa_pkl_id,
        hard_kompetensi_teknis: s.hard_kompetensi_teknis,
        hard_sop_k3lh: s.hard_sop_k3lh,
        hard_alur_bisnis: s.hard_alur_bisnis,
        soft_kedisiplinan: s.soft_kedisiplinan,
        soft_kerajinan_inisiatif: s.soft_kerajinan_inisiatif,
        soft_kerjasama: s.soft_kerjasama,
        soft_kejujuran: s.soft_kejujuran,
        soft_tanggung_jawab: s.soft_tanggung_jawab,
        nilai_laporan: s.nilai_laporan,
        nilai_sidang: s.nilai_sidang,
        sidang_materi: s.sidang_materi,
        sidang_komunikasi: s.sidang_komunikasi,
        sidang_portofolio: s.sidang_portofolio,
        sidang_sikap: s.sidang_sikap,
        penguji_id: s.penguji_id,
        penguji_nama: s.penguji_nama,
        catatan_sidang: s.catatan_sidang,
        nilai_akhir_pkl: s.nilai_akhir_pkl,
        predikat_pkl: s.predikat_pkl,
        catatan_pkl: s.catatan_pkl,
        sakit_pkl: Number(s.sakit_pkl) || 0,
        izin_pkl: Number(s.izin_pkl) || 0,
        alpa_pkl: Number(s.alpa_pkl) || 0,
        nomor_sertifikat: s.nomor_sertifikat,
        deskripsi_tp: s.deskripsi_tp,
        instruktur_nama: s.instruktur_nama,
        penanggung_jawab_nama: s.penanggung_jawab_nama,
        alamat_dudi: s.alamat_dudi,
        tahun_pelajaran_id: selectedTp || undefined,
        semester_id: selectedSemester || undefined
      }))
    });
  }, [effectiveReadOnly, scores, displayedScores, saveBatchMutation]);

  const isSidangAvailable = isCompositeMode || initialTab === 'sidang' || isKaprog || isPrivilegedHubin || isPengujiOnly;
  const isMonitoringAvailable = isPrivilegedHubin || canManageAll || isKaprog || isHubin;
  const tabs = useMemo(() => {
    if (activeTabOnly === 'progres_pkl') {
      return [{ id: 'progres_pkl', label: `📊 Progres Input PKL (${displayedScores.length})` }];
    }
    if (activeTabOnly === 'monitoring_sidang') {
      return [{ id: 'monitoring_sidang', label: `📈 Monitoring Sidang (${displayedScores.length})` }];
    }
    if (activeTabOnly === 'dudi') {
      return [{ id: 'dudi', label: `🏢 DUDI (${displayedScores.length})` }];
    }
    if (activeTabOnly === 'sidang' || isPengujiOnly) {
      return [{ id: 'sidang', label: `🎓 Sidang PKL (${displayedScores.length})` }];
    }

    // Role Waka Hubin & Kaprog: Tab operasional DUDI dan Sidang DILENYAPKAN dari pandangan!
    // Hanya tampilkan subtab manajerial: Progres Input PKL & Monitoring Sidang
    if (isManagerialRole) {
      return [
        { id: 'progres_pkl', label: `📊 Progres Input PKL (${displayedScores.length})` },
        { id: 'monitoring_sidang', label: `📈 Monitoring Sidang (${displayedScores.length})` },
      ];
    }

    // Peran Operasional: Guru Pembimbing PKL / Penguji Sidang
    return [
      { id: 'dudi', label: `🏢 DUDI (${displayedScores.length})` },
      ...(isSidangAvailable ? [{ id: 'sidang', label: `🎓 Sidang (${displayedScores.length})` }] : []),
      ...(isMonitoringAvailable ? [{ id: 'monitoring_sidang', label: `📈 Monitoring Sidang (${displayedScores.length})` }] : []),
    ];
  }, [displayedScores.length, isManagerialRole, isSidangAvailable, isMonitoringAvailable, isPengujiOnly, activeTabOnly]);

  return (
    <div className={cn('space-y-4', className)}>
      <SectionCard fullWidth className="flex flex-col w-full min-w-0 space-y-4 border-none shadow-none bg-transparent p-0">
        {/* Banner Khusus Kaprog: Hanya muncul jika bukan modal dan tidak di-hide */}
        {guidanceScope === 'ALL' && isJurusanScoped && !isModal && !hideScopeBanner && activeTab !== 'monitoring_sidang' && activeTab !== 'progres_pkl' && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/50 rounded-2xl text-xs text-indigo-900 dark:text-indigo-200">
            <div className="flex items-center gap-2.5">
              <ShieldCheck size={18} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
              <div>
                <span className="font-bold">Mode Ketua Program Keahlian (Kaprog):</span>{' '}
                <span>
                  Rekap nilai PKL dibatasi otomatis untuk Jurusan{' '}
                  <strong>{effectiveJurusanNama}</strong>.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/dashboard?tab=pkl')}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 shadow-2xs hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              title="Buka Formulasi TP PKL di Dashboard Kaprog"
            >
              <GraduationCap size={13} />
              <span>Dashboard Kaprog (Formulasi TP) →</span>
            </button>
          </div>
        )}

        {/* Banner Bimbingan Saya untuk Multi-Peran Kaprog */}
        {guidanceScope === 'MY_GUIDANCE' && isKaprog && !isModal && !hideScopeBanner && activeTab !== 'monitoring_sidang' && activeTab !== 'progres_pkl' && (
          <div className="flex items-center gap-2.5 p-3 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 rounded-2xl text-xs text-amber-900 dark:text-amber-200">
            <ShieldCheck size={18} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <span className="font-bold">Meja Guru Pembimbing PKL:</span>{' '}
              <span>
                Menampilkan seluruh siswa yang Anda bimbing langsung secara penuh (termasuk siswa penugasan lintas jurusan).
              </span>
            </div>
          </div>
        )}

        {isWaliKelas && !isKaprog && !isPrivilegedHubin && !isModal && !hideScopeBanner && activeTab !== 'monitoring_sidang' && activeTab !== 'progres_pkl' && (
          <div className="flex items-center gap-2.5 p-3 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 rounded-2xl text-xs text-emerald-900 dark:text-emerald-200">
            <ShieldCheck size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <span className="font-bold">Mode Wali Kelas (Monitoring Kelas Binaan):</span>{' '}
              <span>
                Rekap nilai PKL disaring khusus untuk siswa kelas{' '}
                <strong>{walikelasKelas?.nama_kelas || 'Binaan Anda'}</strong>.
              </span>
            </div>
          </div>
        )}

        {/* KPI Strip Monitoring Progres Nilai PKL (Shopee-Grade Hairline Strip) */}
        {!isPengujiOnly && !hideHeaderStats && activeTab !== 'monitoring_sidang' && activeTab !== 'progres_pkl' && (
          <HubCard noPadding className="w-full">
            <div className={cn(
              "grid divide-x divide-slate-100 dark:divide-slate-800/80 py-2 sm:py-2.5 text-center",
              isCompositeMode ? "grid-cols-5" : "grid-cols-4"
            )}>
              <div className="px-1 min-w-0">
                <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-none">
                  {kpiStats.total}
                </div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 truncate">
                  Total Siswa
                </div>
              </div>

              <div className="px-1 min-w-0">
                <div className="text-sm sm:text-base font-black text-blue-600 dark:text-blue-400 leading-none">
                  {kpiStats.dudiLengkap}
                  <span className="text-[10px] font-normal text-slate-400 ml-1 hidden sm:inline">
                    ({kpiStats.total > 0 ? Math.round((kpiStats.dudiLengkap / kpiStats.total) * 100) : 0}%)
                  </span>
                </div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 truncate">
                  Nilai DUDI
                </div>
              </div>

              {isCompositeMode && (
                <div className="px-1 min-w-0">
                  <div className="text-sm sm:text-base font-black text-purple-600 dark:text-purple-400 leading-none">
                    {kpiStats.sidangLengkap}
                    <span className="text-[10px] font-normal text-slate-400 ml-1 hidden sm:inline">
                      ({kpiStats.total > 0 ? Math.round((kpiStats.sidangLengkap / kpiStats.total) * 100) : 0}%)
                    </span>
                  </div>
                  <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 truncate">
                    Nilai Sidang
                  </div>
                </div>
              )}

              <div className="px-1 min-w-0">
                <div className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 leading-none">
                  {kpiStats.tuntas}
                  <span className="text-[10px] font-normal text-slate-400 ml-1 hidden sm:inline">
                    ({kpiStats.total > 0 ? Math.round((kpiStats.tuntas / kpiStats.total) * 100) : 0}%)
                  </span>
                </div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 truncate">
                  Siap Cetak
                </div>
              </div>

              <div className="px-1 min-w-0">
                <div className="text-sm sm:text-base font-black text-rose-600 dark:text-rose-400 leading-none">
                  {kpiStats.belumLengkap}
                </div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 truncate">
                  Belum Lengkap
                </div>
              </div>
            </div>
          </HubCard>
        )}

        {/* Banner Peringatan Mode Koreksi Admin */}
        {adminOverrideMode && !isPengujiOnly && (
          <div className="flex items-center justify-between gap-3 p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-600 shrink-0" />
              <span>
                <strong>Mode Koreksi Nilai Aktif (Admin Override):</strong> Anda memiliki izin mengedit nilai langsung seluruh siswa. Harap pastikan perubahan sesuai dokumen otentik dari DUDI / Penguji.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAdminOverrideMode(false)}
              className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors shrink-0 cursor-pointer"
            >
              Kunci & Selesai Koreksi
            </button>
          </div>
        )}

        {/* Unified Control Toolbar Container: Sembunyikan dalam mode penguji sidang atau hideLocalFilters */}
        {!isPengujiOnly && !hideLocalFilters && (
          <PklUnifiedToolbar
            selectedTp={selectedTp}
            selectedSemester={selectedSemester}
            setSelectedTp={setSelectedTp}
            setSelectedSemester={setSelectedSemester}
            tpOptions={tpOptions}
            semesterOptions={semesterOptions}
            isLoadingTp={isLoadingTp}
            isLoadingSem={isLoadingSem}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            tabs={tabs}
            canViewScheme={canViewScheme}
            canEditScheme={canEditScheme}
            isCompositeMode={isCompositeMode}
            effectiveSettings={effectiveSettings ? {
              assessmentMode: effectiveSettings.assessmentMode || 'DUDI_ONLY',
              weightDudi: effectiveSettings.weightDudi ?? 70,
              weightLaporan: effectiveSettings.weightLaporan ?? 15,
              weightSidang: effectiveSettings.weightSidang ?? 15,
            } : undefined}
            onOpenSettings={() => {
              setFormMode(effectiveSettings?.assessmentMode || 'DUDI_ONLY');
              setFormWeightDudi(effectiveSettings?.weightDudi ?? 70);
              setFormWeightLaporan(effectiveSettings?.weightLaporan ?? 15);
              setFormWeightSidang(effectiveSettings?.weightSidang ?? 15);
              setShowSettingsModal(true);
            }}
            canManageAll={canManageAll}
            activeGuruId={activeGuruId}
            isKaprog={isKaprog || isJurusanScoped}
            isWaliKelas={isWaliKelas}
            walikelasKelas={walikelasKelas}
            allScopedCount={allScopedCount}
            myGuidanceCountNilai={myGuidanceCountNilai}
            guidanceScope={guidanceScope}
            setGuidanceScope={setGuidanceScope}
            isMobile={isMobile}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            selectedKelas={selectedKelas}
            setSelectedKelas={setSelectedKelas}
            smartClassOptions={smartClassOptions}
            scoresCount={guidanceScope === 'MY_GUIDANCE' ? myGuidanceCountNilai : (isJurusanScoped || isWaliKelas ? allScopedCount : scores.length)}
            isLoadingRekap={isLoadingRekap}
            onSaveBatch={handleSaveBatch}
            isSavingBatch={saveBatchMutation.isPending}
            displayedScoresLength={displayedScores.length}
            hideLocalFilters={hideLocalFilters}
          />
        )}

        {/* Compact Scheme Awareness & Sub-Tab Bar saat hideLocalFilters aktif (misal di Dashboard Pembimbing PKL) */}
        {!isPengujiOnly && hideLocalFilters && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2.5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800/70 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                <Award size={13} className="shrink-0" />
                <span>
                  Skema:{' '}
                  {effectiveSettings?.assessmentMode === 'COMPOSITE'
                    ? `Komposit (${effectiveSettings?.weightDudi ?? 70}% DUDI • ${effectiveSettings?.weightLaporan ?? 15}% Laporan • ${effectiveSettings?.weightSidang ?? 15}% Sidang)`
                    : effectiveSettings?.assessmentMode === 'DUDI_SIDANG'
                    ? `DUDI + Sidang (${effectiveSettings?.weightDudi ?? 70}% DUDI • ${effectiveSettings?.weightSidang ?? 30}% Sidang)`
                    : 'Nilai DUDI (100%)'}
                </span>
              </span>
              {canEditScheme && (
                <button
                  type="button"
                  onClick={() => {
                    setFormMode(effectiveSettings?.assessmentMode || 'DUDI_ONLY');
                    setFormWeightDudi(effectiveSettings?.weightDudi ?? 70);
                    setFormWeightLaporan(effectiveSettings?.weightLaporan ?? 15);
                    setFormWeightSidang(effectiveSettings?.weightSidang ?? 15);
                    setShowSettingsModal(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Edit3 size={12} />
                  <span>Ubah Skema</span>
                </button>
              )}
            </div>

            {tabs.length > 1 && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl self-start sm:self-auto">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap',
                      activeTab === t.id
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <Suspense fallback={<PklSpreadsheetSkeleton isMobile={isMobile} />}>
          {(activeTab === 'dudi' || activeTab === 'nilai') && (
            <PklNilaiIndustriTab
              hideFilterCard={true}
              canManageAll={canManageAll}
              effectiveSettings={effectiveSettings}
              activeGuruId={activeGuruId || undefined}
              isKaprog={isKaprog || isJurusanScoped}
              isWaliKelas={isWaliKelas}
              walikelasKelas={walikelasKelas}
              allScopedCount={allScopedCount}
              myGuidanceCountNilai={myGuidanceCountNilai}
              guidanceScope={guidanceScope}
              setGuidanceScope={setGuidanceScope}
              isMobile={isMobile}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              selectedTp={selectedTp}
              selectedSemester={selectedSemester}
              setSelectedTp={setSelectedTp}
              setSelectedSemester={setSelectedSemester}
              tpOptions={tpOptions}
              semesterOptions={semesterOptions}
              isLoadingTp={isLoadingTp}
              isLoadingSem={isLoadingSem}
              selectedKelas={selectedKelas}
              setSelectedKelas={setSelectedKelas}
              smartClassOptions={smartClassOptions}
              isLoadingRekap={isLoadingRekap}
              totalRawScores={scores.length}
              onSaveBatch={handleSaveBatch}
              isSavingBatch={saveBatchMutation.isPending}
              displayedScores={displayedScores}
              paginatedScores={paginatedScores}
              currentPage={currentPage}
              totalPages={totalPages}
              itemsPerPage={itemsPerPage}
              setItemsPerPage={setItemsPerPage}
              setCurrentPage={setCurrentPage}
              handleScoreChange={handleScoreChange}
              handleApplyToSameMitra={handleApplyToSameMitra}
              handleSyncFromDailyAttendance={handleSyncFromDailyAttendance}
              onNavigateCetakRapor={effectiveHideCetakRapor ? undefined : handleNavigateCetakRapor}
              onClearScores={(id) => handleClearScores('dudi', id)}
              readOnly={effectiveReadOnly}
              isAdminOverride={adminOverrideMode}
              onToggleAdminOverride={canManageAll ? () => setAdminOverrideMode(prev => !prev) : undefined}
            />
          )}

          {activeTab === 'sidang' && (
            <PklNilaiSidangTab
              hideFilterCard={true}
              canManageAll={canManageAll}
              activeGuruId={activeGuruId || undefined}
              isKaprog={isKaprog || isJurusanScoped}
              isWaliKelas={isWaliKelas}
              walikelasKelas={walikelasKelas}
              allScopedCount={allScopedCount}
              myGuidanceCountNilai={myGuidanceCountNilai}
              guidanceScope={guidanceScope}
              setGuidanceScope={setGuidanceScope}
              isMobile={isMobile}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              selectedTp={selectedTp}
              selectedSemester={selectedSemester}
              setSelectedTp={setSelectedTp}
              setSelectedSemester={setSelectedSemester}
              tpOptions={tpOptions}
              semesterOptions={semesterOptions}
              isLoadingTp={isLoadingTp}
              isLoadingSem={isLoadingSem}
              selectedKelas={selectedKelas}
              setSelectedKelas={setSelectedKelas}
              smartClassOptions={smartClassOptions}
              isLoadingRekap={isLoadingRekap}
              totalRawScores={scores.length}
              isCompositeMode={isCompositeMode}
              effectiveSettings={effectiveSettings ? {
                assessmentMode: effectiveSettings.assessmentMode || 'DUDI_ONLY',
                weightDudi: effectiveSettings.weightDudi ?? 70,
                weightLaporan: effectiveSettings.weightLaporan ?? 15,
                weightSidang: effectiveSettings.weightSidang ?? 15,
              } : undefined}
              onSaveBatch={handleSaveBatch}
              onClearScores={(id) => handleClearScores('sidang', id)}
              isSavingBatch={saveBatchMutation.isPending}
              displayedScores={displayedScores}
              paginatedScores={paginatedScores}
              currentPage={currentPage}
              totalPages={totalPages}
              itemsPerPage={itemsPerPage}
              setItemsPerPage={setItemsPerPage}
              setCurrentPage={setCurrentPage}
              handleScoreChange={handleScoreChange}
              onNavigateCetakRapor={effectiveHideCetakRapor ? undefined : handleNavigateCetakRapor}
              jurusanId={effectiveJurusanId}
              jurusanNama={effectiveJurusanNama && effectiveJurusanNama !== 'Kejuruan' ? effectiveJurusanNama : undefined}
              readOnly={effectiveReadOnly}
              isAdminOverride={adminOverrideMode}
              onToggleAdminOverride={canManageAll ? () => setAdminOverrideMode(prev => !prev) : undefined}
            />
          )}

          {activeTab === 'progres_pkl' && (
            <PklMonitoringDudiTab
              scores={scores}
              totalRawScores={scores.length}
              isLoadingRekap={isLoadingRekap}
              selectedTp={selectedTp}
              selectedSemester={selectedSemester}
              tpOptions={tpOptions}
              semesterOptions={semesterOptions}
              isKaprog={isKaprog || isJurusanScoped}
              canManageAll={canManageAll}
              isHubin={isHubin}
              canUseModeKoreksi={Boolean(isKaprog && !isHubin && !readOnly)}
              jurusanId={effectiveJurusanId}
              jurusanNama={effectiveJurusanNama && effectiveJurusanNama !== 'Kejuruan' ? effectiveJurusanNama : undefined}
              activeGuruId={activeGuruId || undefined}
              isMobile={isMobile}
              smartClassOptions={smartClassOptions}
              selectedKelas={selectedKelas}
              setSelectedKelas={setSelectedKelas}
              onNavigateCetakRapor={effectiveHideCetakRapor ? undefined : handleNavigateCetakRapor}
            />
          )}

          {activeTab === 'monitoring_sidang' && (
            <PklMonitoringSidangTab
              scores={scores}
              totalRawScores={scores.length}
              isLoadingRekap={isLoadingRekap}
              selectedTp={selectedTp}
              selectedSemester={selectedSemester}
              tpOptions={tpOptions}
              semesterOptions={semesterOptions}
              isKaprog={isKaprog || isJurusanScoped}
              canManageAll={canManageAll}
              isHubin={isHubin || isPrivilegedHubin}
              jurusanId={effectiveJurusanId}
              jurusanNama={effectiveJurusanNama && effectiveJurusanNama !== 'Kejuruan' ? effectiveJurusanNama : undefined}
              activeGuruId={activeGuruId || undefined}
              isMobile={isMobile}
              smartClassOptions={smartClassOptions}
              selectedKelas={selectedKelas}
              setSelectedKelas={setSelectedKelas}
              onNavigateCetakRapor={effectiveHideCetakRapor ? undefined : handleNavigateCetakRapor}
            />
          )}
        </Suspense>
      </SectionCard>

      <Suspense fallback={null}>
        {showSettingsModal && (
          <PklSkemaSettingsModal
            isOpen={showSettingsModal}
            onClose={() => setShowSettingsModal(false)}
            canEditScheme={canEditScheme}
            selectedTp={selectedTp}
            formMode={formMode}
            setFormMode={setFormMode}
            formWeightDudi={formWeightDudi}
            setFormWeightDudi={setFormWeightDudi}
            formWeightLaporan={formWeightLaporan}
            setFormWeightLaporan={setFormWeightLaporan}
            formWeightSidang={formWeightSidang}
            setFormWeightSidang={setFormWeightSidang}
            onSave={(payload) => updateSettingsMutation.mutate(payload)}
            isSaving={updateSettingsMutation.isPending}
            onNavigateToSettings={() => {
              setShowSettingsModal(false);
              navigate(`/hubin/settings?tab=skema${selectedTp ? `&tp=${selectedTp}` : ''}`);
            }}
          />
        )}
      </Suspense>
    </div>
  );
});

NilaiPklView.displayName = 'NilaiPklView';
export default NilaiPklView;
