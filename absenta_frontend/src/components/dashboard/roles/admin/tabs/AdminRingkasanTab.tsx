import React, { useMemo, useState, Suspense, lazy } from 'react';
import { useQuery } from '@tanstack/react-query';
import { 
  Users, 
  GraduationCap, 
  Calendar,
  Settings,
  ShieldCheck,
  Activity,
  Layers,
  BookOpen,
  Building2,
  Key,
  History,
  Award,
  Printer,
  Clock,
  FileText,
  Archive,
  Network,
  MoveVertical,
  ClipboardList,
  AlertTriangle,
  AlertCircle,
  PlusCircle,
  ArrowRight,
  Database,
  MessageSquare,
  CreditCard,
  ShieldAlert,
  Lock,
  Ban,
  Smartphone,
  UserCheck,
  UserX,
} from 'lucide-react';
import { 
  HubCard, 
  HubActionGrid, 
  HubListRow,
  type HubActionItem,
} from '@/components/ui/hub';
import { Loader } from '@/components/ui/Loader';
import type { AdminTabId } from '../types';
import type { DashboardOverviewStats, ChartData } from '@/types/dashboard';
import type { AcademicStats } from '@/api/academic-stats.api';
import { getTenantActivityLogs, getTenantSecurityCenter, type ActivityLogItem } from '@/api/activityLog.api';
import { getComplianceEvaluation360, getLocalWhatsappStatus } from '@/api/whatsapp.api';
import {
  getDapodikStagingMeta,
  getDapodikStudentComparison,
  getDapodikGtkComparison,
  DEFAULT_DAPODIK_COMPARE_OPTIONS,
} from '@/api/dapodik.api';
import { getActionBadgeStyle } from '@/pages/academic/activity-log/activityLog.helpers';
import { cn } from '@/lib/utils';

const GlobalActionHubControlTower = lazy(() =>
  import('@/components/dashboard/shared/GlobalActionHubControlTower').then((m) => ({
    default: m.GlobalActionHubControlTower,
  }))
);

export interface AdminRingkasanTabProps {
  user?: any;
  stats?: DashboardOverviewStats | null;
  academicStats?: AcademicStats | null;
  chartData?: ChartData | null;
  recentLogs?: ActivityLogItem[];
  isLogsLoading?: boolean;
  loading?: boolean;
  tpTahun?: string;
  semNama?: string;
  onNavigateSubtab?: (subtab: AdminTabId) => void;
}

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSec < 60) return 'Baru saja';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)} mnt lalu`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} jam lalu`;
    if (diffSec < 172800) return 'Kemarin';
    return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
  } catch {
    return dateString;
  }
}

function getLogMeta(action: string) {
  const act = (action || '').toUpperCase();
  if (act.includes('CREATE') || act.includes('ADD') || act.includes('INSERT')) {
    return {
      icon: PlusCircle,
      color: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
    };
  }
  if (act.includes('DELETE') || act.includes('REMOVE') || act.includes('DROP')) {
    return {
      icon: AlertCircle,
      color: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400',
    };
  }
  if (act.includes('UPDATE') || act.includes('EDIT') || act.includes('PATCH')) {
    return {
      icon: Activity,
      color: 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400',
    };
  }
  if (act.includes('LOGIN') || act.includes('AUTH') || act.includes('PASSWORD')) {
    return {
      icon: Key,
      color: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400',
    };
  }
  return {
    icon: History,
    color: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  };
}

