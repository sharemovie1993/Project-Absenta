import type { ActivityLogCategory, ActivityLogItem } from '../../../api/activityLog.api';

export const ACTION_OPTIONS = [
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

export const CATEGORY_TABS: Array<{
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

export const PAGE_SIZE_OPTIONS = [25, 50, 100];

export function getActionBadgeStyle(action: string): string {
  const act = action.toUpperCase();

  if (act.startsWith('VIEW_') || act === 'USER_LOGOUT') {
    return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700';
  }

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

  if (act === 'USER_LOGIN' || act.includes('CREATED') || act.includes('IMPORTED')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900/50';
  }

  if (act.includes('PASSWORD') || act.startsWith('SYSTEM_') || act.startsWith('ATTENDANCE_')) {
    return 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900/50';
  }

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

export function getUserInitials(name?: string | null): string {
  if (!name) return 'SY';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function formatNumberId(val: number): string {
  return val.toLocaleString('id-ID');
}

/**
 * Sanitasi sel CSV terhadap CSV Formula Injection (OWASP).
 * Mencegah sel yang diawali =, +, -, @, tab, atau CR dieksekusi sebagai formula di Excel.
 */
export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function exportActivityLogsToCsv(
  logs: ActivityLogItem[],
  activeCategory: ActivityLogCategory,
  page: number
): boolean {
  if (!logs || logs.length === 0) return false;

  const headers = ['Waktu', 'Pengguna', 'Email', 'Aksi', 'Entitas', 'ID Entitas', 'Rincian Aktivitas'];
  const rows =
    logs?.map((log) => {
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
    }) || [];

  const csvContent = '\uFEFF' + [headers?.map(escapeCsvCell).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const exportDate = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `log-aktivitas-${activeCategory.toLowerCase()}-hal-${page}-${exportDate}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
