import React, { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  MonitorOff,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTvStore } from '@/store/tvStore';
import { useJenjang } from '@/hooks/useJenjang';
import { raporApi } from '@/api/rapor.api';
import { kurikulumApi } from '@/api/kurikulum.api';
import { GlobalSchoolPhaseBanner } from '@/components/dashboard/shared/kbm/GlobalSchoolPhaseBanner';
import {
  DistribusiChart,
  PerangkatPanel,
  SupervisiPanel,
  type ConflictResult,
  type PerangkatRecentItem,
  type PieDataItem,
  type SupervisiRecentItem,
} from '@/components/kurikulum/dashboard/DashboardComponents';

const MonitoringKbmWidget = lazy(() =>
  import('@/components/dashboard/shared/MonitoringKbmWidget').then((m) => ({
    default: m.MonitoringKbmWidget,
  }))
);

export interface KurikulumTvModeLayoutProps {
  tpTahun: string;
  semNama: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  totalGuru: number;
  totalKelas: number;
  totalMapel: number;
  totalJpMinggu: number;
  distribusi: { name: string; jp: number }[];
  teachersLoad: { id: string; nama: string; jp: number }[];
  conflicts: ConflictResult[];
  perangkatStats: {
    total: number;
    approved: number;
    rejected: number;
    pending: number;
    pctCompleteness: number;
    uniqueApprovedTeachersCount: number;
  };
  recentPerangkat: PerangkatRecentItem[];
  supRows?: SupervisiRecentItem[];
  supPct: number;
  pieData?: PieDataItem[];
  recentSup: SupervisiRecentItem[];
  onRefresh?: () => Promise<void> | void;
}

const SLIDE_DURATION_MS = 20_000;

const SLIDES = [
  { id: 'live_kbm', title: 'Live KBM', subtitle: 'Monitoring Pembelajaran Berjalan & Status Sekolah' },
  { id: 'perangkat_supervisi', title: 'Perangkat & Supervisi', subtitle: 'Kepatuhan Perangkat Ajar & Progres Supervisi' },
  { id: 'jadwal_beban', title: 'Alokasi JP & Beban Guru', subtitle: 'Distribusi Jam Mengajar & Keseimbangan Beban' },
  { id: 'rapor_agenda', title: 'Rapor & Agenda', subtitle: 'Kesiapan Rapor Semester & Kalender Akademik' },
] as const;

