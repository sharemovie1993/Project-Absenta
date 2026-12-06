import React, { useEffect, useMemo, useState, Suspense, lazy } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import {
  User,
  Activity,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Building2,
  GraduationCap,
  DoorOpen,
  BookOpen,
  Briefcase,
  AlertTriangle,
  Clock,
  Layers,
  Printer,
  FileText,
  Hand
} from 'lucide-react';

import {
  SectionCard,
  Button,
  Badge,
  Alert,
  AlertDescription,
  Card
} from '@/components/ui';
import { useCapabilities } from '@/hooks/useCapabilities';
import { useAuthStore } from '@/store/authStore';
import { dropdownApi } from '@/api/dropdown.api';
import { getTrackingHarianSiswa, getRekapBulananSiswa } from '@/api/attendanceGerbang.api';
import { siswaApi } from '@/api/academic.api';
import { toLocalDate, toLocalMonth } from '@/utils/attendance/time';
import { useGerbangEnabled } from '@/hooks/useGerbangEnabled';
import { cn } from '@/lib/utils';
import { isModuleUnlocked } from '@/utils/subscriptionUtils';
import PremiumFeatureGate from '@/components/auth/PremiumFeatureGate';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import {
  type CalendarDayDetail,
  type CalendarStatistik,
} from './trackingTypes';
import { MonthlyAnomalyFeed } from './MonthlyAnomalyFeed';
import {
  MapelMultiChannelMatrixTable,
  type MapelMatrixData,
} from './MapelMultiChannelMatrixTable';

const SearchableSelect = lazy(() =>
  import('@/components/ui/SearchableSelect').then((module) => ({
    default: module.SearchableSelect,
  }))
);

const TrackingSiswaPrintModal = lazy(() =>
  import('./TrackingSiswaPrintModal').then((module) => ({
    default: module.TrackingSiswaPrintModal,
  }))
);

const instructionData = {
  title: 'Panduan Tracking Siswa',
  description: 'Lacak kehadiran multi-channel (Gerbang, Pembiasaan, KBM, PKL) siswa secara kronologis.',
  items: [
    { text: 'Pilih siswa dan bulan untuk menganalisis performa 4 channel kehadiran.' },
    { text: 'Gunakan kalender multi-strip atau tab log anomali untuk mendeteksi siswa yang bolos di tengah jam.' },
    { text: 'Klik tanggal mana pun untuk membedah linimasa menit-ke-menit pada hari tersebut.' },
  ],
};

// ─── Skema Validasi Zod — Google Platform Standards (Pilar 25) ────────────────
const trackingSearchSchema = z.object({
  siswaId: z.string().min(1, 'Siswa wajib dipilih terlebih dahulu'),
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal tidak valid (YYYY-MM-DD)'),
});

const calendarFilterSchema = z.object({
  siswaId: z.string().min(1, 'ID siswa tidak boleh kosong'),
  bulan: z.string().regex(/^\d{4}-\d{2}$/, 'Format bulan tidak valid (YYYY-MM)'),
});

interface RekapBulananResponse {
  nama_siswa?: string;
  bulan?: string;
  detail?: CalendarDayDetail[];
  statistik?: CalendarStatistik;
  persentase_kehadiran?: number;
  mapel_matrix?: MapelMatrixData;
}

interface StudentActivityItem {
  mapel?: string;
  jenis_kegiatan?: string;
  waktu?: string;
  keterangan?: string | null;
  status?: string;
}

interface TrackingHarianResponse {
  nama?: string;
  nis?: string;
  tanggal?: string;
  status?: string;
  kegiatan?: StudentActivityItem[];
}

interface StudentOptionResponse {
  id: string;
  nama_siswa: string;
  nis?: string;
}

export interface UniversalTrackingSiswaViewProps {
  // Target & Context Overrides
  siswaId?: string;
  initialSiswaNama?: string;
  initialSiswaNis?: string;
  kelasId?: string;
  kelasNama?: string;
  jurusanId?: string;
  jurusanNama?: string;
  tahunPelajaranId?: string;
  semesterId?: string;

  // Presentation & Layout Modes
  isModal?: boolean;
  hideLayout?: boolean; // When true, does NOT wrap with AcademicPageLayout (suitable for Tabs & Modals)
  hideHeader?: boolean; // When true, hides "Kembali ke Rekap"
  hideScopeBanner?: boolean; // Hides scope badge/pill if needed
  hideStudentSelector?: boolean; // When true, hides previous/next/dropdown student switcher (e.g. for student self-view)
  readOnly?: boolean;

