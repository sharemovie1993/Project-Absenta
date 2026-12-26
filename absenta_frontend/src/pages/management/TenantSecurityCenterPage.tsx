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
  CheckCircle2,
  AlertTriangle,
  Ban,
  LogOut,
  Users,
  Download,
  Plus,
  KeyRound,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getTenantSecurityCenter,
  unlockTenantLoginLockout,
  blockTenantIp,
  unblockTenantIp,
  forceLogoutTenantUser,
  resetTenantUserTwoFactor,
  getSecurityCenterTurnstile,
  saveSecurityCenterTurnstile,
  toggleNewLoginWaAlert,
  TenantSecurityEvent,
} from '@/api/activityLog.api';
import { TwoFactorSetupCard } from '@/components/account/TwoFactorSetupCard';

type ActionFilter =
  | 'all'
  | 'LOGIN_LOCKED'
  | 'PASSWORD_SPRAY_BLOCKED'
  | 'PRIVILEGED_NEW_LOGIN'
  | 'LOGIN_FAILED'
  | 'LOGIN_UNLOCKED_BY_ADMIN'
  | 'IP_BLOCKED_BY_ADMIN'
  | 'IP_UNBLOCKED_BY_ADMIN'
  | 'USER_FORCE_LOGOUT_BY_ADMIN';

