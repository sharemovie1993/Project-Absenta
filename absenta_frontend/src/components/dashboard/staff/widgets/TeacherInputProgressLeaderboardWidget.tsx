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
  nilai_fair_score: number;
  nilai_tuntas_rombel: number;
  nilai_total_rombel: number;
  nilai_siswa_terisi: number;
  nilai_total_siswa: number;
  has_backfill: boolean;
  backfill_pct: number;
  backfill_fair_score: number;
  backfill_filled: number;
  backfill_expected: number;
  backfill_missing: number;
  backfill_last_filled_at: string | null;
  combined_pct: number;
  combined_fair_score: number;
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
  nilai: 'Input Nilai',
  backfill: 'Input Backfill',
};

const isBackfillTuntas = (pct: number) => pct >= 90;

function computePositiveMedian(values: number[]): number {
  const positives = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (positives.length === 0) return 0;
  const mid = Math.floor(positives.length / 2);
  if (positives.length % 2 === 1) return positives[mid];
  return (positives[mid - 1] + positives[mid]) / 2;
}

function sortEntriesByMode(
  entries: LeaderboardProgressEntry[],
  targetMode: LeaderboardMode
): LeaderboardProgressEntry[] {
  const filtered = entries.filter((e) => {
    if (targetMode === 'nilai') return e.has_nilai;
    if (targetMode === 'backfill') return e.has_backfill;
    return e.has_nilai || e.has_backfill;
  });

  return [...filtered].sort((a, b) => {
    if (targetMode === 'nilai') {
      if (b.nilai_fair_score !== a.nilai_fair_score) return b.nilai_fair_score - a.nilai_fair_score;
      if (b.nilai_pct !== a.nilai_pct) return b.nilai_pct - a.nilai_pct;
      if (b.nilai_siswa_terisi !== a.nilai_siswa_terisi) {
        return b.nilai_siswa_terisi - a.nilai_siswa_terisi;
      }
      if (b.nilai_tuntas_rombel !== a.nilai_tuntas_rombel) {
        return b.nilai_tuntas_rombel - a.nilai_tuntas_rombel;
      }
      return a.nama_guru.localeCompare(b.nama_guru, 'id');
    }

    if (targetMode === 'backfill') {
      if (b.backfill_fair_score !== a.backfill_fair_score) {
        return b.backfill_fair_score - a.backfill_fair_score;
      }
      if (b.backfill_pct !== a.backfill_pct) return b.backfill_pct - a.backfill_pct;
      if (b.backfill_filled !== a.backfill_filled) return b.backfill_filled - a.backfill_filled;
      const timeA = a.backfill_last_filled_at
        ? new Date(a.backfill_last_filled_at).getTime()
        : Number.MAX_SAFE_INTEGER;
      const timeB = b.backfill_last_filled_at
        ? new Date(b.backfill_last_filled_at).getTime()
        : Number.MAX_SAFE_INTEGER;
      if (timeA !== timeB) return timeA - timeB;
      return a.nama_guru.localeCompare(b.nama_guru, 'id');
    }

    if (b.combined_fair_score !== a.combined_fair_score) {
      return b.combined_fair_score - a.combined_fair_score;
    }
    if (b.combined_pct !== a.combined_pct) return b.combined_pct - a.combined_pct;
    const workB = b.nilai_siswa_terisi + b.backfill_filled;
    const workA = a.nilai_siswa_terisi + a.backfill_filled;
    if (workB !== workA) return workB - workA;
    return a.nama_guru.localeCompare(b.nama_guru, 'id');
  });
}

