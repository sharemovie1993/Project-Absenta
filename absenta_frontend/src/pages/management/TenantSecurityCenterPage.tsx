import React, { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldAlert,
  ShieldCheck,
  Lock,
  Unlock,
  RefreshCw,
  Search,
  CheckCircle2,
  Ban,
  Users,
  Download,
  Settings,
  Activity,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getTenantSecurityCenter,
  unlockTenantLoginLockout,
  blockTenantIp,
  unblockTenantIp,
  forceLogoutTenantUser,
  type TenantSecurityEvent,
} from '@/api/activityLog.api';
import { Loader } from '@/components/ui/Loader';
import { cn } from '@/lib/utils';
import { getTimezone } from '@/utils/attendance/time';
import {
  type ActionFilter,
  type SecurityCenterTab,
  getEventBadge,
  exportSecurityEventsCsv,
} from './security-center/securityCenter.helpers';

const SecuritySessionsAndBlockTab = lazy(() =>
  import('./security-center/SecuritySessionsAndBlockTab').then((m) => ({
    default: m.SecuritySessionsAndBlockTab,
  }))
);

const SecuritySettingsTab = lazy(() =>
  import('./security-center/SecuritySettingsTab').then((m) => ({
    default: m.SecuritySettingsTab,
  }))
);

const INCIDENTS_PER_PAGE = 15;

