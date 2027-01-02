import { prisma } from '@/utils/prisma';
import { getRedisConnection } from '@/infra/redis/redisClient';
import { appLogger } from '@/utils/app-logger';
import {
  dashboardActionHubService,
  type UnifiedActionItem,
} from './dashboard-action-hub.service';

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
  source: 'SSOT_ACTION_HUB' | 'GLOBAL_QUEUE';
}

export interface GlobalActionDivisionSummary {
  roleKey: GlobalActionRoleKey;
  roleLabel: string;
  order: number;
  totalTasks: number;
  totalPendingCount: number;
  criticalCount: number;
  warningCount: number;
}

export interface GlobalActionHubResult {
  summary: {
    totalTasks: number;
    totalPendingItems: number;
    criticalCount: number;
    warningCount: number;
    infoCount: number;
    divisionsAffected: number;
    scannedUsersCount: number;
    completedCount?: number;
    isScanning?: boolean;
    generatedAt: string;
  };
  divisions: GlobalActionDivisionSummary[];
  tasks: GlobalActionTaskItem[];
}

interface GlobalCacheEntry {
  data: GlobalActionHubResult;
  expiresAt: number;
  staleAt: number;
}

const globalActionHubCache = new Map<string, GlobalCacheEntry>();
const inFlightScans = new Map<string, Promise<GlobalActionHubResult>>();
const activeRedisLockKeys = new Set<string>();
const GLOBAL_SOFT_TTL_MS = 10 * 60 * 1000; // 10 menit (setelah ini revalidate di background)
const GLOBAL_HARD_TTL_SEC = 24 * 60 * 60; // 24 jam snapshot Redis lintas worker PM2 (zero cold-start setiap pagi!)
const SCAN_LOCK_TTL_SEC = 120;
const SCAN_CONCURRENCY = 15;

const getRedisCacheKey = (tenantId: string) => `global_action_hub:v3:${tenantId}`;
const getRedisLockKey = (tenantId: string) => `global_action_hub:lock:v3:${tenantId}`;
const getRedisStaleKey = (tenantId: string) => `global_action_hub:stale:v3:${tenantId}`;

function isProcessAlive(pidRaw: string | null): boolean {
  if (!pidRaw) return false;
  const pid = Number(pidRaw);
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: any) {
    return err?.code === 'EPERM';
  }
}

// Pastikan lock Redis langsung dilepas saat pm2 reload / graceful shutdown agar tidak meninggalkan lock yatim 120 detik
let shutdownHookRegistered = false;
function registerLockShutdownHook(): void {
  if (shutdownHookRegistered) return;
  shutdownHookRegistered = true;
  const releaseActiveLocks = () => {
    if (activeRedisLockKeys.size === 0) return;
    const redis = getRedisConnection();
    if (!redis) return;
    const keys = Array.from(activeRedisLockKeys);
    activeRedisLockKeys.clear();
    redis.del(...keys).catch(() => null);
  };
  process.once('SIGINT', releaseActiveLocks);
  process.once('SIGTERM', releaseActiveLocks);
}

function isTaskCompletedItem(task: GlobalActionTaskItem): boolean {
  if (task.progress && task.progress.total > 0 && task.progress.percent >= 100) {
    return true;
  }
  const lbl = String(task.countLabel || '').trim().toLowerCase();
  return lbl === 'lengkap' || lbl === 'selesai' || lbl === 'tuntas' || lbl === '100%';
}

function projectByCompletion(data: GlobalActionHubResult, includeCompleted: boolean): GlobalActionHubResult {
  let completedCount = 0;
  const pendingTasks: GlobalActionTaskItem[] = [];
  for (const t of data.tasks) {
    if (isTaskCompletedItem(t)) completedCount += 1;
    else pendingTasks.push(t);
  }
  const selectedTasks = includeCompleted ? data.tasks : pendingTasks;
  const divisions = data.divisions.map((div) => {
    const items = selectedTasks.filter((t) => t.roleKey === div.roleKey);
    return {
      ...div,
      totalTasks: items.length,
      totalPendingCount: items.reduce((a, b) => a + b.count, 0),
      criticalCount: items.filter((i) => i.urgency === 'CRITICAL').length,
      warningCount: items.filter((i) => i.urgency === 'WARNING').length,
    };
  });
  return {
    summary: {
      ...data.summary,
      totalTasks: selectedTasks.length,
      totalPendingItems: selectedTasks.reduce((a, b) => a + b.count, 0),
      criticalCount: selectedTasks.filter((t) => t.urgency === 'CRITICAL').length,
      warningCount: selectedTasks.filter((t) => t.urgency === 'WARNING').length,
      infoCount: selectedTasks.filter((t) => t.urgency === 'INFO').length,
      divisionsAffected: divisions.filter((d) => d.totalTasks > 0).length,
      completedCount,
    },
    divisions,
    tasks: selectedTasks,
  };
}

