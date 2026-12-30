import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Trophy,
  Award,
  ChevronRight,
  TrendingUp,
  Activity,
  Calendar,
  Sparkles,
  LogIn,
  LogOut,
  FileText,
  Briefcase,
  Laptop,
  PlayCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGerbangEnabled } from '@/hooks/useGerbangEnabled';
import { useSchoolPhase } from '@/hooks/useSchoolPhase';
import { UniversalKbmCard } from '@/components/dashboard/shared/kbm/UniversalKbmCard';
import {
  KbmOperationalNoticeBanner,
  type KbmOperationalPeriodSummary,
} from '@/components/dashboard/shared/kbm/KbmOperationalNoticeBanner';
import { useCbtOperationMode, isCbtEventExpired } from '@/components/cbt/cbtModeHelper';
import type { CbtStudentExamItem } from '@/types/cbt.types';
import type { SiswaMonthStats, SiswaGamification, SiswaDisciplineItem } from '../types';

export interface SiswaRingkasanTabProps {
  isAktifPkl: boolean;
  todayFormattedDate: string;
  todayIso: string;
  // PKL data
  todayPklAbsensi: any;
  pklHadir: number;
  pklSisaHari: number | null;
  // School Attendance data
  dailyRecap: any;
  monthStats: SiswaMonthStats;
  gamification: SiswaGamification;
  // Leaderboard data
  myRank: { rank: number; totalStudents: number };
  kelasLeaderboardStudents: any[];
  currentClassName: string;
  currentUserId?: string;
  studentName?: string;
  onOpenLeaderboard: () => void;
  // Schedule data
  todayKbmSchedule: any[];
  operationalPeriods?: KbmOperationalPeriodSummary[];
  isLoadingSchedule: boolean;
  // Discipline data
  disciplineHistory: SiswaDisciplineItem[];
  totalPoinPrestasi: number;
  totalPoinPelanggaran: number;
  currentDisciplineScore: number;
  onOpenPrestasiModal: () => void;
  onOpenKehadiranModal: () => void;
  onOpenPklModal?: () => void;
  onNavigateTab: (tabId: string) => void;
  studentExams?: CbtStudentExamItem[];
}