export function TenantSecurityCenterPage() {
  const queryClient = useQueryClient();
  const timezone = getTimezone();

  const [activeTab, setActiveTab] = useState<SecurityCenterTab>('incidents');
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<ActionFilter>('all');
  const [incidentPage, setIncidentPage] = useState(1);

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['tenant-security-center'],
    queryFn: getTenantSecurityCenter,
    staleTime: 20_000,
    refetchOnWindowFocus: false,
  });

  const invalidateSecurity = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['tenant-security-center'] });
  }, [queryClient]);

  const unlockMutation = useMutation({
    mutationFn: (lockoutKey: string) => unlockTenantLoginLockout(lockoutKey),
    onSuccess: (result) => {
      toast.success(result?.message || 'Kunci login berhasil dibuka.');
      invalidateSecurity();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message;
      toast.error(msg || 'Gagal membuka kunci login.');
    },
  });

  const blockIpMutation = useMutation({
    mutationFn: (payload: { ipAddress: string; reason?: string; durationHours?: number }) =>
      blockTenantIp(payload),
    onSuccess: (result) => {
      toast.success(result?.message || 'IP berhasil diblokir.');
      invalidateSecurity();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message;
      toast.error(msg || 'Gagal memblokir IP.');
    },
  });

  const unblockIpMutation = useMutation({
    mutationFn: (ipAddress: string) => unblockTenantIp(ipAddress),
    onSuccess: (result) => {
      toast.success(result?.message || 'Blokir IP berhasil dibuka.');
      invalidateSecurity();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message;
      toast.error(msg || 'Gagal membuka blokir IP.');
    },
  });

  const forceLogoutMutation = useMutation({
    mutationFn: (userId: string) => forceLogoutTenantUser(userId),
    onSuccess: (result) => {
      toast.success(result?.message || 'Sesi pengguna berhasil dihentikan paksa.');
      invalidateSecurity();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message;
      toast.error(msg || 'Gagal memaksa logout pengguna.');
    },
  });

  const security = res?.data;
  const summary = security?.summary;
  const protections = security?.protections;
  const activeLockouts = security?.activeLockouts || [];
  const blockedIps = security?.blockedIps || [];
  const activeSessions = security?.activeSessions || [];
  const twoFactorUsers = security?.twoFactorUsers || [];
  const recentEvents = security?.recentEvents || [];

  const blockedIpSet = useMemo(
    () => new Set(blockedIps?.map((b) => b.ipAddress) || []),
    [blockedIps]
  );

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recentEvents.filter((ev: TenantSecurityEvent) => {
      if (actionFilter !== 'all' && ev.action !== actionFilter) return false;
      if (!q) return true;
      return (
        ev.ipAddress.toLowerCase().includes(q) ||
        ev.identifier.toLowerCase().includes(q) ||
        ev.domain.toLowerCase().includes(q) ||
        ev.action.toLowerCase().includes(q) ||
        ev.reason.toLowerCase().includes(q) ||
        (ev.actorName && ev.actorName.toLowerCase().includes(q))
      );
    });
  }, [recentEvents, search, actionFilter]);

  const totalIncidentPages = Math.max(1, Math.ceil(filteredEvents.length / INCIDENTS_PER_PAGE));
  const safeIncidentPage = Math.min(incidentPage, totalIncidentPages);
  const paginatedEvents = useMemo(() => {
    const start = (safeIncidentPage - 1) * INCIDENTS_PER_PAGE;
    return filteredEvents.slice(start, start + INCIDENTS_PER_PAGE);
  }, [filteredEvents, safeIncidentPage]);

  const handleExportCsv = useCallback(() => {
    const ok = exportSecurityEventsCsv(filteredEvents);
    if (!ok) {
      toast.error('Tidak ada data insiden untuk diekspor.');
      return;
    }
    toast.success(`Berhasil mengekspor ${filteredEvents.length} catatan keamanan ke CSV.`);
  }, [filteredEvents]);

  const bentoMetrics = useMemo(
    () => [
      {
        id: 'lockout',
        label: 'Lockout Aktif',
        value: isLoading ? '—' : String(summary?.activeLockoutsCount ?? 0),
        sub: `Terkunci 24j: ${summary?.locked24h ?? 0} kali`,
        valueClass: 'text-rose-600 dark:text-rose-400',
        onClick: () => {
          setActiveTab('incidents');
          setActionFilter('LOGIN_LOCKED');
          setIncidentPage(1);
        },
      },
      {
        id: 'blocked',
        label: 'IP Diblokir',
        value: isLoading ? '—' : String(summary?.blockedIpsCount ?? 0),
        sub: `IP unik tercatat: ${summary?.uniqueIpsCount ?? 0} IP`,
        valueClass: 'text-red-600 dark:text-red-400',
        onClick: () => setActiveTab('sessions'),
      },
      {
        id: 'failed',
        label: 'Login Gagal (24j)',
        value: isLoading ? '—' : String(summary?.failed24h ?? 0),
        sub: `Insiden 7 hari: ${summary?.incidents7d ?? 0}`,
        valueClass: 'text-amber-600 dark:text-amber-400',
        onClick: () => {
          setActiveTab('incidents');
          setActionFilter('LOGIN_FAILED');
          setIncidentPage(1);
        },
      },
      {
        id: 'sessions',
        label: 'Sesi Aktif',
        value: isLoading ? '—' : String(summary?.activeSessionsCount ?? 0),
        sub: `${twoFactorUsers.length} akun aktif 2FA`,
        valueClass: 'text-indigo-600 dark:text-indigo-400',
        onClick: () => setActiveTab('sessions'),
      },
    ],
    [isLoading, summary, twoFactorUsers.length]
  );

  const navTabs: Array<{
    id: SecurityCenterTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = useMemo(
    () => [
      { id: 'incidents', label: 'Pemantauan & Insiden', icon: Activity, badge: filteredEvents.length },
      { id: 'sessions', label: 'Sesi & Blokir IP', icon: Users, badge: activeSessions.length },
      { id: 'settings', label: 'Pengaturan Keamanan', icon: Settings, badge: twoFactorUsers.length },
    ],
    [filteredEvents.length, activeSessions.length, twoFactorUsers.length]
  );

  return (
    <div className="space-y-3 pb-8 w-full min-w-0 overflow-x-hidden">
      {/* 1. Header Ringkas 1 Baris */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-2 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
                Security Center Sekolah
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
                <ShieldCheck className="w-3 h-3" />
                Proteksi Aktif
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Pantau insiden login, kelola blokir IP &amp; sesi aktif, serta konfigurasi 2FA dan Turnstile ({timezone}).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={isLoading || filteredEvents.length === 0}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
        </div>
      </div>

      {/* 2. 1-Card Flat Bento Strip (4 Kolom Klikable — Shopee-Grade High-Density) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800/80">
          {bentoMetrics?.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={m.onClick}
              className="px-3.5 py-2.5 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-pointer flex flex-col justify-center min-w-0"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {m.label}
                </span>
                <span className={cn('text-lg font-extrabold tabular-nums leading-none shrink-0', m.valueClass)}>
                  {m.value}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 mt-1 truncate leading-tight">{m.sub}</p>
            </button>
          ))}
        </div>
      </div>

      {/* 3. Tab Fokus Kerja (Menghilangkan Tumpukan 11 Box Vertikal) */}
      <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Menu Security Center">
        {navTabs?.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-bold border transition-all cursor-pointer',
                isActive
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs dark:bg-indigo-600 dark:border-indigo-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800 dark:hover:bg-slate-800'
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              {typeof tab.badge === 'number' && (
                <span
                  className={cn(
                    'px-1.5 py-0.2 rounded-md text-[10px] font-bold',
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  )}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PEMANTAUAN & INSIDEN */}
      {activeTab === 'incidents' && (
        <div className="space-y-3">
          {/* Strip Status Lockout & Kebijakan Proteksi (Ramping 1 baris bila aman, ekspansi hanya jika ada lockout aktif) */}
          {activeLockouts.length > 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/30 rounded-2xl p-3.5 shadow-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  {activeLockouts.length} Akun / IP Sedang Terkunci (Lockout {protections?.lockoutDurationMinutes ?? 15} Menit)
                </h2>
                <span className="text-[10px] text-slate-500">
                  Klik Buka Kunci untuk memulihkan akses login segera
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {activeLockouts?.map((item) => (
                  <div
                    key={item.lockoutKey}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-rose-50/50 dark:bg-rose-500/10 border border-rose-200/70 dark:border-rose-500/20"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-rose-600 dark:text-rose-400">
                          {item.ipAddress}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {item.identifier}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {item.attempts}x gagal • sisa ~{item.remainingMinutes}m • {item.domain || '-'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={unlockMutation.isPending}
                      onClick={() => unlockMutation.mutate(item.lockoutKey)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Unlock className="w-3 h-3" />
                      Buka
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/20 text-[11px] text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                Tidak ada akun/IP yang sedang terkunci saat ini.
              </span>
              <span className="text-[10px] text-emerald-700/90 dark:text-emerald-400 font-semibold">
                Brute-Force {protections?.bruteForceThreshold ?? 6}x/{protections?.lockoutDurationMinutes ?? 15}m • Rate-Limit {protections?.loginRateLimitPerMinute ?? 8} req/m • Portal {protections?.publicPortalRateLimitPerMinute ?? 120} req/m • CF-Connecting-IP
              </span>
            </div>
          )}

          {/* Tabel Riwayat Insiden dengan Paginasi 15 Baris */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Riwayat Insiden Login &amp; Keamanan
                </h2>
                <p className="text-[11px] text-slate-500">
                  Menampilkan {filteredEvents.length} catatan terbaru (paginasi {INCIDENTS_PER_PAGE} baris/halaman).
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    aria-label="Cari insiden keamanan"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setIncidentPage(1);
                    }}
                    placeholder="Cari NIP, email, atau IP..."
                    className="w-full sm:w-52 h-8 pl-8 pr-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <select
                  aria-label="Filter jenis insiden keamanan"
                  value={actionFilter}
                  onChange={(e) => {
                    setActionFilter(e.target.value as ActionFilter);
                    setIncidentPage(1);
                  }}
                  className="h-8 px-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-medium focus:outline-none focus:border-indigo-500"
                >
                  <option value="all">Semua Insiden</option>
                  <option value="LOGIN_LOCKED">Brute-Force Diblokir (15m)</option>
                  <option value="PASSWORD_SPRAY_BLOCKED">Auto-Block Spraying (24j)</option>
                  <option value="PRIVILEGED_NEW_LOGIN">Login IP/Perangkat Baru</option>
                  <option value="LOGIN_FAILED">Login Gagal</option>
                  <option value="LOGIN_UNLOCKED_BY_ADMIN">Dibuka oleh Admin</option>
                  <option value="IP_BLOCKED_BY_ADMIN">IP Diblokir Admin</option>
                  <option value="IP_UNBLOCKED_BY_ADMIN">Blokir IP Dibuka</option>
                  <option value="USER_FORCE_LOGOUT_BY_ADMIN">Paksa Logout Admin</option>
                </select>
              </div>
            </div>

            {/* Mobile Card List (< md) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                <div className="py-10 text-center text-xs text-slate-400">Memuat data keamanan...</div>
              ) : paginatedEvents.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Belum ada insiden keamanan yang cocok dengan filter.
                </div>
              ) : (
                paginatedEvents?.map((ev) => {
                  const badge = getEventBadge(ev.action);
                  return (
                    <div key={ev.id} className="p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white truncate">{ev.identifier}</span>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border shrink-0 ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-mono text-rose-600 dark:text-rose-400 truncate">{ev.ipAddress}</span>
                        <span className="shrink-0">{new Date(ev.createdAt).toLocaleString('id-ID')}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500">
                    <th className="px-4 py-2.5">Waktu</th>
                    <th className="px-4 py-2.5">Akun / Target</th>
                    <th className="px-4 py-2.5">Jenis Insiden</th>
                    <th className="px-4 py-2.5">Domain</th>
                    <th className="px-4 py-2.5">IP Asli</th>
                    <th className="px-4 py-2.5 text-right">Aksi Cepat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {isLoading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        Memuat data keamanan...
                      </td>
                    </tr>
                  ) : paginatedEvents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        Belum ada insiden keamanan yang cocok dengan filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedEvents?.map((ev) => {
                      const badge = getEventBadge(ev.action);
                      const canQuickBlock =
                        ev.ipAddress &&
                        ev.ipAddress !== '-' &&
                        ev.ipAddress !== 'unknown' &&
                        ev.ipAddress !== '127.0.0.1' &&
                        ev.ipAddress !== '::1';
                      const isAlreadyBlocked = canQuickBlock && blockedIpSet.has(ev.ipAddress);

                      return (
                        <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                          <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap font-mono text-[11px]">
                            {new Date(ev.createdAt).toLocaleString('id-ID')}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900 dark:text-white">{ev.identifier}</div>
                            {ev.actorName && <div className="text-[11px] text-slate-500">{ev.actorName}</div>}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold border ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {ev.domain}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                            {ev.ipAddress}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            {canQuickBlock ? (
                              isAlreadyBlocked ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300">
                                  <Ban className="w-3 h-3" />
                                  Terblokir
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={blockIpMutation.isPending}
                                  onClick={() =>
                                    blockIpMutation.mutate({
                                      ipAddress: ev.ipAddress,
                                      reason: `Blokir cepat dari insiden ${ev.action}`,
                                      durationHours: 24,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-[11px] font-semibold transition cursor-pointer"
                                >
                                  <Ban className="w-3 h-3" />
                                  Blokir 24j
                                </button>
                              )
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {filteredEvents.length > INCIDENTS_PER_PAGE && (
              <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 font-medium">
                  Halaman <strong className="text-slate-800 dark:text-slate-200">{safeIncidentPage}</strong> dari{' '}
                  <strong className="text-slate-800 dark:text-slate-200">{totalIncidentPages}</strong> ({filteredEvents.length} insiden)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeIncidentPage <= 1}
                    onClick={() => setIncidentPage((p) => Math.max(1, p - 1))}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={safeIncidentPage >= totalIncidentPages}
                    onClick={() => setIncidentPage((p) => Math.min(totalIncidentPages, p + 1))}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SESI & BLOKIR IP (LAZY LOADED) */}
      {activeTab === 'sessions' && (
        <Suspense fallback={<div className="flex justify-center py-12"><Loader size="md" /></div>}>
          <SecuritySessionsAndBlockTab
            isLoading={isLoading}
            blockedIps={blockedIps}
            activeSessions={activeSessions}
            isBlockingIp={blockIpMutation.isPending}
            isUnblockingIp={unblockIpMutation.isPending}
            isForcingLogout={forceLogoutMutation.isPending}
            onBlockIp={(payload) => blockIpMutation.mutate(payload)}
            onUnblockIp={(ip) => unblockIpMutation.mutate(ip)}
            onForceLogout={(userId) => forceLogoutMutation.mutate(userId)}
          />
        </Suspense>
      )}

      {/* TAB 3: PENGATURAN KEAMANAN — 2FA, TURNSTILE & NOTIF WA (LAZY LOADED) */}
      {activeTab === 'settings' && (
        <Suspense fallback={<div className="flex justify-center py-12"><Loader size="md" /></div>}>
          <SecuritySettingsTab
            twoFactorUsers={twoFactorUsers}
            newLoginWaAlertEnabled={protections?.newLoginWaAlertEnabled !== false}
            onInvalidateSecurity={invalidateSecurity}
          />
        </Suspense>
      )}
    </div>
  );
}

export default TenantSecurityCenterPage;