export function clearGlobalActionHubCache(tenantId?: string): void {
  if (!tenantId) {
    globalActionHubCache.clear();
    return;
  }
  const entry = globalActionHubCache.get(tenantId);
  if (entry) {
    // Tandai stale agar permintaan berikutnya langsung mengembalikan snapshot lama sambil revalidate di background
    entry.staleAt = 0;
  }
  // Tandai stale lintas 4 worker PM2 via Redis (tanpa menghapus snapshot agar tidak cold-start kosong)
  const redis = getRedisConnection();
  if (redis) {
    redis.set(getRedisStaleKey(tenantId), '1', 'EX', GLOBAL_HARD_TTL_SEC).catch((err: any) => {
      appLogger.warn({ tenantId, err: err?.message }, '[GlobalActionHub] Redis stale mark failed');
    });
  }
}

const ROLE_LABEL_MAP: Record<string, { label: string; order: number }> = {
  KAPROG: { label: 'Kaprog / Jurusan', order: 1 },
  WALIKELAS: { label: 'Wali Kelas', order: 2 },
  GURU: { label: 'Guru Mapel', order: 3 },
  KURIKULUM: { label: 'Kurikulum', order: 4 },
  HUBIN: { label: 'Hubin / PKL', order: 5 },
  PEMBIMBING_PKL: { label: 'Pembimbing PKL', order: 6 },
  PENGUJI_PKL: { label: 'Penguji Sidang PKL', order: 7 },
  PENGAWAS_CBT: { label: 'Pengawas CBT', order: 8 },
  PIKET: { label: 'Guru Piket', order: 9 },
  UPACARA: { label: 'Petugas Upacara', order: 10 },
  TU: { label: 'Tata Usaha', order: 11 },
  SARPRAS: { label: 'Sarpras', order: 12 },
  PEMINJAM_SARPRAS: { label: 'Peminjam Sarpras', order: 13 },
  KESISWAAN: { label: 'Kesiswaan & Aspirasi', order: 14 },
  LAINNYA: { label: 'Tugas Lainnya', order: 99 },
};

function resolveRoleMeta(roleKey: string, fallbackLabel?: string, fallbackOrder?: number): { label: string; order: number } {
  const normalized = String(roleKey || 'LAINNYA').toUpperCase();
  if (ROLE_LABEL_MAP[normalized]) return ROLE_LABEL_MAP[normalized];
  const cleanLabel = (fallbackLabel || normalized).replace(/^Sebagai\s+/i, '').trim() || normalized;
  return { label: cleanLabel, order: fallbackOrder ?? 50 };
}

function mapActionUrgency(urgency?: string): GlobalActionUrgency {
  if (urgency === 'CRITICAL') return 'CRITICAL';
  if (urgency === 'TODAY') return 'WARNING';
  return 'INFO';
}

function sanitizePhoneForWa(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 9) return null;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return `62${digits}`;
}

function resolveTargetPath(item: UnifiedActionItem): string {
  const target = item.action?.target || '';
  if (target.startsWith('/')) return target;
  switch (item.roleGroup?.key || item.division) {
    case 'KAPROG':
      return '/dashboard?tab=kaprog';
    case 'WALIKELAS':
      return '/dashboard?tab=kesiswaan';
    case 'HUBIN':
    case 'PEMBIMBING_PKL':
    case 'PENGUJI_PKL':
      return '/dashboard?tab=hubin';
    case 'KURIKULUM':
      return '/dashboard?tab=kurikulum';
    case 'SARPRAS':
    case 'PEMINJAM_SARPRAS':
      return '/dashboard?tab=sarpras';
    case 'TU':
      return '/dashboard?tab=kepegawaian';
    case 'RAPAT':
      return '/dashboard?tab=rapat';
    case 'KESISWAAN':
      return '/dashboard?tab=kesiswaan';
    default:
      return '/dashboard?tab=kurikulum';
  }
}

