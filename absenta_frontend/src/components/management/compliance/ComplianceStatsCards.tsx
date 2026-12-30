import React from 'react';
import { cn } from '@/lib/utils';
import type { ComplianceStats } from './complianceHelpers';

export type { ComplianceStats };

export interface ComplianceMetricClickTarget {
  tab: 'GURU' | 'SISWA';
  issue?: string;
  status?: 'ALL' | 'ACTIVE' | 'PASSIVE' | 'DORMANT';
}

interface ComplianceStatsCardsProps {
  stats: ComplianceStats;
  activeTab?: 'GURU' | 'SISWA' | 'TREND' | 'SOSIALISASI';
  activeIssue?: string;
  onSelectMetric?: (target: ComplianceMetricClickTarget) => void;
}

/**
 * Shopee-Grade High-Density 1-Card Flat Bento Strip (Pilar 1, 3, 5):
 * - Satu kontainer kartu ramping dengan hairline dividers (eliminasi box-in-box gemuk)
 * - Tipografi Capitalize alami (bebas uppercase abuse yang terpotong)
 * - Klikable untuk langsung menyaring tabel kendala terkait
 */
export const ComplianceStatsCards: React.FC<ComplianceStatsCardsProps> = React.memo(
  ({ stats, activeTab, activeIssue, onSelectMetric }) => {
    const staleAndNever = (stats.teacherStale7dCount ?? 0) + (stats.teacherNeverTouchedCount ?? 0);

    const cells: Array<{
      id: string;
      label: string;
      value: string;
      sub: string;
      valueClass: string;
      subClass: string;
      target: ComplianceMetricClickTarget;
      isSelected?: boolean;
      colSpanMobile?: boolean;
    }> = [
      {
        id: 'teacher-touch',
        label: 'Sentuhan Guru (<7h)',
        value: `${stats.teacherActiveTouch7dPct ?? stats.teacherLoginPct ?? 0}%`,
        sub: staleAndNever > 0 ? `${staleAndNever} guru pasif ≥7h` : `Dari ${stats.totalGuru} guru`,
        valueClass: 'text-emerald-600 dark:text-emerald-400',
        subClass: staleAndNever > 0 ? 'text-rose-500 dark:text-rose-400 font-semibold' : 'text-slate-400',
        target: { tab: 'GURU', status: 'DORMANT', issue: 'ALL' },
      },
      {
        id: 'teacher-app',
        label: 'App Mobile & WA Bot',
        value: `${stats.teacherAppInstalledPct ?? 0}%`,
        sub: `WA Bot aktif: ${stats.teacherWaBotConnectedPct ?? 0}%`,
        valueClass: 'text-indigo-600 dark:text-indigo-400',
        subClass: 'text-slate-400',
        target: { tab: 'GURU', status: 'ALL', issue: 'ALL' },
      },
      {
        id: 'teacher-wa',
        label: 'WA Guru Valid',
        value: `${stats.teacherWaPct}%`,
        sub: `RFID Guru: ${stats.teacherRfidPct}% (${stats.totalGuru})`,
        valueClass: 'text-emerald-600 dark:text-emerald-400',
        subClass: 'text-slate-400',
        target: { tab: 'GURU', status: 'ALL', issue: 'NO_WA' },
        isSelected: activeTab === 'GURU' && activeIssue === 'NO_WA',
      },
      {
        id: 'student-rfid',
        label: 'RFID Siswa',
        value: `${stats.studentRfidPct}%`,
        sub: `Dari ${stats.totalSiswa.toLocaleString('id-ID')} siswa`,
        valueClass: 'text-blue-600 dark:text-blue-400',
        subClass: 'text-slate-400',
        target: { tab: 'SISWA', status: 'ALL', issue: 'NO_RFID' },
        isSelected: activeTab === 'SISWA' && activeIssue === 'NO_RFID',
      },
      {
        id: 'student-wa',
        label: 'WA Wali Siswa',
        value: `${stats.studentWaPct}%`,
        sub: 'Terhubung notif presensi',
        valueClass: 'text-teal-600 dark:text-teal-400',
        subClass: 'text-slate-400',
        target: { tab: 'SISWA', status: 'ALL', issue: 'NO_WA' },
        isSelected: activeTab === 'SISWA' && activeIssue === 'NO_WA',
        colSpanMobile: true,
      },
    ];

    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden w-full min-w-0">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800/80">
          {cells?.map((cell) => (
            <button
              key={cell.id}
              type="button"
              onClick={() => onSelectMetric?.(cell.target)}
              title={`Klik untuk menyaring data ${cell.label}`}
              className={cn(
                'px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/50 cursor-pointer flex flex-col justify-center min-w-0',
                cell.colSpanMobile && 'col-span-2 sm:col-span-1',
                cell.isSelected && 'bg-indigo-50/60 dark:bg-indigo-950/30 ring-1 ring-inset ring-indigo-200 dark:ring-indigo-800/60'
              )}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {cell.label}
                </span>
                <span className={cn('text-base sm:text-lg font-extrabold tabular-nums leading-none shrink-0', cell.valueClass)}>
                  {cell.value}
                </span>
              </div>
              <p className={cn('text-[10px] mt-1 truncate leading-tight', cell.subClass)}>
                {cell.sub}
              </p>
            </button>
          ))}
        </div>
      </div>
    );
  }
);

ComplianceStatsCards.displayName = 'ComplianceStatsCards';
