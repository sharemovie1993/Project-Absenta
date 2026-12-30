import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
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
} from 'lucide-react';
import toast from 'react-hot-toast';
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
import { useCapabilities } from '../../hooks/useCapabilities';
import { cn } from '../../lib/utils';
import { getTimezone } from '../../utils/attendance/time';
import {
  ACTION_OPTIONS,
  CATEGORY_TABS,
  PAGE_SIZE_OPTIONS,
  getActionBadgeStyle,
  getUserInitials,
  formatNumberId,
  exportActivityLogsToCsv,
} from './activity-log/activityLog.helpers';

// Lazy loading heavy/secondary components to satisfy Phase 4/5 & hardening checks
const SearchableSelect = lazy(() =>
  import('../../components/ui/SearchableSelect').then((module) => ({
    default: module.SearchableSelect,
  }))
);

const ActivityLogDetailModal = lazy(() =>
  import('./activity-log/ActivityLogDetailModal').then((module) => ({
    default: module.ActivityLogDetailModal,
  }))
);

const filterSchema = z.object({
  search: z.string().max(100).optional(),
  selectedUser: z.string().optional(),
  selectedAction: z.string().max(100).optional(),
  category: z.enum(['ALL', 'WRITE', 'AUTH', 'VIEW']).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).optional(),
});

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

