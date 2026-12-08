import { Hari } from '@prisma/client';
import { prisma } from '@/utils/prisma';
import { appLogger } from '@/utils/app-logger';
import { getTenantTimezone, getTenantNowParts } from '@/utils/timezone.utils';
import { WhatsappService } from './whatsapp.service';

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

export interface RawTeacherTouchSignals {
  lastLoginAt?: Date | string | null;
  lastAppSeenAt?: Date | string | null;
  lastKbmTouchAt?: Date | string | null;
  lastNilaiTouchAt?: Date | string | null;
  lastPortalActionAt?: Date | string | null;
  lastWaBotInboundAt?: Date | string | null;
  lastTapAt?: Date | string | null;
}

export interface ResolvedPlatformTouch {
  lastTouchedAt: string | null;
  lastTouchChannel: PlatformTouchChannel | null;
  lastTouchChannelLabel: string | null;
  daysSinceLastTouch: number | null;
  hoursSinceLastTouch: number | null;
  touchSegment: TouchActivitySegment;
  activeChannelsCount: number;
  activeChannelLabels: string[];
}

export interface TeacherCompliance360Item {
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

export interface Compliance360Summary {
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

export interface ComplianceEvaluationResult {
  teachers: TeacherCompliance360Item[];
  summary: Compliance360Summary;
  evaluated_at: string;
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
  daysOfWeek: Hari[];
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

const CONFIG_KEY = 'compliance_wa_group_broadcast';
const SNAPSHOT_KEY = 'compliance_wa_group_broadcast_snapshot';

const CHANNEL_LABELS: Record<PlatformTouchChannel, string> = {
  JURNAL_KBM: 'Presensi/Jurnal KBM',
  INPUT_NILAI: 'Input Nilai',
  APP_MOBILE: 'App Mobile',
  CHAT_WA_BOT: 'Chat WA Bot',
  AKTIVITAS_WEB: 'Portal Web',
  LOGIN_WEB: 'Login Portal',
  TAP_RFID: 'Tap Presensi',
};

const DAY_INDEX_TO_HARI: Hari[] = [
  'MINGGU',
  'SENIN',
  'SELASA',
  'RABU',
  'KAMIS',
  'JUMAT',
  'SABTU',
];

const VALID_SCHOOL_DAYS: Hari[] = [
  'SENIN',
  'SELASA',
  'RABU',
  'KAMIS',
  'JUMAT',
  'SABTU',
];

const whatsappService = new WhatsappService();

export function normalizeWaPhone(phone?: string | null): string {
  if (!phone) return '';
  let digits = String(phone).replace(/[^0-9]/g, '');
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }
  return digits.length >= 9 ? digits : '';
}

function toValidDate(val?: Date | string | null): Date | null {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Menghitung sentuhan terakhir (Last Touch 360°) lintas seluruh kanal platform.
 */
export function resolveLastPlatformTouch(
  signals: RawTeacherTouchSignals,
  options?: { now?: Date; inactiveDaysThreshold?: number }
): ResolvedPlatformTouch {
  const now = options?.now ?? new Date();
  const threshold = Math.max(2, Math.min(60, options?.inactiveDaysThreshold ?? 7));

  const candidates: Array<{ channel: PlatformTouchChannel; date: Date }> = [];
  const pushIfValid = (channel: PlatformTouchChannel, raw?: Date | string | null) => {
    const parsed = toValidDate(raw);
    if (parsed && parsed.getTime() <= now.getTime() + 5 * 60 * 1000) {
      candidates.push({ channel, date: parsed });
    }
  };

  pushIfValid('JURNAL_KBM', signals.lastKbmTouchAt);
  pushIfValid('INPUT_NILAI', signals.lastNilaiTouchAt);
  pushIfValid('APP_MOBILE', signals.lastAppSeenAt);
  pushIfValid('CHAT_WA_BOT', signals.lastWaBotInboundAt);
  pushIfValid('AKTIVITAS_WEB', signals.lastPortalActionAt);
  pushIfValid('LOGIN_WEB', signals.lastLoginAt);
  pushIfValid('TAP_RFID', signals.lastTapAt);

  if (candidates.length === 0) {
    return {
      lastTouchedAt: null,
      lastTouchChannel: null,
      lastTouchChannelLabel: null,
      daysSinceLastTouch: null,
      hoursSinceLastTouch: null,
      touchSegment: 'NEVER',
      activeChannelsCount: 0,
      activeChannelLabels: [],
    };
  }

  candidates.sort((a, b) => b.date.getTime() - a.date.getTime());
  const latest = candidates[0];
  const diffMs = Math.max(0, now.getTime() - latest.date.getTime());
  const hoursSince = Math.floor(diffMs / (1000 * 60 * 60));
  const daysSince = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  let touchSegment: TouchActivitySegment = 'ACTIVE';
  if (daysSince >= threshold) {
    touchSegment = 'STALE';
  } else if (daysSince > 3) {
    touchSegment = 'WARM';
  }

  const uniqueChannelLabels = Array.from(
    new Set(candidates.map((c) => CHANNEL_LABELS[c.channel]))
  );

  return {
    lastTouchedAt: latest.date.toISOString(),
    lastTouchChannel: latest.channel,
    lastTouchChannelLabel: CHANNEL_LABELS[latest.channel],
    daysSinceLastTouch: daysSince,
    hoursSinceLastTouch: hoursSince,
    touchSegment,
    activeChannelsCount: uniqueChannelLabels.length,
    activeChannelLabels: uniqueChannelLabels,
  };
}

/**
 * Menghitung Skor Kepatuhan 360° yang adil & adaptif (tidak menghukum guru karena RFID
 * apabila sekolah belum memberlakukan kartu RFID presensi / adopsi RFID < 5%).
 */
export function computeTeacherCompliance360(params: {
  hasUserAccount: boolean;
  hasValidWa: boolean;
  isWaBotConnected: boolean;
  isAppInstalled: boolean;
  rfidEnrolled: boolean;
  isRfidEnforced: boolean;
  touch: ResolvedPlatformTouch;
  inactiveDaysThreshold: number;
}): { complianceScore: number; issues: string[] } {
  const issues: string[] = [];
  let score = 0;

  if (params.isRfidEnforced) {
    // Mode sekolah dengan RFID aktif (total 100 = Akun 15 + WA 20 + Kanal Bot/App 10 + RFID 15 + Sentuhan 40)
    if (params.hasUserAccount) score += 15;
    else issues.push('Akun login portal mandiri belum aktif');

    if (params.hasValidWa) score += 20;
    else issues.push('Nomor WhatsApp belum terdata atau belum valid');

    if (params.isWaBotConnected || params.isAppInstalled) score += 10;

    if (params.rfidEnrolled) score += 15;
    else issues.push('Kartu RFID Presensi belum terdaftar');

    const d = params.touch.daysSinceLastTouch;
    if (d === null) {
      issues.push('Belum pernah menyentuh platform (Web, App HP, KBM, maupun WA Bot)');
    } else if (d <= 3) {
      score += 40;
    } else if (d < params.inactiveDaysThreshold) {
      score += 32;
    } else if (d <= 14) {
      score += 18;
      issues.push(
        `Sudah ${d} hari belum menyentuh platform (terakhir via ${params.touch.lastTouchChannelLabel})`
      );
    } else {
      score += 8;
      issues.push(
        `Sudah ${d} hari tidak aktif di platform (terakhir via ${params.touch.lastTouchChannelLabel})`
      );
    }
  } else {
    // Mode sekolah non-RFID (total 100 = Akun 20 + WA 20 + Kanal Bot/App 10 + Sentuhan 50)
    if (params.hasUserAccount) score += 20;
    else issues.push('Akun login portal mandiri belum aktif');

    if (params.hasValidWa) score += 20;
    else issues.push('Nomor WhatsApp belum terdata atau belum valid');

    if (params.isWaBotConnected || params.isAppInstalled) score += 10;

    const d = params.touch.daysSinceLastTouch;
    if (d === null) {
      issues.push('Belum pernah menyentuh platform (Web, App HP, KBM, maupun WA Bot)');
    } else if (d <= 3) {
      score += 50;
    } else if (d < params.inactiveDaysThreshold) {
      score += 40;
    } else if (d <= 14) {
      score += 22;
      issues.push(
        `Sudah ${d} hari belum menyentuh platform (terakhir via ${params.touch.lastTouchChannelLabel})`
      );
    } else {
      score += 10;
      issues.push(
        `Sudah ${d} hari tidak aktif di platform (terakhir via ${params.touch.lastTouchChannelLabel})`
      );
    }
  }

  if (!params.isAppInstalled && params.touch.touchSegment !== 'ACTIVE') {
    issues.push('Aplikasi Mobile Absenta belum terpasang di perangkat');
  }
  if (params.hasValidWa && !params.isWaBotConnected && params.touch.touchSegment === 'NEVER') {
    issues.push('Belum pernah menyapa / terhubung dengan Chatbot WhatsApp sekolah');
  }

  return {
    complianceScore: Math.max(0, Math.min(100, Math.round(score))),
    issues,
  };
}

/**
 * Merangkai pesan WhatsApp Grup bergaya "Bot Sistem" berdasarkan data evaluasi kepatuhan 360°.
 */
export function buildComplianceBotGroupMessage(params: {
  schoolName?: string;
  evaluation: ComplianceEvaluationResult;
  config: Pick<
    ComplianceGroupBroadcastConfig,
    'inactiveDaysThreshold' | 'mentionMode' | 'maxNamesListed' | 'personaTone' | 'customOpening'
  >;
}): string {
  const { evaluation, config } = params;
  const threshold = Math.max(2, config.inactiveDaysThreshold || 7);
  const maxList = Math.max(3, Math.min(40, config.maxNamesListed || 15));
  const summary = evaluation.summary;

  // Urutkan guru STALE dari yang baru melewati batas (mis. 7 hari, 8 hari...) hingga terlama
  const staleTeachers = evaluation.teachers
    .filter((t) => t.touch_segment === 'STALE')
    .sort((a, b) => (a.days_since_last_touch ?? 999) - (b.days_since_last_touch ?? 999));

  const neverTeachers = evaluation.teachers
    .filter((t) => t.touch_segment === 'NEVER')
    .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

  const lines: string[] = [];
  const isFriendly = config.personaTone !== 'formal_bot';

  if (config.customOpening && config.customOpening.trim()) {
    lines.push('🤖 *[SAPAAN BOT SISTEM ABSENTA]*');
    lines.push(config.customOpening.trim());
  } else if (isFriendly) {
    lines.push('🤖 *[CURHATAN SI BOT ABSENTA]*');
    lines.push(
      `Halo Bapak/Ibu Guru hebat${params.schoolName ? ` *${params.schoolName}*` : ''}! Aku *Si Bot Absenta* nih... 👋`
    );
    lines.push('');
    if (staleTeachers.length > 0 || neverTeachers.length > 0) {
      lines.push(
        `Kemana aja nih? Aku barusan cek data evaluasi kepatuhan, ternyata ada Bapak/Ibu yang udah *≥ ${threshold} hari belum nyentuh aku lagi* (baik lewat Web, Aplikasi HP, Presensi/Jurnal KBM, Input Nilai, maupun Chat WA):`
      );
    } else {
      lines.push(
        `Senangnya! Hari ini aku cek *100% Bapak/Ibu Guru aktif menyentuh platform* dalam ${threshold} hari terakhir! 🎉`
      );
    }
  } else {
    lines.push('🤖 *[LAPORAN BOT KEPATUHAN PLATFORM ABSENTA]*');
    lines.push(
      `Yth. Bapak/Ibu Pendidik${params.schoolName ? ` *${params.schoolName}*` : ''}, berikut pemantauan otomatis keaktifan sentuhan platform dalam *${threshold} hari terakhir*:`
    );
  }

  if (config.mentionMode !== 'summary_only') {
    if (staleTeachers.length > 0) {
      lines.push('');
      lines.push(
        isFriendly
          ? `🕰️ *Udah ≥ ${threshold} Hari Belum Nyentuh Aku (${staleTeachers.length} Guru):*`
          : `🕰️ *Tidak Aktif ≥ ${threshold} Hari (${staleTeachers.length} Guru):*`
      );
      const shownStale = staleTeachers.slice(0, maxList);
      shownStale.forEach((t, idx) => {
        const channelNote = t.last_touch_channel_label ? ` via ${t.last_touch_channel_label}` : '';
        lines.push(
          `${idx + 1}. *${t.nama}* — _terakhir sentuh ${t.days_since_last_touch} hari lalu${channelNote}_`
        );
      });
      if (staleTeachers.length > shownStale.length) {
        lines.push(`_...dan ${staleTeachers.length - shownStale.length} rekan guru lainnya._`);
      }
    }

    if (neverTeachers.length > 0) {
      lines.push('');
      if (config.mentionMode === 'both_lists') {
        lines.push(
          isFriendly
            ? `👀 *Belum Pernah Kenalan / Sentuh Sama Sekali (${neverTeachers.length} Guru):*`
            : `👀 *Belum Pernah Mengakses Platform (${neverTeachers.length} Guru):*`
        );
        const shownNever = neverTeachers.slice(0, maxList);
        shownNever.forEach((t, idx) => {
          lines.push(`${idx + 1}. *${t.nama}*`);
        });
        if (neverTeachers.length > shownNever.length) {
          lines.push(`_...dan ${neverTeachers.length - shownNever.length} rekan guru lainnya._`);
        }
      } else {
        const sampleNames = neverTeachers
          .slice(0, 3)
          .map((t) => t.nama)
          .join(', ');
        lines.push(
          isFriendly
            ? `👀 *Masih Malu-Malu Belum Pernah Mampir:* tercatat *${neverTeachers.length} Guru* yang akunnya sudah siap tapi belum ada jejak sentuhan di kanal mana pun${sampleNames ? ` _(mis. ${sampleNames}${neverTeachers.length > 3 ? ', dkk.' : ''})_` : ''}.`
            : `👀 *Belum Ada Jejak Aktivitas:* tercatat *${neverTeachers.length} Guru* belum pernah mengakses portal, aplikasi mobile, maupun WA Bot.`
        );
      }
    }
  } else if (staleTeachers.length > 0 || neverTeachers.length > 0) {
    lines.push('');
    lines.push(
      `🕰️ Tercatat *${staleTeachers.length} Guru* terakhir menyentuh platform ≥ ${threshold} hari lalu, serta *${neverTeachers.length} Guru* belum memiliki jejak aktivitas di sistem.`
    );
  }

  // Ringkasan Evaluasi Kepatuhan Platform
  const missingWaCount = Math.max(0, summary.total_guru - summary.wa_valid_count);
  lines.push('');
  lines.push(`📊 *Rapor Kepatuhan Platform (${summary.total_guru} Guru):*`);
  lines.push(
    `• 🟢 Aktif <${threshold} hari: *${summary.active_within_threshold_count} Guru (${summary.active_within_threshold_pct}%)*`
  );
  lines.push(
    `• 📱 App Mobile Terpasang: *${summary.app_installed_count} Guru (${summary.app_installed_pct}%)*`
  );
  lines.push(
    `• 💬 Kontak WA Valid: *${summary.wa_valid_pct}%* _(Terhubung Bot: ${summary.wa_bot_connected_count} Guru${missingWaCount > 0 ? ` • ${missingWaCount} belum ada No WA` : ''})_`
  );
  lines.push(
    `• ✅ Kepatuhan Lengkap (≥80%): *${summary.compliant_80_count} Guru*`
  );

  lines.push('');
  if (isFriendly) {
    lines.push(
      '_Yuk luangkan 1 menit mampir buka Aplikasi HP / Portal Web Absenta, isi jurnal KBM, atau ketik *menu* ke chat WA pribadiku biar aku nggak kesepian! Terima kasih Bapak/Ibu!_ 😄🙏✨'
    );
  } else {
    lines.push(
      '_Mohon Bapak/Ibu dapat mengakses Portal/Aplikasi Absenta atau menghubungi Admin IT sekolah apabila terkendala login. Terima kasih._ 🙏'
    );
  }

  return lines.join('\n');
}

export function sanitizeComplianceScheduleTimes(raw?: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[,\s;]+/)
    : ['08:00'];

  const valid = new Set<string>();
  for (const item of list) {
    const str = String(item || '').trim();
    const match = str.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (match) {
      valid.add(`${match[1].padStart(2, '0')}:${match[2]}`);
    }
    if (valid.size >= 4) break;
  }

  const out = Array.from(valid).sort();
  return out.length > 0 ? out : ['08:00'];
}

export function sanitizeComplianceDaysOfWeek(raw?: unknown): Hari[] {
  if (!Array.isArray(raw)) return ['SENIN', 'KAMIS'];
  const picked = raw
    .map((d) => String(d || '').trim().toUpperCase() as Hari)
    .filter((d): d is Hari => VALID_SCHOOL_DAYS.includes(d));
  const unique = Array.from(new Set(picked));
  return unique.length > 0 ? unique : ['SENIN', 'KAMIS'];
}

function defaultComplianceBroadcastConfig(): ComplianceGroupBroadcastConfig {
  return {
    isEnabled: false,
    groupJid: '',
    groupSubject: '',
    inactiveDaysThreshold: 7,
    mentionMode: 'stale_list_never_summary',
    maxNamesListed: 15,
    personaTone: 'friendly_bot',
    frequency: 'WEEKLY',
    daysOfWeek: ['SENIN', 'KAMIS'],
    scheduleTimes: ['08:00'],
    customOpening: '',
  };
}

function getLocalClockHHmm(timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const h = parts.find((p) => p.type === 'hour')?.value || '00';
    const m = parts.find((p) => p.type === 'minute')?.value || '00';
    return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
  } catch {
    const d = new Date(Date.now() + 7 * 3600 * 1000);
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  }
}

export class WaComplianceBroadcastService {
  async getConfig(tenantId: string): Promise<ComplianceGroupBroadcastConfig> {
    const row = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: CONFIG_KEY },
      select: { value: true },
    });
    const base = defaultComplianceBroadcastConfig();
    if (!row?.value) return base;

    try {
      const parsed = JSON.parse(row.value) as Partial<ComplianceGroupBroadcastConfig>;
      return this.mergeConfig(base, parsed);
    } catch {
      return base;
    }
  }

  private mergeConfig(
    base: ComplianceGroupBroadcastConfig,
    input: Partial<ComplianceGroupBroadcastConfig>
  ): ComplianceGroupBroadcastConfig {
    const mentionMode: ComplianceBotMentionMode =
      input.mentionMode === 'both_lists' ||
      input.mentionMode === 'summary_only' ||
      input.mentionMode === 'stale_list_never_summary'
        ? input.mentionMode
        : base.mentionMode;

    const personaTone: ComplianceBotPersonaTone =
      input.personaTone === 'formal_bot' || input.personaTone === 'friendly_bot'
        ? input.personaTone
        : base.personaTone;

    const frequency: ComplianceBroadcastFrequency =
      input.frequency === 'DAILY' || input.frequency === 'WEEKLY'
        ? input.frequency
        : base.frequency;

    const thresholdNum = Number(input.inactiveDaysThreshold);
    const inactiveDaysThreshold = Number.isFinite(thresholdNum)
      ? Math.max(2, Math.min(60, Math.round(thresholdNum)))
      : base.inactiveDaysThreshold;

    const maxNamesNum = Number(input.maxNamesListed);
    const maxNamesListed = Number.isFinite(maxNamesNum)
      ? Math.max(3, Math.min(40, Math.round(maxNamesNum)))
      : base.maxNamesListed;

    return {
      isEnabled: input.isEnabled !== undefined ? Boolean(input.isEnabled) : base.isEnabled,
      groupJid: input.groupJid !== undefined ? String(input.groupJid || '').trim() : base.groupJid,
      groupSubject:
        input.groupSubject !== undefined ? String(input.groupSubject || '').trim() : base.groupSubject,
      inactiveDaysThreshold,
      mentionMode,
      maxNamesListed,
      personaTone,
      frequency,
      daysOfWeek: input.daysOfWeek ? sanitizeComplianceDaysOfWeek(input.daysOfWeek) : base.daysOfWeek,
      scheduleTimes: input.scheduleTimes
        ? sanitizeComplianceScheduleTimes(input.scheduleTimes)
        : base.scheduleTimes,
      customOpening:
        input.customOpening !== undefined
          ? String(input.customOpening || '').slice(0, 400)
          : base.customOpening,
    };
  }

  private async upsertTenantConfigKey(
    tenantId: string,
    key: string,
    value: string,
    description: string
  ): Promise<void> {
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key },
      select: { id: true },
    });
    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: { value, description },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key,
          value,
          description,
        },
      });
    }
  }

  async saveConfig(
    tenantId: string,
    payload: Partial<ComplianceGroupBroadcastConfig>
  ): Promise<ComplianceGroupBroadcastConfig> {
    const current = await this.getConfig(tenantId);
    const next = this.mergeConfig(current, payload);

    await this.upsertTenantConfigKey(
      tenantId,
      CONFIG_KEY,
      JSON.stringify(next),
      'Konfigurasi Broadcast Otomatis Bot Kepatuhan Platform ke Grup WA'
    );

    return next;
  }

  async getSnapshot(tenantId: string): Promise<ComplianceGroupBroadcastSnapshot | null> {
    const row = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: SNAPSHOT_KEY },
      select: { value: true },
    });
    if (!row?.value) return null;
    try {
      return JSON.parse(row.value) as ComplianceGroupBroadcastSnapshot;
    } catch {
      return null;
    }
  }

  private async saveSnapshot(
    tenantId: string,
    snapshot: ComplianceGroupBroadcastSnapshot
  ): Promise<void> {
    await this.upsertTenantConfigKey(
      tenantId,
      SNAPSHOT_KEY,
      JSON.stringify(snapshot),
      'Snapshot Terakhir Broadcast Bot Kepatuhan Platform ke Grup WA'
    );
  }

  /**
   * Evaluasi Kepatuhan Guru 360° & Sentuhan Multi-Kanal secara bulk (bebas N+1 query).
   */
  async evaluateTeachersCompliance360(
    tenantId: string,
    options?: { inactiveDaysThreshold?: number }
  ): Promise<ComplianceEvaluationResult> {
    const savedConfig = await this.getConfig(tenantId);
    const threshold = Math.max(
      2,
      Math.min(60, options?.inactiveDaysThreshold ?? savedConfig.inactiveDaysThreshold ?? 7)
    );
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [
      gurus,
      kbmCreatorAgg,
      kbmTeacherAgg,
      kbmRecent7dAgg,
      portalActionAgg,
      nilaiActionAgg,
      waInboundLogs,
      waAllContacts,
      waLidMappings,
      tapAgg,
    ] = await Promise.all([
      prisma.guru.findMany({
        where: { tenant_id: tenantId },
        select: {
          id: true,
          user_id: true,
          nama_guru: true,
          nip: true,
          nuptk: true,
          nik: true,
          no_hp: true,
          no_rfid: true,
          jabatan: true,
          jenis_ptk: true,
          status_kepegawaian: true,
          is_app_installed: true,
          app_version: true,
          last_app_seen_at: true,
          User: {
            select: {
              id: true,
              status: true,
              no_hp: true,
              last_login: true,
              has_completed_onboarding: true,
            },
          },
          GuruMapel: {
            take: 2,
            select: {
              Mapel: { select: { nama_mapel: true } },
            },
          },
        },
        orderBy: { nama_guru: 'asc' },
      }),

      // 1. SesiAbsensi yang dibuat langsung oleh user_id guru
      prisma.sesiAbsensi.groupBy({
        by: ['created_by_user_id'],
        where: {
          tenant_id: tenantId,
          created_by_user_id: { not: null },
        },
        _max: { updated_at: true },
      }),

      // 2. SesiAbsensi yang benar-benar dibuka manual / diisi jurnal / ditutup guru (bukan auto-close template kosong)
      prisma.$queryRaw<Array<{ actor_guru_id: string; last_touch: Date }>>`
        SELECT
          COALESCE(s.guru_pelaksana_id, s.guru_id) AS actor_guru_id,
          MAX(s.updated_at) AS last_touch
        FROM "SesiAbsensi" s
        WHERE s.tenant_id = ${tenantId}
          AND COALESCE(s.guru_pelaksana_id, s.guru_id) IS NOT NULL
          AND (
            s.sumber_sesi::text = 'MANUAL'
            OR (s.keterangan IS NOT NULL AND BTRIM(s.keterangan) <> '')
            OR (s.status = 'SELESAI' AND s.is_auto_closed = false)
          )
        GROUP BY COALESCE(s.guru_pelaksana_id, s.guru_id)
      `,

      // 3. Jumlah sesi KBM aktif yang disentuh dalam 7 hari terakhir per guru
      prisma.$queryRaw<Array<{ actor_guru_id: string; cnt: bigint | number }>>`
        SELECT
          COALESCE(s.guru_pelaksana_id, s.guru_id) AS actor_guru_id,
          COUNT(*)::int AS cnt
        FROM "SesiAbsensi" s
        WHERE s.tenant_id = ${tenantId}
          AND s.updated_at >= ${sevenDaysAgo}
          AND COALESCE(s.guru_pelaksana_id, s.guru_id) IS NOT NULL
          AND (
            s.sumber_sesi::text = 'MANUAL'
            OR s.created_by_user_id IS NOT NULL
            OR (s.keterangan IS NOT NULL AND BTRIM(s.keterangan) <> '')
            OR (s.status = 'SELESAI' AND s.is_auto_closed = false)
          )
        GROUP BY COALESCE(s.guru_pelaksana_id, s.guru_id)
      `,

      // 4. ActivityLog umum per user_id
      prisma.activityLog.groupBy({
        by: ['user_id'],
        where: {
          tenant_id: tenantId,
          user_id: { not: null },
        },
        _max: { created_at: true },
      }),

      // 5. ActivityLog khusus Input Nilai / Rapor per user_id
      prisma.$queryRaw<Array<{ user_id: string; last_nilai_at: Date }>>`
        SELECT
          a.user_id,
          MAX(a.created_at) AS last_nilai_at
        FROM "ActivityLog" a
        WHERE a.tenant_id = ${tenantId}
          AND a.user_id IS NOT NULL
          AND (
            a.entity ILIKE '%nilai%'
            OR a.entity ILIKE '%rapor%'
            OR a.action ILIKE '%nilai%'
          )
        GROUP BY a.user_id
      `,

      // 6. Interaksi masuk (IN) ke WA Chatbot per nomor telepon
      prisma.waChatLog.groupBy({
        by: ['phone'],
        where: {
          tenant_id: tenantId,
          direction: 'IN',
        },
        _max: { created_at: true },
      }),

      // 7. Riwayat kontak WA Bot (IN/OUT) & LID mapping untuk indikator WA Terhubung Bot
      prisma.waChatLog.groupBy({
        by: ['phone'],
        where: { tenant_id: tenantId },
        _max: { created_at: true },
      }),

      prisma.waLidMapping.findMany({
        where: { tenant_id: tenantId },
        select: { phone: true },
      }),

      // 8. Tap Presensi Guru (RFID / Live Tap)
      prisma.absenGuru.groupBy({
        by: ['guru_id'],
        where: {
          tenant_id: tenantId,
          waktu_tap: { not: null },
        },
        _max: { waktu_tap: true },
      }),
    ]);

    const kbmByUserMap = new Map<string, Date>();
    kbmCreatorAgg.forEach((row) => {
      if (row.created_by_user_id && row._max.updated_at) {
        kbmByUserMap.set(row.created_by_user_id, row._max.updated_at);
      }
    });

    const kbmByGuruMap = new Map<string, Date>();
    kbmTeacherAgg.forEach((row) => {
      if (row.actor_guru_id && row.last_touch) {
        kbmByGuruMap.set(row.actor_guru_id, new Date(row.last_touch));
      }
    });

    const kbm7dCountMap = new Map<string, number>();
    kbmRecent7dAgg.forEach((row) => {
      if (row.actor_guru_id) {
        kbm7dCountMap.set(row.actor_guru_id, Number(row.cnt || 0));
      }
    });

    const portalActionMap = new Map<string, Date>();
    portalActionAgg.forEach((row) => {
      if (row.user_id && row._max.created_at) {
        portalActionMap.set(row.user_id, row._max.created_at);
      }
    });

    const nilaiActionMap = new Map<string, Date>();
    nilaiActionAgg.forEach((row) => {
      if (row.user_id && row.last_nilai_at) {
        nilaiActionMap.set(row.user_id, new Date(row.last_nilai_at));
      }
    });

    const waInboundMap = new Map<string, Date>();
    waInboundLogs.forEach((row) => {
      const norm = normalizeWaPhone(row.phone);
      if (!norm || !row._max.created_at) return;
      const existing = waInboundMap.get(norm);
      if (!existing || row._max.created_at > existing) {
        waInboundMap.set(norm, row._max.created_at);
      }
    });

    const waConnectedPhones = new Set<string>();
    waAllContacts.forEach((row) => {
      const norm = normalizeWaPhone(row.phone);
      if (norm) waConnectedPhones.add(norm);
    });
    waLidMappings.forEach((row) => {
      const norm = normalizeWaPhone(row.phone);
      if (norm) waConnectedPhones.add(norm);
    });

    const tapMap = new Map<string, Date>();
    tapAgg.forEach((row) => {
      if (row.guru_id && row._max.waktu_tap) {
        tapMap.set(row.guru_id, row._max.waktu_tap);
      }
    });

    const totalGuru = gurus.length;
    const rfidEnrolledCount = gurus.filter((g) => Boolean(g.no_rfid && g.no_rfid.trim())).length;
    const rfidEnrolledPct = totalGuru > 0 ? Math.round((rfidEnrolledCount / totalGuru) * 100) : 0;
    const isRfidEnforced = rfidEnrolledPct >= 5;

    const items: TeacherCompliance360Item[] = gurus.map((g) => {
      const userId = g.User?.id || g.user_id || null;
      const rawWa = String(g.no_hp || g.User?.no_hp || '').trim();
      const normWa = normalizeWaPhone(rawWa);
      const hasValidWa = normWa.length >= 9;
      const isWaBotConnected = hasValidWa && waConnectedPhones.has(normWa);
      const rfidEnrolled = Boolean(g.no_rfid && g.no_rfid.trim());
      const hasUserAccount = Boolean(userId && (g.User?.status || 'ACTIVE') === 'ACTIVE');
      const isAppInstalled = Boolean(g.is_app_installed || g.last_app_seen_at);

      const kbmByUser = userId ? kbmByUserMap.get(userId) : undefined;
      const kbmByGuru = kbmByGuruMap.get(g.id);
      const lastKbmTouchAt =
        kbmByUser && kbmByGuru
          ? kbmByUser > kbmByGuru
            ? kbmByUser
            : kbmByGuru
          : kbmByUser || kbmByGuru || null;

      const touch = resolveLastPlatformTouch(
        {
          lastLoginAt: g.User?.last_login || null,
          lastAppSeenAt: g.last_app_seen_at || null,
          lastKbmTouchAt,
          lastNilaiTouchAt: userId ? nilaiActionMap.get(userId) || null : null,
          lastPortalActionAt: userId ? portalActionMap.get(userId) || null : null,
          lastWaBotInboundAt: hasValidWa ? waInboundMap.get(normWa) || null : null,
          lastTapAt: tapMap.get(g.id) || null,
        },
        { now, inactiveDaysThreshold: threshold }
      );

      const { complianceScore, issues } = computeTeacherCompliance360({
        hasUserAccount,
        hasValidWa,
        isWaBotConnected,
        isAppInstalled,
        rfidEnrolled,
        isRfidEnforced,
        touch,
        inactiveDaysThreshold: threshold,
      });

      const mapelNames = (g.GuruMapel || [])
        .map((gm) => gm.Mapel?.nama_mapel)
        .filter((m): m is string => Boolean(m));

      return {
        guru_id: g.id,
        user_id: userId,
        nama: g.nama_guru,
        nip: g.nip || g.nuptk || g.nik || '-',
        mapel: mapelNames.length > 0 ? mapelNames.join(', ') : g.jabatan || 'Tenaga Pendidik',
        jabatan: g.jenis_ptk || g.status_kepegawaian || 'Guru',
        no_wa: rawWa,
        has_valid_wa: hasValidWa,
        is_wa_bot_connected: isWaBotConnected,
        rfid_enrolled: rfidEnrolled,
        has_user_account: hasUserAccount,
        has_completed_onboarding: Boolean(g.User?.has_completed_onboarding),
        is_app_installed: isAppInstalled,
        app_version: g.app_version || null,
        last_login_at: g.User?.last_login ? g.User.last_login.toISOString() : null,
        last_touched_at: touch.lastTouchedAt,
        last_touch_channel: touch.lastTouchChannel,
        last_touch_channel_label: touch.lastTouchChannelLabel,
        days_since_last_touch: touch.daysSinceLastTouch,
        hours_since_last_touch: touch.hoursSinceLastTouch,
        touch_segment: touch.touchSegment,
        active_channels_count: touch.activeChannelsCount,
        active_channel_labels: touch.activeChannelLabels,
        kbm_sessions_7d: kbm7dCountMap.get(g.id) || 0,
        compliance_score: complianceScore,
        issues,
      };
    });

    const waValidCount = items.filter((i) => i.has_valid_wa).length;
    const waBotConnectedCount = items.filter((i) => i.is_wa_bot_connected).length;
    const appInstalledCount = items.filter((i) => i.is_app_installed).length;
    const active3dCount = items.filter((i) => i.touch_segment === 'ACTIVE').length;
    const warmCount = items.filter((i) => i.touch_segment === 'WARM').length;
    const staleCount = items.filter((i) => i.touch_segment === 'STALE').length;
    const neverTouchedCount = items.filter((i) => i.touch_segment === 'NEVER').length;
    const activeWithinThresholdCount = active3dCount + warmCount;

    const compliant80Count = items.filter((i) => i.compliance_score >= 80).length;
    const partialCount = items.filter(
      (i) => i.compliance_score >= 50 && i.compliance_score < 80
    ).length;
    const lowCount = items.filter((i) => i.compliance_score < 50).length;

    const pct = (num: number) => (totalGuru > 0 ? Math.round((num / totalGuru) * 100) : 0);

    return {
      teachers: items,
      summary: {
        total_guru: totalGuru,
        rfid_enrolled_count: rfidEnrolledCount,
        rfid_enrolled_pct: rfidEnrolledPct,
        is_rfid_enforced: isRfidEnforced,
        wa_valid_count: waValidCount,
        wa_valid_pct: pct(waValidCount),
        wa_bot_connected_count: waBotConnectedCount,
        wa_bot_connected_pct: pct(waBotConnectedCount),
        app_installed_count: appInstalledCount,
        app_installed_pct: pct(appInstalledCount),
        active_within_threshold_count: activeWithinThresholdCount,
        active_within_threshold_pct: pct(activeWithinThresholdCount),
        active_3d_count: active3dCount,
        warm_count: warmCount,
        stale_count: staleCount,
        never_touched_count: neverTouchedCount,
        compliant_80_count: compliant80Count,
        partial_50_79_count: partialCount,
        low_below_50_count: lowCount,
        inactive_days_threshold: threshold,
      },
      evaluated_at: now.toISOString(),
    };
  }

  async previewGroupBroadcast(
    tenantId: string,
    overrides?: Partial<ComplianceGroupBroadcastConfig>
  ): Promise<{
    config: ComplianceGroupBroadcastConfig;
    summary: Compliance360Summary;
    previewText: string;
    staleTeachersCount: number;
    neverTouchedCount: number;
  }> {
    const saved = await this.getConfig(tenantId);
    const effective = overrides ? this.mergeConfig(saved, overrides) : saved;

    const [tenant, evaluation] = await Promise.all([
      prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { name: true },
      }),
      this.evaluateTeachersCompliance360(tenantId, {
        inactiveDaysThreshold: effective.inactiveDaysThreshold,
      }),
    ]);

    const previewText = buildComplianceBotGroupMessage({
      schoolName: tenant?.name || undefined,
      evaluation,
      config: effective,
    });

    return {
      config: effective,
      summary: evaluation.summary,
      previewText,
      staleTeachersCount: evaluation.summary.stale_count,
      neverTouchedCount: evaluation.summary.never_touched_count,
    };
  }

  async sendGroupBroadcastNow(
    tenantId: string,
    options?: {
      slot?: string;
      groupJid?: string;
      groupSubject?: string;
      customMessage?: string;
      overrides?: Partial<ComplianceGroupBroadcastConfig>;
    }
  ): Promise<{
    sent: boolean;
    message: string;
    groupJid: string;
    groupSubject: string;
    staleCount: number;
    neverTouchedCount: number;
    previewText: string;
  }> {
    const saved = await this.getConfig(tenantId);
    const effective = options?.overrides ? this.mergeConfig(saved, options.overrides) : saved;
    const targetJid = String(options?.groupJid || effective.groupJid || '').trim();
    const targetSubject = String(options?.groupSubject || effective.groupSubject || targetJid).trim();

    if (!targetJid) {
      throw new Error('Pilih Grup WhatsApp tujuan terlebih dahulu sebelum mengirim sapaan Bot.');
    }

    const preview = await this.previewGroupBroadcast(tenantId, {
      ...effective,
      groupJid: targetJid,
      groupSubject: targetSubject,
    });

    const finalMessage =
      options?.customMessage && options.customMessage.trim()
        ? options.customMessage.trim()
        : preview.previewText;

    try {
      await whatsappService.sendTextMessage(tenantId, targetJid, finalMessage);
    } catch (err: unknown) {
      throw new Error(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal mengirim pesan Bot Kepatuhan ke Grup WhatsApp. Pastikan WA Gateway terhubung.'
      );
    }

    const tenantTz = await getTenantTimezone(tenantId);
    const nowParts = getTenantNowParts(tenantTz);
    const snapshot: ComplianceGroupBroadcastSnapshot = {
      sentAt: new Date().toISOString(),
      sentDateLocal: nowParts.dateStr,
      sentSlot: options?.slot || 'MANUAL',
      groupJid: targetJid,
      groupSubject: targetSubject,
      staleCount: preview.staleTeachersCount,
      neverTouchedCount: preview.neverTouchedCount,
      totalGuru: preview.summary.total_guru,
    };
    await this.saveSnapshot(tenantId, snapshot);

    return {
      sent: true,
      message: `Sapaan Bot Kepatuhan berhasil dikirim ke grup ${targetSubject}.`,
      groupJid: targetJid,
      groupSubject: targetSubject,
      staleCount: preview.staleTeachersCount,
      neverTouchedCount: preview.neverTouchedCount,
      previewText: finalMessage,
    };
  }

  /**
   * Dispatcher terjadwal (evaluasi setiap menit dalam timezone lokal tenant,
   * menghormati frekuensi Harian/Mingguan & hari libur sekolah).
   */
  async dispatchDueTenantBroadcasts(): Promise<{
    processedCount: number;
    sentCount: number;
    skippedCount: number;
  }> {
    let processedCount = 0;
    let sentCount = 0;
    let skippedCount = 0;

    const configRows = await prisma.config.findMany({
      where: { key: CONFIG_KEY },
      select: { tenant_id: true, value: true },
    });

    if (configRows.length === 0) {
      return { processedCount, sentCount, skippedCount };
    }

    const tenantIds = configRows.map((r) => r.tenant_id);
    const tenants = await prisma.tenant.findMany({
      where: { id: { in: tenantIds }, status: 'ACTIVE' },
      select: { id: true, name: true, hari_sekolah: true },
    });
    const tenantMap = new Map(tenants.map((t) => [t.id, t]));

    for (const row of configRows) {
      const tenant = tenantMap.get(row.tenant_id);
      if (!tenant) continue;

      let parsed: Partial<ComplianceGroupBroadcastConfig> = {};
      try {
        parsed = JSON.parse(String(row.value || '{}'));
      } catch {
        continue;
      }

      if (!parsed.isEnabled || !parsed.groupJid) continue;
      const scheduleTimes = sanitizeComplianceScheduleTimes(parsed.scheduleTimes);
      if (scheduleTimes.length === 0) continue;

      processedCount += 1;

      try {
        const tenantTz = await getTenantTimezone(tenant.id);
        const nowHHmm = getLocalClockHHmm(tenantTz);
        if (!scheduleTimes.includes(nowHHmm)) {
          skippedCount += 1;
          continue;
        }

        const nowParts = getTenantNowParts(tenantTz);
        const hariEnum = DAY_INDEX_TO_HARI[nowParts.dayOfWeek];
        const effectiveSchoolDays: Hari[] =
          Array.isArray(tenant.hari_sekolah) && tenant.hari_sekolah.length > 0
            ? tenant.hari_sekolah
            : ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT'];

        if (!effectiveSchoolDays.includes(hariEnum)) {
          skippedCount += 1;
          continue;
        }

        if ((parsed.frequency || 'WEEKLY') === 'WEEKLY') {
          const allowedDays = sanitizeComplianceDaysOfWeek(parsed.daysOfWeek);
          if (!allowedDays.includes(hariEnum)) {
            skippedCount += 1;
            continue;
          }
        }

        const prevSnapshot = await this.getSnapshot(tenant.id);
        if (prevSnapshot?.sentDateLocal === nowParts.dateStr && prevSnapshot?.sentSlot === nowHHmm) {
          skippedCount += 1;
          continue;
        }

        const dateOnlyUtc = new Date(`${nowParts.dateStr}T00:00:00.000Z`);
        const [globalLibur, academicHoliday] = await Promise.all([
          prisma.absensiKejadianKhusus.findFirst({
            where: {
              tenant_id: tenant.id,
              tanggal: dateOnlyUtc,
              kelas_id: null,
              mode_kejadian: 'LIBUR',
            },
            select: { id: true },
          }),
          prisma.kalenderAkademik.findFirst({
            where: {
              tenant_id: tenant.id,
              tanggal_mulai: { lte: dateOnlyUtc },
              tanggal_selesai: { gte: dateOnlyUtc },
              jenis: { startsWith: 'LIBUR' },
            },
            select: { id: true },
          }),
        ]);

        if (globalLibur || academicHoliday) {
          skippedCount += 1;
          continue;
        }

        const res = await this.sendGroupBroadcastNow(tenant.id, { slot: nowHHmm });
        if (res.sent) {
          sentCount += 1;
          appLogger.info(
            {
              tenantId: tenant.id,
              slot: nowHHmm,
              groupJid: res.groupJid,
              staleCount: res.staleCount,
            },
            `[WaComplianceBroadcast] Terkirim otomatis ke ${tenant.name}`
          );
        } else {
          skippedCount += 1;
        }
      } catch (err: unknown) {
        skippedCount += 1;
        appLogger.warn(
          { err: err instanceof Error ? err.message : String(err), tenantId: tenant.id },
          '[WaComplianceBroadcast] Gagal mengirim broadcast kepatuhan tenant'
        );
      }
    }

    return { processedCount, sentCount, skippedCount };
  }
}

export const waComplianceBroadcastService = new WaComplianceBroadcastService();
