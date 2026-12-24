import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';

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

const ACTIVE_LOCKOUT_TTL_SECONDS = 20 * 60; // 20 menit (sedikit lebih panjang dari lockout 15m)
const MAX_LOCKOUTS_STORED = 100;

function getLockoutIndexKey(tenantId: string): string {
  return `security:active_lockouts:${tenantId}`;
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

    // 2. Historical security logs (tenant-scoped strictly)
    const securityActions = ['LOGIN_FAILED', 'LOGIN_LOCKED', 'LOGIN_UNLOCKED_BY_ADMIN', 'LOGIN_ERROR'];
    const [failed24h, locked24h, failed7d, recentRaw] = await Promise.all([
      prisma.activityLog.count({
        where: { tenant_id: tenantId, action: 'LOGIN_FAILED', created_at: { gte: since24h } },
      }),
      prisma.activityLog.count({
        where: { tenant_id: tenantId, action: 'LOGIN_LOCKED', created_at: { gte: since24h } },
      }),
      prisma.activityLog.count({
        where: { tenant_id: tenantId, action: { in: ['LOGIN_FAILED', 'LOGIN_LOCKED'] }, created_at: { gte: since7d } },
      }),
      prisma.activityLog.findMany({
        where: { tenant_id: tenantId, action: { in: securityActions } },
        orderBy: { created_at: 'desc' },
        take: 60,
        include: {
          User: { select: { id: true, full_name: true, email: true } },
        },
      }),
    ]);

    const ipSet = new Set<string>();
    for (const l of activeLockouts) {
      if (l.ipAddress && l.ipAddress !== 'unknown') ipSet.add(l.ipAddress);
    }

    const recentEvents = recentRaw.map((row: any) => {
      let meta: Record<string, any> = {};
      try {
        meta = row.metadata ? (typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata) : {};
      } catch {}

      const ip = String(meta.ip || meta.request_ip || '-');
      if (ip !== '-' && ip !== 'unknown') ipSet.add(ip);

      const identifier = String(meta.email || meta.masked_identifier || row.User?.email || '-');
      return {
        id: row.id,
        action: row.action,
        createdAt: row.created_at,
        ipAddress: ip,
        identifier,
        domain: String(meta.domain || '-'),
        reason: String(meta.reason || (row.action === 'LOGIN_LOCKED' ? 'BRUTE_FORCE_LOCKOUT_15M' : row.action)),
        attempts: meta.attempts ? Number(meta.attempts) : undefined,
        actorName: row.User?.full_name || null,
      };
    });

    return {
      summary: {
        activeLockoutsCount: activeLockouts.length,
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
      },
      activeLockouts,
      recentEvents,
    };
  },
};