export const SiswaRingkasanTab: React.FC<SiswaRingkasanTabProps> = ({
  isAktifPkl,
  todayFormattedDate,
  todayPklAbsensi,
  pklHadir,
  pklSisaHari,
  dailyRecap,
  monthStats,
  gamification,
  myRank,
  kelasLeaderboardStudents,
  currentClassName,
  currentUserId,
  studentName,
  onOpenLeaderboard,
  todayKbmSchedule,
  operationalPeriods = [],
  isLoadingSchedule,
  disciplineHistory,
  totalPoinPrestasi,
  totalPoinPelanggaran,
  currentDisciplineScore,
  onOpenPrestasiModal,
  onOpenKehadiranModal,
  onOpenPklModal,
  onNavigateTab,
  studentExams = [],
}) => {
  const navigate = useNavigate();
  const { isGerbangEnabled } = useGerbangEnabled();
  const { phase: schoolPhase } = useSchoolPhase();
  const isHolidayToday = Boolean(schoolPhase?.is_holiday);
  const { activeEvent, eventName } = useCbtOperationMode();
  const topStudents = kelasLeaderboardStudents?.slice(0, 3) || [];

  // Dinamisasi Banner CBT (SSOT):
  // Sembunyi otomatis bila tanggal event sudah lewat KECUALI siswa masih punya sesi aktif / belum tuntas / susulan.
  const pendingCbtExams = React.useMemo(() => {
    const nowMs = Date.now();
    return (studentExams || []).filter((item) => {
      if (item.status_peserta === 'FINISHED' || item.status_peserta === 'DISQUALIFIED') {
        return false;
      }
      if (item.status_jadwal === 'ACTIVE' || item.status_jadwal === 'PAUSED') {
        return true;
      }
      if (item.status_jadwal === 'DRAFT') {
        const endMs = item.tanggal_selesai ? new Date(item.tanggal_selesai).getTime() : NaN;
        return Number.isNaN(endMs) || endMs >= nowMs;
      }
      return false;
    });
  }, [studentExams]);

  const isCbtEventOngoing = Boolean(activeEvent && !isCbtEventExpired(activeEvent));
  const shouldShowCbtBanner = isCbtEventOngoing || pendingCbtExams.length > 0;

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* 1. TODAY'S PRESENCE & DISCIPLINE SCORE BANNER */}
      {isAktifPkl ? (
        /* STATUS PKL HARI INI */
        <div
          className={cn(
            'relative overflow-hidden rounded-2xl p-3.5 sm:p-4 text-slate-800 dark:text-slate-100 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5 border transition-all',
            todayPklAbsensi?.status === 'SAKIT'
              ? 'bg-gradient-to-r from-amber-500/15 via-amber-500/5 to-amber-500/15 dark:from-slate-900 dark:via-amber-950/30 dark:to-slate-900 border-amber-500/30'
              : todayPklAbsensi?.status === 'IZIN'
              ? 'bg-gradient-to-r from-blue-500/15 via-indigo-500/5 to-blue-500/15 dark:from-slate-900 dark:via-blue-950/30 dark:to-slate-900 border-blue-500/30'
              : todayPklAbsensi?.jam_masuk || todayPklAbsensi?.status === 'HADIR'
              ? 'bg-gradient-to-r from-emerald-500/10 via-indigo-500/10 to-emerald-500/10 dark:from-slate-900 dark:via-emerald-950/40 dark:to-slate-900 border-emerald-500/20'
              : 'bg-gradient-to-r from-emerald-500/10 via-indigo-500/10 to-emerald-500/10 dark:from-slate-900 dark:via-emerald-950/40 dark:to-slate-900 border-emerald-500/20'
          )}
        >
          <div className="space-y-3 max-w-2xl min-w-0">
            <div className="space-y-1.5">
              <span
                className={cn(
                  'inline-block px-3 py-1 rounded-full text-[10px] font-black tracking-wider border',
                  todayPklAbsensi?.status === 'SAKIT'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                    : todayPklAbsensi?.status === 'IZIN'
                    ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                )}
              >
                STATUS PKL – {todayFormattedDate}
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2 flex-wrap">
                <span>Presensi PKL:</span>
                <span
                  className={cn(
                    'underline underline-offset-4 font-mono font-black',
                    todayPklAbsensi?.status === 'SAKIT'
                      ? 'text-amber-600 dark:text-amber-400 decoration-amber-500'
                      : todayPklAbsensi?.status === 'IZIN'
                      ? 'text-blue-600 dark:text-blue-400 decoration-blue-500'
                      : todayPklAbsensi?.jam_pulang
                      ? 'text-emerald-600 dark:text-emerald-400 decoration-emerald-500'
                      : todayPklAbsensi?.jam_masuk || todayPklAbsensi?.status === 'HADIR'
                      ? 'text-blue-600 dark:text-blue-400 decoration-blue-500'
                      : 'text-rose-600 dark:text-rose-400 decoration-rose-500'
                  )}
                >
                  {todayPklAbsensi?.status || (todayPklAbsensi?.jam_masuk ? 'HADIR' : 'BELUM ABSEN')}
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-4 flex-wrap text-xs text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5 font-semibold">
                <Clock size={14} className="text-emerald-500" />
                <span>Masuk: <strong>{todayPklAbsensi?.jam_masuk ? todayPklAbsensi.jam_masuk.substring(0, 5) : '–'}</strong></span>
              </span>
              <span className="flex items-center gap-1.5 font-semibold">
                <Clock size={14} className="text-blue-500" />
                <span>Pulang: <strong>{todayPklAbsensi?.jam_pulang ? todayPklAbsensi.jam_pulang.substring(0, 5) : '–'}</strong></span>
              </span>
            </div>
          </div>

          {onNavigateTab && (
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              {!todayPklAbsensi?.jam_masuk &&
              todayPklAbsensi?.status !== 'SAKIT' &&
              todayPklAbsensi?.status !== 'IZIN' ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenPklModal}
                    className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs flex items-center gap-2 cursor-pointer transition-all"
                  >
                    <LogIn size={15} />
                    <span>Presensi Masuk (Check-In)</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenPklModal}
                    className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700/60 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-xs font-black shadow-xs flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <Calendar size={14} />
                    <span>Izin / Sakit</span>
                  </button>
                </>
              ) : todayPklAbsensi?.jam_masuk && !todayPklAbsensi?.jam_pulang ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenPklModal}
                    className="px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shadow-xs flex items-center gap-2 cursor-pointer transition-all"
                  >
                    <LogOut size={15} />
                    <span>Presensi Pulang (Check-Out)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('pkl')}
                    className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-black shadow-xs flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <FileText size={14} />
                    <span>Isi Jurnal</span>
                  </button>
                </>
              ) : (
                todayPklAbsensi?.jam_pulang && (
                  <button
                    type="button"
                    onClick={onOpenPklModal}
                    className="px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-xs font-black shadow-xs flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <CheckCircle2 size={14} className="text-emerald-500" />
                    <span>Lihat Presensi Hari Ini</span>
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => onNavigateTab('pkl')}
                className="px-3.5 py-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-black shadow-xs flex items-center gap-1.5 cursor-pointer transition-all"
                title="Buka Ruang Kerja & Dashboard PKL Siswa"
              >
                <Briefcase size={14} />
                <span>Ruang PKL ↗</span>
              </button>
            </div>
          )}
        </div>
      ) : isGerbangEnabled && !isHolidayToday ? (
        /* STATUS KEHADIRAN SEKOLAH HARI INI (GABUNGAN GERBANG, KEGIATAN & KBM - Hanya Hari Efektif) */
        <div className="relative overflow-hidden rounded-2xl p-3.5 sm:p-4 bg-gradient-to-r from-blue-600/10 via-indigo-600/5 to-blue-600/10 dark:from-slate-900 dark:via-blue-950/30 dark:to-slate-900 border border-blue-500/20 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5">
          <div className="space-y-1.5 max-w-2xl min-w-0">
            <div className="space-y-0.5">
              <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                STATUS KEHADIRAN HARI INI • {todayFormattedDate}
              </span>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2 flex-wrap">
                <span>Kehadiran Hari Ini:</span>
                <span
                  className={cn(
                    'underline underline-offset-4 font-mono font-black',
                    isHolidayToday
                      ? 'text-sky-600 dark:text-sky-400 decoration-sky-500'
                      : dailyRecap?.status === 'HADIR' || (!dailyRecap?.status && dailyRecap?.jam_masuk)
                      ? 'text-emerald-600 dark:text-emerald-400 decoration-emerald-500'
                      : dailyRecap?.status === 'TERLAMBAT' || dailyRecap?.status === 'SAKIT' || dailyRecap?.status === 'IZIN' || dailyRecap?.status === 'DISPEN'
                      ? 'text-amber-600 dark:text-amber-400 decoration-amber-500'
                      : 'text-rose-600 dark:text-rose-400 decoration-rose-500'
                  )}
                >
                  {isHolidayToday
                    ? 'LIBUR SEKOLAH'
                    : dailyRecap?.status && dailyRecap.status !== 'ALPA'
                    ? dailyRecap.status
                    : dailyRecap?.jam_masuk
                    ? 'HADIR'
                    : 'BELUM TERCATAT'}
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-4 flex-wrap text-xs text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5 font-semibold">
                <Clock size={14} className="text-emerald-500" />
                <span>Masuk / Tap Awal: <strong>{dailyRecap?.jam_masuk ? dailyRecap.jam_masuk.substring(0, 5) : '–'}</strong></span>
              </span>
              <span className="flex items-center gap-1.5 font-semibold">
                <Clock size={14} className="text-blue-500" />
                <span>Pulang: <strong>{dailyRecap?.jam_pulang ? dailyRecap.jam_pulang.substring(0, 5) : '–'}</strong></span>
              </span>
              <span className="flex items-center gap-1.5 font-semibold">
                <Sparkles size={14} className="text-amber-500" />
                <span>Skor Disiplin: <strong className="text-emerald-600 dark:text-emerald-400">{currentDisciplineScore}/100</strong></span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onOpenKehadiranModal}
              className="px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <span>Rincian Absen</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      ) : null}

      {/* 🚀 CBT ACTIVE EXAM & ASESMEN HERO LAUNCHER (Dinamis: sembunyi jika event selesai & semua sesi siswa tuntas) */}
      {shouldShowCbtBanner && (
      <div className="relative overflow-hidden rounded-2xl p-3.5 sm:p-4 bg-gradient-to-r from-violet-600 via-indigo-600 to-purple-700 text-white shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shrink-0 shadow-inner">
            <Laptop size={20} className="text-white animate-pulse" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase tracking-wider bg-white/20 text-violet-100 border border-white/20">
                Ujian Berbasis Komputer
              </span>
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-300"></span>
              </span>
              <span className="text-[10px] font-bold text-emerald-200">
                {pendingCbtExams.length > 0 && !isCbtEventOngoing
                  ? `${pendingCbtExams.length} Sesi Belum Tuntas`
                  : 'Sistem CBT Aktif'}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-tight">
              Ruang Ujian &amp; Asesmen Online (CBT)
            </h3>
            <p className="text-xs text-violet-100/85 font-medium truncate">
              {pendingCbtExams.length > 0 && !isCbtEventOngoing ? (
                <>
                  Anda memiliki <strong>{pendingCbtExams.length} sesi ujian</strong> aktif atau belum tuntas. Segera selesaikan di Ruang Ujian.
                </>
              ) : (
                <>
                  Event Aktif: <strong>{activeEvent?.nama_event || eventName || 'Asesmen CBT'}</strong>
                  {pendingCbtExams.length > 0 ? ` • ${pendingCbtExams.length} sesi belum selesai.` : '. Pantau jadwal & token resmi di sini.'}
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => (onNavigateTab ? onNavigateTab('cbt') : navigate('/cbt/ruang-ujian'))}
          className="w-full md:w-auto px-4 py-2.5 rounded-xl bg-white hover:bg-violet-50 text-violet-900 text-xs font-black shadow-sm flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-all active:scale-98"
        >
          <PlayCircle size={15} className="text-violet-700" />
          <span>{pendingCbtExams.length > 0 ? 'Kerjakan Ujian' : 'Lihat Ujian Saya'}</span>
          <ChevronRight size={14} className="text-violet-400" />
        </button>
      </div>
      )}

      {/* 2. 4 STAT CARDS SUMMARY */}
      {isAktifPkl ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
              <CheckCircle2 size={18} />
            </div>
            <div className="space-y-0.5 min-w-0 w-full">
              <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">Hari Hadir PKL</span>
              <div className="text-base sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">{pklHadir} Hari</div>
              <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">Terus semangat!</p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
              <Clock size={18} />
            </div>
            <div className="space-y-0.5 min-w-0 w-full">
              <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">Sisa Hari PKL</span>
              <div className="text-base sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">{pklSisaHari !== null ? `${pklSisaHari} Hari` : '–'}</div>
              <p className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 truncate">Selesai penempatan</p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-purple-500/15 text-purple-500 flex items-center justify-center shrink-0">
              <Trophy size={18} />
            </div>
            <div className="space-y-0.5 min-w-0 w-full">
              <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">Poin Bonus PKL</span>
              <div className="text-base sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">+{totalPoinPrestasi}</div>
              <p className="text-[10px] font-semibold text-purple-600 dark:text-purple-400 truncate">Kinerja industri</p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
              <TrendingUp size={18} />
            </div>
            <div className="space-y-0.5 min-w-0 w-full">
              <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">Presensi PKL</span>
              <div className="text-base sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">{gamification.attendanceRate}%</div>
              <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 truncate">Rasio kehadiran</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
              <CheckCircle2 size={18} />
            </div>
            <div className="space-y-0.5 min-w-0 w-full">
              <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">HADIR BULAN INI</span>
              <div className="text-base sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">{monthStats.hadir} Hari</div>
              <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">Presensi {gamification.attendanceRate}%</p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
              <Activity size={18} />
            </div>
            <div className="space-y-0.5 min-w-0 w-full">
              <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">SAKIT</span>
              <div className="text-base sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">{monthStats.sakit} Hari</div>
              <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 truncate">Surat dokter tercatat</p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
              <Clock size={18} />
            </div>
            <div className="space-y-0.5 min-w-0 w-full">
              <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">IZIN RESMI</span>
              <div className="text-base sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">{monthStats.izin} Hari</div>
              <p className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 truncate">Dispensasi & surat izin</p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
              <AlertTriangle size={18} />
            </div>
            <div className="space-y-0.5 min-w-0 w-full">
              <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">ALPA / TANPA KET</span>
              <div className="text-base sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">{monthStats.alpa} Hari</div>
              <p className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 truncate">
                {monthStats.alpa === 0 ? 'Sempurna, zero alpa!' : 'Perhatikan kehadiran!'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 3. 2-COLUMN BENTO: LEADERBOARD & REAL-TIME KBM SCHEDULE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEADERBOARD PREVIEW */}
        <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                <Trophy size={18} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Klasemen Kedisiplinan Kelas
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  Kelas {currentClassName}
                </p>
              </div>
            </div>
            <button
              onClick={onOpenLeaderboard}
              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Lihat Semua</span>
              <ChevronRight size={14} />
            </button>
          </div>

          {/* My Rank Banner */}
          {myRank.rank > 0 && (
            <div className="p-3 rounded-2xl bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-blue-500/10 border border-blue-500/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white font-black text-xs flex items-center justify-center font-mono">
                  #{myRank.rank}
                </div>
                <div>
                  <span className="text-xs font-extrabold text-blue-900 dark:text-blue-200 block">Peringkat Anda</span>
                  <span className="text-[10px] text-blue-700 dark:text-blue-300">Dari total {myRank.totalStudents} siswa</span>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-xl text-xs font-black bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700 font-mono">
                {gamification.points} XP
              </span>
            </div>
          )}

          {/* Top 3 Students */}
          <div className="space-y-2">
            {topStudents.length > 0 ? (
              topStudents.map((st: any, idx: number) => (
                <div
                  key={st.id || idx}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-[11px] font-black font-mono flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">{st.nama}</span>
                  </div>
                  <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 font-mono">
                    +{st.total_poin || 0} Poin
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400 text-center py-4">Belum ada data klasemen bulan ini.</p>
            )}
          </div>
        </div>

        {/* TODAY'S KBM SCHEDULE FEED */}
        <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-500 flex items-center justify-center">
                <Calendar size={18} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                  <span>Jadwal KBM Hari Ini</span>
                  {todayKbmSchedule.some((s: any) => s.is_pjj_daring || s._raw?.is_pjj_daring) && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-violet-600 text-white animate-pulse">
                      💻 Mode PJJ Daring
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  {todayKbmSchedule.length} Sesi Terjadwal
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigateTab('kehadiran')}
              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Kalender Presensi</span>
              <ChevronRight size={14} />
            </button>
          </div>

          {todayKbmSchedule.some((s: any) => s.is_pjj_daring || s._raw?.is_pjj_daring) && (
            <div className="p-3 rounded-2xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/70 flex items-start gap-2.5 text-xs text-violet-950 dark:text-violet-200">
              <Laptop size={16} className="text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-black block">Instruksi Pembelajaran Jarak Jauh (PJJ / Daring) Aktif Hari Ini</span>
                <p className="text-[11px] text-violet-700 dark:text-violet-300 font-medium leading-snug">
                  Klik tombol <strong>&ldquo;💻 Ruang KBM Daring&rdquo;</strong> pada setiap mata pelajaran untuk membuka Modul, Referensi, Tugas, atau Kelas Virtual Live. Kehadiran Anda tercatat otomatis saat memasuki ruang KBM.
                </p>
              </div>
            </div>
          )}

          <KbmOperationalNoticeBanner periods={operationalPeriods} compact dedupeWithGlobalPhase />

          <div className="space-y-3 overflow-y-auto max-h-[360px] custom-scrollbar pr-1">
            {isLoadingSchedule ? (
              <div className="text-xs text-slate-400 text-center py-6 animate-pulse">Memuat jadwal KBM...</div>
            ) : todayKbmSchedule.length > 0 ? (
              todayKbmSchedule?.map((sesi: any, idx: number) => {
                const targetId = sesi.id || `sesi-${idx}`;
                const raw = sesi._raw || sesi;
                const rincianList: any[] = Array.isArray(dailyRecap?.rincian) ? dailyRecap.rincian : [];
                const schLabel = String(
                  sesi.mapel || raw.mapel_nama || raw.jenis_kegiatan || ''
                )
                  .replace(/^KBM\s*-\s*/i, '')
                  .trim()
                  .toLowerCase();

                const matchedTap = rincianList.find((r: any) => {
                  const rSesiId = r.sesi_absensi_id || r.sesi_id || r.id;
                  if (rSesiId && targetId && String(rSesiId) === String(targetId)) return true;
                  const rNama = String(r.nama_mapel || r.jenis_kegiatan || r.sesi_nama || '')
                    .replace(/^KBM\s*-\s*/i, '')
                    .trim()
                    .toLowerCase();
                  return Boolean(schLabel && rNama && (rNama === schLabel || rNama.includes(schLabel) || schLabel.includes(rNama)));
                });

                const rawTapTime = matchedTap?.waktu_tap || matchedTap?.waktu || null;
                let formattedTapTime: string | null = null;
                if (rawTapTime) {
                  const s = String(rawTapTime);
                  if (s.includes('T') || s.includes('Z')) {
                    const dt = new Date(s);
                    if (!Number.isNaN(dt.getTime())) {
                      formattedTapTime =
                        dt
                          .toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })
                          .replace('.', ':') + ' WIB';
                    }
                  } else {
                    formattedTapTime = s.includes('WIB') ? s : `${s.slice(0, 5)} WIB`;
                  }
                }

                return (
                  <UniversalKbmCard
                    key={targetId}
                    mode="SISWA"
                    item={{
                      ...raw,
                      id: targetId,
                      mapel_nama: sesi.mapel || raw.mapel_nama || (typeof raw.sesi === 'string' ? raw.sesi.replace(/^KBM\s*-\s*/i, '').trim() : '') || 'Mata Pelajaran',
                      guru_nama: sesi.guru || raw.guru_nama || 'Guru Pengampu',
                      guru_pengganti_nama: sesi.guru_pengganti_nama || raw.guru_pengganti_nama || null,
                      guru_pengampu_nama: sesi.guru_pengampu_nama || raw.guru_pengampu_nama || null,
                      jam_mulai: raw.jam_mulai || (sesi.jam ? sesi.jam.split('-')[0]?.trim() : '') || '07:00',
                      jam_selesai: raw.jam_selesai || (sesi.jam ? sesi.jam.split('-')[1]?.trim() : '') || '08:30',
                      jamLabel: sesi.jamLabel || raw.jamLabel || raw.jam_label || null,
                      status: raw.status || sesi.status || 'MENDATANG',
                    }}
                    studentStatus={matchedTap?.status}
                    studentWaktuTap={formattedTapTime}
                    studentMetode={matchedTap ? (matchedTap.metode || matchedTap.metode_absen || 'RFID') : undefined}
                    hideKelas={true}
                    canManage={false}
                    canFinish={false}
                  />
                );
              })
            ) : (
              <div className="text-center py-8 text-xs text-slate-400 font-medium">
                {operationalPeriods.length > 0
                  ? 'Jadwal KBM hari ini ditangguhkan sesuai informasi agenda/periode di atas.'
                  : 'Tidak ada jadwal KBM yang tercatat untuk hari ini.'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. RECENT DISCIPLINE & PRESTASI FEED */}
      <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-500 flex items-center justify-center">
              <Award size={18} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                Catatan Kedisiplinan &amp; Prestasi Terbaru
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                Poin Prestasi (+{totalPoinPrestasi}) • Poin Pelanggaran (-{totalPoinPelanggaran})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenPrestasiModal}
              className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Buku Prestasi</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {disciplineHistory.length > 0 ? (
            disciplineHistory.slice(0, 4).map((item) => (
              <div
                key={item.id}
                className={cn(
                  'p-3 rounded-2xl border flex items-center justify-between gap-3',
                  item.type === 'prestasi'
                    ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-500/20'
                    : 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-500/20'
                )}
              >
                <div className="space-y-0.5 min-w-0">
                  <h4 className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{item.judul}</h4>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                    {item.kategori} • {item.tanggal ? item.tanggal.substring(0, 10) : '–'}
                  </p>
                </div>
                <span
                  className={cn(
                    'px-2.5 py-1 rounded-xl text-xs font-black font-mono shrink-0',
                    item.type === 'prestasi'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                  )}
                >
                  {item.poin > 0 ? `+${item.poin}` : item.poin} Poin
                </span>
              </div>
            ))
          ) : (
            <p className="text-xs text-slate-400 text-center py-4">Belum ada catatan kedisiplinan terbaru.</p>
          )}
        </div>
      </div>
    </div>
  );
};
