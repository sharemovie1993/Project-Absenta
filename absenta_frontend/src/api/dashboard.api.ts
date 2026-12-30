import { requestWithFallback } from "./apiUtils";
import type { 
  DashboardOverviewResponse, 
  ChartDataResponse,
  StatistikKelasResponse,
  StatistikGuruResponse,
  KepsekEscalationsResponse
} from "../types/dashboard";
import { toLocalDate, toLocalMonth } from "../utils/attendance/time";

// Dashboard Overview - GET /dashboard/overview
export async function getDashboardOverview(tanggal?: string): Promise<DashboardOverviewResponse> {
  const params = tanggal ? { tanggal } : {};
  return requestWithFallback<DashboardOverviewResponse>('get', '/dashboard/overview', { 
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// Grafik Kehadiran Siswa Bulanan - GET /dashboard/grafik/siswa/:bulan
export async function getAttendanceChart(bulan?: string): Promise<ChartDataResponse> {
  const currentMonth = bulan || toLocalMonth(); // YYYY-MM format
  return requestWithFallback<ChartDataResponse>('get', `/dashboard/grafik/siswa/${currentMonth}`, {
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// Grafik Kehadiran Guru Bulanan - GET /dashboard/grafik/guru/:bulan
export async function getTeacherAttendanceChart(bulan?: string): Promise<ChartDataResponse> {
  const currentMonth = bulan || toLocalMonth(); // YYYY-MM format
  return requestWithFallback<ChartDataResponse>('get', `/dashboard/grafik/guru/${currentMonth}`, {
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// Statistik Kelas Harian - GET /dashboard/statistik/kelas/:tanggal
export async function getDailyClassStats(tanggal?: string): Promise<StatistikKelasResponse> {
  const currentDate = tanggal || toLocalDate(); // YYYY-MM-DD format
  return requestWithFallback<StatistikKelasResponse>('get', `/dashboard/statistik/kelas/${currentDate}`);
}

// Statistik Guru Harian - GET /dashboard/statistik/guru/:tanggal
export async function getDailyTeacherStats(tanggal?: string): Promise<StatistikGuruResponse> {
  const currentDate = tanggal || toLocalDate(); // YYYY-MM-DD format
  return requestWithFallback<StatistikGuruResponse>('get', `/dashboard/statistik/guru/${currentDate}`);
}

// Dashboard Stats - GET /dashboard/stats
export async function getDashboardStats(): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/stats');
}

// Recent Payments - GET /payments/list
export async function getRecentPayments(limit = 5) {
  const res = await requestWithFallback<{ success: boolean; data: { payments: any[] } }>('get', `/payments/list`, { params: { limit } });
  return res.data.payments;
}

// Payment Chart - GET /dashboard/payment-chart
export async function getPaymentChart() {
  const res = await requestWithFallback<{ success: boolean; data: any }>('get', '/dashboard/payment-chart');
  return res.data;
}

// Recent tenant registrations - GET /dashboard/recent-tenant-registrations
export async function getRecentTenantRegistrations(limit = 10, days = 30) {
  const res = await requestWithFallback<{ success: boolean; data: any[] }>('get', '/dashboard/recent-tenant-registrations', { params: { limit, days } });
  return res.data;
}

// Guru Attendance Status - GET /dashboard/guru/attendance
export async function getGuruAttendanceStatus(): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/guru/attendance');
}

// Violation Stats - GET /dashboard/kesiswaan/violations
export async function getViolationStats(): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/kesiswaan/violations');
}

// Supervision Schedule - GET /dashboard/kurikulum/supervision
export async function getSupervisionSchedule(): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/kurikulum/supervision');
}

export async function getKepsekEscalations(limit: number = 10): Promise<KepsekEscalationsResponse> {
  return requestWithFallback<KepsekEscalationsResponse>('get', '/dashboard/kepsek/escalations', { params: { limit } });
}

// Hubin Stats - GET /dashboard/hubin/stats
export async function getHubinStats(): Promise<any> {
    return requestWithFallback<any>('get', '/dashboard/hubin/stats');
}

// Sarpras Stats - GET /dashboard/sarpras/stats
export async function getSarprasStats(): Promise<any> {
    return requestWithFallback<any>('get', '/dashboard/sarpras/stats');
}

// TU Stats - GET /dashboard/tu/stats
export async function getTUStats(): Promise<any> {
    return requestWithFallback<any>('get', '/dashboard/tu/stats');
}

// Gerbang Stats - GET /dashboard/gerbang/stats
export async function getGerbangDashboardStats(): Promise<any> {
    return requestWithFallback<any>('get', '/dashboard/gerbang/stats');
}

// Petugas Stats - GET /dashboard/petugas/stats
export async function getPetugasDashboardStats(): Promise<any> {
    return requestWithFallback<any>('get', '/dashboard/petugas/stats');
}

// Guru Leaderboard - GET /dashboard/leaderboard-guru
export async function getGuruLeaderboard(limit = 10): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/leaderboard-guru', { params: { limit } });
}

// Kaprog Stats - GET /dashboard/kaprog/stats
export interface KaprogStatsParams {
  jurusan_id?: string;
  tahun_pelajaran_id?: string;
  semester_id?: string;
}

export async function getKaprogStats(params?: KaprogStatsParams): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/kaprog/stats', {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// Walas Stats - GET /dashboard/walas/stats
export interface WalasStatsParams {
  kelas_id?: string;
  tahun_pelajaran_id?: string;
  semester_id?: string;
}

export async function getWalasStats(params?: WalasStatsParams): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/walas/stats', {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// Kepegawaian Stats - GET /dashboard/kepegawaian/stats
export interface KepegawaianStatsParams {
  tahun_pelajaran_id?: string;
  semester_id?: string;
}

export async function getKepegawaianStats(params?: KepegawaianStatsParams): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/kepegawaian/stats', {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// Toolman Stats - GET /dashboard/toolman/stats
export async function getToolmanStats(params?: { jurusan_id?: string }): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/toolman/stats', {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// Kabeng Stats - GET /dashboard/kabeng/stats
export async function getKabengStats(): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/kabeng/stats', {
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// BKK Stats - GET /dashboard/bkk/stats
export async function getBkkStats(): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/bkk/stats', {
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// Kurikulum Global Monitoring - GET /dashboard/kurikulum/monitoring-global
export async function getKbmGlobalMonitoring(tanggal?: string): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/kurikulum/monitoring-global', {
    params: tanggal ? { tanggal } : {},
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// TU (Tata Usaha) Stats - GET /dashboard/tu/stats
export interface TuStatsParams {
  tahun_pelajaran_id?: string;
  semester_id?: string;
}

export async function getTuStats(params?: TuStatsParams): Promise<any> {
  return requestWithFallback<any>('get', '/dashboard/tu/stats', {
    params,
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

// ⚡ Unified Action Hub (Cross-Divisional Smart Nudge) - GET /dashboard/my-action-hub
export interface UnifiedActionItem {
  id: string;
  division: 'KURIKULUM' | 'RAPOR' | 'KESISWAAN' | 'PIKET' | 'HUBIN' | 'SARPRAS' | 'BPBK' | 'TU' | 'KOPERASI' | 'CBT';
  urgency: 'CRITICAL' | 'TODAY' | 'UPCOMING' | 'INFO';
  title: string;
  subtitle: string;
  badgeText: string;
  deadline?: string | null;
  progress?: {
    current: number;
    total: number;
    percent: number;
    label: string;
    variant?: 'rose' | 'amber' | 'indigo' | 'emerald';
  };
  action: {
    label: string;
    type: 'NAVIGATE' | 'MODAL';
    target: string;
    payload?: Record<string, any>;
  };
  sourceModule: {
    table: string;
    entityId: string;
  };
  /** Sekat jabatan: tugas ini muncul karena peran apa (Guru, Kajur, Piket, dst) */
  roleGroup?: {
    key: string;
    label: string;
    order: number;
  };
}

export interface ActionHubSummary {
  total: number;
  critical: number;
  today: number;
  upcoming: number;
}

export interface ActionHubResponse {
  success: boolean;
  data: {
    summary: ActionHubSummary;
    actions: UnifiedActionItem[];
  };
}

export async function getMyActionHub(): Promise<ActionHubResponse> {
  return requestWithFallback<ActionHubResponse>('get', '/dashboard/my-action-hub', {
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}

export type GlobalActionRoleKey = string;

export type GlobalActionUrgency = 'CRITICAL' | 'WARNING' | 'INFO';

export interface GlobalActionPic {
  name: string;
  unit?: string | null;
  phone?: string | null;
  foto?: string | null;
  userId?: string | null;
  extraCount?: number;
}

export interface GlobalActionTaskItem {
  id: string;
  roleKey: GlobalActionRoleKey;
  roleLabel: string;
  urgency: GlobalActionUrgency;
  title: string;
  subtitle: string;
  count: number;
  countLabel: string;
  pic?: GlobalActionPic | null;
  progress?: {
    current: number;
    total: number;
    percent: number;
    label: string;
    variant?: 'rose' | 'amber' | 'indigo' | 'emerald';
  };
  targetPath: string;
  actionLabel: string;
  waMessage?: string;
  source?: 'SSOT_ACTION_HUB' | 'GLOBAL_QUEUE';
}

export interface GlobalActionDivisionSummary {
  roleKey: GlobalActionRoleKey;
  roleLabel: string;
  order?: number;
  totalTasks: number;
  totalPendingCount: number;
  criticalCount: number;
  warningCount: number;
}

export interface GlobalActionHubResponse {
  success: boolean;
  data: {
    summary: {
      totalTasks: number;
      totalPendingItems: number;
      criticalCount: number;
      warningCount: number;
      infoCount: number;
      divisionsAffected: number;
      scannedUsersCount?: number;
      completedCount?: number;
      isScanning?: boolean;
      generatedAt: string;
    };
    divisions: GlobalActionDivisionSummary[];
    tasks: GlobalActionTaskItem[];
  };
}

export async function getGlobalActionHub(
  forceRefresh = false,
  includeCompleted = false
): Promise<GlobalActionHubResponse> {
  const params = new URLSearchParams();
  if (forceRefresh) params.set('refresh', '1');
  if (includeCompleted) params.set('includeCompleted', '1');
  const qs = params.toString() ? `?${params.toString()}` : '';
  return requestWithFallback<GlobalActionHubResponse>('get', `/dashboard/global-action-hub${qs}`, {
    headers: { 'X-Skip-403-Redirect': 'true' }
  });
}


