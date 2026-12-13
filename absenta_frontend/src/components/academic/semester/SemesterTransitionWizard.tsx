import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  CheckCircle2,
  XCircle,
  ArrowRight,
  Calendar,
  Clock,
  Sparkles,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  RefreshCw,
  X,
  AlertTriangle,
  Users,
  BookOpen,
  ExternalLink,
  Layers,
  Check,
} from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Loader } from '../../../components/ui/Loader';
import { Modal, ModalFooter } from '../../../components/ui/Modal';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import {
  getSemesterTransitionPrecheck,
  getSemesterTransitionPrecheckDetails,
  executeSemesterTransition,
  closeTransitionOpenSessions,
  type SemesterTransitionPrecheckResult,
  type SemesterPrecheckDetailsResult,
  type ExecuteSemesterTransitionResult,
  type TransitionCheckItem,
} from '../../../api/academic/semester.api';
import { cn } from '@/lib/utils';

interface Props {
  onDone: () => void;
  onClose: () => void;
  initialTargetYearId?: string;
}

const CHECK_STATUS_META = {
  PASS: {
    label: 'Siap',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
    cardClass: 'border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/35 dark:bg-emerald-950/15',
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  WARNING: {
    label: 'Peringatan',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
    cardClass: 'border-amber-200/80 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20',
    iconClass: 'text-amber-600 dark:text-amber-400',
    Icon: AlertTriangle,
  },
  BLOCKER: {
    label: 'Penghambat',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border-rose-200 dark:border-rose-800/70',
    cardClass: 'border-rose-200 dark:border-rose-800/70 bg-rose-50/60 dark:bg-rose-950/25',
    iconClass: 'text-rose-600 dark:text-rose-400',
    Icon: XCircle,
  },
} as const;

const SemesterTransitionWizard: React.FC<Props> = React.memo(({ onDone, onClose, initialTargetYearId }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [precheck, setPrecheck] = useState<SemesterTransitionPrecheckResult | null>(null);
  const [loadingPrecheck, setLoadingPrecheck] = useState(true);
  const [precheckError, setPrecheckError] = useState<string | null>(null);
  const [selectedTargetYearId, setSelectedTargetYearId] = useState<string>('');

  // Opsi otomatisasi yang dikontrol admin/kurikulum sebelum eksekusi
  const [closeOpenSesi, setCloseOpenSesi] = useState(true);
  const [copySiswaAkademik, setCopySiswaAkademik] = useState(true);
  const [copyJadwalKbm, setCopyJadwalKbm] = useState(false);
  const [ackWarnings, setAckWarnings] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [closingOpenSessions, setClosingOpenSessions] = useState(false);
  const [executionResult, setExecutionResult] = useState<ExecuteSemesterTransitionResult | null>(null);
  const [detailModalItem, setDetailModalItem] = useState<TransitionCheckItem | null>(null);
  const [detailData, setDetailData] = useState<SemesterPrecheckDetailsResult | null>(null);
  const [loadingDetails, setLoadingDetails] = useState<boolean>(false);

  const loadPrecheck = useCallback(async (targetTpId?: string, preserveToggles = false) => {
    try {
      setLoadingPrecheck(true);
      setPrecheckError(null);
      const res = await getSemesterTransitionPrecheck(targetTpId);
      const data = res.data;
      setPrecheck(data);
      setSelectedTargetYearId(data.target.tahunPelajaran?.id || targetTpId || '');

      if (!preserveToggles) {
        setCloseOpenSesi(data.defaults.closeOpenSesi);
        setCopySiswaAkademik(data.defaults.copySiswaAkademik);
        setCopyJadwalKbm(data.defaults.copyJadwalKbm);
        setAckWarnings(false);
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Gagal menjalankan audit kesiapan transisi.';
      setPrecheckError(msg);
      toast.error(msg);
    } finally {
      setLoadingPrecheck(false);
    }
  }, []);

  useEffect(() => {
    loadPrecheck(initialTargetYearId);
  }, [loadPrecheck, initialTargetYearId]);

  const handleTargetYearChange = useCallback(
    (newYearId: string) => {
      setSelectedTargetYearId(newYearId);
      loadPrecheck(newYearId, false);
    },
    [loadPrecheck]
  );

  const DETAIL_SUPPORTED_KEYS = new Set([
    'open_sesi_absensi',
    'active_cbt_sessions',
    'active_cbt',
    'rapor_grade_completeness',
    'target_jadwal_kbm',
    'target_students_readiness',
    'pleno_status',
  ]);

  const handleOpenActionPath = useCallback(
    async (item: TransitionCheckItem) => {
      if (DETAIL_SUPPORTED_KEYS.has(item.key)) {
        setDetailModalItem(item);
        setDetailData(null);
        setLoadingDetails(true);
        try {
          const res = await getSemesterTransitionPrecheckDetails(item.key);
          setDetailData(res.data);
        } catch (err: any) {
          toast.error(err?.response?.data?.message || err?.message || 'Gagal memuat rincian pemeriksaan.');
        } finally {
          setLoadingDetails(false);
        }
        return;
      }
      if (!item.actionPath) return;
      onClose();
      navigate(item.actionPath);
    },
    [navigate, onClose]
  );

  const handleCloseOpenSessions = useCallback(async () => {
    try {
      setClosingOpenSessions(true);
      const res = await closeTransitionOpenSessions();
      toast.success(res.message || `${res.data?.closedCount ?? 0} sesi presensi lampau berhasil ditutup.`);
      await loadPrecheck(selectedTargetYearId || undefined, false);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menutup sesi presensi lampau.');
    } finally {
      setClosingOpenSessions(false);
    }
  }, [loadPrecheck, selectedTargetYearId]);

  const handleExecute = useCallback(async () => {
    if (!precheck) return;
    try {
      setSubmitting(true);
      const res = await executeSemesterTransition({
        target_tahun_pelajaran_id:
          precheck.mode === 'CROSS_YEAR' ? precheck.target.tahunPelajaran?.id : undefined,
        copy_siswa_akademik: precheck.mode === 'IN_YEAR' ? copySiswaAkademik : undefined,
        copy_jadwal_kbm: precheck.mode === 'IN_YEAR' ? copyJadwalKbm : undefined,
        close_open_sesi: closeOpenSesi,
        allow_warnings: precheck.counts.warning > 0 ? ackWarnings : true,
      });

      setExecutionResult(res.data);
      toast.success('Transisi semester berhasil diterapkan!');

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['semesters'] }),
        queryClient.invalidateQueries({ queryKey: ['tahun-pelajaran'] }),
        queryClient.invalidateQueries({ queryKey: ['academic-filter'] }),
        queryClient.invalidateQueries({ queryKey: ['school-phase'] }),
      ]);

      setStep(3);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Gagal mengeksekusi transisi semester.';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }, [precheck, copySiswaAkademik, copyJadwalKbm, closeOpenSesi, ackWarnings, queryClient]);

  if (loadingPrecheck && !precheck) {
    return (
      <div className="flex flex-col items-center justify-center py-14 space-y-3">
        <Loader size="lg" />
        <p className="text-xs font-bold text-slate-500 dark:text-slate-400 tracking-wide">
          Menjalankan pre-check kesiapan akademik...
        </p>
      </div>
    );
  }

  if (precheckError && !precheck) {
    return (
      <div className="p-4 space-y-4">
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-4 flex items-start gap-3">
          <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-rose-900 dark:text-rose-200">Pre-Check Transisi Gagal</p>
            <p className="text-xs text-rose-700 dark:text-rose-300">{precheckError}</p>
          </div>
        </div>
        <ModalFooter>
          <Button variant="toolbarOutline" onClick={onClose} size="toolbar">
            Tutup
          </Button>
          <Button variant="toolbarPrimary" onClick={() => loadPrecheck()} size="toolbar">
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Coba Lagi
          </Button>
        </ModalFooter>
      </div>
    );
  }

  if (!precheck) return null;

  const isInYear = precheck.mode === 'IN_YEAR';
  const hasBlockers = precheck.counts.blocker > 0;
  const hasWarnings = precheck.counts.warning > 0;
  const showAutoOptions =
    precheck.metrics.openSesiCount > 0 ||
    (isInYear && precheck.metrics.sourceActiveStudents > 0) ||
    (isInYear && precheck.metrics.targetJadwalCount === 0 && precheck.metrics.sourceJadwalCount > 0);

  return (
    <div className="space-y-5">
      {/* 1. Compact Stepper Indicator */}
      <div className="flex items-center justify-between gap-2 px-1">
        {[
          { num: 1 as const, label: 'Periode & Target' },
          { num: 2 as const, label: 'Pre-Check & Opsi' },
          { num: 3 as const, label: 'Selesai' },
        ].map((item, idx) => {
          const isCurrent = step === item.num;
          const isCompleted = step > item.num;
          return (
            <React.Fragment key={item.num}>
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={cn(
                    'w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 transition-colors',
                    isCompleted
                      ? 'bg-emerald-600 text-white'
                      : isCurrent
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  )}
                >
                  {isCompleted ? <Check size={12} /> : item.num}
                </span>
                <span
                  className={cn(
                    'text-xs font-bold truncate',
                    isCurrent
                      ? 'text-slate-900 dark:text-white'
                      : isCompleted
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  )}
                >
                  {item.label}
                </span>
              </div>
              {idx < 2 && <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800 mx-1" />}
            </React.Fragment>
          );
        })}
      </div>

      {/* 2. Balanced Period Transition Header (No Narrow Column Wrapping) */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-3">
          {/* Periode Aktif */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              <Clock size={12} className="text-slate-500 shrink-0" />
              <span>Periode Aktif</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-base font-black text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                {precheck.source.tahunPelajaran?.tahun || '-'}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold whitespace-nowrap">
                Semester {precheck.source.semester?.nama_semester || '-'}
              </span>
            </div>
          </div>

          {/* Center Arrow Pill */}
          <div className="flex sm:flex-col items-center justify-center gap-1.5 px-1">
            <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <ArrowRight size={15} className="rotate-90 sm:rotate-0" />
            </div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
              {isInYear ? 'Dalam Tahun' : 'Lintas Tahun'}
            </span>
          </div>

          {/* Periode Tujuan */}
          <div className="bg-gradient-to-br from-indigo-600 to-blue-700 rounded-xl p-3.5 text-white shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-blue-100">
                <Sparkles size={12} className="shrink-0" />
                <span>Periode Tujuan</span>
              </span>
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap',
                  precheck.target.semesterExists
                    ? 'bg-emerald-400/20 text-emerald-100 border border-emerald-300/30'
                    : 'bg-amber-400/20 text-amber-100 border border-amber-300/30'
                )}
              >
                {precheck.target.semesterExists ? 'Sudah Terdaftar' : 'Dibuat Otomatis'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-base font-black text-white whitespace-nowrap tabular-nums">
                {precheck.target.tahunPelajaran?.tahun || 'Belum Dipilih'}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-white/15 text-white text-[11px] font-bold whitespace-nowrap border border-white/20">
                Semester {precheck.target.semesterName}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* STEP 1: Target Configuration & Readiness Metrics */}
      {step === 1 && (
        <div className="space-y-4">
          {!isInYear ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/20 p-3.5 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-xs font-medium text-amber-900 dark:text-amber-200 leading-snug">
                  Transisi dari <span className="font-bold">Semester Genap</span> ke <span className="font-bold">Ganjil</span> akan mengaktifkan Tahun Pelajaran baru. Pilih tahun ajaran tujuan yang sudah dibuat di master Tahun Pelajaran.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Pilih Tahun Pelajaran Tujuan
                </label>
                <SearchableSelect
                  value={selectedTargetYearId}
                  onValueChange={handleTargetYearChange}
                  options={precheck.availableTargetYears.map((tp) => ({
                    label: tp.tahun,
                    value: tp.id,
                  }))}
                  placeholder="Pilih Tahun Pelajaran Baru..."
                  triggerClassName="h-10 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-indigo-200/70 dark:border-indigo-800/50 bg-indigo-50/50 dark:bg-indigo-950/20 p-3.5 flex items-start gap-2.5">
              <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-snug">
                Sistem mendeteksi transisi dalam tahun ajaran berjalan menuju{' '}
                <span className="font-bold text-indigo-700 dark:text-indigo-300">
                  Semester Genap {precheck.target.tahunPelajaran?.tahun || ''}
                </span>
                . Penempatan kelas siswa aktif dapat diteruskan otomatis pada tahap berikutnya.
              </p>
            </div>
          )}

          {/* Ringkasan Snapshot Data Saat Ini */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Users size={13} className="text-indigo-500" />
                <span>Siswa Aktif</span>
              </div>
              <div className="mt-1 text-lg font-black text-slate-900 dark:text-white tabular-nums">
                {precheck.metrics.sourceActiveStudents}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Calendar size={13} className="text-sky-500" />
                <span>Jadwal Tujuan</span>
              </div>
              <div className="mt-1 text-lg font-black text-slate-900 dark:text-white tabular-nums">
                {precheck.metrics.targetJadwalCount > 0
                  ? `${precheck.metrics.targetJadwalCount} Slot`
                  : `${precheck.metrics.sourceJadwalCount} (Asal)`}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Clock size={13} className={precheck.metrics.openSesiCount > 0 ? 'text-amber-500' : 'text-emerald-500'} />
                <span>Sesi Terbuka</span>
              </div>
              <div className="mt-1 text-lg font-black text-slate-900 dark:text-white tabular-nums">
                {precheck.metrics.openSesiCount} Sesi
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <BookOpen size={13} className="text-violet-500" />
                <span>Nilai Masuk</span>
              </div>
              <div className="mt-1 text-lg font-black text-slate-900 dark:text-white tabular-nums">
                {precheck.metrics.scheduledMapelCount > 0
                  ? `${precheck.metrics.gradedMapelCount}/${precheck.metrics.scheduledMapelCount} Mapel`
                  : `${precheck.metrics.nilaiCount} Baris`}
              </div>
            </div>
          </div>

          <ModalFooter className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <Button variant="toolbarOutline" onClick={onClose} size="toolbar">
              <X className="w-3.5 h-3.5 mr-1.5" />
              Batalkan
            </Button>
            <Button
              variant="toolbarPrimary"
              onClick={() => setStep(2)}
              disabled={loadingPrecheck || (!isInYear && !selectedTargetYearId)}
              size="toolbar"
              className="px-6"
            >
              Tinjau Pre-Check <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </ModalFooter>
        </div>
      )}

      {/* STEP 2: 7-Point Pre-Check Audit & Automation Options */}
      {step === 2 && (
        <div className="space-y-4">
          {/* Summary Pills + Refresh Audit Button */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                {precheck.counts.pass} Siap
              </span>
              {hasWarnings && (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  {precheck.counts.warning} Peringatan
                </span>
              )}
              {hasBlockers && (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                  {precheck.counts.blocker} Penghambat
                </span>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loadingPrecheck}
              onClick={() => loadPrecheck(selectedTargetYearId || undefined, true)}
              className="h-7 px-2.5 text-[11px] font-bold rounded-lg gap-1.5 cursor-pointer"
            >
              <RefreshCw className={cn('w-3 h-3', loadingPrecheck && 'animate-spin')} />
              Muat Ulang Audit
            </Button>
          </div>

          {/* Pre-Check Checklist Items */}
          <div className="space-y-2 max-h-[270px] overflow-y-auto pr-1">
            {precheck.checks.map((item) => {
              const meta = CHECK_STATUS_META[item.status];
              const StatusIcon = meta.Icon;
              return (
                <div
                  key={item.key}
                  className={cn(
                    'rounded-xl border p-3 flex items-start justify-between gap-3 transition-colors',
                    meta.cardClass
                  )}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <StatusIcon className={cn('w-4 h-4 shrink-0 mt-0.5', meta.iconClass)} />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </span>
                        <span className={cn('px-1.5 py-0.2 rounded text-[10px] font-bold border', meta.badgeClass)}>
                          {meta.label}
                        </span>
                        {item.autoFixable && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            Auto-Fix Tersedia
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                        {item.summary}
                      </p>
                    </div>
                  </div>

                  {(item.key === 'open_sesi_absensi' && item.status !== 'PASS') || item.actionPath ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.key === 'open_sesi_absensi' && item.status !== 'PASS' && (
                        <button
                          type="button"
                          disabled={closingOpenSessions}
                          onClick={handleCloseOpenSessions}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[11px] font-bold transition-colors cursor-pointer"
                          title="Tutup otomatis semua sesi presensi lampau yang masih BERLANGSUNG"
                        >
                          <RefreshCw size={11} className={cn(closingOpenSessions && 'animate-spin')} />
                          <span>{closingOpenSessions ? 'Menutup...' : 'Tutup Sesi Lampau'}</span>
                        </button>
                      )}
                      {(item.actionPath || DETAIL_SUPPORTED_KEYS.has(item.key)) && (
                        <button
                          type="button"
                          onClick={() => handleOpenActionPath(item)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <span>Periksa</span>
                          <ExternalLink size={11} />
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Cross-Module Rollover Preview */}
          {precheck.rolloverPreview && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Data Lintas Modul yang Otomatis Diteruskan
                </span>
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  Idempoten &amp; Atomik
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span className="px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Ploting Guru: <strong className="tabular-nums">{precheck.rolloverPreview.guruMapelCount}</strong>
                </span>
                <span className="px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Jadwal Piket: <strong className="tabular-nums">{precheck.rolloverPreview.piketCount}</strong>
                </span>
                <span className="px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Jadwal Kegiatan: <strong className="tabular-nums">{precheck.rolloverPreview.kegiatanCount}</strong>
                </span>
                <span className="px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Setting Rapor: <strong>{precheck.rolloverPreview.hasRaporSetting ? 'Disalin' : 'Belum Ada'}</strong>
                </span>
                {!isInYear && (
                  <>
                    <span className="px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Struktur Kurikulum: <strong className="tabular-nums">{precheck.rolloverPreview.strukturKurikulumCount}</strong>
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Ploting BK: <strong className="tabular-nums">{precheck.rolloverPreview.bkPlotingCount}</strong>
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Automation Options Panel */}
          {showAutoOptions && (
            <div className="rounded-xl border border-indigo-200/70 dark:border-indigo-800/50 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                <Layers size={13} />
                <span>Opsi Otomatisasi Saat Transisi</span>
              </div>

              {precheck.metrics.openSesiCount > 0 && (
                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={closeOpenSesi}
                    onChange={(e) => setCloseOpenSesi(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Tutup otomatis <span className="font-bold">{precheck.metrics.openSesiCount} sesi presensi</span> yang masih berstatus <span className="font-mono text-[11px]">BERLANGSUNG</span> di semester lama.
                  </span>
                </label>
              )}

              {isInYear && precheck.metrics.sourceActiveStudents > 0 && (
                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={copySiswaAkademik}
                    onChange={(e) => setCopySiswaAkademik(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Teruskan penempatan kelas untuk <span className="font-bold">{precheck.metrics.sourceActiveStudents} siswa aktif</span> ke Semester Genap (<span className="font-mono text-[11px]">SiswaAkademik</span>) &amp; sinkronkan profil siswa.
                  </span>
                </label>
              )}

              {isInYear && precheck.metrics.targetJadwalCount === 0 && precheck.metrics.sourceJadwalCount > 0 && (
                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={copyJadwalKbm}
                    onChange={(e) => setCopyJadwalKbm(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Salin <span className="font-bold">{precheck.metrics.sourceJadwalCount} slot Jadwal KBM</span> dari Semester Ganjil ke Semester Genap.
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Blocker Notice or Warning Acknowledgement */}
          {hasBlockers ? (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-3 flex items-start gap-2.5">
              <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                Eksekusi transisi belum dapat dilakukan karena masih ada penghambat yang harus diselesaikan.
              </p>
            </div>
          ) : hasWarnings ? (
            <label className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={ackWarnings}
                onChange={(e) => setAckWarnings(e.target.checked)}
                className="mt-0.5 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
              />
              <span className="text-xs font-semibold text-amber-900 dark:text-amber-200 leading-snug">
                Saya sudah meninjau semua peringatan di atas dan ingin tetap mengeksekusi transisi semester sekarang.
              </span>
            </label>
          ) : (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                Seluruh pemeriksaan kesiapan lolos. Sistem siap mengaktifkan periode tujuan secara atomik.
              </p>
            </div>
          )}

          <ModalFooter className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <Button
              variant="toolbarOutline"
              onClick={() => setStep(1)}
              disabled={submitting}
              size="toolbar"
            >
              <ChevronLeft className="w-4 h-4 mr-1" /> Kembali
            </Button>
            <Button
              variant="toolbarPrimary"
              onClick={handleExecute}
              disabled={submitting || hasBlockers || (hasWarnings && !ackWarnings)}
              size="toolbar"
              className="px-7"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 mr-2 animate-spin" />
                  Menerapkan...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 mr-2" />
                  Eksekusi Transisi
                </>
              )}
            </Button>
          </ModalFooter>
        </div>
      )}

      {/* STEP 3: Execution Receipt */}
      {step === 3 && (
        <div className="py-4 space-y-5 animate-in zoom-in-95 duration-300">
          <div className="text-center space-y-2">
            <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-900/30 rounded-2xl flex items-center justify-center text-emerald-600 dark:text-emerald-400 mx-auto shadow-sm">
              <CheckCircle2 size={34} />
            </div>
            <h3 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
              Transisi Semester Berhasil!
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Periode aktif sistem sekarang adalah{' '}
              <span className="font-bold text-indigo-600 dark:text-indigo-400">
                Semester {executionResult?.activatedSemester.nama_semester || precheck.target.semesterName}{' '}
                {executionResult?.activatedYear.tahun || precheck.target.tahunPelajaran?.tahun}
              </span>
              .
            </p>
          </div>

          {executionResult && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 text-center">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Siswa Diteruskan / Aktif
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {executionResult.carriedOverStudents + executionResult.upgradedStudents}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 text-center">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Ploting Guru Disalin
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {executionResult.clonedGuruMapelCount ?? 0}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 text-center">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Jadwal KBM Disalin
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {executionResult.clonedJadwalCount}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 text-center">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Sesi Terbuka Ditutup
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {executionResult.closedSesiCount}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 text-center">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Semester Tujuan
                </div>
                <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-1">
                  {executionResult.createdNewSemester ? 'Baru Dibuat & Aktif' : 'Diaktifkan'}
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-center pt-2">
            <Button
              variant="toolbarPrimary"
              size="toolbar"
              onClick={() => {
                onDone();
                onClose();
              }}
              className="px-10"
            >
              Tutup &amp; Muat Ulang
            </Button>
          </div>
        </div>
      )}

      {/* Modal Rincian Item Terjaring (Sesi Presensi / Ujian CBT) */}
      <Modal
        isOpen={Boolean(detailModalItem)}
        onClose={() => setDetailModalItem(null)}
        title={detailData?.title || detailModalItem?.title || 'Rincian Pemeriksaan'}
        size="lg"
      >
        <div className="space-y-4">
          {loadingDetails ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader size="md" />
              <span>Memuat rincian data terjaring...</span>
            </div>
          ) : !detailData || detailData.items.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Tidak ada data yang terjaring saat ini.
            </div>
          ) : (
            <div className="max-h-[360px] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {detailData.items.map((row, idx) => (
                <div
                  key={row.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-slate-950 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                      {idx + 1}. {row.primary}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {row.secondary} • {row.dateLabel}
                    </div>
                  </div>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0',
                      row.status === 'SUDAH ADA NILAI' || row.status === 'FINALIZED' || row.status === 'SIAP DITERUSKAN' || row.status === 'SIAP DISALIN'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    )}
                  >
                    {row.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          <ModalFooter className="pt-3 border-t border-slate-100 dark:border-slate-800">
            {detailModalItem?.actionPath && (
              <Button
                type="button"
                variant="toolbarOutline"
                size="toolbar"
                onClick={() => {
                  const target = detailModalItem.actionPath!;
                  setDetailModalItem(null);
                  onClose();
                  navigate(target);
                }}
              >
                <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                Buka Halaman Penuh
              </Button>
            )}
            {detailModalItem?.key === 'open_sesi_absensi' && (detailData?.items.length ?? 0) > 0 && (
              <Button
                type="button"
                variant="toolbarPrimary"
                size="toolbar"
                disabled={closingOpenSessions}
                onClick={async () => {
                  await handleCloseOpenSessions();
                  setDetailModalItem(null);
                }}
              >
                <RefreshCw className={cn('w-3.5 h-3.5 mr-1.5', closingOpenSessions && 'animate-spin')} />
                Tutup Semua Sesi Lampau
              </Button>
            )}
            <Button
              type="button"
              variant="toolbarOutline"
              size="toolbar"
              onClick={() => setDetailModalItem(null)}
            >
              Tutup
            </Button>
          </ModalFooter>
        </div>
      </Modal>
    </div>
  );
});

SemesterTransitionWizard.displayName = 'SemesterTransitionWizard';
export default SemesterTransitionWizard;
