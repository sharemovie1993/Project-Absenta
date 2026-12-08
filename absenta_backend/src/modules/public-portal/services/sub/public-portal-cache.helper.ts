import { cacheService } from '@/utils/cache.service';

export const PUBLIC_CACHE_TTL = 900; // 15 menit

export async function getPublicCache<T>(key: string): Promise<T | null> {
  try {
    return await cacheService.get<T>(key);
  } catch {
    return null;
  }
}

export async function setPublicCache(
  key: string,
  value: unknown,
  ttlSeconds = PUBLIC_CACHE_TTL
): Promise<void> {
  try {
    await cacheService.set(key, value, ttlSeconds);
  } catch {
    // Abaikan kegagalan cache agar halaman publik tetap tersedia
  }
}

/**
 * Menghapus seluruh cache portal publik milik satu tenant menggunakan SCAN (non-blocking),
 * termasuk cache statistik "Sekolah dalam Angka".
 */
export async function invalidatePublicTenantCache(tenantId: string): Promise<void> {
  try {
    await cacheService.deletePattern(`pub:*:${tenantId}*`);
  } catch {
    // Abaikan kegagalan invalidasi cache
  }
}
