import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldAlert,
  ShieldCheck,
  Lock,
  Unlock,
  RefreshCw,
  Search,
  Globe,
  Activity,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getTenantSecurityCenter,
  unlockTenantLoginLockout,
  TenantSecurityEvent,
} from '@/api/activityLog.api';

function getEventBadge(action: string) {
  switch (action) {
    case 'LOGIN_LOCKED':
      return {
        label: 'Brute-Force Diblokir (15m)',
        cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
      };
    case 'LOGIN_FAILED':
      return {
        label: 'Login Gagal',
        cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
      };
    case 'LOGIN_UNLOCKED_BY_ADMIN':
      return {
        label: 'Dibuka oleh Admin',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
      };
    default:
      return {
        label: action,
        cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
  }
}

export function TenantSecurityCenterPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | 'LOGIN_LOCKED' | 'LOGIN_FAILED' | 'LOGIN_UNLOCKED_BY_ADMIN'>('all');

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['tenant-security-center'],
    queryFn: getTenantSecurityCenter,
    staleTime: 20_000,
    refetchOnWindowFocus: false,
  });

  const unlockMutation = useMutation({
    mutationFn: (lockoutKey: string) => unlockTenantLoginLockout(lockoutKey),
    onSuccess: (result) => {
      toast.success(result?.message || 'Kunci login berhasil dibuka.');
      queryClient.invalidateQueries({ queryKey: ['tenant-security-center'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal membuka kunci login.');
    },
  });

  const security = res?.data;
  const summary = security?.summary;
  const protections = security?.protections;
  const activeLockouts = security?.activeLockouts || [];
  const recentEvents = security?.recentEvents || [];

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
        (ev.actorName && ev.actorName.toLowerCase().includes(q))
      );
    });
  }, [recentEvents, search, actionFilter]);

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                Security Center Sekolah
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                Proteksi Aktif
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Pantau percobaan login gagal, akun guru/siswa yang terkunci brute-force 15 menit, dan buka kunci secara instan.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Lockout Aktif</span>
            <Lock className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400 mt-2">
            {isLoading ? '—' : summary?.activeLockoutsCount ?? 0}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Sedang dibekukan 15 menit</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Login Gagal (24j)</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 mt-2">
            {isLoading ? '—' : summary?.failed24h ?? 0}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Terkunci 24j: {summary?.locked24h ?? 0} kali
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Insiden (7 Hari)</span>
            <Activity className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-2">
            {isLoading ? '—' : summary?.incidents7d ?? 0}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Total gagal & blokir akun</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">IP Unik Tercatat</span>
            <Globe className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-sky-600 dark:text-sky-400 mt-2">
            {isLoading ? '—' : `${summary?.uniqueIpsCount ?? 0} IP`}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Real IP via CF-Connecting-IP</p>
        </div>
      </div>

      {/* 2-Column Live Lockouts + Protection Policy */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Active Lockouts (2 cols) */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-rose-500" />
                Akun & IP Sedang Terkunci (Lockout 15 Menit)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Jika ada guru atau siswa yang salah mengetik kata sandi 6x, klik Buka Kunci agar bisa login kembali segera.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30">
              {activeLockouts.length} Aktif
            </span>
          </div>

          {isLoading ? (
            <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          ) : activeLockouts.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Tidak ada akun atau IP yang sedang terkunci saat ini. Semua akses login sekolah berjalan normal.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {activeLockouts.map((item) => (
                <div
                  key={item.lockoutKey}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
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
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {item.attempts}x gagal • sisa ~{item.remainingMinutes} menit • domain: {item.domain || '-'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={unlockMutation.isPending}
                    onClick={() => unlockMutation.mutate(item.lockoutKey)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold transition shrink-0 disabled:opacity-50"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Buka Kunci
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Protection Status (1 col) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            Kebijakan Proteksi Aktif
          </h2>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-400">Anti Brute-Force Login</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {protections?.bruteForceThreshold ?? 6}x → {protections?.lockoutDurationMinutes ?? 15}m
              </span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-400">Rate-Limit Login</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {protections?.loginRateLimitPerMinute ?? 8} req/menit
              </span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-400">Rate-Limit Portal Web</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {protections?.publicPortalRateLimitPerMinute ?? 120} req/menit
              </span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-400">Deteksi IP Cloudflare</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">CF-Connecting-IP</span>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
            Lockout dikunci per kombinasi <strong>IP + Akun</strong>, sehingga serangan dari IP luar tidak mengganggu login guru/siswa di Wi-Fi sekolah.
          </p>
        </div>
      </div>

      {/* Historical Security Incidents Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Riwayat Insiden Login & Keamanan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              60 catatan terbaru khusus percobaan login gagal, pemblokiran 15 menit, dan pembukaan kunci oleh Admin.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari NIP, email, atau IP..."
                className="w-full sm:w-56 pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
              />
            </div>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value as any)}
              className="px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-medium focus:outline-none focus:border-blue-500"
            >
              <option value="all">Semua Insiden</option>
              <option value="LOGIN_LOCKED">Brute-Force Diblokir (15m)</option>
              <option value="LOGIN_FAILED">Login Gagal</option>
              <option value="LOGIN_UNLOCKED_BY_ADMIN">Dibuka oleh Admin</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Waktu</th>
                <th className="px-5 py-3">Akun / Target</th>
                <th className="px-5 py-3">Jenis Insiden</th>
                <th className="px-5 py-3">Domain</th>
                <th className="px-5 py-3">IP Asli</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                    Memuat data keamanan...
                  </td>
                </tr>
              ) : filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                    Belum ada insiden keamanan yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev) => {
                  const badge = getEventBadge(ev.action);
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                      <td className="px-5 py-3 text-slate-500 whitespace-nowrap">
                        {new Date(ev.createdAt).toLocaleString('id-ID')}
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{ev.identifier}</div>
                        {ev.actorName && <div className="text-[11px] text-slate-500">{ev.actorName}</div>}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-slate-600 dark:text-slate-400">
                        {ev.domain}
                      </td>
                      <td className="px-5 py-3 font-mono font-semibold text-rose-600 dark:text-rose-400">
                        {ev.ipAddress}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default TenantSecurityCenterPage;
