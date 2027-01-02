import axiosInstance from '@/lib/axiosInstance';

export interface WhatsappConfig {
  id?: string;
  tenant_id?: string;
  provider_name: string;
  api_url: string;
  api_token: string;
  sender_number?: string;
  is_active: boolean;
  template_absen_masuk?: string;
  template_absen_pulang?: string;
  template_absen_mapel?: string;
  template_izin?: string;
  template_tagihan_spp?: string;
  template_pengumuman?: string;
}

export const getWhatsappConfig = async () => {
  const response = await axiosInstance.get('/whatsapp/config');
  return response.data;
};

export const saveWhatsappConfig = async (data: WhatsappConfig) => {
  const response = await axiosInstance.post('/whatsapp/config', data);
  return response.data;
};

export const testWhatsappConnection = async (testNumber: string) => {
  const response = await axiosInstance.post('/whatsapp/test', { test_number: testNumber });
  return response.data;
};

export const connectLocalWhatsapp = async () => {
  const response = await axiosInstance.post('/whatsapp/connect');
  return response.data;
};

export const disconnectLocalWhatsapp = async () => {
  const response = await axiosInstance.post('/whatsapp/disconnect');
  return response.data;
};

export const getLocalWhatsappStatus = async () => {
  const response = await axiosInstance.get('/whatsapp/status');
  return response.data;
};

export const getLocalWhatsappQR = async () => {
  const response = await axiosInstance.get('/whatsapp/qr');
  return response.data;
};

// ── WA Chat Log ────────────────────────────────────────────────────────────────

export interface WaChatContact {
  phone: string;
  nama: string | null;
  role: string | null;
  last_message: string;
  last_direction: 'IN' | 'OUT';
  last_at: string;
  total_in: number;
  total_out: number;
}

export interface WaChatMessage {
  id: string;
  direction: 'IN' | 'OUT';
  message: string;
  nama: string | null;
  role: string | null;
  delivery_status?: 'SENT' | 'DELIVERED' | 'READ' | string | null;
  created_at: string;
}

export const getWaChatLogContacts = async (params?: {
  search?: string;
  page?: number;
  limit?: number;
}) => {
  const response = await axiosInstance.get('/whatsapp/chat-logs', { params });
  return response.data as {
    success: boolean;
    data: WaChatContact[];
    total: number;
    page: number;
    limit: number;
  };
};

export const getWaChatLogDetail = async (
  phone: string,
  params?: { page?: number; limit?: number }
) => {
  const encodedPhone = encodeURIComponent(phone);
  const response = await axiosInstance.get(`/whatsapp/chat-logs/${encodedPhone}`, { params });
  return response.data as {
    success: boolean;
    data: WaChatMessage[];
    total: number;
    page: number;
    limit: number;
  };
};

// ── WA Participating Groups ───────────────────────────────────────────────────

export interface WaGroupInfo {
  id: string;
  subject: string;
  creation: string | null;
  owner: string | null;
  participantsCount: number;
  announce: boolean;
  isCommunity: boolean;
}

export const getWaParticipatingGroups = async (refresh = false) => {
  const response = await axiosInstance.get('/whatsapp/groups', {
    params: refresh ? { refresh: 'true' } : undefined,
  });
  return response.data as {
    success: boolean;
    data: WaGroupInfo[];
    message?: string;
  };
};

// ── WA Onboarding & Greeting Broadcast ────────────────────────────────────────

export interface WaOnboardingUser {
  id: string;
  userType: 'GURU' | 'SISWA' | 'ORTU';
  nama: string;
  no_hp: string;
  detailInfo: string;
  statusKomunikasi: 'SUDAH' | 'BELUM';
  lastCommAt: string | null;
}

export interface WaOnboardingSummary {
  totalTotal: number;
  totalGuru: number;
  totalSiswa: number;
  totalOrtu: number;
  totalBelum: number;
  totalSudah: number;
}