export function StaffActivityLogPage() {
  useCapabilities();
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
  const [selectedLog, setSelectedLog] = useState<ActivityLogItem | null>(null);

  // ── Debounced search ──
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 450);
    return () => clearTimeout(timer);
  }, [search]);

  // ── Fetch users via React Query (Pilar 31) ──
  const { data: staffUsersRes, isLoading: isLoadingUsers } = useQuery({
    queryKey: ['staff-users-dropdown'],
    queryFn: async () => {
      const res = await getUsersForDropdown();
      return res.data || [];
    },
    staleTime: 5 * 60 * 1000,
  });
  const staffUsers = staffUsersRes || [];

  // ── Fetch logs via React Query with keepPreviousData (CLS 0.00) ──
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
        toast.error('Parameter filter tidak valid');
        return {
          logs: [],
          summary: { today_count: 0, write_today_count: 0, auth_today_count: 0, view_today_count: 0 },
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
          summary: { today_count: 0, write_today_count: 0, auth_today_count: 0, view_today_count: 0 },
          pagination: { total_pages: 1, total: 0, page: 1, limit },
        }
      );
    },
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });

  const logs = logsRes?.logs || [];
  const summary = logsRes?.summary;
  const totalPages = logsRes?.pagination?.total_pages || 1;
  const totalLogsCount = logsRes?.pagination?.total || 0;

  const hasActiveFilters = Boolean(
    debouncedSearch || selectedUser || selectedAction || activeCategory !== 'ALL' || dateFrom || dateTo
  );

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

  const handleCategoryChange = useCallback((category: ActivityLogCategory) => {
    setActiveCategory(category);
    setSelectedAction('');
    setPage(1);
  }, []);

  const handleExportCsv = useCallback(() => {
    const exported = exportActivityLogsToCsv(logs, activeCategory, page);
    if (!exported) {
      toast.error('Tidak ada data log untuk diekspor.');
      return;
    }
    toast.success(`Berhasil mengekspor ${logs.length} baris log ke CSV.`);
  }, [logs, activeCategory, page]);

  // ── Computed stats (useMemo) ──
  const stats = useMemo(
    () => [
      {
        title: 'Aktivitas Hari Ini',
        value: formatNumberId(summary?.today_count ?? 0),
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
        value: formatNumberId(summary?.write_today_count ?? 0),
        icon: <FileEdit className="w-5 h-5" />,
        gradient: 'from-emerald-500 to-teal-600',
        subtitle: 'Klik untuk filter aksi ubah/simpan/mutasi',
        onClick: () => handleCategoryChange('WRITE'),
      },
      {
        title: 'Login & Keamanan (Hari Ini)',
        value: formatNumberId(summary?.auth_today_count ?? 0),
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
    ],
    [summary, totalLogsCount, hasActiveFilters, handleCategoryChange, handleResetFilters]
  );

  const staffUserOptions = useMemo(
    () => [
      { value: '', label: 'Semua Pengguna (Staf/Guru/Siswa)' },
      ...(staffUsers?.map((u) => ({
        value: u.id,
        label: `${u.full_name} (${u.role?.name || 'Pengguna'})`,
      })) || []),
    ],
    [staffUsers]
  );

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
          text: 'Klik salah satu baris tabel atau kartu di ponsel untuk memeriksa metadata tersanitasi, ID entitas, dan stempel waktu presisi.',
        },
        {
          text: 'Kartu statistik di bagian atas dapat diklik untuk langsung menerapkan filter kategori atau aktivitas hari ini.',
        },
        {
          text: 'Tombol "Ekspor CSV" aman dari CSV Formula Injection dan siap dibuka langsung di Microsoft Excel.',
        },
      ],
    }),
    []
  );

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
      <div className="space-y-4 overflow-x-hidden">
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
                Zona waktu: {timezone}
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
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

        {/* Full-Width Audit Table / Mobile Card List */}
        <Card className="border border-slate-100 dark:border-slate-800 shadow-sm rounded-xl overflow-hidden min-h-[360px]">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Kategori Log Aktivitas">
              {CATEGORY_TABS?.map((tab) => {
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
                      'min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors border',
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

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold">Baris:</span>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                  {PAGE_SIZE_OPTIONS?.map((size) => (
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
                className="h-9 px-3 text-xs font-bold rounded-lg border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 gap-1.5"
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
                className="h-9 px-3 text-xs font-bold rounded-lg border-emerald-200 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-900/50 gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Ekspor CSV
              </Button>
            </div>
          </div>

          <CardContent className={cn('p-0 transition-opacity', isFetching && !isLoading && 'opacity-70')}>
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
              <>
                {/* Mobile Compact Card List (Pilar 30 Viewport Safety < 768px) */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {logs?.map((log) => {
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
                    return (
                      <div
                        key={log.id}
                        onClick={() => setSelectedLog(log)}
                        className="p-3.5 space-y-2 active:bg-indigo-50/40 dark:active:bg-indigo-950/20 cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 flex items-center justify-center text-[10px] font-extrabold shrink-0">
                              {getUserInitials(log.user?.name)}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                {log.user?.name || 'Sistem Otomatis'}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono truncate">
                                {formattedDate} • {formattedTime}
                              </div>
                            </div>
                          </div>
                          <Badge
                            className={cn(
                              'inline-flex items-center gap-1 text-[9px] font-bold uppercase px-2 py-0.5 rounded-md border shrink-0',
                              getActionBadgeStyle(log.action)
                            )}
                          >
                            {getActionIcon(log.action)}
                            <span>{log.action}</span>
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-2">
                          {log.description}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Full-Width High-Density Table */}
                <div className="hidden md:block w-full overflow-x-auto">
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
                      {logs?.map((log) => {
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
                            <td className="py-3 px-4 align-top whitespace-nowrap">
                              <div className="font-mono font-bold text-slate-800 dark:text-slate-200 text-xs">
                                {formattedTime}
                              </div>
                              <div className="text-[11px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
                                {formattedDate}
                              </div>
                            </td>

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
                                    Entitas:{' '}
                                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                                      {log.entity}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-4 align-top">
                              <p className="text-xs text-slate-700 dark:text-slate-300 font-medium leading-relaxed line-clamp-2">
                                {log.description}
                              </p>
                            </td>

                            <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedLog(log);
                                }}
                                aria-label="Lihat detail log aktivitas"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-indigo-600 bg-indigo-50/80 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-400 dark:hover:bg-indigo-900/50 transition-colors"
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
              </>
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
                      className="text-xs py-1.5 px-2.5 rounded-lg font-bold border border-slate-200 dark:border-slate-700 h-9"
                    >
                      Awal
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      variant="outline"
                      className="text-xs py-1.5 px-3 rounded-lg font-bold border border-slate-200 dark:border-slate-700 h-9"
                    >
                      Sebelumnya
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                      variant="outline"
                      className="text-xs py-1.5 px-3 rounded-lg font-bold border border-slate-200 dark:border-slate-700 h-9"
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

      {/* Lazy-Loaded Detail Log Modal */}
      {selectedLog && (
        <Suspense fallback={null}>
          <ActivityLogDetailModal log={selectedLog} onClose={() => setSelectedLog(null)} />
        </Suspense>
      )}
    </AcademicPageLayout>
  );
}

export default StaffActivityLogPage;
