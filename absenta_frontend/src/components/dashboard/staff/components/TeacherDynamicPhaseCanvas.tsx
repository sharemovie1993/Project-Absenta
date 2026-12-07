import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Sparkles,
  Calendar,
  BookOpen,
  GraduationCap,
  Radio,
  FileText,
  Eye,
  Compass,
  HeartHandshake,
  CheckCircle2,
  Clock,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Laptop,
} from 'lucide-react';
import { attendanceStagingApi } from '@/api/attendance-staging.api';
import { useSchoolPhase } from '@/hooks/useSchoolPhase';
import { useCbtOperationMode, isCbtEventExpired } from '@/components/cbt/cbtModeHelper';
import { cn } from '@/lib/utils';

export interface TeacherDynamicPhaseCanvasProps {
  guruId?: string | null;
  guruNama?: string;
  unfilledJournalsCount?: number;
  remedialCount?: number;
  rejectedPerangkatCount?: number;
  pengawasCbtActiveCount?: number;
  isWaliKelas?: boolean;
  waliKelasNama?: string | null;
  onSelectSubtab: (subtab: string) => void;
  onOpenRekapFilter?: (kelasId: string, mapelId: string) => void;
}

interface PriorityCardItem {
  id: string;
  title: string;
  value: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  tone: 'indigo' | 'emerald' | 'amber' | 'rose' | 'violet' | 'sky';
  onClick: () => void;
}

const ICON_TONE_MAP: Record<PriorityCardItem['tone'], string> = {
  indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400',
  rose: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400',
  violet: 'bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400',
  sky: 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400',
};

