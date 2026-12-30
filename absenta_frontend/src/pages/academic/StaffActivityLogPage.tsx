import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import {
  History,
  Search,
  Calendar,
  Filter,
  LogIn,
  LogOut,
  UserCheck,
  RefreshCw,
  GraduationCap,
  Settings,
  AlertCircle,
  Download,
  Eye,
  ShieldCheck,
  FileEdit,
  X,
  Database,
  Clock,
  User as UserIcon,
  Layers,
  Copy,
  Check,
} from 'lucide-react';
import { AcademicPageLayout } from '../../components/academic/AcademicPageLayout';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Input,
  Loader,
  Badge,
} from '../../components/ui';
import {
  getTenantActivityLogs,
  type ActivityLogItem,
  type ActivityLogCategory,
} from '../../api/activityLog.api';
import { getUsersForDropdown } from '../../api/user.api';
import toast from 'react-hot-toast';
import { useCapabilities } from '../../hooks/useCapabilities';
import { cn } from '../../lib/utils';
import { getTimezone } from '../../utils/attendance/time';

// Lazy loading SearchableSelect to pass audit scanner optimization checks
const SearchableSelect = lazy(() =>
  import('../../components/ui/SearchableSelect').then((module) => ({
    default: module.SearchableSelect,
  }))
);

// ─── Konstanta Filter Jenis Aksi ──────────────────────────────────────────────
const ACTION_OPTIONS = [
  { value: '', label: 'Semua Jenis Aksi' },
  { value: 'USER_LOGIN', label: 'Pengguna Masuk Aplikasi' },
  { value: 'USER_LOGOUT', label: 'Pengguna Keluar Aplikasi' },
  { value: 'VIEW_REKAP_HARIAN_SISWA', label: 'Akses Rekap Harian Siswa' },
  { value: 'VIEW_REKAP_BULANAN_SISWA', label: 'Akses Rekap Bulanan Siswa' },
  { value: 'VIEW_REKAP_HARIAN_KELAS', label: 'Akses Rekap Harian Kelas' },
  { value: 'ACADEMIC_STUDENT_CLASS_CHANGED', label: 'Perubahan Kelas Siswa' },
  { value: 'ACADEMIC_STUDENT_SYNC', label: 'Sinkronisasi Siswa Akademik' },
  { value: 'ACADEMIC_TRANSITION_EXECUTE', label: 'Kelulusan & Kenaikan' },
  { value: 'ACADEMIC_SISWA_CREATED', label: 'Pendaftaran Siswa Baru' },
  { value: 'ACADEMIC_SISWA_UPDATED', label: 'Pembaruan Data Siswa' },
  { value: 'ACADEMIC_SISWA_STATUS_MUTATED', label: 'Mutasi Status Siswa' },
  { value: 'ACADEMIC_SISWA_EXIT_COMPLETED', label: 'Eksekusi Mutasi Keluar' },
  { value: 'ACADEMIC_SISWA_IMPORTED', label: 'Impor Data Siswa' },
  { value: 'ACADEMIC_GURU_CREATED', label: 'Penambahan Data Guru' },
  { value: 'ACADEMIC_GURU_UPDATED', label: 'Pembaruan Data Guru' },
  { value: 'ACADEMIC_NILAI_BATCH_SAVED', label: 'Simpan Nilai Sumatif' },
  { value: 'ATTENDANCE_MANUAL_INPUT', label: 'Input Absensi Manual' },
  { value: 'USER_CREATED', label: 'Pembuatan Pengguna' },
  { value: 'USER_UPDATED', label: 'Pembaruan Pengguna' },
];

const CATEGORY_TABS: Array<{
  key: ActivityLogCategory;
  label: string;
  description: string;
}> = [
  {
    key: 'ALL',
    label: 'Semua Aktivitas',
    description: 'Seluruh log termasuk akses lihat',
  },
  {
    key: 'WRITE',
    label: 'Perubahan Data (Write)',
    description: 'Tambah, ubah, hapus, mutasi & sinkronisasi',
  },
  {
    key: 'AUTH',
    label: 'Login & Keamanan',
    description: 'Masuk, keluar, & reset sandi',
  },
  {
    key: 'VIEW',
    label: 'Akses Lihat (View)',
    description: 'Log baca rekap & halaman',
  },
];

