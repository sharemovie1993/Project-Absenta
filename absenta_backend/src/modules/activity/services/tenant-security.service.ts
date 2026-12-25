import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { refreshTokenService } from '@/modules/auth/services/refresh-token.service';
import { twoFactorService } from '@/modules/auth/services/two-factor.service';

export interface ActiveTenantLockout {
  lockoutKey: string;
  ipAddress: string;
  identifier: string;
  maskedIdentifier: string;
  attempts: number;
  domain: string;
  lockedAt: string;
  expiresAt: string;
  remainingMinutes: number;
}

export interface BlockedTenantIp {
  ipAddress: string;
  reason: string;
  blockedAt: string;
  expiresAt: string;
  remainingMinutes: number;
  blockedByName: string;
}

export interface ActiveTenantSession {
  userId: string;
  fullName: string;
  email: string;
  roleName: string;
  deviceHint: string;
  sessionCount: number;
  lastActivityAt: string;
  isOnlineNow: boolean;
}

const ACTIVE_LOCKOUT_TTL_SECONDS = 20 * 60; // 20 menit (sedikit lebih panjang dari lockout 15m)
const MAX_LOCKOUTS_STORED = 100;
const MAX_BLOCKED_IPS_STORED = 200;
const BLOCKED_IP_INDEX_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 hari
const FORCE_LOGOUT_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 hari (menyamai max refresh/JWT lifecycle)
const TRUSTED_IP_TTL_SECONDS = 2 * 60 * 60; // 2 jam (sinyal IP NAT sekolah aktif yang pernah login sukses)
const SPRAY_WINDOW_TTL_SECONDS = 10 * 60; // 10 menit jendela deteksi password spraying
const SPRAY_NONEXISTENT_THRESHOLD = 5; // 5+ akun fiktif berbeda dari IP asing tanpa login sukses -> auto-block
const SPRAY_TOTAL_DISTINCT_THRESHOLD = 12; // 12+ akun berbeda gagal dari IP asing tanpa login sukses -> auto-block
const SPRAY_AUTO_BLOCK_HOURS = 24;
const NEW_LOGIN_ALERT_CONFIG_KEY = 'security_new_login_wa_alert';
const NEW_LOGIN_WA_COOLDOWN_MS = 15 * 60 * 1000; // 15 menit cooldown per (userId:ip)
const PRIVILEGED_ROLES = new Set([
  'ADMIN',
  'SUPERADMIN',
  'PLATFORM_ADMIN',
  'PLATFORM_OWNER',
  'KEPALA_SEKOLAH',
  'KEPSEK',
  'BENDAHARA',
  'WAKA',
  'KURIKULUM',
  'KESISWAAN',
  'TU',
]);

const newLoginWaCooldown = new Map<string, number>();
const ipGeoQuickCache = new Map<string, { label: string; exp: number }>();

function parseSimpleDeviceLabel(userAgent: string): string {
  const ua = String(userAgent || '');
  if (!ua) return 'Browser / Aplikasi';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Absenta|Capacitor|wv\)/i.test(ua)) browser = 'Aplikasi Mobile';

  let os = 'Perangkat';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} • ${os}`;
}

async function resolveQuickIpLocation(ip: string): Promise<string> {
  const clean = ip.replace(/^::ffff:/i, '').trim();
  if (!clean || isPrivateOrLocalIp(clean)) return 'Jaringan Lokal / LAN';
  const cached = ipGeoQuickCache.get(clean);
  if (cached && cached.exp > Date.now()) return cached.label;
  try {
    const resp = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(clean)}?fields=status,countryCode,city,isp`,
      { signal: AbortSignal.timeout(2200) }
    );
    if (resp.ok) {
      const d = (await resp.json()) as { status?: string; countryCode?: string; city?: string; isp?: string };
      if (d?.status === 'success') {
        const loc = [d.city, d.countryCode].filter(Boolean).join(', ');
        const label = [loc, d.isp].filter(Boolean).join(' • ') || clean;
        if (ipGeoQuickCache.size > 500) ipGeoQuickCache.clear();
        ipGeoQuickCache.set(clean, { label, exp: Date.now() + 24 * 60 * 60 * 1000 });
        return label;
      }
    }
  } catch {}
  return 'Lokasi tidak diketahui';
}

const IPV4_REGEX = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6_REGEX = /^[0-9a-fA-F:]+$/;

function getLockoutIndexKey(tenantId: string): string {
  return `security:active_lockouts:${tenantId}`;
}

function getBlockedIpIndexKey(tenantId: string): string {
  return `security:blocked_ips:${tenantId}`;
}

function getBlockedIpFastKey(tenantId: string, ipAddress: string): string {
  return `security:blocked_ip:${tenantId}:${ipAddress}`;
}

function getForceLogoutKey(userId: string): string {
  return `security:force_logout_before:${userId}`;
}

function getTrustedIpKey(tenantId: string, ipAddress: string): string {
  return `security:trusted_ip:${tenantId}:${ipAddress}`;
}

function getSprayTrackerKey(tenantId: string, ipAddress: string): string {
  return `security:spray:${tenantId}:${ipAddress}`;
}

