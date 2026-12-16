import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Award,
  Briefcase,
  Building,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  HeartHandshake,
  Leaf,
  MonitorOff,
  Pause,
  Play,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { cn } from '@/lib/utils';
import { useTvStore } from '@/store/tvStore';
import {
  getDashboardOverview,
  getAttendanceChart,
  getKepsekEscalations,
  getSarprasStats,
  getHubinStats,
  getBkkStats,
  getViolationStats,
  getTUStats,
} from '@/api/dashboard.api';
import { getLeaderboardGuru } from '@/api/attendanceGerbang.api';
import { dashboardHolisticApi } from '@/api/dashboard-holistic.api';
import { toLocalMonth } from '@/utils/attendance/time';
import { GlobalSchoolPhaseBanner } from '@/components/dashboard/shared/kbm/GlobalSchoolPhaseBanner';

const MonitoringKbmWidget = lazy(() =>
  import('@/components/dashboard/shared/MonitoringKbmWidget').then((m) => ({
    default: m.MonitoringKbmWidget,
  }))
);

export interface KepsekTvCareStudent {
  id: string;
  name: string;
  class: string;
  points: number;
}

export interface KepsekTvModeLayoutProps {
  stats?: Record<string, unknown> | null;
  chartData?: Record<string, unknown> | null;
  escalations?: Array<Record<string, unknown>>;
  sarprasData?: Record<string, unknown> | null;
  hubinData?: Record<string, unknown> | null;
  bkkData?: Record<string, unknown> | null;
  tuData?: Record<string, unknown> | null;
  violationData?: Record<string, unknown> | null;
  teacherLeaderboard?: Array<Record<string, unknown>>;
  careStudents?: KepsekTvCareStudent[];
  tpTahun?: string;
  semNama?: string;
  onRefresh?: () => Promise<void> | void;
}

const SLIDE_DURATION_MS = 20_000;

const SLIDES = [
  { id: 'pulse', title: 'Pulse Harian Sekolah', subtitle: 'Kehadiran, Sesi KBM & Ringkasan Eksekutif' },
  { id: 'kbm', title: 'Live Monitoring KBM & Guru', subtitle: 'Aktivitas Mengajar Real-Time & Kedisiplinan' },
  { id: 'ews', title: 'Early Warning System & TU', subtitle: 'Eskalasi Kasus, Disiplin & Disposisi Surat' },
  { id: 'hubin', title: 'Hubin, PKL & Serapan BKK', subtitle: 'Kemitraan Industri DUDI & Tracer Alumni' },
  { id: 'prestasi', title: 'Etalase Prestasi & Ekologi', subtitle: 'Capaian Siswa, Karakter & Lingkungan Sekolah' },
  { id: 'sarpras', title: 'Kesiapan Sarpras & Aset', subtitle: 'Kondisi Ruang Belajar, Lab & Tiket Pemeliharaan' },
] as const;

function asNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function asStr(val: unknown, fallback = '-'): string {
  return typeof val === 'string' && val.trim().length > 0 ? val : fallback;
}

function maskPersonName(name: string, isPrivacyMode: boolean): string {
  if (!isPrivacyMode) return name;
  return name
    .split(/\s+/)
    .filter(Boolean)
    ?.map((part) => (part.length <= 1 ? part : `${part[0]}***`))
    .join(' ');
}

