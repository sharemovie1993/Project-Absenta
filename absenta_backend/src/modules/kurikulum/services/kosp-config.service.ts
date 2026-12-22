import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';

const KOSP_CACHE_TTL = 300; // 5 menit

export class KospConfigService {
  static async invalidateKospCache(tenantId: string, tahunPelajaranId?: string): Promise<void> {
    try {
      await Promise.all([
        tahunPelajaranId
          ? cacheService.delete(`kosp:${tenantId}:${tahunPelajaranId}`)
          : cacheService.deletePattern(`kosp:${tenantId}:*`),
        cacheService.deletePattern(`pkks:${tenantId}:*`),
      ]);
    } catch {
      // Abaikan kegagalan invalidasi cache
    }
  }

  /**
   * Mengambil konfigurasi KOSP untuk tenant & tahun pelajaran tertentu
   */
  static async getByTahun(tenantId: string, tahunPelajaranId: string) {
    const cacheKey = `kosp:${tenantId}:${tahunPelajaranId}`;
    try {
      const cached = await cacheService.get<any>(cacheKey);
      if (cached !== null && cached !== undefined) return cached;
    } catch {
      // Lanjutkan ke query database
    }

    const result = await prisma.kospConfig.findUnique({
      where: {
        tenant_id_tahun_pelajaran_id: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tahunPelajaranId,
        },
      },
    });

    if (result) {
      try {
        await cacheService.set(cacheKey, result, KOSP_CACHE_TTL);
      } catch {
        // Abaikan kegagalan penulisan cache
      }
    }
    return result;
  }

  /**
   * Menyimpan / memperbarui (upsert) konfigurasi KOSP per tahun pelajaran
   */
  static async upsert(tenantId: string, data: {
    tahun_pelajaran_id: string;
    visi?: string;
    misi?: string;
    karakteristik?: string;
    halaman_html?: string;
    config?: string;
  }) {
    const { tahun_pelajaran_id, visi, misi, karakteristik, halaman_html, config } = data;

    const saved = await prisma.kospConfig.upsert({
      where: {
        tenant_id_tahun_pelajaran_id: {
          tenant_id: tenantId,
          tahun_pelajaran_id,
        },
      },
      create: {
        tenant_id: tenantId,
        tahun_pelajaran_id,
        visi,
        misi,
        karakteristik,
        halaman_html,
        config,
      },
      update: {
        visi,
        misi,
        karakteristik,
        halaman_html,
        config,
        updated_at: new Date(),
      },
    });

    await this.invalidateKospCache(tenantId, tahun_pelajaran_id);
    return saved;
  }
}
