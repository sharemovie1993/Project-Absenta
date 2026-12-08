import React from 'react';
import { Card } from '@/components/ui';
import type { ComplianceStats } from './complianceHelpers';

export type { ComplianceStats };

interface ComplianceStatsCardsProps {
  stats: ComplianceStats;
}

export const ComplianceStatsCards: React.FC<ComplianceStatsCardsProps> = React.memo(({ stats }) => {
  const staleAndNever = (stats.teacherStale7dCount ?? 0) + (stats.teacherNeverTouchedCount ?? 0);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3.5 w-full min-w-0 max-w-full">
      <Card className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-xs flex flex-col justify-between">
        <div>
          <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5 sm:mb-1 truncate">
            Sentuhan Guru (&lt;7 Hari)
          </span>
          <p className="text-base sm:text-xl font-black text-emerald-600 dark:text-emerald-400">
            {stats.teacherActiveTouch7dPct ?? stats.teacherLoginPct ?? 0}%
          </p>
        </div>
        <p className="text-[9px] sm:text-[10px] text-rose-500 dark:text-rose-400 font-semibold mt-1 truncate">
          {staleAndNever > 0 ? `${staleAndNever} Guru pasif ≥7h / belum sentuh` : `Dari ${stats.totalGuru} Guru`}
        </p>
      </Card>

      <Card className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-xs flex flex-col justify-between">
        <div>
          <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5 sm:mb-1 truncate">
            App Mobile &amp; WA Bot
          </span>
          <p className="text-base sm:text-xl font-black text-indigo-600 dark:text-indigo-400">
            {stats.teacherAppInstalledPct ?? 0}%
          </p>
        </div>
        <p className="text-[9px] sm:text-[10px] text-slate-400 mt-1 truncate">
          WA Bot Terhubung: {stats.teacherWaBotConnectedPct ?? 0}%
        </p>
      </Card>

      <Card className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-xs flex flex-col justify-between">
        <div>
          <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5 sm:mb-1 truncate">
            WA Guru Valid
          </span>
          <p className="text-base sm:text-xl font-black text-emerald-600 dark:text-emerald-400">
            {stats.teacherWaPct}%
          </p>
        </div>
        <p className="text-[9px] sm:text-[10px] text-slate-400 mt-1 truncate">
          RFID Guru: {stats.teacherRfidPct}% ({stats.totalGuru} Guru)
        </p>
      </Card>

      <Card className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-xs flex flex-col justify-between">
        <div>
          <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5 sm:mb-1 truncate">
            RFID Siswa
          </span>
          <p className="text-base sm:text-xl font-black text-blue-600 dark:text-blue-400">
            {stats.studentRfidPct}%
          </p>
        </div>
        <p className="text-[9px] sm:text-[10px] text-slate-400 mt-1 truncate">
          Dari {stats.totalSiswa.toLocaleString()} Siswa
        </p>
      </Card>

      <Card className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-xs flex flex-col justify-between col-span-2 sm:col-span-1">
        <div>
          <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5 sm:mb-1 truncate">
            WA Wali Siswa
          </span>
          <p className="text-base sm:text-xl font-black text-teal-600 dark:text-teal-400">
            {stats.studentWaPct}%
          </p>
        </div>
        <p className="text-[9px] sm:text-[10px] text-slate-400 mt-1 truncate">
          Terhubung Notif Presensi
        </p>
      </Card>
    </div>
  );
});

ComplianceStatsCards.displayName = 'ComplianceStatsCards';