export function extractClientIp(request: any): string {
  const cfIpHeader = request?.headers?.['cf-connecting-ip'];
  const xffHeader = request?.headers?.['x-forwarded-for'];
  const raw =
    (cfIpHeader ? String(cfIpHeader).trim() : '') ||
    (xffHeader ? String(xffHeader).split(',')[0].trim() : '') ||
    String(request?.ip || 'unknown');
  return raw.replace(/^::ffff:/i, '').trim() || 'unknown';
}

function isValidIpAddress(ip: string): boolean {
  if (!ip || ip.length > 64) return false;
  if (IPV4_REGEX.test(ip)) return true;
  if (ip.includes(':') && IPV6_REGEX.test(ip)) return true;
  return false;
}

function isLoopbackIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').trim().toLowerCase();
  return clean === '127.0.0.1' || clean === '::1' || clean === 'localhost';
}

function isPrivateOrLocalIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').trim().toLowerCase();
  if (!clean || clean === 'unknown') return true;
  if (isLoopbackIp(clean)) return true;
  if (/^10\./.test(clean)) return true;
  if (/^192\.168\./.test(clean)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(clean)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(clean)) return true; // RFC 6598 CGNAT
  if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80:')) return true;
  return false;
}

export function maskSecurityIdentifier(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return 'unknown';
  if (s.includes('@')) {
    const [local, domain] = s.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (s.length <= 6) return `${s.slice(0, 2)}***`;
  return `${s.slice(0, 4)}****${s.slice(-4)}`;
}

export const tenantSecurityService = {
  /**
   * Catat lockout aktif 15 menit ke indeks tenant di Redis + simpan permanen ke ActivityLog.
   */
  async recordLockout(params: {
    tenantId: string;
    lockoutKey: string;
    ipAddress: string;
    identifier: string;
    domain: string;
    attempts: number;
    ttlSeconds: number;
  }): Promise<void> {
    if (!params.tenantId || params.tenantId === 'system') return;

    const now = Date.now();
    const lockedAt = new Date(now).toISOString();
    const expiresAt = new Date(now + params.ttlSeconds * 1000).toISOString();
    const maskedIdentifier = maskSecurityIdentifier(params.identifier);

    // 1. Update tenant active lockout list in Redis/cache
    try {
      const idxKey = getLockoutIndexKey(params.tenantId);
      const existing = (await cacheService.get<ActiveTenantLockout[]>(idxKey)) || [];
      const filtered = existing.filter(
        (item) => item.lockoutKey !== params.lockoutKey && new Date(item.expiresAt).getTime() > now
      );
      filtered.unshift({
        lockoutKey: params.lockoutKey,
        ipAddress: params.ipAddress,
        identifier: params.identifier,
        maskedIdentifier,
        attempts: params.attempts,
        domain: params.domain,
        lockedAt,
        expiresAt,
        remainingMinutes: Math.max(1, Math.ceil(params.ttlSeconds / 60)),
      });
      await cacheService.set(idxKey, filtered.slice(0, MAX_LOCKOUTS_STORED), ACTIVE_LOCKOUT_TTL_SECONDS);
    } catch {}

    // 2. Persist to ActivityLog so Admin can audit historically
    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: params.tenantId,
          action: 'LOGIN_LOCKED',
          entity: 'AUTH',
          metadata: JSON.stringify({
            ip: params.ipAddress,
            email: params.identifier,
            masked_identifier: maskedIdentifier,
            domain: params.domain,
            attempts: params.attempts,
            duration_minutes: Math.ceil(params.ttlSeconds / 60),
          }),
        },
      });
    } catch {}
  },

  /**
   * Bersihkan lockout dari indeks tenant (saat login sukses atau dibuka manual oleh Admin).
   */
  async removeLockoutFromIndex(tenantId: string, lockoutKey: string): Promise<void> {
    if (!tenantId || !lockoutKey) return;
    try {
      const idxKey = getLockoutIndexKey(tenantId);
      const existing = (await cacheService.get<ActiveTenantLockout[]>(idxKey)) || [];
      const next = existing.filter((item) => item.lockoutKey !== lockoutKey);
      await cacheService.set(idxKey, next, ACTIVE_LOCKOUT_TTL_SECONDS);
    } catch {}
  },

  /**
   * Buka kunci akun/IP secara manual oleh Admin Sekolah (anti-IDOR: hanya boleh membuka kunci milik tenant sendiri).
   */
  async unlockAccount(tenantId: string, lockoutKey: string): Promise<{ unlocked: boolean; message: string }> {
    const idxKey = getLockoutIndexKey(tenantId);
    const existing = (await cacheService.get<ActiveTenantLockout[]>(idxKey)) || [];
    const target = existing.find((item) => item.lockoutKey === lockoutKey);

    if (!target) {
      return { unlocked: false, message: 'Data lockout tidak ditemukan atau sudah berakhir.' };
    }

    await cacheService.delete(lockoutKey);
    await this.removeLockoutFromIndex(tenantId, lockoutKey);

    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: tenantId,
          action: 'LOGIN_UNLOCKED_BY_ADMIN',
          entity: 'AUTH',
          metadata: JSON.stringify({
            ip: target.ipAddress,
            email: target.identifier,
            masked_identifier: target.maskedIdentifier,
            domain: target.domain,
          }),
        },
      });
    } catch {}

    return {
      unlocked: true,
      message: `Kunci login untuk ${target.maskedIdentifier} (${target.ipAddress}) berhasil dibuka.`,
    };
  },

  /**
   * Cek apakah notifikasi WA Login IP/Perangkat Baru aktif untuk tenant ini (default: true).
   */
  async isNewLoginWaAlertEnabled(tenantId: string): Promise<boolean> {
    if (!tenantId || tenantId === 'system') return true;
    try {
      const row = await prisma.config.findFirst({
        where: { tenant_id: tenantId, key: NEW_LOGIN_ALERT_CONFIG_KEY },
        select: { value: true },
      });
      if (!row) return true;
      return row.value !== 'false' && row.value !== '0';
    } catch {
      return true;
    }
  },

  async setNewLoginWaAlertEnabled(tenantId: string, enabled: boolean): Promise<{ success: boolean; enabled: boolean; message: string }> {
    const val = enabled ? 'true' : 'false';
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: NEW_LOGIN_ALERT_CONFIG_KEY },
      select: { id: true },
    });
    if (existing) {
      await prisma.config.update({ where: { id: existing.id }, data: { value: val } });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: NEW_LOGIN_ALERT_CONFIG_KEY,
          value: val,
          description: 'Notifikasi WA otomatis saat akun penting (Admin/Kepsek/Bendahara) login dari IP/perangkat baru',
        },
      });
    }
    return {
      success: true,
      enabled,
      message: enabled
        ? 'Notifikasi WA Login IP/Perangkat Baru berhasil diaktifkan.'
        : 'Notifikasi WA Login IP/Perangkat Baru dinonaktifkan.',
    };
  },

  /**
   * Deteksi login dari IP / perangkat baru untuk akun penting (Admin, Kepsek, Bendahara, Waka, dll.),
   * catat ke Security Center (PRIVILEGED_NEW_LOGIN), dan kirim notifikasi WA ke nomor HP user (fire-and-forget).
   */
  async handlePrivilegedLoginAlert(params: {
    tenantId: string;
    userId: string;
    email: string;
    fullName: string;
    roleName: string;
    positionCodes?: string[];
    ipAddress: string;
    userAgent: string;
    domain: string;
  }): Promise<void> {
    try {
      const { tenantId, userId, email, fullName, roleName, domain } = params;
      if (!tenantId || tenantId === 'system' || !userId) return;

      const upperRole = String(roleName || '').trim().toUpperCase();
      const posList = (params.positionCodes || []).map((p) => String(p || '').trim().toUpperCase());
      const isPrivileged =
        PRIVILEGED_ROLES.has(upperRole) ||
        posList.some((p) => p.includes('KEPSEK') || p.includes('BENDAHARA') || p.includes('WAKA') || p.includes('ADMIN'));
      if (!isPrivileged) return;

      const cleanIp = String(params.ipAddress || '').replace(/^::ffff:/i, '').trim() || 'unknown';
      const deviceLabel = parseSimpleDeviceLabel(params.userAgent);
      const fingerprint = `${cleanIp}|${deviceLabel}`;
      const configKey = `auth_known_devices:${userId}`;

      const existingRow = await prisma.config.findFirst({
        where: { tenant_id: tenantId, key: configKey },
        select: { id: true, value: true },
      });

      let known: Array<{ fp: string; ip: string; device: string; lastSeenAt: string }> = [];
      if (existingRow?.value) {
        try {
          const parsed = JSON.parse(existingRow.value);
          if (Array.isArray(parsed)) known = parsed;
        } catch {}
      }

      const isFirstEverRecorded = known.length === 0;
      const alreadyKnown = known.some((k) => k.fp === fingerprint);

      const nowIso = new Date().toISOString();
      const updatedList = [
        { fp: fingerprint, ip: cleanIp, device: deviceLabel, lastSeenAt: nowIso },
        ...known.filter((k) => k.fp !== fingerprint),
      ].slice(0, 8);

      if (existingRow) {
        await prisma.config.update({
          where: { id: existingRow.id },
          data: { value: JSON.stringify(updatedList) },
        });
      } else {
        await prisma.config.create({
          data: {
            tenant_id: tenantId,
            key: configKey,
            value: JSON.stringify(updatedList),
            description: 'Known login devices/IPs for privileged account security alert',
          },
        });
      }

      // Login pertama kali hanya membangun baseline; login berikutnya dari IP/perangkat baru memicu alert
      if (isFirstEverRecorded || alreadyKnown) return;

      const locationLabel = await resolveQuickIpLocation(cleanIp);

      // 1. Catat ke Security Center (ActivityLog)
      try {
        await prisma.activityLog.create({
          data: {
            tenant_id: tenantId,
            user_id: userId,
            action: 'PRIVILEGED_NEW_LOGIN',
            entity: 'SECURITY',
            entity_id: userId,
            metadata: JSON.stringify({
              ip: cleanIp,
              email,
              domain,
              reason: `Login dari perangkat/IP baru (${deviceLabel} • ${locationLabel})`,
              actor_name: `${fullName} (${upperRole})`,
            }),
          },
        });
      } catch {}

      // 1b. Kirim juga Push Notification Android (FCM) jika user punya perangkat terdaftar
      try {
        const { fcmService } = await import('@/modules/notification/services/fcm.service');
        fcmService
          .sendToUser(
            userId,
            'Peringatan Keamanan Login Absenta',
            `Login dari IP/Perangkat Baru: ${deviceLabel} (${cleanIp} • ${locationLabel})`,
            { url: '/dashboard', type: 'SECURITY_NEW_LOGIN' }
          )
          .catch(() => {});
      } catch {}

      // 2. Cek apakah WA Alert diaktifkan untuk tenant ini + cooldown 15m
      const alertEnabled = await this.isNewLoginWaAlertEnabled(tenantId);
      if (!alertEnabled) return;

      const cooldownKey = `${userId}:${cleanIp}`;
      const nowMs = Date.now();
      const lastSent = newLoginWaCooldown.get(cooldownKey) || 0;
      if (nowMs - lastSent < NEW_LOGIN_WA_COOLDOWN_MS) return;
      newLoginWaCooldown.set(cooldownKey, nowMs);

      // 3. Cari nomor WA user (User.no_hp -> fallback Guru.no_hp)
      const [dbUser, dbGuru] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { no_hp: true } }).catch(() => null),
        prisma.guru.findFirst({ where: { user_id: userId, tenant_id: tenantId }, select: { no_hp: true } }).catch(() => null),
      ]);
      const phone = String(dbUser?.no_hp || dbGuru?.no_hp || '').trim();
      if (!phone || phone.replace(/\D/g, '').length < 9) return;

      const { WhatsappService } = await import('@/modules/whatsapp/services/whatsapp.service');
      const waService = new WhatsappService();
      const waConfig = await waService.getConfig(tenantId);
      if (!waConfig || !waConfig.is_active) return;

      const waktu = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
      const msg = [
        '🔐 *PERINGATAN KEAMANAN LOGIN ABSENTA*',
        '',
        `Halo *${fullName}* (${upperRole}),`,
        'Akun penting Anda baru saja login dari *IP / Perangkat Baru*:',
        '',
        `• *Waktu:* ${waktu} WIB`,
        `• *Domain:* ${domain || '-'}`,
        `• *Perangkat:* ${deviceLabel}`,
        `• *IP Asal:* \`${cleanIp}\``,
        `• *Lokasi / ISP:* ${locationLabel}`,
        '',
        '_Jika ini bukan Anda, segera ganti kata sandi dan minta Admin Sekolah melakukan Paksa Logout di Security Center._',
      ].join('\n');

      await waService.sendMessage(waConfig, phone, msg);
    } catch {
      // Fire-and-forget: tidak boleh mengganggu login
    }
  },

  /**
   * Tandai IP sebagai "Trusted NAT IP" selama 2 jam setelah ada login sukses di tenant ini.
   * Melindungi Wi-Fi sekolah / CGNAT (1 IP publik dipakai bersama ratusan guru/siswa)
   * agar TIDAK PERNAH terkena auto-block password spraying akibat salah ketik massal.
   */
  async markIpTrustedForTenant(tenantId: string, ipAddress: string): Promise<void> {
    if (!tenantId || tenantId === 'system' || !ipAddress || ipAddress === 'unknown') return;
    const cleanIp = ipAddress.replace(/^::ffff:/i, '').trim();
    if (!cleanIp || isPrivateOrLocalIp(cleanIp)) return;
    try {
      await cacheService.set(getTrustedIpKey(tenantId, cleanIp), 1, TRUSTED_IP_TTL_SECONDS);
    } catch {}
  },

  /**
   * Deteksi & Auto-Block Password Spraying secara NAT-Safe:
   * - IP privat/LAN/loopback TIDAK PERNAH di-auto-block.
   * - IP publik yang memiliki login sukses dalam 2 jam terakhir (Wi-Fi NAT sekolah) TIDAK PERNAH di-auto-block.
   * - Hanya memblokir IP asing tanpa login sukses yang mencoba >= 5 akun fiktif berbeda (atau >= 12 akun berbeda)
   *   dalam jendela 10 menit. Menggunakan SSOT blocklist yang sama sehingga muncul di Security Center + bisa Unblock 1 klik.
   */
  async trackFailedLoginForPasswordSpray(params: {
    tenantId: string;
    ipAddress: string;
    identifier: string;
    domain: string;
  }): Promise<{ autoBlocked: boolean; distinctCount: number; fakeCount: number; reason?: string }> {
    const { tenantId, domain } = params;
    const cleanIp = String(params.ipAddress || '').replace(/^::ffff:/i, '').trim();
    const cleanId = String(params.identifier || '').trim().toLowerCase();

    if (!tenantId || tenantId === 'system' || !cleanId || !isValidIpAddress(cleanIp)) {
      return { autoBlocked: false, distinctCount: 0, fakeCount: 0 };
    }
    // 1. Jangan pernah auto-block jaringan lokal / LAN / loopback
    if (isPrivateOrLocalIp(cleanIp)) {
      return { autoBlocked: false, distinctCount: 0, fakeCount: 0 };
    }
    // 2. Jika IP sudah diblokir, tidak perlu proses ulang
    if (await this.isIpBlockedForTenant(tenantId, cleanIp)) {
      return { autoBlocked: false, distinctCount: 0, fakeCount: 0 };
    }
    // 3. NAT-Safety Gate: Jika IP ini baru saja digunakan login sukses oleh guru/siswa/admin sekolah,
    //    perlakukan sebagai NAT sekolah yang sah -> jangan pernah auto-block seluruh IP!
    try {
      const isTrustedNat = await cacheService.get<number | boolean>(getTrustedIpKey(tenantId, cleanIp));
      if (isTrustedNat) {
        return { autoBlocked: false, distinctCount: 0, fakeCount: 0 };
      }
    } catch {}

    // 4. Cek apakah akun/identifier benar-benar terdaftar di sekolah ini
    let accountExists = false;
    try {
      const [u, g, s] = await Promise.all([
        prisma.user.findFirst({ where: { tenant_id: tenantId, email: cleanId }, select: { id: true } }),
        !cleanId.includes('@')
          ? prisma.guru.findFirst({ where: { tenant_id: tenantId, nip: cleanId }, select: { id: true } }).catch(() => null)
          : Promise.resolve(null),
        !cleanId.includes('@')
          ? prisma.siswa
              .findFirst({ where: { tenant_id: tenantId, OR: [{ nisn: cleanId }, { nis: cleanId }] }, select: { id: true } })
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      accountExists = Boolean(u || g || s);
    } catch {
      accountExists = true; // fail-safe: jangan anggap fiktif jika DB error
    }

    // 5. Catat identifier unik di Redis (jendela 10 menit)
    const trackerKey = getSprayTrackerKey(tenantId, cleanIp);
    let state = { fakeIds: [] as string[], allIds: [] as string[] };
    try {
      const cached = await cacheService.get<{ fakeIds?: string[]; allIds?: string[] }>(trackerKey);
      if (cached) {
        state = {
          fakeIds: Array.isArray(cached.fakeIds) ? cached.fakeIds : [],
          allIds: Array.isArray(cached.allIds) ? cached.allIds : [],
        };
      }
      if (!state.allIds.includes(cleanId)) state.allIds.push(cleanId);
      if (!accountExists && !state.fakeIds.includes(cleanId)) state.fakeIds.push(cleanId);
      await cacheService.set(trackerKey, state, SPRAY_WINDOW_TTL_SECONDS);
    } catch {
      return { autoBlocked: false, distinctCount: 0, fakeCount: 0 };
    }

    const fakeCount = state.fakeIds.length;
    const distinctCount = state.allIds.length;

    const triggeredByFake = fakeCount >= SPRAY_NONEXISTENT_THRESHOLD;
    const triggeredByTotal = distinctCount >= SPRAY_TOTAL_DISTINCT_THRESHOLD;
    if (!triggeredByFake && !triggeredByTotal) {
      return { autoBlocked: false, distinctCount, fakeCount };
    }

    const reason = triggeredByFake
      ? `Auto-Block Password Spraying (${fakeCount} akun fiktif berbeda dalam 10 menit)`
      : `Auto-Block Password Spraying (${distinctCount} akun berbeda gagal dalam 10 menit)`;

    // 6. Blokir IP via SSOT blocklist (24 jam) + hapus tracker
    const ttlSeconds = SPRAY_AUTO_BLOCK_HOURS * 3600;
    const now = Date.now();
    const item: BlockedTenantIp = {
      ipAddress: cleanIp,
      reason,
      blockedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
      remainingMinutes: Math.max(1, Math.ceil(ttlSeconds / 60)),
      blockedByName: 'Auto-Guard (Anti Spray)',
    };

    try {
      await cacheService.set(getBlockedIpFastKey(tenantId, cleanIp), 1, ttlSeconds);
      const idxKey = getBlockedIpIndexKey(tenantId);
      const existing = (await cacheService.get<BlockedTenantIp[]>(idxKey)) || [];
      const filtered = existing.filter(
        (entry) => entry.ipAddress !== cleanIp && new Date(entry.expiresAt).getTime() > now
      );
      filtered.unshift(item);
      await cacheService.set(idxKey, filtered.slice(0, MAX_BLOCKED_IPS_STORED), BLOCKED_IP_INDEX_TTL_SECONDS);
      await cacheService.delete(trackerKey);
    } catch {}

    // 7. Simpan log insiden permanen di Security Center Sekolah
    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: tenantId,
          action: 'PASSWORD_SPRAY_BLOCKED',
          entity: 'SECURITY',
          metadata: JSON.stringify({
            ip: cleanIp,
            email: `${fakeCount} akun fiktif / ${distinctCount} akun unik`,
            domain,
            reason,
            duration_hours: SPRAY_AUTO_BLOCK_HOURS,
            actor_name: 'Auto-Guard (Anti Spray)',
            sample_targets: state.fakeIds.slice(0, 5),
          }),
        },
      });
    } catch {}

    return { autoBlocked: true, distinctCount, fakeCount, reason };
  },

  /**
   * Cek O(1) apakah IP sedang diblokir secara manual untuk tenant tertentu.
   */
  async isIpBlockedForTenant(tenantId: string, ipAddress: string): Promise<boolean> {
    if (!tenantId || tenantId === 'system' || !ipAddress || ipAddress === 'unknown') return false;
    const cleanIp = ipAddress.replace(/^::ffff:/i, '').trim();
    if (!cleanIp || isLoopbackIp(cleanIp)) return false;
    try {
      const blocked = await cacheService.get<number | boolean>(getBlockedIpFastKey(tenantId, cleanIp));
      return Boolean(blocked);
    } catch {
      return false;
    }
  },

  /**
   * Blokir IP secara manual oleh Admin Sekolah (anti-self-lockout & strict tenant-scoped).
   */
  async blockIp(params: {
    tenantId: string;
    ipAddress: string;
    reason?: string;
    durationHours?: number;
    actorUserId?: string;
    actorName?: string;
    actorIp?: string;
  }): Promise<{ blocked: boolean; message: string; item?: BlockedTenantIp }> {
    const cleanIp = String(params.ipAddress || '').replace(/^::ffff:/i, '').trim();
    if (!isValidIpAddress(cleanIp)) {
      return { blocked: false, message: 'Format alamat IP tidak valid (gunakan IPv4 atau IPv6).' };
    }
    if (isLoopbackIp(cleanIp)) {
      return { blocked: false, message: 'Alamat IP loopback server (127.0.0.1 / ::1) tidak dapat diblokir.' };
    }
    const cleanActorIp = String(params.actorIp || '').replace(/^::ffff:/i, '').trim();
    if (cleanActorIp && cleanActorIp === cleanIp) {
      return {
        blocked: false,
        message: 'Tidak dapat memblokir alamat IP Anda sendiri agar akses Admin tidak terkunci.',
      };
    }

    const hours = Math.max(1, Math.min(24 * 30, Number(params.durationHours) || 24));
    const ttlSeconds = hours * 3600;
    const now = Date.now();
    const blockedAt = new Date(now).toISOString();
    const expiresAt = new Date(now + ttlSeconds * 1000).toISOString();
    const reason = String(params.reason || 'Diblokir manual oleh Admin Sekolah').trim().slice(0, 200);
    const blockedByName = String(params.actorName || 'Administrator').trim();

    const item: BlockedTenantIp = {
      ipAddress: cleanIp,
      reason,
      blockedAt,
      expiresAt,
      remainingMinutes: Math.max(1, Math.ceil(ttlSeconds / 60)),
      blockedByName,
    };

    await cacheService.set(getBlockedIpFastKey(params.tenantId, cleanIp), 1, ttlSeconds);

    try {
      const idxKey = getBlockedIpIndexKey(params.tenantId);
      const existing = (await cacheService.get<BlockedTenantIp[]>(idxKey)) || [];
      const filtered = existing.filter(
        (entry) => entry.ipAddress !== cleanIp && new Date(entry.expiresAt).getTime() > now
      );
      filtered.unshift(item);
      await cacheService.set(idxKey, filtered.slice(0, MAX_BLOCKED_IPS_STORED), BLOCKED_IP_INDEX_TTL_SECONDS);
    } catch {}

    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: params.tenantId,
          user_id: params.actorUserId || null,
          action: 'IP_BLOCKED_BY_ADMIN',
          entity: 'SECURITY',
          metadata: JSON.stringify({
            ip: cleanIp,
            reason,
            duration_hours: hours,
            actor_name: blockedByName,
          }),
        },
      });
    } catch {}

    return {
      blocked: true,
      message: `IP ${cleanIp} berhasil diblokir selama ${hours} jam.`,
      item,
    };
  },

  /**
   * Cabut blokir IP manual oleh Admin Sekolah (strict tenant-scoped).
   */
  async unblockIp(params: {
    tenantId: string;
    ipAddress: string;
    actorUserId?: string;
    actorName?: string;
  }): Promise<{ unblocked: boolean; message: string }> {
    const cleanIp = String(params.ipAddress || '').replace(/^::ffff:/i, '').trim();
    if (!cleanIp) {
      return { unblocked: false, message: 'Alamat IP wajib diisi.' };
    }

    await cacheService.delete(getBlockedIpFastKey(params.tenantId, cleanIp));

    try {
      const idxKey = getBlockedIpIndexKey(params.tenantId);
      const existing = (await cacheService.get<BlockedTenantIp[]>(idxKey)) || [];
      const next = existing.filter((entry) => entry.ipAddress !== cleanIp);
      await cacheService.set(idxKey, next, BLOCKED_IP_INDEX_TTL_SECONDS);
    } catch {}

    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: params.tenantId,
          user_id: params.actorUserId || null,
          action: 'IP_UNBLOCKED_BY_ADMIN',
          entity: 'SECURITY',
          metadata: JSON.stringify({
            ip: cleanIp,
            actor_name: params.actorName || 'Administrator',
          }),
        },
      });
    } catch {}

    return {
      unblocked: true,
      message: `Blokir untuk IP ${cleanIp} berhasil dibuka.`,
    };
  },

  /**
   * Cek apakah access token JWT user sudah direvokasi oleh Force Logout Admin.
   */
  async isTokenRevokedByForceLogout(userId: string, tokenIatSeconds?: number): Promise<boolean> {
    if (!userId || !tokenIatSeconds) return false;
    try {
      const revokedBefore = await cacheService.get<number>(getForceLogoutKey(userId));
      if (!revokedBefore) return false;
      return Number(tokenIatSeconds) <= Number(revokedBefore);
    } catch {
      return false;
    }
  },

  /**
   * Paksa logout pengguna tertentu di tenant sendiri (revoke semua RefreshToken + invalidate JWT aktif via Redis).
   */
  async forceLogoutUser(params: {
    tenantId: string;
    targetUserId: string;
    actorUserId?: string;
    actorName?: string;
  }): Promise<{ revoked: boolean; message: string }> {
    if (!params.targetUserId) {
      return { revoked: false, message: 'ID pengguna wajib diisi.' };
    }
    if (params.actorUserId && params.actorUserId === params.targetUserId) {
      return { revoked: false, message: 'Tidak dapat memaksa logout akun Anda sendiri dari sini.' };
    }

    const targetUser = await prisma.user.findFirst({
      where: { id: params.targetUserId, tenant_id: params.tenantId },
      select: {
        id: true,
        full_name: true,
        email: true,
        Role: { select: { name: true } },
      },
    });

    if (!targetUser) {
      return { revoked: false, message: 'Pengguna tidak ditemukan di lingkungan sekolah Anda.' };
    }
    if (String(targetUser.Role?.name || '').toUpperCase() === 'SUPERADMIN') {
      return { revoked: false, message: 'Tidak dapat memaksa logout akun SUPERADMIN.' };
    }

    // 1. Revoke semua refresh token aktif di database
    await refreshTokenService.revokeAllByUserId(targetUser.id);

    // 2. Tandai batas waktu force-logout di Redis agar JWT aktif langsung ditolak di authMiddleware
    const cutoffSeconds = Math.floor(Date.now() / 1000);
    await cacheService.set(getForceLogoutKey(targetUser.id), cutoffSeconds, FORCE_LOGOUT_TTL_SECONDS);

    // 3. Catat audit keamanan permanen
    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: params.tenantId,
          user_id: params.actorUserId || null,
          action: 'USER_FORCE_LOGOUT_BY_ADMIN',
          entity: 'AUTH',
          entity_id: targetUser.id,
          metadata: JSON.stringify({
            email: targetUser.email,
            target_name: targetUser.full_name,
            target_role: targetUser.Role?.name || '-',
            actor_name: params.actorName || 'Administrator',
          }),
        },
      });
    } catch {}

    return {
      revoked: true,
      message: `Semua sesi aktif milik ${targetUser.full_name} (${targetUser.email}) berhasil dihentikan paksa.`,
    };
  },

  /**
   * Ambil daftar sesi pengguna aktif (gabungan RefreshToken aktif + aktivitas 15 menit terakhir).
   */
  async getActiveSessions(tenantId: string): Promise<ActiveTenantSession[]> {
    const now = new Date();
    const onlineCutoff = new Date(Date.now() - 15 * 60 * 1000);

    const [activeTokens, recentActivities] = await Promise.all([
      prisma.refreshToken.findMany({
        where: {
          tenant_id: tenantId,
          revoked_at: null,
          expires_at: { gt: now },
        },
        orderBy: { created_at: 'desc' },
        take: 150,
        include: {
          User: {
            select: {
              id: true,
              full_name: true,
              email: true,
              Role: { select: { name: true } },
            },
          },
        },
      }),
      prisma.activityLog.findMany({
        where: {
          tenant_id: tenantId,
          created_at: { gte: onlineCutoff },
          user_id: { not: null },
        },
        orderBy: { created_at: 'desc' },
        take: 120,
        include: {
          User: {
            select: {
              id: true,
              full_name: true,
              email: true,
              Role: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    const sessionMap = new Map<string, ActiveTenantSession>();

    for (const token of activeTokens) {
      if (!token.User) continue;
      const existing = sessionMap.get(token.user_id);
      if (existing) {
        existing.sessionCount += 1;
        if (!existing.deviceHint && token.device_hint) {
          existing.deviceHint = token.device_hint;
        }
      } else {
        sessionMap.set(token.user_id, {
          userId: token.user_id,
          fullName: token.User.full_name || 'Pengguna',
          email: token.User.email || '-',
          roleName: token.User.Role?.name || 'Pengguna',
          deviceHint: token.device_hint || 'Web / Mobile App',
          sessionCount: 1,
          lastActivityAt: token.created_at.toISOString(),
          isOnlineNow: token.created_at >= onlineCutoff,
        });
      }
    }

    for (const log of recentActivities) {
      if (!log.user_id || !log.User) continue;
      const existing = sessionMap.get(log.user_id);
      if (existing) {
        existing.isOnlineNow = true;
        if (new Date(log.created_at).getTime() > new Date(existing.lastActivityAt).getTime()) {
          existing.lastActivityAt = log.created_at.toISOString();
        }
      } else {
        sessionMap.set(log.user_id, {
          userId: log.user_id,
          fullName: log.User.full_name || 'Pengguna',
          email: log.User.email || '-',
          roleName: log.User.Role?.name || 'Pengguna',
          deviceHint: 'Sesi Aktif',
          sessionCount: 1,
          lastActivityAt: log.created_at.toISOString(),
          isOnlineNow: true,
        });
      }
    }

    return Array.from(sessionMap.values())
      .sort((a, b) => {
        if (a.isOnlineNow !== b.isOnlineNow) return a.isOnlineNow ? -1 : 1;
        return new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime();
      })
      .slice(0, 50);
  },

  /**
   * Ambil ringkasan lengkap Security Center khusus untuk Admin Tenant Sekolah.
   */
  async getSecurityOverview(tenantId: string) {
    const now = Date.now();
    const since24h = new Date(now - 24 * 60 * 60 * 1000);
    const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000);

    // 1. Active lockouts (verified live against Redis TTL)
    const idxKey = getLockoutIndexKey(tenantId);
    const rawIndex = (await cacheService.get<ActiveTenantLockout[]>(idxKey)) || [];
    const activeLockouts: ActiveTenantLockout[] = [];

    for (const item of rawIndex) {
      const expMs = new Date(item.expiresAt).getTime();
      if (expMs <= now) continue;
      const failCount = Number((await cacheService.get<number>(item.lockoutKey)) || 0);
      if (failCount >= 6) {
        activeLockouts.push({
          ...item,
          remainingMinutes: Math.max(1, Math.ceil((expMs - now) / 60000)),
        });
      }
    }

    if (activeLockouts.length !== rawIndex.length) {
      cacheService.set(idxKey, activeLockouts, ACTIVE_LOCKOUT_TTL_SECONDS).catch(() => {});
    }

    // 2. Manual blocked IPs (verified live against Redis TTL)
    const blockedIdxKey = getBlockedIpIndexKey(tenantId);
    const rawBlocked = (await cacheService.get<BlockedTenantIp[]>(blockedIdxKey)) || [];
    const blockedIps: BlockedTenantIp[] = [];

    for (const item of rawBlocked) {
      const expMs = new Date(item.expiresAt).getTime();
      if (expMs <= now) continue;
      const stillBlocked = await cacheService.get<number | boolean>(getBlockedIpFastKey(tenantId, item.ipAddress));
      if (stillBlocked) {
        blockedIps.push({
          ...item,
          remainingMinutes: Math.max(1, Math.ceil((expMs - now) / 60000)),
        });
      }
    }

    if (blockedIps.length !== rawBlocked.length) {
      cacheService.set(blockedIdxKey, blockedIps, BLOCKED_IP_INDEX_TTL_SECONDS).catch(() => {});
    }

    // 3. Historical security logs + active sessions (tenant-scoped strictly)
    const securityActions = [
      'LOGIN_FAILED',
      'LOGIN_LOCKED',
      'PASSWORD_SPRAY_BLOCKED',
      'LOGIN_UNLOCKED_BY_ADMIN',
      'LOGIN_ERROR',
      'IP_BLOCKED_BY_ADMIN',
      'IP_UNBLOCKED_BY_ADMIN',
      'USER_FORCE_LOGOUT_BY_ADMIN',
      'TWO_FACTOR_ENABLED',
      'TWO_FACTOR_DISABLED',
      'TWO_FACTOR_RESET_BY_ADMIN',
      'PRIVILEGED_NEW_LOGIN',
    ];
    const [failed24h, locked24h, failed7d, recentRaw, activeSessions, twoFactorUsers, newLoginWaAlertEnabled] = await Promise.all([
      prisma.activityLog.count({
        where: { tenant_id: tenantId, action: 'LOGIN_FAILED', created_at: { gte: since24h } },
      }),
      prisma.activityLog.count({
        where: { tenant_id: tenantId, action: { in: ['LOGIN_LOCKED', 'PASSWORD_SPRAY_BLOCKED'] }, created_at: { gte: since24h } },
      }),
      prisma.activityLog.count({
        where: { tenant_id: tenantId, action: { in: ['LOGIN_FAILED', 'LOGIN_LOCKED', 'PASSWORD_SPRAY_BLOCKED'] }, created_at: { gte: since7d } },
      }),
      prisma.activityLog.findMany({
        where: { tenant_id: tenantId, action: { in: securityActions } },
        orderBy: { created_at: 'desc' },
        take: 100,
        include: {
          User: { select: { id: true, full_name: true, email: true } },
        },
      }),
      this.getActiveSessions(tenantId),
      twoFactorService.listEnabledUsersForTenant(tenantId),
      this.isNewLoginWaAlertEnabled(tenantId),
    ]);

    const ipSet = new Set<string>();
    for (const l of activeLockouts) {
      if (l.ipAddress && l.ipAddress !== 'unknown') ipSet.add(l.ipAddress);
    }
    for (const b of blockedIps) {
      if (b.ipAddress && b.ipAddress !== 'unknown') ipSet.add(b.ipAddress);
    }

    const recentEvents = recentRaw.map((row: any) => {
      let meta: Record<string, any> = {};
      try {
        meta = row.metadata ? (typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata) : {};
      } catch {}

      const ip = String(meta.ip || meta.request_ip || '-');
      if (ip !== '-' && ip !== 'unknown') ipSet.add(ip);

      const identifier = String(
        meta.email || meta.target_name || meta.masked_identifier || row.User?.email || '-'
      );
      return {
        id: row.id,
        action: row.action,
        createdAt: row.created_at,
        ipAddress: ip,
        identifier,
        domain: String(meta.domain || '-'),
        reason: String(meta.reason || (row.action === 'LOGIN_LOCKED' ? 'BRUTE_FORCE_LOCKOUT_15M' : row.action)),
        attempts: meta.attempts ? Number(meta.attempts) : undefined,
        actorName: meta.actor_name || row.User?.full_name || null,
      };
    });

    return {
      summary: {
        activeLockoutsCount: activeLockouts.length,
        blockedIpsCount: blockedIps.length,
        activeSessionsCount: activeSessions.length,
        failed24h,
        locked24h,
        incidents7d: failed7d,
        uniqueIpsCount: ipSet.size,
      },
      protections: {
        bruteForceThreshold: 6,
        lockoutDurationMinutes: 15,
        loginRateLimitPerMinute: 8,
        publicPortalRateLimitPerMinute: 120,
        cloudflareRealIpEnabled: true,
        newLoginWaAlertEnabled,
      },
      activeLockouts,
      blockedIps,
      activeSessions,
      twoFactorUsers,
      recentEvents,
    };
  },
};
