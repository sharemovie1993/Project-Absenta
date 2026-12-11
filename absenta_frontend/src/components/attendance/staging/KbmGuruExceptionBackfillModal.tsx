import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Users,
  CheckCircle2,
  ShieldAlert,
  Lock,
  Unlock,
  ArrowRight,
  ArrowLeft,
  Search,
  Sparkles,
  Loader2,
  Check,
  Clock,
  History,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useCapabilities } from '@/hooks/useCapabilities';
import {
  attendanceStagingApi,
  type KbmGuruOption,
  type KbmGuruDateCandidate,
  type KbmGuruBackfillException,
  type KbmGuruSessionItem,
} from '@/api/attendance-staging.api';

export interface KbmGuruExceptionBackfillModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultGuruId?: string;
  onSuccess?: () => void;
  embedded?: boolean;
}

type ExceptionStatus = 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN';

const STATUS_BUTTONS: Array<{
  code: ExceptionStatus;
  short: string;
  label: string;
  activeClass: string;
}> = [
  { code: 'SAKIT', short: 'S', label: 'Sakit', activeClass: 'bg-amber-500 text-white border-amber-500' },
  { code: 'IZIN', short: 'I', label: 'Izin', activeClass: 'bg-blue-500 text-white border-blue-500' },
  { code: 'ALPA', short: 'A', label: 'Alpa', activeClass: 'bg-rose-500 text-white border-rose-500' },
  { code: 'DISPEN', short: 'D', label: 'Dispen/DL', activeClass: 'bg-cyan-600 text-white border-cyan-600' },
];