export class DashboardGlobalActionHubService {
  async getGlobalActionHub(
    tenantId: string,
    forceRefresh = false,
    waitForScan = false,
    includeCompleted = false
  ): Promise<GlobalActionHubResult> {
    const now = Date.now();
    const redis = getRedisConnection();

    // 1. Cek in-memory cache atau Redis snapshot lintas worker PM2
    let snapshot: GlobalActionHubResult | null = null;
    let isStale = false;

    const memEntry = globalActionHubCache.get(tenantId);
    if (memEntry && memEntry.expiresAt > now) {
      snapshot = memEntry.data;
      isStale = memEntry.staleAt <= now;
    } else if (redis) {
      try {
        const raw = await redis.get(getRedisCacheKey(tenantId));
        if (raw) {
          const parsed = JSON.parse(raw) as GlobalActionHubResult;
          const ageMs = now - new Date(parsed.summary?.generatedAt || 0).getTime();
          snapshot = parsed;
          isStale = ageMs > GLOBAL_SOFT_TTL_MS;
          globalActionHubCache.set(tenantId, {
            data: parsed,
            staleAt: now + Math.max(0, GLOBAL_SOFT_TTL_MS - ageMs),
            expiresAt: now + GLOBAL_HARD_TTL_SEC * 1000,
          });
        }
      } catch (err: any) {
        appLogger.warn({ tenantId, err: err?.message }, '[GlobalActionHub] Redis snapshot read failed');
      }
    }

    // 2. Cek apakah worker ini atau worker lain sedang memindai, dan cek apakah snapshot ditandai stale lintas worker
    let isCurrentlyScanning = inFlightScans.has(tenantId);
    if (redis) {
      try {
        if (!isCurrentlyScanning) {
          const lockKey = getRedisLockKey(tenantId);
          const lockPid = await redis.get(lockKey);
          if (lockPid) {
            if (isProcessAlive(lockPid)) {
              isCurrentlyScanning = true;
            } else {
              // Orphaned lock dari worker PM2 lama yang sudah mati saat reload/deploy — bersihkan segera!
              appLogger.warn(
                { tenantId, deadPid: lockPid, currentPid: process.pid },
                '[GlobalActionHub] Clearing orphaned Redis scan lock from dead worker'
              );
              await redis.del(lockKey);
              isCurrentlyScanning = false;
            }
          }
        }
        if (!isStale && snapshot) {
          const markedStale = await redis.get(getRedisStaleKey(tenantId));
          if (markedStale) isStale = true;
        }
      } catch (err: any) {
        appLogger.warn({ tenantId, err: err?.message }, '[GlobalActionHub] Redis lock/stale check failed');
      }
    }

    // Helper untuk memicu pemindaian SSOT penuh (background atau await jika waitForScan)
    const triggerBackgroundScan = (): Promise<GlobalActionHubResult> => {
      const existing = inFlightScans.get(tenantId);
      if (existing) return existing;

      registerLockShutdownHook();
      const lockKey = getRedisLockKey(tenantId);

      const p = (async () => {
        let lockHeld = false;
        if (redis) {
          try {
            // Atomic lock NX agar tidak ada 2 worker PM2 memindai bersamaan
            let acquired = await redis.set(lockKey, String(process.pid), 'EX', SCAN_LOCK_TTL_SEC, 'NX');
            if (!acquired) {
              const holderPid = await redis.get(lockKey);
              if (holderPid && !isProcessAlive(holderPid)) {
                await redis.del(lockKey);
                acquired = await redis.set(lockKey, String(process.pid), 'EX', SCAN_LOCK_TTL_SEC, 'NX');
              }
            }
            if (!acquired && !waitForScan) {
              inFlightScans.delete(tenantId);
              return snapshot as GlobalActionHubResult;
            }
            if (acquired) {
              lockHeld = true;
              activeRedisLockKeys.add(lockKey);
            }
          } catch (err: any) {
            appLogger.warn({ tenantId, err: err?.message }, '[GlobalActionHub] Redis lock set failed');
          }
        }
        try {
          const fresh = await this.executeFullSsotScan(tenantId);
          const freshNow = Date.now();
          globalActionHubCache.set(tenantId, {
            data: fresh,
            staleAt: freshNow + GLOBAL_SOFT_TTL_MS,
            expiresAt: freshNow + GLOBAL_HARD_TTL_SEC * 1000,
          });
          if (redis) {
            try {
              await redis.set(getRedisCacheKey(tenantId), JSON.stringify(fresh), 'EX', GLOBAL_HARD_TTL_SEC);
              await redis.del(getRedisStaleKey(tenantId));
            } catch (err: any) {
              appLogger.warn({ tenantId, err: err?.message }, '[GlobalActionHub] Redis snapshot write failed');
            }
          }
          return fresh;
        } catch (err: any) {
          appLogger.error(
            { tenantId, err: err?.message, stack: err?.stack },
            '[GlobalActionHub] executeFullSsotScan failed'
          );
          throw err;
        } finally {
          inFlightScans.delete(tenantId);
          if (lockHeld) {
            activeRedisLockKeys.delete(lockKey);
            if (redis) {
              try {
                await redis.del(lockKey);
              } catch (err: any) {
                appLogger.warn({ tenantId, err: err?.message }, '[GlobalActionHub] Redis lock release failed');
              }
            }
          }
        }
      })();

      inFlightScans.set(tenantId, p);
      return p;
    };

    // Mode sinkron penuh (khusus script warmup / CLI)
    if (waitForScan) {
      const full = await triggerBackgroundScan();
      return projectByCompletion(full, includeCompleted);
    }

    // 3. Jika snapshot sudah ada: kembalikan INSTAN (<5ms), lalu revalidate di background jika stale/forceRefresh
    if (snapshot) {
      if ((forceRefresh || isStale) && !isCurrentlyScanning) {
        triggerBackgroundScan().catch(() => null);
        isCurrentlyScanning = true;
      }
      const projected = projectByCompletion(snapshot, includeCompleted);
      return {
        ...projected,
        summary: {
          ...projected.summary,
          isScanning: isCurrentlyScanning,
        },
      };
    }

    // 4. Cold start (belum pernah ada snapshot): picu scan penuh di background, kembalikan antrean global cepat (<100ms) + isScanning=true
    if (!isCurrentlyScanning) {
      triggerBackgroundScan().catch(() => null);
    }
    const quickTasks = await this.detectGlobalNonPersonalQueues(tenantId);
    const coreRoleKeys = ['KAPROG', 'WALIKELAS', 'GURU', 'KURIKULUM', 'HUBIN', 'TU', 'SARPRAS', 'KESISWAAN'];
    const divisions: GlobalActionDivisionSummary[] = coreRoleKeys.map((rk) => {
      const meta = resolveRoleMeta(rk);
      const items = quickTasks.filter((t) => t.roleKey === rk);
      return {
        roleKey: rk,
        roleLabel: meta.label,
        order: meta.order,
        totalTasks: items.length,
        totalPendingCount: items.reduce((a, b) => a + b.count, 0),
        criticalCount: items.filter((i) => i.urgency === 'CRITICAL').length,
        warningCount: items.filter((i) => i.urgency === 'WARNING').length,
      };
    });

    return {
      summary: {
        totalTasks: quickTasks.length,
        totalPendingItems: quickTasks.reduce((a, b) => a + b.count, 0),
        criticalCount: quickTasks.filter((t) => t.urgency === 'CRITICAL').length,
        warningCount: quickTasks.filter((t) => t.urgency === 'WARNING').length,
        infoCount: quickTasks.filter((t) => t.urgency === 'INFO').length,
        divisionsAffected: divisions.filter((d) => d.totalTasks > 0).length,
        scannedUsersCount: 0,
        isScanning: true,
        generatedAt: new Date().toISOString(),
      },
      divisions,
      tasks: quickTasks,
    };
  }