export const AdminRingkasanTab: React.FC<AdminRingkasanTabProps> = React.memo(({
  stats,
  academicStats,
  recentLogs = [],
  loading = false,
  onNavigateSubtab,
}) => {
  // Status Koneksi WhatsApp Gateway (Ringan, 60s staleTime)
  const { data: waStatusRes, isLoading: isWaStatusLoading } = useQuery({
    queryKey: ['admin-wa-gateway-status'],
    queryFn: () => getLocalWhatsappStatus().catch(() => null),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const waRawStatus = String(waStatusRes?.data?.status || waStatusRes?.status || '').toLowerCase();
  const isWaConnected = waRawStatus === 'connected' || waRawStatus === 'open' || waRawStatus === 'ready';
  const isWaConnecting = waRawStatus === 'connecting' || waRawStatus === 'qr';

  const totalSiswa = stats?.total_siswa ?? academicStats?.total_siswa ?? 0;
  const totalGuru = stats?.total_guru ?? academicStats?.total_guru ?? 0;
  const totalKelas = academicStats?.total_kelas ?? stats?.total_kelas ?? 0;
  const totalJurusan = academicStats?.total_jurusan ?? 0;

  // Phase 5 Audit Check 3: Below-the-Fold Query Deferral agar Strip Master & Radar Tugas selesai hidrasi dulu
  const [isDeferredReady, setIsDeferredReady] = useState(false);
  React.useEffect(() => {
    const win = window as any;
    const handle = win.requestIdleCallback
      ? win.requestIdleCallback(() => setIsDeferredReady(true), { timeout: 350 })
      : setTimeout(() => setIsDeferredReady(true), 250);
    return () => {
      if (win.cancelIdleCallback && typeof handle === 'number') {
        win.cancelIdleCallback(handle);
      } else {
        clearTimeout(handle);
      }
    };
  }, []);

  // Monitoring Kepatuhan Pengguna Sistem (SSOT Compliance 360 — deferred below-the-fold)
  const { data: complianceRes, isLoading: isComplianceLoading } = useQuery({
    queryKey: ['admin-compliance-evaluation-360'],
    queryFn: () => getComplianceEvaluation360(),
    enabled: isDeferredReady,
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const complianceSummary = complianceRes?.data?.summary;

  // Ringkasan Kesesuaian Data Dapodik (Mode STAGING — deferred below-the-fold, aman dari port 5774)
  const { data: dapodikStagingRes, isLoading: isDapodikMetaLoading } = useQuery({
    queryKey: ['admin-dapodik-staging-meta'],
    queryFn: () => getDapodikStagingMeta().catch(() => null),
    enabled: isDeferredReady,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const dapodikStagingMeta = dapodikStagingRes?.data;
  const hasDapodikStaging = Boolean(dapodikStagingMeta?.exists);

  const [dapodikEntityTab, setDapodikEntityTab] = useState<'siswa' | 'gtk'>('siswa');

  const { data: dapodikCompareRes, isLoading: isDapodikCompareLoading } = useQuery({
    queryKey: ['admin-dapodik-compare-staging'],
    queryFn: () => getDapodikStudentComparison(DEFAULT_DAPODIK_COMPARE_OPTIONS, false, 'STAGING').catch(() => null),
    enabled: isDeferredReady && hasDapodikStaging,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { data: dapodikGtkRes, isLoading: isDapodikGtkLoading } = useQuery({
    queryKey: ['admin-dapodik-gtk-compare-staging'],
    queryFn: () => getDapodikGtkComparison(false, 'STAGING').catch(() => null),
    enabled: isDeferredReady,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const dapodikSiswaSummary = dapodikCompareRes?.data?.summary;
  const dapodikGtkSummary = dapodikGtkRes?.data?.summary;
  const hasDapodikGtkStaging = Boolean(
    dapodikGtkRes?.data?.stagingMeta?.exists || (dapodikGtkSummary && (dapodikGtkSummary.totalDapodik > 0 || dapodikGtkSummary.totalAbsenta > 0))
  );

  const calcMatchPct = (s?: { totalDapodik: number; totalAbsenta: number; matchCount: number } | null) => {
    if (!s) return 0;
    const base = Math.max(s.totalDapodik ?? 0, s.totalAbsenta ?? 0);
    return base > 0 ? Math.round(((s.matchCount ?? 0) / base) * 100) : 0;
  };

  const dapodikSiswaPct = calcMatchPct(dapodikSiswaSummary);
  const dapodikGtkPct = calcMatchPct(dapodikGtkSummary);

  const activeDapodikSummary = dapodikEntityTab === 'siswa' ? dapodikSiswaSummary : dapodikGtkSummary;
  const activeDapodikHasStaging = dapodikEntityTab === 'siswa' ? hasDapodikStaging : hasDapodikGtkStaging;
  const activeDapodikSavedAt =
    dapodikEntityTab === 'siswa'
      ? dapodikStagingMeta?.savedAt
      : dapodikGtkRes?.data?.stagingMeta?.savedAt || dapodikGtkRes?.data?.lastCheckAt;
  const dapodikMatchPct = dapodikEntityTab === 'siswa' ? dapodikSiswaPct : dapodikGtkPct;
  const dapodikDiffTotal =
    (activeDapodikSummary?.mismatchCount ?? 0) +
    (activeDapodikSummary?.dapodikOnlyCount ?? 0) +
    (activeDapodikSummary?.absentaOnlyCount ?? 0);
  const isDapodikLoading =
    dapodikEntityTab === 'siswa'
      ? isDapodikMetaLoading || (hasDapodikStaging && isDapodikCompareLoading)
      : isDapodikGtkLoading;

  // ── Lazy Viewport Loading for Security & Activity Logs ──
  // Defer fetching bottom-of-page activity audit trail until viewport approaches
  const [isLogsInView, setIsLogsInView] = useState(false);
  const logsRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setIsLogsInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsLogsInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    if (logsRef.current) {
      observer.observe(logsRef.current);
    }
    return () => observer.disconnect();
  }, []);

  const { data: localLogsRes, isLoading: isLocalLogsLoading } = useQuery({
    queryKey: ['admin-recent-logs', 'WRITE'],
    queryFn: () => getTenantActivityLogs({ limit: 5, category: 'WRITE' }),
    enabled: isLogsInView,
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { data: securityRes, isLoading: isSecurityLoading } = useQuery({
    queryKey: ['tenant-security-center'],
    queryFn: getTenantSecurityCenter,
    enabled: isLogsInView,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const securitySummary = securityRes?.data?.summary;
  const hasSecurityAlert =
    (securitySummary?.activeLockoutsCount ?? 0) > 0 || (securitySummary?.failed24h ?? 0) >= 10;

  const effectiveLogs = (recentLogs && recentLogs.length > 0) ? recentLogs : (localLogsRes?.data?.logs || []);
  const effectiveLogsLoading = !isLogsInView ? true : isLocalLogsLoading;

  // ── BLOK 4: Pintasan Operasional Admin Berstandar Shopee-Grade Headerless Slider ──
  const actionItems: HubActionItem[] = useMemo(
    () => [
      {
        id: 'siswa',
        label: 'Data Siswa',
        icon: Users,
        iconColorClass: 'text-indigo-600 dark:text-indigo-400',
        onClick: () => onNavigateSubtab?.('siswa'),
      },
      {
        id: 'dapodik',
        label: 'Integrasi Dapodik',
        icon: Database,
        iconColorClass: 'text-cyan-600 dark:text-cyan-400',
        onClick: () => onNavigateSubtab?.('dapodik'),
      },
      {
        id: 'guru',
        label: 'Guru & Staf',
        icon: GraduationCap,
        iconColorClass: 'text-blue-600 dark:text-blue-400',
        onClick: () => onNavigateSubtab?.('guru'),
      },
      {
        id: 'kelas',
        label: 'Daftar Kelas',
        icon: Layers,
        iconColorClass: 'text-emerald-600 dark:text-emerald-400',
        onClick: () => onNavigateSubtab?.('kelas'),
      },
      {
        id: 'jurusan',
        label: 'Jurusan',
        icon: Building2,
        iconColorClass: 'text-purple-600 dark:text-purple-400',
        onClick: () => onNavigateSubtab?.('jurusan'),
      },
      {
        id: 'mapel',
        label: 'Mata Pelajaran',
        icon: BookOpen,
        iconColorClass: 'text-teal-600 dark:text-teal-400',
        onClick: () => onNavigateSubtab?.('mapel'),
      },
      {
        id: 'tahun_pelajaran',
        label: 'Tahun Ajaran',
        icon: Calendar,
        iconColorClass: 'text-amber-600 dark:text-amber-400',
        onClick: () => onNavigateSubtab?.('tahun_pelajaran'),
      },
      {
        id: 'semester',
        label: 'Semester',
        icon: Clock,
        iconColorClass: 'text-sky-600 dark:text-sky-400',
        onClick: () => onNavigateSubtab?.('semester'),
      },
      {
        id: 'dokumen',
        label: 'Dokumen',
        icon: FileText,
        iconColorClass: 'text-indigo-600 dark:text-indigo-400',
        onClick: () => onNavigateSubtab?.('dokumen'),
      },
      {
        id: 'berkas_ptk',
        label: 'Berkas PTK',
        icon: Archive,
        iconColorClass: 'text-amber-600 dark:text-amber-400',
        onClick: () => onNavigateSubtab?.('berkas_ptk'),
      },
      {
        id: 'jenis_kegiatan',
        label: 'Jenis Kegiatan',
        icon: Activity,
        iconColorClass: 'text-rose-600 dark:text-rose-400',
        onClick: () => onNavigateSubtab?.('jenis_kegiatan'),
      },
      {
        id: 'struktur_organisasi',
        label: 'Struktur Organisasi',
        icon: Network,
        iconColorClass: 'text-cyan-600 dark:text-cyan-400',
        onClick: () => onNavigateSubtab?.('struktur_organisasi'),
      },
      {
        id: 'kenaikan_kelas',
        label: 'Kenaikan Kelas',
        icon: MoveVertical,
        iconColorClass: 'text-emerald-600 dark:text-emerald-400',
        onClick: () => onNavigateSubtab?.('kenaikan_kelas'),
      },
      {
        id: 'cetak_berkas',
        label: 'Cetak Berkas',
        icon: ClipboardList,
        iconColorClass: 'text-violet-600 dark:text-violet-400',
        onClick: () => onNavigateSubtab?.('cetak_berkas'),
      },
      {
        id: 'kartu_pelajar',
        label: 'Kartu Pelajar & ID',
        icon: CreditCard,
        iconColorClass: 'text-blue-600 dark:text-blue-400',
        onClick: () => onNavigateSubtab?.('kartu_pelajar'),
      },
      {
        id: 'users',
        label: 'Akun Pengguna',
        icon: Key,
        iconColorClass: 'text-rose-600 dark:text-rose-400',
        onClick: () => onNavigateSubtab?.('users'),
      },
      {
        id: 'roles',
        label: 'Peran & Akses',
        icon: Award,
        iconColorClass: 'text-purple-600 dark:text-purple-400',
        onClick: () => onNavigateSubtab?.('roles'),
      },
      {
        id: 'audit',
        label: 'Log Aktivitas',
        icon: History,
        iconColorClass: 'text-slate-600 dark:text-slate-400',
        onClick: () => onNavigateSubtab?.('audit'),
      },
      {
        id: 'kepatuhan',
        label: 'Kepatuhan Sistem',
        icon: ShieldCheck,
        iconColorClass: 'text-indigo-600 dark:text-indigo-400',
        onClick: () => onNavigateSubtab?.('kepatuhan'),
      },
      {
        id: 'sekolah',
        label: 'Kop Surat',
        icon: Printer,
        iconColorClass: 'text-orange-600 dark:text-orange-400',
        onClick: () => onNavigateSubtab?.('sekolah'),
      },
      {
        id: 'wa_gateway',
        label: 'WA Gateway',
        icon: MessageSquare,
        iconColorClass: 'text-emerald-600 dark:text-emerald-400',
        onClick: () => onNavigateSubtab?.('wa_gateway'),
      },
      {
        id: 'pengaturan',
        label: 'Pengaturan',
        icon: Settings,
        iconColorClass: 'text-slate-700 dark:text-slate-300',
        onClick: () => onNavigateSubtab?.('pengaturan'),
      },
    ],
    [onNavigateSubtab]
  );

  const totalCompliancePtk = complianceSummary?.total_guru || 0;
  const dormantPtkCount =
    (complianceSummary?.stale_count ?? 0) + (complianceSummary?.never_touched_count ?? 0);
  const compliantPct = totalCompliancePtk > 0
    ? Math.round(((complianceSummary?.compliant_80_count ?? 0) / totalCompliancePtk) * 100)
    : 0;
  const partialPct = totalCompliancePtk > 0
    ? Math.round(((complianceSummary?.partial_50_79_count ?? 0) / totalCompliancePtk) * 100)
    : 0;
  const lowPct = totalCompliancePtk > 0
    ? Math.max(0, 100 - compliantPct - partialPct)
    : 0;

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      {/* ── 0. STRIP RINGKAS MASTER DATA & STATUS LAYANAN (1-Card Flat Bento) ── */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800/80">
          <button
            type="button"
            onClick={() => onNavigateSubtab?.('siswa')}
            className="px-4 py-3 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>Siswa Aktif</span>
              <GraduationCap className="w-3.5 h-3.5 text-indigo-500 opacity-80" />
            </div>
            <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {loading && totalSiswa === 0 ? '—' : totalSiswa.toLocaleString('id-ID')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSubtab?.('guru')}
            className="px-4 py-3 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>Guru &amp; PTK</span>
              <Users className="w-3.5 h-3.5 text-blue-500 opacity-80" />
            </div>
            <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {loading && totalGuru === 0 ? '—' : totalGuru.toLocaleString('id-ID')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSubtab?.('kelas')}
            className="px-4 py-3 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>Rombel Aktif</span>
              <Layers className="w-3.5 h-3.5 text-emerald-500 opacity-80" />
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                {loading && totalKelas === 0 ? '—' : totalKelas.toLocaleString('id-ID')}
              </span>
              {totalJurusan > 0 && (
                <span className="text-[10px] font-medium text-slate-400">
                  {totalJurusan} jurusan
                </span>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSubtab?.('wa_gateway')}
            className="px-4 py-3 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>WhatsApp Gateway</span>
              <MessageSquare className="w-3.5 h-3.5 text-emerald-500 opacity-80" />
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              <span
                className={cn(
                  'w-2 h-2 rounded-full shrink-0',
                  isWaStatusLoading
                    ? 'bg-slate-300 animate-pulse'
                    : isWaConnected
                    ? 'bg-emerald-500'
                    : isWaConnecting
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-rose-500'
                )}
              />
              <span
                className={cn(
                  'text-sm font-extrabold truncate',
                  isWaStatusLoading
                    ? 'text-slate-400'
                    : isWaConnected
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : isWaConnecting
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400'
                )}
              >
                {isWaStatusLoading
                  ? 'Memeriksa...'
                  : isWaConnected
                  ? 'Terhubung'
                  : isWaConnecting
                  ? 'Menghubungkan'
                  : 'Terputus'}
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* ── 1. RADAR TUGAS: Monitoring Tugas Lintas Jabatan / Divisi (Global Action Hub SSOT) ── */}
      <Suspense
        fallback={
          <div className="h-44 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 animate-pulse" />
        }
      >
        <GlobalActionHubControlTower mode="admin" />
      </Suspense>

      {/* ── 2. Pintasan Operasional Slider 1-Baris Headerless (Khusus Mobile/Tablet) ── */}
      <HubCard className="lg:hidden" bodyClassName="py-2.5 px-2">
        <HubActionGrid items={actionItems} variant="slider" />
      </HubCard>

      {/* ── 3. KEPATUHAN PENGGUNA SISTEM (SSOT Compliance 360) ── */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3 min-h-[144px]">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <UserCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Kepatuhan Pengguna
            </h3>
            {totalCompliancePtk > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {totalCompliancePtk} PTK
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigateSubtab?.('kepatuhan')}
            className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
          >
            <span>Kepatuhan Sistem</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 rounded-xl border border-slate-200/70 dark:border-slate-800 divide-y sm:divide-y-0 divide-x divide-slate-200/70 dark:divide-slate-800 overflow-hidden bg-slate-50/60 dark:bg-slate-950/60">
          {[
            {
              label: 'Aktif Login',
              value: isComplianceLoading ? '—' : `${complianceSummary?.active_within_threshold_pct ?? 0}%`,
              sub: isComplianceLoading ? '' : `${complianceSummary?.active_within_threshold_count ?? 0}/${totalCompliancePtk} PTK`,
              icon: UserCheck,
              valueCls: 'text-emerald-600 dark:text-emerald-400',
            },
            {
              label: 'WA Valid',
              value: isComplianceLoading ? '—' : `${complianceSummary?.wa_valid_pct ?? 0}%`,
              sub: isComplianceLoading ? '' : `${complianceSummary?.wa_valid_count ?? 0}/${totalCompliancePtk} PTK`,
              icon: MessageSquare,
              valueCls: 'text-indigo-600 dark:text-indigo-400',
            },
            {
              label: 'Aplikasi',
              value: isComplianceLoading ? '—' : `${complianceSummary?.app_installed_pct ?? 0}%`,
              sub: isComplianceLoading ? '' : `${complianceSummary?.app_installed_count ?? 0}/${totalCompliancePtk} PTK`,
              icon: Smartphone,
              valueCls: 'text-blue-600 dark:text-blue-400',
            },
            {
              label: 'Belum Aktif',
              value: isComplianceLoading ? '—' : String(dormantPtkCount),
              sub: isComplianceLoading
                ? ''
                : (complianceSummary?.never_touched_count ?? 0) > 0
                ? `${complianceSummary?.never_touched_count} belum login`
                : 'Semua pernah login',
              icon: UserX,
              valueCls: dormantPtkCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-700 dark:text-slate-200',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => onNavigateSubtab?.('kepatuhan')}
                className="text-left px-3 py-2.5 hover:bg-white dark:hover:bg-slate-900/80 transition cursor-pointer"
              >
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>{item.label}</span>
                  <Icon className="w-3.5 h-3.5 opacity-70" />
                </div>
                <div className={cn('text-base font-extrabold tabular-nums mt-0.5', item.valueCls)}>
                  {item.value}
                </div>
                {item.sub && (
                  <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                    {item.sub}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {!isComplianceLoading && totalCompliancePtk > 0 && (
          <div className="space-y-1.5">
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              {compliantPct > 0 && (
                <div className="h-full bg-emerald-500 transition-all" style={{ width: `${compliantPct}%` }} />
              )}
              {partialPct > 0 && (
                <div className="h-full bg-amber-400 transition-all" style={{ width: `${partialPct}%` }} />
              )}
              {lowPct > 0 && (
                <div className="h-full bg-rose-500 transition-all" style={{ width: `${lowPct}%` }} />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Patuh ({complianceSummary?.compliant_80_count ?? 0})</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span>Sebagian ({complianceSummary?.partial_50_79_count ?? 0})</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  <span>Rendah ({complianceSummary?.low_below_50_count ?? 0})</span>
                </span>
              </div>
              {complianceSummary?.is_rfid_enforced && (
                <span className="text-[10px] font-medium text-slate-400">
                  RFID {complianceSummary.rfid_enrolled_pct}% ({complianceSummary.rfid_enrolled_count}/{totalCompliancePtk})
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── 4. SINKRONISASI DAPODIK (SSOT Staging Reconciliation: Siswa + Guru/GTK) ── */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3 min-h-[144px]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <Database className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Sinkronisasi Dapodik
            </h3>
            {!isDapodikLoading && (
              activeDapodikHasStaging && activeDapodikSummary ? (
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0',
                    dapodikDiffTotal === 0
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                      : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                  )}
                >
                  {dapodikDiffTotal === 0 ? 'Selaras 100%' : `${dapodikMatchPct}% Selaras`}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                  Belum Sinkron
                </span>
              )
            )}
            {activeDapodikSavedAt && (
              <span className="text-[10px] text-slate-400 dark:text-slate-500 hidden md:inline">
                • Snapshot {formatRelativeTime(activeDapodikSavedAt)}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
              <button
                type="button"
                onClick={() => setDapodikEntityTab('siswa')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5',
                  dapodikEntityTab === 'siswa'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                <span>Siswa</span>
                {hasDapodikStaging && dapodikSiswaSummary && (
                  <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {dapodikSiswaPct}%
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setDapodikEntityTab('gtk')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5',
                  dapodikEntityTab === 'gtk'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                <span>Guru &amp; GTK</span>
                {hasDapodikGtkStaging && dapodikGtkSummary && (
                  <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {dapodikGtkPct}%
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigateSubtab?.('dapodik')}
              className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
            >
              <span>Integrasi Dapodik</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {isDapodikLoading ? (
          <div className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
        ) : !activeDapodikHasStaging || !activeDapodikSummary ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Belum ada snapshot {dapodikEntityTab === 'siswa' ? 'Siswa' : 'Guru & GTK'} Dapodik tersimpan untuk dibandingkan.
            </span>
            <button
              type="button"
              onClick={() => onNavigateSubtab?.('dapodik')}
              className="text-xs font-bold text-cyan-700 dark:text-cyan-400 hover:underline shrink-0 text-left cursor-pointer"
            >
              Tarik Data Dapodik &rarr;
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 rounded-xl border border-slate-200/70 dark:border-slate-800 divide-y sm:divide-y-0 divide-x divide-slate-200/70 dark:divide-slate-800 overflow-hidden bg-slate-50/60 dark:bg-slate-950/60">
              {[
                {
                  label: 'Selaras',
                  value: activeDapodikSummary.matchCount,
                  sub: `dari ${activeDapodikSummary.totalDapodik.toLocaleString('id-ID')} Dapodik`,
                  valueCls: 'text-emerald-600 dark:text-emerald-400',
                },
                {
                  label: 'Beda Data',
                  value: activeDapodikSummary.mismatchCount,
                  sub: 'perlu pemutakhiran',
                  valueCls:
                    activeDapodikSummary.mismatchCount > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-700 dark:text-slate-200',
                },
                {
                  label: 'Hanya Dapodik',
                  value: activeDapodikSummary.dapodikOnlyCount,
                  sub: 'belum di Absenta',
                  valueCls:
                    activeDapodikSummary.dapodikOnlyCount > 0
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-700 dark:text-slate-200',
                },
                {
                  label: 'Hanya Absenta',
                  value: activeDapodikSummary.absentaOnlyCount,
                  sub: 'tidak di Dapodik',
                  valueCls:
                    activeDapodikSummary.absentaOnlyCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-700 dark:text-slate-200',
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onNavigateSubtab?.('dapodik')}
                  className="text-left px-3 py-2.5 hover:bg-white dark:hover:bg-slate-900/80 transition cursor-pointer"
                >
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {item.label}
                  </div>
                  <div className={cn('text-base font-extrabold tabular-nums mt-0.5', item.valueCls)}>
                    {item.value.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                    {item.sub}
                  </div>
                </button>
              ))}
            </div>

            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-500',
                  dapodikMatchPct >= 95 ? 'bg-emerald-500' : dapodikMatchPct >= 80 ? 'bg-cyan-500' : 'bg-amber-500'
                )}
                style={{ width: `${Math.min(100, dapodikMatchPct)}%` }}
              />
            </div>
          </>
        )}
      </div>

      {/* ── 6. BLOK 6: Keamanan + Aktivitas ── */}
      <div ref={logsRef} className="space-y-4">
        {/* Widget Ringkasan Security Center */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              {hasSecurityAlert ? (
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                Keamanan
              </h3>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0',
                  hasSecurityAlert
                    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                )}
              >
                {hasSecurityAlert ? 'Waspada' : 'Aman'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onNavigateSubtab?.('security_center')}
              className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
            >
              <span>Security Center</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 rounded-xl border border-slate-200/70 dark:border-slate-800 divide-y sm:divide-y-0 divide-x divide-slate-200/70 dark:divide-slate-800 overflow-hidden bg-slate-50/60 dark:bg-slate-950/60">
            {[
              {
                label: 'Lockout',
                value: securitySummary?.activeLockoutsCount ?? 0,
                icon: Lock,
                alertCls: 'text-rose-600 dark:text-rose-400',
              },
              {
                label: 'Gagal 24j',
                value: securitySummary?.failed24h ?? 0,
                icon: AlertTriangle,
                alertCls: 'text-amber-600 dark:text-amber-400',
              },
              {
                label: 'IP Diblokir',
                value: securitySummary?.blockedIpsCount ?? 0,
                icon: Ban,
                alertCls: 'text-red-600 dark:text-red-400',
              },
              {
                label: 'Sesi Aktif',
                value: securitySummary?.activeSessionsCount ?? 0,
                icon: Users,
                alertCls: 'text-indigo-600 dark:text-indigo-400',
                alwaysAccent: true,
              },
            ].map((item) => {
              const Icon = item.icon;
              const isReady = isLogsInView && !isSecurityLoading;
              const hasValue = item.value > 0;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onNavigateSubtab?.('security_center')}
                  className="text-left px-3 py-2.5 hover:bg-white dark:hover:bg-slate-900/80 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <span>{item.label}</span>
                    <Icon className="w-3.5 h-3.5 opacity-70" />
                  </div>
                  <div
                    className={cn(
                      'text-base font-extrabold tabular-nums mt-0.5',
                      !isReady
                        ? 'text-slate-400'
                        : item.alwaysAccent || hasValue
                        ? item.alertCls
                        : 'text-slate-700 dark:text-slate-200'
                    )}
                  >
                    {!isReady ? '—' : item.value}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <HubCard
          title="Aktivitas"
          actionLabel="Semua Log"
          onAction={() => onNavigateSubtab?.('audit')}
          noPadding={true}
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {effectiveLogsLoading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader size="sm" />
                <span>Memuat aktivitas...</span>
              </div>
            ) : effectiveLogs.length > 0 ? (
              effectiveLogs?.map((log) => {
              const meta = getLogMeta(log.action);
              const actorName = log.user?.name || 'Sistem';
              return (
                <HubListRow
                  key={log.id}
                  icon={meta.icon}
                  iconColorClass={meta.color}
                  title={log.description || `${log.action} pada ${log.entity}`}
                  subtitle={`${actorName} • ${formatRelativeTime(log.created_at)}`}
                  rightBadge={
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-md text-[9px] font-mono font-bold border shrink-0',
                        getActionBadgeStyle(log.action)
                      )}
                    >
                      {log.action}
                    </span>
                  }
                  onClick={() => onNavigateSubtab?.('audit')}
                />
              );
            })
          ) : (
            <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">
              Belum ada aktivitas
            </div>
          )}
        </div>
      </HubCard>
      </div>
    </div>
  );
});

AdminRingkasanTab.displayName = 'AdminRingkasanTab';
