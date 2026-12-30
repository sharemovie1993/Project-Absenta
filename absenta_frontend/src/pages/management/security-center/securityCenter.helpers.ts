import { z } from 'zod';
import type { TenantSecurityEvent } from '@/api/activityLog.api';

export type SecurityCenterTab = 'incidents' | 'sessions' | 'settings';

export type ActionFilter =
  | 'all'
  | 'LOGIN_LOCKED'
  | 'PASSWORD_SPRAY_BLOCKED'
  | 'PRIVILEGED_NEW_LOGIN'
  | 'LOGIN_FAILED'
  | 'LOGIN_UNLOCKED_BY_ADMIN'
  | 'IP_BLOCKED_BY_ADMIN'
  | 'IP_UNBLOCKED_BY_ADMIN'
  | 'USER_FORCE_LOGOUT_BY_ADMIN';

export const blockIpFormSchema = z.object({
  ipAddress: z
    .string()
    .trim()
    .min(3, 'Masukkan alamat IP yang valid.')
    .max(64, 'Alamat IP terlalu panjang.'),
  reason: z.string().trim().max(200).optional(),
  durationHours: z.number().int().min(1).max(720),
});

export function getEventBadge(action: string): { label: string; cls: string } {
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

export function formatDurationRemaining(minutes: number): string {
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

/**
 * Sanitasi CSV Formula Injection (OWASP)
 */
export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function exportSecurityEventsCsv(events: TenantSecurityEvent[]): boolean {
  if (!events || events.length === 0) return false;
  const headers = ['Waktu', 'Akun/Target', 'Pelaku/Admin', 'Jenis Insiden', 'Keterangan', 'Domain', 'IP Asli'];
  const rows =
    events?.map((ev) => [
      new Date(ev.createdAt).toLocaleString('id-ID'),
      ev.identifier,
      ev.actorName || '-',
      getEventBadge(ev.action).label,
      ev.reason || '-',
      ev.domain || '-',
      ev.ipAddress || '-',
    ]) || [];

  const csvContent =
    '\uFEFF' +
    [headers, ...rows]
      ?.map((row) => row?.map(escapeCsvCell).join(','))
      .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const exportDate = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `laporan-keamanan-sekolah-${exportDate}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
