import crypto from 'crypto';
import bcrypt from 'bcrypt';
import QRCode from 'qrcode';
import { prisma } from '@/utils/prisma';
import { buildOtpAuthUri, generateBase32Secret, verifyTOTP } from '../utils/totp.util';

export type TwoFactorMethod = 'TOTP' | 'STATIC_PIN';

interface StoredTwoFactorPayload {
  enabled: boolean;
  secret?: string;
  pendingSecret?: string;
  enabledAt?: string | null;
  staticPinEnabled?: boolean;
  staticPinHash?: string;
  staticPinUpdatedAt?: string | null;
}

const STATIC_PIN_MIN_LENGTH = 6;
const STATIC_PIN_MAX_LENGTH = 32;

function hashStaticPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyStaticPin(storedHash: string | undefined, inputPin: string): boolean {
  if (!storedHash || !inputPin) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(inputPin, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getConfigKey(userId: string): string {
  return `auth_2fa_user:${userId}`;
}

async function readStored2FA(userId: string, _tenantId: string): Promise<{ id: string | null; data: StoredTwoFactorPayload }> {
  const key = getConfigKey(userId);
  const row = await prisma.config.findFirst({
    where: { key },
    select: { id: true, value: true },
  });
  if (!row?.value) {
    return { id: null, data: { enabled: false, staticPinEnabled: false } };
  }
  try {
    const parsed = JSON.parse(row.value) as StoredTwoFactorPayload;
    return {
      id: row.id,
      data: {
        enabled: Boolean(parsed.enabled && parsed.secret),
        secret: parsed.secret,
        pendingSecret: parsed.pendingSecret,
        enabledAt: parsed.enabledAt || null,
        staticPinEnabled: Boolean(parsed.staticPinEnabled && parsed.staticPinHash),
        staticPinHash: parsed.staticPinHash,
        staticPinUpdatedAt: parsed.staticPinUpdatedAt || null,
      },
    };
  } catch {
    return { id: row.id, data: { enabled: false, staticPinEnabled: false } };
  }
}

async function writeStored2FA(userId: string, tenantId: string, data: StoredTwoFactorPayload): Promise<void> {
  const key = getConfigKey(userId);
  const cleanTenant = tenantId || 'system';
  const existing = await prisma.config.findFirst({
    where: { tenant_id: cleanTenant, key },
    select: { id: true },
  });
  const serialized = JSON.stringify(data);
  if (existing) {
    await prisma.config.update({
      where: { id: existing.id },
      data: { value: serialized },
    });
  } else {
    await prisma.config.create({
      data: {
        tenant_id: cleanTenant,
        key,
        value: serialized,
        description: 'Per-user Google Authenticator (TOTP 2FA) configuration',
      },
    });
  }
}

export const twoFactorService = {
  /**
   * Seluruh pengguna aktif (Admin, Kepala Sekolah, Guru, Staf, maupun Siswa)
   * dapat mengaktifkan 2FA Google Authenticator secara opsional untuk akunnya sendiri.
   */
  isEligibleRole(roleName?: string | null): boolean {
    return Boolean(String(roleName || '').trim());
  },

  /**
   * Fase awal: Metode 2FA PIN / Kode Cadangan Statis dibuka khusus untuk akun Admin & Superadmin.
   * Siap diperluas ke role lain (mis. Guru) di satu titik ini.
   */
  isStaticPinEligibleRole(roleName?: string | null): boolean {
    const normalized = String(roleName || '').toUpperCase().trim();
    return normalized === 'ADMIN' || normalized === 'SUPERADMIN' || normalized === 'ADMIN_SEKOLAH';
  },

  async listEnabledUsersForTenant(tenantId: string): Promise<Array<{
    userId: string;
    fullName: string;
    email: string;
    roleName: string;
    enabledAt: string | null;
    methods: TwoFactorMethod[];
  }>> {
    if (!tenantId) return [];
    const rows = await prisma.config.findMany({
      where: {
        tenant_id: tenantId,
        key: { startsWith: 'auth_2fa_user:' },
      },
      select: { key: true, value: true },
    });

    const enabledMap = new Map<string, { enabledAt: string | null; methods: TwoFactorMethod[] }>();
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.value) as StoredTwoFactorPayload;
        const methods: TwoFactorMethod[] = [];
        if (parsed.enabled && parsed.secret) methods.push('TOTP');
        if (parsed.staticPinEnabled && parsed.staticPinHash) methods.push('STATIC_PIN');
        if (methods.length > 0) {
          const uid = row.key.slice('auth_2fa_user:'.length);
          if (uid) {
            enabledMap.set(uid, {
              enabledAt: parsed.enabledAt || parsed.staticPinUpdatedAt || null,
              methods,
            });
          }
        }
      } catch {}
    }

    const userIds = Array.from(enabledMap.keys());
    if (userIds.length === 0) return [];

    const users = await prisma.user.findMany({
      where: { id: { in: userIds }, tenant_id: tenantId },
      select: {
        id: true,
        full_name: true,
        email: true,
        Role: { select: { name: true } },
      },
    });

    return users
      .map((u) => {
        const meta = enabledMap.get(u.id);
        return {
          userId: u.id,
          fullName: u.full_name || 'Pengguna',
          email: u.email || '-',
          roleName: u.Role?.name || 'Pengguna',
          enabledAt: meta?.enabledAt || null,
          methods: meta?.methods || [],
        };
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  },

  async adminResetUser2FA(params: {
    tenantId: string;
    targetUserId: string;
    actorUserId?: string;
    actorName?: string;
  }): Promise<{ reset: boolean; message: string }> {
    if (!params.targetUserId) {
      return { reset: false, message: 'ID pengguna wajib diisi.' };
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
      return { reset: false, message: 'Pengguna tidak ditemukan di lingkungan sekolah Anda.' };
    }
    if (String(targetUser.Role?.name || '').toUpperCase() === 'SUPERADMIN') {
      return { reset: false, message: 'Tidak dapat mereset 2FA akun SUPERADMIN.' };
    }

    await writeStored2FA(targetUser.id, params.tenantId, {
      enabled: false,
      secret: undefined,
      pendingSecret: undefined,
      enabledAt: null,
      staticPinEnabled: false,
      staticPinHash: undefined,
      staticPinUpdatedAt: null,
    });

    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: params.tenantId,
          user_id: params.actorUserId || null,
          action: 'TWO_FACTOR_RESET_BY_ADMIN',
          entity: 'SECURITY',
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
      reset: true,
      message: `2FA Google Authenticator milik ${targetUser.full_name} (${targetUser.email}) berhasil direset. Pengguna kini dapat login dengan password biasa.`,
    };
  },

  async getStatus(userId: string, tenantId: string, roleName?: string | null) {
    const { data } = await readStored2FA(userId, tenantId);
    const totpEnabled = Boolean(data.enabled && data.secret);
    const staticPinEnabled = Boolean(data.staticPinEnabled && data.staticPinHash);
    return {
      enabled: totpEnabled,
      configured: Boolean(data.secret),
      enabledAt: data.enabledAt || null,
      staticPinEnabled,
      staticPinUpdatedAt: data.staticPinUpdatedAt || null,
      staticPinEligible: this.isStaticPinEligibleRole(roleName),
      anyEnabled: totpEnabled || staticPinEnabled,
    };
  },

  async startSetup(params: {
    userId: string;
    tenantId: string;
    email: string;
    schoolName?: string;
  }) {
    const secret = generateBase32Secret(20);
    const issuer = params.schoolName ? `Absenta (${params.schoolName.slice(0, 28)})` : 'Absenta Sekolah';
    const otpauthUri = buildOtpAuthUri(secret, params.email || params.userId, issuer);
    const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });

    const { data: current } = await readStored2FA(params.userId, params.tenantId);
    await writeStored2FA(params.userId, params.tenantId, {
      ...current,
      pendingSecret: secret,
    });

    return { secret, qrDataUrl, otpauthUri };
  },

  async enable(params: { userId: string; tenantId: string; code: string; email?: string }) {
    const cleanCode = String(params.code || '').trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      return { success: false, message: 'Masukkan 6 digit kode dari Google Authenticator.' };
    }

    const { data: current } = await readStored2FA(params.userId, params.tenantId);
    const pendingSecret = (current.pendingSecret || '').trim();
    if (!pendingSecret) {
      return {
        success: false,
        message: 'Sesi setup 2FA belum dimulai. Klik tombol Aktifkan Google Authenticator terlebih dahulu.',
      };
    }

    if (!verifyTOTP(pendingSecret, cleanCode)) {
      return {
        success: false,
        message: 'Kode 6 digit tidak cocok. Pastikan jam di HP sinkron dan gunakan kode terbaru.',
      };
    }

    await writeStored2FA(params.userId, params.tenantId, {
      ...current,
      enabled: true,
      secret: pendingSecret,
      pendingSecret: undefined,
      enabledAt: new Date().toISOString(),
    });

    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: params.tenantId || 'system',
          user_id: params.userId,
          action: 'TWO_FACTOR_ENABLED',
          entity: 'SECURITY',
          entity_id: params.userId,
          metadata: JSON.stringify({ email: params.email || '' }),
        },
      });
    } catch {}

    return {
      success: true,
      message: 'Google Authenticator (2FA) berhasil diaktifkan untuk akun Admin Anda!',
    };
  },

  async disable(params: { userId: string; tenantId: string; code: string; email?: string }) {
    const { data: current } = await readStored2FA(params.userId, params.tenantId);
    if (!current.enabled || !current.secret) {
      return { success: true, message: '2FA sudah dalam keadaan nonaktif.' };
    }

    if (!verifyTOTP(current.secret, String(params.code || '').trim())) {
      return {
        success: false,
        message: 'Kode 6 digit Google Authenticator tidak valid. Konfirmasi kode diperlukan untuk menonaktifkan 2FA.',
      };
    }

    await writeStored2FA(params.userId, params.tenantId, {
      ...current,
      enabled: false,
      secret: undefined,
      pendingSecret: undefined,
      enabledAt: null,
    });

    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: params.tenantId || 'system',
          user_id: params.userId,
          action: 'TWO_FACTOR_DISABLED',
          entity: 'SECURITY',
          entity_id: params.userId,
          metadata: JSON.stringify({ email: params.email || '' }),
        },
      });
    } catch {}

    return {
      success: true,
      message: 'Google Authenticator (2FA) berhasil dinonaktifkan.',
    };
  },

  async setStaticPin(params: {
    userId: string;
    tenantId: string;
    pin: string;
    currentPassword: string;
    email?: string;
  }): Promise<{ success: boolean; message: string }> {
    const cleanPin = String(params.pin || '').trim();
    const cleanPassword = String(params.currentPassword || '');

    if (!cleanPassword) {
      return { success: false, message: 'Masukkan kata sandi akun saat ini untuk konfirmasi.' };
    }
    if (cleanPin.length < STATIC_PIN_MIN_LENGTH || cleanPin.length > STATIC_PIN_MAX_LENGTH) {
      return {
        success: false,
        message: `PIN / Kode Statis harus terdiri dari ${STATIC_PIN_MIN_LENGTH} hingga ${STATIC_PIN_MAX_LENGTH} karakter.`,
      };
    }
    if (/\s/.test(cleanPin)) {
      return { success: false, message: 'PIN / Kode Statis tidak boleh mengandung spasi.' };
    }

    const userRow = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { id: true, password: true },
    });
    if (!userRow?.password) {
      return { success: false, message: 'Akun tidak ditemukan.' };
    }
    const isPasswordValid = await bcrypt.compare(cleanPassword, userRow.password);
    if (!isPasswordValid) {
      return { success: false, message: 'Kata sandi saat ini tidak cocok.' };
    }

    const { data: current } = await readStored2FA(params.userId, params.tenantId);
    const isUpdate = Boolean(current.staticPinEnabled && current.staticPinHash);

    await writeStored2FA(params.userId, params.tenantId, {
      ...current,
      staticPinEnabled: true,
      staticPinHash: hashStaticPin(cleanPin),
      staticPinUpdatedAt: new Date().toISOString(),
    });

    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: params.tenantId || 'system',
          user_id: params.userId,
          action: 'TWO_FACTOR_STATIC_PIN_SET',
          entity: 'SECURITY',
          entity_id: params.userId,
          metadata: JSON.stringify({
            email: params.email || '',
            mode: isUpdate ? 'UPDATED' : 'ENABLED',
          }),
        },
      });
    } catch {}

    return {
      success: true,
      message: isUpdate
        ? 'PIN / Kode Cadangan Statis 2FA berhasil diperbarui.'
        : 'PIN / Kode Cadangan Statis 2FA berhasil diaktifkan!',
    };
  },

  async removeStaticPin(params: {
    userId: string;
    tenantId: string;
    currentPassword: string;
    email?: string;
  }): Promise<{ success: boolean; message: string }> {
    const cleanPassword = String(params.currentPassword || '');
    if (!cleanPassword) {
      return { success: false, message: 'Masukkan kata sandi akun saat ini untuk konfirmasi.' };
    }

    const userRow = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { id: true, password: true },
    });
    if (!userRow?.password) {
      return { success: false, message: 'Akun tidak ditemukan.' };
    }
    const isPasswordValid = await bcrypt.compare(cleanPassword, userRow.password);
    if (!isPasswordValid) {
      return { success: false, message: 'Kata sandi saat ini tidak cocok.' };
    }

    const { data: current } = await readStored2FA(params.userId, params.tenantId);
    if (!current.staticPinEnabled && !current.staticPinHash) {
      return { success: true, message: 'PIN / Kode Cadangan Statis sudah dalam keadaan nonaktif.' };
    }

    await writeStored2FA(params.userId, params.tenantId, {
      ...current,
      staticPinEnabled: false,
      staticPinHash: undefined,
      staticPinUpdatedAt: null,
    });

    try {
      await prisma.activityLog.create({
        data: {
          tenant_id: params.tenantId || 'system',
          user_id: params.userId,
          action: 'TWO_FACTOR_STATIC_PIN_REMOVED',
          entity: 'SECURITY',
          entity_id: params.userId,
          metadata: JSON.stringify({ email: params.email || '' }),
        },
      });
    } catch {}

    return {
      success: true,
      message: 'PIN / Kode Cadangan Statis 2FA berhasil dinonaktifkan.',
    };
  },

  async verifyForLogin(userId: string, tenantId: string, code?: string): Promise<{
    required: boolean;
    valid: boolean;
    missingCode: boolean;
    methods: TwoFactorMethod[];
    usedMethod: TwoFactorMethod | null;
  }> {
    const { data } = await readStored2FA(userId, tenantId);
    const totpActive = Boolean(data.enabled && data.secret);
    const staticPinActive = Boolean(data.staticPinEnabled && data.staticPinHash);
    const methods: TwoFactorMethod[] = [];
    if (totpActive) methods.push('TOTP');
    if (staticPinActive) methods.push('STATIC_PIN');

    if (methods.length === 0) {
      return { required: false, valid: true, missingCode: false, methods: [], usedMethod: null };
    }
    const cleanCode = String(code || '').trim();
    if (!cleanCode) {
      return { required: true, valid: false, missingCode: true, methods, usedMethod: null };
    }
    if (totpActive && data.secret && verifyTOTP(data.secret, cleanCode)) {
      return { required: true, valid: true, missingCode: false, methods, usedMethod: 'TOTP' };
    }
    if (staticPinActive && data.staticPinHash && verifyStaticPin(data.staticPinHash, cleanCode)) {
      return { required: true, valid: true, missingCode: false, methods, usedMethod: 'STATIC_PIN' };
    }
    return { required: true, valid: false, missingCode: false, methods, usedMethod: null };
  },
};
