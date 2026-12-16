import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Layers,
  MonitorOff,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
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
import { dashboardHolisticApi } from '@/api/dashboard-holistic.api';
import { GlobalSchoolPhaseBanner } from '@/components/dashboard/shared/kbm/GlobalSchoolPhaseBanner';
import type {
  ConflictResult,
  PerangkatRecentItem,
  SupervisiRecentItem,
} from '@/components/kurikulum/dashboard/DashboardComponents';

const MonitoringKbmWidget = lazy(() =>
  import('@/components/dashboard/shared/MonitoringKbmWidget').then((m) => ({
    default: m.MonitoringKbmWidget,
  }))
);

export interface KurikulumTvModeLayoutProps {
  tpTahun: string;
  semNama: string;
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
  supPct: number;
  recentSup: SupervisiRecentItem[];
  onRefresh?: () => Promise<void> | void;
}

const SLIDE_DURATION_MS = 20_000;

const SLIDES = [
  { id: 'live_kbm', title: 'Live KBM & Kehadiran Kelas', subtitle: 'Monitoring Pembelajaran Berjalan & Jam Pelajaran' },
  { id: 'perangkat_supervisi', title: 'Perangkat Ajar & Supervisi', subtitle: 'Kepatuhan Modul Ajar, Review & Progres Supervisi' },
  { id: 'jadwal_beban', title: 'Kesehatan Jadwal & Beban JP', subtitle: 'Deteksi Bentrok Jadwal & Distribusi Jam Mengajar' },
  { id: 'agenda_akademik', title: 'Agenda Akademik & Kesiapan Semester', subtitle: 'Kalender Akademik, Piket & Operasional Pembelajaran' },
] as const;

function asStr(val: unknown, fallback = '-'): string {
  return typeof val === 'string' && val.trim().length > 0 ? val : fallback;
}

