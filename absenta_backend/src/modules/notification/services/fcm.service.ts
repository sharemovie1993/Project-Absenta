import * as admin from 'firebase-admin';
import fs from 'fs';
import { prisma } from '@/utils/prisma';

export interface StoredFcmDevice {
  token: string;
  platform: string;
  deviceName?: string;
  updatedAt: string;
}

const MAX_TOKENS_PER_USER = 5;

function getUserTokensKey(userId: string): string {
  return `fcm_tokens_user:${userId}`;
}

export class FcmService {
  private initialized = false;
  private error: string | null = null;

  constructor() {
    this.tryInitializeFromEnv();
  }

  private tryInitializeFromEnv() {
    if (this.initialized) return;
    try {
      if (admin.apps.length > 0) {
        this.initialized = true;
        this.error = null;
        return;
      }

      const rawJsonEnv = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
      if (rawJsonEnv) {
        const parsed = JSON.parse(rawJsonEnv);
        admin.initializeApp({ credential: admin.credential.cert(parsed) });
        this.initialized = true;
        this.error = null;
        console.log('✅ FCM Service initialized from FIREBASE_SERVICE_ACCOUNT_JSON');
        return;
      }

      const svcPath = (process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '').trim();
      if (!svcPath) {
        this.error = 'FIREBASE_SERVICE_ACCOUNT_PATH not configured';
        return;
      }

      if (!fs.existsSync(svcPath)) {
        this.error = `Firebase credentials file not found at: ${svcPath}`;
        console.warn(`⚠️  FCM Service: ${this.error}`);
        return;
      }

      const json = JSON.parse(fs.readFileSync(svcPath, 'utf-8'));
      admin.initializeApp({ credential: admin.credential.cert(json) });
      this.initialized = true;
      this.error = null;
      console.log('✅ FCM Service initialized successfully');
    } catch (err: any) {
      this.error = `FCM initialization failed: ${err?.message || err}`;
      console.warn(`⚠️  FCM Service: ${this.error}`);
    }
  }

  private async ensureInitialized(): Promise<boolean> {
    if (this.initialized) return true;
    this.tryInitializeFromEnv();
    if (this.initialized) return true;

    // Fallback: baca service account JSON dari tabel Config jika disimpan di DB
    try {
      const row = await prisma.config.findFirst({
        where: { key: 'firebase_service_account_json' },
        select: { value: true },
      });
      if (row?.value) {
        const parsed = JSON.parse(row.value);
        if (!admin.apps.length) {
          admin.initializeApp({ credential: admin.credential.cert(parsed) });
        }
        this.initialized = true;
        this.error = null;
        console.log('✅ FCM Service initialized from DB Config');
        return true;
      }
    } catch (err: any) {
      this.error = `FCM DB init failed: ${err?.message || err}`;
    }
    return false;
  }

  getStatus() {
    return {
      initialized: this.initialized,
      error: this.error,
    };
  }

