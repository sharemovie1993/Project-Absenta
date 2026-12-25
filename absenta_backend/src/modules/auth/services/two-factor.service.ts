import QRCode from 'qrcode';
import { prisma } from '@/utils/prisma';
import { buildOtpAuthUri, generateBase32Secret, verifyTOTP } from '../utils/totp.util';

interface StoredTwoFactorPayload {
  enabled: boolean;
  secret?: string;
  pendingSecret?: string;
  enabledAt?: string | null;
}

const ELIGIBLE_2FA_ROLES = new Set([
  'ADMIN',
  'SUPERADMIN',
  'PLATFORM_ADMIN',
  'PLATFORM_OWNER',
  'KEPALA_SEKOLAH',
]);

function getConfigKey(userId: string): string {
  return `auth_2fa_user:${userId}`;
}

async function readStored2FA(userId: string, tenantId: string): Promise<{ id: string | null; data: StoredTwoFactorPayload }> {
  const key = getConfigKey(userId);
  const row = await prisma.config.findFirst({
    where: { tenant_id: tenantId || 'system', key },
    select: { id: true, value: true },
  });
  if (!row?.value) {
    return { id: null, data: { enabled: false } };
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
      },
    };
  } catch {
    return { id: row.id, data: { enabled: false } };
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
  isEligibleRole(roleName?: string | null): boolean {
    const clean = String(roleName || '').trim().toUpperCase();
    return ELIGIBLE_2FA_ROLES.has(clean);
  },

  async getStatus(userId: string, tenantId: string) {
    const { data } = await readStored2FA(userId, tenantId);
    return {
      enabled: Boolean(data.enabled && data.secret),
      configured: Boolean(data.secret),
      enabledAt: data.enabledAt || null,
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
      enabled: true,
      secret: pendingSecret,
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

  async verifyForLogin(userId: string, tenantId: string, code?: string): Promise<{
    required: boolean;
    valid: boolean;
    missingCode: boolean;
  }> {
    const { data } = await readStored2FA(userId, tenantId);
    if (!data.enabled || !data.secret) {
      return { required: false, valid: true, missingCode: false };
    }
    const cleanCode = String(code || '').trim();
    if (!cleanCode) {
      return { required: true, valid: false, missingCode: true };
    }
    const valid = verifyTOTP(data.secret, cleanCode);
    return { required: true, valid, missingCode: false };
  },
};