export const KurikulumTvModeLayout: React.FC<KurikulumTvModeLayoutProps> = React.memo(({
  tpTahun,
  semNama,
  totalGuru,
  totalKelas,
  totalMapel,
  totalJpMinggu,
  distribusi,
  teachersLoad,
  conflicts,
  perangkatStats,
  recentPerangkat,
  supPct,
  recentSup,
  onRefresh,
}) => {
  const { isTvMode, setTvMode } = useTvStore();

  const [activeSlide, setActiveSlide] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(true);
  const [now, setNow] = useState<Date>(() => new Date());
  const [progress, setProgress] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const { data: operasionalRes, refetch: refetchOperasional } = useQuery({
    queryKey: ['kurikulum-tv-operasional'],
    queryFn: () => dashboardHolisticApi.getOperasional(),
    enabled: isTvMode,
    refetchInterval: 120_000,
  });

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
      const pct = Math.min(100, (elapsed / SLIDE_DURATION_MS) * 100);
      setProgress(pct);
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
        refetchOperasional(),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  }, [onRefresh, refetchOperasional]);

  if (!isTvMode) return null;

  const currentSlideMeta = SLIDES[activeSlide] || SLIDES[0];
  const operasionalData = (operasionalRes?.data || operasionalRes || {}) as Record<string, unknown>;
  const agendaList = Array.isArray(operasionalData.agenda)
    ? (operasionalData.agenda as Array<Record<string, unknown>>)
    : [];
  const piketList = Array.isArray(operasionalData.piket)
    ? (operasionalData.piket as Array<Record<string, unknown>>)
    : [];

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950 text-slate-100 flex flex-col overflow-hidden select-none font-sans">
      {/* Slim Top Progress Bar */}
      <div className="h-1 w-full bg-slate-900 shrink-0">
        <div
          className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 transition-all duration-200"
          style={{ width: isPaused ? '100%' : `${progress}%` }}
        />
      </div>

      {/* Header */}
      <header className="px-8 py-4 border-b border-slate-800/80 bg-slate-950/90 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-600/30 shrink-0">
            <BookOpen className="w-6 h-6 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-widest bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Kurikulum Operations TV
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-800 text-slate-300">
                {tpTahun ? `TP ${tpTahun}` : 'Tahun Aktif'} • {semNama}
              </span>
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
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                )}
              >
                {idx + 1}. {s.title.split(' ')[0]}
              </button>
            ))}
          </div>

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

      {/* Main Content */}
      <main className="flex-1 p-6 md:p-8 overflow-y-auto">
        {/* SLIDE 1: LIVE KBM & KEHADIRAN KELAS */}
        {activeSlide === 0 && (
          <div className="h-full flex flex-col gap-5">
            <GlobalSchoolPhaseBanner />

            <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 shrink-0">
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-400 uppercase">Guru Aktif</span>
                  <div className="text-4xl font-black text-white mt-1">{totalGuru}</div>
                </div>
                <Users className="w-8 h-8 text-emerald-400" />
              </div>
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-400 uppercase">Total Rombel</span>
                  <div className="text-4xl font-black text-white mt-1">{totalKelas}</div>
                </div>
                <Layers className="w-8 h-8 text-cyan-400" />
              </div>
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-400 uppercase">Mata Pelajaran</span>
                  <div className="text-4xl font-black text-white mt-1">{totalMapel}</div>
                </div>
                <BookOpen className="w-8 h-8 text-indigo-400" />
              </div>
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-400 uppercase">Total JP / Minggu</span>
                  <div className="text-4xl font-black text-white mt-1">{totalJpMinggu}</div>
                </div>
                <Clock className="w-8 h-8 text-amber-400" />
              </div>
            </div>

            <div className="flex-1 rounded-3xl bg-white dark:bg-slate-900 border border-slate-800 p-5 overflow-y-auto text-slate-900 dark:text-slate-100">
              <Suspense fallback={<div className="h-64 animate-pulse bg-slate-800 rounded-2xl" />}>
                <MonitoringKbmWidget isExecutive={false} defaultTeacherFilter="ALL" readOnly={true} />
              </Suspense>
            </div>
          </div>
        )}

        {/* SLIDE 2: PERANGKAT AJAR & SUPERVISI AKADEMIK */}
        {activeSlide === 1 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-full">
            <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 flex flex-col">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-xl font-black text-white flex items-center gap-2">
                  <FileText className="w-6 h-6 text-emerald-400" />
                  Kepatuhan Perangkat Ajar
                </h2>
                <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-sm font-black">
                  {perangkatStats.pctCompleteness}% Lengkap
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 mb-6">
                <div className="p-4 rounded-2xl bg-emerald-950/50 border border-emerald-800/40">
                  <div className="text-xs text-emerald-300 font-bold">Disetujui</div>
                  <div className="text-3xl font-black text-white mt-1">{perangkatStats.approved}</div>
                </div>
                <div className="p-4 rounded-2xl bg-amber-950/50 border border-amber-800/40">
                  <div className="text-xs text-amber-300 font-bold">Menunggu Review</div>
                  <div className="text-3xl font-black text-white mt-1">{perangkatStats.pending}</div>
                </div>
                <div className="p-4 rounded-2xl bg-rose-950/50 border border-rose-800/40">
                  <div className="text-xs text-rose-300 font-bold">Perlu Revisi</div>
                  <div className="text-3xl font-black text-white mt-1">{perangkatStats.rejected}</div>
                </div>
              </div>

              <div className="text-xs font-bold uppercase text-slate-400 mb-3">Pengajuan Perangkat Terbaru</div>
              <div className="space-y-2.5 flex-1 overflow-y-auto">
                {recentPerangkat.slice(0, 6)?.map((item, idx) => (
                  <div
                    key={item.id || String(idx)}
                    className="p-3.5 rounded-2xl bg-slate-800/70 border border-slate-700/50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{item.judul || 'Perangkat Ajar'}</div>
                      <div className="text-xs text-slate-400 truncate">
                        {item.guruName || 'Guru'} • {item.mapel || '-'}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-slate-900 text-xs font-bold text-slate-200 shrink-0">
                      {item.status || 'PENDING'}
                    </span>
                  </div>
                ))}
                {recentPerangkat.length === 0 && (
                  <div className="text-sm text-slate-400 py-8 text-center">Belum ada antrean perangkat ajar.</div>
                )}
              </div>
            </div>

            <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 flex flex-col">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-xl font-black text-white flex items-center gap-2">
                  <Award className="w-6 h-6 text-cyan-400" />
                  Progres Supervisi Akademik
                </h2>
                <span className="px-3 py-1 rounded-full bg-cyan-500/20 text-cyan-300 text-sm font-black">
                  {supPct}% Tersupervisi
                </span>
              </div>

              <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden mb-6">
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 to-emerald-500 rounded-full transition-all"
                  style={{ width: `${Math.min(100, supPct)}%` }}
                />
              </div>

              <div className="text-xs font-bold uppercase text-slate-400 mb-3">Catatan Supervisi Terbaru</div>
              <div className="space-y-2.5 flex-1 overflow-y-auto">
                {recentSup.slice(0, 6)?.map((s, idx) => (
                  <div
                    key={s.id || String(idx)}
                    className="p-3.5 rounded-2xl bg-slate-800/70 border border-slate-700/50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{s.guruName || 'Guru'}</div>
                      <div className="text-xs text-slate-400 truncate">{s.mapel || s.kelas || 'Observasi Kelas'}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-cyan-500/20 text-cyan-300 text-xs font-bold shrink-0">
                      {s.status || 'TERJADWAL'}
                    </span>
                  </div>
                ))}
                {recentSup.length === 0 && (
                  <div className="text-sm text-slate-400 py-8 text-center">Belum ada jadwal supervisi terbaru.</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SLIDE 3: KESEHATAN JADWAL & BEBAN MENGAJAR */}
        {activeSlide === 2 && (
          <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6 h-full">
            <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-white">Distribusi Jam Pelajaran (JP)</h2>
                <span className="text-xs text-slate-400">Total {totalJpMinggu} JP/Minggu</span>
              </div>
              <div className="flex-1 min-h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={distribusi}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} />
                    <RechartsTooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px' }}
                    />
                    <Bar dataKey="jp" name="Total JP" fill="#10b981" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="flex flex-col gap-6">
              <div
                className={cn(
                  'rounded-3xl border p-6',
                  conflicts.length > 0
                    ? 'bg-rose-950/50 border-rose-700/50'
                    : 'bg-emerald-950/50 border-emerald-700/50'
                )}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {conflicts.length > 0 ? (
                      <AlertTriangle className="w-7 h-7 text-rose-400" />
                    ) : (
                      <ShieldCheck className="w-7 h-7 text-emerald-400" />
                    )}
                    <div>
                      <h3 className="text-lg font-black text-white">Deteksi Bentrok Jadwal</h3>
                      <p className="text-xs text-slate-300">
                        {conflicts.length > 0
                          ? `${conflicts.length} potensi bentrok perlu penyesuaian`
                          : 'Seluruh slot jadwal bebas konflik'}
                      </p>
                    </div>
                  </div>
                  <div className="text-4xl font-black text-white">{conflicts.length}</div>
                </div>
              </div>

              <div className="flex-1 rounded-3xl bg-slate-900/90 border border-slate-800 p-6 flex flex-col">
                <h3 className="text-base font-bold text-white mb-4">Beban Mengajar Guru (JP Tertinggi)</h3>
                <div className="space-y-2.5 flex-1 overflow-y-auto">
                  {teachersLoad.slice(0, 6)?.map((t, i) => (
                    <div
                      key={t.id || String(i)}
                      className="flex items-center justify-between p-3 rounded-2xl bg-slate-800/70 border border-slate-700/50"
                    >
                      <span className="text-sm font-bold text-white truncate">{t.nama}</span>
                      <span className="px-2.5 py-1 rounded-xl bg-indigo-500/20 text-indigo-300 text-xs font-black shrink-0">
                        {t.jp} JP
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SLIDE 4: AGENDA AKADEMIK & PIKET */}
        {activeSlide === 3 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-full">
            <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 flex flex-col">
              <h2 className="text-xl font-black text-white flex items-center gap-2 mb-5">
                <Calendar className="w-6 h-6 text-indigo-400" />
                Agenda Kalender Akademik Terdekat
              </h2>
              <div className="space-y-3 flex-1 overflow-y-auto">
                {agendaList.slice(0, 6)?.map((ag, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">
                        {asStr(ag.judul || ag.title || ag.nama_kegiatan, 'Agenda Akademik')}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 truncate">
                        {asStr(ag.kategori || ag.keterangan, 'Kalender Sekolah')}
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-xl bg-indigo-500/20 text-indigo-300 text-xs font-bold shrink-0">
                      {asStr(ag.tanggal || ag.waktu, 'Terjadwal')}
                    </span>
                  </div>
                ))}
                {agendaList.length === 0 && (
                  <div className="text-sm text-slate-400 py-8 text-center">
                    Tidak ada agenda khusus tercatat dalam kalender dekat ini.
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-6 flex flex-col">
              <h2 className="text-xl font-black text-white flex items-center gap-2 mb-5">
                <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                Petugas Piket & Kesiapan Semester
              </h2>
              <div className="space-y-3 flex-1 overflow-y-auto">
                {piketList.slice(0, 6)?.map((p, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/50 flex items-center justify-between"
                  >
                    <span className="text-sm font-bold text-white">
                      {asStr(p.nama_guru || p.nama || p.full_name, 'Guru Piket')}
                    </span>
                    <span className="px-2.5 py-1 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                      {asStr(p.hari || p.shift, 'Bertugas')}
                    </span>
                  </div>
                ))}
                {piketList.length === 0 && (
                  <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/50 text-sm text-slate-300">
                    Seluruh operasional kurikulum semester <strong>{semNama}</strong> ({tpTahun || 'Aktif'}) berjalan normal: {totalKelas} rombel, {totalGuru} guru, dan {perangkatStats.uniqueApprovedTeachersCount} guru sudah memiliki perangkat ajar disetujui.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Ticker */}
      <footer className="px-8 py-3 border-t border-slate-800/80 bg-slate-900/90 flex items-center justify-between text-xs text-slate-300 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white font-black uppercase tracking-wider text-[10px] shrink-0">
            KURIKULUM LIVE
          </span>
          <span className="truncate font-medium">
            {totalKelas} Rombel • {totalGuru} Guru • {totalJpMinggu} JP/Minggu • Perangkat Ajar {perangkatStats.pctCompleteness}% (Pending: {perangkatStats.pending}) • Supervisi {supPct}% • Bentrok Jadwal: {conflicts.length}
          </span>
        </div>
        <div className="flex items-center gap-2 text-slate-400 shrink-0 ml-4">
          <Clock className="w-3.5 h-3.5" />
          <span>{isPaused ? 'Mode Interaktif (Jeda)' : 'Auto-Carousel Aktif (20s)'}</span>
        </div>
      </footer>

      {/* Floating Controls */}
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

KurikulumTvModeLayout.displayName = 'KurikulumTvModeLayout';
