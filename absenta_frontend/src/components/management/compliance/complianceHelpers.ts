import { formatDate } from '@/utils/date.utils';
import type { TouchActivitySegment } from '@/api/whatsapp.api';

export interface TeacherComplianceItem {
  id: string;
  nama: string;
  nip: string;
  noWa: string;
  mapel: string;
  jabatan: string;
  rfidEnrolled: boolean;
  hasUserAccount: boolean;
  lastLogin: string | null;
  lastTouchedAt?: string | null;
  lastTouchChannelLabel?: string | null;
  daysSinceLastTouch?: number | null;
  touchSegment?: TouchActivitySegment;
  isAppInstalled?: boolean;
  appVersion?: string | null;
  isWaBotConnected?: boolean;
  kbmSessions7d?: number;
  complianceScore: number;
  issues: string[];
}

export interface StudentComplianceItem {
  id: string;
  nama: string;
  nisn: string;
  kelas: string;
  noWaOrtu: string;
  rfidEnrolled: boolean;
  hasUserAccount: boolean;
  lastLogin: string | null;
  complianceScore: number;
  issues: string[];
}

export interface ComplianceStats {
  totalGuru: number;
  totalSiswa: number;
  teacherRfidPct: number;
  teacherWaPct: number;
  teacherLoginPct?: number;
  teacherActiveTouch7dPct?: number;
  teacherStale7dCount?: number;
  teacherNeverTouchedCount?: number;
  teacherAppInstalledPct?: number;
  teacherWaBotConnectedPct?: number;
  studentRfidPct: number;
  studentWaPct: number;
  studentLoginPct?: number;
  guruActiveCount: number;
  guruPassiveCount: number;
  guruDormantCount: number;
  siswaActiveCount?: number;
  siswaPassiveCount?: number;
  siswaDormantCount?: number;
}

export function formatLastLogin(dateStr?: string | Date | null): {
  text: string;
  isRecent: boolean;
  daysAgo: number | null;
} {
  if (!dateStr) return { text: 'Belum Pernah', isRecent: false, daysAgo: null };
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return { text: 'Belum Pernah', isRecent: false, daysAgo: null };

  const now = new Date();
  const diffMs = Math.max(0, now.getTime() - d.getTime());
  const diffHours = diffMs / (1000 * 60 * 60);

  if (diffHours < 1) {
    return { text: 'Baru saja', isRecent: true, daysAgo: 0 };
  }
  if (diffHours < 24) {
    const hours = Math.max(1, Math.floor(diffHours));
    return { text: `${hours} jam lalu`, isRecent: true, daysAgo: 0 };
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return { text: `${diffDays} hari lalu`, isRecent: true, daysAgo: diffDays };
  }
  if (diffDays <= 45) {
    return { text: `${diffDays} hari lalu`, isRecent: false, daysAgo: diffDays };
  }

  return {
    text: formatDate(d),
    isRecent: false,
    daysAgo: diffDays,
  };
}

export function getComplianceBadge(score: number) {
  if (score >= 80) {
    return {
      label: 'Lengkap',
      grade: 'Lengkap',
      color: 'text-emerald-700 dark:text-emerald-300',
      bg: 'bg-emerald-50 dark:bg-emerald-950/50',
      border: 'border-emerald-200 dark:border-emerald-800',
    };
  }
  if (score >= 50) {
    return {
      label: 'Sebagian',
      grade: 'Sebagian',
      color: 'text-amber-700 dark:text-amber-300',
      bg: 'bg-amber-50 dark:bg-amber-950/50',
      border: 'border-amber-200 dark:border-amber-800',
    };
  }
  return {
    label: 'Belum Lengkap',
    grade: 'Belum Lengkap',
    color: 'text-rose-700 dark:text-rose-300',
    bg: 'bg-rose-50 dark:bg-rose-950/50',
    border: 'border-rose-200 dark:border-rose-800',
  };
}

export function computeComplianceScore(params: {
  rfidEnrolled: boolean;
  noWa: string;
  hasUserAccount: boolean;
  lastLogin: string | null;
  isRfidEnforced?: boolean;
  rfidMissingMsg: string;
  waMissingMsg: string;
  accountMissingMsg: string;
}): { complianceScore: number; issues: string[] } {
  const issues: string[] = [];
  const enforceRfid = params.isRfidEnforced ?? false;
  let score = enforceRfid ? 20 : 30;

  if (enforceRfid) {
    if (params.rfidEnrolled) {
      score += 20;
    } else {
      issues.push(params.rfidMissingMsg);
    }
  }

  const cleanWa = params.noWa.replace(/\D/g, '');
  if (cleanWa && cleanWa.length >= 8) {
    score += 25;
  } else {
    issues.push(params.waMissingMsg);
  }

  if (params.hasUserAccount) {
    score += 15;
  } else {
    issues.push(params.accountMissingMsg);
  }

  if (params.lastLogin) {
    const lastLoginDate = new Date(params.lastLogin);
    const daysSinceLogin = (Date.now() - lastLoginDate.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceLogin < 7) {
      score += 30;
    } else if (daysSinceLogin <= 14) {
      score += 15;
      issues.push(`Sudah ${Math.floor(daysSinceLogin)} hari belum menyentuh platform.`);
    } else {
      issues.push(`Aktivitas terakhir sudah lebih dari ${Math.floor(daysSinceLogin)} hari.`);
    }
  } else {
    issues.push('Belum pernah login / menyentuh portal aplikasi Absenta.');
  }

  return { complianceScore: Math.min(100, score), issues };
}
