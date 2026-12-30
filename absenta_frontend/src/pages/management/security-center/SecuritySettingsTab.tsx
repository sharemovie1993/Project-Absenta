import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getSecurityCenterTurnstile,
  resetTenantUserTwoFactor,
  saveSecurityCenterTurnstile,
  toggleNewLoginWaAlert,
  type TenantTwoFactorUser,
} from '@/api/activityLog.api';
import { TwoFactorSetupCard } from '@/components/account/TwoFactorSetupCard';

interface SecuritySettingsTabProps {
  twoFactorUsers: TenantTwoFactorUser[];
  newLoginWaAlertEnabled: boolean;
  onInvalidateSecurity: () => void;
}

export const SecuritySettingsTab: React.FC<SecuritySettingsTabProps> = React.memo(
  ({ twoFactorUsers, newLoginWaAlertEnabled, onInvalidateSecurity }) => {
    const queryClient = useQueryClient();
    const [tsSiteKey, setTsSiteKey] = useState('');
    const [tsSecretKey, setTsSecretKey] = useState('');
    const [tsInitialized, setTsInitialized] = useState(false);

    const { data: tsRes, refetch: refetchTurnstile } = useQuery({
      queryKey: ['security-center-turnstile'],
      queryFn: getSecurityCenterTurnstile,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    });

    useEffect(() => {
      if (tsRes?.data && !tsInitialized) {
        setTsSiteKey(tsRes.data.siteKey || '');
        setTsInitialized(true);
      }
    }, [tsRes, tsInitialized]);

    const resetUser2faMutation = useMutation({
      mutationFn: (userId: string) => resetTenantUserTwoFactor(userId),
      onSuccess: (result) => {
        toast.success(result?.message || '2FA pengguna berhasil direset.');
        onInvalidateSecurity();
        queryClient.invalidateQueries({ queryKey: ['auth-2fa-status'] });
      },
      onError: (err: unknown) => {
        const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(msg || 'Gagal mereset 2FA pengguna.');
      },
    });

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
      onError: (err: unknown) => {
        const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(msg || 'Gagal menyimpan konfigurasi Turnstile.');
      },
    });

    const toggleNewLoginAlertMutation = useMutation({
      mutationFn: (enabled: boolean) => toggleNewLoginWaAlert(enabled),
      onSuccess: (result) => {
        toast.success(result?.message || 'Pengaturan notifikasi WA diperbarui.');
        onInvalidateSecurity();
      },
      onError: (err: unknown) => {
        const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(msg || 'Gagal memperbarui pengaturan notifikasi WA.');
      },
    });

    return (
      <div className="space-y-4">
        {/* 2FA Setup Akun Admin Saat Ini */}
        <TwoFactorSetupCard
          title="Keamanan 2FA — Google Authenticator (Akun Admin Anda)"
          subtitle="Wajibkan kode OTP 6 digit dari HP Anda saat login. Pengguna lain (Guru/Staf/Siswa) juga dapat mengaktifkannya di halaman Profil."
          onStatusChange={onInvalidateSecurity}
        />

        {/* Grid 2 Kolom Sejajar: Reset 2FA Pengguna + Turnstile & Notif WA */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* Kolom Kiri: Reset Darurat 2FA Pengguna */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-emerald-500" />
                  Pengguna 2FA Aktif (Reset Darurat)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Reset 2FA jika guru, staf, atau siswa kehilangan HP / ganti perangkat.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25 shrink-0">
                {twoFactorUsers.length} Akun
              </span>
            </div>

            {twoFactorUsers.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-500">
                Belum ada pengguna sekolah yang mengaktifkan Google Authenticator (2FA).
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {twoFactorUsers?.map((u) => (
                  <div
                    key={u.userId}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {u.fullName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                          {u.roleName}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {u.email}
                        {u.enabledAt ? ` • ${new Date(u.enabledAt).toLocaleDateString('id-ID')}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={resetUser2faMutation.isPending}
                      onClick={() => {
                        if (window.confirm(`Reset 2FA milik ${u.fullName} (${u.email})?`)) {
                          resetUser2faMutation.mutate(u.userId);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] font-semibold transition shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      Reset 2FA
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Kolom Kanan: Turnstile + Notifikasi WA Login Baru dalam 1 Kontainer */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xs divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {/* Cloudflare Turnstile */}
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-orange-500" />
                    Cloudflare Turnstile (Anti-Bot)
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Proteksi form registrasi &amp; lupa password dari bot.
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                    tsRes?.data?.enabled
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25'
                      : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                  }`}
                >
                  {tsRes?.data?.enabled ? `Aktif (${tsRes.data.secretKeyMasked})` : 'Nonaktif'}
                </span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveTurnstileMutation.mutate();
                }}
                className="space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="ts-site-key" className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Site Key
                    </label>
                    <input
                      id="ts-site-key"
                      type="text"
                      value={tsSiteKey}
                      onChange={(e) => setTsSiteKey(e.target.value)}
                      placeholder="0x4AAAAAAA..."
                      className="w-full h-9 px-3 text-xs font-mono rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="ts-secret-key" className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Secret Key {tsRes?.data?.secretKeyMasked ? '(opsional)' : ''}
                    </label>
                    <input
                      id="ts-secret-key"
                      type="password"
                      value={tsSecretKey}
                      onChange={(e) => setTsSecretKey(e.target.value)}
                      placeholder="0x4AAAAAAA..."
                      className="w-full h-9 px-3 text-xs font-mono rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saveTurnstileMutation.isPending}
                    className="h-8 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                  >
                    {saveTurnstileMutation.isPending ? 'Menyimpan...' : 'Simpan Turnstile'}
                  </button>
                </div>
              </form>
            </div>

            {/* Notifikasi WA Login IP/Perangkat Baru */}
            <div className="p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-blue-500 shrink-0" />
                  Notifikasi WA Login IP/Perangkat Baru
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Kirim peringatan WhatsApp otomatis saat <strong>Admin, Kepsek, Bendahara, atau Waka</strong> login dari IP/perangkat baru.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={newLoginWaAlertEnabled}
                aria-label="Toggle Notifikasi WA Login IP atau Perangkat Baru"
                disabled={toggleNewLoginAlertMutation.isPending}
                onClick={() => toggleNewLoginAlertMutation.mutate(!newLoginWaAlertEnabled)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  newLoginWaAlertEnabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    newLoginWaAlertEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

SecuritySettingsTab.displayName = 'SecuritySettingsTab';
export default SecuritySettingsTab;