export const KepsekTvModeLayout: React.FC<KepsekTvModeLayoutProps> = React.memo(({
  stats: propStats,
  chartData: propChartData,
  escalations: propEscalations,
  sarprasData: propSarprasData,
  hubinData: propHubinData,
  bkkData: propBkkData,
  tuData: propTuData,
  violationData: propViolationData,
  teacherLeaderboard: propTeacherLeaderboard,
  careStudents = [],
  tpTahun = '',
  semNama = 'Ganjil',
  onRefresh,
}) => {
  const { isTvMode, setTvMode } = useTvStore();
  const currentMonth = useMemo(() => toLocalMonth(), []);

  const [activeSlide, setActiveSlide] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isPrivacyMode, setIsPrivacyMode] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(true);
  const [now, setNow] = useState<Date>(() => new Date());
  const [progress, setProgress] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Fallback queries when mounted from InformasiUmumDashboardTab without Kepsek props
  const { data: fallbackOverview, refetch: refetchOverview } = useQuery({
    queryKey: ['kepsek-tv-overview'],
    queryFn: () => getDashboardOverview(),
    enabled: isTvMode && !propStats,
    refetchInterval: 60_000,
  });
  const { data: fallbackChart } = useQuery({
    queryKey: ['kepsek-tv-chart', currentMonth],
    queryFn: () => getAttendanceChart(currentMonth),
    enabled: isTvMode && !propChartData,
    refetchInterval: 120_000,
  });
  const { data: fallbackEscalations } = useQuery({
    queryKey: ['kepsek-tv-escalations'],
    queryFn: () => getKepsekEscalations(10),
    enabled: isTvMode && !propEscalations,
    refetchInterval: 60_000,
  });
  const { data: fallbackSarpras } = useQuery({
    queryKey: ['kepsek-tv-sarpras'],
    queryFn: () => getSarprasStats(),
    enabled: isTvMode && !propSarprasData,
    refetchInterval: 180_000,
  });
  const { data: fallbackHubin } = useQuery({
    queryKey: ['kepsek-tv-hubin'],
    queryFn: () => getHubinStats(),
    enabled: isTvMode && !propHubinData,
    refetchInterval: 180_000,
  });
  const { data: fallbackBkk } = useQuery({
    queryKey: ['kepsek-tv-bkk'],
    queryFn: () => getBkkStats(),
    enabled: isTvMode && !propBkkData,
    refetchInterval: 180_000,
  });
  const { data: fallbackTu } = useQuery({
    queryKey: ['kepsek-tv-tu'],
    queryFn: () => getTUStats(),
    enabled: isTvMode && !propTuData,
    refetchInterval: 120_000,
  });
  const { data: fallbackViolations } = useQuery({
    queryKey: ['kepsek-tv-violations'],
    queryFn: () => getViolationStats(),
    enabled: isTvMode && !propViolationData,
    refetchInterval: 120_000,
  });
  const { data: fallbackLeaderboard } = useQuery({
    queryKey: ['kepsek-tv-teacher-lb'],
    queryFn: () => getLeaderboardGuru(10, 'PENDIDIK', { timeframe: 'this_month' }),
    enabled: isTvMode && !propTeacherLeaderboard,
    refetchInterval: 120_000,
  });

  // Additional rich data for Slide 5 (Operasional & Prestasi/Ekologi)
  const { data: operasionalRes } = useQuery({
    queryKey: ['kepsek-tv-operasional'],
    queryFn: () => dashboardHolisticApi.getOperasional(),
    enabled: isTvMode,
    refetchInterval: 120_000,
  });

  const stats = (propStats || (fallbackOverview?.data as Record<string, unknown> | undefined) || {}) as Record<string, unknown>;
  const chartRaw = (propChartData || (fallbackChart as Record<string, unknown> | undefined) || {}) as Record<string, unknown>;
  const escalations = propEscalations || ((fallbackEscalations?.data as Array<Record<string, unknown>> | undefined) || []);
  const sarpras = ((propSarprasData?.data || propSarprasData || fallbackSarpras?.data || {}) as Record<string, unknown>);
  const hubin = ((propHubinData?.data || propHubinData || fallbackHubin?.data || {}) as Record<string, unknown>);
  const bkk = ((propBkkData?.data || propBkkData || fallbackBkk?.data || {}) as Record<string, unknown>);
  const tu = ((propTuData?.data || propTuData || fallbackTu?.data || {}) as Record<string, unknown>);
  const violation = ((propViolationData?.data || propViolationData || fallbackViolations?.data || {}) as Record<string, unknown>);
  const teacherLeaderboard = propTeacherLeaderboard || ((fallbackLeaderboard?.data as Array<Record<string, unknown>> | undefined) || []);

  // Clock tick every second
  useEffect(() => {
    if (!isTvMode) return;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [isTvMode]);

  // Auto-carousel timer & progress bar
  useEffect(() => {
    if (!isTvMode || isPaused) return;
    const startedAt = Date.now();
    setProgress(0);

    const tick = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const pct = Math.min(100, (elapsed / SLIDE_DURATION_MS) * 100);
      setProgress(pct);
      if (elapsed >= SLIDE_DURATION_MS) {
        setActiveSlide((prev) => (prev + 1) % SLIDES.length);
      }
    }, 200);

    return () => clearInterval(tick);
  }, [isTvMode, isPaused, activeSlide]);

  // Auto-hide interactive controls after 5s of idle mouse/touch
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

  // Keyboard shortcuts (Escape / ArrowLeft / ArrowRight / Space)
  useEffect(() => {
    if (!isTvMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setActiveSlide((prev) => (prev + 1) % SLIDES.length);
      } else if (e.key === 'ArrowLeft') {
        setActiveSlide((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTvMode]);

  const handleManualRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      if (onRefresh) {
        await onRefresh();
      } else {
        await refetchOverview();
      }
    } finally {
      setIsRefreshing(false);
    }
  }, [onRefresh, refetchOverview]);

  if (!isTvMode) return null;

  const totalSiswa = asNum(stats.total_siswa);
  const siswaHadir = asNum(stats.siswa_hadir);
  const siswaAlpa = asNum(stats.siswa_alpa);
  const siswaPct = totalSiswa > 0 ? Math.round((siswaHadir / totalSiswa) * 100) : 0;

  const totalGuru = asNum(stats.total_guru);
  const guruHadir = asNum(stats.guru_hadir);
  const guruPct = totalGuru > 0 ? Math.round((guruHadir / totalGuru) * 100) : 0;

  const sesiAktif = asNum(stats.total_sesi_aktif);

  // Normalize chart series
  const chartSeries = Array.isArray(chartRaw.data)
    ? (chartRaw.data as Array<Record<string, unknown>>).slice(-7)
    : Array.isArray(chartRaw)
    ? (chartRaw as Array<Record<string, unknown>>).slice(-7)
    : [];

  const currentSlideMeta = SLIDES[activeSlide] || SLIDES[0];

  const operasionalData = (operasionalRes?.data || operasionalRes || {}) as Record<string, unknown>;
  const agendaHariIni = Array.isArray(operasionalData.agenda)
    ? (operasionalData.agenda as Array<Record<string, unknown>>)
    : [];

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950 text-slate-100 flex flex-col overflow-hidden select-none font-sans">
      {/* Slim Top Progress Bar */}
      <div className="h-1 w-full bg-slate-900 shrink-0">
        <div
          className="h-full bg-gradient-to-r from-indigo-500 via-emerald-400 to-cyan-400 transition-all duration-200"
          style={{ width: isPaused ? '100%' : `${progress}%` }}
        />
      </div>

      {/* Executive TV Header */}
      <header className="px-8 py-4 border-b border-slate-800/80 bg-slate-950/90 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-cyan-600 flex items-center justify-center shadow-lg shadow-indigo-600/30 shrink-0">
            <Award className="w-6 h-6 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-widest bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Executive TV Command Center
              </span>
              {tpTahun && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-800 text-slate-300">
                  TP {tpTahun} • {semNama}
                </span>
              )}
              {isPrivacyMode && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Mode Tamu (Privasi Aktif)
                </span>
              )}
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white mt-1 truncate">
              {currentSlideMeta.title}
              <span className="text-sm font-medium text-slate-400 ml-3">
                — {currentSlideMeta.subtitle}
              </span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-6 shrink-0">
          {/* Slide Pills */}
          <div className="hidden xl:flex items-center gap-1.5 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800">
            {SLIDES?.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActiveSlide(idx);
                  setIsPaused(true);
                }}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer',
                  activeSlide === idx
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                )}
              >
                {idx + 1}. {s.title.split(' ')[0]}
              </button>
            ))}
          </div>

          {/* Live Clock */}
          <div className="text-right border-l border-slate-800 pl-6">
            <div className="text-3xl font-black font-mono tracking-tight text-white leading-none">
              {now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </div>
            <div className="text-xs font-semibold text-slate-400 mt-1">
              {now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </div>
        </div>
      </header>

      {/* Main Slide Viewport */}
      <main className="flex-1 p-6 md:p-8 overflow-y-auto">
        {/* SLIDE 1: PULSE HARIAN SEKOLAH */}
        {activeSlide === 0 && (
          <div className="h-full flex flex-col gap-6">
            <GlobalSchoolPhaseBanner />

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
              <div className="rounded-3xl bg-gradient-to-br from-blue-950/80 to-slate-900 border border-blue-800/40 p-6 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-blue-300 uppercase tracking-wider">Kehadiran Siswa</span>
                  <Users className="w-7 h-7 text-blue-400" />
                </div>
                <div className="mt-4">
                  <div className="text-6xl font-black text-white">{siswaPct}%</div>
                  <p className="text-sm text-slate-300 mt-2">
                    {siswaHadir.toLocaleString('id-ID')} dari {totalSiswa.toLocaleString('id-ID')} siswa hadir
                    {siswaAlpa > 0 && (
                      <span className="ml-2 px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-xs font-bold">
                        {siswaAlpa} Alpa
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="rounded-3xl bg-gradient-to-br from-emerald-950/80 to-slate-900 border border-emerald-800/40 p-6 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-emerald-300 uppercase tracking-wider">Kehadiran Guru</span>
                  <CheckCircle2 className="w-7 h-7 text-emerald-400" />
                </div>
                <div className="mt-4">
                  <div className="text-6xl font-black text-white">{guruPct}%</div>
                  <p className="text-sm text-slate-300 mt-2">
                    {guruHadir.toLocaleString('id-ID')} dari {totalGuru.toLocaleString('id-ID')} pendidik bertugas
                  </p>
                </div>
              </div>

              <div className="rounded-3xl bg-gradient-to-br from-indigo-950/80 to-slate-900 border border-indigo-800/40 p-6 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-indigo-300 uppercase tracking-wider">Sesi KBM Live</span>
                  <PlayCircle className="w-7 h-7 text-indigo-400" />
                </div>
                <div className="mt-4">
                  <div className="text-6xl font-black text-white">{sesiAktif}</div>
                  <p className="text-sm text-slate-300 mt-2">Rombel sedang berlangsung saat ini</p>
                </div>
              </div>

              <div className="rounded-3xl bg-gradient-to-br from-rose-950/70 to-slate-900 border border-rose-800/40 p-6 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-rose-300 uppercase tracking-wider">Eskalasi & Atensi</span>
                  <AlertTriangle className="w-7 h-7 text-rose-400" />
                </div>
                <div className="mt-4">
                  <div className="text-6xl font-black text-white">{escalations.length}</div>
                  <p className="text-sm text-slate-300 mt-2">
                    {escalations.length > 0 ? 'Kasus memerlukan atensi pimpinan' : 'Kondisi sekolah terkendali'}
                  </p>
                </div>
              </div>
            </div>

            {/* Chart Tren Kehadiran */}
            <div className="flex-1 min-h-[260px] rounded-3xl bg-slate-900/80 border border-slate-800 p-6 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Activity className="w-5 h-5 text-cyan-400" />
                  Tren Kehadiran Siswa Bulan Berjalan
                </h2>
                <span className="text-xs text-slate-400 font-semibold">Auto-sync Real-time</span>
              </div>
              {chartSeries.length > 0 ? (
                <div className="flex-1 min-h-[200px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="date" stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={12} />
                      <RechartsTooltip
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px' }}
                      />
                      <Bar dataKey="hadir" name="Hadir" fill="#10b981" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="alpa" name="Alpa" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center text-slate-500 text-sm">
                  Data grafik tren kehadiran bulan ini sedang disiapkan.
                </div>
              )}
            </div>
          </div>
        )}

        {/* SLIDE 2: LIVE MONITORING KBM & KEDISIPLINAN GURU */}
        {activeSlide === 1 && (
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 h-full">
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-800 p-5 overflow-y-auto text-slate-900 dark:text-slate-100">
              <Suspense fallback={<div className="h-64 animate-pulse bg-slate-800 rounded-2xl" />}>
                <MonitoringKbmWidget isExecutive={true} defaultTeacherFilter="ALL" readOnly={true} />
              </Suspense>
            </div>

            <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 flex flex-col">
              <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
                <Trophy className="w-5 h-5 text-amber-400" />
                Top Kedisiplinan Guru
              </h2>
              <div className="space-y-3 flex-1 overflow-y-auto">
                {teacherLeaderboard.slice(0, 7)?.map((g, idx) => (
                  <div
                    key={asStr(g.guru_id || g.id, String(idx))}
                    className="flex items-center justify-between p-3 rounded-2xl bg-slate-800/60 border border-slate-700/50"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={cn(
                        'w-7 h-7 rounded-xl flex items-center justify-center text-xs font-black shrink-0',
                        idx === 0 ? 'bg-amber-500 text-slate-950' :
                        idx === 1 ? 'bg-slate-300 text-slate-950' :
                        idx === 2 ? 'bg-amber-700 text-white' : 'bg-slate-700 text-slate-300'
                      )}>
                        {idx + 1}
                      </span>
                      <span className="text-sm font-bold text-white truncate">
                        {maskPersonName(asStr(g.nama_guru || g.full_name || g.name, 'Guru'), isPrivacyMode)}
                      </span>
                    </div>
                    <span className="text-xs font-black text-emerald-400 shrink-0">
                      {asNum(g.total_poin || g.skor || g.hadir)} pts
                    </span>
                  </div>
                ))}
                {teacherLeaderboard.length === 0 && (
                  <p className="text-sm text-slate-400">Belum ada data leaderboard bulan ini.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SLIDE 3: EARLY WARNING SYSTEM (EWS), BK & TATA USAHA */}
        {activeSlide === 2 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full">
            {/* Eskalasi Aktif */}
            <div className="rounded-3xl bg-slate-900/90 border border-rose-900/40 p-6 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <HeartHandshake className="w-5 h-5 text-rose-400" />
                  Eskalasi BK & Kesiswaan
                </h2>
                <span className="px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 text-xs font-bold">
                  {escalations.length} Aktif
                </span>
              </div>
              <div className="space-y-3 flex-1 overflow-y-auto">
                {escalations.slice(0, 6)?.map((item, idx) => (
                  <div key={asStr(item.id, String(idx))} className="p-3.5 rounded-2xl bg-slate-800/70 border border-slate-700/50">
                    <div className="text-sm font-bold text-white">
                      {maskPersonName(asStr(item.nama_siswa || item.student_name || item.title, 'Kasus Siswa'), isPrivacyMode)}
                    </div>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      {isPrivacyMode ? 'Detail disembunyikan (Mode Tamu Aktif)' : asStr(item.keterangan || item.description || item.kategori, 'Perlu tindak lanjut')}
                    </p>
                  </div>
                ))}
                {escalations.length === 0 && (
                  <div className="flex-1 flex items-center justify-center text-emerald-400 text-sm font-semibold">
                    Tidak ada eskalasi kasus kritis saat ini.
                  </div>
                )}
              </div>
            </div>

            {/* Siswa Perlu Atensi */}
            <div className="rounded-3xl bg-slate-900/90 border border-amber-900/40 p-6 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                  Pantauan Poin Disiplin
                </h2>
                <span className="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold">
                  Hari Ini: {asNum(violation.total_today)}
                </span>
              </div>
              <div className="space-y-3 flex-1 overflow-y-auto">
                {careStudents?.map((s) => (
                  <div key={s.id} className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-800/70 border border-slate-700/50">
                    <div>
                      <div className="text-sm font-bold text-white">{maskPersonName(s.name, isPrivacyMode)}</div>
                      <div className="text-xs text-slate-400">{s.class}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-rose-500/20 text-rose-300 text-xs font-black">
                      {s.points} Poin
                    </span>
                  </div>
                ))}
                {careStudents.length === 0 && (
                  <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">
                    Tidak ada catatan pelanggaran tinggi terbaru.
                  </div>
                )}
              </div>
            </div>

            {/* Tata Usaha & Disposisi */}
            <div className="rounded-3xl bg-slate-900/90 border border-blue-900/40 p-6 flex flex-col justify-between">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-6">
                  <FileText className="w-5 h-5 text-blue-400" />
                  Tata Usaha & Disposisi Surat
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/50">
                    <div className="text-xs text-slate-400 font-semibold">Surat Masuk</div>
                    <div className="text-4xl font-black text-white mt-1">{asNum(tu.surat_masuk || tu.incoming_letters)}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/50">
                    <div className="text-xs text-slate-400 font-semibold">Menunggu Disposisi</div>
                    <div className="text-4xl font-black text-amber-400 mt-1">{asNum(tu.pending_disposisi || tu.pending_disposition)}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/50">
                    <div className="text-xs text-slate-400 font-semibold">Surat Keluar</div>
                    <div className="text-4xl font-black text-emerald-400 mt-1">{asNum(tu.surat_keluar || tu.outgoing_letters)}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/50">
                    <div className="text-xs text-slate-400 font-semibold">Agenda Hari Ini</div>
                    <div className="text-4xl font-black text-cyan-400 mt-1">{agendaHariIni.length}</div>
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-400 mt-4">
                Ketuk tab Tata Usaha di mode normal untuk menindaklanjuti disposisi surat dinas.
              </p>
            </div>
          </div>
        )}

        {/* SLIDE 4: HUBIN, PKL & SERAPAN BKK */}
        {activeSlide === 3 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            <div className="rounded-3xl bg-gradient-to-br from-teal-950/80 to-slate-900 border border-teal-800/40 p-6">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-teal-300 uppercase">Siswa PKL Aktif</span>
                <Briefcase className="w-6 h-6 text-teal-400" />
              </div>
              <div className="text-6xl font-black text-white mt-4">
                {asNum(hubin.total_pkl_aktif || hubin.active_internships || hubin.total_siswa_pkl)}
              </div>
              <p className="text-sm text-slate-300 mt-2">Peserta didik sedang melaksanakan Prakerin</p>
            </div>

            <div className="rounded-3xl bg-gradient-to-br from-cyan-950/80 to-slate-900 border border-cyan-800/40 p-6">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-cyan-300 uppercase">Mitra DUDI Aktif</span>
                <Building className="w-6 h-6 text-cyan-400" />
              </div>
              <div className="text-6xl font-black text-white mt-4">
                {asNum(hubin.total_mitra || hubin.total_dudi || hubin.active_partners)}
              </div>
              <p className="text-sm text-slate-300 mt-2">Perusahaan & instansi mitra sekolah</p>
            </div>

            <div className="rounded-3xl bg-gradient-to-br from-indigo-950/80 to-slate-900 border border-indigo-800/40 p-6">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-indigo-300 uppercase">Lowongan BKK Aktif</span>
                <Sparkles className="w-6 h-6 text-indigo-400" />
              </div>
              <div className="text-6xl font-black text-white mt-4">
                {asNum(bkk.total_loker || bkk.active_jobs)}
              </div>
              <p className="text-sm text-slate-300 mt-2">Peluang kerja terbuka untuk alumni</p>
            </div>

            <div className="rounded-3xl bg-gradient-to-br from-emerald-950/80 to-slate-900 border border-emerald-800/40 p-6">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-emerald-300 uppercase">Pelamar & Tracer</span>
                <Users className="w-6 h-6 text-emerald-400" />
              </div>
              <div className="text-6xl font-black text-white mt-4">
                {asNum(bkk.total_pelamar || bkk.total_applicants)}
              </div>
              <p className="text-sm text-slate-300 mt-2">Alumni aktif terdaftar di Bursa Kerja Khusus</p>
            </div>
          </div>
        )}

        {/* SLIDE 5: ETALASE PRESTASI, KARAKTER & EKOLOGI */}
        {activeSlide === 4 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-full">
            <div className="rounded-3xl bg-gradient-to-br from-amber-950/60 to-slate-900 border border-amber-700/40 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <Trophy className="w-7 h-7 text-amber-400" />
                  <h2 className="text-xl font-black text-white">Etalase Prestasi & Karakter</h2>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Menampilkan capaian prestasi akademik, non-akademik, pembiasaan karakter (KAIH), serta program ketarunaan sekolah yang menjadi kebanggaan institusi.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4 mt-6">
                <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-700/60">
                  <div className="text-xs text-amber-300 font-bold uppercase">Kehadiran Siswa</div>
                  <div className="text-4xl font-black text-white mt-1">{siswaPct}%</div>
                </div>
                <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-700/60">
                  <div className="text-xs text-emerald-300 font-bold uppercase">Kedisiplinan Guru</div>
                  <div className="text-4xl font-black text-white mt-1">{guruPct}%</div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl bg-gradient-to-br from-emerald-950/60 to-slate-900 border border-emerald-700/40 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <Leaf className="w-7 h-7 text-emerald-400" />
                  <h2 className="text-xl font-black text-white">Gerakan Ekologi & Adiwiyata (GPBLHS)</h2>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Pemantauan berkelanjutan program sekolah berbudaya lingkungan hidup, kebersihan kelas, dan agenda operasional sekolah hari ini.
                </p>
              </div>
              <div className="mt-6 space-y-2.5">
                <div className="text-xs font-bold uppercase text-emerald-300">Agenda Sekolah Terdekat</div>
                {agendaHariIni.slice(0, 3)?.map((ag, i) => (
                  <div key={i} className="p-3 rounded-xl bg-slate-900/80 border border-slate-700/50 text-sm text-white font-semibold flex items-center justify-between">
                    <span>{asStr(ag.judul || ag.title || ag.nama_kegiatan, 'Kegiatan Sekolah')}</span>
                    <span className="text-xs text-emerald-400">{asStr(ag.tanggal || ag.waktu, 'Hari ini')}</span>
                  </div>
                ))}
                {agendaHariIni.length === 0 && (
                  <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-700/50 text-sm text-slate-400">
                    Kegiatan KBM dan pembiasaan karakter berjalan sesuai jadwal.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SLIDE 6: KESIAPAN SARPRAS & ASET */}
        {activeSlide === 5 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-3xl bg-gradient-to-br from-amber-950/70 to-slate-900 border border-amber-800/40 p-6">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-amber-300 uppercase">Total Aset & Ruang</span>
                <Building className="w-6 h-6 text-amber-400" />
              </div>
              <div className="text-6xl font-black text-white mt-4">
                {asNum(sarpras.total_aset || sarpras.total_assets || sarpras.total_ruang)}
              </div>
              <p className="text-sm text-slate-300 mt-2">Inventaris terdaftar di sistem sekolah</p>
            </div>

            <div className="rounded-3xl bg-gradient-to-br from-emerald-950/70 to-slate-900 border border-emerald-800/40 p-6">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-emerald-300 uppercase">Kondisi Baik / Laik</span>
                <CheckCircle2 className="w-6 h-6 text-emerald-400" />
              </div>
              <div className="text-6xl font-black text-white mt-4">
                {asNum(sarpras.kondisi_baik || sarpras.good_condition)}
              </div>
              <p className="text-sm text-slate-300 mt-2">Siap digunakan untuk pembelajaran & praktik</p>
            </div>

            <div className="rounded-3xl bg-gradient-to-br from-rose-950/70 to-slate-900 border border-rose-800/40 p-6">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-rose-300 uppercase">Perlu Perbaikan</span>
                <AlertTriangle className="w-6 h-6 text-rose-400" />
              </div>
              <div className="text-6xl font-black text-white mt-4">
                {asNum(sarpras.rusak || sarpras.needs_repair || sarpras.pending_tickets)}
              </div>
              <p className="text-sm text-slate-300 mt-2">Laporan sarpras yang sedang ditangani</p>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Running Ticker */}
      <footer className="px-8 py-3 border-t border-slate-800/80 bg-slate-900/90 flex items-center justify-between text-xs text-slate-300 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white font-black uppercase tracking-wider text-[10px] shrink-0">
            LIVE INFO
          </span>
          <span className="truncate font-medium">
            Kehadiran Siswa {siswaPct}% ({siswaHadir}/{totalSiswa}) • Guru Bertugas {guruPct}% ({guruHadir}/{totalGuru}) • Sesi KBM Aktif: {sesiAktif} Kelas • Eskalasi Terbuka: {escalations.length} Kasus
          </span>
        </div>
        <div className="flex items-center gap-2 text-slate-400 shrink-0 ml-4">
          <Clock className="w-3.5 h-3.5" />
          <span>{isPaused ? 'Mode Interaktif (Jeda)' : 'Auto-Carousel Aktif (20s)'}</span>
        </div>
      </footer>

      {/* Floating Interactive Control Dock */}
      <div
        className={cn(
          'fixed bottom-14 left-1/2 -translate-x-1/2 z-[110] flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-900/95 backdrop-blur-md border border-slate-700/80 shadow-2xl transition-all duration-300',
          showControls ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
        )}
      >
        <button
          type="button"
          onClick={() => setActiveSlide((prev) => (prev - 1 + SLIDES.length) % SLIDES.length)}
          className="p-2 rounded-xl hover:bg-slate-800 text-slate-200 cursor-pointer"
          title="Slide Sebelumnya"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setIsPaused((prev) => !prev)}
          className={cn(
            'px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors',
            isPaused
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
          )}
        >
          {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          <span>{isPaused ? 'Lanjutkan' : 'Jeda'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSlide((prev) => (prev + 1) % SLIDES.length)}
          className="p-2 rounded-xl hover:bg-slate-800 text-slate-200 cursor-pointer"
          title="Slide Berikutnya"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="h-5 w-px bg-slate-700 mx-1" />

        <button
          type="button"
          onClick={() => setIsPrivacyMode((prev) => !prev)}
          className={cn(
            'px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors',
            isPrivacyMode
              ? 'bg-amber-500 text-slate-950'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
          )}
          title="Sembunyikan nama siswa/kasus sensitif saat ada tamu"
        >
          {isPrivacyMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>Mode Tamu</span>
        </button>

        <button
          type="button"
          onClick={handleManualRefresh}
          className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          title="Segarkan Data Sekarang"
        >
          <RefreshCw className={cn('w-4 h-4', isRefreshing && 'animate-spin')} />
        </button>

        <button
          type="button"
          onClick={handleExitTv}
          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <MonitorOff className="w-3.5 h-3.5" />
          <span>Keluar TV</span>
        </button>
      </div>
    </div>
  );
});

KepsekTvModeLayout.displayName = 'KepsekTvModeLayout';
