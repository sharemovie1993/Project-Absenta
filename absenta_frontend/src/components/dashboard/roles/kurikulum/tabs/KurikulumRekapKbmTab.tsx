import React, { useState, lazy, Suspense } from 'react';
import { BarChart2, UserCheck } from 'lucide-react';
import { RekapKBMView } from '@/components/kurikulum/rekap-kbm/RekapKBMView';
import { cn } from '@/lib/utils';

const TeacherHolisticAnalyticsView = lazy(() =>
  import('@/components/dashboard/analytics/TeacherHolisticAnalyticsView').then((m) => ({
    default: m.TeacherHolisticAnalyticsView,
  }))
);

export interface KurikulumRekapKbmTabProps {
  tahunPelajaranId?: string;
  semesterId?: string;
}

export const KurikulumRekapKbmTab: React.FC<KurikulumRekapKbmTabProps> = ({
  tahunPelajaranId,
  semesterId,
}) => {
  const [subTab, setSubTab] = useState<'rekap' | 'analytics'>('rekap');

  return (
    <div className="w-full min-w-0 space-y-4">
      <div className="flex items-center gap-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 w-fit shadow-2xs">
        <button
          type="button"
          onClick={() => setSubTab('rekap')}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer',
            subTab === 'rekap'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          )}
        >
          <BarChart2 className="w-3.5 h-3.5" />
          Audit Realisasi JP &amp; Backfill
        </button>
        <button
          type="button"
          onClick={() => setSubTab('analytics')}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer',
            subTab === 'analytics'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          )}
        >
          <UserCheck className="w-3.5 h-3.5" />
          Analitik Kondisi Guru
        </button>
      </div>

      {subTab === 'rekap' ? (
        <RekapKBMView
          hideLayout={true}
          tahunPelajaranId={tahunPelajaranId}
          semesterId={semesterId}
        />
      ) : (
        <Suspense
          fallback={
            <div className="h-64 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
          }
        >
          <TeacherHolisticAnalyticsView defaultScope="1M" />
        </Suspense>
      )}
    </div>
  );
};

export default KurikulumRekapKbmTab;
