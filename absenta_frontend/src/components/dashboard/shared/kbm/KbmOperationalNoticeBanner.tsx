import React, { useMemo } from 'react';
import { Briefcase, CalendarOff, Layers } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSchoolPhase } from '@/hooks/useSchoolPhase';

export interface KbmOperationalPeriodSummary {
  id: string;
  nama: string;
  tipe: 'PKL' | 'KBM_BLOK' | 'NON_KBM' | string;
  kelompok_aktif?: string | null;
  source?: 'PERIODE_MANUAL' | 'CBT_EVENT' | string;
  target_semua_kelas?: boolean;
  target_kelas_ids?: string[];
}

interface KbmOperationalNoticeBannerProps {
  periods?: KbmOperationalPeriodSummary[];
  compact?: boolean;
  dedupeWithGlobalPhase?: boolean;
  className?: string;
}

export const KbmOperationalNoticeBanner: React.FC<KbmOperationalNoticeBannerProps> = ({
  periods = [],
  compact = false,
  dedupeWithGlobalPhase = false,
  className,
}) => {
  const { phase } = useSchoolPhase();

  const uniquePeriods = useMemo(() => {
    if (!Array.isArray(periods) || periods.length === 0) return [];
    const seen = new Set<string>();
    const deduped = periods.filter((p) => {
      if (!p?.id || seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });

    if (!dedupeWithGlobalPhase || !phase || phase.primary_phase === 'NORMAL_KBM') {
      return deduped;
    }

    const normTitle = String(phase.title || '').toLowerCase().trim();
    return deduped.filter((p) => {
      const tipe = String(p.tipe || '').toUpperCase();
      if (tipe === 'KBM_BLOK' && phase.primary_phase === 'KBM_BLOK') {
        return false;
      }
      if (tipe !== 'PKL' && tipe !== 'KBM_BLOK') {
        const normName = String(p.nama || '').toLowerCase().trim();
        const isSameTitle = Boolean(
          normName && normTitle && (normTitle.includes(normName) || normName.includes(normTitle))
        );
        if (phase.primary_phase !== 'WEEKEND' || isSameTitle) {
          return false;
        }
      }
      return true;
    });
  }, [periods, dedupeWithGlobalPhase, phase]);

  if (uniquePeriods.length === 0) return null;

  return (
    <div className={cn('space-y-2', className)}>
      {uniquePeriods.map((period) => {
        const tipe = String(period.tipe || '').toUpperCase();
        const isPkl = tipe === 'PKL';
        const isBlok = tipe === 'KBM_BLOK';
        const kelompok = period.kelompok_aktif ? String(period.kelompok_aktif).toUpperCase() : '';

        const toneClasses = isPkl
          ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100'
          : isBlok
          ? 'bg-violet-50/90 dark:bg-violet-950/35 border-violet-200 dark:border-violet-800/70 text-violet-950 dark:text-violet-100'
          : 'bg-indigo-50/90 dark:bg-indigo-950/35 border-indigo-200 dark:border-indigo-800/70 text-indigo-950 dark:text-indigo-100';

        const iconToneClasses = isPkl
          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
          : isBlok
          ? 'bg-violet-500/15 text-violet-600 dark:text-violet-400'
          : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400';

        const subToneClasses = isPkl
          ? 'text-amber-800/90 dark:text-amber-300/90'
          : isBlok
          ? 'text-violet-800/90 dark:text-violet-300/90'
          : 'text-indigo-800/90 dark:text-indigo-300/90';

        const Icon = isPkl ? Briefcase : isBlok ? Layers : CalendarOff;

        const titleText = isPkl
          ? `Periode PKL Aktif: ${period.nama}`
          : isBlok
          ? `KBM Sistem Blok: ${period.nama}${kelompok ? ` (Kelompok ${kelompok})` : ''}`
          : `Agenda Non-KBM: ${period.nama}`;

        const subtitleText = isPkl
          ? 'Jadwal KBM kelas peserta PKL otomatis ditangguhkan dan tidak dihitung alpa.'
          : isBlok
          ? `Hanya mata pelajaran kelompok ${kelompok || 'terpilih'} yang aktif pada periode ini; mapel kelompok lain disembunyikan otomatis.`
          : 'Kartu KBM reguler dijeda sementara sesuai jadwal kegiatan dan tidak dihitung alpa.';

        return (
          <div
            key={period.id}
            className={cn(
              'rounded-2xl border flex items-start gap-2.5 shadow-2xs',
              compact ? 'px-3 py-2' : 'px-3.5 py-3',
              toneClasses
            )}
          >
            <div
              className={cn(
                'rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                compact ? 'w-7 h-7' : 'w-8 h-8',
                iconToneClasses
              )}
            >
              <Icon size={compact ? 14 : 16} />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={cn('font-extrabold leading-snug', compact ? 'text-[11px]' : 'text-xs')}>
                  {titleText}
                </span>
                {period.source === 'CBT_EVENT' && (
                  <span className="px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-indigo-600 text-white">
                    Auto-Sync CBT
                  </span>
                )}
              </div>
              <p className={cn('leading-snug font-medium', compact ? 'text-[10.5px]' : 'text-[11px]', subToneClasses)}>
                {subtitleText}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};