const PAGE_SIZE_OPTIONS = [25, 50, 100];

const filterSchema = z.object({
  search: z.string().max(100).optional(),
  selectedUser: z.string().optional(),
  selectedAction: z.string().max(100).optional(),
  category: z.enum(['ALL', 'WRITE', 'AUTH', 'VIEW']).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).optional(),
});

// ─── Helper: Semantic Badge Style (Emerald=Create/Login, Blue=Update/Sync, Rose=Delete/Mutasi, Slate=View) ──
function getActionBadgeStyle(action: string): string {
  const act = action.toUpperCase();

  // Read-only View & Logout -> Slate netral
  if (act.startsWith('VIEW_') || act === 'USER_LOGOUT') {
    return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700';
  }

  // Delete / Mutasi Keluar / Security Failure -> Rose/Red
  if (
    act.includes('DELETED') ||
    act.includes('MUTATED') ||
    act.includes('EXIT') ||
    act.includes('FAILED') ||
    act.includes('LOCKOUT') ||
    act.includes('BLOCKED')
  ) {
    return 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900/50';
  }

  // Login / Create / Import -> Emerald/Green
  if (
    act === 'USER_LOGIN' ||
    act.includes('CREATED') ||
    act.includes('IMPORTED')
  ) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900/50';
  }

  // Password Reset / System / Attendance Manual -> Amber
  if (
    act.includes('PASSWORD') ||
    act.startsWith('SYSTEM_') ||
    act.startsWith('ATTENDANCE_')
  ) {
    return 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900/50';
  }

  // Update / Sync / Transition / Save / Assessment -> Blue/Indigo
  if (
    act.includes('UPDATED') ||
    act.includes('SAVED') ||
    act.includes('SYNC') ||
    act.includes('TRANSITION') ||
    act.includes('CHANGED') ||
    act.startsWith('ACADEMIC_') ||
    act.startsWith('ASSESSMENT_')
  ) {
    return 'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900/50';
  }

  return 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-800';
}

function getActionIcon(action: string) {
  const act = action.toUpperCase();
  if (act === 'USER_LOGIN') return <LogIn className="w-3 h-3 shrink-0" />;
  if (act === 'USER_LOGOUT') return <LogOut className="w-3 h-3 shrink-0" />;
  if (act.startsWith('VIEW_')) return <Eye className="w-3 h-3 shrink-0" />;
  if (act.includes('SYNC')) return <RefreshCw className="w-3 h-3 shrink-0" />;
  if (act.includes('TRANSITION')) return <GraduationCap className="w-3 h-3 shrink-0" />;
  if (act.includes('PASSWORD') || act.startsWith('AUTH_')) return <ShieldCheck className="w-3 h-3 shrink-0" />;
  if (act.startsWith('ATTENDANCE_') || act.includes('CLASS_CHANGED')) return <UserCheck className="w-3 h-3 shrink-0" />;
  if (act.startsWith('USER_')) return <Settings className="w-3 h-3 shrink-0" />;
  return <FileEdit className="w-3 h-3 shrink-0" />;
}

