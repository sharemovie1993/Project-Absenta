import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Sparkles,
  CalendarCheck2,
  Award,
  GraduationCap,
  TrendingUp,
  TrendingDown,
  Minus,
  CheckCircle2,
  Lightbulb,
  HeartHandshake,
  ChevronRight,
  RefreshCw,
  AlertTriangle,
  Briefcase,
} from 'lucide-react';
import {
  getStudentHolisticSummary,
  type ParentHolisticScope,
  type ParentHolisticRecommendation,
} from '@/api/parent.api';
import { cn } from '@/lib/utils';

interface ParentHolisticSummaryCardProps {
  siswaId: string;
  studentName?: string;
  onNavigateTab?: (tabId: string) => void;
}

function DeltaPill({ delta }: { delta: number | null }) {
  if (delta === null) return null;
  if (delta === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-400">
        <Minus size={11} />
        <span>0%</span>
      </span>
    );
  }
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
        <TrendingUp size={11} />
        <span>+{delta}%</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-rose-600 dark:text-rose-400">
      <TrendingDown size={11} />
      <span>{delta}%</span>
    </span>
  );
}

export const ParentHolisticSummaryCard: React.FC<ParentHolisticSummaryCardProps> = ({
  siswaId,
  studentName,
  onNavigateTab,
}) => {
  const [scope, setScope] = useState<ParentHolisticScope>('1M');

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['parent-holistic-summary', siswaId, scope],
    queryFn: () => getStudentHolisticSummary(siswaId, scope),
    enabled: Boolean(siswaId),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    placeholderData: (prev) => prev,
  });

  if (isLoading && !data) {
    return (
      <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4 animate-pulse">
        <div className="flex items-center justify-between gap-3">
          <div className="h-5 w-52 rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-8 w-36 rounded-xl bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
          ))}
        </div>
        <div className="h-16 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
      </div>
    );
  }

  if (isError && !data) {
    return (
      <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <AlertTriangle size={18} />
          </div>
          <div>
            <p className="text-xs font-black text-slate-800 dark:text-slate-100">
              Ringkasan Holistik Belum Dapat Dimuat
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Silakan muat ulang untuk melihat rangkuman perkembangan anak.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-extrabold cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw size={12} className={cn(isFetching && 'animate-spin')} />
          <span>Coba Lagi</span>
        </button>
      </div>
    );
  }

  if (!data) return null;

  const badgeClass =
    data.overall_tone === 'POSITIVE'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      : data.overall_tone === 'ATTENTION'
      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
      : 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';

  const { kehadiran, karakter, pembelajaran } = data;

  const renderRecommendationIcon = (tone: ParentHolisticRecommendation['tone']) => {
    if (tone === 'positive') {
      return <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />;
    }
    if (tone === 'attention') {
      return <HeartHandshake size={15} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />;
    }
    return <Lightbulb size={15} className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />;
  };

  return (
    <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
      {/* Header + Scope Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800/80">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Sparkles size={18} />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight">
                Ringkasan Holistik {studentName || 'Anak'}
              </h3>
              <span
                className={cn(
                  'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border',
                  badgeClass
                )}
              >
                {data.overall_badge}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Gambaran terpadu kehadiran, karakter, dan pembelajaran • {data.period_label}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 self-start sm:self-auto shrink-0">
          {([
            { key: '1M' as const, label: '1 Bulan' },
            { key: '1S' as const, label: '1 Semester' },
          ]).map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setScope(opt.key)}
              className={cn(
                'px-3 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer',
                scope === opt.key
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3 Pillars Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Pilar 1: Kehadiran & Ketepatan */}
        <button
          type="button"
          onClick={() => onNavigateTab?.('kehadiran')}
          className="group text-left p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-800 transition-all cursor-pointer space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
              <CalendarCheck2 size={14} className="text-emerald-600 dark:text-emerald-400" />
              <span>Kehadiran ({kehadiran.sumber === 'KBM' ? 'KBM' : 'Gerbang'})</span>
            </span>
            <DeltaPill delta={kehadiran.delta_pct} />
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-black font-mono text-slate-900 dark:text-white">
              {kehadiran.persentase !== null ? `${kehadiran.persentase}%` : 'Belum ada'}
            </span>
            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-md">
              {kehadiran.status_label}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">
              Hadir {kehadiran.hadir} • Terlambat {kehadiran.terlambat} • Alpa {kehadiran.alpa}
            </span>
            <ChevronRight
              size={13}
              className="text-slate-400 group-hover:text-emerald-600 transition-colors shrink-0"
            />
          </div>
        </button>

        {/* Pilar 2: Karakter & Prestasi */}
        <button
          type="button"
          onClick={() => onNavigateTab?.('catatan')}
          className="group text-left p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-800 transition-all cursor-pointer space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
              <Award size={14} className="text-indigo-600 dark:text-indigo-400" />
              <span>Karakter &amp; Prestasi</span>
            </span>
            {karakter.kaih_hari_terisi > 0 && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                KAIH {karakter.kaih_hari_terisi} hr
              </span>
            )}
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <span
              className={cn(
                'text-xl font-black font-mono',
                karakter.saldo_poin >= 0
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {karakter.saldo_poin > 0 ? `+${karakter.saldo_poin}` : karakter.saldo_poin} Poin
            </span>
            <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 px-2 py-0.5 rounded-md">
              {karakter.status_label}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">
              Prestasi +{karakter.poin_prestasi} • Pelanggaran -{karakter.poin_pelanggaran}
            </span>
            <ChevronRight
              size={13}
              className="text-slate-400 group-hover:text-indigo-600 transition-colors shrink-0"
            />
          </div>
        </button>

        {/* Pilar 3: Pembelajaran & Akademik */}
        <button
          type="button"
          onClick={() => {
            if (pembelajaran.rapor_status === 'PUBLISHED') {
              onNavigateTab?.('rapor');
            }
          }}
          className={cn(
            'group text-left p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 transition-all space-y-2',
            pembelajaran.rapor_status === 'PUBLISHED'
              ? 'hover:border-sky-300 dark:hover:border-sky-800 cursor-pointer'
              : 'cursor-default'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
              {pembelajaran.pkl_aktif ? (
                <Briefcase size={14} className="text-sky-600 dark:text-sky-400" />
              ) : (
                <GraduationCap size={14} className="text-sky-600 dark:text-sky-400" />
              )}
              <span>Pembelajaran &amp; Rapor</span>
            </span>
            {pembelajaran.rapor_status === 'PUBLISHED' && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                Rapor Terbit
              </span>
            )}
          </div>

          {pembelajaran.rapor_status === 'PUBLISHED' && pembelajaran.rapor_avg_nilai !== null ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xl font-black font-mono text-sky-600 dark:text-sky-400">
                  {pembelajaran.rapor_avg_nilai}
                </span>
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  Rata-rata e-Rapor
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="truncate">
                  {pembelajaran.tugas_total > 0
                    ? `Tugas Classroom ${pembelajaran.tugas_selesai}/${pembelajaran.tugas_total}`
                    : pembelajaran.rapor_periode_label || 'Semester Aktif'}
                </span>
                <ChevronRight
                  size={13}
                  className="text-slate-400 group-hover:text-sky-600 transition-colors shrink-0"
                />
              </div>
            </>
          ) : pembelajaran.pkl_aktif ? (
            <>
              <div className="text-sm font-black text-slate-900 dark:text-white truncate pt-0.5">
                PKL Aktif
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {pembelajaran.pkl_mitra || 'Mitra Industri'}
              </p>
            </>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xl font-black font-mono text-slate-900 dark:text-white">
                  {pembelajaran.tugas_pct !== null
                    ? `${pembelajaran.tugas_pct}%`
                    : `${pembelajaran.tugas_selesai}/${pembelajaran.tugas_total}`}
                </span>
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  Ketuntasan Tugas
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {pembelajaran.tugas_total > 0
                  ? `${pembelajaran.tugas_selesai} dari ${pembelajaran.tugas_total} tugas selesai`
                  : pembelajaran.rapor_status === 'HELD'
                  ? 'e-Rapor memerlukan konsultasi wali kelas'
                  : 'Belum ada tugas Classroom aktif'}
              </p>
            </>
          )}
        </button>
      </div>

      {/* Saran Pendampingan (Empatik & Konstruktif) */}
      <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-100/90 dark:border-indigo-900/40 space-y-2.5">
        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-relaxed">
          {data.overall_summary}
        </p>

        <div className="space-y-2">
          {data.recommendations.map((rec, idx) => (
            <div
              key={idx}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-300"
            >
              <div className="flex items-start gap-2 min-w-0">
                {renderRecommendationIcon(rec.tone)}
                <span className="leading-relaxed">{rec.text}</span>
              </div>
              {rec.action_tab && rec.action_label && onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab(rec.action_tab!)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-300 font-bold text-[10px] hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  <span>{rec.action_label}</span>
                  <ChevronRight size={11} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
