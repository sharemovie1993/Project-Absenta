import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarOff,
  GraduationCap,
  Radio,
  BarChart2,
  Sparkles,
  Award,
  BookOpen,
  HeartHandshake,
  ChevronRight,
  Compass,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { KbmOperationalPeriodSummary } from './KbmOperationalNoticeBanner';

export type DetectedNonKbmPhase =
  | 'PASCA_ASAS'
  | 'PEKAN_P5'
  | 'CLASSMEETING'
  | 'UKK'
  | 'UJIAN_SEKOLAH'
  | 'RAMADHAN'
  | 'MPLS'
  | 'RAPAT_IHT'
  | 'GENERIC_NON_KBM';

export function detectNonKbmPhase(nama: string): DetectedNonKbmPhase {
  const lower = String(nama || '').toLowerCase();
  if (lower.includes('asas') || lower.includes('pasca') || lower.includes('remedial') || lower.includes('pengolahan') || lower.includes('rapor')) {
    if (lower.includes('classmeeting') && !lower.includes('asas') && !lower.includes('pengolahan')) {
      return 'CLASSMEETING';
    }
    return 'PASCA_ASAS';
  }
  if (lower.includes('p5') || lower.includes('projek') || lower.includes('kokurikuler')) return 'PEKAN_P5';
  if (lower.includes('classmeeting') || lower.includes('lomba') || lower.includes('hut') || lower.includes('ldks') || lower.includes('phbi') || lower.includes('phbn')) {
    return 'CLASSMEETING';
  }
  if (lower.includes('ukk') || lower.includes('uji kompetensi')) return 'UKK';
  if (lower.includes('ujian sekolah') || lower.includes('ujian praktik')) return 'UJIAN_SEKOLAH';
  if (lower.includes('ramadhan') || lower.includes('pesantren') || lower.includes('sanlat')) return 'RAMADHAN';
  if (lower.includes('mpls')) return 'MPLS';
  if (lower.includes('rapat') || lower.includes('iht') || lower.includes('workshop')) return 'RAPAT_IHT';
  return 'GENERIC_NON_KBM';
}

interface PhaseAction {
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  onClick: () => void;
  primary?: boolean;
}

export interface OperationalPhaseHeroBannerProps {
  role: 'GURU' | 'SISWA';
  periods?: KbmOperationalPeriodSummary[];
  onSelectGuruSubtab?: (subtab: string) => void;
  onNavigateSiswaTab?: (tabId: string) => void;
  className?: string;
}

