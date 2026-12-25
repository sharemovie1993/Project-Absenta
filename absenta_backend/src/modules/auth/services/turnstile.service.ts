import { prisma } from '@/utils/prisma';

const KEY_SITE = 'turnstile_site_key';
const KEY_SECRET = 'turnstile_secret_key';

async function readKeys(): Promise<{ siteKey: string; secretKey: string }> {
  try {
    const rows = await prisma.config.findMany({
      where: { key: { in: [KEY_SITE, KEY_SECRET] } },
      select: { key: true, value: true },
    });
    const map = new Map<string, string>();
    for (const r of rows) {
      if (r.value && r.value.trim()) {
        map.set(r.key, r.value.trim());
      }
    }
    const siteKey = (map.get(KEY_SITE) || process.env.TURNSTILE_SITE_KEY || '').trim();
    const secretKey = (map.get(KEY_SECRET) || process.env.TURNSTILE_SECRET_KEY || '').trim();
    return { siteKey, secretKey };
  } catch {
    return {
      siteKey: String(process.env.TURNSTILE_SITE_KEY || '').trim(),
      secretKey: String(process.env.TURNSTILE_SECRET_KEY || '').trim(),
    };
  }
}

async function upsertConfigKey(tenantId: string, key: string, value: string, description: string): Promise<void> {
  const existing = await prisma.config.findFirst({ where: { key }, select: { id: true } });
  if (existing) {
    await prisma.config.update({ where: { id: existing.id }, data: { value } });
  } else {
    await prisma.config.create({
      data: {
        tenant_id: tenantId || 'system',
        key,
        value,
        description,
      },
    });
  }
}

export const turnstileService = {
  async getPublicConfig(): Promise<{ enabled: boolean; siteKey: string }> {
    const { siteKey, secretKey } = await readKeys();
    const enabled = Boolean(siteKey && secretKey);
    return { enabled, siteKey: enabled ? siteKey : '' };
  },

  async getAdminConfig(): Promise<{
    enabled: boolean;
    siteKey: string;
    secretKeyMasked: string;
    configured: boolean;
  }> {
    const { siteKey, secretKey } = await readKeys();
    const secretKeyMasked = secretKey ? `${secretKey.slice(0, 6)}••••${secretKey.slice(-4)}` : '';
    return {
      enabled: Boolean(siteKey && secretKey),
      siteKey,
      secretKeyMasked,
      configured: Boolean(siteKey && secretKey),
    };
  },

  async saveConfig(params: {
    tenantId: string;
    siteKey: string;
    secretKey?: string;
  }): Promise<{ success: boolean; message: string }> {
    const cleanSite = String(params.siteKey || '').trim();
    const cleanSecret = String(params.secretKey || '').trim();

    await upsertConfigKey(
      params.tenantId,
      KEY_SITE,
      cleanSite,
      'Cloudflare Turnstile Site Key (Anti-Bot Registrasi & Lupa Password)'
    );

    if (cleanSecret) {
      await upsertConfigKey(
        params.tenantId,
        KEY_SECRET,
        cleanSecret,
        'Cloudflare Turnstile Secret Key (Server-Side Verification)'
      );
    } else if (!cleanSite) {
      // Jika Site Key dikosongkan, ikut nonaktifkan Secret Key
      await upsertConfigKey(
        params.tenantId,
        KEY_SECRET,
        '',
        'Cloudflare Turnstile Secret Key (Server-Side Verification)'
      );
    }

    return {
      success: true,
      message: cleanSite
        ? 'Konfigurasi Cloudflare Turnstile berhasil disimpan.'
        : 'Cloudflare Turnstile berhasil dinonaktifkan.',
    };
  },

  async verifyToken(params: {
    token?: string;
    remoteIp?: string;
  }): Promise<{ ok: boolean; skipped?: boolean; message?: string }> {
    const { siteKey, secretKey } = await readKeys();
    if (!siteKey || !secretKey) {
      return { ok: true, skipped: true };
    }

    const cleanToken = String(params.token || '').trim();
    if (!cleanToken) {
      return {
        ok: false,
        message: 'Harap selesaikan verifikasi keamanan (Cloudflare Turnstile) terlebih dahulu.',
      };
    }

    try {
      const form = new URLSearchParams();
      form.set('secret', secretKey);
      form.set('response', cleanToken);
      if (params.remoteIp && params.remoteIp !== 'unknown') {
        form.set('remoteip', params.remoteIp);
      }

      const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(5000),
      });

      if (!resp.ok) {
        return { ok: false, message: 'Gagal memverifikasi keamanan CAPTCHA. Silakan coba lagi.' };
      }

      const data = (await resp.json()) as { success?: boolean };
      if (data?.success) {
        return { ok: true };
      }
      return {
        ok: false,
        message: 'Verifikasi anti-bot (Cloudflare Turnstile) tidak valid atau kedaluwarsa. Muat ulang dan coba lagi.',
      };
    } catch {
      return { ok: false, message: 'Koneksi verifikasi keamanan gagal. Silakan coba beberapa saat lagi.' };
    }
  },
};