export const TeacherDynamicPhaseCanvas: React.FC<TeacherDynamicPhaseCanvasProps> = React.memo(({
  guruId,
  unfilledJournalsCount = 0,
  remedialCount = 0,
  rejectedPerangkatCount = 0,
  pengawasCbtActiveCount = 0,
  isWaliKelas = false,
  waliKelasNama,
  onSelectSubtab,
  onOpenRekapFilter,
}) => {
  const navigate = useNavigate();
  const { phase } = useSchoolPhase();
  const { activeEvent, eventName } = useCbtOperationMode();
  const [showBackfillDetail, setShowBackfillDetail] = useState(false);

  const { data: progressRes, isLoading: loadingProgress } = useQuery({
    queryKey: ['kbm-backfill-progress', 'mine', guruId || ''],
    queryFn: () => attendanceStagingApi.getKbmBackfillProgress({ mine_only: true }),
    enabled: !!guruId,
    staleTime: 2 * 60 * 1000,
  });

  const myTeacherProgress = progressRes?.data?.teachers?.[0] || null;
  const myAssignments = myTeacherProgress?.assignments || [];
  const overallPct = myTeacherProgress?.progress_pct ?? null;
  const totalMissing = myTeacherProgress?.missing_sessions ?? 0;

  const phaseCode = phase?.primary_phase || 'NORMAL_KBM';
  const isCbtPhase = Boolean(activeEvent) && !isCbtEventExpired(activeEvent) && phaseCode !== 'LIBUR_RESMI';

  const canvasTitle = useMemo(() => {
    if (phaseCode === 'LIBUR_RESMI' || phaseCode === 'WEEKEND') return 'Administrasi Semester';
    if (phaseCode === 'PASCA_ASAS' || phaseCode === 'CLASSMEETING') return 'Prioritas Akhir Semester';
    if (isCbtPhase) return 'Prioritas Ujian CBT';
    if (phaseCode === 'PEKAN_P5') return 'Fokus Projek P5';
    if (phaseCode === 'RAMADHAN') return 'Agenda Ramadhan';
    return 'Prioritas Mengajar';
  }, [phaseCode, isCbtPhase]);

  const priorityCards: PriorityCardItem[] = useMemo(() => {
    const cards: PriorityCardItem[] = [];

    if (isCbtPhase) {
      cards.push({
        id: 'pengawas_cbt',
        title: 'Pengawas CBT',
        value: `${pengawasCbtActiveCount} Sesi`,
        icon: Eye,
        tone: pengawasCbtActiveCount > 0 ? 'emerald' : 'sky',
        onClick: () => onSelectSubtab('pengawas_cbt'),
      });
      cards.push({
        id: 'meja_cbt',
        title: 'Meja CBT',
        value: 'Siap',
        icon: Laptop,
        tone: 'violet',
        onClick: () => onSelectSubtab('cbt'),
      });
    }

    if (phaseCode === 'PASCA_ASAS' || phaseCode === 'CLASSMEETING' || phaseCode === 'LIBUR_RESMI' || phaseCode === 'WEEKEND') {
      cards.push({
        id: 'nilai_rapor',
        title: 'Buku Nilai & Rapor',
        value: 'Input Nilai',
        icon: GraduationCap,
        tone: 'indigo',
        onClick: () => onSelectSubtab('nilai'),
      });
    }

    if (phaseCode === 'PEKAN_P5') {
      cards.push({
        id: 'p5_review',
        title: 'Review Jurnal P5',
        value: 'Fasilitator',
        icon: Compass,
        tone: 'violet',
        onClick: () => navigate('/rapor/p5'),
      });
    }

    if (phaseCode === 'RAMADHAN' && isWaliKelas) {
      cards.push({
        id: 'kaih_ramadhan',
        title: `7 KAIH • ${waliKelasNama || 'Binaan'}`,
        value: 'Aktif',
        icon: HeartHandshake,
        tone: 'emerald',
        onClick: () => navigate('/dashboard?tab=walas'),
      });
    }

    if (phaseCode === 'NORMAL_KBM' || phaseCode === 'KBM_BLOK') {
      cards.push({
        id: 'jurnal_kosong',
        title: 'Jurnal Belum Diisi',
        value: `${unfilledJournalsCount} Sesi`,
        icon: unfilledJournalsCount > 0 ? AlertTriangle : CheckCircle2,
        tone: unfilledJournalsCount > 0 ? 'amber' : 'emerald',
        onClick: () => onSelectSubtab('rekap'),
      });
    }

    cards.push({
      id: 'remedial',
      title: 'Radar Remedial',
      value: `${remedialCount} Siswa`,
      icon: Radio,
      tone: remedialCount > 0 ? 'rose' : 'emerald',
      onClick: () => onSelectSubtab('remedial'),
    });

    if (rejectedPerangkatCount > 0) {
      cards.push({
        id: 'perangkat_ajar',
        title: 'Perangkat Ajar',
        value: `${rejectedPerangkatCount} Revisi`,
        icon: FileText,
        tone: 'rose',
        onClick: () => onSelectSubtab('perangkat'),
      });
    }

    return cards.slice(0, 4);
  }, [
    isCbtPhase,
    phaseCode,
    pengawasCbtActiveCount,
    isWaliKelas,
    waliKelasNama,
    unfilledJournalsCount,
    remedialCount,
    rejectedPerangkatCount,
    onSelectSubtab,
    navigate,
  ]);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-3">
      {/* Header 1-Baris Bersih */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Sparkles size={14} />
          </div>
          <h3 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 tracking-tight truncate">
            {canvasTitle}
          </h3>
        </div>

        <button
          type="button"
          onClick={() => onSelectSubtab('jadwal')}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors cursor-pointer shrink-0"
        >
          <Calendar size={12} />
          <span>Jadwal</span>
          <ChevronRight size={12} />
        </button>
      </div>

      {/* Grid Tile Netral Simetris */}
      <div
        className={cn(
          'grid grid-cols-2 gap-2',
          priorityCards.length >= 3 ? 'lg:grid-cols-4' : 'lg:grid-cols-2'
        )}
      >
        {priorityCards.map((card, idx) => {
          const Icon = card.icon;
          const isLastOdd = priorityCards.length % 2 === 1 && idx === priorityCards.length - 1;
          return (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              className={cn(
                'text-left rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/75 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800 px-3 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer',
                isLastOdd && 'col-span-2 lg:col-span-1'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', ICON_TONE_MAP[card.tone])}>
                  <Icon size={15} />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                    {card.title}
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
                    {card.value}
                  </div>
                </div>
              </div>
              <ChevronRight size={14} className="text-slate-400 shrink-0" />
            </button>
          );
        })}
      </div>

      {/* Progres Rekap Kehadiran Semester (Netral & Collapsible) */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/75 dark:bg-slate-800/50 p-3 space-y-2">
        <button
          type="button"
          onClick={() => setShowBackfillDetail((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={cn(
                'w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                totalMissing > 0
                  ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                  : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
              )}
            >
              {totalMissing > 0 ? <AlertTriangle size={14} /> : <BookOpen size={14} />}
            </div>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
              Rekap Kehadiran Semester
            </span>
            {overallPct !== null && (
              <span
                className={cn(
                  'text-xs font-extrabold shrink-0',
                  totalMissing === 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                )}
              >
                {overallPct}%
              </span>
            )}
          </div>

          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
            <span>Rincian ({myAssignments.length})</span>
            {showBackfillDetail ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </span>
        </button>

        {overallPct !== null && (
          <div className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700 overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                totalMissing === 0 ? 'bg-emerald-500' : 'bg-amber-500'
              )}
              style={{ width: `${Math.min(100, overallPct)}%` }}
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-500 dark:text-slate-400 truncate">
            {myTeacherProgress
              ? `${myTeacherProgress.filled_sessions}/${myTeacherProgress.expected_sessions} sesi • ${
                  totalMissing > 0 ? `Kurang ${totalMissing} sesi` : 'Lengkap'
                }`
              : 'Memuat progres sesi KBM...'}
          </span>
          <button
            type="button"
            onClick={() => onSelectSubtab('rekap')}
            className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer shrink-0 inline-flex items-center gap-0.5"
          >
            <span>Isi Rekap</span>
            <ChevronRight size={12} />
          </button>
        </div>

        {showBackfillDetail && (
          loadingProgress ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1 animate-pulse">
              <div className="h-16 rounded-xl bg-slate-200/70 dark:bg-slate-700/40" />
              <div className="h-16 rounded-xl bg-slate-200/70 dark:bg-slate-700/40" />
              <div className="h-16 rounded-xl bg-slate-200/70 dark:bg-slate-700/40" />
            </div>
          ) : myAssignments.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
              Belum ada penugasan jadwal KBM aktif pada semester ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
              {myAssignments.map((a) => {
                const isExempt = a.expected_sessions === 0;
                const isDone = isExempt || a.progress_pct >= 90;
                const barColor = isDone ? 'bg-emerald-500' : a.progress_pct > 0 ? 'bg-amber-500' : 'bg-rose-500';
                return (
                  <div
                    key={`${a.kelas_id}-${a.mapel_id}`}
                    onClick={() =>
                      onOpenRekapFilter
                        ? onOpenRekapFilter(a.kelas_id, a.mapel_id)
                        : onSelectSubtab('rekap')
                    }
                    className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-2.5 space-y-1.5 transition-all hover:shadow-xs cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {a.mapel_nama}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Kelas {a.kelas_nama}
                        </div>
                      </div>
                      <span
                        className={cn(
                          'text-xs font-extrabold shrink-0',
                          isDone ? 'text-emerald-600' : a.progress_pct > 0 ? 'text-amber-600' : 'text-rose-600'
                        )}
                      >
                        {isExempt ? 'PKL/Non-KBM' : `${a.progress_pct}%`}
                      </span>
                    </div>

                    <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700 overflow-hidden">
                      <div
                        className={cn('h-full rounded-full transition-all', barColor)}
                        style={{ width: `${Math.min(100, a.progress_pct)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={10} />
                        <span>
                          {isExempt ? 'Bebas KBM (PKL)' : `${a.filled_sessions}/${a.expected_sessions} sesi`}
                        </span>
                      </span>
                      {a.missing_sessions > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          Kurang {a.missing_sessions} sesi
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          {isExempt ? 'Ditangguhkan' : 'Lengkap'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    </div>
  );
});

TeacherDynamicPhaseCanvas.displayName = 'TeacherDynamicPhaseCanvas';
