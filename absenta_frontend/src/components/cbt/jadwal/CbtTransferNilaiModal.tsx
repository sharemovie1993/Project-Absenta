import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Modal,
  Button,
  SearchableSelect,
} from '@/components/ui';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useKelasOptions } from '@/components/common';
import { useAcademicFilter } from '@/components/common/academic-filter';
import { cbtApi, cbtQueryKeys } from '@/api/cbt.api';
import { raporApi } from '@/api/rapor.api';
import { listGuruMapel } from '@/api/kurikulum/guru-mapel.api';
import { useAuthStore } from '@/store/authStore';
import type { CbtJadwalUjian, CbtRaporSlot } from '@/types/cbt.types';
import {
  ArrowRightLeft,
  ArrowRight,
  ArrowLeft,
  TrendingUp,
  CheckSquare,
  Square,
  Layers,
  Calendar,
  AlertCircle,
  ShieldCheck,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';

interface CbtTransferNilaiModalProps {
  isOpen: boolean;
  onClose: () => void;
  jadwal: CbtJadwalUjian | null;
  defaultTpId?: string;
  defaultSemesterId?: string;
}

const RAPOR_SLOTS: Array<{
  key: CbtRaporSlot;
  shortLabel: string;
  title: string;
  desc: string;
}> = [
  {
    key: 'sumatif_1',
    shortLabel: 'SUM 1',
    title: 'Sumatif 1',
    desc: 'Ujian Harian / Lingkup Materi 1',
  },
  {
    key: 'sumatif_2',
    shortLabel: 'SUM 2',
    title: 'Sumatif 2',
    desc: 'Ujian Harian / Tengah Semester (PTS)',
  },
  {
    key: 'sumatif_3',
    shortLabel: 'SUM 3',
    title: 'Sumatif 3',
    desc: 'Ujian Harian / Lingkup Materi 3',
  },
  {
    key: 'sumatif_4',
    shortLabel: 'SUM 4',
    title: 'Sumatif 4',
    desc: 'Ujian Harian / Lingkup Materi 4',
  },
  {
    key: 'sumatif_akhir',
    shortLabel: 'SUM AKHIR',
    title: 'Sumatif Akhir',
    desc: 'Penilaian Akhir Semester (SAS / UAS / PAT)',
  },
];

export const CbtTransferNilaiModal: React.FC<CbtTransferNilaiModalProps> = ({
  isOpen,
  onClose,
  jadwal,
  defaultTpId,
  defaultSemesterId,
}) => {
  const queryClient = useQueryClient();
  const { rawList: rawKelasList } = useKelasOptions();
  const { user } = useAuthStore();
  const roleName = String(user?.role?.name || '').toUpperCase();
  const currentGuruId = (user as any)?.guru_profile?.id || (user as any)?.guru_id || '';
  const isPrivilegedPanitia = [
    'ADMIN',
    'SUPERADMIN',
    'KEPALA_SEKOLAH',
    'WAKIL_KURIKULUM',
    'KURIKULUM',
    'PANITIA_CBT',
    'ADMIN_CBT',
  ].includes(roleName);

  // ── WIZARD STEP: 1 = KONFIGURASI TARGET, 2 = TABEL DAFTAR NILAI ──
  const [step, setStep] = useState<1 | 2>(1);

  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
    enableMapel: true,
    initialTpId: defaultTpId || '',
    initialSemesterId: defaultSemesterId || '',
  });

  const {
    values: { tahunPelajaranId: tpId, semesterId: semId, mapelId },
    handleTpChange,
    setSemesterId,
    handleMapelChange,
    tpOptions,
    semesterOptions: semOptions,
    mapelOptions,
    activeAcademicYear,
    activeTpYear,
    activeSemester,
  } = academicFilter;

  const [targetSlot, setTargetSlot] = useState<CbtRaporSlot>('sumatif_akhir');
  const [selectedKelasIds, setSelectedKelasIds] = useState<string[]>([]);
  const [selectedSiswaIds, setSelectedSiswaIds] = useState<string[]>([]);
  const [excludeZeroScores, setExcludeZeroScores] = useState<boolean>(true);
  const [onlyPassedScores, setOnlyPassedScores] = useState<boolean>(true);
  const [kktpThreshold, setKktpThreshold] = useState<number>(
    Number((jadwal?.setting_keamanan as any)?.kktp_threshold ?? 75)
  );
  const [roundInteger, setRoundInteger] = useState(true);
  const [overwriteExisting, setOverwriteExisting] = useState(true);

  useEffect(() => {
    if (isOpen && jadwal) {
      setKktpThreshold(Number((jadwal.setting_keamanan as any)?.kktp_threshold ?? 75));
    }
  }, [isOpen, jadwal]);

  // Reset to Step 1 whenever modal is opened
  useEffect(() => {
    if (isOpen) {
      setStep(1);
    }
  }, [isOpen]);

  // Sync defaults when modal opens with a jadwal
  useEffect(() => {
    if (isOpen && jadwal) {
      const jadwalTpIsActive = Boolean((jadwal.TahunPelajaran as any)?.is_active);
      if (defaultTpId) {
        handleTpChange(defaultTpId);
      } else if (jadwalTpIsActive && jadwal.tahun_pelajaran_id) {
        handleTpChange(jadwal.tahun_pelajaran_id);
      } else if (activeAcademicYear?.id) {
        handleTpChange(activeAcademicYear.id);
      }

      if (defaultSemesterId) {
        setSemesterId(defaultSemesterId);
      } else if (jadwalTpIsActive && jadwal.semester_id) {
        setSemesterId(jadwal.semester_id);
      }

      const defaultMapel =
        jadwal.BankSoal?.mapel_id || (jadwal.BankSoal?.Mapel as any)?.id || '';
      if (defaultMapel) {
        handleMapelChange(defaultMapel);
      }

      setSelectedKelasIds(Array.isArray(jadwal.target_kelas_ids) ? jadwal.target_kelas_ids : []);

      // Auto-detect target slot from configured security setting or session name
      const configuredSlot = jadwal.setting_keamanan?.target_rapor_slot;
      const lower = (jadwal.nama_sesi || '').toLowerCase();
      if (configuredSlot) {
        setTargetSlot(configuredSlot);
      } else if (
        lower.includes('akhir') ||
        lower.includes('sas') ||
        lower.includes('uas') ||
        lower.includes('pat') ||
        lower.includes('pas') ||
        lower.includes('psas') ||
        lower.includes('psaj') ||
        lower.includes('kelulusan') ||
        lower.includes('ujian sekolah')
      ) {
        setTargetSlot('sumatif_akhir');
      } else if (lower.includes('pts') || lower.includes('sts') || lower.includes('sumatif 2') || lower.includes('uh 2')) {
        setTargetSlot('sumatif_2');
      } else if (lower.includes('sumatif 3') || lower.includes('uh 3')) {
        setTargetSlot('sumatif_3');
      } else if (lower.includes('sumatif 4') || lower.includes('uh 4')) {
        setTargetSlot('sumatif_4');
      } else {
        setTargetSlot('sumatif_1');
      }
    }
  }, [isOpen, jadwal, defaultTpId, defaultSemesterId, activeAcademicYear?.id]);

  // Fetch participants for preview
  const { data: pesertaList = [], isLoading: isLoadingPeserta } = useQuery({
    queryKey: cbtQueryKeys.pesertaList(jadwal?.id || ''),
    queryFn: () => (jadwal?.id ? cbtApi.getPesertaList(jadwal.id) : Promise.resolve([])),
    enabled: Boolean(isOpen && jadwal?.id),
  });

  // Fetch penugasan mengajar (GuruMapel) milik guru yang login agar transfer nilai
  // otomatis ter-scope ke kelas binaannya sendiri (tidak ikut memilih kelas guru paralel MGMP lain).
  const scopeTpId = tpId || activeTpYear?.id || activeAcademicYear?.id || '';
  const { data: myGuruMapelRes } = useQuery({
    queryKey: ['cbt-transfer-guru-mapel-scope', currentGuruId, scopeTpId],
    queryFn: () =>
      listGuruMapel({
        guru_id: currentGuruId,
        ...(scopeTpId ? { tahun_pelajaran_id: scopeTpId } : {}),
      }).catch(() => null),
    enabled: Boolean(isOpen && !isPrivilegedPanitia && currentGuruId),
    staleTime: 60_000,
  });

  const teacherAssignedKelasIds = useMemo(() => {
    if (isPrivilegedPanitia || !currentGuruId) return null;
    const list = (myGuruMapelRes as any)?.data || [];
    if (!Array.isArray(list) || list.length === 0) return null;

    const targetMapelId = mapelId || jadwal?.BankSoal?.mapel_id || (jadwal?.BankSoal?.Mapel as any)?.id || '';
    const effectiveList = targetMapelId
      ? list.filter((gm: any) => gm.mapel_id === targetMapelId)
      : list;
    if (targetMapelId && effectiveList.length === 0) {
      return null;
    }

    const set = new Set<string>();
    effectiveList.forEach((gm: any) => {
      const kId = gm.kelas_id || gm.Kelas?.id;
      if (kId) set.add(kId);
    });
    return set.size > 0 ? set : null;
  }, [isPrivilegedPanitia, currentGuruId, myGuruMapelRes, mapelId, jadwal]);

  // Available classes from target_kelas_ids + participants' classes (di-scope ke kelas binaan guru bila non-panitia)
  const availableClasses = useMemo(() => {
    const classIds = new Set<string>(Array.isArray(jadwal?.target_kelas_ids) ? jadwal!.target_kelas_ids : []);
    pesertaList.forEach((p) => {
      const kId = p.Siswa?.Kelas?.id || (p.Siswa as any)?.kelas_id;
      if (kId) classIds.add(kId);
    });

    const allSessionClasses = rawKelasList
      .filter((k: any) => classIds.has(k.id))
      .map((k: any) => ({
        id: k.id,
        nama_kelas: k.nama_kelas || k.nama || 'Kelas',
      }));

    if (teacherAssignedKelasIds) {
      const scoped = allSessionClasses.filter((k) => teacherAssignedKelasIds.has(k.id));
      if (scoped.length > 0) return scoped;
    }

    return allSessionClasses;
  }, [jadwal?.target_kelas_ids, pesertaList, rawKelasList, teacherAssignedKelasIds]);

  // Sinkronkan selectedKelasIds agar guru non-panitia otomatis hanya memilih kelas binaannya sendiri
  useEffect(() => {
    if (!isOpen || !teacherAssignedKelasIds) return;
    const scopedIds = availableClasses
      .filter((k) => teacherAssignedKelasIds.has(k.id))
      .map((k) => k.id);
    if (scopedIds.length > 0) {
      setSelectedKelasIds((prev) => {
        const filteredPrev = prev.filter((id) => teacherAssignedKelasIds.has(id));
        if (filteredPrev.length > 0 && filteredPrev.length === prev.length) return prev;
        return scopedIds;
      });
    }
  }, [isOpen, availableClasses, teacherAssignedKelasIds]);

  // Finished participants matching selected classes
  const finishedPeserta = useMemo(() => {
    return pesertaList.filter((p) => {
      if (p.status !== 'FINISHED') return false;
      if (selectedKelasIds.length > 0) {
        const kId = p.Siswa?.Kelas?.id || (p.Siswa as any)?.kelas_id;
        if (kId && !selectedKelasIds.includes(kId)) return false;
      }
      return true;
    });
  }, [pesertaList, selectedKelasIds]);

  // Kelompokkan & urutkan peserta per Kelas (natural sort A-Z) dan per Nama Siswa (A-Z)
  const groupedFinishedPeserta = useMemo(() => {
    const groupMap = new Map<string, typeof finishedPeserta>();
    for (const p of finishedPeserta) {
      const kelasName = p.Siswa?.Kelas?.nama_kelas || 'Tanpa Kelas';
      const list = groupMap.get(kelasName) || [];
      list.push(p);
      groupMap.set(kelasName, list);
    }

    return Array.from(groupMap.entries())
      .sort(([kelasA], [kelasB]) =>
        kelasA.localeCompare(kelasB, 'id', { numeric: true, sensitivity: 'base' })
      )
      .map(([kelasName, items]) => ({
        kelasName,
        items: [...items].sort((a, b) => {
          const nameA = (a.Siswa as any)?.nama_siswa || a.Siswa?.nama_lengkap || '';
          const nameB = (b.Siswa as any)?.nama_siswa || b.Siswa?.nama_lengkap || '';
          return nameA.localeCompare(nameB, 'id', { sensitivity: 'base' });
        }),
      }));
  }, [finishedPeserta]);

  const toggleSelectGroup = (siswaIdsInGroup: string[]) => {
    const allChecked = siswaIdsInGroup.every((id) => selectedSiswaIds.includes(id));
    if (allChecked) {
      const removeSet = new Set(siswaIdsInGroup);
      setSelectedSiswaIds((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setSelectedSiswaIds((prev) => Array.from(new Set([...prev, ...siswaIdsInGroup])));
    }
  };

  const effectiveTpId = tpId || activeTpYear?.id || activeAcademicYear?.id || '';
  const effectiveSemId = semId || activeSemester?.id || '';

  // ── FETCH NILAI EKSISTING DI E-RAPOR (VISUAL DIFF BEFORE ➔ AFTER) ──
  const { data: existingGradesRes = [], isLoading: isLoadingExisting } = useQuery({
    queryKey: ['rapor-nilai-existing', effectiveTpId, effectiveSemId, mapelId],
    queryFn: async () => {
      if (!effectiveTpId || !effectiveSemId || !mapelId) return [];
      try {
        const res = await raporApi.getNilai({
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
          mapel_id: mapelId,
        });
        return (res?.data || res || []) as any[];
      } catch {
        return [];
      }
    },
    enabled: Boolean(isOpen && effectiveTpId && effectiveSemId && mapelId),
    staleTime: 15000,
  });

  const existingGradesMap = useMemo(() => {
    const map = new Map<string, number | null>();
    if (!Array.isArray(existingGradesRes)) return map;

    existingGradesRes.forEach((item: any) => {
      if (!item?.siswa_id) return;
      let val: number | null = null;
      if (targetSlot === 'sumatif_1') val = item.sumatif_1 ?? null;
      else if (targetSlot === 'sumatif_2') val = item.sumatif_2 ?? null;
      else if (targetSlot === 'sumatif_3') val = item.sumatif_3 ?? null;
      else if (targetSlot === 'sumatif_4') val = item.sumatif_4 ?? null;
      else if (targetSlot === 'sumatif_akhir') val = item.nilai_akhir_sumatif ?? null;

      map.set(item.siswa_id, val);
    });

    return map;
  }, [existingGradesRes, targetSlot]);

  // ── RESOLUSI KLASIFIKASI PESERTA (SUSULAN VS REMEDIAL VS REGULER) ──
  const resolveParticipantType = useCallback(
    (p: any) => {
      const pMeta = (p.metadata_perangkat as any) || {};
      const remAudit = pMeta.remedial_audit || {};
      const isSusulan = Boolean(
        remAudit.is_susulan ||
        remAudit.tipe_peserta === 'SUSULAN' ||
        p.tipe_peserta === 'SUSULAN' ||
        ((jadwal?.nama_sesi || '').toUpperCase().includes('SUSULAN') && !remAudit.is_remedial)
      );
      const isRemedial =
        !isSusulan &&
        Boolean(
          remAudit.is_remedial ||
          remAudit.tipe_peserta === 'REMEDIAL' ||
          p.tipe_peserta === 'REMEDIAL' ||
          jadwal?.is_remedial ||
          (jadwal?.nama_sesi || '').toUpperCase().includes('[REMEDIAL')
        );

      return {
        isSusulan,
        isRemedial,
        initialScore: remAudit.initial_score ?? null,
      };
    },
    [jadwal]
  );

  // Auto-initialize selected student IDs when finishedPeserta, excludeZeroScores, or onlyPassedScores changes
  useEffect(() => {
    const ids = finishedPeserta
      .filter((p) => {
        const rawVal = Number(p.nilai_akhir ?? 0);
        const finalVal = roundInteger ? Math.round(rawVal) : Math.round(rawVal * 100) / 100;
        if (excludeZeroScores && finalVal === 0) return false;
        if (onlyPassedScores && finalVal < kktpThreshold) return false;
        return true;
      })
      .map((p) => p.siswa_id);
    setSelectedSiswaIds(ids);
  }, [finishedPeserta, excludeZeroScores, onlyPassedScores, kktpThreshold, roundInteger]);

  const toggleKelas = (kId: string) => {
    setSelectedKelasIds((prev) =>
      prev.includes(kId) ? prev.filter((id) => id !== kId) : [...prev, kId]
    );
  };

  const toggleSelectSiswa = (siswaId: string) => {
    setSelectedSiswaIds((prev) =>
      prev.includes(siswaId) ? prev.filter((id) => id !== siswaId) : [...prev, siswaId]
    );
  };

  const toggleSelectAll = () => {
    if (selectedSiswaIds.length === finishedPeserta.length) {
      setSelectedSiswaIds([]);
    } else {
      setSelectedSiswaIds(finishedPeserta.map((p) => p.siswa_id));
    }
  };

  // ── QUICK STATS SUMMARY ──
  const stats = useMemo(() => {
    let susulanCount = 0;
    let remedialCount = 0;
    let zeroCount = 0;
    let belowKktpCount = 0;

    finishedPeserta.forEach((p) => {
      const rawVal = Number(p.nilai_akhir ?? 0);
      const finalVal = roundInteger ? Math.round(rawVal) : Math.round(rawVal * 100) / 100;
      const { isSusulan, isRemedial } = resolveParticipantType(p);

      if (isSusulan) susulanCount++;
      else if (isRemedial) remedialCount++;

      if (finalVal === 0) zeroCount++;
      if (finalVal < kktpThreshold) belowKktpCount++;
    });

    return {
      total: finishedPeserta.length,
      susulanCount,
      remedialCount,
      zeroCount,
      belowKktpCount,
    };
  }, [finishedPeserta, roundInteger, resolveParticipantType, kktpThreshold]);

  const selectedMapelName = useMemo(() => {
    const found = mapelOptions.find((m) => m.value === mapelId);
    return found?.label || jadwal?.BankSoal?.Mapel?.nama_mapel || 'Mata Pelajaran';
  }, [mapelOptions, mapelId, jadwal]);

  const isTargetActivePeriod = Boolean(activeTpYear?.is_active && activeSemester?.is_active);

  const transferMutation = useMutation({
    mutationFn: () => {
      if (!jadwal) throw new Error('Jadwal tidak valid');
      return cbtApi.transferToRapor(jadwal.id, {
        target_slot: targetSlot,
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemId,
        mapel_id: mapelId || undefined,
        kelas_ids: selectedKelasIds.length > 0 ? selectedKelasIds : undefined,
        siswa_ids: selectedSiswaIds.length > 0 ? selectedSiswaIds : undefined,
        overwrite_existing: overwriteExisting,
        round_integer: roundInteger,
      });
    },
    onSuccess: async (res) => {
      const slotMeta = RAPOR_SLOTS.find((s) => s.key === res.target_slot);
      toast.success(
        `Berhasil mentransfer ${res.transferred_count} nilai siswa ke kolom ${slotMeta?.shortLabel || res.target_slot} e-Rapor!`
      );

      // Invalidate relevant caches
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['grades'], exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['teacher-progress'], exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['rapor-teacher-progress'], exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['academic-stats'], exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['rapor-nilai-existing'], exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
      ]);

      onClose();
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || err.message || 'Gagal mentransfer nilai ke e-Rapor');
    },
  });

  const [showClearConfirm, setShowClearConfirm] = useState(false);

  useEffect(() => {
    setShowClearConfirm(false);
  }, [isOpen, step, targetSlot]);

  const clearSlotMutation = useMutation({
    mutationFn: () => {
      if (!jadwal) throw new Error('Jadwal tidak valid');
      return cbtApi.clearRaporSlot(jadwal.id, {
        target_slot: targetSlot,
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemId,
        mapel_id: mapelId || undefined,
        kelas_ids: selectedKelasIds.length > 0 ? selectedKelasIds : undefined,
        siswa_ids: selectedSiswaIds.length > 0 ? selectedSiswaIds : undefined,
      });
    },
    onSuccess: async (res) => {
      const slotMeta = RAPOR_SLOTS.find((s) => s.key === res.target_slot);
      setShowClearConfirm(false);
      toast.success(
        `Berhasil mengosongkan ${res.cleared_count} nilai pada kolom ${slotMeta?.shortLabel || res.target_slot} e-Rapor.`
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['grades'], exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['teacher-progress'], exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['rapor-teacher-progress'], exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['academic-stats'], exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['rapor-nilai-existing'], exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
      ]);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || err.message || 'Gagal mengosongkan slot nilai e-Rapor');
    },
  });

  const handleNextToStep2 = () => {
    if (!effectiveTpId || !effectiveSemId) {
      toast.error('Pilih Tahun Pelajaran dan Semester tujuan terlebih dahulu');
      return;
    }
    if (!mapelId) {
      toast.error('Pilih Mata Pelajaran tujuan di e-Rapor');
      return;
    }
    if (finishedPeserta.length === 0) {
      toast.error('Belum ada siswa berstatus Selesai (FINISHED) untuk ditransfer');
      return;
    }
    setStep(2);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSiswaIds.length === 0) {
      toast.error('Pilih minimal 1 siswa yang akan ditransfer nilainya ke e-Rapor');
      return;
    }
    transferMutation.mutate();
  };

  if (!jadwal) return null;

  const selectedSlotMeta = RAPOR_SLOTS.find((s) => s.key === targetSlot);
  const classNamesText = availableClasses.map((k) => k.nama_kelas).join(', ') || '-';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={step === 1 ? 'Transfer Nilai CBT: Konfigurasi Target' : 'Transfer Nilai CBT: Pratinjau Nilai Siswa'}
      size={step === 1 ? '2xl' : '4xl'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* ── STEPPER WIZARD INDICATOR (2 STEPS) ── */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {/* Step 1 Pill */}
            <div
              onClick={() => setStep(1)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer',
                step === 1
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
              )}
            >
              <span className="w-4 h-4 rounded-full bg-white/20 flex items-center justify-center text-[10px]">1</span>
              <span>Konfigurasi Target</span>
              {step === 2 && <CheckCircle2 size={12} className="text-emerald-600 dark:text-emerald-400" />}
            </div>

            <ArrowRight size={13} className="text-slate-300 dark:text-slate-600" />

            {/* Step 2 Pill */}
            <div
              onClick={() => {
                if (finishedPeserta.length > 0 && effectiveTpId && effectiveSemId && mapelId) {
                  setStep(2);
                }
              }}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-all',
                step === 2
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              )}
            >
              <span className="w-4 h-4 rounded-full bg-white/20 flex items-center justify-center text-[10px]">2</span>
              <span>Pratinjau Nilai Siswa</span>
            </div>
          </div>

          <span className="text-[11px] font-semibold text-slate-400 truncate max-w-[200px] hidden sm:inline">
            {jadwal.nama_sesi}
          </span>
        </div>

        {/* ════════════════════════════════════════════════════════════════
            STEP 1: MENENTUKAN MAU DIKIRIM KE KOLOM NILAI APA & KONTEKS RAPOR
           ════════════════════════════════════════════════════════════════ */}
        {step === 1 && (
          <div className="space-y-4">
            {/* 1. Pilih Kolom Nilai Rapor Tujuan */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Layers size={14} className="text-indigo-600" />
                <span>Pilih Kolom / Slot Nilai Tujuan di e-Rapor *</span>
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {RAPOR_SLOTS.map((slot) => {
                  const active = targetSlot === slot.key;
                  return (
                    <button
                      key={slot.key}
                      type="button"
                      onClick={() => setTargetSlot(slot.key)}
                      className={cn(
                        'p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1',
                        active
                          ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/60 dark:border-indigo-500 ring-2 ring-indigo-500/20'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider',
                            active
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          )}
                        >
                          {slot.shortLabel}
                        </span>
                        {active && <CheckCircle2 size={13} className="text-indigo-600 dark:text-indigo-400 shrink-0" />}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                          {slot.title}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                          {slot.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Konteks Akademik Rapor (Tahun Pelajaran, Semester, Mata Pelajaran) */}
            <div className="p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Calendar size={14} className="text-indigo-600" />
                  <span>Konteks Akademik e-Rapor Tujuan</span>
                </span>

                {isTargetActivePeriod && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                    <ShieldCheck size={12} />
                    <span>Periode Aktif ({activeTpYear?.tahun} • {activeSemester?.nama_semester})</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Tahun Pelajaran *
                  </label>
                  <SearchableSelect
                    options={tpOptions}
                    value={effectiveTpId}
                    onChange={handleTpChange}
                    placeholder="Pilih TP..."
                    aria-label="Tahun Pelajaran Tujuan"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Semester *
                  </label>
                  <SearchableSelect
                    options={semOptions}
                    value={effectiveSemId}
                    onChange={setSemesterId}
                    placeholder="Pilih Semester..."
                    aria-label="Semester Tujuan"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Mata Pelajaran *
                  </label>
                  <SearchableSelect
                    options={mapelOptions}
                    value={mapelId}
                    onChange={handleMapelChange}
                    placeholder="Pilih Mapel..."
                    aria-label="Mata Pelajaran Tujuan"
                  />
                </div>
              </div>

              {/* Filter Rombel jika jadwal mencakup > 1 rombel */}
              {availableClasses.length > 1 && (
                <div className="pt-1.5 border-t border-slate-200/60 dark:border-slate-800 flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-500 shrink-0">Filter Kelas:</span>
                  <div className="flex flex-wrap gap-1">
                    {availableClasses.map((k) => {
                      const checked = selectedKelasIds.includes(k.id);
                      return (
                        <button
                          key={k.id}
                          type="button"
                          onClick={() => toggleKelas(k.id)}
                          className={cn(
                            'px-2.5 py-0.5 rounded-lg text-xs font-bold border transition-all cursor-pointer',
                            checked
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                          )}
                        >
                          {k.nama_kelas}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 3. Aturan Nilai & Opsi Proteksi */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={roundInteger}
                  onChange={(e) => setRoundInteger(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-200 block">
                    Bulatkan ke Bilangan Bulat
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Sesuai format lembar input e-Rapor (contoh: 66.7 → 67).
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overwriteExisting}
                  onChange={(e) => setOverwriteExisting(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-200 block">
                    Timpa Nilai jika Sudah Terisi
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Perbarui kolom {selectedSlotMeta?.shortLabel} dengan nilai CBT terbaru.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={excludeZeroScores}
                  onChange={(e) => setExcludeZeroScores(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-200 block">
                    Lewati Siswa Bernilai 0
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Proteksi agar rapor tidak tertimpa 0 bagi yang belum mengerjakan.
                  </span>
                </div>
              </label>

              <div className="flex items-start gap-2 sm:col-span-2 p-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70">
                <input
                  type="checkbox"
                  id="cbt-transfer-only-passed"
                  checked={onlyPassedScores}
                  onChange={(e) => setOnlyPassedScores(e.target.checked)}
                  className="mt-0.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <label
                      htmlFor="cbt-transfer-only-passed"
                      className="font-bold text-emerald-900 dark:text-emerald-200 cursor-pointer"
                    >
                      Hanya Transfer Nilai Tuntas (≥ KKTP
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={kktpThreshold}
                      onChange={(e) =>
                        setKktpThreshold(Math.max(1, Math.min(100, Number(e.target.value) || 75)))
                      }
                      className="w-14 h-6 px-1.5 text-center text-xs font-bold rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-100"
                    />
                    <span className="font-bold text-emerald-900 dark:text-emerald-200">)</span>
                  </div>
                  <span className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 block mt-0.5">
                    Siswa di bawah KKTP dilewati otomatis agar grid rapor tetap bersih sampai mereka selesai remedial.
                  </span>
                </div>
              </div>
            </div>

            {/* Footer Step 1 */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-200/80 dark:border-slate-800">
              <span className="text-xs text-slate-500 font-medium">
                {finishedPeserta.length} peserta telah menyelesaikan ujian ini
              </span>

              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleNextToStep2}
                  disabled={finishedPeserta.length === 0}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5"
                >
                  <span>Lanjut ke Pratinjau Nilai</span>
                  <ArrowRight size={14} />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════
            STEP 2: TABEL DAFTAR NILAI SISWA DENGAN KOLOM NILAI EXISTING
           ════════════════════════════════════════════════════════════════ */}
        {step === 2 && (
          <div className="space-y-3">
            {/* Header Ringkas Target Pengiriman */}
            <div className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-indigo-600 text-white">
                  Target: {selectedSlotMeta?.shortLabel}
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {selectedMapelName}
                </span>
                <span className="text-slate-400">•</span>
                <span className="text-slate-600 dark:text-slate-400">
                  {activeTpYear?.tahun || 'TP Aktif'} ({activeSemester?.nama_semester || 'Semester'})
                </span>
                <span className="text-slate-400">•</span>
                <span className="text-slate-600 dark:text-slate-400">
                  Kelas: {classNamesText}
                </span>
              </div>

              {/* Quick Status Pill */}
              <div className="flex items-center gap-1.5 text-[10px]">
                {stats.susulanCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300 border border-indigo-200">
                    ✨ {stats.susulanCount} Susulan
                  </span>
                )}
                {stats.remedialCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200">
                    🔄 {stats.remedialCount} Remedial
                  </span>
                )}
                {stats.zeroCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-200">
                    {stats.zeroCount} Nilai 0 (Dilewati)
                  </span>
                )}
                {onlyPassedScores && stats.belowKktpCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200">
                    {stats.belowKktpCount} Belum Tuntas (&lt; {kktpThreshold}) Dilewati
                  </span>
                )}
              </div>
            </div>

            {/* TABEL PRATINJAU DAFTAR NILAI (TRUE TABULAR GRID, ZERO REDUNDANCY) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs">
              <div className="max-h-[380px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 select-none">
                    <tr>
                      <th className="py-2.5 px-3 w-10 text-center">
                        <button
                          type="button"
                          onClick={toggleSelectAll}
                          className="cursor-pointer text-slate-500 hover:text-indigo-600 inline-flex items-center justify-center"
                          title="Pilih / Batalkan Semua"
                        >
                          {selectedSiswaIds.length === finishedPeserta.length && finishedPeserta.length > 0 ? (
                            <CheckSquare size={15} className="text-indigo-600" />
                          ) : (
                            <Square size={15} className="text-slate-400" />
                          )}
                        </button>
                      </th>
                      <th className="py-2.5 px-2 w-10 text-center font-mono text-[11px] text-slate-400">
                        No
                      </th>
                      <th className="py-2.5 px-3 font-bold text-slate-700 dark:text-slate-300">
                        Nama Siswa
                      </th>
                      <th className="py-2.5 px-3 font-bold text-slate-700 dark:text-slate-300">
                        Status Sesi
                      </th>
                      <th className="py-2.5 px-3 text-center font-bold text-slate-700 dark:text-slate-300">
                        Akurasi (B/S)
                      </th>
                      <th className="py-2.5 px-3 text-right font-bold text-slate-700 dark:text-slate-300">
                        Nilai Eksisting Rapor
                      </th>
                      <th className="py-2.5 px-2 text-center text-slate-400 w-8">
                        ➔
                      </th>
                      <th className="py-2.5 px-3 text-right font-bold text-slate-700 dark:text-slate-300">
                        Nilai Baru CBT
                      </th>
                      <th className="py-2.5 px-3 text-center font-bold text-slate-700 dark:text-slate-300">
                        Keterangan
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {isLoadingPeserta ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-slate-400 font-semibold">
                          Memuat data peserta ujian...
                        </td>
                      </tr>
                    ) : finishedPeserta.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-slate-400 space-y-1">
                          <AlertCircle size={20} className="mx-auto text-amber-500" />
                          <p className="font-bold text-slate-700 dark:text-slate-300">Belum ada siswa yang selesai ujian</p>
                        </td>
                      </tr>
                    ) : (
                      groupedFinishedPeserta.map((group) => {
                        const groupIds = group.items.map((it) => it.siswa_id);
                        const selectedInGroup = groupIds.filter((id) => selectedSiswaIds.includes(id)).length;
                        const allGroupSelected = groupIds.length > 0 && selectedInGroup === groupIds.length;

                        return (
                          <React.Fragment key={group.kelasName}>
                            {/* Header Pemisah Grup Per Kelas */}
                            <tr
                              onClick={() => toggleSelectGroup(groupIds)}
                              className="bg-indigo-50/85 dark:bg-indigo-950/50 border-y border-indigo-200/80 dark:border-indigo-800/70 cursor-pointer hover:bg-indigo-100/70 dark:hover:bg-indigo-950/70 transition-colors select-none"
                            >
                              <td className="py-2 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={allGroupSelected}
                                  onChange={() => toggleSelectGroup(groupIds)}
                                  className="rounded border-indigo-400 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                  title={`Pilih / Batalkan seluruh siswa kelas ${group.kelasName}`}
                                />
                              </td>
                              <td colSpan={8} className="py-2 px-2">
                                <div className="flex items-center justify-between gap-2 pr-2">
                                  <div className="flex items-center gap-2">
                                    <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[11px] font-black tracking-wide">
                                      {group.kelasName}
                                    </span>
                                    <span className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                                      {group.items.length} Siswa
                                    </span>
                                  </div>
                                  <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                    {selectedInGroup}/{group.items.length} dipilih
                                  </span>
                                </div>
                              </td>
                            </tr>

                            {group.items.map((p, idx) => {
                        const rawVal = Number(p.nilai_akhir ?? 0);
                        const finalVal = roundInteger ? Math.round(rawVal) : Math.round(rawVal * 100) / 100;
                        const studentName = (p.Siswa as any)?.nama_siswa || p.Siswa?.nama_lengkap || 'Siswa';
                        const { isSusulan, isRemedial, initialScore } = resolveParticipantType(p);
                        const existingVal = existingGradesMap.get(p.siswa_id);
                        const hasExisting = existingVal !== null && existingVal !== undefined;
                        const isSelected = selectedSiswaIds.includes(p.siswa_id);
                        const isZero = finalVal === 0;

                        // Semantic badge style for CBT score
                        const scoreBadgeClass = isZero
                          ? 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                          : finalVal >= 75
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800'
                          : 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800';

                        const isImproved = hasExisting && finalVal > existingVal;
                        const isUnchanged = hasExisting && finalVal === existingVal;

                        return (
                          <tr
                            key={p.id}
                            onClick={() => toggleSelectSiswa(p.siswa_id)}
                            className={cn(
                              'transition-colors cursor-pointer select-none',
                              isSelected
                                ? 'bg-white hover:bg-slate-50/80 dark:bg-slate-900 dark:hover:bg-slate-800/40'
                                : 'bg-slate-50/50 hover:bg-slate-100/60 dark:bg-slate-950/40 opacity-50'
                            )}
                          >
                            {/* Checkbox */}
                            <td className="py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectSiswa(p.siswa_id)}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                              />
                            </td>

                            {/* No */}
                            <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-400">
                              {idx + 1}
                            </td>

                            {/* Nama Siswa & Kelas */}
                            <td className="py-2.5 px-3">
                              <p className="font-bold text-slate-900 dark:text-white truncate">
                                {studentName}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {p.Siswa?.Kelas?.nama_kelas || classNamesText}
                              </p>
                            </td>

                            {/* Status Sesi (Susulan / Remedial / Reguler) */}
                            <td className="py-2.5 px-3">
                              {isSusulan ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                  ✨ Susulan (Murni)
                                </span>
                              ) : isRemedial ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                                  title={initialScore !== null ? `Nilai Awal Sesi Utama: ${initialScore}` : undefined}
                                >
                                  <span>🔄 Remedial</span>
                                  {initialScore !== null && (
                                    <span className="text-[9px] text-emerald-600 font-semibold">
                                      (Awal: {initialScore})
                                    </span>
                                  )}
                                  {(p.metadata_perangkat as any)?.remedial_audit?.raw_remedial_score !== undefined && (
                                    <span className="text-[9px] text-slate-500 dark:text-slate-400 font-semibold">
                                      (Murni: {Number((p.metadata_perangkat as any).remedial_audit.raw_remedial_score).toFixed(1)})
                                    </span>
                                  )}
                                </span>
                              ) : isZero ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-semibold bg-rose-50 text-rose-600 border border-rose-200">
                                  0 Soal
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[11px]">Reguler</span>
                              )}
                            </td>

                            {/* Akurasi Benar / Salah */}
                            <td className="py-2.5 px-3 text-center text-[11px] font-medium text-slate-600 dark:text-slate-400">
                              <span className="text-emerald-600 font-semibold">{p.jumlah_benar}</span>
                              <span className="text-slate-300 mx-1">/</span>
                              <span className="text-rose-500 font-semibold">{p.jumlah_salah}</span>
                            </td>

                            {/* Kolom Nilai Eksisting Rapor */}
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-600 dark:text-slate-300">
                              {hasExisting ? (
                                <span>{existingVal}</span>
                              ) : (
                                <span className="text-slate-400 italic text-[11px] font-normal">— (Kosong)</span>
                              )}
                            </td>

                            {/* Panah Transformasi */}
                            <td className="py-2.5 px-2 text-center text-slate-300 dark:text-slate-600">
                              <ArrowRight size={13} className="mx-auto" />
                            </td>

                            {/* Kolom Nilai Baru CBT */}
                            <td className="py-2.5 px-3 text-right">
                              <span
                                className={cn(
                                  'inline-block px-2.5 py-0.5 rounded-lg font-mono font-black text-xs border shadow-2xs',
                                  scoreBadgeClass
                                )}
                              >
                                {finalVal}
                              </span>
                            </td>

                            {/* Kolom Keterangan / Diff Status */}
                            <td className="py-2.5 px-3 text-center">
                              {isImproved ? (
                                <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                                  <TrendingUp size={11} />
                                  <span>+{Math.round((finalVal - (existingVal || 0)) * 10) / 10}</span>
                                </span>
                              ) : isUnchanged ? (
                                <span className="text-slate-400 font-medium text-[11px]">Tetap</span>
                              ) : !hasExisting ? (
                                <span className="text-indigo-600 dark:text-indigo-400 font-semibold text-[11px]">Baru</span>
                              ) : isZero ? (
                                <span className="text-rose-500 font-semibold text-[11px]">Dilewati</span>
                              ) : (
                                <span className="text-slate-400 text-[11px]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Inline Konfirmasi Kosongkan Slot e-Rapor */}
            {showClearConfirm && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <div className="text-rose-900 dark:text-rose-200 leading-snug">
                  <strong>Kosongkan kolom {selectedSlotMeta?.shortLabel}?</strong> Nilai pada kolom ini untuk{' '}
                  <strong>{selectedSiswaIds.length} siswa</strong> terpilih akan dikosongkan kembali (<code>null</code>). Kolom sumatif lain &amp; capaian kompetensi tetap utuh.
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={clearSlotMutation.isPending}
                    onClick={() => setShowClearConfirm(false)}
                    className="h-7 px-2.5 text-xs"
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={clearSlotMutation.isPending}
                    onClick={() => clearSlotMutation.mutate()}
                    className="h-7 px-3 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    {clearSlotMutation.isPending ? 'Mengosongkan...' : 'Ya, Kosongkan'}
                  </Button>
                </div>
              </div>
            )}

            {/* Footer Step 2 */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep(1)}
                  className="flex items-center gap-1.5 text-xs font-bold"
                >
                  <ArrowLeft size={13} />
                  <span>Kembali</span>
                </Button>

                {selectedSiswaIds.length > 0 && !showClearConfirm && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={clearSlotMutation.isPending || transferMutation.isPending}
                    onClick={() => setShowClearConfirm(true)}
                    className="flex items-center gap-1.5 text-xs font-bold border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title={`Kosongkan nilai eksisting pada slot ${selectedSlotMeta?.shortLabel} untuk siswa terpilih`}
                  >
                    <Trash2 size={13} />
                    <span>Kosongkan {selectedSlotMeta?.shortLabel}</span>
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={transferMutation.isPending || clearSlotMutation.isPending || selectedSiswaIds.length === 0}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5"
                >
                  <ArrowRightLeft size={15} />
                  <span>
                    {transferMutation.isPending
                      ? 'Mentransfer Nilai...'
                      : `Transfer ${selectedSiswaIds.length} Nilai ke ${selectedSlotMeta?.shortLabel}`}
                  </span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
};