export const TeacherInputProgressLeaderboardWidget: React.FC<TeacherInputProgressLeaderboardWidgetProps> = React.memo(({
  currentGuruId,
  currentUserName,
  onNavigateInputNilai,
  onNavigateBackfill,
  hideQuickCtas = false,
  onSwitchToKbm,
  className,
}) => {
  const [modalMode, setModalMode] = useState<LeaderboardMode>('nilai');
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
        nilai_fair_score: 0,
        nilai_tuntas_rombel: g.tuntas_tugas || 0,
        nilai_total_rombel: g.total_tugas || 0,
        nilai_siswa_terisi: g.siswa_terisi || 0,
        nilai_total_siswa: g.total_siswa || 0,
        has_backfill: false,
        backfill_pct: 0,
        backfill_fair_score: 0,
        backfill_filled: 0,
        backfill_expected: 0,
        backfill_missing: 0,
        backfill_last_filled_at: null,
        combined_pct: Number(g.percentage || 0),
        combined_fair_score: 0,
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
          nilai_fair_score: 0,
          nilai_tuntas_rombel: 0,
          nilai_total_rombel: 0,
          nilai_siswa_terisi: 0,
          nilai_total_siswa: 0,
          has_backfill: hasBackfill,
          backfill_pct: backfillPct,
          backfill_fair_score: 0,
          backfill_filled: b.filled_sessions || 0,
          backfill_expected: b.expected_sessions || 0,
          backfill_missing: b.missing_sessions || 0,
          backfill_last_filled_at: b.last_filled_at || null,
          combined_pct: backfillPct,
          combined_fair_score: 0,
        });
      }
    });

    const entries = Array.from(map.values());

    // Confidence-Adjusted / Weighted Effort Score (Skor Adil Berbobot Beban)
    const nilaiPriorM = Math.max(
      36,
      Math.round(
        computePositiveMedian(
          entries
            .filter((e) => e.has_nilai && e.nilai_total_siswa > 0)
            .map((e) => e.nilai_total_siswa)
        )
      )
    );
    const backfillPriorM = Math.max(
      12,
      Math.round(
        computePositiveMedian(
          entries
            .filter((e) => e.has_backfill && e.backfill_expected > 0)
            .map((e) => e.backfill_expected)
        )
      )
    );

    entries.forEach((entry) => {
      entry.nilai_fair_score =
        entry.has_nilai && entry.nilai_total_siswa > 0
          ? Number(
              ((entry.nilai_siswa_terisi / (entry.nilai_total_siswa + nilaiPriorM)) * 100).toFixed(1)
            )
          : 0;
      entry.backfill_fair_score =
        entry.has_backfill && entry.backfill_expected > 0
          ? Number(
              ((entry.backfill_filled / (entry.backfill_expected + backfillPriorM)) * 100).toFixed(1)
            )
          : 0;
      entry.combined_fair_score =
        entry.has_nilai && entry.has_backfill
          ? Number(((entry.nilai_fair_score + entry.backfill_fair_score) / 2).toFixed(1))
          : entry.has_nilai
          ? entry.nilai_fair_score
          : entry.backfill_fair_score;
    });

    return entries;
  }, [nilaiTeachers, backfillTeachers]);

  const getActivePct = (entry: LeaderboardProgressEntry, activeMode: LeaderboardMode) => {
    if (activeMode === 'nilai') return entry.nilai_pct;
    if (activeMode === 'backfill') return entry.backfill_pct;
    return entry.combined_pct;
  };

  const getActiveFairScore = (entry: LeaderboardProgressEntry, activeMode: LeaderboardMode) => {
    if (activeMode === 'nilai') return entry.nilai_fair_score;
    if (activeMode === 'backfill') return entry.backfill_fair_score;
    return entry.combined_fair_score;
  };

  const isEntryComplete = (entry: LeaderboardProgressEntry, activeMode: LeaderboardMode) => {
    if (activeMode === 'nilai') return entry.has_nilai && entry.nilai_pct >= 100;
    if (activeMode === 'backfill') return entry.has_backfill && isBackfillTuntas(entry.backfill_pct);
    const nilaiOk = !entry.has_nilai || entry.nilai_pct >= 100;
    const backfillOk = !entry.has_backfill || isBackfillTuntas(entry.backfill_pct);
    return (entry.has_nilai || entry.has_backfill) && nilaiOk && backfillOk;
  };

  const nilaiRankedList = useMemo(
    () => sortEntriesByMode(mergedEntries, 'nilai'),
    [mergedEntries]
  );

  const backfillRankedList = useMemo(
    () => sortEntriesByMode(mergedEntries, 'backfill'),
    [mergedEntries]
  );

  const modalRankedList = useMemo(
    () => sortEntriesByMode(mergedEntries, modalMode),
    [mergedEntries, modalMode]
  );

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

  const openModalForMode = (targetMode: LeaderboardMode) => {
    setModalMode(targetMode);
    setStatusFilter('all');
    setSearchQuery('');
    setIsModalOpen(true);
  };

  const modalCompleteCount = useMemo(
    () => modalRankedList.filter((e) => isEntryComplete(e, modalMode)).length,
    [modalRankedList, modalMode]
  );

  const modalAvgPct = useMemo(() => {
    if (modalRankedList.length === 0) return 0;
    const sum = modalRankedList.reduce((acc, e) => acc + getActivePct(e, modalMode), 0);
    return Number((sum / modalRankedList.length).toFixed(1));
  }, [modalRankedList, modalMode]);

  const modalFilteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return modalRankedList
      .map((entry, idx) => ({ entry, rank: idx + 1 }))
      .filter(({ entry }) => {
        if (q && !entry.nama_guru.toLowerCase().includes(q)) return false;
        const pct = getActivePct(entry, modalMode);
        const done = isEntryComplete(entry, modalMode);
        if (statusFilter === 'complete') return done;
        if (statusFilter === 'partial') return !done && pct > 0;
        if (statusFilter === 'empty') return pct <= 0;
        return true;
      });
  }, [modalRankedList, searchQuery, statusFilter, modalMode]);

  const getMetricSubtext = (entry: LeaderboardProgressEntry, targetMode: LeaderboardMode) => {
    if (targetMode === 'nilai') {
      return `${entry.nilai_tuntas_rombel}/${entry.nilai_total_rombel} rombel • ${entry.nilai_siswa_terisi}/${entry.nilai_total_siswa} siswa`;
    }
    if (targetMode === 'backfill') {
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

  const getStatusLabel = (entry: LeaderboardProgressEntry, targetMode: LeaderboardMode) => {
    const pct = getActivePct(entry, targetMode);
    if (isEntryComplete(entry, targetMode)) {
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

  const renderCategoryBlock = ({
    blockMode,
    title,
    icon: BlockIcon,
    accent,
    list,
    onNavigateAction,
    actionLabel,
  }: {
    blockMode: 'nilai' | 'backfill';
    title: string;
    icon: React.FC<{ size?: number; className?: string }>;
    accent: 'indigo' | 'emerald';
    list: LeaderboardProgressEntry[];
    onNavigateAction?: () => void;
    actionLabel: string;
  }) => {
    const blockCompleteCount = list.filter((e) => isEntryComplete(e, blockMode)).length;
    const blockAvgPct =
      list.length > 0
        ? Number((list.reduce((acc, e) => acc + getActivePct(e, blockMode), 0) / list.length).toFixed(1))
        : 0;
    const blockMyIdx = list.findIndex(isMe);
    const blockMyEntry = blockMyIdx >= 0 ? list[blockMyIdx] : null;
    const blockMyRank = blockMyIdx >= 0 ? blockMyIdx + 1 : null;
    const blockTopFive = list.slice(0, 5);

    const isEmerald = accent === 'emerald';
    const iconBoxCls = isEmerald
      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
      : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400';
    const linkCls = isEmerald
      ? 'text-emerald-600 dark:text-emerald-400 hover:text-emerald-700'
      : 'text-indigo-600 dark:text-indigo-400 hover:text-indigo-700';
    const stripCls = isEmerald
      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/60 dark:border-emerald-800/50'
      : 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200/60 dark:border-indigo-800/50';
    const rankPillCls = isEmerald ? 'bg-emerald-600 text-white' : 'bg-indigo-600 text-white';
    const myPctCls = isEmerald
      ? 'text-emerald-700 dark:text-emerald-300'
      : 'text-indigo-700 dark:text-indigo-300';
    const ctaBtnCls = isEmerald
      ? 'h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold gap-1 cursor-pointer'
      : 'h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold gap-1 cursor-pointer';

    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs p-3.5 sm:p-4 space-y-3 flex flex-col">
        {/* Header Blok */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', iconBoxCls)}>
              <BlockIcon size={14} />
            </div>
            <div className="min-w-0">
              <h4 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-[13px] truncate">
                {title}
              </h4>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                {blockCompleteCount}/{list.length} tuntas &bull; Rata-rata {blockAvgPct}%
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openModalForMode(blockMode)}
            className={cn('inline-flex items-center gap-0.5 text-xs font-semibold shrink-0 cursor-pointer', linkCls)}
          >
            <span>Semua ({list.length})</span>
            <ChevronRight size={14} />
          </button>
        </div>

        {isLoading ? (
          <div className="space-y-2 animate-pulse">
            <div className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800" />
            <div className="h-40 rounded-xl bg-slate-100 dark:bg-slate-800" />
          </div>
        ) : list.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700/80 py-6 px-4 text-center space-y-1 flex-1 flex flex-col items-center justify-center">
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Belum ada data {title.toLowerCase()} saat ini
            </p>
            <p className="text-[11px] text-slate-400">
              Pastikan jadwal KBM semester aktif sudah tersedia.
            </p>
          </div>
        ) : (
          <>
            {/* Personal Rank Strip */}
            {blockMyEntry && blockMyRank && (
              <div className={cn('rounded-xl border px-3 py-2 flex items-center justify-between gap-2', stripCls)}>
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className={cn('px-2 py-0.5 rounded-lg text-xs font-bold shrink-0', rankPillCls)}>
                    #{blockMyRank}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-white truncate">
                      Posisi Saya
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                      {getMetricSubtext(blockMyEntry, blockMode)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right leading-tight">
                    <div className={cn('text-xs sm:text-sm font-extrabold font-mono tabular-nums', myPctCls)}>
                      {getActiveFairScore(blockMyEntry, blockMode)} pts
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {getActivePct(blockMyEntry, blockMode)}% tuntas
                    </div>
                  </div>

                  {(isEntryComplete(blockMyEntry, blockMode) || !hideQuickCtas) && (
                    <div className="flex items-center gap-1.5">
                      {isEntryComplete(blockMyEntry, blockMode) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                          <CheckCircle2 size={12} />
                          <span>Tuntas</span>
                        </span>
                      ) : (
                        onNavigateAction && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={onNavigateAction}
                            className={ctaBtnCls}
                          >
                            <span>{actionLabel}</span>
                            <ArrowRight size={11} />
                          </Button>
                        )
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Top 5 Rows */}
            <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
              {blockTopFive.map((entry, idx) => {
                const rank = idx + 1;
                const me = isMe(entry);
                const pct = getActivePct(entry, blockMode);
                const fairScore = getActiveFairScore(entry, blockMode);
                const done = isEntryComplete(entry, blockMode);
                return (
                  <div
                    key={`${blockMode}-${entry.guru_id}`}
                    onClick={() => openModalForMode(blockMode)}
                    className={cn(
                      'px-3 py-2 flex items-center justify-between gap-2.5 cursor-pointer transition-colors',
                      me
                        ? isEmerald
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/30'
                          : 'bg-indigo-50/50 dark:bg-indigo-950/30'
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
                          {me && (
                            <span className={cn('font-bold', isEmerald ? 'text-emerald-600 dark:text-emerald-400' : 'text-indigo-600 dark:text-indigo-400')}>
                              (Saya)
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {getMetricSubtext(entry, blockMode)}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 leading-tight">
                      <div
                        className={cn(
                          'text-xs font-bold font-mono tabular-nums',
                          done
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : isEmerald
                            ? 'text-teal-600 dark:text-teal-400'
                            : 'text-indigo-600 dark:text-indigo-400'
                        )}
                      >
                        {fairScore} pts
                      </div>
                      <div className="text-[10px] text-slate-400 font-medium tabular-nums">
                        {pct}%
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div className={cn('space-y-3', className)}>
      {/* Header Utama Klasemen Pendidik */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Trophy size={14} />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate">
              Klasemen Pendidik
            </h3>
            <p
              className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate"
              title="Peringkat dihitung berdasarkan Skor Adil Berbobot Beban = Terisi / (Total Beban + Median Sekolah) × 100 agar seimbang antara guru beban ringan dan beban berat."
            >
              2 Blok Kategori &bull; Peringkat Skor Adil Berbobot Beban (progres &times; volume)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openModalForMode('combined')}
            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer flex items-center gap-1"
          >
            <Layers size={11} />
            <span>Gabungan ({mergedEntries.length})</span>
          </button>

          {onSwitchToKbm && (
            <button
              type="button"
              onClick={onSwitchToKbm}
              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 border border-amber-200/80 dark:border-amber-800/60 text-[11px] font-bold text-amber-700 dark:text-amber-300 transition-colors cursor-pointer flex items-center gap-1"
            >
              <Trophy size={11} />
              <span>Poin KBM</span>
            </button>
          )}
        </div>
      </div>

      {/* Grid 2 Blok Kategori Berdampingan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {renderCategoryBlock({
          blockMode: 'nilai',
          title: 'Blok 1 • Input Nilai',
          icon: GraduationCap,
          accent: 'indigo',
          list: nilaiRankedList,
          onNavigateAction: onNavigateInputNilai,
          actionLabel: 'Input Nilai',
        })}

        {renderCategoryBlock({
          blockMode: 'backfill',
          title: 'Blok 2 • Input Backfill KBM',
          icon: CalendarCheck2,
          accent: 'emerald',
          list: backfillRankedList,
          onNavigateAction: onNavigateBackfill,
          actionLabel: 'Backfill',
        })}
      </div>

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
                      Klasemen Ketuntasan Guru ({MODE_LABELS[modalMode]})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {modalCompleteCount} dari {modalRankedList.length} guru tuntas &bull; Rata-rata sekolah {modalAvgPct}%
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-[11px] font-bold self-start sm:self-auto">
                  {(['nilai', 'backfill', 'combined'] as LeaderboardMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setModalMode(m)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg transition-all cursor-pointer',
                        modalMode === m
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
                  const pct = getActivePct(entry, modalMode);
                  const fairScore = getActiveFairScore(entry, modalMode);
                  const done = isEntryComplete(entry, modalMode);
                  const statusInfo = getStatusLabel(entry, modalMode);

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

                      <div className="flex items-center gap-2.5 sm:w-52 shrink-0">
                        <div className="flex-1 bg-slate-200/80 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                          <div
                            className={cn('h-full rounded-full', getProgressColor(pct, done))}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                        <div className="text-right w-20 shrink-0 leading-tight">
                          <div
                            className={cn(
                              'text-xs font-black font-mono tabular-nums',
                              done ? 'text-emerald-600 dark:text-emerald-400' : 'text-indigo-600 dark:text-indigo-400'
                            )}
                          >
                            {fairScore} pts
                          </div>
                          <div className="text-[10px] font-semibold text-slate-400 tabular-nums">
                            {pct}%
                          </div>
                        </div>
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
