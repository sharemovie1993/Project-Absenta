import React from 'react';
import {
  Award,
  Briefcase,
  Calendar,
  CalendarOff,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  FileText,
  GraduationCap,
  MessageCircle,
  Moon,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { ParentSchoolPhaseResponse } from '../../../api/parent.api';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export type ParentNavTab = 'kehadiran' | 'rapor' | 'perizinan' | 'chat';

interface ParentDynamicPhaseBannerProps {
  phase?: ParentSchoolPhaseResponse | null;
  isLoading?: boolean;
  studentName: string;
  onNavigateTab: (tab: ParentNavTab) => void;
}

function formatDateRangeShort(range: { start: string; end: string } | null): string | null {
  if (!range?.start) return null;
  try {
    const fmt = (iso: string) =>
      new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
      });
    const s = fmt(range.start);
    const e = range.end ? fmt(range.end) : s;
    return s === e ? s : `${s} – ${e}`;
  } catch {
    return null;
  }
}

export const ParentDynamicPhaseBanner: React.FC<ParentDynamicPhaseBannerProps> = React.memo(({
  phase,
  isLoading = false,
  studentName,
  onNavigateTab,
}) => {
  if (isLoading && !phase) {
    return (
      <div className="h-14 rounded-2xl bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 animate-pulse" />
    );
  }

  if (!phase) return null;

  const raporStatus = phase.active_rapor_status?.status || 'UNPUBLISHED';
  const raporPeriodLabel = phase.active_rapor_status?.semester
    ? `${phase.active_rapor_status.semester} ${phase.active_rapor_status.tahun_pelajaran || ''}`.trim()
    : 'Semester Aktif';
  const rangeLabel = formatDateRangeShort(phase.date_range);

  // Render chip / aksi cepat status e-Rapor yang sinkron dengan kontrol Wali Kelas
  const renderRaporPillAction = () => {
    if (raporStatus === 'PUBLISHED') {
      return (
        <Button
          type="button"
          size="sm"
          onClick={() => onNavigateTab('rapor')}
          className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1.5 shadow-xs cursor-pointer"
        >
          <Award size={13} />
          <span>e-Rapor Terbit • Buka &amp; Unduh</span>
        </Button>
      );
    }
    if (raporStatus === 'HELD') {
      return (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onNavigateTab('chat')}
          className="h-8 px-3 rounded-xl border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 text-xs font-bold gap-1.5 cursor-pointer"
        >
          <ShieldAlert size={13} />
          <span>Konsultasi Wali Kelas</span>
        </Button>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
        <Clock size={12} className="text-slate-400" />
        <span>e-Rapor ({raporPeriodLabel}) menunggu rilis Wali Kelas</span>
      </span>
    );
  };

  // Prioritas 1: Override Anak Sedang PKL / Magang
  if (phase.student_pkl?.is_active) {
    return (
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-indigo-50 via-purple-50/60 to-white dark:from-indigo-950/40 dark:via-purple-950/30 dark:to-slate-900 border border-indigo-200/80 dark:border-indigo-800/60 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Briefcase size={18} />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                Praktik Kerja Lapangan (PKL)
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {phase.formatted_date}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
              {studentName} sedang melaksanakan PKL di{' '}
              {phase.student_pkl.mitra_nama || 'Mitra Industri'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Selama periode PKL, kehadiran {studentName} dipantau dari presensi lokasi praktik
              industri dan jurnal pembimbing — bukan dari gerbang sekolah reguler.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onNavigateTab('kehadiran')}
            className="h-8 px-3 rounded-xl border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Calendar size={13} />
            <span>Riwayat Kehadiran</span>
          </Button>
          {raporStatus === 'PUBLISHED' && renderRaporPillAction()}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onNavigateTab('chat')}
            className="h-8 px-3 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <MessageCircle size={13} />
            <span>Chat Wali Kelas</span>
          </Button>
        </div>
      </div>
    );
  }

  const code = phase.primary_phase;

  // Prioritas 2: Libur Resmi / Akhir Pekan
  if (phase.is_holiday || phase.is_weekend || code === 'LIBUR_RESMI' || code === 'WEEKEND') {
    return (
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-sky-50 via-emerald-50/50 to-white dark:from-sky-950/35 dark:via-emerald-950/20 dark:to-slate-900 border border-sky-200/80 dark:border-sky-800/60 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
            <CalendarOff size={18} />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300">
                {code === 'WEEKEND' ? 'Akhir Pekan' : 'Hari Libur Sekolah'}
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {phase.formatted_date}
                {rangeLabel ? ` • ${rangeLabel}` : ''}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
              {phase.title || 'Tidak Ada Jadwal KBM Sekolah Hari Ini'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Tidak ada kewajiban absensi gerbang sekolah hari ini — status kosong bukan berarti tidak hadir.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {renderRaporPillAction()}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onNavigateTab('kehadiran')}
            className="h-8 px-3 rounded-xl border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Calendar size={13} />
            <span>Rekap Semester</span>
          </Button>
        </div>
      </div>
    );
  }

  // Prioritas 3: Pasca-ASAS / Classmeeting / Pengolahan Rapor / Non-KBM
  if (code === 'PASCA_ASAS' || code === 'CLASSMEETING' || code === 'NON_KBM' || code === 'RAPAT_IHT') {
    return (
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-indigo-50 via-violet-50/50 to-white dark:from-indigo-950/40 dark:via-violet-950/20 dark:to-slate-900 border border-indigo-200/80 dark:border-indigo-800/60 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <GraduationCap size={18} />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                Agenda Akhir Semester
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {phase.formatted_date}
                {rangeLabel ? ` • ${rangeLabel}` : ''}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
              {code === 'CLASSMEETING'
                ? 'Masa Classmeeting & Verifikasi Rapor'
                : 'Masa Pasca-Ujian & Verifikasi Nilai Rapor'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Kegiatan belajar reguler telah berakhir; sekolah sedang menuntaskan verifikasi penilaian dan persiapan pembagian rapor semester.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {renderRaporPillAction()}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onNavigateTab('kehadiran')}
            className="h-8 px-3 rounded-xl border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Calendar size={13} />
            <span>Rekap 1 Semester</span>
          </Button>
        </div>
      </div>
    );
  }

  // Prioritas 4: Ujian Sekolah / UKK
  if (code === 'UJIAN_SEKOLAH' || code === 'UKK') {
    return (
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50/40 to-white dark:from-amber-950/35 dark:via-orange-950/20 dark:to-slate-900 border border-amber-200/80 dark:border-amber-800/60 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
            <ClipboardCheck size={18} />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300">
                {code === 'UKK' ? 'Uji Kompetensi Keahlian' : 'Masa Ujian Sekolah'}
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {phase.formatted_date}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
              {phase.title || 'Pelaksanaan Asesmen / Ujian Sekolah'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Mohon pastikan {studentName} hadir tepat waktu sebelum sesi ujian dimulai dan beristirahat cukup di rumah.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onNavigateTab('perizinan')}
            className="h-8 px-3 rounded-xl border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <FileText size={13} />
            <span>Kirim Izin</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onNavigateTab('chat')}
            className="h-8 px-3 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <MessageCircle size={13} />
            <span>Chat Wali Kelas</span>
          </Button>
        </div>
      </div>
    );
  }

  // Prioritas 5: Agenda Ramadhan
  if (phase.is_ramadhan || code === 'RAMADHAN') {
    return (
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/40 to-white dark:from-emerald-950/35 dark:via-teal-950/20 dark:to-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Moon size={18} />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300">
                Agenda Ramadhan
              </span>
              {phase.kaih_active && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 dark:bg-teal-900/50 text-teal-700 dark:text-teal-300">
                  {phase.kaih_label || '7 Kebiasaan Anak Indonesia Hebat'}
                </span>
              )}
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {phase.formatted_date}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
              {phase.title || 'Pembinaan Karakter & Amaliah Ramadhan'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Sekolah menyelenggarakan kegiatan pembinaan karakter, ibadah, dan pembiasaan positif bagi siswa selama Ramadhan.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onNavigateTab('kehadiran')}
            className="h-8 px-3 rounded-xl border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Calendar size={13} />
            <span>Riwayat Kehadiran</span>
          </Button>
          {raporStatus === 'PUBLISHED' && renderRaporPillAction()}
        </div>
      </div>
    );
  }

  // Prioritas 6: Pekan P5 / MPLS
  if (code === 'PEKAN_P5' || code === 'MPLS') {
    return (
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-violet-50 via-sky-50/40 to-white dark:from-violet-950/35 dark:via-sky-950/20 dark:to-slate-900 border border-violet-200/80 dark:border-violet-800/60 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0">
            <Compass size={18} />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300">
                {code === 'MPLS' ? 'Masa Pengenalan Sekolah' : 'Pekan Projek P5'}
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {phase.formatted_date}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
              {phase.title || 'Kegiatan Projek Penguatan Profil Pelajar'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {phase.subtitle ||
                'Jadwal mata pelajaran reguler disesuaikan untuk kegiatan projek kolaboratif siswa di sekolah.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onNavigateTab('kehadiran')}
            className="h-8 px-3 rounded-xl border-violet-200 dark:border-violet-800 bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Calendar size={13} />
            <span>Riwayat Kehadiran</span>
          </Button>
        </div>
      </div>
    );
  }

  // Prioritas 7: Hari Efektif KBM Normal / KBM Blok — strip ringkas 1 baris agar fokus tetap ke live feed
  return (
    <div
      className={cn(
        'px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2'
      )}
    >
      <div className="flex items-center gap-2.5 flex-wrap text-xs">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 text-[10.5px] font-extrabold uppercase tracking-wider">
          <CheckCircle2 size={11} />
          <span>{code === 'KBM_BLOK' ? 'KBM Sistem Blok' : 'Hari Efektif Sekolah'}</span>
        </span>
        <span className="font-semibold text-slate-600 dark:text-slate-300">
          {phase.formatted_date}
        </span>
        {phase.kaih_active && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
            <Sparkles size={11} />
            <span>{phase.kaih_label || 'Program 7 KAIH Aktif'}</span>
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {raporStatus === 'PUBLISHED' && renderRaporPillAction()}
        {raporStatus === 'HELD' && renderRaporPillAction()}
      </div>
    </div>
  );
});

ParentDynamicPhaseBanner.displayName = 'ParentDynamicPhaseBanner';
