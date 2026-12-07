import React from 'react';
import {
  Trophy,
  ChevronRight,
  GraduationCap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import type { LeaderboardGuruItem } from '@/api/attendanceGerbang.api';

interface TeacherLeaderboardWidgetProps {
  leaderboard?: LeaderboardGuruItem[];
  isLoading?: boolean;
  currentUserId?: string;
  currentGuruId?: string;
  currentUserName?: string;
  onOpenLeaderboard: () => void;
  onSwitchToNilaiBackfill?: () => void;
  className?: string;
}

export const TeacherLeaderboardWidget: React.FC<TeacherLeaderboardWidgetProps> = React.memo(({
  leaderboard = [],
  isLoading = false,
  currentUserId,
  currentGuruId,
  currentUserName,
  onOpenLeaderboard,
  onSwitchToNilaiBackfill,
  className
}) => {
  // Temukan posisi ranking guru yang sedang login
  const myIndex = leaderboard.findIndex((item) => {
    if (currentGuruId && item.id === currentGuruId) return true;
    if (currentUserId && item.id === currentUserId) return true;
    if (currentUserName && item.nama?.trim().toLowerCase() === currentUserName.trim().toLowerCase()) return true;
    return false;
  });

  const myData = myIndex !== -1 ? leaderboard[myIndex] : null;
  const myRank = myIndex !== -1 ? myIndex + 1 : null;
  const totalGuru = leaderboard.length;

  const topFive = leaderboard.slice(0, 5);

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
          <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Trophy size={14} />
          </div>
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate">
            Klasemen Pendidik
          </h3>
        </div>

        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="inline-flex items-center gap-0.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 shrink-0 cursor-pointer"
        >
          <span>Semua ({totalGuru})</span>
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Single Compact Mode Switcher */}
      {onSwitchToNilaiBackfill && (
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold">
          <button
            type="button"
            onClick={onSwitchToNilaiBackfill}
            className="px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          >
            <GraduationCap size={11} />
            <span>Nilai &amp; Backfill</span>
          </button>
          <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-700 text-amber-700 dark:text-amber-300 shadow-2xs flex items-center gap-1">
            <Trophy size={11} />
            <span>Poin KBM</span>
          </span>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800" />
          <div className="h-44 rounded-xl bg-slate-100 dark:bg-slate-800" />
        </div>
      ) : (
        <>
          {/* Slim 1-Row Personal Rank Strip */}
          <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/50 px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="px-2 py-0.5 rounded-lg bg-amber-500 text-white text-xs font-bold shrink-0">
                {myRank ? `#${myRank}` : '#-'}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 dark:text-white truncate">
                  Posisi Saya
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {myData
                    ? `${myData.hadir_count}/${myData.kbm_total || 0} sesi • Jurnal ${myData.jurnal_rate}%`
                    : 'Menghitung poin...'}
                </div>
              </div>
            </div>

            <span className="text-sm font-extrabold font-mono text-amber-700 dark:text-amber-300 shrink-0 tabular-nums">
              {myData?.points ?? 0} Pts
            </span>
          </div>

          {/* Unified Clean 5-Row Ranking List */}
          {topFive.length > 0 && (
            <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
              {topFive.map((item, idx) => {
                const rank = idx + 1;
                const isMe =
                  item.id === currentGuruId ||
                  item.id === currentUserId ||
                  (currentUserName && item.nama?.trim().toLowerCase() === currentUserName.trim().toLowerCase());
                return (
                  <div
                    key={item.id}
                    onClick={onOpenLeaderboard}
                    className={cn(
                      'px-3 py-2 flex items-center justify-between gap-2.5 cursor-pointer transition-colors',
                      isMe
                        ? 'bg-amber-50/60 dark:bg-amber-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 text-center text-xs font-bold text-slate-400 shrink-0">
                        {rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`}
                      </span>
                      <PersonPhoto
                        name={item.nama}
                        foto={(item as any).foto}
                        variant="circle"
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {item.nama}{' '}
                          {isMe && <span className="text-amber-600 dark:text-amber-400 font-bold">(Saya)</span>}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {item.hadir_count}/{item.kbm_total || 0} sesi • Jurnal {item.jurnal_rate}%
                        </div>
                      </div>
                    </div>

                    <span className="text-xs font-bold font-mono tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                      {item.points} Pts
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
});

TeacherLeaderboardWidget.displayName = 'TeacherLeaderboardWidget';