  private async executeFullSsotScan(tenantId: string): Promise<GlobalActionHubResult> {
    // 1. Ambil semua akun PTK & pejabat struktural aktif (non-SISWA, non-ORTU)
    const staffUsers = await prisma.user.findMany({
      where: {
        tenant_id: tenantId,
        status: 'ACTIVE',
        Role: {
          name: { notIn: ['SISWA', 'ORTU', 'ORANG_TUA', 'PARENT', 'SUPERADMIN'] },
        },
      },
      select: {
        id: true,
        full_name: true,
        no_hp: true,
        Guru: {
          select: {
            id: true,
            nama_guru: true,
            no_hp: true,
            foto: true,
          },
        },
      },
    });

    // 2. Jalankan TRUE SSOT fan-out ke dashboardActionHubService.getMyActionHub secara batch paralel
    //    + jalankan detektor antrean global non-personal (Surat TU, Sarpras, Saran, Izin, Perangkat Pending) secara paralel
    const [ssotTasks, globalQueueTasks] = await Promise.all([
      this.scanAllUsersViaSsotActionHub(tenantId, staffUsers),
      this.detectGlobalNonPersonalQueues(tenantId),
    ]);

    const allTasks: GlobalActionTaskItem[] = [...ssotTasks, ...globalQueueTasks];

    // 3. Urutkan: CRITICAL > WARNING > INFO, lalu urutan role, lalu count terbesar
    const urgencyRank: Record<GlobalActionUrgency, number> = {
      CRITICAL: 1,
      WARNING: 2,
      INFO: 3,
    };
    allTasks.sort((a, b) => {
      const uDiff = urgencyRank[a.urgency] - urgencyRank[b.urgency];
      if (uDiff !== 0) return uDiff;
      const aOrder = resolveRoleMeta(a.roleKey, a.roleLabel).order;
      const bOrder = resolveRoleMeta(b.roleKey, b.roleLabel).order;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return b.count - a.count;
    });

    // 4. Bangun ringkasan divisi secara DINAMIS (otomatis mencakup role baru apa pun dari Action Hub!)
    const divisionMap = new Map<string, GlobalActionDivisionSummary>();
    // Seed divisi inti agar selalu muncul meski 0 (menunjukkan status "✓ beres")
    const coreRoleKeys = ['KAPROG', 'WALIKELAS', 'GURU', 'KURIKULUM', 'HUBIN', 'TU', 'SARPRAS', 'KESISWAAN'];
    for (const rk of coreRoleKeys) {
      const meta = resolveRoleMeta(rk);
      divisionMap.set(rk, {
        roleKey: rk,
        roleLabel: meta.label,
        order: meta.order,
        totalTasks: 0,
        totalPendingCount: 0,
        criticalCount: 0,
        warningCount: 0,
      });
    }

    for (const task of allTasks) {
      if (!divisionMap.has(task.roleKey)) {
        const meta = resolveRoleMeta(task.roleKey, task.roleLabel);
        divisionMap.set(task.roleKey, {
          roleKey: task.roleKey,
          roleLabel: meta.label,
          order: meta.order,
          totalTasks: 0,
          totalPendingCount: 0,
          criticalCount: 0,
          warningCount: 0,
        });
      }
      const div = divisionMap.get(task.roleKey)!;
      div.totalTasks += 1;
      div.totalPendingCount += task.count;
      if (task.urgency === 'CRITICAL') div.criticalCount += 1;
      if (task.urgency === 'WARNING') div.warningCount += 1;
    }

    const divisions = Array.from(divisionMap.values()).sort((a, b) => a.order - b.order);

    return {
      summary: {
        totalTasks: allTasks.length,
        totalPendingItems: allTasks.reduce((acc, t) => acc + t.count, 0),
        criticalCount: allTasks.filter((t) => t.urgency === 'CRITICAL').length,
        warningCount: allTasks.filter((t) => t.urgency === 'WARNING').length,
        infoCount: allTasks.filter((t) => t.urgency === 'INFO').length,
        divisionsAffected: divisions.filter((d) => d.totalTasks > 0).length,
        scannedUsersCount: staffUsers.length,
        generatedAt: new Date().toISOString(),
      },
      divisions,
      tasks: allTasks,
    };
  }