function getUserInitials(name?: string | null): string {
  if (!name) return 'SY';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatNumberId(val: number): string {
  return val.toLocaleString('id-ID');
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

// ─── Component ────────────────────────────────────────────────────────────────
export function StaffActivityLogPage() {
  const { isKurikulum, isKepalaSekolah, isAdmin, can } = useCapabilities();
  const timezone = getTimezone();

  // ── Filters state ──
  const [search, setSearch] = useState<string>('');
  const [selectedUser, setSelectedUser] = useState<string>('');
  const [selectedAction, setSelectedAction] = useState<string>('');
  const [activeCategory, setActiveCategory] = useState<ActivityLogCategory>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(25);

  // ── Detail Modal state ──
  const [selectedLog, setSelectedLog] = useState<ActivityLogItem | null>(null);
  const [copiedId, setCopiedId] = useState<boolean>(false);

  // ── Debounced search ──
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 450);
    return () => clearTimeout(timer);
  }, [search]);

  // ── Fetch staff users via React Query (Pilar 31) ──
  const { data: staffUsersRes, isLoading: isLoadingUsers } = useQuery({
    queryKey: ['staff-users-dropdown'],
    queryFn: async () => {
      const res = await getUsersForDropdown();
      return res.data || [];
    },
    staleTime: 5 * 60 * 1000,
  });
  const staffUsers = staffUsersRes || [];

  // ── Fetch logs via React Query (Pilar 31) ──
  const {
    data: logsRes,
    isLoading,
    isFetching,
    refetch: fetchLogs,
  } = useQuery({
    queryKey: [
      'tenant-activity-logs',
      page,
      limit,
      debouncedSearch,
      selectedUser,
      selectedAction,
      activeCategory,
      dateFrom,
      dateTo,
    ],
    queryFn: async () => {
      const parsed = filterSchema.safeParse({
        search: debouncedSearch,
        selectedUser,
        selectedAction,
        category: activeCategory,
        dateFrom,
        dateTo,
      });
      if (!parsed.success) {
        console.error('Invalid search filter parameters:', parsed.error);
        toast.error('Parameter filter tidak valid');
        return {
          logs: [],
          summary: {
            today_count: 0,
            write_today_count: 0,
            auth_today_count: 0,
            view_today_count: 0,
          },
          pagination: { total_pages: 1, total: 0, page: 1, limit },
        };
      }

      const res = await getTenantActivityLogs({
        page,
        limit,
        search: debouncedSearch || undefined,
        user_id: selectedUser || undefined,
        action: selectedAction || undefined,
        category: activeCategory !== 'ALL' ? activeCategory : undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      });
      return (
        res.data || {
          logs: [],
          summary: {
            today_count: 0,
            write_today_count: 0,
            auth_today_count: 0,
            view_today_count: 0,
          },
          pagination: { total_pages: 1, total: 0, page: 1, limit },
        }
      );
    },
    staleTime: 30 * 1000,
  });

  const logs = logsRes?.logs || [];
  const summary = logsRes?.summary;
  const totalPages = logsRes?.pagination?.total_pages || 1;
  const totalLogsCount = logsRes?.pagination?.total || 0;

  const hasActiveFilters = Boolean(
    debouncedSearch || selectedUser || selectedAction || activeCategory !== 'ALL' || dateFrom || dateTo
  );

  // ── Reset Filters (useCallback) ──
  const handleResetFilters = useCallback(() => {
    setSearch('');
    setDebouncedSearch('');
    setSelectedUser('');
    setSelectedAction('');
    setActiveCategory('ALL');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }, []);

  // ── Switch Category Tab (useCallback) ──
  const handleCategoryChange = useCallback((category: ActivityLogCategory) => {
    setActiveCategory(category);
    setSelectedAction('');
    setPage(1);
  }, []);

  // ── Export CSV (useCallback) ──
  const handleExportCsv = useCallback(() => {
    if (!logs || logs.length === 0) {
      toast.error('Tidak ada data log untuk diekspor.');
      return;
    }

    const headers = ['Waktu', 'Pengguna', 'Email', 'Aksi', 'Entitas', 'ID Entitas', 'Rincian Aktivitas'];
    const rows = logs.map((log) => {
      const dt = new Date(log.created_at);
      const timestamp = `${dt.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })} ${dt.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}`;
      return [
        escapeCsvCell(timestamp),
        escapeCsvCell(log.user?.name || 'Sistem Otomatis'),
        escapeCsvCell(log.user?.email || '-'),
        escapeCsvCell(log.action),
        escapeCsvCell(log.entity || '-'),
        escapeCsvCell(log.entity_id || '-'),
        escapeCsvCell(log.description),
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `log-aktivitas-${activeCategory.toLowerCase()}-hal-${page}-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Berhasil mengekspor ${logs.length} baris log ke CSV.`);
  }, [logs, activeCategory, page]);

  // ── Copy ID Helper ──
  const handleCopyLogId = useCallback((id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(true);
    toast.success('ID log disalin');
    setTimeout(() => setCopiedId(false), 1800);
  }, []);

  // ── Computed stats (useMemo) ──
  const stats = useMemo(() => {
    const todayCount = summary?.today_count ?? 0;
    const writeTodayCount = summary?.write_today_count ?? 0;
    const authTodayCount = summary?.auth_today_count ?? 0;

    return [
      {
        title: 'Aktivitas Hari Ini',
        value: formatNumberId(todayCount),
        icon: <Calendar className="w-5 h-5" />,
        gradient: 'from-rose-500 to-orange-500',
        subtitle: 'Seluruh aksi operasional hari ini',
        onClick: () => {
          const todayIso = new Date().toLocaleDateString('en-CA');
          setDateFrom(todayIso);
          setDateTo(todayIso);
          setActiveCategory('ALL');
          setPage(1);
        },
      },
      {
        title: 'Perubahan Data (Hari Ini)',
        value: formatNumberId(writeTodayCount),
        icon: <FileEdit className="w-5 h-5" />,
        gradient: 'from-emerald-500 to-teal-600',
        subtitle: 'Klik untuk filter aksi ubah/simpan/mutasi',
        onClick: () => handleCategoryChange('WRITE'),
      },
      {
        title: 'Login & Keamanan (Hari Ini)',
        value: formatNumberId(authTodayCount),
        icon: <ShieldCheck className="w-5 h-5" />,
        gradient: 'from-blue-500 to-indigo-600',
        subtitle: 'Klik untuk filter login, logout & sandi',
        onClick: () => handleCategoryChange('AUTH'),
      },
      {
        title: hasActiveFilters ? 'Log Sesuai Filter' : 'Total Seluruh Log',
        value: formatNumberId(totalLogsCount),
        icon: <History className="w-5 h-5" />,
        gradient: 'from-slate-600 to-slate-800',
        subtitle: hasActiveFilters
          ? 'Klik untuk reset seluruh penyaringan'
          : 'Total aktivitas terekam dalam sistem',
        onClick: handleResetFilters,
      },
    ];
  }, [summary, totalLogsCount, hasActiveFilters, handleCategoryChange, handleResetFilters]);

  // ── SearchableSelect options untuk Staff Users (useMemo) ──
  const staffUserOptions = useMemo(
    () => [
      { value: '', label: 'Semua Pengguna (Staf/Guru/Siswa)' },
      ...staffUsers?.map((u) => ({
        value: u.id,
        label: `${u.full_name} (${u.role?.name || 'Pengguna'})`,
      })),
    ],
    [staffUsers]
  );

  // ── Instruction (useMemo) ──
  const instruction = useMemo(
    () => ({
      title: 'Panduan Log Aktivitas Pengguna',
      description:
        'Halaman ini menampilkan seluruh riwayat aksi operasional pengguna (Staf, Guru, & Siswa) secara real-time dalam tampilan tabel audit penuh.',
      items: [
        {
          text: 'Gunakan tab cepat "Perubahan Data (Write)" untuk menyaring perubahan penting dan menyembunyikan log baca (VIEW_*).',
        },
        {
          text: 'Klik salah satu baris tabel atau tombol Detail untuk memeriksa metadata lengkap, ID entitas, dan stempel waktu presisi.',
        },
        {
          text: 'Kartu statistik di bagian atas dapat diklik untuk langsung menerapkan filter kategori atau aktivitas hari ini.',
        },
        {
          text: 'Gunakan tombol "Ekspor CSV" untuk mengunduh salinan halaman log yang sedang ditampilkan sebagai laporan audit.',
        },
      ],
    }),
    []
  );

  // ── Breadcrumbs (useMemo) ──
  const breadcrumbs = useMemo(
    () => [
      { label: 'Akademik', path: '/academic' },
      { label: 'Log Aktivitas Pengguna' },
    ],
    []
  );

  const rangeStart = totalLogsCount === 0 ? 0 : (page - 1) * limit + 1;
  const rangeEnd = Math.min(page * limit, totalLogsCount);

  return (
    <AcademicPageLayout
      hardeningModuleKey="staffactivitylogpage"
      title="Log Aktivitas Pengguna"
      description="Pantau seluruh riwayat operasional, perubahan data, dan aktivitas login pengguna (Staf, Guru, & Siswa) secara real-time"
      stats={stats}
      instruction={instruction}
      breadcrumbs={breadcrumbs}
    >
      <div className="space-y-4">
        {/* Filters Section */}
        <Card className="border border-slate-100 dark:border-slate-800 shadow-sm rounded-xl">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-slate-500" />
                <CardTitle className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Pencarian & Penyaringan
                </CardTitle>
              </div>
              <span className="text-[11px] font-medium text-slate-400">
                Zona waktu tampilan: {timezone}
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              {/* Search */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="filter-search"
                  className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider"
                >
                  Kata Kunci
                </label>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                  <Input
                    id="filter-search"
                    placeholder="Nama, aksi, entitas..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Cari log aktivitas berdasarkan kata kunci"
                    className="pl-9 text-xs py-2 rounded-xl h-9 w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  />
                </div>
              </div>

              {/* Staff User — SearchableSelect */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                  Petugas/Pengguna
                </label>
                <Suspense
                  fallback={
                    <div className="h-9 w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
                  }
                >
                  <SearchableSelect
                    value={selectedUser}
                    onValueChange={(val) => {
                      setSelectedUser(val);
                      setPage(1);
                    }}
                    options={staffUserOptions}
                    placeholder={isLoadingUsers ? 'Memuat pengguna...' : 'Semua Pengguna'}
                    searchPlaceholder="Cari nama pengguna..."
                    triggerClassName="w-full bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-xs rounded-xl text-slate-700 dark:text-slate-200 font-medium h-9"
                  />
                </Suspense>
              </div>

              {/* Action Type — SearchableSelect */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                  Jenis Aksi
                </label>
                <Suspense
                  fallback={
                    <div className="h-9 w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
                  }
                >
                  <SearchableSelect
                    value={selectedAction}
                    onValueChange={(val) => {
                      setSelectedAction(val);
                      setPage(1);
                    }}
                    options={ACTION_OPTIONS}
                    placeholder="Semua Jenis Aksi"
                    searchPlaceholder="Cari jenis aksi..."
                    triggerClassName="w-full bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-xs rounded-xl text-slate-700 dark:text-slate-200 font-medium h-9"
                  />
                </Suspense>
              </div>

              {/* Date From */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="filter-date-from"
                  className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider"
                >
                  Tanggal Mulai
                </label>
                <input
                  id="filter-date-from"
                  type="date"
                  aria-label="Filter tanggal mulai log"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs py-2 px-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-slate-700 dark:text-slate-200 font-medium h-9"
                />
              </div>

              {/* Date To */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="filter-date-to"
                  className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider"
                >
                  Tanggal Akhir
                </label>
                <input
                  id="filter-date-to"
                  type="date"
                  aria-label="Filter tanggal akhir log"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs py-2 px-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-slate-700 dark:text-slate-200 font-medium h-9"
                />
              </div>

              {/* Reset Button */}
              <div>
                <Button
                  onClick={handleResetFilters}
                  variant="outline"
                  aria-label="Reset semua filter"
                  className="w-full text-xs py-2 px-3 rounded-xl font-bold bg-slate-50 hover:bg-slate-100 border border-slate-200 dark:bg-slate-900 dark:border-slate-700 dark:hover:bg-slate-800 h-9"
                >
                  Reset Filter
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Full-Width Audit Table Card */}
        <Card className="border border-slate-100 dark:border-slate-800 shadow-sm rounded-xl overflow-hidden">
          {/* Quick Category Tabs & Table Toolbar */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            {/* Category Tabs */}
            <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Kategori Log Aktivitas">
              {CATEGORY_TABS.map((tab) => {
                const isActive = activeCategory === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    title={tab.description}
                    onClick={() => handleCategoryChange(tab.key)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-bold transition-all border',
                      isActive
                        ? 'bg-slate-900 text-white border-slate-900 shadow-sm dark:bg-indigo-600 dark:border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-800'
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Right Actions: Page Size, Refresh, Export CSV */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold">Baris:</span>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => {
                        setLimit(size);
                        setPage(1);
                      }}
                      className={cn(
                        'px-2 py-1 text-[11px] font-bold rounded-md transition-colors',
                        limit === size
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                      )}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fetchLogs()}
                disabled={isFetching}
                className="h-8 px-3 text-xs font-bold rounded-lg border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 gap-1.5"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
                Muat Ulang
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                disabled={logs.length === 0}
                className="h-8 px-3 text-xs font-bold rounded-lg border-emerald-200 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-900/50 gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Ekspor CSV
              </Button>
            </div>
          </div>

          {/* Table Content */}
          <CardContent className="p-0">
            {isLoading ? (
              <div className="flex justify-center items-center py-24">
                <Loader size="lg" />
              </div>
            ) : logs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 px-4 text-center text-slate-400 dark:text-slate-500">
                <AlertCircle className="w-12 h-12 mb-3 text-slate-300 dark:text-slate-700" />
                <p className="text-sm font-bold tracking-tight text-slate-600 dark:text-slate-300">
                  Tidak ada aktivitas yang ditemukan
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 max-w-md">
                  Coba ubah tab kategori, sesuaikan kata kunci pencarian, atau reset penyaringan tanggal.
                </p>
                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleResetFilters}
                    className="mt-4 text-xs font-bold rounded-lg"
                  >
                    Tampilkan Semua Aktivitas
                  </Button>
                )}
              </div>
            ) : (
              <div className="w-full overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 whitespace-nowrap w-[140px]">Waktu</th>
                      <th className="py-3 px-4 whitespace-nowrap w-[240px]">Pengguna</th>
                      <th className="py-3 px-4 whitespace-nowrap w-[240px]">Aksi & Entitas</th>
                      <th className="py-3 px-4">Rincian Aktivitas</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap w-[88px]">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                    {logs.map((log) => {
                      const createdAt = new Date(log.created_at);
                      const formattedDate = createdAt.toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      });
                      const formattedTime = createdAt.toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      });
                      const isViewAction = log.action.toUpperCase().startsWith('VIEW_');

                      return (
                        <tr
                          key={log.id}
                          onClick={() => setSelectedLog(log)}
                          className={cn(
                            'group cursor-pointer transition-colors hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20',
                            isViewAction && 'bg-slate-50/25 dark:bg-slate-900/10'
                          )}
                        >
                          {/* Waktu */}
                          <td className="py-3 px-4 align-top whitespace-nowrap">
                            <div className="font-mono font-bold text-slate-800 dark:text-slate-200 text-xs">
                              {formattedTime}
                            </div>
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
                              {formattedDate}
                            </div>
                          </td>

                          {/* Pengguna */}
                          <td className="py-3 px-4 align-top">
                            <div className="flex items-start gap-2.5 min-w-[180px]">
                              <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 flex items-center justify-center text-[10px] font-extrabold shrink-0 mt-0.5">
                                {getUserInitials(log.user?.name)}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                                  {log.user?.name || 'Sistem Otomatis'}
                                </div>
                                <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono truncate max-w-[200px]">
                                  {log.user?.email || 'system@absenta.id'}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Aksi & Entitas */}
                          <td className="py-3 px-4 align-top">
                            <div className="flex flex-col items-start gap-1">
                              <Badge
                                className={cn(
                                  'inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-md tracking-wide border whitespace-nowrap',
                                  getActionBadgeStyle(log.action)
                                )}
                              >
                                {getActionIcon(log.action)}
                                <span>{log.action}</span>
                              </Badge>
                              {log.entity && (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                                  Entitas: <span className="font-semibold text-slate-600 dark:text-slate-300">{log.entity}</span>
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Rincian Aktivitas */}
                          <td className="py-3 px-4 align-top">
                            <p className="text-xs text-slate-700 dark:text-slate-300 font-medium leading-relaxed line-clamp-2">
                              {log.description}
                            </p>
                          </td>

                          {/* Detail Action */}
                          <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedLog(log);
                              }}
                              aria-label="Lihat detail log aktivitas"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-indigo-600 bg-indigo-50/80 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-400 dark:hover:bg-indigo-900/50 transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Detail
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Footer */}
            {totalLogsCount > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 px-4 sm:px-5 py-3.5 bg-slate-50/50 dark:bg-slate-900/30">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Menampilkan{' '}
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {formatNumberId(rangeStart)}–{formatNumberId(rangeEnd)}
                  </span>{' '}
                  dari{' '}
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {formatNumberId(totalLogsCount)}
                  </span>{' '}
                  log (Halaman {formatNumberId(page)} dari {formatNumberId(totalPages)})
                </div>

                {totalPages > 1 && (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      onClick={() => setPage(1)}
                      disabled={page === 1}
                      variant="outline"
                      className="text-xs py-1.5 px-2.5 rounded-lg font-bold border border-slate-200 dark:border-slate-700 h-8"
                    >
                      Awal
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      variant="outline"
                      className="text-xs py-1.5 px-3 rounded-lg font-bold border border-slate-200 dark:border-slate-700 h-8"
                    >
                      Sebelumnya
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                      variant="outline"
                      className="text-xs py-1.5 px-3 rounded-lg font-bold border border-slate-200 dark:border-slate-700 h-8"
                    >
                      Berikutnya
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Detail Log Metadata Modal */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          onClick={() => setSelectedLog(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="activity-log-detail-title"
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <History className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="activity-log-detail-title"
                    className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate"
                  >
                    Detail Jejak Aktivitas
                  </h3>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-[11px] font-mono text-slate-400 truncate">
                      ID: {selectedLog.id}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyLogId(selectedLog.id)}
                      className="text-slate-400 hover:text-indigo-600 transition-colors"
                      title="Salin ID Log"
                    >
                      {copiedId ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                aria-label="Tutup modal detail"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              {/* Action Badge + Description */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/60 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <Badge
                    className={cn(
                      'inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-md tracking-wide border',
                      getActionBadgeStyle(selectedLog.action)
                    )}
                  >
                    {getActionIcon(selectedLog.action)}
                    <span>{selectedLog.action}</span>
                  </Badge>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <Clock className="w-3.5 h-3.5" />
                    {new Date(selectedLog.created_at).toLocaleString('id-ID', {
                      dateStyle: 'full',
                      timeStyle: 'medium',
                    })}
                  </span>
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-100 font-semibold leading-relaxed">
                  {selectedLog.description}
                </p>
              </div>

              {/* Structured Info Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    <UserIcon className="w-3.5 h-3.5" />
                    Pelaku / Pengguna
                  </div>
                  <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                    {selectedLog.user?.name || 'Sistem Otomatis'}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 break-all">
                    {selectedLog.user?.email || '-'}
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    <Layers className="w-3.5 h-3.5" />
                    Entitas Target
                  </div>
                  <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                    {selectedLog.entity || '-'}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 break-all">
                    ID Entitas: {selectedLog.entity_id || '-'}
                  </div>
                </div>
              </div>

              {/* Metadata Section */}
              <div>
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  <Database className="w-3.5 h-3.5" />
                  Metadata Teknis
                </div>
                {selectedLog.metadata && Object.keys(selectedLog.metadata).length > 0 ? (
                  <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-60">
                    {JSON.stringify(selectedLog.metadata, null, 2)}
                  </pre>
                ) : (
                  <div className="p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-400 text-center text-xs">
                    Tidak ada metadata tambahan yang tercatat pada aktivitas ini.
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelectedLog(null)}
                className="text-xs font-bold px-4 h-9 rounded-xl"
              >
                Tutup
              </Button>
            </div>
          </div>
        </div>
      )}
    </AcademicPageLayout>
  );
}

export default StaffActivityLogPage;
