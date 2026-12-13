import React, { useState, useMemo, useCallback, useEffect, lazy, Suspense } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { 
  BookOpen, 
  CalendarCheck, 
  TrendingUp, 
  AlertTriangle, 
  Users, 
  Search, 
  FileSpreadsheet, 
  Printer, 
  Compass, 
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Layers,
  GraduationCap,
  Clock,
  CheckCircle2,
  History,
  ArrowLeft
} from 'lucide-react';
import toast from 'react-hot-toast';
import { cn } from '@/lib/utils';
import { getShortSubjectName } from '@/utils/mapelAbbreviator';

import { Card } from '@/components/ui/Card';
import { Button, Input, Badge, Loader } from '@/components/ui';
import { dropdownApi, type DropdownOption } from '@/api/dropdown.api';
import { getRekapBulananMapel, getRekapSemesterMapel } from '@/api/attendanceGerbang.api';
import { attendanceStagingApi } from '@/api/attendance-staging.api';
import { guruApi } from '@/api/academic.api';
import { listGuruMapel } from '@/api/kurikulum/guru-mapel.api';
import { getJadwalKBM, getMyJadwalKBM } from '@/api/attendance/jadwalKBM.api';
import { toLocalMonth } from '@/utils/attendance/time';
import { exportDataToExcel } from '@/utils/export.utils';
import { useCapabilities } from '@/hooks/useCapabilities';
import type { RekapBulananKelasRow, ViewMode } from '@/components/attendance/rekap/types';
import { RekapPresensiPrintModal } from '@/components/attendance/rekap/RekapPresensiPrintModal';
import { KbmExceptionBackfillModal } from '@/components/attendance/staging/KbmExceptionBackfillModal';

const Table = lazy(() => import('@/components/ui/Table').then(m => ({ default: m.Table })));
const SearchableSelect = lazy(() => import('@/components/ui/SearchableSelect').then(m => ({ default: m.SearchableSelect })));
const TrackingSiswaView = lazy(() =>
  import('@/components/attendance/tracking/TrackingSiswaView').then((m) => ({
    default: m.TrackingSiswaView,
  }))
);

interface StaffRekapMapelTabProps {
  user?: any;
  initialKelasId?: string;
  initialMapelId?: string;
  filterNonce?: number;
}

interface MapelClassCard {
  id: string;
  mapelId: string;
  mapelName: string;
  kelasId: string;
  kelasName: string;
}

const STATUS_BADGE: Record<string, string> = {
  H: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-black',
  T: 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-black',
  S: 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-black',
  I: 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-black',
  D: 'bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-black',
  A: 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-black',
};