  /**
   * TRUE SSOT FAN-OUT:
   * Memanggil langsung `dashboardActionHubService.getMyActionHub(tenantId, user.id)`
   * dengan concurrency terbatas (10 paralel) + deduplikasi cerdas per (roleKey, task.id).
   */
  private async scanAllUsersViaSsotActionHub(
    tenantId: string,
    users: Array<{ id: string; full_name: string; no_hp: string | null; Guru: { id: string; nama_guru: string; no_hp: string | null; foto: string | null } | null }>
  ): Promise<GlobalActionTaskItem[]> {
    const dedupMap = new Map<
      string,
      {
        item: UnifiedActionItem;
        roleKey: string;
        roleLabel: string;
        pics: Array<{ name: string; phone: string | null; foto: string | null; userId: string }>;
      }
    >();

    for (let i = 0; i < users.length; i += SCAN_CONCURRENCY) {
      const batch = users.slice(i, i + SCAN_CONCURRENCY);
      const batchResults = await Promise.allSettled(
        batch.map(async (u) => {
          const res = await dashboardActionHubService.getMyActionHub(tenantId, u.id);
          return { user: u, actions: res?.actions || [] };
        })
      );

      for (const r of batchResults) {
        if (r.status !== 'fulfilled') continue;
        const { user, actions } = r.value;
        const picName = user.Guru?.nama_guru || user.full_name || 'PTK';
        const picPhone = sanitizePhoneForWa(user.Guru?.no_hp || user.no_hp);
        const picFoto = user.Guru?.foto || null;

        for (const action of actions) {
          const roleKey = String(action.roleGroup?.key || action.division || 'LAINNYA').toUpperCase();
          const meta = resolveRoleMeta(roleKey, action.roleGroup?.label, action.roleGroup?.order);
          // Deduplikasi: jika task.id identik muncul di banyak user (misal tugas tim Kurikulum / Hubin), gabungkan PIC-nya
          const dedupKey = `${roleKey}::${action.id}`;
          const existing = dedupMap.get(dedupKey);
          if (existing) {
            if (!existing.pics.some((p) => p.userId === user.id)) {
              existing.pics.push({ name: picName, phone: picPhone, foto: picFoto, userId: user.id });
            }
          } else {
            dedupMap.set(dedupKey, {
              item: action,
              roleKey,
              roleLabel: meta.label,
              pics: [{ name: picName, phone: picPhone, foto: picFoto, userId: user.id }],
            });
          }
        }
      }
    }

    const result: GlobalActionTaskItem[] = [];
    for (const [dedupKey, entry] of dedupMap.entries()) {
      const { item, roleKey, roleLabel, pics } = entry;
      const primaryPic = pics[0];
      const extraCount = pics.length > 1 ? pics.length - 1 : 0;
      const pendingCount =
        item.progress && item.progress.total > item.progress.current
          ? item.progress.total - item.progress.current
          : 1;

      result.push({
        id: `ssot_${dedupKey}`,
        roleKey,
        roleLabel,
        urgency: mapActionUrgency(item.urgency),
        title: item.title,
        subtitle: item.subtitle,
        count: pendingCount,
        countLabel: item.badgeText || `${pendingCount} Tugas`,
        pic: primaryPic
          ? {
              name: primaryPic.name,
              unit: roleLabel,
              phone: primaryPic.phone,
              foto: primaryPic.foto,
              userId: primaryPic.userId,
              extraCount,
            }
          : null,
        progress: item.progress,
        targetPath: resolveTargetPath(item),
        actionLabel: item.action?.label || 'Buka Modul',
        source: 'SSOT_ACTION_HUB',
      });
    }

    return result;
  }

