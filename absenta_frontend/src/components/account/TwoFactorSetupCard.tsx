import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ShieldCheck, KeyRound, Copy, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getTwoFactorStatus,
  setupTwoFactor,
  enableTwoFactor,
  disableTwoFactor,
} from '@/api/auth.api';

interface TwoFactorSetupCardProps {
  title?: string;
  subtitle?: string;
  onStatusChange?: () => void;
}

export const TwoFactorSetupCard: React.FC<TwoFactorSetupCardProps> = ({
  title = 'Keamanan 2FA — Google Authenticator',
  subtitle = 'Lindungi akun Anda dengan kode OTP 6 digit dari aplikasi Google Authenticator setiap kali login.',
  onStatusChange,
}) => {
  const [twoFaSetupData, setTwoFaSetupData] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [twoFaCodeInput, setTwoFaCodeInput] = useState('');
  const [twoFaDisableCode, setTwoFaDisableCode] = useState('');
  const [showDisable2fa, setShowDisable2fa] = useState(false);

  const { data: twoFaRes, refetch: refetch2fa } = useQuery({
    queryKey: ['auth-2fa-status'],
    queryFn: getTwoFactorStatus,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const twoFaEnabled = Boolean(twoFaRes?.data?.enabled);

  const start2faSetupMutation = useMutation({
    mutationFn: () => setupTwoFactor(),
    onSuccess: (result) => {
      if (result?.success && result?.data) {
        setTwoFaSetupData(result.data);
        setTwoFaCodeInput('');
      }
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyiapkan QR Google Authenticator.');
    },
  });

  const enable2faMutation = useMutation({
    mutationFn: (code: string) => enableTwoFactor(code),
    onSuccess: (result) => {
      toast.success(result?.message || 'Google Authenticator (2FA) berhasil diaktifkan!');
      setTwoFaSetupData(null);
      setTwoFaCodeInput('');
      refetch2fa();
      onStatusChange?.();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Kode 6 digit tidak valid.');
    },
  });

  const disable2faMutation = useMutation({
    mutationFn: (code: string) => disableTwoFactor(code),
    onSuccess: (result) => {
      toast.success(result?.message || '2FA berhasil dinonaktifkan.');
      setShowDisable2fa(false);
      setTwoFaDisableCode('');
      refetch2fa();
      onStatusChange?.();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menonaktifkan 2FA.');
    },
  });

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 ${
              twoFaEnabled
                ? 'bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-500/10 dark:border-emerald-500/25 dark:text-emerald-400'
                : 'bg-amber-50 border-amber-200 text-amber-600 dark:bg-amber-500/10 dark:border-amber-500/25 dark:text-amber-400'
            }`}
          >
            {twoFaEnabled ? <ShieldCheck className="w-5 h-5" /> : <KeyRound className="w-5 h-5" />}
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">{title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          </div>
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-bold border ${
            twoFaEnabled
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/25'
              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/25'
          }`}
        >
          {twoFaEnabled ? '2FA AKTIF' : '2FA NONAKTIF'}
        </span>
      </div>

      {!twoFaEnabled ? (
        !twoFaSetupData ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Walau kata sandi bocor atau ditebak, akun Anda tetap aman karena login membutuhkan kode 6 digit di HP Anda. Jika HP hilang, Admin Sekolah dapat mereset 2FA Anda.
            </p>
            <button
              type="button"
              disabled={start2faSetupMutation.isPending}
              onClick={() => start2faSetupMutation.mutate()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shrink-0 cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {start2faSetupMutation.isPending ? 'Menyiapkan QR...' : 'Aktifkan Google Authenticator'}
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (twoFaCodeInput.length === 6) enable2faMutation.mutate(twoFaCodeInput);
            }}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-emerald-300 dark:border-emerald-500/30"
          >
            <div className="grid grid-cols-1 sm:grid-cols-[190px_1fr] gap-5 items-center">
              <div className="bg-white p-2 rounded-2xl mx-auto shadow border border-slate-200">
                <img src={twoFaSetupData.qrDataUrl} alt="QR Google Authenticator" className="w-40 h-40" />
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold uppercase tracking-wider text-[11px]">
                    Langkah 1 — Pindai QR Code
                  </span>
                  <p className="text-slate-600 dark:text-slate-300 mt-1">
                    Buka <strong>Google Authenticator</strong> di HP → tekan <strong>+</strong> → pilih <strong>Pindai kode QR</strong>.
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 text-[11px] block mb-1">Atau salin kunci manual (Base32):</span>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-300 font-mono text-xs break-all select-all">
                      {twoFaSetupData.secret}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(twoFaSetupData.secret);
                        toast.success('Secret Key Base32 disalin.');
                      }}
                      className="p-2 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                      title="Salin Secret Key"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div>
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold uppercase tracking-wider text-[11px] block mb-1">
                    Langkah 2 — Verifikasi Kode 6 Digit
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      placeholder="000000"
                      value={twoFaCodeInput}
                      onChange={(e) => setTwoFaCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="w-36 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-emerald-500 text-slate-900 dark:text-white font-mono text-base tracking-[0.25em] text-center outline-none"
                    />
                    <button
                      type="submit"
                      disabled={enable2faMutation.isPending || twoFaCodeInput.length !== 6}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold transition cursor-pointer"
                    >
                      {enable2faMutation.isPending ? 'Memverifikasi...' : 'Verifikasi & Aktifkan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTwoFaSetupData(null)}
                      className="px-3 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold transition cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </form>
        )
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/5 border border-emerald-200 dark:border-emerald-500/20">
            <div className="text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Login akun Anda kini dilindungi <strong>Password + 6 Digit Google Authenticator</strong>.</span>
            </div>
            <button
              type="button"
              onClick={() => setShowDisable2fa((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 border border-rose-200 dark:border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-bold transition shrink-0 cursor-pointer"
            >
              {showDisable2fa ? 'Batal' : 'Nonaktifkan 2FA'}
            </button>
          </div>

          {showDisable2fa && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (twoFaDisableCode.length === 6) disable2faMutation.mutate(twoFaDisableCode);
              }}
              className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-rose-200 dark:border-rose-500/30 flex flex-wrap items-center gap-3 text-xs"
            >
              <span className="text-slate-700 dark:text-slate-300">
                Masukkan kode 6 digit Google Authenticator saat ini untuk konfirmasi:
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                placeholder="000000"
                value={twoFaDisableCode}
                onChange={(e) => setTwoFaDisableCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-32 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-center tracking-[0.25em] outline-none"
              />
              <button
                type="submit"
                disabled={disable2faMutation.isPending || twoFaDisableCode.length !== 6}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold transition cursor-pointer"
              >
                {disable2faMutation.isPending ? 'Memproses...' : 'Konfirmasi Nonaktifkan'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