export const OperationalPhaseHeroBanner: React.FC<OperationalPhaseHeroBannerProps> = React.memo(({
  role,
  periods = [],
  onSelectGuruSubtab,
  onNavigateSiswaTab,
  className,
}) => {
  const navigate = useNavigate();

  // Fokus pada periode NON_KBM manual (CBT sudah punya Hero Banner ungu tersendiri, PKL siswa sudah punya Hero PKL)
  const activeNonKbmPeriod = useMemo(() => {
    if (!Array.isArray(periods) || periods.length === 0) return null;
    return (
      periods.find(
        (p) =>
          String(p?.tipe || '').toUpperCase() === 'NON_KBM' &&
          String(p?.source || '').toUpperCase() !== 'CBT_EVENT'
      ) || null
    );
  }, [periods]);

  if (!activeNonKbmPeriod) return null;

  const phase = detectNonKbmPhase(activeNonKbmPeriod.nama);

  const visual = (() => {
    switch (phase) {
      case 'PASCA_ASAS':
        return {
          badge: 'FASE PASCA-ASAS • KBM DIJEDA',
          gradient: 'from-indigo-600 via-blue-600 to-emerald-600',
          icon: GraduationCap,
          guruDesc:
            'Jadwal KBM reguler otomatis ditangguhkan (bebas alpa). Fokuskan waktu pada pengolahan nilai rapor, remedial siswa, dan kelengkapan rekap semester.',
          siswaDesc:
            'KBM reguler telah dijeda pasca-ASAS. Manfaatkan waktu untuk menyelesaikan remedial, agenda classmeeting, dan melengkapi jurnal kegiatan.',
        };
      case 'PEKAN_P5':
        return {
          badge: 'FASE PEKAN PROJEK P5 • KBM DIJEDA',
          gradient: 'from-violet-600 via-purple-600 to-fuchsia-600',
          icon: Compass,
          guruDesc:
            'KBM reguler dijeda sementara (bebas alpa). Fasilitator dan guru fokus mendampingi aktivitas serta verifikasi jurnal Projek P5 siswa.',
          siswaDesc:
            'KBM reguler dijeda sementara untuk Projek P5. Buka ruang kerja P5 untuk mencatat progres dan dokumentasi kegiatan projekmu.',
        };
      case 'UKK':
        return {
          badge: 'FASE UJI KOMPETENSI (UKK) • KBM DIJEDA',
          gradient: 'from-amber-600 via-orange-600 to-rose-600',
          icon: Award,
          guruDesc:
            'Jadwal KBM kelas peserta UKK otomatis ditangguhkan (bebas alpa) agar fokus pada pengujian dan penilaian kompetensi keahlian.',
          siswaDesc:
            'KBM reguler ditangguhkan selama pelaksanaan Uji Kompetensi Keahlian (UKK). Tetap fokus dan berikan performa praktik terbaikmu!',
        };
      case 'RAMADHAN':
        return {
          badge: 'FASE KEGIATAN RAMADHAN • KBM DIJEDA',
          gradient: 'from-emerald-600 via-teal-600 to-cyan-700',
          icon: HeartHandshake,
          guruDesc:
            'KBM reguler dijeda selama agenda Pesantren Kilat & Amaliah Ramadhan (bebas alpa).',
          siswaDesc:
            'KBM reguler dijeda selama kegiatan Pesantren Kilat Ramadhan. Jangan lupa lengkapi Jurnal 7 Kebiasaan Anak Indonesia Hebat!',
        };
      case 'CLASSMEETING':
        return {
          badge: 'AGENDA SEKOLAH / CLASSMEETING • KBM DIJEDA',
          gradient: 'from-teal-600 via-emerald-600 to-sky-600',
          icon: Sparkles,
          guruDesc:
            'KBM reguler dijeda selama agenda kegiatan terpusat sekolah / classmeeting (bebas alpa).',
          siswaDesc:
            'KBM reguler dijeda sementara selama kegiatan sekolah / classmeeting. Ikuti rangkaian kegiatan dengan tertib dan sportif!',
        };
      case 'MPLS':
        return {
          badge: 'FASE MPLS • KBM DIJEDA',
          gradient: 'from-sky-600 via-blue-600 to-indigo-600',
          icon: Users,
          guruDesc:
            'KBM reguler kelas peserta MPLS ditangguhkan selama masa pengenalan lingkungan sekolah (bebas alpa).',
          siswaDesc:
            'Selamat datang! KBM reguler dijeda selama Masa Pengenalan Lingkungan Sekolah (MPLS).',
        };
      default:
        return {
          badge: 'FASE NON-KBM AKTIF • BEBAS ALPA KBM',
          gradient: 'from-slate-800 via-indigo-800 to-blue-800',
          icon: CalendarOff,
          guruDesc:
            'Jadwal KBM reguler sedang ditangguhkan sesuai periode operasional sekolah. Guru tidak dituntut membuka sesi KBM pada periode ini.',
          siswaDesc:
            'Jadwal KBM reguler sedang ditangguhkan sesuai agenda resmi sekolah dan tidak dihitung alpa.',
        };
    }
  })();

  const actions: PhaseAction[] = (() => {
    if (role === 'GURU') {
      if (phase === 'PASCA_ASAS') {
        return [
          {
            label: 'Input Nilai Rapor',
            icon: GraduationCap,
            primary: true,
            onClick: () =>
              onSelectGuruSubtab ? onSelectGuruSubtab('nilai') : navigate('/rapor/input-nilai'),
          },
          {
            label: 'Radar Remedial',
            icon: Radio,
            onClick: () =>
              onSelectGuruSubtab ? onSelectGuruSubtab('remedial') : navigate('/rapor/input-nilai'),
          },
          {
            label: 'Rekap & Backfill KBM',
            icon: BarChart2,
            onClick: () =>
              onSelectGuruSubtab
                ? onSelectGuruSubtab('rekap')
                : navigate('/attendance/rekap/mapel-bulanan'),
          },
        ];
      }
      if (phase === 'PEKAN_P5') {
        return [
          {
            label: 'Kelola & Review P5',
            icon: Compass,
            primary: true,
            onClick: () => navigate('/rapor/p5'),
          },
        ];
      }
      if (phase === 'CLASSMEETING' || phase === 'RAPAT_IHT') {
        return [
          {
            label: 'Buku Nilai & Rapor',
            icon: GraduationCap,
            primary: true,
            onClick: () =>
              onSelectGuruSubtab ? onSelectGuruSubtab('nilai') : navigate('/rapor/input-nilai'),
          },
          {
            label: 'Rekap KBM',
            icon: BarChart2,
            onClick: () =>
              onSelectGuruSubtab
                ? onSelectGuruSubtab('rekap')
                : navigate('/attendance/rekap/mapel-bulanan'),
          },
        ];
      }
      return [];
    }

    // Role SISWA
    if (phase === 'PEKAN_P5') {
      return [
        {
          label: 'Buka Ruang Projek P5',
          icon: Compass,
          primary: true,
          onClick: () => onNavigateSiswaTab?.('p5'),
        },
      ];
    }
    if (phase === 'RAMADHAN') {
      return [
        {
          label: 'Jurnal 7 Kebiasaan',
          icon: HeartHandshake,
          primary: true,
          onClick: () => onNavigateSiswaTab?.('kaih'),
        },
      ];
    }
    if (phase === 'PASCA_ASAS' || phase === 'CLASSMEETING') {
      return [
        {
          label: 'Dokumen & Rapor',
          icon: BookOpen,
          primary: true,
          onClick: () => onNavigateSiswaTab?.('dokumen'),
        },
      ];
    }
    return [];
  })();

  const Icon = visual.icon;

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-3xl p-4 sm:p-5 bg-gradient-to-r text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4',
        visual.gradient,
        className
      )}
    >
      <div className="absolute -right-10 -bottom-10 w-44 h-44 bg-white/10 rounded-full blur-2xl pointer-events-none" />
      <div className="relative z-10 flex items-start sm:items-center gap-3.5 min-w-0">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shrink-0 shadow-inner">
          <Icon size={22} className="text-white" />
        </div>
        <div className="space-y-1 min-w-0">
          <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-white/20 text-white border border-white/25">
            {visual.badge}
          </span>
          <h3 className="text-sm sm:text-base font-black tracking-tight leading-snug">
            {activeNonKbmPeriod.nama}
          </h3>
          <p className="text-xs text-white/90 leading-relaxed max-w-2xl">
            {role === 'GURU' ? visual.guruDesc : visual.siswaDesc}
          </p>
        </div>
      </div>

      {actions.length > 0 && (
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
        </div>
      )}
    </div>
  );
});

OperationalPhaseHeroBanner.displayName = 'OperationalPhaseHeroBanner';