  // Custom Titles/Breadcrumbs
  title?: string;
  description?: string;
  onClose?: () => void;
}

export const TrackingSiswaView: React.FC<UniversalTrackingSiswaViewProps> = React.memo(({
  siswaId: propSiswaId,
  initialSiswaNama,
  initialSiswaNis,
  kelasId: propKelasId,
  kelasNama: propKelasNama,
  jurusanId: propJurusanId,
  jurusanNama: propJurusanNama,
  tahunPelajaranId,
  semesterId,
  isModal = false,
  hideLayout = false,
  hideHeader = false,
  hideScopeBanner = false,
  hideStudentSelector = false,
  readOnly = false,
  title = 'Tracking Multi-Channel Siswa',
  description = 'Lacak jejak kehadiran multi-channel (Gerbang, Pembiasaan, KBM, PKL) secara kronologis.',
  onClose,
}) => {
  const [searchParams] = useSearchParams();
  const paramSiswaId = searchParams.get('siswa_id') || '';
  const navigate = useNavigate();

  const { user, subscription } = useAuthStore();
  const { can } = useCapabilities();
  const { isGerbangEnabled } = useGerbangEnabled();

  const isSiswaRole = user?.role === 'SISWA';
  const mySiswaId = (user as any)?.siswa_id || (isSiswaRole ? user?.id : '');
  const initialTargetId = propSiswaId || (isSiswaRole ? mySiswaId : '') || paramSiswaId || '';

  const [tanggal, setTanggal] = useState<string>(toLocalDate());
  const [bulan, setBulan] = useState<string>(toLocalMonth());
  const [selectedSiswaId, setSelectedSiswaId] = useState<string>(initialTargetId);

  // Tab View Mode: 'MATRIX' | 'ANOMALY'
  const [viewMode, setViewMode] = useState<'MATRIX' | 'ANOMALY'>('MATRIX');
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);

  // Sync prop changes
  useEffect(() => {
    const target = propSiswaId || (isSiswaRole ? mySiswaId : '') || paramSiswaId || '';
    if (target) {
      setSelectedSiswaId(target);
    }
  }, [propSiswaId, paramSiswaId, isSiswaRole, mySiswaId]);

  const isSelfSiswa = isSiswaRole || Boolean(selectedSiswaId && mySiswaId && selectedSiswaId === mySiswaId);
  const shouldHideSelector = hideStudentSelector || isSelfSiswa;
  const canView = useMemo(() => isSelfSiswa || can('attendance.reports.view'), [isSelfSiswa, can]);
  const isLocked = !isModuleUnlocked(subscription, 'ABSENSI');

  // Query opsi siswa (didukung filter kelas atau jurusan)
  const siswaOptionsQuery = useQuery({
    queryKey: ['siswa-options-tracking', propKelasId, propJurusanId],
    queryFn: async () => {
      if (propKelasId) {
        const res = await siswaApi.getAll({ kelas_id: propKelasId, limit: 1000 });
        return (
          (Array.isArray(res?.data) ? (res.data as StudentOptionResponse[]) : [])?.map((s) => ({
            value: s?.id || '',
            label: s?.nama_siswa || '',
          })) || []
        );
      } else if (propJurusanId) {
        const res = await siswaApi.getAll({ jurusan_id: propJurusanId, limit: 1000 });
        return (
          (Array.isArray(res?.data) ? (res.data as StudentOptionResponse[]) : [])?.map((s) => ({
            value: s?.id || '',
            label: s?.nama_siswa || '',
          })) || []
        );
      } else {
        const rawOpts = await dropdownApi.getSiswaForDropdown();
        return (
          (Array.isArray(rawOpts) ? rawOpts : [])?.map((opt) => ({
            ...opt,
            label: opt?.label?.includes(' - ') ? opt.label.split(' - ')[0] : opt?.label || '',
          })) || []
        );
      }
    },
    enabled: !shouldHideSelector && canView && !isLocked,
    staleTime: 5 * 60 * 1000,
  });

  const siswaOptions = siswaOptionsQuery.data || [];

  // Jika selectedSiswaId belum ada di opsi dropdown, ambil detailnya (khusus non-self)
  const singleSiswaQuery = useQuery({
    queryKey: ['siswa-single-tracking', selectedSiswaId],
    queryFn: async () => {
      const res = await siswaApi.getById(selectedSiswaId);
      return res?.data || null;
    },
    enabled: !shouldHideSelector && !!selectedSiswaId && !siswaOptions.some((s) => s.value === selectedSiswaId),
    staleTime: 5 * 60 * 1000,
  });

  // Query Rekap Bulanan Siswa (Multi-Channel Full-Spectrum)
  const monthlyRekapQuery = useQuery({
    queryKey: ['rekap-bulanan-siswa-calendar', selectedSiswaId, bulan],
    queryFn: async () => {
      const res = await getRekapBulananSiswa(selectedSiswaId, { bulan });
      return (res?.data || res || null) as RekapBulananResponse;
    },
    enabled: !!selectedSiswaId && !!bulan && !isLocked,
    staleTime: 5 * 60 * 1000,
  });

  const rawMonthData: any = monthlyRekapQuery.data || null;
  const monthData: RekapBulananResponse | null = rawMonthData?.data || rawMonthData || null;
  const monthLoading = monthlyRekapQuery.isLoading;
  const channelSummary = monthData?.statistik?.channel_summary;
  const monthDetails = monthData?.detail || [];

  // Hitung jumlah anomali bulan ini
  const anomaliCount = useMemo(() => {
    if (typeof channelSummary?.anomali_count === 'number') {
      return channelSummary.anomali_count;
    }
    return monthDetails.filter((d) => d.anomali?.is_anomali).length;
  }, [channelSummary, monthDetails]);

  // Query Tracking Harian Siswa untuk tanggal terpilih
  const trackingQuery = useQuery({
    queryKey: ['tracking-harian-siswa', selectedSiswaId, tanggal],
    queryFn: async () => {
      const res = await getTrackingHarianSiswa(selectedSiswaId, { tanggal });
      return (res.data || null) as TrackingHarianResponse;
    },
    enabled: !!selectedSiswaId && !!tanggal && !isLocked,
    staleTime: 5 * 60 * 1000,
  });

  const result = trackingQuery.data || null;
  const loading = trackingQuery.isLoading;

  const currentIndex = useMemo(() => {
    return (
      (Array.isArray(siswaOptions) ? siswaOptions : [])?.findIndex(
        (opt) => opt?.value === selectedSiswaId
      ) ?? -1
    );
  }, [siswaOptions, selectedSiswaId]);

  const handlePrevSiswa = () => {
    if (currentIndex > 0) {
      setSelectedSiswaId(siswaOptions[currentIndex - 1].value);
    }
  };

  const handleNextSiswa = () => {
    if (currentIndex >= 0 && currentIndex < siswaOptions.length - 1) {
      setSelectedSiswaId(siswaOptions[currentIndex + 1].value);
    }
  };

  if (!canView) {
    return (
      <Alert variant="destructive" className="m-4">
        <AlertDescription>Akses Ditolak: Anda tidak memiliki izin melihat laporan tracking presensi.</AlertDescription>
      </Alert>
    );
  }

  // Nama dan NIS yang akan ditampilkan pada profil
  const displayStudentName =
    initialSiswaNama ||
    result?.nama ||
    monthData?.nama_siswa ||
    (singleSiswaQuery.data as { nama_siswa?: string })?.nama_siswa ||
    (isSelfSiswa ? (user as any)?.name || (user as any)?.nama : null) ||
    siswaOptions.find((o) => o.value === selectedSiswaId)?.label ||
    'Siswa';

  const displayStudentNis =
    initialSiswaNis ||
    result?.nis ||
    (singleSiswaQuery.data as { nis?: string })?.nis ||
    (isSelfSiswa ? (user as any)?.nis || (user as any)?.nisn : null) ||
    '-';

  // Konten Utama
  const contentBody = (
    <div className="space-y-4 sm:space-y-5 w-full max-w-full min-w-0 pb-24 sm:pb-6">
      {/* ── 1. SCOPE BANNER ── */}
      {!hideScopeBanner && (propJurusanNama || propKelasNama) && (
        <div className="flex items-center justify-between p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/60 dark:border-indigo-800/40">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-xl bg-indigo-600 text-white shadow-2xs">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {propJurusanNama || 'Kejuruan'}
                </span>
                {propKelasNama && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/40">
                    Kelas: {propKelasNama}
                  </span>
                )}
              </div>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 hidden sm:block">
                Data pelacakan presensi terfilter khusus untuk rombel binaan.
              </p>
            </div>
          </div>
          <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-widest hidden sm:inline-block">
            Scope Aktif
          </span>
        </div>
      )}

      {/* ── 2. TOP STUDENT NAVIGATION & IDENTITY BAR ── */}
      <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
        <div className="flex items-center justify-between gap-3">
          {/* Identity: Avatar, Name, NIS */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-indigo-600 flex items-center justify-center text-white shadow-xs shrink-0 font-bold text-xs sm:text-base">
              {displayStudentName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xs sm:text-base font-black text-slate-900 dark:text-slate-100 truncate">
                  {displayStudentName}
                </h3>
                {propKelasNama && (
                  <span className="px-1.5 py-0.5 rounded-md text-[9.5px] sm:text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/40">
                    Kelas: {propKelasNama}
                  </span>
                )}
              </div>
              <p className="text-[10px] sm:text-[11px] font-mono text-slate-500 dark:text-slate-400">
                NIS: {displayStudentNis}
              </p>
            </div>
          </div>

          {/* Selector: Prev, Dropdown, Next OR Self Badge */}
          {shouldHideSelector ? (
            <div className="flex items-center gap-2 shrink-0">
              <span className="px-3 py-1 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/40">
                Matriks Presensi Saya
              </span>
            </div>
          ) : (
            <>
              {/* Selector Desktop: Tetap di Atas (Di HP navigasi terpusat ergonomis di bottom navigator) */}
              <div className="hidden sm:flex items-center gap-2 w-full md:w-auto md:min-w-[380px] max-w-lg">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Siswa sebelumnya"
                  onClick={handlePrevSiswa}
                  disabled={currentIndex <= 0}
                  className="h-9 w-9 shrink-0 rounded-xl border-slate-200 dark:border-slate-800 p-0 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </Button>

                <div className="flex-1 min-w-0">
                  <Suspense
                    fallback={
                      <div className="h-9 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    }
                  >
                    <SearchableSelect
                      id="pilih-siswa-select"
                      aria-label="Pilih siswa untuk tracking aktivitas"
                      value={selectedSiswaId}
                      onValueChange={(val) => setSelectedSiswaId(val)}
                      options={siswaOptions}
                      placeholder="Cari Nama Siswa..."
                      triggerClassName="h-9 rounded-xl bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-800 font-bold text-xs"
                    />
                  </Suspense>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Siswa berikutnya"
                  onClick={handleNextSiswa}
                  disabled={currentIndex === -1 || currentIndex >= siswaOptions.length - 1}
                  className="h-9 w-9 shrink-0 rounded-xl border-slate-200 dark:border-slate-800 p-0 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                >
                  <ChevronRight size={16} />
                </Button>

                {siswaOptions.length > 0 && currentIndex !== -1 && (
                  <span className="text-[10.5px] font-bold text-slate-400 font-mono shrink-0 whitespace-nowrap">
                    {currentIndex + 1} / {siswaOptions.length}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* ── 3. SINGLE-ROW ANALYTICS CARD (RESPONSIVE 3/4-KOLOM SESUAI TOGGLE GERBANG) ── */}
      <div className={cn(
        'p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs grid divide-x divide-slate-100 dark:divide-slate-800',
        isGerbangEnabled ? 'grid-cols-4' : 'grid-cols-3'
      )}>
        {/* 1. Gerbang */}
        {isGerbangEnabled && (
        <div className="flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-1 sm:px-3 min-w-0">
          <div className="hidden sm:flex w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 items-center justify-center shrink-0">
            <DoorOpen size={13} />
          </div>
          <div className="min-w-0 leading-tight text-center sm:text-left">
            <span className="text-[8.5px] sm:text-[9px] font-bold text-slate-400 uppercase tracking-wider block truncate">
              Gerbang
            </span>
            <div className="flex items-baseline justify-center sm:justify-start gap-0.5 sm:gap-1 mt-0.5">
              <span className="text-[11px] sm:text-sm font-black text-slate-900 dark:text-white truncate">
                {channelSummary?.gerbang?.total_hadir ?? 0}H
              </span>
              {(channelSummary?.gerbang?.total_terlambat ?? 0) > 0 && (
                <span className="text-[8px] sm:text-[9px] font-bold text-amber-600 dark:text-amber-400">
                  ({channelSummary?.gerbang?.total_terlambat}T)
                </span>
              )}
            </div>
          </div>
        </div>
        )}

        {/* 2. Pembiasaan */}
        <div className="flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-1 sm:px-3 min-w-0">
          <div className="hidden sm:flex w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 items-center justify-center shrink-0">
            <BookOpen size={13} />
          </div>
          <div className="min-w-0 leading-tight text-center sm:text-left">
            <span className="text-[8.5px] sm:text-[9px] font-bold text-slate-400 uppercase tracking-wider block truncate">
              Pembiasaan
            </span>
            <div className="flex items-baseline justify-center sm:justify-start gap-0.5 sm:gap-1 mt-0.5">
              <span className="text-[11px] sm:text-sm font-black text-emerald-600 dark:text-emerald-400 truncate">
                {channelSummary?.pembiasaan?.total_hadir ?? 0}
              </span>
              <span className="text-[8px] sm:text-[9px] text-slate-400 hidden sm:inline">Sesi</span>
              {(channelSummary?.pembiasaan?.total_alpa ?? 0) > 0 && (
                <span className="text-[8px] sm:text-[9px] font-bold text-rose-600 dark:text-rose-400">
                  ({channelSummary?.pembiasaan?.total_alpa}A)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 3. KBM */}
        <div className="flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-1 sm:px-3 min-w-0">
          <div className="hidden sm:flex w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 items-center justify-center shrink-0">
            <GraduationCap size={13} />
          </div>
          <div className="min-w-0 leading-tight text-center sm:text-left">
            <span className="text-[8.5px] sm:text-[9px] font-bold text-slate-400 uppercase tracking-wider block truncate">
              KBM Mapel
            </span>
            <div className="flex items-baseline justify-center sm:justify-start gap-0.5 sm:gap-1 mt-0.5">
              <span className="text-[11px] sm:text-sm font-black text-indigo-600 dark:text-indigo-400 truncate">
                {channelSummary?.kbm?.persentase ?? 100}%
              </span>
              <span className="text-[8px] sm:text-[9px] text-slate-400 hidden sm:inline">
                ({channelSummary?.kbm?.hadir_sesi ?? 0}/{channelSummary?.kbm?.total_sesi ?? 0})
              </span>
            </div>
          </div>
        </div>

        {/* 4. PKL */}
        <div className="flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-1 sm:px-3 min-w-0">
          <div className="hidden sm:flex w-7 h-7 rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 items-center justify-center shrink-0">
            <Briefcase size={13} />
          </div>
          <div className="min-w-0 leading-tight text-center sm:text-left">
            <span className="text-[8.5px] sm:text-[9px] font-bold text-slate-400 uppercase tracking-wider block truncate">
              PKL / DUDI
            </span>
            <div className="flex items-baseline justify-center sm:justify-start gap-0.5 sm:gap-1 mt-0.5">
              <span className="text-[10px] sm:text-sm font-black text-slate-900 dark:text-white truncate">
                {channelSummary?.pkl?.is_active
                  ? `${channelSummary.pkl.total_hadir}H`
                  : 'Non-PKL'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── 4. VIEW: MATRIKS 30 HARI / KALENDER / LOG ANOMALI ── */}
      <div className="w-full space-y-2 sm:space-y-3">
        {/* View Mode Switcher Header (Sejajar rapi dengan kartu profil di atasnya) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pb-1 sm:pb-2 border-b border-slate-200/70 dark:border-slate-800/80">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('MATRIX')}
              className={cn(
                'flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5',
                viewMode === 'MATRIX'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              )}
            >
              <Layers className="w-3.5 h-3.5 text-primary" />
              <span>Matriks 30 Hari</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('ANOMALY')}
              className={cn(
                'flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5',
                viewMode === 'ANOMALY'
                  ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-rose-600'
              )}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
              <span>Anomali ({anomaliCount})</span>
            </button>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Bulan:
              </span>
              <input
                type="month"
                value={bulan}
                onChange={(e) => setBulan(e.target.value)}
                className="h-8 px-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsPrintModalOpen(true)}
              disabled={!monthData?.mapel_matrix || monthLoading}
              className="h-8 px-2.5 rounded-xl border-slate-200 dark:border-slate-800 text-xs font-bold gap-1.5 cursor-pointer shadow-2xs hover:bg-slate-100 dark:hover:bg-slate-800 text-indigo-600 dark:text-indigo-400 disabled:opacity-40"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cetak Laporan</span>
              <span className="sm:hidden">Cetak</span>
            </Button>
          </div>
        </div>

        {/* Content Based on View Mode */}
        <div>
          {viewMode === 'MATRIX' ? (
            <MapelMultiChannelMatrixTable
              matrixData={monthData?.mapel_matrix}
              bulan={bulan}
              selectedDate={tanggal}
              onDateSelect={(newDate) => setTanggal(newDate)}
              isLoading={monthLoading}
              isModal={isModal}
            />
          ) : (
            <MonthlyAnomalyFeed
              details={monthDetails}
              selectedDate={tanggal}
              onDateSelect={(newDate) => setTanggal(newDate)}
            />
          )}
        </div>
      </div>

      {/* ── 5. MOBILE BOTTOM STUDENT NAVIGATOR (THUMB-ZONE ACCESSIBLE KHUSUS WALI KELAS/GURU) ── */}
      {!shouldHideSelector && (
        <div
          className={cn(
            'sm:hidden sticky z-40 p-2 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-800 shadow-xl flex items-center gap-2 max-sm:mx-1',
            isModal ? 'bottom-2' : 'bottom-[76px]'
          )}
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Siswa sebelumnya"
            onClick={handlePrevSiswa}
            disabled={currentIndex <= 0}
            className="h-10 w-10 shrink-0 rounded-xl border-slate-200 dark:border-slate-800 p-0 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer active:scale-95 shadow-2xs"
          >
            <ChevronLeft size={18} />
          </Button>

          <div className="flex-1 min-w-0">
            <Suspense
              fallback={
                <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              }
            >
              <SearchableSelect
                id="pilih-siswa-mobile-bottom-select"
                aria-label="Pilih siswa untuk tracking aktivitas"
                value={selectedSiswaId}
                onValueChange={(val) => setSelectedSiswaId(val)}
                options={siswaOptions}
                placeholder="Cari / Pilih Siswa..."
                triggerClassName="h-10 rounded-xl bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-800 font-bold text-xs"
              />
            </Suspense>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Siswa berikutnya"
            onClick={handleNextSiswa}
            disabled={currentIndex === -1 || currentIndex >= siswaOptions.length - 1}
            className="h-10 w-10 shrink-0 rounded-xl border-slate-200 dark:border-slate-800 p-0 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer active:scale-95 shadow-2xs"
          >
            <ChevronRight size={18} />
          </Button>

          {siswaOptions.length > 0 && currentIndex !== -1 && (
            <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 shrink-0 px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {currentIndex + 1}/{siswaOptions.length}
            </span>
          )}
        </div>
      )}

      {/* ── 6. MODAL CETAK WYSIWYG & PDF EXPORT ── */}
      {isPrintModalOpen && (
        <Suspense fallback={null}>
          <TrackingSiswaPrintModal
            isOpen={isPrintModalOpen}
            onClose={() => setIsPrintModalOpen(false)}
            siswaNama={displayStudentName}
            siswaNis={displayStudentNis}
            kelasNama={propKelasNama || (singleSiswaQuery.data as any)?.Kelas?.nama_kelas || (singleSiswaQuery.data as any)?.kelas?.nama_kelas}
            jurusanNama={propJurusanNama || (singleSiswaQuery.data as any)?.Jurusan?.nama_jurusan || (singleSiswaQuery.data as any)?.jurusan?.nama_jurusan}
            bulan={bulan}
            matrixData={monthData?.mapel_matrix}
            channelSummary={channelSummary}
            waliKelasNama={user?.nama || user?.name || 'Wali Kelas'}
          />
        </Suspense>
      )}
    </div>
  );

  // Jika hideLayout true (saat dipanggil di dalam Modal atau Tab Role Dashboard)
  if (hideLayout) {
    return contentBody;
  }

  // Standalone Page Mode dengan AcademicPageLayout
  return (
    <PremiumFeatureGate
      isLocked={isLocked}
      moduleName="ABSENSI"
      featureName="Tracking Multi-Channel Siswa"
      description="Lacak kehadiran 4 channel (Gerbang, Pembiasaan, KBM, PKL) secara komprehensif dalam satu tampilan bulanan."
    >
      <AcademicPageLayout
        title={title}
        description={description}
        instruction={instructionData}
        hardeningModuleKey="trackingsiswapage"
        breadcrumbs={
          !hideHeader
            ? [
                { label: 'Presensi', path: '/attendance/rekap' },
                { label: 'Tracking Multi-Channel Siswa', active: true },
              ]
            : undefined
        }
        toolbar={
          !hideHeader && (
            <Button
              variant="toolbarOutline"
              size="sm"
              onClick={() => navigate('/attendance/rekap')}
              className="gap-2"
            >
              <ArrowLeft size={16} />
              <span>Kembali ke Rekap</span>
            </Button>
          )
        }
      >
        {contentBody}
      </AcademicPageLayout>
    </PremiumFeatureGate>
  );
});

TrackingSiswaView.displayName = 'TrackingSiswaView';
export default TrackingSiswaView;
