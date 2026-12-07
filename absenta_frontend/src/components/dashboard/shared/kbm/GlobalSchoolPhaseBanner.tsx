import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sun,
  MoonStar,
  CalendarOff,
  GraduationCap,
  Compass,
  Award,
  Sparkles,
  Users,
  Layers,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  CalendarDays,
  BarChart2,
  BookOpen,
  HeartHandshake,
  Coffee,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useSchoolPhase, type SchoolPhaseCode } from '@/hooks/useSchoolPhase';
import { cn } from '@/lib/utils';

interface QuickAction {
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  onClick: () => void;
  primary?: boolean;
}

function formatRangeId(range: { start: string; end: string } | null): string | null {
  if (!range?.start) return null;
  const fmt = (iso: string) => {
    try {
      return new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return iso;
    }
  };
  if (!range.end || range.start === range.end) return fmt(range.start);
  return `${fmt(range.start)} – ${fmt(range.end)}`;
}

export const GlobalSchoolPhaseBanner: React.FC<{ className?: string; compact?: boolean }> = React.memo(({ className, compact = false }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { phase } = useSchoolPhase();
  const [minimized, setMinimized] = useState(false);
  const [expandedCompact, setExpandedCompact] = useState(false);

  const phaseStorageKey = phase ? `absenta_phase_min_${phase.date}_${phase.primary_phase}` : null;

  useEffect(() => {
    if (!phaseStorageKey) {
      setMinimized(false);
      return;
    }
    try {
      setMinimized(sessionStorage.getItem(phaseStorageKey) === '1');
    } catch {
      setMinimized(false);
    }
  }, [phaseStorageKey]);

  const handleSetMinimized = useCallback(
    (next: boolean) => {
      setMinimized(next);
      if (!phaseStorageKey) return;
      try {
        if (next) {
          sessionStorage.setItem(phaseStorageKey, '1');
        } else {
          sessionStorage.removeItem(phaseStorageKey);
        }
      } catch {
        // Abaikan jika sessionStorage tidak tersedia
      }
    },
    [phaseStorageKey]
  );

  const roleFlags = useMemo(() => {
    const roleName = String(user?.role?.name || '').toUpperCase();
    const posCodes: string[] = Array.isArray((user as any)?.position_codes)
      ? (user as any).position_codes.map((c: string) => String(c).toUpperCase())
      : [];
    const isSiswa = roleName === 'SISWA';
    const isAdmin = roleName === 'ADMIN' || roleName === 'SUPERADMIN';
    const isKurikulum = posCodes.some((c) => c.includes('KURIKULUM') || c.includes('WAKAKUR'));
    const isKepsek = posCodes.some((c) => c.includes('KEPALA_SEKOLAH') || c.includes('KEPSEK'));
    const isKesiswaan = posCodes.some((c) => c.includes('KESISWAAN'));
    const isWalas = Boolean((user as any)?.walikelas_kelas) || posCodes.some((c) => c.includes('WALI_KELAS'));
    const isGuru = roleName === 'GURU';
    const isLeadership = isAdmin || isKurikulum || isKepsek;
    return { isSiswa, isAdmin, isKurikulum, isKepsek, isKesiswaan, isWalas, isGuru, isLeadership };
  }, [user]);

  if (!phase || phase.primary_phase === 'NORMAL_KBM') {
    return null;
  }

  const code: SchoolPhaseCode = phase.primary_phase;
  const rangeLabel = formatRangeId(phase.date_range);

  // Tampilan ringkas elegan untuk Weekend (Akhir Pekan) agar tidak terlalu mencolok
  if (code === 'WEEKEND') {
    return (
      <div
        className={cn(
          'rounded-2xl px-4 py-2.5 bg-gradient-to-r from-sky-50 via-indigo-50/70 to-slate-50 dark:from-slate-900 dark:via-indigo-950/35 dark:to-slate-900 border border-sky-200/80 dark:border-indigo-800/50 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs',
          className
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            {phase.is_ramadhan ? <MoonStar size={16} /> : <Coffee size={16} />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                {phase.title}
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                • {phase.formatted_date}
              </span>
              {phase.secondary_badges.map((b) => (
                <span
                  key={b}
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
                >
                  {b}
                </span>
              ))}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
              Tidak ada sesi KBM &amp; presensi wajib hari ini. Layanan rapor, nilai, dan laporan tetap aktif.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {roleFlags.isSiswa && phase.kaih_active && (
            <button
              type="button"
              onClick={() => navigate('/dashboard?tab=kaih')}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <HeartHandshake size={13} />
              <span>Isi 7 Kebiasaan</span>
            </button>
          )}
          {roleFlags.isLeadership && (
            <button
              type="button"
              onClick={() => navigate('/dashboard?tab=kurikulum&subtab=progres_backfill')}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <BarChart2 size={13} />
              <span>Progres Backfill</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const theme = (() => {
    switch (code) {
      case 'LIBUR_RESMI':
        return {
          badge: 'HARI LIBUR RESMI • KBM & ABSENSI LIBUR',
          gradient: 'from-sky-600 via-cyan-600 to-indigo-700',
          icon: Sun,
        };
      case 'RAMADHAN':
        return {
          badge: 'FASE RAMADHAN • AMALIAH & KARAKTER',
          gradient: 'from-emerald-700 via-teal-600 to-amber-600',
          icon: MoonStar,
        };
      case 'PASCA_ASAS':
        return {
          badge: 'FASE PASCA-ASAS • KBM DIJEDA',
          gradient: 'from-indigo-600 via-blue-600 to-emerald-600',
          icon: GraduationCap,
        };
      case 'PEKAN_P5':
        return {
          badge: 'FASE PEKAN PROJEK P5 • KBM DIJEDA',
          gradient: 'from-violet-600 via-purple-600 to-fuchsia-600',
          icon: Compass,
        };
      case 'UKK':
      case 'UJIAN_SEKOLAH':
        return {
          badge: code === 'UKK' ? 'FASE UJI KOMPETENSI (UKK) • KBM DIJEDA' : 'FASE UJIAN SEKOLAH • KBM DIJEDA',
          gradient: 'from-amber-600 via-orange-600 to-rose-600',
          icon: Award,
        };
      case 'CLASSMEETING':
        return {
          badge: 'AGENDA SEKOLAH / CLASSMEETING • KBM DIJEDA',
          gradient: 'from-teal-600 via-emerald-600 to-sky-600',
          icon: Sparkles,
        };
      case 'MPLS':
        return {
          badge: 'FASE MPLS • KBM DIJEDA',
          gradient: 'from-sky-600 via-blue-600 to-indigo-600',
          icon: Users,
        };
      case 'KBM_BLOK':
        return {
          badge: 'KBM SISTEM BLOK AKTIF',
          gradient: 'from-violet-700 via-indigo-700 to-blue-700',
          icon: Layers,
        };
      default:
        return {
          badge: 'AGENDA NON-KBM AKTIF • BEBAS ALPA KBM',
          gradient: 'from-slate-800 via-indigo-800 to-blue-800',
          icon: CalendarOff,
        };
    }
  })();

  const actions: QuickAction[] = (() => {
    if (roleFlags.isSiswa) {
      if (code === 'RAMADHAN' || (code === 'LIBUR_RESMI' && phase.kaih_active)) {
        return [
          {
            label: 'Jurnal 7 Kebiasaan',
            icon: HeartHandshake,
            primary: true,
            onClick: () => navigate('/dashboard?tab=kaih'),
          },
        ];
      }
      if (code === 'PEKAN_P5') {
        return [
          {
            label: 'Ruang Projek P5',
            icon: Compass,
            primary: true,
            onClick: () => navigate('/dashboard?tab=p5'),
          },
        ];
      }
      if (code === 'PASCA_ASAS' || code === 'CLASSMEETING') {
        return [
          {
            label: 'Dokumen & Rapor',
            icon: BookOpen,
            primary: true,
            onClick: () => navigate('/dashboard?tab=dokumen'),
          },
        ];
      }
      return [];
    }

    if (roleFlags.isLeadership) {
      if (code === 'LIBUR_RESMI') {
        return [
          {
            label: 'Kalender Akademik',
            icon: CalendarDays,
            primary: true,
            onClick: () => navigate('/dashboard?tab=kurikulum&subtab=kalender'),
          },
          {
            label: 'Progres Backfill',
            icon: BarChart2,
            onClick: () => navigate('/dashboard?tab=kurikulum&subtab=progres_backfill'),
          },
        ];
      }
      if (code === 'RAMADHAN') {
        return [
          {
            label: 'Monitoring 7 KAIH',
            icon: HeartHandshake,
            primary: true,
            onClick: () => navigate('/dashboard?tab=kesiswaan'),
          },
          {
            label: 'Periode Operasional',
            icon: CalendarDays,
            onClick: () => navigate('/dashboard?tab=kurikulum&subtab=jadwal'),
          },
        ];
      }
      if (code === 'PASCA_ASAS') {
        return [
          {
            label: 'Progres Backfill Guru',
            icon: BarChart2,
            primary: true,
            onClick: () => navigate('/dashboard?tab=kurikulum&subtab=progres_backfill'),
          },
          {
            label: 'Monitoring Rapor',
            icon: GraduationCap,
            onClick: () => navigate('/dashboard?tab=kurikulum&subtab=rapor'),
          },
        ];
      }
      if (code === 'PEKAN_P5') {
        return [
          {
            label: 'Kelola & Review P5',
            icon: Compass,
            primary: true,
            onClick: () => navigate('/rapor/p5'),
          },
        ];
      }
      return [
        {
          label: 'Kelola Periode',
          icon: CalendarDays,
          primary: true,
          onClick: () => navigate('/dashboard?tab=kurikulum&subtab=jadwal'),
        },
      ];
    }

    // Guru / Walas / Kesiswaan
    if (code === 'RAMADHAN' && (roleFlags.isWalas || roleFlags.isKesiswaan)) {
      return [
        {
          label: 'Monitoring 7 KAIH',
          icon: HeartHandshake,
          primary: true,
          onClick: () => navigate(roleFlags.isKesiswaan ? '/dashboard?tab=kesiswaan' : '/dashboard?tab=walas'),
        },
      ];
    }
    if (code === 'PASCA_ASAS') {
      return [
        {
          label: 'Input Nilai Rapor',
          icon: GraduationCap,
          primary: true,
          onClick: () => navigate('/rapor/input-nilai'),
        },
        {
          label: 'Rekap & Backfill KBM',
          icon: BarChart2,
          onClick: () => navigate('/attendance/rekap/mapel-bulanan'),
        },
      ];
    }
    if (code === 'PEKAN_P5') {
      return [
        {
          label: 'Kelola & Review P5',
          icon: Compass,
          primary: true,
          onClick: () => navigate('/rapor/p5'),
        },
      ];
    }
    return [];
  })();

  const Icon = theme.icon;

  if (compact) {
    return (
      <div
        className={cn(
          'rounded-2xl px-3.5 py-2.5 bg-gradient-to-r text-white shadow-xs transition-all',
          theme.gradient,
          className
        )}
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/15 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shrink-0">
              <Icon size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-extrabold tracking-tight leading-snug truncate">
                {phase.title}
              </h3>
              <div className="flex items-center gap-1.5 text-[10px] text-white/85 font-semibold truncate">
                <span className="truncate">{theme.badge}</span>
                {rangeLabel && (
                  <>
                    <span>&bull;</span>
                    <span className="shrink-0">{rangeLabel}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setExpandedCompact((v) => !v)}
            className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
          >
            <span>{expandedCompact ? 'Tutup' : 'Detail'}</span>
            {expandedCompact ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>

        {expandedCompact && (
          <div className="mt-2.5 pt-2.5 border-t border-white/15 space-y-2.5">
            <p className="text-[11px] text-white/90 leading-relaxed">
              {phase.subtitle}
            </p>
            {actions.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap">
                {actions.map((act) => {
                  const ActIcon = act.icon;
                  return (
                    <button
                      key={act.label}
                      type="button"
                      onClick={act.onClick}
                      className={cn(
                        'px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs',
                        act.primary
                          ? 'bg-white text-slate-900 hover:bg-slate-100'
                          : 'bg-white/15 hover:bg-white/25 text-white border border-white/25'
                      )}
                    >
                      <ActIcon size={13} />
                      <span>{act.label}</span>
                      <ChevronRight size={12} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (minimized) {
    return (
      <div
        className={cn(
          'rounded-2xl px-3.5 py-2 bg-gradient-to-r text-white shadow-xs flex items-center justify-between gap-2',
          theme.gradient,
          className
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Icon size={15} className="shrink-0" />
          <span className="text-xs font-extrabold truncate">
            {phase.title} {rangeLabel ? `(${rangeLabel})` : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={() => handleSetMinimized(false)}
          className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
        >
          <span>Detail</span>
          <ChevronDown size={12} />
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-3xl p-4 sm:p-5 bg-gradient-to-r text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4',
        theme.gradient,
        className
      )}
    >
      <div className="absolute -right-10 -bottom-10 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none" />
      <div className="relative z-10 flex items-start sm:items-center gap-3.5 min-w-0">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shrink-0 shadow-inner">
          <Icon size={22} />
        </div>
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-white/20 text-white border border-white/25">
              {theme.badge}
            </span>
            {rangeLabel && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/20 text-white/95">
                {rangeLabel}
              </span>
            )}
            {phase.secondary_badges.map((b) => (
              <span
                key={b}
                className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/15 text-white border border-white/20"
              >
                {b}
              </span>
            ))}
          </div>
          <h3 className="text-sm sm:text-base font-black tracking-tight leading-snug">
            {phase.title}
          </h3>
          <p className="text-xs text-white/90 leading-relaxed max-w-2xl">
            {phase.subtitle}
          </p>
        </div>
      </div>

      <div className="relative z-10 flex items-center gap-2 flex-wrap shrink-0">
        {actions.map((act) => {
          const ActIcon = act.icon;
          return (
            <button
              key={act.label}
              type="button"
              onClick={act.onClick}
              className={cn(
                'px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs',
                act.primary
                  ? 'bg-white text-slate-900 hover:bg-slate-100'
                  : 'bg-white/15 hover:bg-white/25 text-white border border-white/25'
              )}
            >
              <ActIcon size={14} />
              <span>{act.label}</span>
              <ChevronRight size={13} />
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => handleSetMinimized(true)}
          title="Sembunyikan sementara"
          className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/90 transition-colors cursor-pointer"
        >
          <ChevronUp size={15} />
        </button>
      </div>
    </div>
  );
});

GlobalSchoolPhaseBanner.displayName = 'GlobalSchoolPhaseBanner';