export const KurikulumTvModeLayout: React.FC<KurikulumTvModeLayoutProps> = React.memo(({
  tpTahun,
  semNama,
  tahunPelajaranId,
  semesterId,
  totalGuru,
  totalKelas,
  totalMapel,
  totalJpMinggu,
  distribusi,
  teachersLoad,
  conflicts,
  perangkatStats,
  recentPerangkat,
  supRows = [],
  supPct,
  pieData = [],
  recentSup,
  onRefresh,
}) => {
  const { isTvMode, setTvMode } = useTvStore();
  const { jenjang, isJenjangSmk, teachingLoad } = useJenjang();
  const { minJp, maxJp, regulation } = teachingLoad;

  const [activeSlide, setActiveSlide] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(true);
  const [now, setNow] = useState<Date>(() => new Date());
  const [progress, setProgress] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Berbagi cache React Query yang sama dengan KurikulumBerandaTab (zero duplikasi API)
  const { data: raporMonitoringRes, refetch: refetchRapor } = useQuery({
    queryKey: ['school-teacher-monitoring', tahunPelajaranId, semesterId],
    queryFn: () =>
      raporApi.getMonitoringProgressGuru({
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        exclude_non_kbm: true,
      }),
    enabled: isTvMode && Boolean(tahunPelajaranId && semesterId),
    staleTime: 3 * 60 * 1000,
    refetchInterval: 120_000,
  });

  const { data: rawCalendarEvents, refetch: refetchCalendar } = useQuery({
    queryKey: ['kalender-akademik', tahunPelajaranId],
    queryFn: () => kurikulumApi.getCalendarEvents(tahunPelajaranId || undefined),
    enabled: isTvMode && Boolean(tahunPelajaranId),
    staleTime: 5 * 60 * 1000,
    refetchInterval: 180_000,
  });

  const raporMeta = raporMonitoringRes?.data?.meta;

  const upcomingAgenda = useMemo(() => {
    const rawList: any[] = Array.isArray(rawCalendarEvents)
      ? rawCalendarEvents
      : Array.isArray((rawCalendarEvents as any)?.data)
      ? (rawCalendarEvents as any).data
      : [];
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayMs = 24 * 60 * 60 * 1000;

    return rawList
      .map((ev) => {
        const startDate = new Date(ev.tanggal_mulai);
        const endDate = new Date(ev.tanggal_selesai || ev.tanggal_mulai);
        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) return null;
        const startMs = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate()).getTime();
        const endMs = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate()).getTime();
        if (endMs < todayStart) return null;
        const isOngoing = startMs <= todayStart && endMs >= todayStart;
        const daysUntil = Math.round((startMs - todayStart) / dayMs);
        const fmtShort = (d: Date) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
        return {
          id: ev.id || `${ev.judul}-${startMs}`,
          judul: String(ev.judul || 'Agenda Akademik'),
          dateLabel: startMs === endMs ? fmtShort(startDate) : `${fmtShort(startDate)} – ${fmtShort(endDate)}`,
          isOngoing,
          daysUntil,
          countdownLabel: isOngoing ? 'Berlangsung' : daysUntil === 1 ? 'Besok' : `${daysUntil} hari lagi`,
          startMs,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.startMs - b.startMs)
      .slice(0, 6);
  }, [rawCalendarEvents, now]);

  const supSelesai = useMemo(
    () => supRows.filter((r) => r.status?.toUpperCase() === 'COMPLETED' || r.status?.toUpperCase() === 'SELESAI').length,
    [supRows]
  );
  const supTerjadwal = useMemo(
    () => supRows.filter((r) => r.status?.toUpperCase() === 'SCHEDULED' || r.status?.toUpperCase() === 'TERJADWAL').length,
    [supRows]
  );
  const supBelum = Math.max(0, supRows.length - supSelesai - supTerjadwal);

  const overloadCount = useMemo(() => teachersLoad.filter((t) => t.jp > maxJp).length, [teachersLoad, maxJp]);
  const underloadCount = useMemo(() => teachersLoad.filter((t) => t.jp < minJp).length, [teachersLoad, minJp]);

  useEffect(() => {
    if (!isTvMode) return;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [isTvMode]);

  useEffect(() => {
    if (!isTvMode || isPaused) return;
    const startedAt = Date.now();
    setProgress(0);

    const tick = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setProgress(Math.min(100, (elapsed / SLIDE_DURATION_MS) * 100));
      if (elapsed >= SLIDE_DURATION_MS) {
        setActiveSlide((prev) => (prev + 1) % SLIDES.length);
      }
    }, 200);

    return () => clearInterval(tick);
  }, [isTvMode, isPaused, activeSlide]);

  useEffect(() => {
    if (!isTvMode) return;
    let hideTimer: ReturnType<typeof setTimeout>;
    const handleActivity = () => {
      setShowControls(true);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        if (!isPaused) setShowControls(false);
      }, 5000);
    };
    handleActivity();
    window.addEventListener('mousemove', handleActivity);
    window.addEventListener('touchstart', handleActivity);
    window.addEventListener('keydown', handleActivity);
    return () => {
      clearTimeout(hideTimer);
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('keydown', handleActivity);
    };
  }, [isTvMode, isPaused]);

  useEffect(() => {
    if (!isTvMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setActiveSlide((prev) => (prev + 1) % SLIDES.length);
      else if (e.key === 'ArrowLeft') setActiveSlide((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
      else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((prev) => !prev);
      } else if (e.key === 'Escape') {
        setTvMode(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTvMode, setTvMode]);

  const handleExitTv = useCallback(async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen exit errors
    }
    setTvMode(false);
  }, [setTvMode]);

  const handleManualRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        onRefresh ? Promise.resolve(onRefresh()) : Promise.resolve(),
        refetchRapor(),
        refetchCalendar(),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  }, [onRefresh, refetchRapor, refetchCalendar]);

  if (!isTvMode) return null;

  const currentSlideMeta = SLIDES[activeSlide] || SLIDES[0];

  return (
    <div className="fixed inset-0 z-[100] bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden select-none font-sans">
      {/* Top Progress Bar */}
      <div className="h-1 w-full bg-slate-200 dark:bg-slate-900 shrink-0">
        <div
          className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 transition-all duration-200"
          style={{ width: isPaused ? '100%' : `${progress}%` }}
        />
      </div>

      {/* Header */}
      <header className="px-6 md:px-8 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-950/95 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 flex items-center justify-center shadow-md shadow-emerald-600/20 shrink-0">
            <BookOpen className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30">
                Mode TV Kurikulum
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {tpTahun ? `TP ${tpTahun}` : 'Tahun Aktif'} • {semNama}
              </span>
            </div>
            <h1 className="text-lg md:text-xl font-black tracking-tight text-slate-900 dark:text-white mt-0.5 truncate">
              {currentSlideMeta.title}
              <span className="text-xs font-medium text-slate-400 ml-2.5 hidden sm:inline">
                — {currentSlideMeta.subtitle}
              </span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-5 shrink-0">
          <div className="hidden xl:flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200/80 dark:border-slate-800">
            {SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActiveSlide(idx);
                  setIsPaused(true);
                }}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                  activeSlide === idx
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {idx + 1}. {s.title}
              </button>
            ))}
          </div>

          <div className="text-right border-l border-slate-200 dark:border-slate-800 pl-5">
            <div className="text-2xl md:text-3xl font-black font-mono tracking-tight text-slate-900 dark:text-white leading-none">
              {now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1">
              {now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content — 100% Reuse SSOT Components */}
      <main className="flex-1 p-5 md:p-7 overflow-y-auto">
        {/* SLIDE 1: LIVE KBM (Reuse GlobalSchoolPhaseBanner + MonitoringKbmWidget) */}
        {activeSlide === 0 && (
          <div className="space-y-4 max-w-[1600px] mx-auto">
            <GlobalSchoolPhaseBanner />

            <div className="grid grid-cols-2 xl:grid-cols-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y xl:divide-y-0 xl:divide-x divide-slate-100 dark:divide-slate-800 shadow-xs overflow-hidden">
              {[
                { label: 'Guru Pendidik', value: totalGuru, icon: Users, cls: 'text-emerald-600 dark:text-emerald-400' },
                { label: 'Rombel Aktif', value: totalKelas, icon: Layers, cls: 'text-cyan-600 dark:text-cyan-400' },
                { label: 'Mata Pelajaran', value: totalMapel, icon: BookOpen, cls: 'text-indigo-600 dark:text-indigo-400' },
                { label: 'Total JP / Minggu', value: totalJpMinggu, icon: Clock, cls: 'text-amber-600 dark:text-amber-400' },
              ].map((m) => {
                const Icon = m.icon;
                return (
                  <div key={m.label} className="p-4 flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{m.label}</span>
                      <div className="text-3xl font-black text-slate-900 dark:text-white tabular-nums mt-0.5">{m.value}</div>
                    </div>
                    <Icon className={cn('w-7 h-7 opacity-80', m.cls)} />
                  </div>
                );
              })}
            </div>

            <Suspense fallback={<div className="h-44 animate-pulse bg-white dark:bg-slate-900 rounded-2xl" />}>
              <MonitoringKbmWidget
                isExecutive={true}
                tahunPelajaranId={tahunPelajaranId}
                semesterId={semesterId}
                readOnly={true}
              />
            </Suspense>
          </div>
        )}

        {/* SLIDE 2: PERANGKAT AJAR & SUPERVISI (Reuse PerangkatPanel + SupervisiPanel) */}
        {activeSlide === 1 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 max-w-[1600px] mx-auto">
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Perangkat Ajar</h2>
              <PerangkatPanel
                stats={perangkatStats}
                recent={recentPerangkat}
                loading={false}
                teachersCount={totalGuru}
              />
            </div>

            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Supervisi Akademik</h2>
              <SupervisiPanel
                pct={supPct}
                pieData={pieData}
                selesai={supSelesai}
                terjadwal={supTerjadwal}
                belum={supBelum}
                total={supRows.length}
                recent={recentSup}
                loading={false}
                hasPermission={true}
              />
            </div>
          </div>
        )}

        {/* SLIDE 3: ALOKASI JP & BEBAN GURU (Reuse DistribusiChart + useJenjang SSOT) */}
        {activeSlide === 2 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 max-w-[1600px] mx-auto">
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Alokasi Jam Mengajar</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isJenjangSmk ? 'Total JP per jurusan / kelompok' : 'Total JP per tingkat kelas'} • Total {totalJpMinggu} JP/minggu
                </p>
              </div>
              <DistribusiChart data={distribusi} loading={false} />
            </div>

            <div className="space-y-4">
              <div
                className={cn(
                  'p-5 rounded-2xl border flex items-center justify-between',
                  conflicts.length > 0
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60'
                )}
              >
                <div className="flex items-center gap-3">
                  {conflicts.length > 0 ? (
                    <AlertTriangle className="w-6 h-6 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Deteksi Bentrok Jadwal</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {conflicts.length > 0 ? `${conflicts.length} potensi bentrok perlu penyesuaian` : 'Seluruh slot jadwal bebas konflik'}
                    </p>
                  </div>
                </div>
                <div className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">{conflicts.length}</div>
              </div>

              <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">Beban Mengajar Guru</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Standar {jenjang}: {minJp}–{maxJp} JP/minggu ({regulation})
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/40">
                    <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">Beban Lebih (&gt;{maxJp} JP)</span>
                    <div className="text-2xl font-black text-rose-700 dark:text-rose-300 tabular-nums mt-0.5">{overloadCount} Guru</div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40">
                    <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">Beban Kurang (&lt;{minJp} JP)</span>
                    <div className="text-2xl font-black text-amber-700 dark:text-amber-300 tabular-nums mt-0.5">{underloadCount} Guru</div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {teachersLoad.slice(0, 6).map((t) => (
                    <div key={t.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{t.nama}</span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0',
                          t.jp > maxJp
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300'
                            : t.jp < minJp
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'
                        )}
                      >
                        {t.jp} JP/mg
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SLIDE 4: KESIAPAN RAPOR & AGENDA AKADEMIK (Shared Query Cache) */}
        {activeSlide === 3 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 max-w-[1600px] mx-auto">
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Kesiapan Rapor Semester</h2>
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                    Progres Input Nilai ({raporMeta?.completed_tasks ?? 0}/{raporMeta?.total_tasks ?? 0} rombel)
                  </span>
                  <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {raporMeta?.percentage ?? 0}%
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-500"
                    style={{ width: `${Math.min(100, raporMeta?.percentage ?? 0)}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 rounded-xl border border-slate-200/70 dark:border-slate-800 divide-x divide-slate-200/70 dark:divide-slate-800 bg-slate-50/60 dark:bg-slate-950/60 overflow-hidden">
                <div className="p-4">
                  <span className="text-xs font-medium text-slate-500 block">Guru Tuntas</span>
                  <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {raporMeta?.guru_completed ?? 0}
                  </span>
                </div>
                <div className="p-4">
                  <span className="text-xs font-medium text-slate-500 block">Sebagian</span>
                  <span className="text-2xl font-black text-amber-600 dark:text-amber-400 tabular-nums">
                    {raporMeta?.guru_partial ?? 0}
                  </span>
                </div>
                <div className="p-4">
                  <span className="text-xs font-medium text-slate-500 block">Belum Input</span>
                  <span className="text-2xl font-black text-rose-600 dark:text-rose-400 tabular-nums">
                    {raporMeta?.guru_empty ?? 0}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Agenda Akademik Terdekat</h2>
              </div>

              <div className="space-y-2">
                {upcomingAgenda.length === 0 ? (
                  <p className="text-sm text-slate-400 py-8 text-center">Belum ada agenda akademik terjadwal ke depan.</p>
                ) : (
                  upcomingAgenda.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-800 dark:text-white truncate">{ev.judul}</div>
                        <div className="text-xs text-slate-400 mt-0.5">{ev.dateLabel}</div>
                      </div>
                      <span
                        className={cn(
                          'px-2.5 py-1 rounded-full text-xs font-bold shrink-0 whitespace-nowrap',
                          ev.isOngoing
                            ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                            : ev.daysUntil <= 3
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-slate-200/70 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                        )}
                      >
                        {ev.countdownLabel}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Auto-Hide Floating TV Controls */}
      <div
        className={cn(
          'fixed bottom-5 left-1/2 -translate-x-1/2 z-[110] flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-slate-900/90 text-white border border-slate-700/80 shadow-2xl backdrop-blur-md transition-all duration-300',
          showControls ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 pointer-events-none'
        )}
      >
        <button
          type="button"
          onClick={() => setActiveSlide((prev) => (prev - 1 + SLIDES.length) % SLIDES.length)}
          className="p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer"
          title="Slide Sebelumnya"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setIsPaused((prev) => !prev)}
          className="p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer"
          title={isPaused ? 'Lanjutkan Auto-Slide' : 'Jeda Auto-Slide'}
        >
          {isPaused ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setActiveSlide((prev) => (prev + 1) % SLIDES.length)}
          className="p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer"
          title="Slide Berikutnya"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <div className="w-px h-5 bg-slate-700 mx-1" />
        <button
          type="button"
          onClick={handleManualRefresh}
          disabled={isRefreshing}
          className="p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          title="Segarkan Data"
        >
          <RefreshCw className={cn('w-4 h-4', isRefreshing && 'animate-spin')} />
        </button>
        <button
          type="button"
          onClick={handleExitTv}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold transition cursor-pointer ml-1"
        >
          <MonitorOff className="w-3.5 h-3.5" />
          <span>Keluar TV</span>
        </button>
      </div>
    </div>
  );
});

KurikulumTvModeLayout.displayName = 'KurikulumTvModeLayout';