  async registerUserDeviceToken(params: {
    userId: string;
    tenantId: string;
    token: string;
    platform?: string;
    deviceName?: string;
  }): Promise<{ success: boolean; count: number }> {
    const cleanToken = String(params.token || '').trim();
    if (!params.userId || !cleanToken || cleanToken.length < 20) {
      return { success: false, count: 0 };
    }

    const key = getUserTokensKey(params.userId);
    const tenantId = params.tenantId || 'system';
    const existing = await prisma.config.findFirst({ where: { key }, select: { id: true, value: true } });

    let devices: StoredFcmDevice[] = [];
    if (existing?.value) {
      try {
        const parsed = JSON.parse(existing.value);
        if (Array.isArray(parsed)) devices = parsed;
      } catch {}
    }

    const nowIso = new Date().toISOString();
    const next: StoredFcmDevice[] = [
      {
        token: cleanToken,
        platform: String(params.platform || 'android').toLowerCase(),
        deviceName: params.deviceName ? String(params.deviceName).slice(0, 80) : undefined,
        updatedAt: nowIso,
      },
      ...devices.filter((d) => d.token !== cleanToken),
    ].slice(0, MAX_TOKENS_PER_USER);

    if (existing) {
      await prisma.config.update({ where: { id: existing.id }, data: { value: JSON.stringify(next) } });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key,
          value: JSON.stringify(next),
          description: 'Registered Capacitor Android/iOS FCM Push Notification tokens',
        },
      });
    }

    return { success: true, count: next.length };
  }

  async unregisterUserDeviceToken(userId: string, token: string): Promise<void> {
    const cleanToken = String(token || '').trim();
    if (!userId || !cleanToken) return;

    const key = getUserTokensKey(userId);
    const existing = await prisma.config.findFirst({ where: { key }, select: { id: true, value: true } });
    if (!existing?.value) return;

    try {
      const parsed = JSON.parse(existing.value);
      if (!Array.isArray(parsed)) return;
      const next = parsed.filter((d: StoredFcmDevice) => d.token !== cleanToken);
      await prisma.config.update({ where: { id: existing.id }, data: { value: JSON.stringify(next) } });
    } catch {}
  }

  async getUserDeviceTokens(userId: string): Promise<StoredFcmDevice[]> {
    if (!userId) return [];
    const existing = await prisma.config.findFirst({
      where: { key: getUserTokensKey(userId) },
      select: { value: true },
    });
    if (!existing?.value) return [];
    try {
      const parsed = JSON.parse(existing.value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async sendToToken(
    token: string,
    title: string,
    body: string,
    data?: Record<string, any>,
    channelId = 'absenta_default'
  ): Promise<{ ok: boolean; unregistered?: boolean; error?: string }> {
    const ready = await this.ensureInitialized();
    if (!ready) {
      return { ok: false, error: this.error || 'FCM belum dikonfigurasi di server.' };
    }

    // FCM data payload wajib berupa Record<string, string>
    const stringData: Record<string, string> = {};
    if (data) {
      for (const [k, v] of Object.entries(data)) {
        if (v !== undefined && v !== null) {
          stringData[k] = typeof v === 'string' ? v : JSON.stringify(v);
        }
      }
    }

    const message: admin.messaging.Message = {
      token,
      notification: { title, body },
      android: {
        priority: 'high',
        notification: {
          channelId,
          sound: 'default',
          icon: 'ic_stat_absenta',
          color: '#2563EB',
        },
      },
      data: stringData,
    };

    try {
      await admin.messaging().send(message);
      return { ok: true };
    } catch (err: any) {
      const code = String(err?.code || '');
      const unregistered =
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token';
      console.error('[FCM] send error:', code || err?.message || err);
      return { ok: false, unregistered, error: err?.message || code };
    }
  }

  async sendToUser(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, any>,
    channelId = 'absenta_default'
  ): Promise<{ sent: number; failed: number }> {
    const devices = await this.getUserDeviceTokens(userId);
    if (devices.length === 0) return { sent: 0, failed: 0 };

    let sent = 0;
    let failed = 0;
    for (const d of devices) {
      const res = await this.sendToToken(d.token, title, body, data, channelId);
      if (res.ok) {
        sent += 1;
      } else {
        failed += 1;
        if (res.unregistered) {
          this.unregisterUserDeviceToken(userId, d.token).catch(() => {});
        }
      }
    }
    return { sent, failed };
  }
  /**
   * Kirim FCM Data-Only berprioritas tinggi (tanpa blok `notification`) agar Android
   * SELALU membangunkan AbsentaCallMessagingService meskipun aplikasi ditutup / layar mati.
   * Digunakan untuk Full-Screen Incoming Call & pembatalan dering panggilan (CALL_CANCELLED).
   */
  async sendDataOnlyToUser(
    userId: string,
    data: Record<string, string>,
    ttlMs = 45_000
  ): Promise<{ sent: number; failed: number }> {
    const ready = await this.ensureInitialized();
    if (!ready) return { sent: 0, failed: 0 };

    const devices = await this.getUserDeviceTokens(userId);
    if (devices.length === 0) return { sent: 0, failed: 0 };

    let sent = 0;
    let failed = 0;
    for (const d of devices) {
      const message: admin.messaging.Message = {
        token: d.token,
        data,
        android: {
          priority: 'high',
          ttl: ttlMs,
        },
      };
      try {
        await admin.messaging().send(message);
        sent += 1;
      } catch (err: any) {
        failed += 1;
        const code = String(err?.code || '');
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          this.unregisterUserDeviceToken(userId, d.token).catch(() => {});
        }
      }
    }
    return { sent, failed };
  }
}

export const fcmService = new FcmService();
