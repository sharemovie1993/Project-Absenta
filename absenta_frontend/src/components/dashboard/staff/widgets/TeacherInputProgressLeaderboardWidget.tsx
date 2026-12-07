import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  Layers,
  Search,
  Trophy,
} from 'lucide-react';
import { raporApi } from '@/api/rapor.api';
import {
  attendanceStagingApi,
  type KbmBackfillTeacherProgress,
} from '@/api/attendance-staging.api';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

type LeaderboardMode = 'combined' | 'nilai' | 'backfill';
type ModalStatusFilter = 'all' | 'complete' | 'partial' | 'empty';

interface MonitoringTeacherRow {
  guru_id: string;
  nama_guru: string;
  foto?: string | null;
  total_tugas: number;
  tuntas_tugas: number;
  total_siswa?: number;
  siswa_terisi?: number;
  percentage: number;
  status: 'completed' | 'partial' | 'empty' | 'no_task';
}

interface LeaderboardProgressEntry {
  guru_id: string;
  nama_guru: string;
  foto: string | null;
  has_nilai: boolean;
  nilai_pct: number;
  nilai_tuntas_rombel: number;
  nilai_total_rombel: number;
  nilai_siswa_terisi: number;
  nilai_total_siswa: number;
  has_backfill: boolean;
  backfill_pct: number;
  backfill_filled: number;
  backfill_expected: number;
  backfill_missing: number;
  backfill_last_filled_at: string | null;
  combined_pct: number;
}

export interface TeacherInputProgressLeaderboardWidgetProps {
  currentGuruId?: string | null;
  currentUserName?: string;
  onNavigateInputNilai?: () => void;
  onNavigateBackfill?: () => void;
  hideQuickCtas?: boolean;
  onSwitchToKbm?: () => void;
  className?: string;
}

const MODE_LABELS: Record<LeaderboardMode, string> = {
  combined: 'Gabungan',
  nilai: 'Nilai',
  backfill: 'Backfill',
};

const isBackfillTuntas = (pct: number) => pct >= 90;