export const StaffRekapMapelTab: React.FC<StaffRekapMapelTabProps> = React.memo(({
  user,
  initialKelasId,
  initialMapelId,
  filterNonce,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [trackingTarget, setTrackingTarget] = useState<{ siswaId: string; siswaNama?: string } | null>(null);

  // Filter States
  const [bulan, setBulan] = useState<string>(toLocalMonth());
  const [tahunPelajaranId, setTahunPelajaranId] = useState<string>('');
  const [kelasId, setKelasId] = useState<string>(initialKelasId || '');
  const [mapelId, setMapelId] = useState<string>(initialMapelId || '');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('MATRIX');
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);
  const [isBackfillModalOpen, setIsBackfillModalOpen] = useState<boolean>(false);
  const [unitPengajaranId, setUnitPengajaranId] = useState<string>('');

  useEffect(() => {
    setUnitPengajaranId('');
  }, [kelasId, mapelId]);

  const { isAdmin } = useCapabilities();

  // Guard Status Backfill (Toggle Admin di Attendance Staging)
  const { data: guardStatusRes } = useQuery({
    queryKey: ['attendance-staging-guard'],
    queryFn: () => attendanceStagingApi.getGuardStatus(),
    staleTime: 60 * 1000,
  });
  const isBackfillGuardEnabled = Boolean(guardStatusRes?.data?.enabled);
  const canOpenKbmBackfill = isBackfillGuardEnabled || isAdmin;

  // Pagination
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(25);

  // Shopee Dynamic Scroll Indicator State
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [canScroll, setCanScroll] = useState<boolean>(false);

  const checkScrollable = useCallback(() => {
    const el = scrollContainerRef.current;
    if (el) {
      const isScrollable = el.scrollWidth > el.clientWidth + 4;
      setCanScroll(isScrollable);
      if (isScrollable) {
        const maxScroll = el.scrollWidth - el.clientWidth;
        setScrollProgress(maxScroll > 0 ? el.scrollLeft / maxScroll : 0);
      }
    }
  }, []);

  // 1. Profil Guru Login
  const { data: myGuruData } = useQuery({
    queryKey: ['my-guru-profile-rekap-tab', user?.id],
    queryFn: async () => {
      const res = await guruApi.getMe().catch(() => null);
      if (res?.data) return res.data;
      const allRes = await guruApi.getAll({ limit: 1, ...({ user_id: user?.id } as any) }).catch(() => null);
      return allRes?.data?.[0] || null;
    },
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
  });

  const myGuruId = (user?.guru_profile as any)?.id || (user as any)?.guru_id || myGuruData?.id;

  // 1b. Progres Backfill 1 Semester Guru (Share cache dengan Beranda Guru -> 0 request ganda)
  const { data: myBackfillProgressRes } = useQuery({
    queryKey: ['kbm-backfill-progress', 'mine', myGuruId || ''],
    queryFn: () => attendanceStagingApi.getKbmBackfillProgress({ mine_only: true }),
    enabled: !!myGuruId,
    staleTime: 2 * 60 * 1000,
  });

  const currentPairMissingSessions = useMemo(() => {
    const teacher = myBackfillProgressRes?.data?.teachers?.[0];
    if (!teacher) return 0;
    if (kelasId && mapelId) {
      const matched = teacher.assignments.find(
        (a) => a.kelas_id === kelasId && a.mapel_id === mapelId
      );
      if (matched) return matched.missing_sessions;
    }
    return teacher.missing_sessions;
  }, [myBackfillProgressRes, kelasId, mapelId]);

  const isBackfillUrgent = isBackfillGuardEnabled && currentPairMissingSessions > 0;
  const isBackfillComplete = isBackfillGuardEnabled && Boolean(myBackfillProgressRes?.data?.teachers?.[0]) && currentPairMissingSessions === 0;

  // 2. Dropdown Tahun Pelajaran & Master
  const dropdownsQuery = useQuery({
    queryKey: ['staff-rekap-mapel-dropdowns'],
    queryFn: async () => {
      const [tahun, active, kelas, mapelList] = await Promise.all([
        dropdownApi.getTahunPelajaranForDropdown(),
        dropdownApi.getActiveTahunPelajaran(),
        dropdownApi.getKelasForDropdown(),
        dropdownApi.getMapelForDropdown(),
      ]);
      return {
        tahun: tahun ?? [],
        activeId: active?.id ?? '',
        kelas: kelas ?? [],
        mapel: mapelList ?? []
      };
    },
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (dropdownsQuery.data?.activeId && !tahunPelajaranId) {
      setTahunPelajaranId(dropdownsQuery.data.activeId);
    }
  }, [dropdownsQuery.data, tahunPelajaranId]);

  // 3. Penugasan Guru Mapel + Jadwal KBM Aktif (termasuk Jadwal Manual yang belum tersinkron ke tabel Ploting GuruMapel)
  const { data: assignmentsData, isLoading: loadingAssignments } = useQuery({
    queryKey: ['my-assigned-mapel-kelas', myGuruId, tahunPelajaranId, isAdmin],
    queryFn: async () => {
      const [gmRes, myJadwalRes, adminJadwalRes] = await Promise.all([
        listGuruMapel({
          guru_id: myGuruId,
          ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
        }).catch(() => ({ data: [] })),
        getMyJadwalKBM({
          hari: 'ALL',
          ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
        }).catch(() => ({ data: [] })),
        isAdmin
          ? getJadwalKBM({
              guru_id: myGuruId,
              ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
            }).catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] }),
      ]);

      const gmRows = Array.isArray(gmRes?.data) ? gmRes.data : [];
      const myJadwalRows = Array.isArray(myJadwalRes?.data) ? myJadwalRes.data : [];
      const adminJadwalRows = Array.isArray(adminJadwalRes?.data) ? adminJadwalRes.data : [];

      return {
        guruMapel: gmRows,
        jadwalKbm: [...myJadwalRows, ...adminJadwalRows],
      };
    },
    enabled: !!myGuruId,
    staleTime: 5 * 60 * 1000,
  });

  const mapelCards = useMemo<MapelClassCard[]>(() => {
    const list: MapelClassCard[] = [];
    const seen = new Set<string>();

    const rawMapel = dropdownsQuery.data?.mapel || [];
    const rawKelas = dropdownsQuery.data?.kelas || [];

    type AssignmentRowLike = {
      mapel_id?: string | null;
      kelas_id?: string | null;
      jenis_kegiatan?: string | null;
      Mapel?: { id?: string; nama_mapel?: string } | null;
      mapel?: { id?: string; nama_mapel?: string } | null;
      Kelas?: { id?: string; nama_kelas?: string } | null;
      kelas?: { id?: string; nama_kelas?: string } | null;
    };

    const appendCard = (row: AssignmentRowLike, requireKbm: boolean) => {
      if (requireKbm && row.jenis_kegiatan && String(row.jenis_kegiatan).toUpperCase() !== 'KBM') {
        return;
      }
      const mId = row.mapel_id || row.Mapel?.id || row.mapel?.id;
      const kId = row.kelas_id || row.Kelas?.id || row.kelas?.id;
      const mName = row.Mapel?.nama_mapel || row.mapel?.nama_mapel || rawMapel.find(m => m.value === mId)?.label || 'Mapel';
      const kName = row.Kelas?.nama_kelas || row.kelas?.nama_kelas || rawKelas.find(k => k.value === kId)?.label || 'Kelas';

      if (mId && kId) {
        const key = `${mId}___${kId}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push({ id: key, mapelId: mId, mapelName: mName, kelasId: kId, kelasName: kName });
        }
      }
    };

    const gmRows = (assignmentsData?.guruMapel || []) as AssignmentRowLike[];
    const jadwalRows = (assignmentsData?.jadwalKbm || []) as AssignmentRowLike[];

    gmRows.forEach((a) => appendCard(a, false));
    jadwalRows.forEach((j) => appendCard(j, true));

    return list;
  }, [assignmentsData, dropdownsQuery.data]);

  // Sinkronkan filter langsung saat user mengklik kartu progres kelas-mapel dari Beranda Guru
  useEffect(() => {
    if (initialKelasId && initialMapelId) {
      setKelasId(initialKelasId);
      setMapelId(initialMapelId);
      setPage(1);
    }
  }, [initialKelasId, initialMapelId, filterNonce]);

  // Auto-select kartu pertama jika belum terpilih
  useEffect(() => {
    if (mapelCards.length > 0) {
      const isCurrentValid = mapelCards.some(c => c.mapelId === mapelId && c.kelasId === kelasId);
      if (!isCurrentValid || !mapelId || !kelasId) {
        setMapelId(mapelCards[0].mapelId);
        setKelasId(mapelCards[0].kelasId);
      }
    }
  }, [mapelCards, mapelId, kelasId]);

  // Listener Scroll & Resize untuk Shopee Dynamic Scroll Indicator (Bebas Forced Reflow via ResizeObserver + rAF)
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const rafId = requestAnimationFrame(checkScrollable);
    const resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(checkScrollable);
    });
    resizeObserver.observe(el);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
    };
  }, [checkScrollable, mapelCards.length]);

  const handleSliderScroll = () => {
    const el = scrollContainerRef.current;
    if (el) {
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll > 0) {
        setScrollProgress(Math.min(1, Math.max(0, el.scrollLeft / maxScroll)));
      }
    }
  };

  const scrollSliderBy = useCallback((direction: 'left' | 'right') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const step = Math.max(220, Math.round(el.clientWidth * 0.6));
    el.scrollBy({ left: direction === 'left' ? -step : step, behavior: 'smooth' });
  }, []);

  const trackWidth = 36;
  const capsuleWidth = 14;
  const maxTranslate = Math.max(0, trackWidth - capsuleWidth);
  const capsuleTranslateX = scrollProgress * maxTranslate;

  // 4a. Fetch Data Rekap Presensi Mapel Bulanan (Untuk Matriks Sesi)
  const rekapQuery = useQuery({
    queryKey: ['staff-rekap-mapel-content', kelasId, mapelId, bulan, tahunPelajaranId, unitPengajaranId],
    queryFn: async () => {
      if (!kelasId || !mapelId || !bulan) return null;
      return getRekapBulananMapel({
        kelas_id: kelasId,
        mapel_id: mapelId,
        bulan,
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        unit_pengajaran_id: unitPengajaranId || undefined,
      });
    },
    enabled: Boolean(kelasId && mapelId && bulan && viewMode === 'MATRIX'),
    staleTime: 2 * 60 * 1000,
  });

  // 4b. Fetch Data Rekap Presensi Mapel 1 Semester Penuh (Untuk Akumulasi Rapor)
  const semesterRekapQuery = useQuery({
    queryKey: ['staff-rekap-mapel-semester', kelasId, mapelId, tahunPelajaranId, unitPengajaranId],
    queryFn: async () => {
      if (!kelasId || !mapelId) return null;
      return getRekapSemesterMapel({
        kelas_id: kelasId,
        mapel_id: mapelId,
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        unit_pengajaran_id: unitPengajaranId || undefined,
      });
    },
    enabled: Boolean(kelasId && mapelId && viewMode === 'SUMMARY'),
    staleTime: 2 * 60 * 1000,
  });

  const activeQuery = viewMode === 'SUMMARY' ? semesterRekapQuery : rekapQuery;
  const isLoadingData = activeQuery.isLoading;

  const rawRows: RekapBulananKelasRow[] = useMemo(() => {
    return Array.isArray(activeQuery.data?.data) ? (activeQuery.data.data as RekapBulananKelasRow[]) : [];
  }, [activeQuery.data]);

  const activeCard = useMemo(() => {
    return mapelCards.find(c => c.mapelId === mapelId && c.kelasId === kelasId) || null;
  }, [mapelCards, mapelId, kelasId]);

  const totalSesi = activeQuery.data?.total_sesi ?? 0;
  const guruMapelInfo = activeQuery.data?.guru_mapel || { nama_guru: myGuruData?.nama_guru || user?.full_name, nip: myGuruData?.nip };
  const unitOptions = activeQuery.data?.unit_options || [];
  const dateMeta = (rekapQuery.data as any)?.date_meta || {};
  const waliKelasInfo = activeQuery.data?.wali_kelas || null;
  const namaSemester = (semesterRekapQuery.data as any)?.nama_semester || 'Semester Aktif';

  // Matriks Tanggal 1 Bulan Penuh (1 s.d. 28/29/30/31 sesuai kalender bulan terpilih)
  const fullMonthDays = useMemo(() => {
    if (!bulan) return Array.from({ length: 30 }, (_, i) => i + 1);
    const [yStr, mStr] = bulan.split('-');
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    if (isNaN(year) || isNaN(month)) return Array.from({ length: 30 }, (_, i) => i + 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => i + 1);
  }, [bulan]);

  // Deteksi Hari dalam Seminggu (0 = Minggu)
  const getDayOfWeek = useCallback((day: number) => {
    if (!bulan) return 1;
    const [yStr, mStr] = bulan.split('-');
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    return new Date(year, month - 1, day).getDay();
  }, [bulan]);

  // Filtered Rows berdasarkan Keyword Pencarian
  const filteredRows = useMemo(() => {
    if (!searchKeyword.trim()) return rawRows;
    const q = searchKeyword.toLowerCase().trim();
    return rawRows.filter(r => 
      (r.nama_siswa && r.nama_siswa.toLowerCase().includes(q)) ||
      (r.nis && r.nis.toLowerCase().includes(q))
    );
  }, [rawRows, searchKeyword]);

  // Bento Metrics
  const stats = useMemo(() => {
    const totalStudents = rawRows.length;
    if (totalStudents === 0) {
      return { totalSesi, avgPresence: 0, criticalCount: 0, totalStudents: 0 };
    }

    let totalPercentage = 0;
    let criticalCount = 0;

    rawRows.forEach(r => {
      const sumHadir = (r.HADIR ?? 0) + (r.TERLAMBAT ?? 0);
      const sumTotal = sumHadir + (r.SAKIT ?? 0) + (r.IZIN ?? 0) + (r.ALPA ?? 0);
      const pct = sumTotal > 0 ? (sumHadir / sumTotal) * 100 : 0;
      totalPercentage += pct;
      if (pct < 75) criticalCount++;
    });

    return {
      totalSesi,
      avgPresence: Math.round(totalPercentage / totalStudents),
      criticalCount,
      totalStudents,
    };
  }, [rawRows, totalSesi]);

  // Pagination Rows
  const pagedRows = useMemo(() => {
    return filteredRows.slice((page - 1) * limit, page * limit);
  }, [filteredRows, page, limit]);

  // Export to Excel
  const handleExportExcel = useCallback(() => {
    if (!activeCard || !rawRows.length) {
      toast.error('Tidak ada data presensi untuk diekspor');
      return;
    }
    const isSemester = viewMode === 'SUMMARY';
    const periodeTitle = isSemester ? `1 SEMESTER PENUH (${namaSemester.toUpperCase()})` : bulan;
    const title = `REKAPITULASI PRESENSI MAPEL ${activeCard.mapelName.toUpperCase()} - KELAS ${activeCard.kelasName.toUpperCase()} (${periodeTitle})`;
    const filename = `Rekap_Mapel_${activeCard.mapelName.replace(/[^a-zA-Z0-9]/g, '_')}_${activeCard.kelasName.replace(/[^a-zA-Z0-9]/g, '_')}_${isSemester ? '1_Semester' : bulan}`;
    
    const excelCols = isSemester ? [
      { header: 'No', accessor: (_: unknown, i?: number) => (i ?? 0) + 1, width: 6 },
      { header: 'Nama Siswa', accessor: (r: RekapBulananKelasRow) => r.nama_siswa, width: 28 },
      { header: 'NIS', accessor: (r: RekapBulananKelasRow) => r.nis ?? '-', width: 14 },
      { header: 'Hadir (H)', accessor: (r: RekapBulananKelasRow) => r.HADIR ?? 0, width: 10 },
      { header: 'Sakit (S)', accessor: (r: RekapBulananKelasRow) => r.SAKIT ?? 0, width: 10 },
      { header: 'Izin (I)', accessor: (r: RekapBulananKelasRow) => r.IZIN ?? 0, width: 10 },
      { header: 'Alpa (A)', accessor: (r: RekapBulananKelasRow) => r.ALPA ?? 0, width: 10 },
      { header: 'Terlambat (T)', accessor: (r: RekapBulananKelasRow) => r.TERLAMBAT ?? 0, width: 12 },
      { header: '% Kehadiran', accessor: (r: RekapBulananKelasRow) => {
        const sum = (r.HADIR ?? 0) + (r.IZIN ?? 0) + (r.SAKIT ?? 0) + (r.ALPA ?? 0) + (r.TERLAMBAT ?? 0);
        return sum === 0 ? '0%' : `${Math.round((((r.HADIR ?? 0) + (r.TERLAMBAT ?? 0)) / sum) * 100)}%`;
      }, width: 12 },
      { header: 'Total Poin', accessor: (r: RekapBulananKelasRow) => r.total_poin ?? 0, width: 10 },
    ] : [
      { header: 'No', accessor: (_: unknown, i?: number) => (i ?? 0) + 1, width: 6 },
      { header: 'Nama Siswa', accessor: (r: RekapBulananKelasRow) => r.nama_siswa, width: 28 },
      { header: 'NIS', accessor: (r: RekapBulananKelasRow) => r.nis ?? '-', width: 14 },
      ...fullMonthDays.map(d => ({
        header: `Tgl ${d}`,
        accessor: (r: RekapBulananKelasRow) => r.dailyMap?.[d.toString()] ?? '-',
        width: 6,
      })),
      { header: 'Hadir (H)', accessor: (r: RekapBulananKelasRow) => r.HADIR ?? 0, width: 10 },
      { header: 'Sakit (S)', accessor: (r: RekapBulananKelasRow) => r.SAKIT ?? 0, width: 10 },
      { header: 'Izin (I)', accessor: (r: RekapBulananKelasRow) => r.IZIN ?? 0, width: 10 },
      { header: 'Alpa (A)', accessor: (r: RekapBulananKelasRow) => r.ALPA ?? 0, width: 10 },
      { header: 'Terlambat (T)', accessor: (r: RekapBulananKelasRow) => r.TERLAMBAT ?? 0, width: 12 },
      { header: '% Kehadiran', accessor: (r: RekapBulananKelasRow) => {
        const sum = (r.HADIR ?? 0) + (r.IZIN ?? 0) + (r.SAKIT ?? 0) + (r.ALPA ?? 0) + (r.TERLAMBAT ?? 0);
        return sum === 0 ? '0%' : `${Math.round((((r.HADIR ?? 0) + (r.TERLAMBAT ?? 0)) / sum) * 100)}%`;
      }, width: 12 },
      { header: 'Total Poin', accessor: (r: RekapBulananKelasRow) => r.total_poin ?? 0, width: 10 },
    ];

    exportDataToExcel<RekapBulananKelasRow>(rawRows, excelCols, filename, title);
    toast.success(`Berhasil mengunduh ${filename}.xlsx`);
  }, [activeCard, rawRows, viewMode, bulan, namaSemester, fullMonthDays]);

  // Kolom Tabel
  const tableColumns = useMemo(() => {
    const NamaCell = (v: unknown, row: RekapBulananKelasRow) => (
      <button
        type="button"
        onClick={() => setTrackingTarget({ siswaId: row.siswa_id, siswaNama: row.nama_siswa })}
        className="group/name inline-flex items-center gap-1.5 font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline text-left cursor-pointer transition-all"
        title="Klik untuk Melacak Matriks Presensi Multi-Channel Siswa"
      >
        <span className="truncate max-w-[200px]">{String(v ?? '')}</span>
        <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover/name:opacity-100 group-hover/name:translate-x-0.5 group-hover/name:-translate-y-0.5 transition-all text-indigo-500 shrink-0" />
      </button>
    );

    const PctBadge = (_: unknown, row: RekapBulananKelasRow) => {
      const sum = (row.HADIR ?? 0) + (row.IZIN ?? 0) + (row.SAKIT ?? 0) + (row.ALPA ?? 0) + (row.TERLAMBAT ?? 0);
      const pct = sum === 0 ? 0 : Math.round((((row.HADIR ?? 0) + (row.TERLAMBAT ?? 0)) / sum) * 100);
      return (
        <span className={`font-mono font-black text-xs ${
          pct >= 85 ? 'text-emerald-600 dark:text-emerald-400' :
          pct >= 75 ? 'text-amber-600 dark:text-amber-400' :
          'text-rose-600 dark:text-rose-400'
        }`}>
          {pct}%
        </span>
      );
    };

    const StatusUjianBadge = (_: unknown, row: RekapBulananKelasRow) => {
      const sum = (row.HADIR ?? 0) + (row.IZIN ?? 0) + (row.SAKIT ?? 0) + (row.ALPA ?? 0) + (row.TERLAMBAT ?? 0);
      const pct = sum === 0 ? 0 : Math.round((((row.HADIR ?? 0) + (row.TERLAMBAT ?? 0)) / sum) * 100);
      if (pct >= 85) {
        return <Badge variant="success" className="text-[9.5px] uppercase font-bold py-0.5 px-1.5">Memenuhi</Badge>;
      }
      if (pct >= 75) {
        return <Badge variant="warning" className="text-[9.5px] uppercase font-bold py-0.5 px-1.5">Waspada</Badge>;
      }
      return <Badge variant="destructive" className="text-[9.5px] uppercase font-bold py-0.5 px-1.5">Kritis (&lt;75%)</Badge>;
    };

    const AksiCell = (_: unknown, row: RekapBulananKelasRow) => (
      <button
        type="button"
        onClick={() => setTrackingTarget({ siswaId: row.siswa_id, siswaNama: row.nama_siswa })}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/60 transition-all cursor-pointer shadow-2xs"
        title="Buka Matriks Tracking Multi-Channel Siswa"
      >
        <Compass className="w-3 h-3 text-indigo-500" />
        <span>Lacak</span>
      </button>
    );

    if (viewMode === 'SUMMARY') {
      return [
        { label: 'Nama Siswa', key: 'nama_siswa', render: NamaCell },
        { label: 'NIS', key: 'nis', className: 'text-center font-mono text-xs text-slate-500' },
        { label: 'Hadir', key: 'HADIR', className: 'text-center font-bold text-emerald-600' },
        { label: 'Sakit', key: 'SAKIT', className: 'text-center font-bold text-amber-600' },
        { label: 'Izin', key: 'IZIN', className: 'text-center font-bold text-blue-600' },
        { label: 'Alpa', key: 'ALPA', className: 'text-center font-bold text-rose-600' },
        { label: 'Telat', key: 'TERLAMBAT', className: 'text-center font-bold text-purple-600' },
        { label: '% Kehadiran', key: 'persentase', className: 'text-center', render: PctBadge },
        { label: 'Status Ujian', key: 'status_ujian', className: 'text-center', render: StatusUjianBadge },
        { label: 'Poin', key: 'total_poin', className: 'text-center font-mono text-xs font-black' },
        { label: 'Aksi', key: 'aksi', className: 'text-center w-16', render: AksiCell },
      ];
    }

    // MATRIX MODE (Kalender 1 Bulan Penuh: Tanggal 1 s.d. 28/29/30/31)
    const dayCols = fullMonthDays.map(d => {
      const isSunday = getDayOfWeek(d) === 0;
      return {
        label: d.toString(),
        key: `day_${d}`,
        className: cn(
          'text-center p-0.5 sm:p-1 w-6 sm:w-7 min-w-[24px] sm:min-w-[28px] font-mono text-[11px]',
          isSunday ? 'bg-rose-50/50 dark:bg-rose-950/20 text-rose-500 font-bold' : ''
        ),
        render: (_: unknown, row: RekapBulananKelasRow) => {
          const code = row.dailyMap?.[d.toString()];
          if (!code) {
            return (
              <span className={cn(
                "inline-flex items-center justify-center w-5 h-5 text-[10px]",
                isSunday ? "text-rose-300 dark:text-rose-800" : "text-slate-300 dark:text-slate-700"
              )}>
                {isSunday ? '·' : '—'}
              </span>
            );
          }
          const cls = STATUS_BADGE[code] || 'bg-slate-100 text-slate-600';
          return (
            <span 
              className={cn(
                "inline-flex items-center justify-center w-5 h-5 rounded text-[10px] shadow-2xs font-bold",
                cls
              )}
              title={`Pertemuan Tgl ${d}: ${code}`}
            >
              {code}
            </span>
          );
        }
      };
    });

    return [
      { label: 'Nama Siswa', key: 'nama_siswa', render: NamaCell },
      { label: 'NIS', key: 'nis', className: 'text-center font-mono text-xs text-slate-500' },
      ...dayCols,
      { label: 'H', key: 'HADIR', className: 'text-center font-bold text-emerald-600 text-xs' },
      { label: 'S', key: 'SAKIT', className: 'text-center font-bold text-amber-600 text-xs' },
      { label: 'I', key: 'IZIN', className: 'text-center font-bold text-blue-600 text-xs' },
      { label: 'A', key: 'ALPA', className: 'text-center font-bold text-rose-600 text-xs' },
      { label: 'T', key: 'TERLAMBAT', className: 'text-center font-bold text-purple-600 text-xs' },
      { label: '%', key: 'persentase', className: 'text-center', render: PctBadge },
      { label: 'Syarat', key: 'status_ujian', className: 'text-center', render: StatusUjianBadge },
      { label: 'POIN', key: 'total_poin', className: 'text-center font-mono text-xs font-black' },
      { label: 'Aksi', key: 'aksi', className: 'text-center w-14', render: AksiCell },
    ];
  }, [viewMode, fullMonthDays, getDayOfWeek, navigate]);

  if (trackingTarget) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setTrackingTarget(null)}
              className="h-8 px-3 rounded-xl text-xs font-bold gap-1.5 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Rekap</span>
            </Button>
            {activeCard && (
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                {getShortSubjectName(activeCard.mapelName)} • {activeCard.kelasName}
              </span>
            )}
          </div>
          {trackingTarget.siswaNama && (
            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 truncate">
              {trackingTarget.siswaNama}
            </span>
          )}
        </div>
        <Suspense
          fallback={
            <div className="p-12 flex flex-col items-center justify-center gap-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800">
              <Loader size="md" />
              <span className="text-xs text-slate-500">Memuat matriks tracking presensi siswa...</span>
            </div>
          }
        >
          <TrackingSiswaView
            hideLayout
            hideHeader
            hideScopeBanner
            siswaId={trackingTarget.siswaId}
            initialSiswaNama={trackingTarget.siswaNama}
            kelasId={kelasId || undefined}
            kelasNama={activeCard?.kelasName}
            onClose={() => setTrackingTarget(null)}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* ────────────────────────────────────────────────────────────────── */}
      {/* 1. UNIFIED COMPACT CONTROL CARD (Shopee-Grade High Density)        */}
      {/* ────────────────────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
        {/* BARIS 1: Header + Stat Mini Hairline + Pemilih Bulan */}
        <div className="p-2.5 sm:p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          {/* Sisi Kiri: Title & Subtitle Kompak */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                Rekapitulasi Presensi Mengajar
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                Kehadiran per rombel mapel yang diampu
              </p>
            </div>
          </div>

          {/* Sisi Tengah / Kanan: Hairline Flat Bento Stats & Month Selector */}
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 sm:gap-4">
            {/* 4 Metrik Flat Hairline */}
            <div className="flex items-center divide-x divide-slate-100 dark:divide-slate-800/80 bg-slate-50 dark:bg-slate-800/50 rounded-xl px-2 py-1 border border-slate-100 dark:border-slate-800">
              <div className="px-2 sm:px-2.5 flex items-center gap-1.5" title={viewMode === 'SUMMARY' ? 'Sesi Terlaksana 1 Semester Penuh' : 'Sesi Terlaksana Bulan Ini'}>
                <CalendarCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">Sesi:</span>
                <span className="text-xs font-bold font-mono text-slate-900 dark:text-white">{stats.totalSesi}</span>
              </div>
              <div className="px-2 sm:px-2.5 flex items-center gap-1.5" title="Rata-rata Kehadiran Kelas">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">Rata2:</span>
                <span className="text-xs font-bold font-mono text-emerald-600 dark:text-emerald-400">{stats.avgPresence}%</span>
              </div>
              <div className="px-2 sm:px-2.5 flex items-center gap-1.5" title="Siswa Perlu Perhatian Khusus (<75%)">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">Perhatian:</span>
                <span className="text-xs font-bold font-mono text-rose-600 dark:text-rose-400">{stats.criticalCount}</span>
              </div>
              <div className="px-2 sm:px-2.5 flex items-center gap-1.5" title="Total Siswa di Rombel">
                <Users className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">Siswa:</span>
                <span className="text-xs font-bold font-mono text-slate-900 dark:text-white">{stats.totalStudents}</span>
              </div>
            </div>

            {/* Pemilih Periode / Semester Badge */}
            <div className="flex items-center gap-1.5 shrink-0">
              {viewMode === 'SUMMARY' ? (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-bold shadow-2xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
                  <span>1 Semester Penuh</span>
                  <span className="text-[10px] font-mono opacity-75 font-semibold">({namaSemester})</span>
                </div>
              ) : (
                <>
                  <span className="text-[11px] font-semibold text-slate-400 hidden sm:inline">Bulan:</span>
                  <Input
                    type="month"
                    value={bulan}
                    onChange={e => setBulan(e.target.value)}
                    className="h-7 w-32 rounded-lg bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-xs font-bold shadow-2xs py-0"
                  />
                </>
              )}
            </div>
          </div>
        </div>

        {/* BARIS 2: Horizontal Capsule Pill Slider (Mapel & Kelas Ramping) */}
        <div className="px-2.5 sm:px-3 py-2 bg-slate-50/50 dark:bg-slate-800/20">
          {loadingAssignments ? (
            <div className="h-8 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
          ) : mapelCards.length > 0 ? (
            <div className="relative w-full">
              <div className="flex items-center gap-1.5">
                {canScroll && (
                  <button
                    type="button"
                    onClick={() => scrollSliderBy('left')}
                    disabled={scrollProgress <= 0.01}
                    aria-label="Geser daftar mapel ke kiri"
                    title="Geser ke kiri"
                    className="h-8 w-7 shrink-0 inline-flex items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 dark:hover:bg-indigo-950/50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors shadow-2xs cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}
                <div
                  ref={scrollContainerRef}
                  onScroll={handleSliderScroll}
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                  className="flex-1 min-w-0 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar scrollbar-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-0.5 scroll-smooth"
                >
                {mapelCards.map(card => {
                  const isActive = card.mapelId === mapelId && card.kelasId === kelasId;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        setMapelId(card.mapelId);
                        setKelasId(card.kelasId);
                      }}
                      className={cn(
                        "group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs transition-all duration-150 shrink-0 cursor-pointer select-none active:scale-95",
                        isActive
                          ? "bg-indigo-600 text-white font-bold shadow-xs ring-1 ring-indigo-500"
                          : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium border border-slate-200/70 dark:border-slate-700/70 hover:border-indigo-200 dark:hover:border-indigo-800 hover:bg-slate-50 dark:hover:bg-slate-800/80 shadow-2xs"
                      )}
                    >
                      <GraduationCap className={cn("w-3.5 h-3.5 shrink-0", isActive ? "text-white" : "text-indigo-500")} />
                      <span className="truncate max-w-[120px]" title={card.mapelName}>
                        {getShortSubjectName(card.mapelName)}
                      </span>
                      <span className={cn(
                        "text-[10px] font-bold px-1.5 py-0.2 rounded-md leading-none",
                        isActive ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400"
                      )}>
                        {card.kelasName}
                      </span>
                      {isActive && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0 animate-in zoom-in-75" />}
                    </button>
                  );
                })}
                </div>
                {canScroll && (
                  <button
                    type="button"
                    onClick={() => scrollSliderBy('right')}
                    disabled={scrollProgress >= 0.99}
                    aria-label="Geser daftar mapel ke kanan"
                    title="Geser ke kanan"
                    className="h-8 w-7 shrink-0 inline-flex items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 dark:hover:bg-indigo-950/50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors shadow-2xs cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Dynamic Capsule Scroll Indicator */}
              {canScroll && (
                <div className="flex justify-center items-center pt-1.5">
                  <div
                    style={{ width: `${trackWidth}px` }}
                    className="h-0.5 bg-slate-200 dark:bg-slate-700/80 rounded-full relative overflow-hidden"
                  >
                    <div
                      style={{
                        width: `${capsuleWidth}px`,
                        transform: `translateX(${capsuleTranslateX}px)`,
                      }}
                      className="h-full rounded-full transition-transform duration-75 ease-out bg-indigo-500 dark:bg-indigo-400"
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-1.5 px-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300 text-xs font-medium">
              Belum ada data penugasan mengajar di sistem untuk akun Anda. Silakan hubungi bagian Kurikulum.
            </div>
          )}
        </div>

        {/* BARIS 3: Toolbar Kontrol View Mode, Search Siswa, & Ekspor */}
        <div className="p-2 sm:p-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Switcher Mode: Matriks Sesi vs Akumulasi Rapor */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 h-7.5">
              <button
                type="button"
                onClick={() => setViewMode('MATRIX')}
                className={cn(
                  "px-2.5 py-1 text-[11px] rounded-md font-semibold transition-all cursor-pointer",
                  viewMode === 'MATRIX'
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs font-bold"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                Matriks Sesi
              </button>
              <button
                type="button"
                onClick={() => setViewMode('SUMMARY')}
                className={cn(
                  "px-2.5 py-1 text-[11px] rounded-md font-semibold transition-all cursor-pointer",
                  viewMode === 'SUMMARY'
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs font-bold"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                Akumulasi Rapor
              </button>
            </div>

            {/* Filter Opsional Unit Pengajaran (jika mapel diampu multi-unit) */}
            {unitOptions.length > 1 && (
              <select
                value={unitPengajaranId}
                onChange={(e) => setUnitPengajaranId(e.target.value)}
                aria-label="Filter Unit Pengajaran"
                className="h-7.5 px-2.5 text-[11px] font-semibold rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                <option value="">Semua Unit (Gabungan)</option>
                {unitOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    Unit: {u.nama_unit}{u.guru_nama ? ` (${u.guru_nama})` : ''}
                  </option>
                ))}
              </select>
            )}

            {/* Input Search Siswa */}
            <div className="relative min-w-[180px] sm:min-w-[220px] flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="text"
                placeholder="Cari siswa atau NIS..."
                value={searchKeyword}
                onChange={e => setSearchKeyword(e.target.value)}
                className="h-7.5 pl-8 text-xs font-medium rounded-lg bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 shadow-2xs w-full py-0"
              />
            </div>
          </div>

          {/* Tombol Backfill Semester, Ekspor Excel & Cetak PDF */}
          <div className="flex items-center gap-1.5 self-end md:self-auto">
            {canOpenKbmBackfill && (
              <Button
                onClick={() => setIsBackfillModalOpen(true)}
                variant="outline"
                size="sm"
                title={
                  isBackfillUrgent
                    ? `Urgent: Masih kurang ${currentPairMissingSessions} sesi kehadiran pada semester ini. Klik untuk melengkapi Backfill.`
                    : isBackfillGuardEnabled
                    ? 'Rekap Backfill Kehadiran KBM 1 Semester (Sudah Tuntas)'
                    : 'Izin Backfill sedang dikunci Admin (Klik untuk mengatur toggle)'
                }
                className={cn(
                  'relative h-7.5 rounded-lg text-xs px-2.5 cursor-pointer transition-all',
                  isBackfillUrgent
                    ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500 font-extrabold shadow-md shadow-amber-500/40 ring-2 ring-amber-400/60 animate-pulse'
                    : isBackfillComplete
                    ? 'border-emerald-200 dark:border-emerald-800/80 text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/80 font-semibold shadow-2xs'
                    : isBackfillGuardEnabled
                    ? 'border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300 bg-indigo-50/60 dark:bg-indigo-950/30 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/40 font-semibold shadow-2xs'
                    : 'border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-100/70 font-semibold shadow-2xs'
                )}
              >
                {isBackfillUrgent && (
                  <span className="relative flex h-2 w-2 mr-1.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-90" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
                  </span>
                )}
                {isBackfillComplete ? (
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <History className="w-3.5 h-3.5 mr-1" />
                )}
                <span>
                  {isBackfillUrgent
                    ? `Backfill Semester (-${currentPairMissingSessions})`
                    : 'Backfill Semester'}
                </span>
              </Button>
            )}
            <Button
              onClick={handleExportExcel}
              disabled={!rawRows.length}
              variant="outline"
              size="sm"
              className="h-7.5 rounded-lg font-semibold text-xs px-2.5 shadow-2xs cursor-pointer border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-800"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 mr-1 text-emerald-600" />
              <span>Excel</span>
            </Button>
            <Button
              onClick={() => setIsPrintModalOpen(true)}
              disabled={!rawRows.length}
              variant="outline"
              size="sm"
              className="h-7.5 rounded-lg font-semibold text-xs px-2.5 shadow-2xs cursor-pointer border-rose-200 dark:border-rose-900/50 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <Printer className="w-3.5 h-3.5 mr-1" />
              <span>Cetak PDF</span>
            </Button>
          </div>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────────────── */}
      {/* 4. TABEL REKAP PRESENSI MAPEL (RESPONSIVE NO-SCROLL MATRIX)        */}
      {/* ────────────────────────────────────────────────────────────────── */}
      <Card className="bg-white dark:bg-slate-900 rounded-2xl border-slate-200/80 dark:border-slate-800 p-0 shadow-2xs overflow-hidden">
        <Suspense fallback={<div className="p-12 text-center"><Loader size="lg" /></div>}>
          {isLoadingData ? (
            <div className="p-10 space-y-3 animate-pulse">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-8 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
              ))}
            </div>
          ) : viewMode === 'MATRIX' ? (
            /* ── VIEW 1: MATRIX SESI (FIT 100% WIDTH TANPA SCROLL HORIZONTAL) ── */
            <div className="w-full overflow-hidden">
              <table className="w-full table-fixed border-collapse select-none">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                    {/* Kolom Siswa (Nama + NIS) */}
                    <th className="text-left py-2 px-2.5 font-bold uppercase tracking-wider w-[18%] sm:w-[20%]">
                      Siswa
                    </th>

                    {/* 30/31 Kolom Tanggal Kalender (Propsional Rata 1 Bulan) */}
                    {fullMonthDays.map(d => {
                      const isSunday = getDayOfWeek(d) === 0;
                      const dMeta = dateMeta[String(d)];
                      const metaTitle = dMeta
                        ? [dMeta.unit_nama ? `Unit: ${dMeta.unit_nama}` : '', dMeta.guru_nama ? `Guru: ${dMeta.guru_nama}` : '']
                            .filter(Boolean)
                            .join(' • ')
                        : undefined;
                      return (
                        <th
                          key={d}
                          title={metaTitle}
                          className={cn(
                            "text-center py-2 px-0 font-mono font-bold border-l border-slate-100 dark:border-slate-800/50",
                            isSunday && "bg-rose-50/70 dark:bg-rose-950/30 text-rose-500"
                          )}
                          title={`Tanggal ${d}`}
                        >
                          {d}
                        </th>
                      );
                    })}

                    {/* Kolom Total Kehadiran Ringkas */}
                    <th className="text-center py-2 px-0 font-bold text-emerald-600 border-l border-slate-200 dark:border-slate-800 w-[2.6%] sm:w-[2.4%]" title="Hadir (H)">H</th>
                    <th className="text-center py-2 px-0 font-bold text-amber-600 border-l border-slate-100 dark:border-slate-800/50 w-[2.6%] sm:w-[2.4%]" title="Sakit (S)">S</th>
                    <th className="text-center py-2 px-0 font-bold text-blue-600 border-l border-slate-100 dark:border-slate-800/50 w-[2.6%] sm:w-[2.4%]" title="Izin (I)">I</th>
                    <th className="text-center py-2 px-0 font-bold text-rose-600 border-l border-slate-100 dark:border-slate-800/50 w-[2.6%] sm:w-[2.4%]" title="Alpa (A)">A</th>
                    <th className="text-center py-2 px-0 font-bold text-purple-600 border-l border-slate-100 dark:border-slate-800/50 w-[2.6%] sm:w-[2.4%]" title="Terlambat (T)">T</th>
                    <th className="text-center py-2 px-0.5 font-bold text-slate-700 dark:text-slate-300 border-l border-slate-200 dark:border-slate-800 w-[3.8%] sm:w-[3.5%]" title="Persentase Kehadiran">%</th>
                    <th className="text-center py-2 px-0.5 font-bold text-indigo-600 dark:text-indigo-400 border-l border-slate-200 dark:border-slate-800 w-[3.8%] sm:w-[3.5%]" title="Akumulasi Poin Kehadiran">POIN</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {pagedRows.length === 0 ? (
                    <tr>
                      <td colSpan={fullMonthDays.length + 8} className="text-center py-12 text-xs text-slate-400 font-medium">
                        {kelasId && mapelId ? 'Tidak ada catatan presensi KBM pada bulan ini.' : 'Silakan pilih kelas dan mata pelajaran yang Anda ampu.'}
                      </td>
                    </tr>
                  ) : (
                    pagedRows.map((row, idx) => {
                      const sum = (row.HADIR ?? 0) + (row.IZIN ?? 0) + (row.SAKIT ?? 0) + (row.ALPA ?? 0) + (row.TERLAMBAT ?? 0);
                      const pct = sum === 0 ? 0 : Math.round((((row.HADIR ?? 0) + (row.TERLAMBAT ?? 0)) / sum) * 100);
                      return (
                        <tr key={row.siswa_id || idx} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                          {/* Nama Siswa + NIS di bawahnya */}
                          <td className="py-1 px-2.5 truncate">
                            <button
                              type="button"
                              onClick={() => setTrackingTarget({ siswaId: row.siswa_id, siswaNama: row.nama_siswa })}
                              className="group inline-flex items-center gap-1 font-bold text-xs text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer truncate max-w-full text-left"
                              title={`Lacak presensi multi-channel: ${row.nama_siswa}`}
                            >
                              <span className="truncate">{row.nama_siswa}</span>
                              <ArrowUpRight className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 text-indigo-500 shrink-0" />
                            </button>
                            <div className="font-mono text-[9px] text-slate-400 leading-none mt-0.5">
                              {row.nis || '-'}
                            </div>
                          </td>

                          {/* 30/31 Hari Kolom Grid */}
                          {fullMonthDays.map(d => {
                            const isSunday = getDayOfWeek(d) === 0;
                            const code = row.dailyMap?.[d.toString()];
                            const badgeCls = code ? (STATUS_BADGE[code] || 'bg-slate-100 text-slate-600') : '';
                            return (
                              <td
                                key={d}
                                className={cn(
                                  "py-1 px-0 text-center border-l border-slate-100 dark:border-slate-800/40",
                                  isSunday && "bg-rose-50/40 dark:bg-rose-950/20"
                                )}
                              >
                                {code ? (
                                  <span
                                    className={cn(
                                      "w-4 h-4 sm:w-4.5 sm:h-4.5 rounded text-[9px] font-bold inline-flex items-center justify-center mx-auto leading-none shadow-2xs",
                                      badgeCls
                                    )}
                                    title={`Tgl ${d}: ${code}`}
                                  >
                                    {code}
                                  </span>
                                ) : (
                                  <span className={cn("text-[9px]", isSunday ? "text-rose-200 dark:text-rose-900" : "text-slate-300 dark:text-slate-700")}>
                                    {isSunday ? '·' : '—'}
                                  </span>
                                )}
                              </td>
                            );
                          })}

                          {/* Rekap H, S, I, A, T */}
                          <td className="py-1 px-0 text-center font-mono font-bold text-xs text-emerald-600 border-l border-slate-200 dark:border-slate-800">{row.HADIR ?? 0}</td>
                          <td className="py-1 px-0 text-center font-mono font-bold text-xs text-amber-600 border-l border-slate-100 dark:border-slate-800/40">{row.SAKIT ?? 0}</td>
                          <td className="py-1 px-0 text-center font-mono font-bold text-xs text-blue-600 border-l border-slate-100 dark:border-slate-800/40">{row.IZIN ?? 0}</td>
                          <td className="py-1 px-0 text-center font-mono font-bold text-xs text-rose-600 border-l border-slate-100 dark:border-slate-800/40">{row.ALPA ?? 0}</td>
                          <td className="py-1 px-0 text-center font-mono font-bold text-xs text-purple-600 border-l border-slate-100 dark:border-slate-800/40">{row.TERLAMBAT ?? 0}</td>

                          {/* % Kehadiran */}
                          <td className="py-1 px-0.5 text-center font-mono font-bold text-xs border-l border-slate-200 dark:border-slate-800">
                            <span className={
                              pct >= 85 ? 'text-emerald-600 dark:text-emerald-400' :
                              pct >= 75 ? 'text-amber-600 dark:text-amber-400' :
                              'text-rose-600 dark:text-rose-400'
                            }>
                              {pct}%
                            </span>
                          </td>

                          {/* Poin Kedisiplinan */}
                          <td className="py-1 px-0.5 text-center font-mono font-bold text-xs border-l border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                            {row.total_poin ?? 0}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>

              {/* Pagination Bar Ramping */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-3 py-2 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-800/30 text-xs">
                <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                  <span>Menampilkan {filteredRows.length > 0 ? (page - 1) * limit + 1 : 0} - {Math.min(page * limit, filteredRows.length)} dari {filteredRows.length} Siswa</span>
                  <select
                    value={limit}
                    onChange={e => { setLimit(Number(e.target.value)); setPage(1); }}
                    className="h-6.5 px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                  >
                    {[10, 25, 50, 100].map(opt => (
                      <option key={opt} value={opt}>{opt} / hal</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    className="h-6.5 px-2 text-xs rounded-lg"
                  >
                    Sebelumnya
                  </Button>
                  <span className="font-mono text-xs px-2 font-bold text-slate-700 dark:text-slate-300">
                    {page} / {Math.max(1, Math.ceil(filteredRows.length / limit))}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= Math.ceil(filteredRows.length / limit)}
                    onClick={() => setPage(p => p + 1)}
                    className="h-6.5 px-2 text-xs rounded-lg"
                  >
                    Berikutnya
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            /* ── VIEW 2: AKUMULASI RAPOR (TABLE BIASA DENGAN POIN & STATUS UJIAN) ── */
            <div className="p-2">
              <Table
                columns={tableColumns}
                data={pagedRows}
                loading={isLoadingData}
                emptyMessage={kelasId && mapelId ? (viewMode === 'SUMMARY' ? 'Tidak ada catatan presensi KBM pada semester ini.' : 'Tidak ada catatan presensi KBM pada bulan ini.') : 'Silakan pilih kelas dan mata pelajaran yang Anda ampu.'}
                compact
                className="border-none"
                pagination={{
                  currentPage: page,
                  totalPages: Math.ceil(filteredRows.length / limit),
                  totalItems: filteredRows.length,
                  itemsPerPage: limit,
                  onPageChange: setPage,
                  onLimitChange: (l) => { setLimit(l); setPage(1); },
                }}
              />
            </div>
          )}
        </Suspense>
      </Card>

      {/* ────────────────────────────────────────────────────────────────── */}
      {/* 5. MODAL CETAK PDF UNIVERSAL DOCUMENT (TRUE WYSIWYG)               */}
      {/* ────────────────────────────────────────────────────────────────── */}
      {isPrintModalOpen && (
        <RekapPresensiPrintModal
          isOpen={isPrintModalOpen}
          onClose={() => setIsPrintModalOpen(false)}
          kelasId={kelasId}
          kelasNama={activeCard?.kelasName || 'Kelas'}
          mapelNama={activeCard?.mapelName || 'Mata Pelajaran'}
          guruMapelNama={guruMapelInfo?.nama_guru}
          guruMapelNip={guruMapelInfo?.nip || undefined}
          waliKelasNama={waliKelasInfo?.nama_guru}
          waliKelasNip={waliKelasInfo?.nip || undefined}
          tahunPelajaran={dropdownsQuery.data?.tahun.find(t => t.value === tahunPelajaranId)?.label}
          bulan={bulan}
          periodeLabel={viewMode === 'SUMMARY' ? `1 Semester (${namaSemester})` : undefined}
          viewMode={viewMode}
          rows={rawRows}
          dayNumbers={fullMonthDays}
        />
      )}

      {/* ────────────────────────────────────────────────────────────────── */}
      {/* 6. MODAL BACKFILL KEHADIRAN KBM 1 SEMESTER (METODE PENGECUALIAN)   */}
      {/* ────────────────────────────────────────────────────────────────── */}
      {isBackfillModalOpen && (
        <KbmExceptionBackfillModal
          isOpen={isBackfillModalOpen}
          onClose={() => setIsBackfillModalOpen(false)}
          defaultKelasId={kelasId || undefined}
          defaultMapelId={mapelId || undefined}
          onSuccess={() => {
            rekapQuery.refetch();
            semesterRekapQuery.refetch();
            queryClient.invalidateQueries({ queryKey: ['kbm-backfill-progress'] });
            queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
          }}
        />
      )}
    </div>
  );
});

StaffRekapMapelTab.displayName = 'StaffRekapMapelTab';
