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
import { getTrackingHarianSiswa, getRekapBulananSiswa, getRekapSemesterSiswa, type RekapSemesterSiswaData } from '@/api/attendanceGerbang.api';
import { siswaApi } from '@/api/academic.api';
import { toLocalDate, toLocalMonth } from '@/utils/attendance/time';
import { useGerbangEnabled } from '@/hooks/useGerbangEnabled';
import { cn } from '@/lib/utils';
import { isModuleUnlocked } from '@/utils/subscriptionUtils';
import PremiumFeatureGate from '@/components/auth/PremiumFeatureGate';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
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

const TrackingSiswaBatchPrintModal = lazy(() =>
  import('./TrackingSiswaBatchPrintModal').then((module) => ({
    default: module.TrackingSiswaBatchPrintModal,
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
  foto?: string | null;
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
  const mySiswaId = (user as unknown as { siswa_id?: string })?.siswa_id || (isSiswaRole ? user?.id : '');
  const initialTargetId = propSiswaId || (isSiswaRole ? mySiswaId : '') || paramSiswaId || '';

  const [tanggal, setTanggal] = useState<string>(toLocalDate());
  const [bulan, setBulan] = useState<string>(toLocalMonth());
  const [selectedSiswaId, setSelectedSiswaId] = useState<string>(initialTargetId);

  // Tab View Mode: 'MATRIX' | 'ANOMALY' | 'SEMESTER'
  const [viewMode, setViewMode] = useState<'MATRIX' | 'ANOMALY' | 'SEMESTER'>('MATRIX');
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);
  const [isBatchPrintOpen, setIsBatchPrintOpen] = useState<boolean>(false);

  const shiftMonth = (delta: number) => {
    const [yStr, mStr] = (bulan || toLocalMonth()).split('-');
    const y = Number(yStr) || new Date().getFullYear();
    const m = Number(mStr) || new Date().getMonth() + 1;
    const d = new Date(y, m - 1 + delta, 1);
    setBulan(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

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
            foto: s?.foto || null,
          })) || []
        );
      } else if (propJurusanId) {
        const res = await siswaApi.getAll({ jurusan_id: propJurusanId, limit: 1000 });
        return (
          (Array.isArray(res?.data) ? (res.data as StudentOptionResponse[]) : [])?.map((s) => ({
            value: s?.id || '',
            label: s?.nama_siswa || '',
            foto: s?.foto || null,
          })) || []
        );
      } else {
        const rawOpts = await dropdownApi.getSiswaForDropdown();
        return (
          (Array.isArray(rawOpts) ? rawOpts : [])?.map((opt) => ({
            ...opt,
            label: opt?.label?.includes(' - ') ? opt.label.split(' - ')[0] : opt?.label || '',
            foto: null as string | null,
          })) || []
        );
      }
    },
    enabled: !shouldHideSelector && canView && !isLocked,
    staleTime: 5 * 60 * 1000,
  });

  const siswaOptions = siswaOptionsQuery.data || [];
  const selectedOptionFoto =
    siswaOptions.find((s) => s.value === selectedSiswaId)?.foto || null;

  // Jika selectedSiswaId belum ada di opsi dropdown atau belum membawa foto, ambil detailnya (khusus non-self)
  const singleSiswaQuery = useQuery({
    queryKey: ['siswa-single-tracking', selectedSiswaId],
    queryFn: async () => {
      const res = await siswaApi.getById(selectedSiswaId);
      return res?.data || null;
    },
    enabled: !shouldHideSelector && !!selectedSiswaId && !selectedOptionFoto,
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

  const semesterRekapQuery = useQuery({
    queryKey: ['rekap-semester-siswa', selectedSiswaId, tahunPelajaranId, semesterId],
    queryFn: async () => {
      const res = await getRekapSemesterSiswa(selectedSiswaId, {
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
      });
      return (res?.data || null) as RekapSemesterSiswaData | null;
    },
    enabled: !!selectedSiswaId && (viewMode === 'SEMESTER' || isPrintModalOpen) && !isLocked,
    staleTime: 5 * 60 * 1000,
  });
  const semesterData = semesterRekapQuery.data;
  const semesterLoading = semesterRekapQuery.isLoading;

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
    (isSelfSiswa ? (user as unknown as { name?: string; nama?: string })?.name || (user as unknown as { name?: string; nama?: string })?.nama : null) ||
    siswaOptions.find((o) => o.value === selectedSiswaId)?.label ||
    'Siswa';

  const displayStudentNis =
    initialSiswaNis ||
    result?.nis ||
    (singleSiswaQuery.data as { nis?: string })?.nis ||
    (isSelfSiswa ? (user as unknown as { nis?: string; nisn?: string })?.nis || (isSelfSiswa ? (user as unknown as { nis?: string; nisn?: string })?.nisn : null) : null) ||
    '-';

  const displayStudentFoto =
    selectedOptionFoto ||
    (singleSiswaQuery.data as unknown as { foto?: string | null })?.foto ||
    (isSelfSiswa ? (user as unknown as { foto?: string | null })?.foto : null) ||
    null;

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
            <PersonPhoto
              name={displayStudentName}
              foto={displayStudentFoto}
              variant="circle"
              size="md"
              className="rounded-xl sm:rounded-2xl"
            />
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

            <button
              type="button"
              onClick={() => setViewMode('SEMESTER')}
              className={cn(
                'flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5',
                viewMode === 'SEMESTER'
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-emerald-600'
              )}
            >
              <Activity className="w-3.5 h-3.5 text-emerald-500" />
              <span>Akumulasi 1 Semester</span>
            </button>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                Bulan:
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                title="Bulan Sebelumnya"
                aria-label="Bulan Sebelumnya"
                className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="month"
                value={bulan}
                onChange={(e) => setBulan(e.target.value)}
                className="h-8 px-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200"
              />
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                title="Bulan Berikutnya"
                aria-label="Bulan Berikutnya"
                className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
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
          ) : viewMode === 'ANOMALY' ? (
            <MonthlyAnomalyFeed
              details={monthDetails}
              selectedDate={tanggal}
              onDateSelect={(newDate) => setTanggal(newDate)}
            />
          ) : (
            <div className="space-y-4">
              {semesterLoading ? (
                <div className="p-8 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                  Menghitung akumulasi kehadiran 1 semester...
                </div>
              ) : !semesterData ? (
                <div className="p-8 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                  Data akumulasi semester belum tersedia.
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs">
                  {/* Legend & Info Bar (Selaras dengan Matriks 30 Hari) */}
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 font-bold text-[10px]">H/T</span>
                        Hadir/Telat
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 font-bold text-[10px]">A</span>
                        Alpa
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <span className="font-mono font-bold">·</span>
                        Belum ada sesi
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                      Matriks 1 Semester ({semesterData.semester_nama}) · Total KBM: {semesterData.summary.hadir + semesterData.summary.terlambat}/{semesterData.summary.total_hari_efektif} ({semesterData.summary.persentase_kehadiran}%)
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200">
                          <th className="sticky left-0 z-20 bg-slate-50 dark:bg-slate-900 px-3 py-2.5 font-black uppercase tracking-wider text-[10px] text-slate-500 dark:text-slate-400 min-w-[220px] max-w-[260px] border-r border-slate-200 dark:border-slate-800 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)]">
                            Channel / Sesi Pembelajaran
                          </th>
                          {semesterData.months?.map((mKey) => {
                            const [yy, mm] = mKey.split('-');
                            const monthLabel = new Date(Number(yy), Number(mm) - 1, 1).toLocaleDateString('id-ID', { month: 'short' }).toUpperCase();
                            return (
                              <th
                                key={mKey}
                                onClick={() => {
                                  setBulan(mKey);
                                  setViewMode('MATRIX');
                                }}
                                title={`Klik untuk membuka Matriks 30 Hari bulan ${mKey}`}
                                className="px-2 py-2 text-center min-w-[88px] cursor-pointer hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 transition-colors border-r border-slate-100 dark:border-slate-800/60 select-none"
                              >
                                <div className="text-[11px] font-black text-slate-800 dark:text-slate-100">{monthLabel}</div>
                                <div className="text-[9px] font-semibold text-slate-400">{yy}</div>
                              </th>
                            );
                          })}
                          <th className="sm:sticky sm:right-0 z-20 bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-center font-black uppercase tracking-wider text-[10px] text-slate-600 dark:text-slate-300 min-w-[130px] border-l border-slate-200 dark:border-slate-800 shadow-[-2px_0_5px_-2px_rgba(0,0,0,0.05)]">
                            Total Rekap (1 Sem)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {(() => {
                          const monthCount = semesterData.months?.length || 0;
                          const renderCell = (b?: {
                            hadir: number;
                            terlambat: number;
                            sakit: number;
                            izin: number;
                            alpa: number;
                            total: number;
                            persentase: number;
                          }) => {
                            if (!b || b.total === 0) {
                              return <span className="text-slate-300 dark:text-slate-600 font-mono">·</span>;
                            }
                            const hadirEff = b.hadir + b.terlambat;
                            const pctColor =
                              b.persentase >= 85
                                ? 'bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                                : b.persentase >= 70
                                  ? 'bg-amber-100/90 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                                  : 'bg-rose-100/90 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300';
                            return (
                              <div
                                className="inline-flex flex-col items-center gap-0.5"
                                title={`Hadir: ${b.hadir}, Telat: ${b.terlambat}, Sakit: ${b.sakit}, Izin: ${b.izin}, Alpa: ${b.alpa}`}
                              >
                                <span className={cn('px-2 py-0.5 rounded-md font-black text-[11px] leading-tight tabular-nums', pctColor)}>
                                  {b.persentase}%
                                </span>
                                <span className="text-[9.5px] font-medium text-slate-500 dark:text-slate-400 tabular-nums inline-flex items-center gap-1">
                                  <span>{hadirEff}/{b.total}</span>
                                  {b.alpa > 0 && (
                                    <span className="text-rose-600 dark:text-rose-400 font-bold">· {b.alpa}A</span>
                                  )}
                                  {b.alpa === 0 && (b.sakit > 0 || b.izin > 0) && (
                                    <span className="text-sky-600 dark:text-sky-400 font-semibold">
                                      · {b.sakit > 0 ? `${b.sakit}S` : ''}{b.sakit > 0 && b.izin > 0 ? ' ' : ''}{b.izin > 0 ? `${b.izin}I` : ''}
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          };

                          const renderTotal = (b?: {
                            hadir: number;
                            terlambat: number;
                            sakit: number;
                            izin: number;
                            alpa: number;
                            total: number;
                            persentase: number;
                          }) => {
                            if (!b || b.total === 0) {
                              return <span className="text-slate-400 font-semibold">0/0 (100%)</span>;
                            }
                            const hadirEff = b.hadir + b.terlambat;
                            return (
                              <span
                                className={cn(
                                  'font-black',
                                  b.persentase < 85 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-100'
                                )}
                              >
                                {hadirEff}/{b.total} ({b.persentase}%)
                              </span>
                            );
                          };

                          return (
                            <>
                              {/* KATEGORI 1: GERBANG */}
                              {isGerbangEnabled && semesterData.gerbang && (
                                <>
                                  <tr className="bg-indigo-50/40 dark:bg-indigo-950/20 font-bold text-[10px] text-indigo-700 dark:text-indigo-300">
                                    <td
                                      colSpan={monthCount + 2}
                                      className="px-3 py-1 uppercase tracking-widest border-l-4 border-indigo-500"
                                    >
                                      Pintu Gerbang Sekolah
                                    </td>
                                  </tr>
                                  <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                                    <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3 py-2 font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)]">
                                      <div className="flex items-center gap-1.5 truncate">
                                        <DoorOpen className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                        <span className="truncate">Tap Masuk Gerbang</span>
                                      </div>
                                    </td>
                                    {semesterData.months?.map((mKey) => (
                                      <td
                                        key={`g-${mKey}`}
                                        className="px-2 py-1.5 text-center border-r border-slate-100 dark:border-slate-800/60"
                                      >
                                        {renderCell(semesterData.gerbang?.by_month?.[mKey])}
                                      </td>
                                    ))}
                                    <td className="sm:sticky sm:right-0 z-10 bg-white dark:bg-slate-900 px-3 py-1.5 text-center border-l border-slate-200 dark:border-slate-800 shadow-[-2px_0_5px_-2px_rgba(0,0,0,0.05)] text-[10.5px]">
                                      {renderTotal(semesterData.gerbang)}
                                    </td>
                                  </tr>
                                </>
                              )}

                              {/* KATEGORI 2: PEMBIASAAN */}
                              <tr className="bg-emerald-50/30 dark:bg-emerald-950/20 font-bold text-[10px] text-emerald-700 dark:text-emerald-300">
                                <td
                                  colSpan={monthCount + 2}
                                  className="px-3 py-1 uppercase tracking-widest border-l-4 border-emerald-500"
                                >
                                  Pembiasaan &amp; Kegiatan (Ketarunaan / Dhuha / Upacara / Apel)
                                </td>
                              </tr>
                              <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3 py-2 font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)]">
                                  <div className="flex items-center gap-1.5 truncate">
                                    <BookOpen className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                    <span className="truncate">Sesi Kegiatan / Pembiasaan</span>
                                  </div>
                                </td>
                                {semesterData.months?.map((mKey) => (
                                  <td
                                    key={`p-${mKey}`}
                                    className="px-2 py-1.5 text-center border-r border-slate-100 dark:border-slate-800/60"
                                  >
                                    {renderCell(semesterData.pembiasaan?.by_month?.[mKey])}
                                  </td>
                                ))}
                                <td className="sm:sticky sm:right-0 z-10 bg-white dark:bg-slate-900 px-3 py-1.5 text-center border-l border-slate-200 dark:border-slate-800 shadow-[-2px_0_5px_-2px_rgba(0,0,0,0.05)] text-[10.5px]">
                                  {renderTotal(semesterData.pembiasaan)}
                                </td>
                              </tr>

                              {/* KATEGORI 3: KBM PER MATA PELAJARAN */}
                              <tr className="bg-amber-50/30 dark:bg-amber-950/20 font-bold text-[10px] text-amber-700 dark:text-amber-300">
                                <td
                                  colSpan={monthCount + 2}
                                  className="px-3 py-1 uppercase tracking-widest border-l-4 border-amber-500"
                                >
                                  Sesi Belajar KBM per Mata Pelajaran
                                </td>
                              </tr>
                              {semesterData.subjects?.map((sub) => (
                                <tr
                                  key={sub.mapel_id}
                                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                >
                                  <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3 py-2 font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] max-w-[260px]">
                                    <div className="flex items-center gap-1.5 truncate">
                                      <GraduationCap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                      <span className="truncate" title={sub.nama_mapel}>
                                        {sub.nama_mapel}
                                      </span>
                                    </div>
                                  </td>
                                  {semesterData.months?.map((mKey) => (
                                    <td
                                      key={`${sub.mapel_id}-${mKey}`}
                                      className="px-2 py-1.5 text-center border-r border-slate-100 dark:border-slate-800/60"
                                    >
                                      {renderCell(sub.by_month?.[mKey])}
                                    </td>
                                  ))}
                                  <td className="sm:sticky sm:right-0 z-10 bg-white dark:bg-slate-900 px-3 py-1.5 text-center border-l border-slate-200 dark:border-slate-800 shadow-[-2px_0_5px_-2px_rgba(0,0,0,0.05)] text-[10.5px]">
                                    {renderTotal(sub)}
                                  </td>
                                </tr>
                              ))}
                              {(!semesterData.subjects || semesterData.subjects.length === 0) && (
                                <tr>
                                  <td colSpan={monthCount + 2} className="px-4 py-6 text-center text-slate-400">
                                    Belum ada catatan sesi KBM pada semester ini.
                                  </td>
                                </tr>
                              )}
                            </>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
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
          {(() => {
            const singleSiswaMeta = singleSiswaQuery.data as unknown as {
              kelas_id?: string;
              Kelas?: { id?: string; nama_kelas?: string };
              kelas?: { id?: string; nama_kelas?: string };
              Jurusan?: { nama_jurusan?: string };
              jurusan?: { nama_jurusan?: string };
            } | null;
            const resolvedKelasId =
              propKelasId ||
              semesterData?.kelas_id ||
              singleSiswaMeta?.kelas_id ||
              singleSiswaMeta?.Kelas?.id ||
              singleSiswaMeta?.kelas?.id ||
              undefined;
            const resolvedKelasNama =
              propKelasNama ||
              semesterData?.kelas_nama ||
              singleSiswaMeta?.Kelas?.nama_kelas ||
              singleSiswaMeta?.kelas?.nama_kelas;
            const resolvedJurusanNama =
              propJurusanNama ||
              singleSiswaMeta?.Jurusan?.nama_jurusan ||
              singleSiswaMeta?.jurusan?.nama_jurusan;

            return (
              <TrackingSiswaPrintModal
                isOpen={isPrintModalOpen}
                onClose={() => setIsPrintModalOpen(false)}
                siswaNama={displayStudentName}
                siswaNis={displayStudentNis}
                siswaFoto={displayStudentFoto}
                kelasId={resolvedKelasId}
                kelasNama={resolvedKelasNama}
                jurusanNama={resolvedJurusanNama}
                tahunPelajaranId={tahunPelajaranId}
                semesterId={semesterId}
                bulan={bulan}
                viewMode={viewMode === 'SEMESTER' ? 'SEMESTER' : 'MATRIX'}
                semesterData={semesterData || undefined}
                matrixData={monthData?.mapel_matrix}
                channelSummary={channelSummary}
                waliKelasNama={semesterData?.wali_kelas?.nama_guru || ''}
                waliKelasNip={semesterData?.wali_kelas?.nip || ''}
                batchStudentCount={shouldHideSelector ? 0 : siswaOptions.length}
                onPrintAll={() => {
                  setIsPrintModalOpen(false);
                  setIsBatchPrintOpen(true);
                }}
              />
            );
          })()}
        </Suspense>
      )}

      {/* ── 6b. MODAL CETAK SEKALIGUS SELURUH SISWA ROMBEL ── */}
      {isBatchPrintOpen && (
        <Suspense fallback={null}>
          <TrackingSiswaBatchPrintModal
            isOpen={isBatchPrintOpen}
            onClose={() => setIsBatchPrintOpen(false)}
            kelasId={propKelasId || semesterData?.kelas_id || undefined}
            kelasNama={propKelasNama || semesterData?.kelas_nama || 'Kelas'}
            tahunPelajaranId={tahunPelajaranId}
            semesterId={semesterId}
            viewMode={viewMode === 'SEMESTER' ? 'SEMESTER' : 'MATRIX'}
            bulan={bulan}
            waliKelasNama={semesterData?.wali_kelas?.nama_guru || ''}
            waliKelasNip={semesterData?.wali_kelas?.nip || ''}
            students={siswaOptions?.map((o) => ({ siswa_id: o.value, nama_siswa: o.label }))}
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