  /**
   * Antrean operasional lintas unit yang belum memiliki detektor personal di getMyActionHub:
   * - Kurikulum: Perangkat Ajar PENDING/SUBMITTED, Izin Guru PENDING
   * - Wali Kelas: Permohonan Izin Siswa PENDING, Rombel aktif tanpa Wali Kelas
   * - TU: Surat Masuk BARU / DISPOSISI / PROSES
   * - Sarpras: Peminjaman PENDING / OVERDUE, Perbaikan PROSES
   * - Kesiswaan: Kotak Saran BARU
   */
  private async detectGlobalNonPersonalQueues(tenantId: string): Promise<GlobalActionTaskItem[]> {
    const tasks: GlobalActionTaskItem[] = [];
    const now = new Date();

    const results = await Promise.allSettled([
      // 1. Kurikulum: Perangkat Ajar menunggu verifikasi & Izin Guru Pending
      Promise.all([
        prisma.perangkatAjar.count({ where: { tenant_id: tenantId, status: { in: ['PENDING', 'SUBMITTED'] } } }),
        prisma.permohonanIzinGuru.count({ where: { tenant_id: tenantId, status: 'PENDING' } }),
      ]).then(([pendingPerangkat, pendingIzinGuru]) => {
        const items: GlobalActionTaskItem[] = [];
        if (pendingIzinGuru > 0) {
          items.push({
            id: 'queue_kurikulum_izin_guru',
            roleKey: 'KURIKULUM',
            roleLabel: ROLE_LABEL_MAP.KURIKULUM.label,
            urgency: 'CRITICAL',
            title: 'Permohonan Izin Guru & Penugasan Inval',
            subtitle: `${pendingIzinGuru} pengajuan izin/cuti guru menunggu persetujuan dan penetapan guru pengganti (Inval).`,
            count: pendingIzinGuru,
            countLabel: `${pendingIzinGuru} Pengajuan`,
            pic: { name: 'Wakasek Kurikulum / Piket', unit: 'Manajemen KBM' },
            targetPath: '/dashboard?tab=kurikulum',
            actionLabel: 'Proses Izin',
            source: 'GLOBAL_QUEUE',
          });
        }
        if (pendingPerangkat > 0) {
          items.push({
            id: 'queue_kurikulum_perangkat_pending',
            roleKey: 'KURIKULUM',
            roleLabel: ROLE_LABEL_MAP.KURIKULUM.label,
            urgency: 'WARNING',
            title: 'Perangkat Ajar Menunggu Verifikasi',
            subtitle: `${pendingPerangkat} dokumen perangkat ajar guru menunggu pemeriksaan dan validasi Tim Kurikulum.`,
            count: pendingPerangkat,
            countLabel: `${pendingPerangkat} Dokumen`,
            pic: { name: 'Tim Kurikulum', unit: 'Supervisi & Perangkat' },
            targetPath: '/dashboard?tab=kurikulum',
            actionLabel: 'Verifikasi',
            source: 'GLOBAL_QUEUE',
          });
        }
        return items;
      }),

      // 2. Wali Kelas: Permohonan Izin Siswa PENDING & Rombel tanpa Wali Kelas
      Promise.all([
        prisma.permohonanIzinSiswa.count({ where: { tenant_id: tenantId, status: 'PENDING' } }),
        prisma.kelas.findMany({ where: { tenant_id: tenantId, is_active: true }, select: { id: true, nama_kelas: true } }),
        prisma.organizationalAssignment.findMany({
          where: {
            tenant_id: tenantId,
            is_active: true,
            kelas_id: { not: null },
            Position: { code: { in: ['WALIKELAS', 'WALI_KELAS'] } },
          },
          select: { kelas_id: true },
        }),
      ]).then(([pendingIzinSiswa, activeClasses, walasAssigns]) => {
        const items: GlobalActionTaskItem[] = [];
        if (pendingIzinSiswa > 0) {
          items.push({
            id: 'queue_walas_izin_siswa',
            roleKey: 'WALIKELAS',
            roleLabel: ROLE_LABEL_MAP.WALIKELAS.label,
            urgency: 'CRITICAL',
            title: 'Permohonan Izin Siswa Menunggu Persetujuan',
            subtitle: `${pendingIzinSiswa} pengajuan izin/sakit siswa belum diproses oleh Wali Kelas.`,
            count: pendingIzinSiswa,
            countLabel: `${pendingIzinSiswa} Izin`,
            pic: { name: 'Wali Kelas Terkait', unit: 'Persetujuan Izin' },
            targetPath: '/dashboard?tab=kesiswaan',
            actionLabel: 'Cek Izin',
            source: 'GLOBAL_QUEUE',
          });
        }
        const assignedSet = new Set(walasAssigns.map((w) => w.kelas_id).filter(Boolean));
        const unassigned = activeClasses.filter((c) => !assignedSet.has(c.id));
        if (unassigned.length > 0) {
          const sample = unassigned.slice(0, 4).map((c) => c.nama_kelas).join(', ');
          items.push({
            id: 'queue_walas_unassigned_classes',
            roleKey: 'WALIKELAS',
            roleLabel: ROLE_LABEL_MAP.WALIKELAS.label,
            urgency: 'CRITICAL',
            title: 'Rombel Aktif Belum Memiliki Wali Kelas',
            subtitle: `${unassigned.length} kelas (${sample}${unassigned.length > 4 ? ', dll.' : ''}) belum ditetapkan Wali Kelasnya.`,
            count: unassigned.length,
            countLabel: `${unassigned.length} Kelas`,
            pic: { name: 'Admin / Kurikulum', unit: 'Pemetaan Rombel' },
            targetPath: '/dashboard?tab=admin&subtab=kelas',
            actionLabel: 'Atur Kelas',
            source: 'GLOBAL_QUEUE',
          });
        }
        return items;
      }),

      // 3. Tata Usaha: Surat Masuk BARU & PROSES
      Promise.all([
        prisma.suratMasuk.count({ where: { tenant_id: tenantId, status: 'BARU' } }),
        prisma.suratMasuk.count({ where: { tenant_id: tenantId, status: { in: ['DISPOSISI', 'PROSES'] } } }),
      ]).then(([suratBaru, suratProses]) => {
        const items: GlobalActionTaskItem[] = [];
        if (suratBaru > 0) {
          items.push({
            id: 'queue_tu_surat_baru',
            roleKey: 'TU',
            roleLabel: ROLE_LABEL_MAP.TU.label,
            urgency: 'WARNING',
            title: 'Surat Masuk Belum Didisposisi',
            subtitle: `${suratBaru} surat masuk baru menunggu pencatatan disposisi Tata Usaha & Kepala Sekolah.`,
            count: suratBaru,
            countLabel: `${suratBaru} Surat`,
            pic: { name: 'Staf Persuratan TU', unit: 'Tata Usaha' },
            targetPath: '/dashboard?tab=kepegawaian',
            actionLabel: 'Buka Persuratan',
            source: 'GLOBAL_QUEUE',
          });
        }
        if (suratProses > 0) {
          items.push({
            id: 'queue_tu_surat_proses',
            roleKey: 'TU',
            roleLabel: ROLE_LABEL_MAP.TU.label,
            urgency: 'INFO',
            title: 'Surat Masuk Dalam Tindak Lanjut',
            subtitle: `${suratProses} surat masuk sedang berstatus disposisi/proses dan belum ditandai selesai.`,
            count: suratProses,
            countLabel: `${suratProses} Surat`,
            pic: { name: 'Unit Tata Usaha', unit: 'Tata Usaha' },
            targetPath: '/dashboard?tab=kepegawaian',
            actionLabel: 'Pantau Surat',
            source: 'GLOBAL_QUEUE',
          });
        }
        return items;
      }),

      // 4. Sarpras: Loan PENDING / OVERDUE & Repair PROSES
      Promise.all([
        prisma.sarprasLoan.count({ where: { tenant_id: tenantId, status: 'PENDING' } }),
        prisma.sarprasLoan.count({
          where: {
            tenant_id: tenantId,
            OR: [
              { status: 'OVERDUE' },
              { status: { in: ['APPROVED', 'ACTIVE'] }, tanggal_kembali_plan: { lt: now } },
            ],
          },
        }),
        prisma.sarprasAssetRepair.count({ where: { tenant_id: tenantId, status: 'PROSES' } }),
      ]).then(([pendingLoans, overdueLoans, activeRepairs]) => {
        const items: GlobalActionTaskItem[] = [];
        if (overdueLoans > 0) {
          items.push({
            id: 'queue_sarpras_loan_overdue',
            roleKey: 'SARPRAS',
            roleLabel: ROLE_LABEL_MAP.SARPRAS.label,
            urgency: 'CRITICAL',
            title: 'Peminjaman Aset Melewati Batas Kembali',
            subtitle: `${overdueLoans} transaksi peminjaman barang/aset sekolah sudah melewati tenggat pengembalian.`,
            count: overdueLoans,
            countLabel: `${overdueLoans} Aset`,
            pic: { name: 'Wakasek / Staf Sarpras', unit: 'Peminjaman Aset' },
            targetPath: '/dashboard?tab=sarpras',
            actionLabel: 'Tindak Lanjuti',
            source: 'GLOBAL_QUEUE',
          });
        }
        if (pendingLoans > 0) {
          items.push({
            id: 'queue_sarpras_loan_pending',
            roleKey: 'SARPRAS',
            roleLabel: ROLE_LABEL_MAP.SARPRAS.label,
            urgency: 'WARNING',
            title: 'Permohonan Peminjaman Aset Pending',
            subtitle: `${pendingLoans} pengajuan peminjaman sarana/prasarana menunggu persetujuan Sarpras.`,
            count: pendingLoans,
            countLabel: `${pendingLoans} Pengajuan`,
            pic: { name: 'Tim Sarpras / Toolman', unit: 'Sarpras' },
            targetPath: '/dashboard?tab=sarpras',
            actionLabel: 'Setujui',
            source: 'GLOBAL_QUEUE',
          });
        }
        if (activeRepairs > 0) {
          items.push({
            id: 'queue_sarpras_repairs',
            roleKey: 'SARPRAS',
            roleLabel: ROLE_LABEL_MAP.SARPRAS.label,
            urgency: 'INFO',
            title: 'Perbaikan Aset Sedang Berjalan',
            subtitle: `${activeRepairs} tiket perbaikan fasilitas/inventaris masih berstatus PROSES.`,
            count: activeRepairs,
            countLabel: `${activeRepairs} Tiket`,
            pic: { name: 'Tim Sarpras', unit: 'Pemeliharaan' },
            targetPath: '/dashboard?tab=sarpras',
            actionLabel: 'Cek Perbaikan',
            source: 'GLOBAL_QUEUE',
          });
        }
        return items;
      }),

      // 5. Kesiswaan & Aspirasi: Kotak Saran BARU
      prisma.saranMasuk.count({ where: { tenant_id: tenantId, status: 'BARU' } }).then((newSaranCount) => {
        if (newSaranCount <= 0) return [];
        return [
          {
            id: 'queue_kesiswaan_saran_baru',
            roleKey: 'KESISWAAN',
            roleLabel: ROLE_LABEL_MAP.KESISWAAN.label,
            urgency: 'WARNING' as GlobalActionUrgency,
            title: 'Kotak Saran & Aspirasi Baru Belum Ditelaah',
            subtitle: `${newSaranCount} masukan/laporan baru dari warga sekolah menunggu telaah & tanggapan.`,
            count: newSaranCount,
            countLabel: `${newSaranCount} Tiket`,
            pic: { name: 'Tim Manajemen / Kesiswaan', unit: 'Kotak Saran' },
            targetPath: '/dashboard?tab=informasi_umum&subtab=kotak_saran',
            actionLabel: 'Buka Saran',
            source: 'GLOBAL_QUEUE' as const,
          },
        ];
      }),
    ]);

    for (const r of results) {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        tasks.push(...r.value);
      }
    }

    return tasks;
  }
}

export const dashboardGlobalActionHubService = new DashboardGlobalActionHubService();