export const TeacherInputProgressLeaderboardWidget: React.FC<TeacherInputProgressLeaderboardWidgetProps> = React.memo(({
  currentGuruId,
  currentUserName,
  onNavigateInputNilai,
  onNavigateBackfill,
  hideQuickCtas = false,
  onSwitchToKbm,
  className,
}) => {
  const [mode, setMode] = useState<LeaderboardMode>('combined');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ModalStatusFilter>('all');

  const { data: monitoringRes, isLoading: loadingNilai } = useQuery({
    queryKey: ['rapor-monitoring-guru-leaderboard', 'excl-nonkbm'],
    queryFn: () => raporApi.getMonitoringProgressGuru({ exclude_non_kbm: true }).catch(() => null),
    staleTime: 2 * 60 * 1000,
  });

  const { data: backfillRes, isLoading: loadingBackfill } = useQuery({
    queryKey: ['kbm-backfill-leaderboard'],
    queryFn: () => attendanceStagingApi.getKbmBackfillProgress({ leaderboard: true }).catch(() => null),
    staleTime: 2 * 60 * 1000,
  });

  const isLoading = loadingNilai && loadingBackfill;

  const monitoringData = (monitoringRes as any)?.data ?? monitoringRes;
  const backfillData = (backfillRes as any)?.data ?? backfillRes;

  const nilaiTeachers: MonitoringTeacherRow[] = Array.isArray(monitoringData?.teachers)
    ? monitoringData.teachers
    : [];
  const backfillTeachers: KbmBackfillTeacherProgress[] = Array.isArray(backfillData?.teachers)
    ? backfillData.teachers
    : [];

  // Gabungkan data Input Nilai & Backfill KBM per guru_id
  const mergedEntries = useMemo<LeaderboardProgressEntry[]>(() => {
    const map = new Map<string, LeaderboardProgressEntry>();

    nilaiTeachers.forEach((g) => {
      if (!g.guru_id) return;
      map.set(g.guru_id, {
        guru_id: g.guru_id,
        nama_guru: g.nama_guru,
        foto: g.foto || null,
        has_nilai: g.total_tugas > 0,
        nilai_pct: Number(g.percentage || 0),
        nilai_tuntas_rombel: g.tuntas_tugas || 0,
        nilai_total_rombel: g.total_tugas || 0,
        nilai_siswa_terisi: g.siswa_terisi || 0,
        nilai_total_siswa: g.total_siswa || 0,
        has_backfill: false,
        backfill_pct: 0,
        backfill_filled: 0,
        backfill_expected: 0,
        backfill_missing: 0,
        backfill_last_filled_at: null,
        combined_pct: Number(g.percentage || 0),
      });
    });

    backfillTeachers.forEach((b) => {
      if (!b.guru_id) return;
      const existing = map.get(b.guru_id);
      const hasBackfill = (b.expected_sessions ?? 0) > 0;
      const backfillPct = Number(b.progress_pct || 0);
      if (existing) {
        existing.has_backfill = hasBackfill;
        existing.backfill_pct = backfillPct;
        existing.backfill_filled = b.filled_sessions || 0;
        existing.backfill_expected = b.expected_sessions || 0;
        existing.backfill_missing = b.missing_sessions || 0;
        existing.backfill_last_filled_at = b.last_filled_at || null;
        if (!existing.foto && b.foto) existing.foto = b.foto;
        existing.combined_pct =
          existing.has_nilai && hasBackfill
            ? Number(((existing.nilai_pct + backfillPct) / 2).toFixed(1))
            : existing.has_nilai
            ? existing.nilai_pct
            : backfillPct;
      } else {
        map.set(b.guru_id, {
          guru_id: b.guru_id,
          nama_guru: b.nama_guru,
          foto: b.foto || null,
          has_nilai: false,
          nilai_pct: 0,
          nilai_tuntas_rombel: 0,
          nilai_total_rombel: 0,
          nilai_siswa_terisi: 0,
          nilai_total_siswa: 0,
          has_backfill: hasBackfill,
          backfill_pct: backfillPct,
          backfill_filled: b.filled_sessions || 0,
          backfill_expected: b.expected_sessions || 0,
          backfill_missing: b.missing_sessions || 0,
          backfill_last_filled_at: b.last_filled_at || null,
          combined_pct: backfillPct,
        });
      }
    });

    return Array.from(map.values());
  }, [nilaiTeachers, backfillTeachers]);

  const getActivePct = (entry: LeaderboardProgressEntry, activeMode: LeaderboardMode) => {
    if (activeMode === 'nilai') return entry.nilai_pct;
    if (activeMode === 'backfill') return entry.backfill_pct;
    return entry.combined_pct;
  };

  const isEntryComplete = (entry: LeaderboardProgressEntry, activeMode: LeaderboardMode) => {
    if (activeMode === 'nilai') return entry.has_nilai && entry.nilai_pct >= 100;
    if (activeMode === 'backfill') return entry.has_backfill && isBackfillTuntas(entry.backfill_pct);
    const nilaiOk = !entry.has_nilai || entry.nilai_pct >= 100;
    const backfillOk = !entry.has_backfill || isBackfillTuntas(entry.backfill_pct);
    return (entry.has_nilai || entry.has_backfill) && nilaiOk && backfillOk;
  };

  const rankedList = useMemo(() => {
    const filtered = mergedEntries.filter((e) => {
      if (mode === 'nilai') return e.has_nilai;
      if (mode === 'backfill') return e.has_backfill;
      return e.has_nilai || e.has_backfill;
    });

    return filtered.sort((a, b) => {
      if (mode === 'nilai') {
        if (b.nilai_pct !== a.nilai_pct) return b.nilai_pct - a.nilai_pct;
        if (b.nilai_tuntas_rombel !== a.nilai_tuntas_rombel) {
          return b.nilai_tuntas_rombel - a.nilai_tuntas_rombel;
        }
        if (b.nilai_siswa_terisi !== a.nilai_siswa_terisi) {
          return b.nilai_siswa_terisi - a.nilai_siswa_terisi;
        }
        return a.nama_guru.localeCompare(b.nama_guru);
      }

      if (mode === 'backfill') {
        if (b.backfill_pct !== a.backfill_pct) return b.backfill_pct - a.backfill_pct;
        if (b.backfill_filled !== a.backfill_filled) return b.backfill_filled - a.backfill_filled;
        const timeA = a.backfill_last_filled_at
          ? new Date(a.backfill_last_filled_at).getTime()
          : Number.MAX_SAFE_INTEGER;
        const timeB = b.backfill_last_filled_at
          ? new Date(b.backfill_last_filled_at).getTime()
          : Number.MAX_SAFE_INTEGER;
        if (timeA !== timeB) return timeA - timeB;
        return a.nama_guru.localeCompare(b.nama_guru);
      }

      if (b.combined_pct !== a.combined_pct) return b.combined_pct - a.combined_pct;
      const workB = b.nilai_tuntas_rombel + b.backfill_filled;
      const workA = a.nilai_tuntas_rombel + a.backfill_filled;
      if (workB !== workA) return workB - workA;
      return a.nama_guru.localeCompare(b.nama_guru);
    });
  }, [mergedEntries, mode]);

  const isMe = (entry: LeaderboardProgressEntry) => {
    if (currentGuruId && entry.guru_id === currentGuruId) return true;
    if (
      currentUserName &&
      entry.nama_guru?.trim().toLowerCase() === currentUserName.trim().toLowerCase()
    ) {
      return true;
    }
    return false;
  };

  const myIndex = rankedList.findIndex(isMe);
  const myEntry = myIndex >= 0 ? rankedList[myIndex] : null;
  const myRank = myIndex >= 0 ? myIndex + 1 : null;

  const completeCount = useMemo(
    () => rankedList.filter((e) => isEntryComplete(e, mode)).length,
    [rankedList, mode]
  );

  const schoolAvgPct = useMemo(() => {
    if (rankedList.length === 0) return 0;
    const sum = rankedList.reduce((acc, e) => acc + getActivePct(e, mode), 0);
    return Number((sum / rankedList.length).toFixed(1));
  }, [rankedList, mode]);

  const topFive = rankedList.slice(0, 5);

  const modalFilteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rankedList
      .map((entry, idx) => ({ entry, rank: idx + 1 }))
      .filter(({ entry }) => {
        if (q && !entry.nama_guru.toLowerCase().includes(q)) return false;
        const pct = getActivePct(entry, mode);
        const done = isEntryComplete(entry, mode);
        if (statusFilter === 'complete') return done;
        if (statusFilter === 'partial') return !done && pct > 0;
        if (statusFilter === 'empty') return pct <= 0;
        return true;
      });
  }, [rankedList, searchQuery, statusFilter, mode]);

  const getMetricSubtext = (entry: LeaderboardProgressEntry) => {
    if (mode === 'nilai') {
      return `${entry.nilai_tuntas_rombel}/${entry.nilai_total_rombel} rombel • ${entry.nilai_siswa_terisi}/${entry.nilai_total_siswa} siswa`;
    }
    if (mode === 'backfill') {
      return `${entry.backfill_filled}/${entry.backfill_expected} sesi KBM`;
    }
    const parts: string[] = [];
    if (entry.has_nilai) parts.push(`Nilai ${entry.nilai_pct}%`);
    if (entry.has_backfill) parts.push(`Backfill ${entry.backfill_pct}%`);
    return parts.join(' • ') || 'Belum ada penugasan';
  };

  const getProgressColor = (pct: number, complete: boolean) => {
    if (complete || pct >= 90) return 'bg-emerald-500';
    if (pct >= 50) return 'bg-indigo-500';
    if (pct > 0) return 'bg-amber-500';
    return 'bg-slate-300 dark:bg-slate-700';
  };

  const getRankBadge = (rank: number) => {
    if (rank === 1) return '🥇';
    if (rank === 2) return '🥈';
    if (rank === 3) return '🥉';
    return `#${rank}`;
  };

  const getStatusLabel = (entry: LeaderboardProgressEntry) => {
    const pct = getActivePct(entry, mode);
    if (isEntryComplete(entry, mode)) {
      return {
        text: 'Tuntas',
        cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
      };
    }
    if (pct >= 75) {
      return {
        text: 'Hampir Selesai',
        cls: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
      };
    }
    if (pct > 0) {
      return {
        text: 'Proses',
        cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
      };
    }
    return {
      text: 'Belum Mulai',
      cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    };
  };

  return (
    <div
      className={cn(
        'rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs p-3.5 sm:p-4 space-y-3',
        className
      )}
    >
      {/* 1-Row Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Trophy size={14} />
          </div>
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate">
            Klasemen Pendidik
          </h3>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center gap-0.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 shrink-0 cursor-pointer"
        >
          <span>Semua ({rankedList.length})</span>
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Single Compact Mode Strip */}
      <div className="inline-flex items-center gap-0.5 overflow-x-auto max-w-full p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold">
        {(['combined', 'nilai', 'backfill'] as LeaderboardMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={cn(
              'px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 shrink-0',
              mode === m
                ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            )}
          >
            {m === 'combined' && <Layers size={11} />}
            {m === 'nilai' && <GraduationCap size={11} />}
            {m === 'backfill' && <CalendarCheck2 size={11} />}
            <span>{MODE_LABELS[m]}</span>
          </button>
        ))}
        {onSwitchToKbm && (
          <button
            type="button"
            onClick={onSwitchToKbm}
            className="px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 shrink-0 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          >
            <Trophy size={11} />
            <span>Poin KBM</span>
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800" />
          <div className="h-44 rounded-xl bg-slate-100 dark:bg-slate-800" />
        </div>
      ) : rankedList.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700/80 py-6 px-4 text-center space-y-1">
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
            Belum ada data klasemen {MODE_LABELS[mode].toLowerCase()} saat ini
          </p>
          <p className="text-[11px] text-slate-400">
            Silakan pilih kategori lain atau periksa kembali jadwal KBM aktif semester ini.
          </p>
        </div>
      ) : (
        <>
          {/* Slim 1-Row Personal Rank Strip */}
          {myEntry && myRank && (
            <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-800/50 px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-xs font-bold shrink-0">
                  #{myRank}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800 dark:text-white truncate">
                    Posisi Saya
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {getMetricSubtext(myEntry)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-sm font-extrabold font-mono text-indigo-700 dark:text-indigo-300 tabular-nums">
                  {getActivePct(myEntry, mode)}%
                </span>

                {(isEntryComplete(myEntry, mode) || !hideQuickCtas) && (
                  <div className="flex items-center gap-1.5">
                    {isEntryComplete(myEntry, mode) ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                        <CheckCircle2 size={12} />
                        <span>Tuntas</span>
                      </span>
                    ) : (
                      <>
                        {mode !== 'backfill' && myEntry.has_nilai && myEntry.nilai_pct < 100 && onNavigateInputNilai && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={onNavigateInputNilai}
                            className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold gap-1 cursor-pointer"
                          >
                            <span>Input Nilai</span>
                            <ArrowRight size={11} />
                          </Button>
                        )}
                        {mode !== 'nilai' && myEntry.has_backfill && !isBackfillTuntas(myEntry.backfill_pct) && onNavigateBackfill && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={onNavigateBackfill}
                            className="h-7 px-2.5 rounded-lg border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 text-[11px] font-bold gap-1 cursor-pointer"
                          >
                            <span>Backfill</span>
                            <ArrowRight size={11} />
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Unified Clean 5-Row Ranking List */}
          {topFive.length > 0 && (
            <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
              {topFive.map((entry, idx) => {
                const rank = idx + 1;
                const me = isMe(entry);
                const pct = getActivePct(entry, mode);
                const done = isEntryComplete(entry, mode);
                return (
                  <div
                    key={entry.guru_id}
                    onClick={() => setIsModalOpen(true)}
                    className={cn(
                      'px-3 py-2 flex items-center justify-between gap-2.5 cursor-pointer transition-colors',
                      me
                        ? 'bg-indigo-50/50 dark:bg-indigo-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 text-center text-xs font-bold text-slate-400 shrink-0">
                        {getRankBadge(rank)}
                      </span>
                      <PersonPhoto name={entry.nama_guru} foto={entry.foto} variant="circle" size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {entry.nama_guru}{' '}
                          {me && <span className="text-indigo-600 dark:text-indigo-400 font-bold">(Saya)</span>}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {getMetricSubtext(entry)}
                        </div>
                      </div>
                    </div>

                    <span
                      className={cn(
                        'text-xs font-bold font-mono tabular-nums shrink-0',
                        done ? 'text-emerald-600 dark:text-emerald-400' : 'text-indigo-600 dark:text-indigo-400'
                      )}
                    >
                      {pct}%
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Full Leaderboard Modal */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title=""
          size="3xl"
          zIndex={70}
          className="p-0 overflow-hidden"
        >
          <div className="flex flex-col max-h-[85vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-3 shrink-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Trophy size={18} />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-slate-900 dark:text-white">
                      Klasemen Ketuntasan Guru ({MODE_LABELS[mode]})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {completeCount} dari {rankedList.length} guru tuntas • Rata-rata sekolah {schoolAvgPct}%
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-[11px] font-bold self-start sm:self-auto">
                  {(['combined', 'nilai', 'backfill'] as LeaderboardMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg transition-all cursor-pointer',
                        mode === m
                          ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400'
                      )}
                    >
                      {MODE_LABELS[m]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="relative flex-1">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Cari nama guru..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
                <div className="flex items-center gap-1 flex-wrap text-[11px] font-bold">
                  {(
                    [
                      ['all', 'Semua'],
                      ['complete', 'Tuntas'],
                      ['partial', 'Proses'],
                      ['empty', 'Belum Mulai'],
                    ] as Array<[ModalStatusFilter, string]>
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setStatusFilter(val)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg border transition-colors cursor-pointer',
                        statusFilter === val
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      )}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-2 flex-1">
              {modalFilteredList.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 italic">
                  Tidak ada data guru yang sesuai filter.
                </div>
              ) : (
                modalFilteredList.map(({ entry, rank }) => {
                  const me = isMe(entry);
                  const pct = getActivePct(entry, mode);
                  const done = isEntryComplete(entry, mode);
                  const statusInfo = getStatusLabel(entry);

                  return (
                    <div
                      key={entry.guru_id}
                      className={cn(
                        'p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors',
                        me
                          ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700'
                          : 'bg-white dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-7 text-center font-black text-xs text-slate-500 shrink-0">
                          {getRankBadge(rank)}
                        </div>
                        <PersonPhoto name={entry.nama_guru} foto={entry.foto} variant="circle" size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {entry.nama_guru}
                            </span>
                            {me && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-black">
                                SAYA
                              </span>
                            )}
                            <span className={cn('px-1.5 py-0.5 rounded-full text-[9px] font-bold', statusInfo.cls)}>
                              {statusInfo.text}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap">
                            {entry.has_nilai && (
                              <span>
                                Nilai Rapor: <strong>{entry.nilai_pct}%</strong> ({entry.nilai_tuntas_rombel}/
                                {entry.nilai_total_rombel} rombel)
                              </span>
                            )}
                            {entry.has_nilai && entry.has_backfill && <span>•</span>}
                            {entry.has_backfill && (
                              <span>
                                Backfill KBM: <strong>{entry.backfill_pct}%</strong> ({entry.backfill_filled}/
                                {entry.backfill_expected} sesi)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 sm:w-44 shrink-0">
                        <div className="flex-1 bg-slate-200/80 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                          <div
                            className={cn('h-full rounded-full', getProgressColor(pct, done))}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                        <span
                          className={cn(
                            'text-xs font-black font-mono w-12 text-right',
                            done ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'
                          )}
                        >
                          {pct}%
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex justify-end shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsModalOpen(false)}
                className="text-xs font-bold cursor-pointer"
              >
                Tutup
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
});

TeacherInputProgressLeaderboardWidget.displayName = 'TeacherInputProgressLeaderboardWidget';
