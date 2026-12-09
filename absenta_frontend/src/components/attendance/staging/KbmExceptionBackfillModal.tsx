import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  Grid3X3,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useCapabilities } from '@/hooks/useCapabilities';
import {
  attendanceStagingApi,
  type KbmAssignmentOption,
  type KbmDateCandidate,
  type KbmManualBackfillException,
  type ClassStudentOption,
} from '@/api/attendance-staging.api';

export interface KbmExceptionBackfillModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultKelasId?: string;
  defaultMapelId?: string;
  onSuccess?: () => void;
}

type ExceptionStatus = 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN';
type MatrixCellStatus = 'HADIR' | ExceptionStatus;

const CYCLE_ORDER: MatrixCellStatus[] = ['HADIR', 'SAKIT', 'IZIN', 'ALPA', 'DISPEN'];

const MATRIX_CELL_META: Record<
  MatrixCellStatus,
  { short: string; label: string; cellClass: string }
> = {
  HADIR: {
    short: 'H',
    label: 'Hadir (Default)',
    cellClass:
      'bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 font-bold',
  },
  SAKIT: {
    short: 'S',
    label: 'Sakit',
    cellClass: 'bg-amber-500 text-white border-amber-500 hover:bg-amber-600 font-black shadow-2xs',
  },
  IZIN: {
    short: 'I',
    label: 'Izin',
    cellClass: 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700 font-black shadow-2xs',
  },
  ALPA: {
    short: 'A',
    label: 'Alpa',
    cellClass: 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700 font-black shadow-2xs',
  },
  DISPEN: {
    short: 'D',
    label: 'Dispen',
    cellClass: 'bg-purple-600 text-white border-purple-600 hover:bg-purple-700 font-black shadow-2xs',
  },
};

const KEY_TO_STATUS: Record<string, MatrixCellStatus> = {
  h: 'HADIR',
  s: 'SAKIT',
  i: 'IZIN',
  a: 'ALPA',
  d: 'DISPEN',
};

const STATUS_BUTTONS: Array<{
  code: ExceptionStatus;
  short: string;
  label: string;
  activeClass: string;
}> = [
  { code: 'SAKIT', short: 'S', label: 'Sakit', activeClass: 'bg-amber-500 text-white border-amber-500' },
  { code: 'IZIN', short: 'I', label: 'Izin', activeClass: 'bg-blue-600 text-white border-blue-600' },
  { code: 'ALPA', short: 'A', label: 'Alpa', activeClass: 'bg-rose-600 text-white border-rose-600' },
  { code: 'DISPEN', short: 'D', label: 'Dispen', activeClass: 'bg-purple-600 text-white border-purple-600' },
];

