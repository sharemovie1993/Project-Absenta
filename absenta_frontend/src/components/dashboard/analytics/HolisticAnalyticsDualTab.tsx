import React, { useState, lazy, Suspense } from 'react';
import { Users, UserCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { HolisticScope } from '@/api/dashboard-holistic.api';

const StudentHolisticAnalyticsView = lazy(() =>
  import('./StudentHolisticAnalyticsView').then((m) => ({ default: m.StudentHolisticAnalyticsView }))
);
const TeacherHolisticAnalyticsView = lazy(() =>
  import('./TeacherHolisticAnalyticsView').then((m) => ({ default: m.TeacherHolisticAnalyticsView }))
);

export interface HolisticAnalyticsDualTabProps {
  defaultMode?: 'student' | 'teacher';
  defaultScope?: HolisticScope;
  fixedJurusanId?: string;
  publicView?: boolean;
}

export const HolisticAnalyticsDualTab: React.FC<HolisticAnalyticsDualTabProps> = React.memo(({
  defaultMode = 'student',
  defaultScope = '1M',
  fixedJurusanId,
  publicView = false,
}) => {
  const [mode, setMode] = useState<'student' | 'teacher'>(defaultMode);

  return (
    <div className="space-y-4 w-full min-w-0">
      <div className="flex items-center gap-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 w-fit shadow-2xs">
        <button
          type="button"
          onClick={() => setMode('student')}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer',
            mode === 'student'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          )}
        >
          <Users className="w-3.5 h-3.5" />
          Analitik Kondisi Siswa
        </button>
        <button
          type="button"
          onClick={() => setMode('teacher')}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer',
            mode === 'teacher'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          )}
        >
          <UserCheck className="w-3.5 h-3.5" />
          Analitik Kondisi Guru
        </button>
      </div>

      <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />}>
        {mode === 'student' ? (
          <StudentHolisticAnalyticsView defaultScope={defaultScope} fixedJurusanId={fixedJurusanId} publicView={publicView} />
        ) : (
          <TeacherHolisticAnalyticsView defaultScope={defaultScope} fixedJurusanId={fixedJurusanId} publicView={publicView} />
        )}
      </Suspense>
    </div>
  );
});

HolisticAnalyticsDualTab.displayName = 'HolisticAnalyticsDualTab';