function getEventBadge(action: string) {
  switch (action) {
    case 'LOGIN_LOCKED':
      return {
        label: 'Brute-Force Diblokir (15m)',
        cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
      };
    case 'PASSWORD_SPRAY_BLOCKED':
      return {
        label: 'Auto-Block Spraying (24j)',
        cls: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-500/20 dark:text-red-300 dark:border-red-500/40',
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
    case 'IP_BLOCKED_BY_ADMIN':
      return {
        label: 'IP Diblokir Admin',
        cls: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30',
      };
    case 'IP_UNBLOCKED_BY_ADMIN':
      return {
        label: 'Blokir IP Dibuka',
        cls: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30',
      };
    case 'USER_FORCE_LOGOUT_BY_ADMIN':
      return {
        label: 'Paksa Logout Admin',
        cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
      };
    case 'TWO_FACTOR_ENABLED':
      return {
        label: '2FA Diaktifkan',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
      };
    case 'TWO_FACTOR_DISABLED':
      return {
        label: '2FA Dinonaktifkan',
        cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
      };
    case 'TWO_FACTOR_RESET_BY_ADMIN':
      return {
        label: '2FA Direset Admin',
        cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
      };
    case 'TWO_FACTOR_STATIC_PIN_SET':
      return {
        label: 'PIN 2FA Statis Disetel',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
      };
    case 'TWO_FACTOR_STATIC_PIN_REMOVED':
      return {
        label: 'PIN 2FA Statis Dihapus',
        cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
      };
    case 'TWO_FACTOR_STATIC_PIN_LOGIN':
      return {
        label: 'Login via PIN 2FA Statis',
        cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
      };
    case 'PRIVILEGED_NEW_LOGIN':
      return {
        label: 'Login IP/Perangkat Baru',
        cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
      };
    default:
      return {
        label: action,
        cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
  }
}

function formatDurationRemaining(minutes: number): string {
  if (minutes >= 1440) {
    const days = Math.floor(minutes / 1440);
    const hrs = Math.ceil((minutes % 1440) / 60);
    return hrs > 0 ? `~${days}h ${hrs}j` : `~${days} hari`;
  }
  if (minutes >= 60) {
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return mins > 0 ? `~${hrs}j ${mins}m` : `~${hrs} jam`;
  }
  return `~${minutes} menit`;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function TenantSecurityCenterPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [sessionSearch, setSessionSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<ActionFilter>('all');

  // Form blokir IP manual
  const [ipInput, setIpInput] = useState('');
  const [ipReason, setIpReason] = useState('');
  const [ipDurationHours, setIpDurationHours] = useState<number>(24);

  const resetUser2faMutation = useMutation({
    mutationFn: (userId: string) => resetTenantUserTwoFactor(userId),
    onSuccess: (result) => {
      toast.success(result?.message || '2FA pengguna berhasil direset.');
      queryClient.invalidateQueries({ queryKey: ['tenant-security-center'] });
      queryClient.invalidateQueries({ queryKey: ['auth-2fa-status'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal mereset 2FA pengguna.');
    },
  });

  // Cloudflare Turnstile Config (Anti-Bot Registrasi & Lupa Password)
  const [tsSiteKey, setTsSiteKey] = useState('');
  const [tsSecretKey, setTsSecretKey] = useState('');
  const [tsInitialized, setTsInitialized] = useState(false);

  const { data: tsRes, refetch: refetchTurnstile } = useQuery({
    queryKey: ['security-center-turnstile'],
    queryFn: getSecurityCenterTurnstile,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  if (tsRes?.data && !tsInitialized) {
    setTsSiteKey(tsRes.data.siteKey || '');
    setTsInitialized(true);
  }

  const saveTurnstileMutation = useMutation({
    mutationFn: () =>
      saveSecurityCenterTurnstile({
        siteKey: tsSiteKey.trim(),
        secretKey: tsSecretKey.trim() || undefined,
      }),
    onSuccess: (result) => {
      toast.success(result?.message || 'Konfigurasi Cloudflare Turnstile disimpan.');
      setTsSecretKey('');
      refetchTurnstile();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan konfigurasi Turnstile.');
    },
  });

  const toggleNewLoginAlertMutation = useMutation({
    mutationFn: (enabled: boolean) => toggleNewLoginWaAlert(enabled),
    onSuccess: (result) => {
      toast.success(result?.message || 'Pengaturan notifikasi WA diperbarui.');
      invalidateSecurity();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal memperbarui pengaturan notifikasi WA.');
    },
  });

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['tenant-security-center'],
    queryFn: getTenantSecurityCenter,
    staleTime: 20_000,
    refetchOnWindowFocus: false,
  });

  const invalidateSecurity = () => {
    queryClient.invalidateQueries({ queryKey: ['tenant-security-center'] });
  };

  const unlockMutation = useMutation({
    mutationFn: (lockoutKey: string) => unlockTenantLoginLockout(lockoutKey),
    onSuccess: (result) => {
      toast.success(result?.message || 'Kunci login berhasil dibuka.');
      invalidateSecurity();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal membuka kunci login.');
    },
  });

  const blockIpMutation = useMutation({
    mutationFn: (payload: { ipAddress: string; reason?: string; durationHours?: number }) =>
      blockTenantIp(payload),
    onSuccess: (result) => {
      toast.success(result?.message || 'IP berhasil diblokir.');
      setIpInput('');
      setIpReason('');
      invalidateSecurity();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal memblokir IP.');
    },
  });

  const unblockIpMutation = useMutation({
    mutationFn: (ipAddress: string) => unblockTenantIp(ipAddress),
    onSuccess: (result) => {
      toast.success(result?.message || 'Blokir IP berhasil dibuka.');
      invalidateSecurity();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal membuka blokir IP.');
    },
  });

  const forceLogoutMutation = useMutation({
    mutationFn: (userId: string) => forceLogoutTenantUser(userId),
    onSuccess: (result) => {
      toast.success(result?.message || 'Sesi pengguna berhasil dihentikan paksa.');
      invalidateSecurity();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal memaksa logout pengguna.');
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
    () => new Set(blockedIps.map((b) => b.ipAddress)),
    [blockedIps]
  );

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    if (!q) return activeSessions;
    return activeSessions.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.roleName.toLowerCase().includes(q) ||
        s.deviceHint.toLowerCase().includes(q)
    );
  }, [activeSessions, sessionSearch]);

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

  const handleBlockIpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ipInput.trim();
    if (!trimmed) {
      toast.error('Masukkan alamat IP yang ingin diblokir.');
      return;
    }
    blockIpMutation.mutate({
      ipAddress: trimmed,
      reason: ipReason.trim() || undefined,
      durationHours: ipDurationHours,
    });
  };

  const handleExportCsv = () => {
    if (filteredEvents.length === 0) {
      toast.error('Tidak ada data insiden untuk diekspor.');
      return;
    }
    const headers = ['Waktu', 'Akun/Target', 'Pelaku/Admin', 'Jenis Insiden', 'Keterangan', 'Domain', 'IP Asli'];
    const rows = filteredEvents.map((ev) => [
      new Date(ev.createdAt).toLocaleString('id-ID'),
      ev.identifier,
      ev.actorName || '-',
      getEventBadge(ev.action).label,
      ev.reason || '-',
      ev.domain || '-',
      ev.ipAddress || '-',
    ]);

    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) => row.map(escapeCsvCell).join(','))
        .join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `laporan-keamanan-sekolah-${dateTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Berhasil mengekspor ${filteredEvents.length} catatan keamanan ke CSV.`);
  };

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
              Pantau percobaan login gagal, lockout brute-force 15 menit, blokir IP manual, sesi pengguna aktif, dan ekspor laporan keamanan.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={isLoading || filteredEvents.length === 0}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
        </div>
      </div>

      {/* Google Authenticator 2FA Card (Akun Admin Saat Ini) */}
      <TwoFactorSetupCard
        title="Keamanan 2FA — Google Authenticator (Akun Admin Anda)"
        subtitle="Wajibkan kode OTP 6 digit dari HP Anda saat login. Pengguna lain (Guru/Staf/Siswa) juga dapat mengaktifkannya secara opsional di halaman Profil."
        onStatusChange={invalidateSecurity}
      />

      {/* Manajemen Reset 2FA Pengguna Sekolah (jika HP hilang / ganti HP) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-500" />
              Pengguna Sekolah dengan 2FA Aktif (Reset Darurat)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Jika guru, staf, atau siswa kehilangan HP / aplikasi Google Authenticator terhapus, klik Reset 2FA agar bisa login kembali dengan password biasa.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25">
            {twoFactorUsers.length} Akun Aktif
          </span>
        </div>

        {twoFactorUsers.length === 0 ? (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-500">
            Belum ada pengguna di sekolah ini yang mengaktifkan Google Authenticator (2FA).
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
            {twoFactorUsers.map((u) => (
              <div
                key={u.userId}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{u.fullName}</span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      {u.roleName}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {u.email}
                    {u.enabledAt ? ` • Aktif sejak ${new Date(u.enabledAt).toLocaleDateString('id-ID')}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={resetUser2faMutation.isPending}
                  onClick={() => {
                    if (window.confirm(`Reset 2FA Google Authenticator milik ${u.fullName} (${u.email})?`)) {
                      resetUser2faMutation.mutate(u.userId);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold transition shrink-0 cursor-pointer disabled:opacity-50"
                >
                  Reset 2FA
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cloudflare Turnstile Anti-Bot Config */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-orange-500" />
              Cloudflare Turnstile (Anti-Bot Registrasi &amp; Lupa Password)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Lindungi form Pendaftaran Sekolah (/register-tenant) &amp; Lupa Password dari bot tanpa mengganggu login harian guru/siswa.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
              tsRes?.data?.enabled
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25'
                : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
            }`}
          >
            {tsRes?.data?.enabled ? `AKTIF (${tsRes.data.secretKeyMasked})` : 'NONAKTIF'}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveTurnstileMutation.mutate();
          }}
          className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2.5 items-end"
        >
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Turnstile Site Key</label>
            <input
              type="text"
              value={tsSiteKey}
              onChange={(e) => setTsSiteKey(e.target.value)}
              placeholder="0x4AAAAAAA..."
              className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Turnstile Secret Key {tsRes?.data?.secretKeyMasked ? '(Kosongkan jika tetap)' : ''}
            </label>
            <input
              type="password"
              value={tsSecretKey}
              onChange={(e) => setTsSecretKey(e.target.value)}
              placeholder="0x4AAAAAAA..."
              className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-orange-500"
            />
          </div>
          <button
            type="submit"
            disabled={saveTurnstileMutation.isPending}
            className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer h-[34px]"
          >
            {saveTurnstileMutation.isPending ? 'Menyimpan...' : 'Simpan'}
          </button>
        </form>
      </div>

      {/* Notifikasi WA Login IP/Perangkat Baru untuk Akun Penting */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-blue-500" />
            Notifikasi WA Login IP / Perangkat Baru (Akun Penting)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Otomatis mencatat audit &amp; mengirim peringatan WhatsApp (lengkap dengan kota/ISP &amp; perangkat) saat <strong>Admin, Kepala Sekolah, Bendahara, atau Waka</strong> login dari IP/perangkat baru.
          </p>
        </div>
        <button
          type="button"
          disabled={toggleNewLoginAlertMutation.isPending}
          onClick={() => toggleNewLoginAlertMutation.mutate(!(protections?.newLoginWaAlertEnabled !== false))}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
            protections?.newLoginWaAlertEnabled !== false ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
          }`}
          title="Aktifkan / Nonaktifkan Notifikasi WA Login IP Baru"
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              protections?.newLoginWaAlertEnabled !== false ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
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
          <p className="text-[11px] text-slate-500 mt-1">
            Terkunci 24j: {summary?.locked24h ?? 0} kali
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">IP Diblokir</span>
            <Ban className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-red-600 dark:text-red-400 mt-2">
            {isLoading ? '—' : summary?.blockedIpsCount ?? 0}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            IP unik tercatat: {summary?.uniqueIpsCount ?? 0} IP
          </p>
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
            Insiden 7 hari: {summary?.incidents7d ?? 0}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Sesi Aktif</span>
            <Users className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-indigo-600 dark:text-indigo-400 mt-2">
            {isLoading ? '—' : summary?.activeSessionsCount ?? 0}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Pengguna terautentikasi di sekolah
          </p>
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
                Akun &amp; IP Sedang Terkunci (Lockout 15 Menit)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Jika ada guru atau siswa yang salah mengetik kata sandi 6x, klik Buka Kunci agar bisa login kembali segera.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30 shrink-0">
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
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold transition shrink-0 disabled:opacity-50 cursor-pointer"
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

      {/* 2-Column Manual IP Blocklist + Active Sessions & Force Logout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Manual IP Blocklist */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Ban className="w-4 h-4 text-red-500" />
                Blokir IP Manual
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Blokir alamat IP mencurigakan agar tidak dapat mengakses login maupun portal sekolah.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30 shrink-0">
              {blockedIps.length} Diblokir
            </span>
          </div>

          <form onSubmit={handleBlockIpSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              placeholder="Contoh: 103.120.45.88"
              className="sm:col-span-5 px-3 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-red-500"
            />
            <select
              value={ipDurationHours}
              onChange={(e) => setIpDurationHours(Number(e.target.value))}
              className="sm:col-span-3 px-2.5 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-medium focus:outline-none focus:border-red-500"
            >
              <option value={1}>1 Jam</option>
              <option value={6}>6 Jam</option>
              <option value={24}>24 Jam</option>
              <option value={168}>7 Hari</option>
            </select>
            <button
              type="submit"
              disabled={blockIpMutation.isPending}
              className="sm:col-span-4 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Blokir IP
            </button>
            <input
              type="text"
              value={ipReason}
              onChange={(e) => setIpReason(e.target.value)}
              placeholder="Alasan blokir (opsional, mis. spam login berulang)"
              className="sm:col-span-12 px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-red-500"
            />
          </form>

          {isLoading ? (
            <div className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          ) : blockedIps.length === 0 ? (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-500 flex items-center gap-2">
              <Globe className="w-4 h-4 text-slate-400 shrink-0" />
              Belum ada IP yang diblokir secara manual di sekolah ini.
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {blockedIps.map((item) => (
                <div
                  key={item.ipAddress}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 p-3 rounded-xl bg-red-50/40 dark:bg-red-500/5 border border-red-200/70 dark:border-red-500/20"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-red-700 dark:text-red-400">
                        {item.ipAddress}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-300">
                        Sisa {formatDurationRemaining(item.remainingMinutes)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">
                      {item.reason} • oleh {item.blockedByName}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={unblockIpMutation.isPending}
                    onClick={() => unblockIpMutation.mutate(item.ipAddress)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition shrink-0 disabled:opacity-50 cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Buka Blokir
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active Sessions & Force Logout */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-500" />
                Sesi Aktif &amp; Paksa Logout
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hentikan sesi pengguna seketika jika perangkat hilang atau terindikasi penyalahgunaan akun.
              </p>
            </div>
            <div className="relative sm:w-44 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
                placeholder="Cari pengguna..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="h-32 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          ) : filteredSessions.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-500 text-center">
              Tidak ada sesi pengguna aktif yang cocok.
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {filteredSessions.map((sess) => (
                <div
                  key={sess.userId}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          sess.isOnlineNow ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                        title={sess.isOnlineNow ? 'Aktif dalam 15 menit terakhir' : 'Sesi tersimpan'}
                      />
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {sess.fullName}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                        {sess.roleName}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {sess.email} • {sess.sessionCount} perangkat • {new Date(sess.lastActivityAt).toLocaleString('id-ID')}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={forceLogoutMutation.isPending}
                    onClick={() => {
                      if (window.confirm(`Paksa logout semua sesi aktif milik ${sess.fullName}?`)) {
                        forceLogoutMutation.mutate(sess.userId);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold transition shrink-0 disabled:opacity-50 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Paksa Logout
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Historical Security Incidents Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Riwayat Insiden Login &amp; Keamanan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              100 catatan terbaru khusus login gagal, pemblokiran 15 menit, blokir IP manual, dan paksa logout oleh Admin.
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
              onChange={(e) => setActionFilter(e.target.value as ActionFilter)}
              className="px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-medium focus:outline-none focus:border-blue-500"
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

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Waktu</th>
                <th className="px-5 py-3">Akun / Target</th>
                <th className="px-5 py-3">Jenis Insiden</th>
                <th className="px-5 py-3">Domain</th>
                <th className="px-5 py-3">IP Asli</th>
                <th className="px-5 py-3 text-right">Aksi Cepat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                    Memuat data keamanan...
                  </td>
                </tr>
              ) : filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                    Belum ada insiden keamanan yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev) => {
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
                      <td className="px-5 py-3 text-right whitespace-nowrap">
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
      </div>
    </div>
  );
}

export default TenantSecurityCenterPage;