function formatDateId(isoDate: string): string {
  try {
    const d = new Date(`${isoDate}T00:00:00+07:00`);
    return d.toLocaleDateString('id-ID', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return isoDate;
  }
}

export const KbmGuruExceptionBackfillModal: React.FC<KbmGuruExceptionBackfillModalProps> = ({
  isOpen,
  onClose,
  defaultGuruId,
  onSuccess,
  embedded = false,
}) => {
  const queryClient = useQueryClient();
  const { isAdmin } = useCapabilities();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedGuruId, setSelectedGuruId] = useState<string>(defaultGuruId || '');
  const [startDate, setStartDate] = useState<string>(() => {
    const now = new Date();
    const year = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
    return `${year}-07-14`;
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [activeExceptionDate, setActiveExceptionDate] = useState<string>('');
  const [exceptionMap, setExceptionMap] = useState<Record<string, ExceptionStatus>>({});
  const [collapsedGuruIds, setCollapsedGuruIds] = useState<Record<string, boolean>>({});
  const [guruSearch, setGuruSearch] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTogglingGuard, setIsTogglingGuard] = useState(false);

  // 1. Cek Status Guard Admin
  const { data: guardRes, isLoading: loadingGuard, refetch: refetchGuard } = useQuery({
    queryKey: ['attendance-staging-guard'],
    queryFn: () => attendanceStagingApi.getGuardStatus(),
    enabled: isOpen,
    staleTime: 15_000,
  });
  const isGuardEnabled = Boolean(guardRes?.data?.enabled);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setSelectedGuruId(defaultGuruId || '');
    setExceptionMap({});
    setCollapsedGuruIds({});
    setGuruSearch('');
  }, [isOpen, defaultGuruId]);

  // 2. Ambil Daftar Guru & Tanggal Efektif KBM (Auto-filter jadwal, libur, PKL/CBT)
  const { data: datesRes, isLoading: loadingDates, isError: isDatesError, error: datesError } = useQuery({
    queryKey: ['kbm-guru-backfill-dates', startDate, endDate, selectedGuruId],
    queryFn: () =>
      attendanceStagingApi.getKbmGuruDates({
        start_date: startDate,
        end_date: endDate,
        guru_id: selectedGuruId || undefined,
      }),
    enabled: Boolean(isOpen && startDate && endDate && startDate <= endDate),
    staleTime: 30_000,
    retry: false,
  });

  const teachers: KbmGuruOption[] = datesRes?.data?.teachers || [];
  const dateCandidates: KbmGuruDateCandidate[] = datesRes?.data?.dates || [];

  const teacherById = useMemo(() => {
    const m = new Map<string, KbmGuruOption>();
    teachers.forEach((t) => m.set(t.guru_id, t));
    return m;
  }, [teachers]);

  useEffect(() => {
    const selectable = dateCandidates.filter((d) => !d.fully_filled).map((d) => d.tanggal);
    setSelectedDates(selectable);
    setActiveExceptionDate(selectable[0] || dateCandidates[0]?.tanggal || '');

    // Preload pengecualian non-hadir eksisting (mendukung parsial per sesi maupun full-day)
    const preloaded: Record<string, ExceptionStatus> = {};
    for (const d of dateCandidates) {
      for (const ex of d.existing_exceptions || []) {
        if (ex.kelas_id && ex.mapel_id) {
          preloaded[`${d.tanggal}::${ex.guru_id}::${ex.kelas_id}::${ex.mapel_id}`] = ex.status;
        } else {
          const sessions = d.guru_sessions?.[ex.guru_id] || [];
          if (sessions.length > 0) {
            sessions.forEach((s) => {
              preloaded[`${d.tanggal}::${ex.guru_id}::${s.kelas_id}::${s.mapel_id}`] = ex.status;
            });
          } else {
            preloaded[`${d.tanggal}::${ex.guru_id}`] = ex.status;
          }
        }
      }
    }
    setExceptionMap(preloaded);
  }, [datesRes]);

  const activeDateCandidate = useMemo(
    () => dateCandidates.find((d) => d.tanggal === activeExceptionDate) || null,
    [dateCandidates, activeExceptionDate]
  );

  // Guru yang benar-benar terjadwal mengajar KBM pada tanggal terpilih di Step 2
  const scheduledTeachersForActiveDate = useMemo(() => {
    if (!activeDateCandidate) return [];
    const ids = activeDateCandidate.scheduled_guru_ids || [];
    const list = ids
      .map((id) => teacherById.get(id))
      .filter((t): t is KbmGuruOption => Boolean(t));

    const q = guruSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.nama_guru.toLowerCase().includes(q) ||
        (t.nip && t.nip.toLowerCase().includes(q))
    );
  }, [activeDateCandidate, teacherById, guruSearch]);

  const handleToggleGuard = async () => {
    if (!isAdmin) return;
    setIsTogglingGuard(true);
    try {
      await attendanceStagingApi.updateGuardStatus({ enabled: !isGuardEnabled });
      await refetchGuard();
      queryClient.invalidateQueries({ queryKey: ['attendance-staging-guard'] });
      toast.success(
        !isGuardEnabled
          ? 'Izin Backfill KBM berhasil diaktifkan untuk Kurikulum & Guru.'
          : 'Izin Backfill KBM telah dikunci kembali.'
      );
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal mengubah status izin backfill.');
    } finally {
      setIsTogglingGuard(false);
    }
  };

  const toggleDate = (tgl: string) => {
    setSelectedDates((prev) =>
      prev.includes(tgl) ? prev.filter((d) => d !== tgl) : [...prev, tgl].sort()
    );
  };

  const handleSelectAllEmptyDates = () => {
    setSelectedDates(dateCandidates.filter((d) => !d.fully_filled).map((d) => d.tanggal));
  };

  const handleClearDates = () => {
    setSelectedDates([]);
  };

  const toggleTeacherDayException = (
    tanggal: string,
    guruId: string,
    sessions: KbmGuruSessionItem[],
    status: ExceptionStatus
  ) => {
    setExceptionMap((prev) => {
      const next = { ...prev };
      if (sessions.length > 0) {
        const keys = sessions.map((s) => `${tanggal}::${guruId}::${s.kelas_id}::${s.mapel_id}`);
        const allSame = keys.every((k) => next[k] === status);
        keys.forEach((k) => {
          if (allSame) {
            delete next[k];
          } else {
            next[k] = status;
          }
        });
        delete next[`${tanggal}::${guruId}`];
      } else {
        const key = `${tanggal}::${guruId}`;
        if (next[key] === status) {
          delete next[key];
        } else {
          next[key] = status;
        }
      }
      return next;
    });
  };

  const toggleSessionException = (
    tanggal: string,
    guruId: string,
    kelasId: string,
    mapelId: string,
    status: ExceptionStatus
  ) => {
    const key = `${tanggal}::${guruId}::${kelasId}::${mapelId}`;
    setExceptionMap((prev) => {
      const next = { ...prev };
      if (next[key] === status) {
        delete next[key]; // Kembali ke HADIR untuk sesi ini saja
      } else {
        next[key] = status;
      }
      return next;
    });
  };

  const exceptionCountByDate = useMemo(() => {
    const counts: Record<string, number> = {};
    Object.keys(exceptionMap).forEach((k) => {
      const [tgl] = k.split('::');
      counts[tgl] = (counts[tgl] || 0) + 1;
    });
    return counts;
  }, [exceptionMap]);

  const activeExceptionsList = useMemo<KbmGuruBackfillException[]>(() => {
    const selectedSet = new Set(selectedDates);
    const list: KbmGuruBackfillException[] = [];
    Object.entries(exceptionMap).forEach(([k, status]) => {
      const parts = k.split('::');
      const tanggal = parts[0];
      const guru_id = parts[1];
      const kelas_id = parts[2];
      const mapel_id = parts[3];
      if (selectedSet.has(tanggal)) {
        list.push({
          tanggal,
          guru_id,
          ...(kelas_id && mapel_id ? { kelas_id, mapel_id } : {}),
          status,
        });
      }
    });
    return list;
  }, [exceptionMap, selectedDates]);

  const summaryStats = useMemo(() => {
    const selectedSet = new Set(selectedDates);
    let totalSessions = 0;
    let totalJp = 0;
    let nonHadirSessions = 0;

    for (const d of dateCandidates) {
      if (!selectedSet.has(d.tanggal)) continue;
      totalSessions += d.total_scheduled_sessions;
      totalJp += d.total_scheduled_jp;
      for (const [gId, info] of Object.entries(d.guru_session_counts || {})) {
        const sessions = d.guru_sessions?.[gId] || [];
        if (sessions.length > 0) {
          for (const s of sessions) {
            if (
              exceptionMap[`${d.tanggal}::${gId}::${s.kelas_id}::${s.mapel_id}`] ||
              exceptionMap[`${d.tanggal}::${gId}`]
            ) {
              nonHadirSessions += 1;
            }
          }
        } else if (exceptionMap[`${d.tanggal}::${gId}`]) {
          nonHadirSessions += info.sessions;
        }
      }
    }

    return {
      totalDates: selectedDates.length,
      totalSessions,
      totalJp,
      nonHadirGuruDays: activeExceptionsList.length,
      hadirSessions: Math.max(0, totalSessions - nonHadirSessions),
      nonHadirSessions,
    };
  }, [dateCandidates, selectedDates, exceptionMap, activeExceptionsList]);

  const handleCommit = async () => {
    if (!isGuardEnabled) {
      toast.error('Izin Backfill sedang dikunci oleh Admin.');
      return;
    }
    if (selectedDates.length === 0) {
      toast.error('Pilih minimal 1 tanggal KBM terlebih dahulu.');
      return;
    }

    setIsSubmitting(true);
    try {
      const overwriteDates = selectedDates.filter((tgl) => {
        const cand = dateCandidates.find((d) => d.tanggal === tgl);
        return Boolean(cand && cand.existing_absen_guru_count > 0);
      });

      const res = await attendanceStagingApi.commitKbmGuruBackfill({
        dates: selectedDates,
        guru_ids: selectedGuruId ? [selectedGuruId] : undefined,
        exceptions: activeExceptionsList,
        skip_existing: true,
        overwrite_dates: overwriteDates.length > 0 ? overwriteDates : undefined,
      });

      toast.success(res.message || 'Backfill kehadiran guru KBM berhasil disimpan!');
      queryClient.invalidateQueries({ queryKey: ['rekap-kbm-guru'] });
      queryClient.invalidateQueries({ queryKey: ['kbm-guru-backfill-dates'] });
      queryClient.invalidateQueries({ queryKey: ['kbm-guru-backfill-progress'] });
      onSuccess?.();
      if (embedded) {
        setStep(1);
        setExceptionMap({});
      } else {
        onClose();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan backfill kehadiran guru KBM.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const canProceedStep1 = isGuardEnabled && selectedDates.length > 0;

  const content = (
      <div className="space-y-4">
        {/* Banner Status Guard Admin */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-sm ${
            isGuardEnabled
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {loadingGuard ? (
              <Loader2 className="mt-0.5 h-4 w-4 animate-spin shrink-0" />
            ) : isGuardEnabled ? (
              <Unlock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div>
              <p className="font-semibold">
                {isGuardEnabled
                  ? 'Izin Input Backfill KBM Aktif'
                  : 'Izin Input Backfill KBM Sedang Dikunci Admin'}
              </p>
              <p className="text-xs opacity-80">
                {isGuardEnabled
                  ? 'Kurikulum dapat membackfill kehadiran guru KBM 1 semester. Guru yang tidak ditandai otomatis tercatat HADIR sesuai JP jadwal.'
                  : 'Hubungi Admin Sekolah untuk mengaktifkan izin Backfill di Attendance Staging sebelum melakukan pengisian.'}
              </p>
            </div>
          </div>

          {isAdmin && (
            <Button
              size="sm"
              variant={isGuardEnabled ? 'outline' : 'primary'}
              onClick={handleToggleGuard}
              disabled={isTogglingGuard}
              className="shrink-0"
            >
              {isTogglingGuard ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
              ) : isGuardEnabled ? (
                <Lock className="h-3.5 w-3.5 mr-1.5" />
              ) : (
                <Unlock className="h-3.5 w-3.5 mr-1.5" />
              )}
              {isGuardEnabled ? 'Kunci Izin Backfill' : 'Aktifkan Izin Backfill'}
            </Button>
          )}
        </div>

        {/* Stepper Header */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { num: 1, title: '1. Rentang & Tanggal', icon: Calendar },
            { num: 2, title: '2. Pengecualian Guru', icon: Users },
            { num: 3, title: '3. Konfirmasi', icon: CheckCircle2 },
          ].map((s) => {
            const Icon = s.icon;
            const active = step === s.num;
            const done = step > s.num;
            return (
              <div
                key={s.num}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                    : done
                    ? 'border-emerald-300 bg-emerald-50/60 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300'
                    : 'border-slate-200 bg-slate-50/50 text-slate-500 dark:border-slate-800 dark:bg-slate-900/40'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{s.title}</span>
              </div>
            );
          })}
        </div>

        {/* STEP 1: Filter Guru & Tanggal Efektif KBM */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Target Guru (Opsional)
                </label>
                <select
                  value={selectedGuruId}
                  onChange={(e) => setSelectedGuruId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">Semua Guru Terjadwal ({teachers.length} guru)</option>
                  {teachers.map((t) => (
                    <option key={t.guru_id} value={t.guru_id}>
                      {t.nama_guru} ({t.total_slot_per_minggu} JP/mgg)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Dari Tanggal (Awal Semester)
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* Daftar Tanggal Efektif KBM */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Tanggal Efektif KBM ({selectedDates.length} / {dateCandidates.length} hari dipilih)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Otomatis sesuai JadwalKBM, melewati {datesRes?.data?.skipped_holidays || 0} hari libur &amp;{' '}
                    {datesRes?.data?.skipped_operational || 0} hari PKL/KBM Blok/CBT.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSelectAllEmptyDates}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300"
                  >
                    Pilih Semua Belum Lengkap
                  </button>
                  <button
                    type="button"
                    onClick={handleClearDates}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>

              {loadingDates ? (
                <div className="flex items-center justify-center py-10 text-xs text-slate-500 gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menghitung tanggal efektif KBM guru...
                </div>
              ) : isDatesError ? (
                <div className="py-6 px-4 text-center text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/30 rounded-xl border border-rose-200 dark:border-rose-900/60">
                  {(datesError as any)?.response?.data?.message || (datesError as any)?.message || 'Gagal memuat daftar guru & tanggal KBM.'}
                </div>
              ) : dateCandidates.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Tidak ada jadwal KBM guru yang ditemukan pada rentang tanggal ini.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-1">
                  {dateCandidates.map((d) => {
                    const checked = selectedDates.includes(d.tanggal);
                    const isCorrection = d.fully_filled && checked;
                    return (
                      <button
                        key={d.tanggal}
                        type="button"
                        onClick={() => toggleDate(d.tanggal)}
                        title={
                          d.fully_filled
                            ? 'Tanggal sudah lengkap. Klik untuk memilih dan mengoreksi status kehadiran guru secara in-place.'
                            : 'Klik untuk memilih tanggal backfill'
                        }
                        className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                          isCorrection
                            ? 'border-amber-500 bg-amber-50/90 text-amber-950 shadow-2xs dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-100'
                            : d.fully_filled
                            ? 'border-emerald-200/80 bg-emerald-50/40 text-slate-600 hover:border-amber-400 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-slate-300'
                            : checked
                            ? 'border-indigo-500 bg-indigo-50/90 text-indigo-900 shadow-2xs dark:border-indigo-500 dark:bg-indigo-950/40 dark:text-indigo-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-[11px] font-bold">{formatDateId(d.tanggal)}</span>
                          {isCorrection ? (
                            <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
                              Koreksi
                            </span>
                          ) : d.fully_filled ? (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                              Lengkap
                            </span>
                          ) : checked ? (
                            <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          ) : null}
                        </div>
                        <span className="mt-1 text-[10px] opacity-75">
                          {d.total_scheduled_teachers} guru · {d.total_scheduled_jp} JP
                          {d.existing_absen_guru_count > 0 && !d.fully_filled
                            ? ` (${d.existing_absen_guru_count} ada)`
                            : d.fully_filled && !checked
                            ? ' · Klik koreksi'
                            : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: Tandai Pengecualian Guru Non-Hadir (S/I/A/D) per Tanggal */}
        {step === 2 && (
          <div className="space-y-3">
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 dark:border-indigo-900/50 dark:bg-indigo-950/20 p-3 text-xs text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span>
                <strong>Mode Pengecualian Kurikulum:</strong> Hanya guru yang terjadwal mengajar di hari tersebut yang tampil. Cukup tandai guru yang <strong>Tidak Hadir (S/I/A/D)</strong> — sisanya otomatis tercatat <strong>HADIR</strong>.
              </span>
            </div>

            {/* Pill Pemilih Tanggal */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {selectedDates.map((tgl) => {
                const isActive = activeExceptionDate === tgl;
                const exCount = exceptionCountByDate[tgl] || 0;
                return (
                  <button
                    key={tgl}
                    type="button"
                    onClick={() => setActiveExceptionDate(tgl)}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                      isActive
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <span>{formatDateId(tgl)}</span>
                    {exCount > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          isActive ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                      >
                        {exCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Search Guru + Toggle Semua Sesi */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={guruSearch}
                  onChange={(e) => setGuruSearch(e.target.value)}
                  placeholder="Cari nama guru atau NIP yang terjadwal hari ini..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              {scheduledTeachersForActiveDate.length > 0 && (() => {
                const anyCollapsed = scheduledTeachersForActiveDate.some((g) => {
                  const sessions = activeDateCandidate?.guru_sessions?.[g.guru_id] || [];
                  return sessions.length > 0 && Boolean(collapsedGuruIds[`${activeExceptionDate}::${g.guru_id}`]);
                });
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setCollapsedGuruIds((prev) => {
                        const next = { ...prev };
                        for (const g of scheduledTeachersForActiveDate) {
                          const key = `${activeExceptionDate}::${g.guru_id}`;
                          if (anyCollapsed) {
                            delete next[key];
                          } else {
                            next[key] = true;
                          }
                        }
                        return next;
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {anyCollapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                    <span>{anyCollapsed ? 'Buka Semua Sesi' : 'Ringkas Semua Sesi'}</span>
                  </button>
                );
              })()}
            </div>

            {/* Daftar Guru Terjadwal Hari Ini */}
            <div className={`rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto ${embedded ? 'max-h-[560px]' : 'max-h-[420px]'}`}>
              {scheduledTeachersForActiveDate.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Tidak ada guru terjadwal yang cocok dengan pencarian.
                </div>
              ) : (
                scheduledTeachersForActiveDate.map((guru, idx) => {
                  const sessions = activeDateCandidate?.guru_sessions?.[guru.guru_id] || [];
                  const sessInfo = activeDateCandidate?.guru_session_counts?.[guru.guru_id];
                  const sessionStatuses = sessions.map(
                    (s) => exceptionMap[`${activeExceptionDate}::${guru.guru_id}::${s.kelas_id}::${s.mapel_id}`] || null
                  );
                  const nonHadirCount = sessionStatuses.filter(Boolean).length;
                  const allSameStatus: ExceptionStatus | null =
                    sessions.length > 0 && nonHadirCount === sessions.length && new Set(sessionStatuses).size === 1
                      ? (sessionStatuses[0] as ExceptionStatus)
                      : sessions.length === 0
                        ? exceptionMap[`${activeExceptionDate}::${guru.guru_id}`] || null
                        : null;
                  const isPartial = sessions.length > 1 && nonHadirCount > 0 && nonHadirCount < sessions.length;
                  const expandKey = `${activeExceptionDate}::${guru.guru_id}`;
                  const isExpanded = !collapsedGuruIds[expandKey] || isPartial;

                  return (
                    <div
                      key={guru.guru_id}
                      className={
                        nonHadirCount > 0 || allSameStatus
                          ? 'bg-amber-50/40 dark:bg-amber-950/15'
                          : 'bg-white dark:bg-slate-900'
                      }
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {idx + 1}. {guru.nama_guru}
                            </p>
                            {isPartial && (
                              <span className="rounded-md bg-amber-100 dark:bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                Parsial ({nonHadirCount}/{sessions.length} sesi)
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5 flex-wrap">
                            <span>NIP: {guru.nip || '-'}</span>
                            {sessInfo && (
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedGuruIds((prev) => ({ ...prev, [expandKey]: isExpanded }))
                                }
                                className="inline-flex items-center gap-1 rounded bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:text-indigo-700 dark:text-slate-300 dark:hover:text-indigo-300 transition-colors cursor-pointer"
                                title={isExpanded ? 'Klik untuk meringkas daftar sesi' : 'Klik untuk menampilkan semua sesi'}
                              >
                                <Clock className="h-2.5 w-2.5" />
                                <span>{sessInfo.sessions} sesi · {sessInfo.jp} JP</span>
                                {sessions.length > 0 &&
                                  (isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {nonHadirCount === 0 && !allSameStatus && (
                            <span className="mr-1 rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                              HADIR
                            </span>
                          )}
                          {STATUS_BUTTONS.map((btn) => {
                            const isSelected = allSameStatus === btn.code;
                            return (
                              <button
                                key={btn.code}
                                type="button"
                                title={`${btn.label} (Semua Sesi Hari Ini)`}
                                onClick={() =>
                                  toggleTeacherDayException(activeExceptionDate, guru.guru_id, sessions, btn.code)
                                }
                                className={`h-7 w-7 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                                  isSelected
                                    ? btn.activeClass
                                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {btn.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Rincian Per Sesi KBM (Mode Parsial) */}
                      {isExpanded && sessions.length > 0 && (
                        <div className="px-4 pb-2.5 pt-1 space-y-1.5 border-t border-dashed border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
                          {sessions.map((s) => {
                            const sKey = `${activeExceptionDate}::${guru.guru_id}::${s.kelas_id}::${s.mapel_id}`;
                            const sStatus = exceptionMap[sKey] || null;
                            return (
                              <div
                                key={`${s.kelas_id}::${s.mapel_id}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                                      {s.jam_mulai}–{s.jam_selesai}
                                    </span>
                                    <span className="font-bold text-slate-800 dark:text-slate-100">
                                      {s.kelas_nama}
                                    </span>
                                    <span className="text-slate-500 dark:text-slate-400 truncate">
                                      · {s.mapel_nama} ({s.jp} JP)
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1">
                                  {!sStatus && (
                                    <span className="mr-1 rounded bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-700 dark:text-emerald-300">
                                      HADIR
                                    </span>
                                  )}
                                  {STATUS_BUTTONS.map((btn) => {
                                    const isSelected = sStatus === btn.code;
                                    return (
                                      <button
                                        key={btn.code}
                                        type="button"
                                        title={`${btn.label} (${s.kelas_nama})`}
                                        onClick={() =>
                                          toggleSessionException(
                                            activeExceptionDate,
                                            guru.guru_id,
                                            s.kelas_id,
                                            s.mapel_id,
                                            btn.code
                                          )
                                        }
                                        className={`h-6 w-6 rounded-md border text-[10px] font-bold transition-all cursor-pointer ${
                                          isSelected
                                            ? btn.activeClass
                                            : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                        }`}
                                      >
                                        {btn.short}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* STEP 3: Ringkasan & Commit */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 p-3">
                <p className="text-[11px] text-slate-500">Hari Diproses</p>
                <p className="text-lg font-extrabold text-slate-800 dark:text-slate-100">
                  {summaryStats.totalDates}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3">
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Estimasi Sesi Hadir</p>
                <p className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                  {summaryStats.hadirSessions}
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-3">
                <p className="text-[11px] text-amber-700 dark:text-amber-300">Pengecualian Guru</p>
                <p className="text-lg font-extrabold text-amber-700 dark:text-amber-300">
                  {summaryStats.nonHadirGuruDays}
                </p>
              </div>
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/20 p-3">
                <p className="text-[11px] text-indigo-700 dark:text-indigo-300">Total JP Terjadwal</p>
                <p className="text-lg font-extrabold text-indigo-700 dark:text-indigo-300">
                  {summaryStats.totalJp} JP
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                <ShieldAlert className="h-4 w-4 text-indigo-500" />
                <span>Rekonsiliasi Aman &amp; Anti-Duplikasi</span>
              </div>
              <p>
                • Jika <strong>SesiAbsensi</strong> sudah dibuat sebelumnya (misal dari Backfill Kehadiran Siswa), sistem hanya menempelkan catatan <strong>AbsenGuru</strong> tanpa membuat sesi ganda.
              </p>
              <p>
                • Catatan <strong>AbsenGuru</strong> yang sudah ada (tap <em>live</em>) akan otomatis dilewati dan tidak ditimpa.
              </p>
              <p>
                • Nilai <strong>JP Terlaksana</strong> di Rekap KBM Kurikulum akan langsung ter-update otomatis setelah disimpan.
              </p>
            </div>
          </div>
        )}

        {/* Footer Navigasi */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div>
            {step > 1 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                disabled={isSubmitting}
              >
                <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
                Kembali
              </Button>
            ) : !embedded ? (
              <Button variant="outline" size="sm" onClick={onClose}>
                Tutup
              </Button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {step === 1 && (
              <Button
                variant="primary"
                size="sm"
                disabled={!canProceedStep1}
                onClick={() => {
                  if (!activeExceptionDate || !selectedDates.includes(activeExceptionDate)) {
                    setActiveExceptionDate(selectedDates[0] || '');
                  }
                  setStep(2);
                }}
              >
                Lanjut: Tandai Guru Non-Hadir
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Button>
            )}
            {step === 2 && (
              <Button variant="primary" size="sm" onClick={() => setStep(3)}>
                Lanjut: Ringkasan
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Button>
            )}
            {step === 3 && (
              <Button
                variant="primary"
                size="sm"
                onClick={handleCommit}
                disabled={isSubmitting || !isGuardEnabled}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    Menyimpan Backfill...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                    Simpan Backfill Guru KBM
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </div>
  );

  if (embedded) {
    return (
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                Backfill Kehadiran Guru KBM
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pengisian masif kehadiran guru pada sesi KBM berbasis pengecualian non-hadir (S/I/A/D) yang terintegrasi otomatis ke Realisasi JP.
              </p>
            </div>
          </div>
        </div>
        {content}
      </div>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Backfill Kehadiran Guru KBM (Kurikulum)"
      size="4xl"
    >
      {content}
    </Modal>
  );
};