export const getWaOnboardingUsers = async (params: {
  role?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) => {
  const response = await axiosInstance.get('/whatsapp/onboarding-users', { params });
  return response.data as {
    success: boolean;
    data: WaOnboardingUser[];
    summary: WaOnboardingSummary;
    pagination: { page: number; limit: number; total: number; totalPages: number };
  };
};

export const sendWaGreeting = async (payload: {
  userType: 'GURU' | 'SISWA' | 'ORTU';
  nama: string;
  no_hp: string;
  detailInfo?: string;
  customMessage?: string;
}) => {
  const response = await axiosInstance.post('/whatsapp/send-greeting', payload);
  return response.data as { success: boolean; message: string };
};

export const sendWaGreetingBulk = async (payload: { role?: string; search?: string }) => {
  const response = await axiosInstance.post('/whatsapp/send-greeting-bulk', payload);
  return response.data as { success: boolean; sentCount: number; message: string };
};

export interface WaGroupItem {
  id: string;
  name: string;
  subject?: string;
  participantsCount?: number;
}

export interface WaSessionSummary {
  status: string;
  connected: boolean;
  phoneNumber?: string | null;
  qr?: string | null;
  groups: WaGroupItem[];
}

export interface WaDocumentTargetsResponse {
  status: string;
  connected: boolean;
  phoneNumber?: string | null;
  groups: WaGroupItem[];
  warning?: string;
  gateway?: WaSessionSummary & {
    providerName?: string;
    externalActive?: boolean;
    platformFallbackAvailable?: boolean;
  };
  userSession?: WaSessionSummary;
}

export interface SendWaDocumentPayload {
  to: string;
  fileBase64: string;
  fileName: string;
  mimetype?: string;
  caption?: string;
  senderMode?: 'AUTO' | 'GATEWAY' | 'PLATFORM' | 'USER';
}

export type WaDocumentRecipientType = 'GURU' | 'SISWA' | 'ORTU';

export interface WaDocumentRecipientItem {
  id: string;
  recipientType: WaDocumentRecipientType;
  name: string;
  phone: string;
  normalizedPhone: string;
  subtitle: string;
  studentName?: string;
  kelasName?: string;
}

export const getWaDocumentTargets = async (refresh = false): Promise<WaDocumentTargetsResponse> => {
  const response = await axiosInstance.get('/whatsapp/document-targets', {
    params: refresh ? { refresh: 'true' } : undefined,
  });
  return response.data?.data ?? {
    status: 'disconnected',
    connected: false,
    phoneNumber: null,
    groups: [],
  };
};

export const connectWaUserSession = async (): Promise<Omit<WaSessionSummary, 'groups'>> => {
  const response = await axiosInstance.post('/whatsapp/user-session/connect');
  return response.data?.data ?? { status: 'disconnected', connected: false, phoneNumber: null, qr: null };
};

export const getWaUserSessionStatus = async (): Promise<Omit<WaSessionSummary, 'groups'>> => {
  const response = await axiosInstance.get('/whatsapp/user-session/status');
  return response.data?.data ?? { status: 'disconnected', connected: false, phoneNumber: null, qr: null };
};

export const disconnectWaUserSession = async (): Promise<{ success: boolean; message: string }> => {
  const response = await axiosInstance.post('/whatsapp/user-session/disconnect');
  return response.data;
};

export const getWaDocumentRecipients = async (params: {
  type?: 'ALL' | WaDocumentRecipientType;
  search?: string;
  limit?: number;
} = {}): Promise<WaDocumentRecipientItem[]> => {
  const response = await axiosInstance.get('/whatsapp/document-recipients', { params });
  return Array.isArray(response.data?.data) ? response.data.data : [];
};

export const sendWaDocument = async (payload: SendWaDocumentPayload) => {
  const response = await axiosInstance.post('/whatsapp/send-document', payload, {
    timeout: 60000,
  });
  return response.data as {
    success: boolean;
    message: string;
    data?: { sent: boolean; target: string; fileName: string; provider: string };
  };
};

export interface SendWaMessagePayload {
  to: string; // phone number (08xxx / 628xxx) or Group JID (@g.us)
  message: string;
  senderMode?: 'AUTO' | 'GATEWAY' | 'PLATFORM' | 'USER';
}

export const sendWaMessage = async (payload: SendWaMessagePayload) => {
  const response = await axiosInstance.post('/whatsapp/send-message', payload, {
    timeout: 30000,
  });
  return response.data as {
    success: boolean;
    message: string;
    data?: any;
  };
};

// ── KBM Attendance WA Notification Config ──────────────────────────────────────────

export interface KbmNotificationConfig {
  isEnabled: boolean;
  groupJid: string;
  groupSubject?: string;
  template?: string;
  isTagGuru?: boolean;
}

export const getKbmNotificationConfig = async () => {
  const response = await axiosInstance.get('/whatsapp/kbm-notification');
  return response.data as {
    success: boolean;
    data: KbmNotificationConfig;
  };
};

export const saveKbmNotificationConfig = async (data: Partial<KbmNotificationConfig>) => {
  const response = await axiosInstance.post('/whatsapp/kbm-notification', data);
  return response.data as {
    success: boolean;
    message: string;
    data: KbmNotificationConfig;
  };
};

// ── Broadcast Pengumuman Dadakan ke Guru Mengajar Jam KBM ke-n ───────────────

export interface KbmTeachingTeacherItem {
  guru_id: string;
  nama_guru: string;
  nip: string | null;
  no_hp: string | null;
  normalizedPhone: string;
  hasValidPhone: boolean;
  slots: number[];
  jamRangeLabel: string;
  kelasList: string[];
  mapelList: string[];
  hasInval: boolean;
}

export interface KbmTeachersPreviewResponse {
  tanggal: string;
  tanggalLabel: string;
  hari: string;
  slots: number[];
  schoolName: string;
  totalTeachers: number;
  validPhoneCount: number;
  missingPhoneCount: number;
  teachers: KbmTeachingTeacherItem[];
}

export const getKbmTeachersPreview = async (params: {
  tanggal?: string;
  slots: number[];
}): Promise<KbmTeachersPreviewResponse> => {
  const response = await axiosInstance.get('/whatsapp/kbm-teachers-preview', {
    params: {
      tanggal: params.tanggal,
      slots: params.slots.join(','),
    },
  });
  return response.data?.data as KbmTeachersPreviewResponse;
};

export const broadcastKbmTeachers = async (payload: {
  tanggal?: string;
  slots: number[];
  message: string;
  guru_ids?: string[];
}) => {
  const response = await axiosInstance.post('/whatsapp/kbm-teachers-broadcast', payload);
  return response.data?.data as {
    tanggal: string;
    tanggalLabel: string;
    slots: number[];
    totalTargeted: number;
    queuedCount: number;
    skippedCount: number;
    skippedTeachers: Array<{ guru_id: string; nama_guru: string; reason: string }>;
    estimatedSeconds: number;
  };
};

// ── Klasemen Pendidik Broadcast ke Grup WA ────────────────────────────────────

export type KlasemenBroadcastMode = 'split' | 'combined' | 'nilai' | 'backfill';

export interface KlasemenBroadcastConfig {
  isEnabled: boolean;
  groupJid: string;
  groupSubject: string;
  mode: KlasemenBroadcastMode;
  topCount: number;
  scheduleTimes: string[];
  onlyIfChanged: boolean;
  excludePklNonKbm: boolean;
  customOpening: string;
}

export interface KlasemenRankSnapshotRow {
  guru_id: string;
  nama_guru: string;
  rank: number;
  pct: number;
  nilai_pct: number;
  backfill_pct: number;
  is_complete: boolean;
}

export interface KlasemenBroadcastSnapshot {
  sentAt: string;
  sentDateLocal: string;
  sentSlot: string;
  mode: KlasemenBroadcastMode;
  signature: string;
  rankings: KlasemenRankSnapshotRow[];
  nilaiRankings?: KlasemenRankSnapshotRow[];
  backfillRankings?: KlasemenRankSnapshotRow[];
}

export interface KlasemenBroadcastPreview {
  config: KlasemenBroadcastConfig;
  previewText: string;
  hasChanges: boolean;
  totalCandidates: number;
  topCount: number;
  completeCount: number;
  excludedKelasCount: number;
  excludedPeriodNames: string[];
  lastSentAt: string | null;
}

export const getKlasemenBroadcastConfig = async () => {
  const response = await axiosInstance.get('/whatsapp/klasemen-broadcast');
  return response.data as {
    success: boolean;
    data: {
      config: KlasemenBroadcastConfig;
      snapshot: KlasemenBroadcastSnapshot | null;
    };
  };
};

export const saveKlasemenBroadcastConfig = async (
  payload: Partial<KlasemenBroadcastConfig>,
) => {
  const response = await axiosInstance.post('/whatsapp/klasemen-broadcast', payload);
  return response.data as {
    success: boolean;
    message: string;
    data: { config: KlasemenBroadcastConfig };
  };
};

export const previewKlasemenBroadcast = async (params?: {
  mode?: KlasemenBroadcastMode;
  topCount?: number;
  excludePklNonKbm?: boolean;
}) => {
  const response = await axiosInstance.get('/whatsapp/klasemen-broadcast/preview', { params });
  return response.data as {
    success: boolean;
    data: KlasemenBroadcastPreview;
  };
};

export const sendKlasemenBroadcastNow = async (force = true) => {
  const response = await axiosInstance.post('/whatsapp/klasemen-broadcast/send-now', { force });
  return response.data as {
    success: boolean;
    message: string;
    data: {
      sent: boolean;
      skipped: boolean;
      reason?: string;
      message: string;
      sentCount?: number;
      totalCandidates?: number;
      previewText?: string;
    };
  };
};

// ── Evaluasi Kepatuhan 360° & Bot Sapaan Grup WA ("Terakhir Sentuh >= 7 Hari") ──

export type PlatformTouchChannel =
  | 'LOGIN_WEB'
  | 'APP_MOBILE'
  | 'JURNAL_KBM'
  | 'INPUT_NILAI'
  | 'AKTIVITAS_WEB'
  | 'CHAT_WA_BOT'
  | 'TAP_RFID';

export type TouchActivitySegment = 'ACTIVE' | 'WARM' | 'STALE' | 'NEVER';

export type ComplianceBotMentionMode =
  | 'stale_list_never_summary'
  | 'both_lists'
  | 'summary_only';

export type ComplianceBotPersonaTone = 'friendly_bot' | 'formal_bot';
export type ComplianceBroadcastFrequency = 'WEEKLY' | 'DAILY';

export interface TeacherCompliance360Dto {
  guru_id: string;
  user_id: string | null;
  nama: string;
  nip: string;
  mapel: string;
  jabatan: string;
  no_wa: string;
  has_valid_wa: boolean;
  is_wa_bot_connected: boolean;
  rfid_enrolled: boolean;
  has_user_account: boolean;
  has_completed_onboarding: boolean;
  is_app_installed: boolean;
  app_version: string | null;
  last_login_at: string | null;
  last_touched_at: string | null;
  last_touch_channel: PlatformTouchChannel | null;
  last_touch_channel_label: string | null;
  days_since_last_touch: number | null;
  hours_since_last_touch: number | null;
  touch_segment: TouchActivitySegment;
  active_channels_count: number;
  active_channel_labels: string[];
  kbm_sessions_7d: number;
  compliance_score: number;
  issues: string[];
}

export interface Compliance360SummaryDto {
  total_guru: number;
  rfid_enrolled_count: number;
  rfid_enrolled_pct: number;
  is_rfid_enforced: boolean;
  wa_valid_count: number;
  wa_valid_pct: number;
  wa_bot_connected_count: number;
  wa_bot_connected_pct: number;
  app_installed_count: number;
  app_installed_pct: number;
  active_within_threshold_count: number;
  active_within_threshold_pct: number;
  active_3d_count: number;
  warm_count: number;
  stale_count: number;
  never_touched_count: number;
  compliant_80_count: number;
  partial_50_79_count: number;
  low_below_50_count: number;
  inactive_days_threshold: number;
}

export interface ComplianceGroupBroadcastConfig {
  isEnabled: boolean;
  groupJid: string;
  groupSubject: string;
  inactiveDaysThreshold: number;
  mentionMode: ComplianceBotMentionMode;
  maxNamesListed: number;
  personaTone: ComplianceBotPersonaTone;
  frequency: ComplianceBroadcastFrequency;
  daysOfWeek: string[];
  scheduleTimes: string[];
  customOpening: string;
}

export interface ComplianceGroupBroadcastSnapshot {
  sentAt: string;
  sentDateLocal: string;
  sentSlot: string;
  groupJid: string;
  groupSubject: string;
  staleCount: number;
  neverTouchedCount: number;
  totalGuru: number;
}

export const getComplianceEvaluation360 = async (
  inactiveDaysThreshold?: number,
  summaryOnly?: boolean
) => {
  const params: Record<string, any> = {};
  if (inactiveDaysThreshold) params.inactiveDaysThreshold = inactiveDaysThreshold;
  if (summaryOnly) params.summary_only = true;
  const response = await axiosInstance.get('/whatsapp/compliance-evaluation', {
    params: Object.keys(params).length > 0 ? params : undefined,
  });
  return response.data as {
    success: boolean;
    data: {
      teachers: TeacherCompliance360Dto[];
      summary: Compliance360SummaryDto;
      evaluated_at: string;
    };
  };
};

export const getComplianceBroadcastConfig = async () => {
  const response = await axiosInstance.get('/whatsapp/compliance-broadcast');
  return response.data as {
    success: boolean;
    data: {
      config: ComplianceGroupBroadcastConfig;
      snapshot: ComplianceGroupBroadcastSnapshot | null;
    };
  };
};

export const saveComplianceBroadcastConfig = async (
  payload: Partial<ComplianceGroupBroadcastConfig>
) => {
  const response = await axiosInstance.post('/whatsapp/compliance-broadcast', payload);
  return response.data as {
    success: boolean;
    message: string;
    data: { config: ComplianceGroupBroadcastConfig };
  };
};

export const previewComplianceBroadcast = async (params?: {
  inactiveDaysThreshold?: number;
  mentionMode?: ComplianceBotMentionMode;
  maxNamesListed?: number;
  personaTone?: ComplianceBotPersonaTone;
  customOpening?: string;
}) => {
  const response = await axiosInstance.get('/whatsapp/compliance-broadcast/preview', { params });
  return response.data as {
    success: boolean;
    data: {
      config: ComplianceGroupBroadcastConfig;
      summary: Compliance360SummaryDto;
      previewText: string;
      staleTeachersCount: number;
      neverTouchedCount: number;
    };
  };
};

export const sendComplianceBroadcastNow = async (payload: {
  groupJid: string;
  groupSubject?: string;
  customMessage?: string;
  overrides?: Partial<ComplianceGroupBroadcastConfig>;
}) => {
  const response = await axiosInstance.post('/whatsapp/compliance-broadcast/send-now', payload);
  return response.data as {
    success: boolean;
    message: string;
    data: {
      sent: boolean;
      message: string;
      groupJid: string;
      groupSubject: string;
      staleCount: number;
      neverTouchedCount: number;
      previewText: string;
    };
  };
};





