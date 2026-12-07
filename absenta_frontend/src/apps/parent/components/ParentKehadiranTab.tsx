import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DoorOpen,
  BookOpen,
  GraduationCap,
  Briefcase,
  Layers,
  AlertTriangle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  CalendarRange,
  Calendar,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import {
  getStudentMonthlyRecap,
  getStudentSemesterRecap,
  type MonthlyRecapResponse,
  type SemesterRecapResponse,
} from '@/api/parent.api';
import { toLocalDate, toLocalMonth } from '@/utils/attendance/time';
import { cn } from '@/lib/utils';
import {
  MapelMultiChannelMatrixTable,
  type MapelMatrixData,
} from '@/components/attendance/tracking/MapelMultiChannelMatrixTable';
import { MonthlyAnomalyFeed } from '@/components/attendance/tracking/MonthlyAnomalyFeed';
import type { CalendarDayDetail } from '@/components/attendance/tracking/trackingTypes';

interface ParentKehadiranTabProps {
  siswaId: string;
  studentName?: string;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function shiftMonth(ym: string, delta: number): string {
  const match = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  const baseDate = match
    ? new Date(Date.UTC(parseInt(match[1], 10), parseInt(match[2], 10) - 1 + delta, 1))
    : new Date();
  const y = baseDate.getUTCFullYear();
  const m = String(baseDate.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatMonthLabelId(ym: string): string {
  const match = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const year = match[1];
  const mIdx = parseInt(match[2], 10) - 1;
  return `${MONTH_NAMES_ID[mIdx] || match[2]} ${year}`;
}

export const ParentKehadiranTab: React.FC<ParentKehadiranTabProps> = ({
  siswaId,
  studentName,
}) => {
  const currentMonth = toLocalMonth();
  const [bulan, setBulan] = useState<string>(currentMonth);
  const [selectedDate, setSelectedDate] = useState<string>(toLocalDate());
  const [viewMode, setViewMode] = useState<'MATRIX' | 'ANOMALY' | 'SEMESTER'>('MATRIX');
  const [monthData, setMonthData] = useState<MonthlyRecapResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedSemesterId, setSelectedSemesterId] = useState<string>('');
  const [semesterData, setSemesterData] = useState<SemesterRecapResponse | null>(null);
  const [semesterLoading, setSemesterLoading] = useState(false);
  const [semesterError, setSemesterError] = useState<string | null>(null);

  const monthInputRef = useRef<HTMLInputElement>(null);

  const loadMonthlyRecap = useCallback(async () => {
    if (!siswaId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getStudentMonthlyRecap(siswaId, bulan);
      setMonthData(res);
    } catch (err: any) {
      console.error('[ParentKehadiranTab] Gagal memuat rekap bulanan:', err);
      setError('Gagal memuat tabel rekap kehadiran anak.');
    } finally {
      setLoading(false);
    }
  }, [siswaId, bulan]);

  const loadSemesterRecap = useCallback(
    async (explicitSemId?: string) => {
      if (!siswaId) return;
      setSemesterLoading(true);
      setSemesterError(null);
      try {
        const semIdToUse = explicitSemId !== undefined ? explicitSemId : selectedSemesterId;
        const res = await getStudentSemesterRecap(siswaId, {
          semester_id: semIdToUse || undefined,
          bulan: !semIdToUse ? bulan : undefined,
        });
        setSemesterData(res);
        if (!semIdToUse && res?.semester?.id) {
          setSelectedSemesterId(res.semester.id);
        }
      } catch (err: any) {
        console.error('[ParentKehadiranTab] Gagal memuat rekap 1 semester:', err);
        setSemesterError('Gagal memuat akumulasi kehadiran 1 semester.');
      } finally {
        setSemesterLoading(false);
      }
    },
    [siswaId, selectedSemesterId, bulan]
  );

  useEffect(() => {
    loadMonthlyRecap();
  }, [loadMonthlyRecap]);

  useEffect(() => {
    if (viewMode === 'SEMESTER') {
      loadSemesterRecap();
    }
  }, [viewMode, selectedSemesterId, siswaId]);

  useEffect(() => {
    setSelectedSemesterId('');
    setSemesterData(null);
  }, [siswaId]);

  const monthDetails: CalendarDayDetail[] = useMemo(() => {
    return Array.isArray(monthData?.rekap_detail) ? monthData.rekap_detail : [];
  }, [monthData]);

  const matrixData: MapelMatrixData | undefined = monthData?.mapel_matrix || undefined;

  const anomaliCount = useMemo(() => {
    return monthDetails.filter((d) => d.anomali?.is_anomali).length;
  }, [monthDetails]);

  const monthChannelSummary = useMemo(() => {
    let gerbangHadir = 0;
    let gerbangTerlambat = 0;
    let pembiasaanHadir = 0;
    let pembiasaanAlpa = 0;
    let pklHadir = 0;
    let pklActive = false;

    for (const d of monthDetails) {
      if (d.gerbang?.datang_status === 'HADIR' || d.gerbang?.datang_status === 'TERLAMBAT') {
        gerbangHadir++;
      }
      if (d.gerbang?.is_terlambat || d.gerbang?.datang_status === 'TERLAMBAT') {
        gerbangTerlambat++;
      }
      if (d.pembiasaan?.status === 'HADIR') pembiasaanHadir++;
      if (d.pembiasaan?.status === 'ALPA') pembiasaanAlpa++;
      if (d.pkl?.status) {
        pklActive = true;
        if (d.pkl.status === 'HADIR') pklHadir++;
      }
    }

    let kbmTotal = 0;
    let kbmHadir = 0;
    if (matrixData?.summary_per_mapel) {
      Object.values(matrixData.summary_per_mapel).forEach((m) => {
        kbmTotal += m.total_sesi || 0;
        kbmHadir += m.hadir || 0;
      });
    }

    const kbmPersentase = kbmTotal > 0 ? Math.round((kbmHadir / kbmTotal) * 100) : 100;

    return {
      gerbang: { total_hadir: gerbangHadir, total_terlambat: gerbangTerlambat },
      pembiasaan: { total_hadir: pembiasaanHadir, total_alpa: pembiasaanAlpa },
      kbm: { hadir_sesi: kbmHadir, total_sesi: kbmTotal, persentase: kbmPersentase },
      pkl: { is_active: pklActive, total_hadir: pklHadir },
    };
  }, [monthDetails, matrixData]);

  const activeSummary =
    viewMode === 'SEMESTER' && semesterData
      ? semesterData.channel_summary
      : monthChannelSummary;

  const handleJumpMonthPicker = () => {
    const input = monthInputRef.current;
    if (!input) return;
    if (typeof (input as any).showPicker === 'function') {
      try {
        (input as any).showPicker();
        return;
      } catch {
        // fallback ke focus/click
      }
    }
    input.focus();
    input.click();
  };

  return (
    <div className="p-4 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
      {/* Header Title & Arrow Month / Semester Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800/80">
        <div>
          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
            Tabel Rekap Kehadiran {studentName ? `— ${studentName}` : 'Anak'}
          </h3>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {viewMode === 'SEMESTER'
              ? 'Akumulasi kehadiran gerbang, pembiasaan, dan seluruh mata pelajaran selama 1 semester'
              : 'Pantau kehadiran masuk gerbang, pembiasaan, dan setiap mata pelajaran selama sebulan'}
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2 self-start sm:self-auto">
          {viewMode === 'SEMESTER' ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Semester:
              </span>
              <select
                value={selectedSemesterId || semesterData?.semester?.id || ''}
                onChange={(e) => {
                  setSelectedSemesterId(e.target.value);
                }}
                className="h-9 px-2.5 rounded-xl text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                {(semesterData?.available_semesters || []).length > 0 ? (
                  semesterData!.available_semesters.map((sem) => (
                    <option key={sem.id} value={sem.id}>
                      {sem.label}
                    </option>
                  ))
                ) : (
                  <option value="">
                    {semesterData?.semester
                      ? `${semesterData.semester.nama_semester} • ${semesterData.semester.tahun_pelajaran}`
                      : 'Semester Aktif'}
                  </option>
                )}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <div className="inline-flex items-center rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setBulan((prev) => shiftMonth(prev, -1))}
                  aria-label="Bulan sebelumnya"
                  title="Bulan sebelumnya"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-indigo-600 transition-colors cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>

                <div className="relative flex items-center">
                  <button
                    type="button"
                    onClick={handleJumpMonthPicker}
                    title="Klik untuk lompat ke bulan tertentu"
                    className="h-8 px-3 rounded-lg text-xs font-extrabold text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 min-w-[132px] justify-center cursor-pointer"
                  >
                    <Calendar size={13} className="text-indigo-500 shrink-0" />
                    <span>{formatMonthLabelId(bulan)}</span>
                  </button>
                  <input
                    ref={monthInputRef}
                    type="month"
                    value={bulan}
                    onChange={(e) => {
                      if (e.target.value) setBulan(e.target.value);
                    }}
                    aria-label="Pilih bulan"
                    className="sr-only"
                    tabIndex={-1}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setBulan((prev) => shiftMonth(prev, 1))}
                  aria-label="Bulan berikutnya"
                  title="Bulan berikutnya"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-indigo-600 transition-colors cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              {bulan !== currentMonth && (
                <button
                  type="button"
                  onClick={() => setBulan(currentMonth)}
                  className="h-9 px-2.5 rounded-xl text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition-colors cursor-pointer"
                >
                  Bulan Ini
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => (viewMode === 'SEMESTER' ? loadSemesterRecap() : loadMonthlyRecap())}
            disabled={viewMode === 'SEMESTER' ? semesterLoading : loading}
            title="Perbarui Data"
            className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              size={15}
              className={cn((viewMode === 'SEMESTER' ? semesterLoading : loading) && 'animate-spin')}
            />
          </button>
        </div>
      </div>

      {/* Ringkasan 4 Kolom (Otomatis menyesuaikan Bulanan vs 1 Semester) */}
      <div className="p-2.5 sm:p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="flex items-center gap-2.5 px-2 sm:px-3">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <DoorOpen size={15} />
          </div>
          <div className="min-w-0 leading-tight">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Gerbang Sekolah
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-sm font-black text-slate-900 dark:text-white">
                {activeSummary.gerbang.total_hadir} Hari
              </span>
              {activeSummary.gerbang.total_terlambat > 0 && (
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  ({activeSummary.gerbang.total_terlambat} Telat)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 px-2 sm:px-3">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <BookOpen size={15} />
          </div>
          <div className="min-w-0 leading-tight">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Pembiasaan
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                {activeSummary.pembiasaan.total_hadir} Sesi
              </span>
              {activeSummary.pembiasaan.total_alpa > 0 && (
                <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                  ({activeSummary.pembiasaan.total_alpa} Alpa)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 px-2 sm:px-3">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <GraduationCap size={15} />
          </div>
          <div className="min-w-0 leading-tight">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Pelajaran Kelas
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-sm font-black text-indigo-600 dark:text-indigo-400">
                {activeSummary.kbm.persentase}%
              </span>
              <span className="text-[10px] text-slate-400">
                ({activeSummary.kbm.hadir_sesi}/{activeSummary.kbm.total_sesi})
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 px-2 sm:px-3">
          <div className="w-8 h-8 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
            <Briefcase size={15} />
          </div>
          <div className="min-w-0 leading-tight">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              PKL / Magang
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-sm font-black text-slate-900 dark:text-white">
                {activeSummary.pkl.is_active
                  ? `${activeSummary.pkl.total_hadir} Hari`
                  : 'Bukan PKL'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Switcher Tampilan: Tabel Rekap 30 Hari / Catatan Khusus / Akumulasi 1 Semester */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('MATRIX')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5',
              viewMode === 'MATRIX'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
          >
            <Layers className="w-3.5 h-3.5 text-emerald-600" />
            <span>Tabel Rekap 30 Hari</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('ANOMALY')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5',
              viewMode === 'ANOMALY'
                ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-rose-600'
            )}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
            <span>Catatan Ketidakhadiran ({anomaliCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('SEMESTER')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5',
              viewMode === 'SEMESTER'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-indigo-600'
            )}
          >
            <CalendarRange className="w-3.5 h-3.5 text-indigo-500" />
            <span>Akumulasi 1 Semester</span>
          </button>
        </div>
      </div>

      {viewMode !== 'SEMESTER' && error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-xs font-semibold text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {viewMode === 'SEMESTER' && semesterError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-xs font-semibold text-rose-600 dark:text-rose-400">
          {semesterError}
        </div>
      )}

      {/* Konten Tab Aktif */}
      <div>
        {viewMode === 'MATRIX' ? (
          <MapelMultiChannelMatrixTable
            matrixData={matrixData}
            bulan={bulan}
            selectedDate={selectedDate}
            onDateSelect={(newDate) => setSelectedDate(newDate)}
            isLoading={loading}
          />
        ) : viewMode === 'ANOMALY' ? (
          <MonthlyAnomalyFeed
            details={monthDetails}
            selectedDate={selectedDate}
            onDateSelect={(newDate) => setSelectedDate(newDate)}
          />
        ) : semesterLoading && !semesterData ? (
          <div className="flex flex-col items-center justify-center p-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
            <Loader2 className="w-7 h-7 text-indigo-600 animate-spin mb-2" />
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Menghitung akumulasi kehadiran 1 semester...
            </p>
          </div>
        ) : semesterData ? (
          <div className="space-y-4">
            {/* Banner Periode & 6 Status Harian 1 Semester */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                    <CalendarRange className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      Semester {semesterData.semester.nama_semester} • Tahun Pelajaran{' '}
                      {semesterData.semester.tahun_pelajaran}
                    </span>
                  </div>
                  <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80 mt-0.5">
                    Periode: {semesterData.semester.range_label} • Total hari tercatat:{' '}
                    <strong>{semesterData.statistik.total_hari_tercatat} hari</strong>
                  </p>
                </div>

                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800 shadow-2xs self-start sm:self-auto">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Kehadiran 1 Semester:
                  </span>
                  <span className="text-sm font-black text-indigo-600 dark:text-indigo-400">
                    {semesterData.statistik.persentase_kehadiran !== null
                      ? `${semesterData.statistik.persentase_kehadiran}%`
                      : '-'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {[
                  { label: 'Hadir', value: semesterData.statistik.HADIR, cls: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-800/60' },
                  { label: 'Terlambat', value: semesterData.statistik.TERLAMBAT, cls: 'text-amber-700 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/40 border-amber-200/80 dark:border-amber-800/60' },
                  { label: 'Sakit', value: semesterData.statistik.SAKIT, cls: 'text-sky-700 dark:text-sky-300 bg-sky-50/90 dark:bg-sky-950/40 border-sky-200/80 dark:border-sky-800/60' },
                  { label: 'Izin', value: semesterData.statistik.IZIN, cls: 'text-indigo-700 dark:text-indigo-300 bg-indigo-50/90 dark:bg-indigo-950/40 border-indigo-200/80 dark:border-indigo-800/60' },
                  { label: 'Alpa', value: semesterData.statistik.ALPA, cls: 'text-rose-700 dark:text-rose-300 bg-rose-50/90 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-800/60' },
                  { label: 'Dispen', value: semesterData.statistik.DISPEN, cls: 'text-purple-700 dark:text-purple-300 bg-purple-50/90 dark:bg-purple-950/40 border-purple-200/80 dark:border-purple-800/60' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className={cn(
                      'px-2.5 py-2 rounded-xl border text-center',
                      stat.cls
                    )}
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                      {stat.label}
                    </div>
                    <div className="text-base font-black mt-0.5">{stat.value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Tabel 1: Rincian Akumulasi Per Bulan (6 Bulan) */}
            <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
              <div className="px-4 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Rekap Kehadiran Per Bulan (1 Semester)
                </h4>
                <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                  Klik bulan untuk melihat rincian tanggal
                </span>
              </div>

              <div className="w-full overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3">Bulan</th>
                      <th className="py-2.5 px-2 text-center">Hadir</th>
                      <th className="py-2.5 px-2 text-center">Telat</th>
                      <th className="py-2.5 px-2 text-center">Sakit</th>
                      <th className="py-2.5 px-2 text-center">Izin</th>
                      <th className="py-2.5 px-2 text-center">Alpa</th>
                      <th className="py-2.5 px-2 text-center">KBM</th>
                      <th className="py-2.5 px-2 text-center">Kehadiran</th>
                      <th className="py-2.5 px-3 text-right">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {semesterData.bulanan.map((row) => {
                      const canInspect = !row.is_future;
                      return (
                        <tr
                          key={row.bulan}
                          onClick={() => {
                            if (!canInspect) return;
                            setBulan(row.bulan);
                            setViewMode('MATRIX');
                          }}
                          className={cn(
                            'transition-colors',
                            canInspect
                              ? 'hover:bg-indigo-50/50 dark:hover:bg-indigo-950/20 cursor-pointer'
                              : 'opacity-50 bg-slate-50/40 dark:bg-slate-900/40'
                          )}
                        >
                          <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                            <span>{row.label}</span>
                            {row.is_future && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[9.5px] font-semibold text-slate-500">
                                Belum Berjalan
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-center font-bold text-emerald-700 dark:text-emerald-400">
                            {row.is_future ? '-' : row.hadir}
                          </td>
                          <td className="py-2.5 px-2 text-center font-bold text-amber-600 dark:text-amber-400">
                            {row.is_future ? '-' : row.terlambat}
                          </td>
                          <td className="py-2.5 px-2 text-center font-semibold text-sky-700 dark:text-sky-400">
                            {row.is_future ? '-' : row.sakit}
                          </td>
                          <td className="py-2.5 px-2 text-center font-semibold text-indigo-700 dark:text-indigo-400">
                            {row.is_future ? '-' : row.izin}
                          </td>
                          <td className="py-2.5 px-2 text-center font-bold text-rose-600 dark:text-rose-400">
                            {row.is_future ? '-' : row.alpa}
                          </td>
                          <td className="py-2.5 px-2 text-center whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {row.is_future
                              ? '-'
                              : `${row.kbm_hadir}/${row.kbm_total}${
                                  row.kbm_persentase !== null ? ` (${row.kbm_persentase}%)` : ''
                                }`}
                          </td>
                          <td className="py-2.5 px-2 text-center font-extrabold text-slate-900 dark:text-white">
                            {row.persentase_kehadiran !== null ? `${row.persentase_kehadiran}%` : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {canInspect ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                                <span>Lihat</span>
                                <ArrowRight className="w-3 h-3" />
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100/90 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700 font-black text-slate-900 dark:text-white">
                      <td className="py-2.5 px-3">TOTAL 1 SEMESTER</td>
                      <td className="py-2.5 px-2 text-center text-emerald-700 dark:text-emerald-300">
                        {semesterData.statistik.HADIR}
                      </td>
                      <td className="py-2.5 px-2 text-center text-amber-600 dark:text-amber-300">
                        {semesterData.statistik.TERLAMBAT}
                      </td>
                      <td className="py-2.5 px-2 text-center text-sky-700 dark:text-sky-300">
                        {semesterData.statistik.SAKIT}
                      </td>
                      <td className="py-2.5 px-2 text-center text-indigo-700 dark:text-indigo-300">
                        {semesterData.statistik.IZIN}
                      </td>
                      <td className="py-2.5 px-2 text-center text-rose-600 dark:text-rose-300">
                        {semesterData.statistik.ALPA}
                      </td>
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        {semesterData.channel_summary.kbm.hadir_sesi}/
                        {semesterData.channel_summary.kbm.total_sesi} (
                        {semesterData.channel_summary.kbm.persentase}%)
                      </td>
                      <td className="py-2.5 px-2 text-center text-indigo-700 dark:text-indigo-300">
                        {semesterData.statistik.persentase_kehadiran !== null
                          ? `${semesterData.statistik.persentase_kehadiran}%`
                          : '-'}
                      </td>
                      <td className="py-2.5 px-3" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Tabel 2: Akumulasi KBM Per Mata Pelajaran (1 Semester) */}
            {semesterData.mapel_akumulasi.length > 0 && (
              <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                <div className="px-4 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Akumulasi KBM Per Mata Pelajaran (1 Semester)
                  </h4>
                  <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                    {semesterData.mapel_akumulasi.length} Mapel
                  </span>
                </div>

                <div className="w-full overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-3">Mata Pelajaran</th>
                        <th className="py-2.5 px-2 text-center">Hadir</th>
                        <th className="py-2.5 px-2 text-center">Telat</th>
                        <th className="py-2.5 px-2 text-center">Sakit</th>
                        <th className="py-2.5 px-2 text-center">Izin</th>
                        <th className="py-2.5 px-2 text-center">Alpa</th>
                        <th className="py-2.5 px-2 text-center">Total Sesi</th>
                        <th className="py-2.5 px-3 text-right min-w-[130px]">Persentase</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {semesterData.mapel_akumulasi.map((m) => {
                        const pctColor =
                          m.persentase >= 85
                            ? 'bg-emerald-500'
                            : m.persentase >= 75
                            ? 'bg-amber-500'
                            : 'bg-rose-500';
                        const pctText =
                          m.persentase >= 85
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : m.persentase >= 75
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400';

                        return (
                          <tr
                            key={m.mapel_id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-100">
                              {m.nama_mapel}
                            </td>
                            <td className="py-2 px-2 text-center font-bold text-emerald-700 dark:text-emerald-400">
                              {m.hadir}
                            </td>
                            <td className="py-2 px-2 text-center font-semibold text-amber-600 dark:text-amber-400">
                              {m.terlambat}
                            </td>
                            <td className="py-2 px-2 text-center text-sky-700 dark:text-sky-400">
                              {m.sakit}
                            </td>
                            <td className="py-2 px-2 text-center text-indigo-700 dark:text-indigo-400">
                              {m.izin}
                            </td>
                            <td className="py-2 px-2 text-center font-bold text-rose-600 dark:text-rose-400">
                              {m.alpa}
                            </td>
                            <td className="py-2 px-2 text-center font-semibold text-slate-600 dark:text-slate-300">
                              {m.total_sesi}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <div className="inline-flex items-center gap-2 justify-end">
                                <div className="w-16 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className={cn('h-full rounded-full', pctColor)}
                                    style={{ width: `${Math.min(100, Math.max(0, m.persentase))}%` }}
                                  />
                                </div>
                                <span className={cn('font-extrabold text-[11px] w-9 text-right', pctText)}>
                                  {m.persentase}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
