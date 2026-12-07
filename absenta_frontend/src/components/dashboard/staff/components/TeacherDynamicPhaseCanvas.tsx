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
  BarChart2,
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
  subtitle: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  tone: 'indigo' | 'emerald' | 'amber' | 'rose' | 'violet' | 'sky';
  ctaLabel: string;
  onClick: () => void;
}

const TONE_MAP = {
  indigo: {
    box: 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200/80 dark:border-indigo-800/60',
    icon: 'bg-indigo-600 text-white',
    val: 'text-indigo-700 dark:text-indigo-300',
  },
  emerald: {
    box: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-800/60',
    icon: 'bg-emerald-600 text-white',
    val: 'text-emerald-700 dark:text-emerald-300',
  },
  amber: {
    box: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-800/60',
    icon: 'bg-amber-500 text-white',
    val: 'text-amber-700 dark:text-amber-300',
  },
  rose: {
    box: 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/60',
    icon: 'bg-rose-600 text-white',
    val: 'text-rose-700 dark:text-rose-300',
  },
  violet: {
    box: 'bg-violet-50/70 dark:bg-violet-950/30 border-violet-200/80 dark:border-violet-800/60',
    icon: 'bg-violet-600 text-white',
    val: 'text-violet-700 dark:text-violet-300',
  },
  sky: {
    box: 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-800/60',
    icon: 'bg-sky-600 text-white',
    val: 'text-sky-700 dark:text-sky-300',
  },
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

  const canvasMeta = useMemo(() => {
    if (phaseCode === 'LIBUR_RESMI' || phaseCode === 'WEEKEND') {
      return {
        title: 'Kesiapan Administrasi Pribadi (Mode Libur)',
        subtitle:
          'Tidak ada tuntutan KBM hari ini. Berikut ringkasan progres administrasi mengajar & penilaian semester Anda.',
        badge: phaseCode === 'LIBUR_RESMI' ? 'Libur Resmi' : 'Akhir Pekan',
      };
    }
    if (phaseCode === 'PASCA_ASAS' || phaseCode === 'CLASSMEETING') {
      return {
        title: 'Checklist Kesiapan Nilai & Akhir Semester',
        subtitle:
          'Fokus utama saat ini: tuntaskan input nilai rapor, remedial siswa, dan kelengkapan rekap KBM 1 semester.',
        badge: 'Fokus Akhir Semester',
      };
    }
    if (isCbtPhase) {
      return {
        title: `Pusat Tugas Ujian • ${eventName || 'Asesmen CBT'}`,
        subtitle:
          'Pantau jadwal mengawas CBT, koreksi jawaban esai siswa, dan kesiapan penilaian kelas ampuan Anda.',
        badge: 'Fase Ujian CBT',
      };
    }
    if (phaseCode === 'PEKAN_P5') {
      return {
        title: 'Ruang Kerja Fasilitator Pekan Projek P5',
        subtitle:
          'KBM reguler dijeda sementara. Fokuskan pendampingan serta verifikasi jurnal projek siswa.',
        badge: 'Pekan P5',
      };
    }
    if (phaseCode === 'RAMADHAN') {
      return {
        title: 'Agenda Pembinaan & Amaliah Ramadhan',
        subtitle:
          'Pantau perkembangan karakter 7 KAIH siswa binaan serta kelengkapan administrasi kelas Anda.',
        badge: 'Fase Ramadhan',
      };
    }
    return {
      title: 'Radar Kelengkapan Mengajar & Kelas Ampuan',
      subtitle:
        'Ringkasan dinamis progres jurnal, kelengkapan sesi KBM 1 semester, perangkat ajar, dan siswa remedial.',
      badge: 'Operasional KBM',
    };
  }, [phaseCode, isCbtPhase, eventName]);

  const priorityCards: PriorityCardItem[] = useMemo(() => {
    const cards: PriorityCardItem[] = [];

    if (isCbtPhase) {
      cards.push({
        id: 'pengawas_cbt',
        title: 'Jadwal Mengawas CBT',
        value: `${pengawasCbtActiveCount} Sesi`,
        subtitle: pengawasCbtActiveCount > 0 ? 'Sesi pengawasan aktif menunggu' : 'Tidak ada jadwal mengawas aktif',
        icon: Eye,
        tone: pengawasCbtActiveCount > 0 ? 'emerald' : 'sky',
        ctaLabel: 'Buka Ruang Pengawas',
        onClick: () => onSelectSubtab('pengawas_cbt'),
      });
      cards.push({
        id: 'meja_cbt',
        title: 'Meja CBT & Koreksi Esai',
        value: 'Siap',
        subtitle: 'Cek hasil ujian & nilai esai siswa',
        icon: Laptop,
        tone: 'violet',
        ctaLabel: 'Buka Meja CBT',
        onClick: () => onSelectSubtab('cbt'),
      });
    }

    if (phaseCode === 'PASCA_ASAS' || phaseCode === 'CLASSMEETING' || phaseCode === 'LIBUR_RESMI' || phaseCode === 'WEEKEND') {
      cards.push({
        id: 'nilai_rapor',
        title: 'Buku Nilai & Rapor',
        value: 'Input Nilai',
        subtitle: 'Pastikan seluruh nilai sumatif & rapor terisi',
        icon: GraduationCap,
        tone: 'indigo',
        ctaLabel: 'Buka Buku Nilai',
        onClick: () => onSelectSubtab('nilai'),
      });
    }

    if (phaseCode === 'PEKAN_P5') {
      cards.push({
        id: 'p5_review',
        title: 'Review Jurnal P5',
        value: 'Fasilitator',
        subtitle: 'Verifikasi jurnal harian & asesmen P5 siswa',
        icon: Compass,
        tone: 'violet',
        ctaLabel: 'Buka Ruang P5',
        onClick: () => navigate('/rapor/p5'),
      });
    }

    if (phaseCode === 'RAMADHAN' && isWaliKelas) {
      cards.push({
        id: 'kaih_ramadhan',
        title: `7 KAIH • ${waliKelasNama || 'Kelas Binaan'}`,
        value: 'Aktif',
        subtitle: 'Pantau pengisian jurnal kebiasaan Ramadhan siswa',
        icon: HeartHandshake,
        tone: 'emerald',
        ctaLabel: 'Buka Dashboard Walas',
        onClick: () => navigate('/dashboard?tab=walas'),
      });
    }

    if (phaseCode === 'NORMAL_KBM' || phaseCode === 'KBM_BLOK') {
      cards.push({
        id: 'jurnal_kosong',
        title: 'Jurnal KBM Belum Diisi',
        value: `${unfilledJournalsCount} Sesi`,
        subtitle: unfilledJournalsCount > 0 ? 'Segera lengkapi catatan materi & presensi' : 'Semua jurnal sudah lengkap',
        icon: unfilledJournalsCount > 0 ? AlertTriangle : CheckCircle2,
        tone: unfilledJournalsCount > 0 ? 'amber' : 'emerald',
        ctaLabel: 'Buka Rekap Jurnal',
        onClick: () => onSelectSubtab('rekap'),
      });
    }

    cards.push({
      id: 'remedial',
      title: 'Radar Remedial Siswa',
      value: `${remedialCount} Siswa`,
      subtitle: remedialCount > 0 ? 'Siswa perlu tindak lanjut remedial nilai' : 'Tidak ada antrean remedial',
      icon: Radio,
      tone: remedialCount > 0 ? 'rose' : 'emerald',
      ctaLabel: 'Cek Remedial',
      onClick: () => onSelectSubtab('remedial'),
    });

    cards.push({
      id: 'backfill_kbm',
      title: 'Kelengkapan KBM 1 Semester',
      value: overallPct !== null ? `${overallPct}%` : '—',
      subtitle:
        totalMissing > 0
          ? `Kurang ${totalMissing} pertemuan (${myAssignments.length} kelas-mapel)`
          : `${myAssignments.length} kelas-mapel terpantau rapi`,
      icon: BarChart2,
      tone: overallPct !== null && overallPct >= 90 ? 'emerald' : totalMissing > 0 ? 'amber' : 'indigo',
      ctaLabel: 'Rekap / Backfill',
      onClick: () => onSelectSubtab('rekap'),
    });

    if (rejectedPerangkatCount > 0 || cards.length < 3) {
      cards.push({
        id: 'perangkat_ajar',
        title: 'Perangkat Ajar',
        value: rejectedPerangkatCount > 0 ? `${rejectedPerangkatCount} Revisi` : 'Terpantau',
        subtitle: rejectedPerangkatCount > 0 ? 'Perlu perbaikan sesuai catatan Kurikulum' : 'Kelola RPP / Modul Ajar Anda',
        icon: FileText,
        tone: rejectedPerangkatCount > 0 ? 'rose' : 'sky',
        ctaLabel: 'Buka Perangkat',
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
    overallPct,
    totalMissing,
    myAssignments.length,
    rejectedPerangkatCount,
    onSelectSubtab,
    navigate,
  ]);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-3.5">
      {/* Header Dinamis (1-Row Compact Alignment) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Sparkles size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
                {canvasMeta.title}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70 shrink-0">
                {canvasMeta.badge}
              </span>
            </div>
            <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
              {canvasMeta.subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelectSubtab('jadwal')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
        >
          <Calendar size={13} className="text-indigo-500" />
          <span>Jadwal</span>
          <ChevronRight size={12} />
        </button>
      </div>

      {/* Grid Kartu Prioritas Kontekstual Fase (2-Kolom Simetris di Mobile) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
        {priorityCards.map((card) => {
          const t = TONE_MAP[card.tone];
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              className={cn(
                'text-left rounded-xl sm:rounded-2xl border p-3 sm:p-3.5 transition-all hover:shadow-sm cursor-pointer flex flex-col justify-between gap-2',
                t.box
              )}
            >
              <div className="flex items-start justify-between gap-1.5">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">
                    {card.title}
                  </div>
                  <div className={cn('text-base sm:text-lg font-black mt-0.5 leading-tight', t.val)}>
                    {card.value}
                  </div>
                </div>
                <div className={cn('w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0', t.icon)}>
                  <Icon size={14} />
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-400 leading-snug line-clamp-1 sm:line-clamp-2">
                  {card.subtitle}
                </p>
                <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-slate-800 dark:text-slate-100">
                  <span className="truncate">{card.ctaLabel}</span>
                  <ChevronRight size={12} className="shrink-0" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Progres Pengisian Rekap Kehadiran 1 Semester (Compact Collapsible Bar) */}
      <div
        className={cn(
          'rounded-xl sm:rounded-2xl border p-3 sm:p-3.5 space-y-2.5 transition-colors',
          totalMissing > 0
            ? 'bg-amber-50/75 dark:bg-amber-950/25 border-amber-300/80 dark:border-amber-700/70'
            : 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/60'
        )}
      >
        <button
          type="button"
          onClick={() => setShowBackfillDetail((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={cn(
                'w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                totalMissing > 0 ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white'
              )}
            >
              {totalMissing > 0 ? <AlertTriangle size={14} /> : <BookOpen size={14} />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={cn(
                    'text-xs font-black tracking-tight',
                    totalMissing > 0
                      ? 'text-amber-950 dark:text-amber-100'
                      : 'text-emerald-900 dark:text-emerald-100'
                  )}
                >
                  Rekap Kehadiran 1 Semester
                </span>
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shadow-2xs',
                    totalMissing > 0
                      ? 'bg-amber-500 text-white'
                      : 'bg-emerald-600 text-white'
                  )}
                >
                  {totalMissing > 0 ? `Kurang ${totalMissing} Sesi` : 'Lengkap'}
                </span>
              </div>
              {myTeacherProgress && (
                <div
                  className={cn(
                    'text-[10px] sm:text-[11px] font-semibold mt-0.5 truncate',
                    totalMissing > 0
                      ? 'text-amber-800/90 dark:text-amber-300'
                      : 'text-emerald-700 dark:text-emerald-300'
                  )}
                >
                  {myTeacherProgress.filled_sessions}/{myTeacherProgress.expected_sessions} sesi terisi ({overallPct ?? 0}%)
                </div>
              )}
            </div>
          </div>

          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/80 text-[10px] font-bold text-slate-700 dark:text-slate-200 shrink-0">
            <span>Rincian ({myAssignments.length})</span>
            {showBackfillDetail ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </span>
        </button>

        {overallPct !== null && (
          <div className="w-full h-1.5 rounded-full bg-white/80 dark:bg-slate-800 overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                totalMissing === 0 ? 'bg-emerald-500' : overallPct >= 60 ? 'bg-amber-500' : 'bg-rose-500'
              )}
              style={{ width: `${Math.min(100, overallPct)}%` }}
            />
          </div>
        )}

        {showBackfillDetail && (
          loadingProgress ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1 animate-pulse">
              <div className="h-20 rounded-xl bg-amber-100/70 dark:bg-amber-900/30" />
              <div className="h-20 rounded-xl bg-amber-100/70 dark:bg-amber-900/30" />
              <div className="h-20 rounded-xl bg-amber-100/70 dark:bg-amber-900/30" />
            </div>
          ) : myAssignments.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-500 bg-white/70 dark:bg-slate-900/50 rounded-xl border border-dashed border-amber-300/70 dark:border-amber-800/60">
              Belum ada penugasan jadwal KBM aktif pada semester ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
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
                    className={cn(
                      'rounded-xl border bg-white dark:bg-slate-900 p-3 space-y-2 transition-all hover:shadow-xs cursor-pointer',
                      isDone
                        ? 'border-emerald-200/80 dark:border-emerald-800/60'
                        : 'border-amber-300/80 dark:border-amber-800/70'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                          {a.mapel_nama}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Kelas {a.kelas_nama}
                        </div>
                      </div>
                      <span
                        className={cn(
                          'text-xs font-black shrink-0',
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

                    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={10} />
                        <span>
                          {isExempt ? 'Bebas KBM (PKL)' : `${a.filled_sessions}/${a.expected_sessions} sesi`}
                        </span>
                      </span>
                      {a.missing_sessions > 0 ? (
                        <span className="text-rose-600 dark:text-rose-400 font-bold">
                          Kurang {a.missing_sessions} sesi
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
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