function formatIndoDateShort(dateStr: string) {
  if (!dateStr) return '-';
  const d = new Date(`${dateStr}T00:00:00Z`);
  return d.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatMatrixDateParts(dateStr: string) {
  if (!dateStr) return { dayShort: '-', dateShort: '-' };
  const d = new Date(`${dateStr}T00:00:00Z`);
  const dayShort = d.toLocaleDateString('id-ID', { weekday: 'short', timeZone: 'UTC' });
  const dateShort = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', timeZone: 'UTC' });
  return { dayShort, dateShort };
}

export const KbmExceptionBackfillModal: React.FC<KbmExceptionBackfillModalProps> = React.memo(({
  isOpen,
  onClose,
  defaultKelasId,
  defaultMapelId,
  onSuccess,
}) => {
  const queryClient = useQueryClient();
  const { isAdmin } = useCapabilities();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedAssignmentKey, setSelectedAssignmentKey] = useState<string>('');
  const [startDate, setStartDate] = useState<string>(() => {
    const now = new Date();
    const year = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
    return `${year}-07-14`;
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toLocaleDateString('en-CA'));
  const [hasCustomDateRange, setHasCustomDateRange] = useState<boolean>(false);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [activeExceptionDate, setActiveExceptionDate] = useState<string>('');
  const [step2Mode, setStep2Mode] = useState<'per_date' | 'full_matrix'>('per_date');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [exceptionMap, setExceptionMap] = useState<Record<string, ExceptionStatus>>({});
  const [studentSearch, setStudentSearch] = useState<string>('');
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

  // 2. Ambil Daftar Penugasan (Kelas + Mapel) dari JadwalKBM
  const { data: assignRes, isLoading: loadingAssignments } = useQuery({
    queryKey: ['kbm-backfill-assignments'],
    queryFn: () => attendanceStagingApi.getKbmAssignments(),
    enabled: isOpen,
    staleTime: 60_000,
  });

  // Sinkronkan rentang default tanggal persis dengan SSoT backend (getBackfillProgress)
  useEffect(() => {
    if (!isOpen) {
      setHasCustomDateRange(false);
      return;
    }
    if (hasCustomDateRange) return;
    const defStart = assignRes?.data?.default_start_date;
    const defEnd = assignRes?.data?.default_end_date;
    if (defStart) setStartDate(defStart);
    if (defEnd) setEndDate(defEnd);
  }, [isOpen, hasCustomDateRange, assignRes?.data?.default_start_date, assignRes?.data?.default_end_date]);

  const assignments: KbmAssignmentOption[] = assignRes?.data?.assignments || [];

  const hasInitializedAssignmentRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      hasInitializedAssignmentRef.current = false;
      return;
    }
    setStep(1);
    setExceptionMap({});
    setStudentSearch('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || assignments.length === 0) return;

    // Inisialisasi default hanya sekali saat modal dibuka agar perubahan manual dari dropdown
    // tidak pernah tertimpa kembali oleh defaultKelasId/defaultMapelId.
    if (!hasInitializedAssignmentRef.current) {
      hasInitializedAssignmentRef.current = true;
      if (defaultKelasId && defaultMapelId) {
        const exact = assignments.find((a) => a.kelas_id === defaultKelasId && a.mapel_id === defaultMapelId);
        if (exact) {
          setSelectedAssignmentKey(exact.key);
          return;
        }
      }
      setSelectedAssignmentKey(assignments[0].key);
      return;
    }

    // Fallback aman hanya jika key aktif tidak lagi ada dalam daftar assignments
    if (!selectedAssignmentKey || !assignments.some((a) => a.key === selectedAssignmentKey)) {
      setSelectedAssignmentKey(assignments[0].key);
    }
  }, [isOpen, assignments, defaultKelasId, defaultMapelId, selectedAssignmentKey]);

  const activeAssignment = useMemo(
    () => assignments.find((a) => a.key === selectedAssignmentKey) || null,
    [assignments, selectedAssignmentKey]
  );

  // 3. Ambil Tanggal Pertemuan Efektif KBM (Auto-filter jadwal, libur, PKL/CBT, & sesi eksisting)
  const { data: datesRes, isLoading: loadingDates } = useQuery({
    queryKey: ['kbm-backfill-dates', activeAssignment?.kelas_id, activeAssignment?.mapel_id, startDate, endDate],
    queryFn: () =>
      attendanceStagingApi.getKbmDates({
        kelas_id: activeAssignment!.kelas_id,
        mapel_id: activeAssignment!.mapel_id,
        start_date: startDate,
        end_date: endDate,
      }),
    enabled: Boolean(isOpen && activeAssignment && startDate && endDate && startDate <= endDate),
    staleTime: 30_000,
  });

  const dateCandidates: KbmDateCandidate[] = datesRes?.data?.dates || [];

  useEffect(() => {
    // Secara default pilih tanggal yang BELUM memiliki sesi eksisting (aman agar sesi lama tidak terubah tanpa sengaja).
    // Namun guru tetap dapat mengklik tanggal "Sudah ada sesi" untuk memeriksa & mengoreksi status kehadiran siswa.
    const selectable = dateCandidates.filter((d) => !d.has_existing_session).map((d) => d.tanggal);
    setSelectedDates(selectable);
    setActiveExceptionDate(selectable[0] || dateCandidates[0]?.tanggal || '');

    // Pre-populate exceptionMap dengan data S/I/A/D eksisting dari database agar saat guru mengklik
    // tanggal yang sudah ada sesi, status aktual siswa langsung tampil untuk diaudit/dikoreksi.
    const existingEx = datesRes?.data?.existing_exceptions || [];
    const preloaded: Record<string, ExceptionStatus> = {};
    for (const ex of existingEx) {
      if (ex.tanggal && ex.siswa_id && ['SAKIT', 'IZIN', 'ALPA', 'DISPEN'].includes(ex.status)) {
        preloaded[`${ex.tanggal}::${ex.siswa_id}`] = ex.status;
      }
    }
    setExceptionMap(preloaded);
  }, [datesRes]);

  // 4. Ambil Daftar Siswa Kelas
  const { data: studentsRes, isLoading: loadingStudents } = useQuery({
    queryKey: ['kbm-backfill-class-students', activeAssignment?.kelas_id],
    queryFn: () => attendanceStagingApi.getClassStudents(activeAssignment!.kelas_id),
    enabled: Boolean(isOpen && activeAssignment?.kelas_id),
    staleTime: 60_000,
  });

  const students: ClassStudentOption[] = studentsRes?.data || [];

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.nama_siswa.toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q)
    );
  }, [students, studentSearch]);

  const toggleDate = (tgl: string) => {
    setSelectedDates((prev) =>
      prev.includes(tgl) ? prev.filter((x) => x !== tgl) : [...prev, tgl].sort()
    );
  };

  const toggleException = (tanggal: string, siswaId: string, status: ExceptionStatus) => {
    const key = `${tanggal}::${siswaId}`;
    setExceptionMap((prev) => {
      const next = { ...prev };
      if (next[key] === status) {
        delete next[key]; // Kembali ke HADIR
      } else {
        next[key] = status;
      }
      return next;
    });
  };

  const setDirectException = (tanggal: string, siswaId: string, status: MatrixCellStatus) => {
    const key = `${tanggal}::${siswaId}`;
    setExceptionMap((prev) => {
      const next = { ...prev };
      if (status === 'HADIR') {
        delete next[key];
      } else {
        next[key] = status;
      }
      return next;
    });
  };

  const cycleException = (tanggal: string, siswaId: string) => {
    const key = `${tanggal}::${siswaId}`;
    setExceptionMap((prev) => {
      const current: MatrixCellStatus = prev[key] || 'HADIR';
      const nextStatus = CYCLE_ORDER[(CYCLE_ORDER.indexOf(current) + 1) % CYCLE_ORDER.length];
      const next = { ...prev };
      if (nextStatus === 'HADIR') {
        delete next[key];
      } else {
        next[key] = nextStatus;
      }
      return next;
    });
  };

  const exceptionsList = useMemo<KbmManualBackfillException[]>(() => {
    const selectedSet = new Set(selectedDates);
    return Object.entries(exceptionMap)
      .filter(([key]) => selectedSet.has(key.split('::')[0]))
      .map(([key, status]) => {
        const [tanggal, siswa_id] = key.split('::');
        return { tanggal, siswa_id, status };
      });
  }, [exceptionMap, selectedDates]);

  const exceptionCountByDate = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ex of exceptionsList) {
      counts[ex.tanggal] = (counts[ex.tanggal] || 0) + 1;
    }
    return counts;
  }, [exceptionsList]);

  const handleToggleGuard = async () => {
    setIsTogglingGuard(true);
    try {
      await attendanceStagingApi.updateGuardStatus({ enabled: !isGuardEnabled });
      await refetchGuard();
      toast.success(!isGuardEnabled ? 'Izin Backfill Presensi diaktifkan.' : 'Izin Backfill Presensi dikunci kembali.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal mengubah status Guard Admin.');
    } finally {
      setIsTogglingGuard(false);
    }
  };

  const handleCommit = async () => {
    if (!activeAssignment || selectedDates.length === 0) return;
    setIsSubmitting(true);
    const tid = toast.loading(`Menyimpan ${selectedDates.length} sesi backfill KBM...`);
    try {
      const res = await attendanceStagingApi.commitKbmManualBackfill({
        kelas_id: activeAssignment.kelas_id,
        mapel_id: activeAssignment.mapel_id,
        guru_id: activeAssignment.guru_id,
        dates: selectedDates,
        exceptions: exceptionsList,
        skip_existing: false,
      });
      if (res.success) {
        const created = res.data?.created_sessions ?? 0;
        const updated = res.data?.updated_sessions ?? 0;
        const summaryMsg =
          updated > 0 && created > 0
            ? `${created} sesi baru dibuat & ${updated} sesi eksisting berhasil diperbarui!`
            : updated > 0
            ? `${updated} sesi eksisting berhasil diperbarui!`
            : res.message || 'Backfill presensi KBM berhasil disimpan!';
        toast.success(summaryMsg, { id: tid });
        queryClient.invalidateQueries({ queryKey: ['rekap-bulanan'], exact: false });
        queryClient.invalidateQueries({ queryKey: ['rekap-semester'], exact: false });
        queryClient.invalidateQueries({ queryKey: ['kbm-backfill-dates'], exact: false });
        onSuccess?.();
        onClose();
      } else {
        toast.error(res.message || 'Gagal menyimpan backfill KBM.', { id: tid });
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan backfill KBM.', { id: tid });
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalHadirEstimate = Math.max(0, selectedDates.length * students.length - exceptionsList.length);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center justify-between gap-3 w-full pr-2">
          <span className="truncate">Backfill Presensi KBM Semester (Mode Pengecualian Non-Hadir)</span>
          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            title={isFullscreen ? 'Keluar Mode Layar Penuh' : 'Perbesar ke Mode Layar Penuh'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 text-[11px] font-bold transition-colors cursor-pointer shrink-0"
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            <span className="hidden sm:inline">{isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}</span>
          </button>
        </div>
      }
      size={isFullscreen ? 'full' : step === 2 && step2Mode === 'full_matrix' ? '6xl' : '4xl'}
      className={isFullscreen ? '!max-w-[98vw] !w-[98vw] !max-h-[96vh]' : undefined}
    >
      <div className="space-y-4">
        {/* Guard Banner */}
        {loadingGuard ? (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs flex items-center gap-2 text-slate-500">
            <Loader2 size={14} className="animate-spin" />
            <span>Memeriksa status izin Backfill Admin...</span>
          </div>
        ) : !isGuardEnabled ? (
          <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert size={18} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-extrabold text-rose-800 dark:text-rose-200">
                  Izin Input Backfill Sedang Dikunci oleh Admin
                </p>
                <p className="text-rose-700/90 dark:text-rose-300/90 mt-0.5 leading-relaxed">
                  Fitur Backfill Presensi KBM hanya dapat dijalankan ketika Admin mengaktifkan <strong>Toggle Guard Event Resmi Staging &amp; Backfill</strong>.
                </p>
              </div>
            </div>
            {isAdmin && (
              <Button
                type="button"
                size="sm"
                onClick={handleToggleGuard}
                disabled={isTogglingGuard}
                className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <Unlock size={13} />
                <span>{isTogglingGuard ? 'Mengaktifkan...' : 'Aktifkan Izin Backfill'}</span>
              </Button>
            )}
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-bold">
              <Sparkles size={14} className="text-emerald-600" />
              <span>Izin Backfill Aktif — Semua siswa otomatis dicatat <strong>HADIR</strong> kecuali yang Anda tandai S/I/A/D.</span>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={handleToggleGuard}
                disabled={isTogglingGuard}
                className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 flex items-center gap-1 cursor-pointer"
              >
                <Lock size={11} />
                <span>Kunci Guard</span>
              </button>
            )}
          </div>
        )}

        {/* Step Indicator */}
        <div className="grid grid-cols-3 gap-2 text-[11px] font-extrabold">
          {[
            { num: 1 as const, label: '1. Kelas, Mapel & Tanggal' },
            { num: 2 as const, label: '2. Tandai Non-Hadir (S/I/A)' },
            { num: 3 as const, label: '3. Konfirmasi & Simpan' },
          ].map((s) => (
            <div
              key={s.num}
              className={`px-3 py-2 rounded-xl border text-center transition-all ${
                step === s.num
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : step > s.num
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : 'bg-slate-50 dark:bg-slate-900 text-slate-400 border-slate-200 dark:border-slate-800'
              }`}
            >
              {s.label}
            </div>
          ))}
        </div>

        {/* STEP 1 */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-3 space-y-1">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Kelas &amp; Mata Pelajaran Ampuan
                </label>
                {loadingAssignments ? (
                  <div className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-400">
                    <Loader2 size={14} className="animate-spin" /> Memuat jadwal mengajar...
                  </div>
                ) : assignments.length === 0 ? (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                    Belum ada jadwal KBM aktif yang ditugaskan kepada Anda pada semester berjalan.
                  </div>
                ) : (
                  <select
                    value={selectedAssignmentKey}
                    onChange={(e) => setSelectedAssignmentKey(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100"
                  >
                    {assignments.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.kelas_nama} — {a.mapel_nama} ({a.hari_list.join(', ')})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Dari Tanggal
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setHasCustomDateRange(true);
                    setStartDate(e.target.value);
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setHasCustomDateRange(true);
                    setEndDate(e.target.value);
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                />
              </div>
              <div className="flex items-end">
                <div className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px]">
                  <div className="font-extrabold text-slate-700 dark:text-slate-200">
                    {selectedDates.length} / {dateCandidates.length} Pertemuan Dipilih
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Otomatis skip {datesRes?.data?.skipped_holidays || 0} libur &amp; {datesRes?.data?.skipped_operational || 0} PKL/CBT
                  </div>
                </div>
              </div>
            </div>

            {/* Daftar Tanggal Pertemuan */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Calendar size={14} className="text-indigo-500" />
                  <span>Tanggal Pertemuan Sesuai Jadwal KBM</span>
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSelectedDates(dateCandidates.filter((d) => !d.has_existing_session).map((d) => d.tanggal))}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                  >
                    Pilih Semua Kosong
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDates(dateCandidates.map((d) => d.tanggal))}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                  >
                    Pilih Semua (Audit)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDates([])}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-500 cursor-pointer"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>

              {loadingDates ? (
                <div className="py-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 size={14} className="animate-spin" /> Menghitung tanggal pertemuan efektif...
                </div>
              ) : dateCandidates.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  Tidak ditemukan tanggal jadwal KBM pada rentang ini.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
                  {dateCandidates.map((d) => {
                    const checked = selectedDates.includes(d.tanggal);
                    return (
                      <button
                        key={d.tanggal}
                        type="button"
                        onClick={() => toggleDate(d.tanggal)}
                        title={
                          d.has_existing_session
                            ? 'Sesi sudah ada di database — klik untuk membuka, memeriksa, dan memperbaiki status kehadiran siswa'
                            : 'Klik untuk memilih tanggal ini'
                        }
                        className={`p-2 rounded-xl border text-left text-[11px] transition-all cursor-pointer ${
                          d.has_existing_session
                            ? checked
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 dark:border-emerald-600 text-emerald-900 dark:text-emerald-200 shadow-2xs'
                              : 'bg-slate-100/90 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-emerald-400 hover:bg-emerald-50/40'
                            : checked
                            ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-400 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-indigo-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-extrabold">{formatIndoDateShort(d.tanggal)}</span>
                          {checked && (
                            <Check
                              size={12}
                              className={d.has_existing_session ? 'text-emerald-600 shrink-0' : 'text-indigo-600 shrink-0'}
                            />
                          )}
                        </div>
                        <div className={`text-[10px] mt-0.5 font-mono ${d.has_existing_session ? (checked ? 'text-emerald-700 dark:text-emerald-300 font-bold' : 'text-slate-400') : 'text-slate-400'}`}>
                          {d.has_existing_session
                            ? checked
                              ? '✎ Koreksi sesi eksisting'
                              : '✓ Ada sesi (klik utk koreksi)'
                            : `${d.jam_mulai}–${d.jam_selesai}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: TANDAI PENGECUALIAN NON-HADIR */}
        {step === 2 && (
          <div className="space-y-3">
            {/* Switcher Mode Tampilan Step 2 + Info Ringkas */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <div className="inline-flex p-0.5 rounded-xl bg-slate-200/80 dark:bg-slate-800 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setStep2Mode('per_date')}
                  className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    step2Mode === 'per_date'
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Calendar size={13} />
                  <span>Fokus Per Tanggal</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep2Mode('full_matrix')}
                  className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    step2Mode === 'full_matrix'
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Grid3X3 size={13} />
                  <span>Full Matrix ({selectedDates.length} Tgl)</span>
                </button>
              </div>

              {step2Mode === 'full_matrix' ? (
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 px-1">
                  <span className="font-bold">Klik sel:</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">H</span>
                  <span>→</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white font-black">S</span>
                  <span>→</span>
                  <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white font-black">I</span>
                  <span>→</span>
                  <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-black">A</span>
                  <span>→</span>
                  <span className="px-1.5 py-0.5 rounded bg-purple-600 text-white font-black">D</span>
                  <span className="hidden md:inline text-slate-400 ml-1">• Tekan tombol H/S/I/A/D saat sel fokus</span>
                </div>
              ) : (
                <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 px-2">
                  Total ditandai non-hadir:{' '}
                  <span className="text-rose-600 dark:text-rose-400 font-black">{exceptionsList.length}</span>
                </div>
              )}
            </div>

            {/* Pill Tanggal (hanya pada mode Fokus Per Tanggal) */}
            {step2Mode === 'per_date' && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {selectedDates.map((tgl) => {
                  const cnt = exceptionCountByDate[tgl] || 0;
                  const isActive = activeExceptionDate === tgl;
                  return (
                    <button
                      key={tgl}
                      type="button"
                      onClick={() => setActiveExceptionDate(tgl)}
                      className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold shrink-0 flex items-center gap-1.5 cursor-pointer transition-all ${
                        isActive
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                      }`}
                    >
                      <span>{formatIndoDateShort(tgl)}</span>
                      {cnt > 0 && (
                        <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-black ${isActive ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'}`}>
                          {cnt}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Search Siswa */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder={
                  step2Mode === 'full_matrix'
                    ? 'Cari nama / NIS siswa di tabel matrix...'
                    : 'Cari nama / NIS siswa yang TIDAK HADIR pada tanggal ini...'
                }
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
              />
            </div>

            {/* MODE 1: FOKUS PER TANGGAL */}
            {step2Mode === 'per_date' ? (
              <div className={`border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 ${isFullscreen ? 'max-h-[calc(100vh-330px)]' : 'max-h-72'}`}>
                {loadingStudents ? (
                  <div className="p-6 text-center text-xs text-slate-400">Memuat daftar siswa...</div>
                ) : filteredStudents.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">Siswa tidak ditemukan.</div>
                ) : (
                  filteredStudents.map((st, idx) => {
                    const currentEx = exceptionMap[`${activeExceptionDate}::${st.siswa_id}`] || null;
                    return (
                      <div key={st.siswa_id} className="px-3.5 py-2 flex items-center justify-between gap-2 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {idx + 1}. {st.nama_siswa}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            NIS: {st.nis || '-'} • Status:{' '}
                            <span className={currentEx ? 'text-rose-600 dark:text-rose-400 font-extrabold' : 'text-emerald-600 dark:text-emerald-400 font-bold'}>
                              {currentEx || 'HADIR (Default)'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {STATUS_BUTTONS.map((btn) => {
                            const active = currentEx === btn.code;
                            return (
                              <button
                                key={btn.code}
                                type="button"
                                onClick={() => toggleException(activeExceptionDate, st.siswa_id, btn.code)}
                                title={`Tandai ${btn.label} (klik lagi untuk kembali ke Hadir)`}
                                className={`w-7 h-7 rounded-lg border text-[11px] font-black cursor-pointer transition-all ${
                                  active
                                    ? btn.activeClass
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 hover:border-slate-400'
                                }`}
                              >
                                {btn.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              /* MODE 2: FULL MATRIX (SEMUA TANGGAL — CLICK CYCLE H → S → I → A → D → H) */
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-950">
                {loadingStudents ? (
                  <div className="p-8 text-center text-xs text-slate-400">Memuat daftar siswa...</div>
                ) : filteredStudents.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">Siswa tidak ditemukan.</div>
                ) : (
                  <div className={`overflow-auto ${isFullscreen ? 'max-h-[calc(100vh-290px)]' : 'max-h-[420px]'}`}>
                    <table className="w-max min-w-full border-collapse text-xs">
                      <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="sticky left-0 z-30 bg-slate-100 dark:bg-slate-900 px-3 py-2 text-left text-[10px] font-black uppercase tracking-wider text-slate-500 border-r border-slate-200 dark:border-slate-800 min-w-[210px] max-w-[250px] shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                            Siswa ({filteredStudents.length})
                          </th>
                          {selectedDates.map((tgl) => {
                            const { dayShort, dateShort } = formatMatrixDateParts(tgl);
                            const cnt = exceptionCountByDate[tgl] || 0;
                            return (
                              <th
                                key={tgl}
                                title={formatIndoDateShort(tgl)}
                                className="px-1.5 py-1.5 text-center border-r border-slate-200/80 dark:border-slate-800 min-w-[54px]"
                              >
                                <div className="text-[10px] font-black text-slate-700 dark:text-slate-200 leading-tight whitespace-nowrap">
                                  {dateShort}
                                </div>
                                <div className="text-[9px] font-bold text-slate-400 flex items-center justify-center gap-1 mt-0.5">
                                  <span>{dayShort}</span>
                                  {cnt > 0 && (
                                    <span className="px-1 rounded bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 font-black text-[8.5px]">
                                      {cnt}
                                    </span>
                                  )}
                                </div>
                              </th>
                            );
                          })}
                          <th className="px-2.5 py-2 text-center text-[10px] font-black uppercase tracking-wider text-slate-500 min-w-[60px]">
                            Non-H
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {filteredStudents.map((st, idx) => {
                          let studentNonHadir = 0;
                          selectedDates.forEach((tgl) => {
                            if (exceptionMap[`${tgl}::${st.siswa_id}`]) studentNonHadir += 1;
                          });
                          const isEven = idx % 2 === 1;
                          const stickyRowBg = isEven
                            ? 'bg-slate-50 dark:bg-slate-900/90'
                            : 'bg-white dark:bg-slate-950';

                          return (
                            <tr
                              key={st.siswa_id}
                              className={`${stickyRowBg} hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20 transition-colors`}
                            >
                              <td
                                className={`sticky left-0 z-10 ${stickyRowBg} px-3 py-1.5 border-r border-slate-200 dark:border-slate-800 min-w-[210px] max-w-[250px] shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]`}
                              >
                                <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {idx + 1}. {st.nama_siswa}
                                </div>
                                <div className="text-[9.5px] font-mono text-slate-400 truncate">
                                  {st.nis || '-'}
                                </div>
                              </td>
                              {selectedDates.map((tgl) => {
                                const status: MatrixCellStatus = exceptionMap[`${tgl}::${st.siswa_id}`] || 'HADIR';
                                const meta = MATRIX_CELL_META[status];
                                return (
                                  <td
                                    key={tgl}
                                    className="px-1 py-1 text-center border-r border-slate-100 dark:border-slate-800/70"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => cycleException(tgl, st.siswa_id)}
                                      onKeyDown={(e) => {
                                        const lower = e.key.toLowerCase();
                                        if (KEY_TO_STATUS[lower]) {
                                          e.preventDefault();
                                          setDirectException(tgl, st.siswa_id, KEY_TO_STATUS[lower]);
                                        } else if (e.key === 'Backspace' || e.key === 'Delete') {
                                          e.preventDefault();
                                          setDirectException(tgl, st.siswa_id, 'HADIR');
                                        }
                                      }}
                                      title={`${st.nama_siswa} • ${formatIndoDateShort(tgl)}: ${meta.label} (Klik untuk ganti)`}
                                      className={`w-8 h-7 rounded-lg border text-[11px] transition-all cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-indigo-500/50 ${meta.cellClass}`}
                                    >
                                      {meta.short}
                                    </button>
                                  </td>
                                );
                              })}
                              <td className="px-2 py-1 text-center">
                                {studentNonHadir > 0 ? (
                                  <span className="inline-flex items-center justify-center min-w-[22px] px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                    {studentNonHadir}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold text-emerald-500">✓</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 3: KONFIRMASI */}
        {step === 3 && (
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <div className="font-extrabold text-slate-800 dark:text-slate-100">
                Ringkasan Backfill KBM: {activeAssignment?.kelas_nama} — {activeAssignment?.mapel_nama}
              </div>
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800">
                  <div className="text-lg font-black text-indigo-700 dark:text-indigo-300">{selectedDates.length}</div>
                  <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">Pertemuan KBM</div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                  <div className="text-lg font-black text-emerald-700 dark:text-emerald-300">{totalHadirEstimate}</div>
                  <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">Auto HADIR</div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                  <div className="text-lg font-black text-amber-700 dark:text-amber-300">{exceptionsList.length}</div>
                  <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400">Pengecualian S/I/A/D</div>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Sesi yang sudah pernah dibuat secara live pada tanggal tersebut otomatis <strong>dilewati (tidak ditimpa)</strong>. Seluruh data presensi langsung tersinkron ke Rekap Mapel &amp; Rapor.
              </p>
            </div>
          </div>
        )}

        {/* Footer Navigasi */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => (step > 1 ? setStep((step - 1) as 1 | 2 | 3) : onClose())}
            className="rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <ArrowLeft size={13} />
            <span>{step > 1 ? 'Kembali' : 'Tutup'}</span>
          </Button>

          {step < 3 ? (
            <Button
              type="button"
              size="sm"
              disabled={
                !isGuardEnabled ||
                (step === 1 && (!activeAssignment || selectedDates.length === 0))
              }
              onClick={() => {
                if (step === 1 && !activeExceptionDate && selectedDates.length > 0) {
                  setActiveExceptionDate(selectedDates[0]);
                }
                setStep((step + 1) as 1 | 2 | 3);
              }}
              className="rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5"
            >
              <span>Lanjut</span>
              <ArrowRight size={13} />
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={!isGuardEnabled || isSubmitting || selectedDates.length === 0}
              onClick={handleCommit}
              className="rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5"
            >
              {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
              <span>{isSubmitting ? 'Menyimpan...' : `Simpan ${selectedDates.length} Sesi Backfill`}</span>
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
});

KbmExceptionBackfillModal.displayName = 'KbmExceptionBackfillModal';
