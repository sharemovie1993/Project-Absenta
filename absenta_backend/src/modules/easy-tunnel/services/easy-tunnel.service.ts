import { prisma } from '../../../utils/prisma';
import { WireguardManager } from '../../../services/wireguardManager';
import {
  validateLicenseKey,
  requestTunnelConfig,
  releaseLicense,
  updateLicensePort,
  setLicenseCustomDomain,
  removeLicenseCustomDomain
} from '../../../services/licenseClient';
import os from 'os';
import dns from 'dns/promises';
import { getDeployScenario } from '@/utils/deployScenario';

const PLATFORM_DOMAIN = process.env.EASY_TUNNEL_BASE_DOMAIN || 'absenta.id';
const VALID_CNAME_TARGETS = [
  `app.${PLATFORM_DOMAIN}`,
  PLATFORM_DOMAIN,
  `www.${PLATFORM_DOMAIN}`
];

async function verifyCname(customDomain: string): Promise<boolean> {
  try {
    const addresses = await dns.resolveCname(customDomain);
    const resolved = addresses.map((a: string) => a.toLowerCase().replace(/\.$/, ''));
    return resolved.some((addr: string) =>
      VALID_CNAME_TARGETS.some(target => addr === target || addr.endsWith(`.${PLATFORM_DOMAIN}`))
    );
  } catch {
    try {
      const aRecords = await dns.resolve4(customDomain);
      const platformIps = await dns.resolve4(`app.${PLATFORM_DOMAIN}`).catch(() => [] as string[]);
      return aRecords.some((ip: string) => platformIps.includes(ip));
    } catch {
      return false;
    }
  }
}


export class EasyTunnelService {
  /**
   * Sinkronisasi status/port terowongan dari server lisensi secara periodik/diam-diam
   */
  static async syncTunnelPort(tunnel: any): Promise<any> {
    if (!tunnel.license_key) return tunnel;

    // Auto-heal: Bila license_key tunnel saat ini tidak valid/kedaluwarsa, selaraskan otomatis
    // ke lisensi milik langganan aktif tenant (Easy Tunnel / Paket Lengkap).
    // Kandidat WAJIB terverifikasi sah & belum kedaluwarsa di server lisensi sebelum dipakai,
    // agar tunnel tidak tersangkut pada license_key yang tidak terdaftar (mis. hasil 404),
    // dan tidak pernah menimpa lisensi yang sudah valid dengan kunci yang belum tentu sah.
    if (tunnel.slug) {
      try {
        let currentValid = false;
        try {
          const current = await validateLicenseKey(tunnel.license_key);
          currentValid = Boolean(current) && !current.expired;
        } catch {
          currentValid = false;
        }

        if (!currentValid) {
          const tenant = await prisma.tenant.findFirst({
            where: { subdomain: { equals: tunnel.slug, mode: 'insensitive' } },
            include: {
              subscriptions: {
                where: { status: 'ACTIVE' }
              }
            }
          });
          const candidates: string[] = (tenant?.subscriptions || [])
            .filter((s: any) => {
              const code = (s.service_code || '').toUpperCase();
              const plan = (s.plan_id || '').toUpperCase();
              return code === 'EASY' || plan.includes('EASY_TUNNEL') ||
                code === 'PAKET_LENGKAP' || plan.includes('LENGKAP');
            })
            .map((s: any) => (s.pricing_meta as any)?.license_key)
            .filter((k: any): k is string => typeof k === 'string' && k.length > 0 && k !== tunnel.license_key);

          for (const candidateKey of candidates) {
            try {
              const info = await validateLicenseKey(candidateKey);
              if (info && !info.expired) {
                console.log(`[EasyTunnel-Sync] Memulihkan lisensi tunnel "${tunnel.slug}" ke lisensi langganan aktif: ${candidateKey}`);
                await prisma.easyTunnel.update({
                  where: { id: tunnel.id },
                  data: { license_key: candidateKey }
                });
                tunnel.license_key = candidateKey;
                break;
              }
            } catch {
              // Kandidat tidak valid di server lisensi → lanjut ke kandidat berikutnya
            }
          }
        }
      } catch (autoHealErr: any) {
        console.warn('[EasyTunnel-Sync] Auto-heal check failed:', autoHealErr.message);
      }
    }

    try {
      const remoteInfo = await validateLicenseKey(tunnel.license_key);

      // 1. Update tanggal kedaluwarsa jika berbeda
      if (remoteInfo.expires_at) {
        const remoteExpiryDate = new Date(remoteInfo.expires_at);
        const shouldReactivate = !remoteInfo.expired && (tunnel.status === 'expired' || tunnel.status === 'inactive');

        await prisma.easyTunnel.update({
          where: { id: tunnel.id },
          data: {
            expires_at: remoteExpiryDate,
            ...(shouldReactivate ? { status: 'active' } : {}),
            last_synced_at: new Date()
          }
        });
        tunnel.expires_at = remoteExpiryDate;
        if (shouldReactivate) tunnel.status = 'active';
      }

      // 1.5. Penanganan Status Parkir Cloud VPS (2-Tier Migration Support)
      if (remoteInfo.entitlement_status === 'PARKED_CLOUD') {
        if (tunnel.status !== 'parked') {
          console.log(`[EasyTunnel-Sync] Tunnel "${tunnel.app_name}" (${tunnel.slug}) dialihkan ke status PARKED_CLOUD.`);
          try { await WireguardManager.stopTunnel(tunnel.slug); } catch {}
          return await prisma.easyTunnel.update({
            where: { id: tunnel.id },
            data: { status: 'parked', last_synced_at: new Date() }
          });
        }
        return tunnel;
      } else if (remoteInfo.entitlement_status === 'ACTIVE' && tunnel.status === 'parked') {
        console.log(`[EasyTunnel-Sync] Tunnel "${tunnel.app_name}" (${tunnel.slug}) diaktifkan kembali dari status PARKED_CLOUD.`);
        return await prisma.easyTunnel.update({
          where: { id: tunnel.id },
          data: { status: 'active', last_synced_at: new Date() }
        });
      }

      // 2. Deteksi status kedaluwarsa dari server lisensi
      if (remoteInfo.expired) {
        console.warn(`[EasyTunnel-Sync] Tunnel "${tunnel.app_name}" (${tunnel.slug}) terdeteksi kedaluwarsa. Otomatis mematikan interface & mematikan systemd service...`);
        try { await WireguardManager.stopTunnel(tunnel.slug); } catch {}
        return await prisma.easyTunnel.update({
          where: { id: tunnel.id },
          data: { status: 'expired' }
        });
      }

      // 3. Update port lokal jika diubah di server lisensi
      const remotePort = remoteInfo.local_port;
      if (remotePort && remotePort !== tunnel.local_port) {
        console.log(`[EasyTunnel-Sync] Mengubah port lokal ${tunnel.local_port} -> ${remotePort}`);
        return await prisma.easyTunnel.update({
          where: { id: tunnel.id },
          data: { local_port: remotePort }
        });
      }
    } catch (e: any) {
      const msg = (e.message || '').toLowerCase();
      const isExpired =
        msg.includes('kedaluwarsa') || msg.includes('expired') ||
        msg.includes('tidak ditemukan') || msg.includes('not found') ||
        msg.includes('tidak valid') || msg.includes('invalid');

      if (isExpired) {
        console.warn(`[EasyTunnel-Sync] Tunnel "${tunnel.app_name}" (${tunnel.slug}) tidak valid/terhapus di server lisensi. Otomatis mematikan interface...`);
        try { await WireguardManager.stopTunnel(tunnel.slug); } catch {}
        return await prisma.easyTunnel.update({
          where: { id: tunnel.id },
          data: { status: 'expired' }
        });
      }
      console.warn(`[EasyTunnel-Sync] Gagal sinkronisasi terowongan "${tunnel.app_name}":`, e.message);
    }

    return tunnel;
  }

  static async verifyTunnelTenant(tunnelSlug: string, tenantId?: string): Promise<void> {
    if (!tenantId) return; // Skip if no tenant (e.g. global admin)
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { subdomain: true }
    });
    if (!tenant) return;
    const tenantSubdomain = (tenant.subdomain || '').trim().toLowerCase();
    const targetSlug = (tunnelSlug || '').trim().toLowerCase();
    if (tenantSubdomain && targetSlug !== tenantSubdomain) {
      const deployScenario = getDeployScenario();
      if (deployScenario === 'saas-local') {
        const matchingTenant = await prisma.tenant.findFirst({
          where: { subdomain: { equals: targetSlug, mode: 'insensitive' } }
        });
        if (matchingTenant) return;
      }
      throw new Error('Akses ditolak. Terowongan ini bukan milik institusi Anda.');
    }
  }

  static async getTunnelsForTenant(tenantId?: string): Promise<any[]> {
    let tenantSubdomain: string | undefined;

    if (tenantId) {
      const tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { subdomain: true }
      });
      if (tenant) {
        tenantSubdomain = tenant.subdomain || undefined;
      }
    }

    return this.getAllTunnels(tenantSubdomain);
  }

  static async getAllTunnels(subdomain?: string): Promise<any[]> {
    const tunnels = await prisma.easyTunnel.findMany({
      where: subdomain ? { slug: subdomain } : {},
      orderBy: { created_at: 'desc' }
    });

    const enriched = await Promise.all(
      tunnels.map(async (t) => {
        const synced = await this.syncTunnelPort(t);
        const wgStatus = synced.slug
          ? WireguardManager.getStatus(synced.slug)
          : { status: 'not_configured' as const };
        return {
          ...synced,
          wg_status: wgStatus
        };
      })
    );

    return enriched;
  }

  static async getTunnelById(id: string, tenantId?: string): Promise<any> {
    const t = await prisma.easyTunnel.findUnique({ where: { id } });
    if (!t) throw new Error('Tunnel tidak ditemukan.');
    await this.verifyTunnelTenant(t.slug, tenantId);

    const synced = await this.syncTunnelPort(t);
    const wgStatus = synced.slug
      ? WireguardManager.getStatus(synced.slug)
      : { status: 'not_configured' as const };

    return { ...synced, wg_status: wgStatus };
  }

  static async setupTunnel(params: {
    license_key: string;
    subdomain_slug: string;
    local_port: number;
    app_name: string;
  }, tenantId?: string): Promise<any> {
    const { license_key, subdomain_slug, local_port, app_name } = params;

    // Verify tenant subdomain match
    if (tenantId) {
      const tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { subdomain: true }
      });
      if (tenant && tenant.subdomain) {
        const tenantSubdomain = tenant.subdomain.trim().toLowerCase();
        const targetSubdomain = subdomain_slug.trim().toLowerCase();
        if (targetSubdomain !== tenantSubdomain) {
          const deployScenario = getDeployScenario();
          const matchingTenant = await prisma.tenant.findFirst({
            where: { subdomain: { equals: targetSubdomain, mode: 'insensitive' } }
          });

          if (deployScenario !== 'saas-local' && !matchingTenant) {
            throw new Error('Akses ditolak. Subdomain harus sesuai dengan subdomain institusi Anda.');
          }
        }
      }
    }

    // Cek duplikasi lisensi
    const existing = await prisma.easyTunnel.findFirst({
      where: { license_key: license_key.trim() }
    });
    if (existing) {
      throw new Error('License key ini sudah terdaftar di aplikasi.');
    }

    // 1. Lepas kunci lisensi lama jika ada (Auto-release agar lisensi yang pernah dipasang bisa di-bind ulang)
    try {
      await releaseLicense(license_key.trim());
    } catch {}

    // 2. Ambil config dari server lisensi
    const tunnelData = await requestTunnelConfig({
      license_key: license_key.trim(),
      subdomain_slug: subdomain_slug.trim().toLowerCase(),
      local_port,
      app_name: app_name.trim(),
      hostname: os.hostname()
    });

    // 2. Tulis file konfigurasi WireGuard lokal
    const slug = tunnelData.subdomain.split('.')[0];
    WireguardManager.writeConfig(slug, tunnelData.config);

    // 3. Ambil detail tanggal kedaluwarsa
    let expiresAt: Date | null = null;
    try {
      const licInfo = await validateLicenseKey(license_key.trim());
      if (licInfo.expires_at) expiresAt = new Date(licInfo.expires_at);
    } catch {}

    // 4. Buat record di DB
    return await prisma.easyTunnel.create({
      data: {
        app_name: app_name.trim(),
        license_key: license_key.trim(),
        slug,
        local_port,
        status: 'inactive',
        expires_at: expiresAt
      }
    });
  }

  static async startTunnel(id: string, tenantId?: string): Promise<any> {
    const tunnel = await prisma.easyTunnel.findUnique({ where: { id } });
    if (!tunnel) throw new Error('Tunnel tidak ditemukan.');
    await this.verifyTunnelTenant(tunnel.slug, tenantId);

    // Validasi kedaluwarsa ke server lisensi — STRICT MODE:
    // Jika server lisensi tidak dapat dijangkau (internet mati, timeout, dsb),
    // aktivasi tunnel tetap diblokir. Tunnel tidak akan bermanfaat pula
    // jika internet memang tidak tersedia.
    let remoteInfo: any;
    try {
      remoteInfo = await validateLicenseKey(tunnel.license_key);
    } catch (e: any) {
      // Semua error (network, timeout, invalid, expired) → blokir aktivasi
      const msg = (e.message || '').toLowerCase();
      const isExpired =
        msg.includes('kedaluwarsa') || msg.includes('expired') ||
        msg.includes('tidak ditemukan') || msg.includes('not found') ||
        msg.includes('tidak valid') || msg.includes('invalid');

      if (isExpired) {
        await prisma.easyTunnel.update({
          where: { id },
          data: { status: 'expired' }
        });
        throw new Error('Lisensi terowongan ini telah kedaluwarsa. Silakan perpanjang lisensi Anda.');
      }

      // Error koneksi / timeout → blokir dengan pesan yang jelas
      throw new Error(
        `Tidak dapat memverifikasi lisensi: server lisensi tidak dapat dijangkau. ` +
        `Periksa koneksi internet server dan coba lagi. (${e.message})`
      );
    }

    // Cek expired dari response server lisensi
    if (remoteInfo.expired) {
      await prisma.easyTunnel.update({
        where: { id },
        data: { status: 'expired' }
      });
      throw new Error('Lisensi terowongan ini telah kedaluwarsa. Silakan perpanjang lisensi Anda.');
    }

    if (!WireguardManager.isWireGuardInstalled()) {
      throw new Error('WireGuard belum terpasang di sistem ini.');
    }

    const res = await WireguardManager.startTunnel(tunnel.slug);
    await prisma.easyTunnel.update({
      where: { id },
      data: { status: 'active' }
    });

    return res;
  }

  static async stopTunnel(id: string, tenantId?: string): Promise<any> {
    const tunnel = await prisma.easyTunnel.findUnique({ where: { id } });
    if (!tunnel) throw new Error('Tunnel tidak ditemukan.');
    await this.verifyTunnelTenant(tunnel.slug, tenantId);

    const res = await WireguardManager.stopTunnel(tunnel.slug);
    await prisma.easyTunnel.update({
      where: { id },
      data: { status: 'inactive' }
    });

    return res;
  }

  static async removeTunnel(id: string, tenantId?: string): Promise<any> {
    const tunnel = await prisma.easyTunnel.findUnique({ where: { id } });
    if (!tunnel) throw new Error('Tunnel tidak ditemukan.');
    await this.verifyTunnelTenant(tunnel.slug, tenantId);

    // 1. Lepas lisensi di server pusat
    try {
      await releaseLicense(tunnel.license_key);
    } catch (releaseErr: any) {
      const msg = (releaseErr.message || '').toLowerCase();
      if (!msg.includes('tidak ditemukan') && !msg.includes('sudah dilepas')) {
        throw new Error(`Koneksi ke server pusat gagal (${releaseErr.message}). Penghapusan dibatalkan untuk menjaga status lisensi.`);
      }
    }

    // 2. Hapus layanan WireGuard
    await WireguardManager.removeTunnel(tunnel.slug);

    // 3. Hapus dari database
    return await prisma.easyTunnel.delete({ where: { id } });
  }

  static async editTunnel(id: string, localPort: number, appName: string, tenantId?: string): Promise<any> {
    const tunnel = await prisma.easyTunnel.findUnique({ where: { id } });
    if (!tunnel) throw new Error('Tunnel tidak ditemukan.');
    await this.verifyTunnelTenant(tunnel.slug, tenantId);

    // 1. Update ke server pusat
    await updateLicensePort(tunnel.license_key, localPort, appName);

    // 2. Simpan perubahan ke DB lokal
    return await prisma.easyTunnel.update({
      where: { id },
      data: {
        local_port: localPort,
        app_name: appName.trim()
      }
    });
  }

  static async forceRelease(licenseKey: string, tenantId?: string): Promise<any> {
    if (tenantId) {
      const tunnel = await prisma.easyTunnel.findFirst({
        where: { license_key: licenseKey }
      });
      if (tunnel) {
        await this.verifyTunnelTenant(tunnel.slug, tenantId);
      }
    }
    return await releaseLicense(licenseKey);
  }

  // ─── Custom Domain Methods ────────────────────────────────────────────────────

  /**
   * Daftarkan custom domain untuk tenant.
   * Flow: validasi format → cek konflik → kirim ke License Server (trigger Caddy sync)
   *       → update Tenant.custom_domain + status PENDING
   */
  static async setCustomDomain(tenantId: string, customDomain: string): Promise<any> {
    const domainClean = customDomain.trim().toLowerCase();

    // 1. Validasi format domain
    const domainRegex = /^(?:[a-z0-9](?:[a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
    if (!domainRegex.test(domainClean)) {
      throw new Error('Format domain tidak valid. Contoh: absen.smkn1.sch.id');
    }

    // 2. Cek konflik dengan tenant lain di Cakola DB
    const conflict = await prisma.tenant.findFirst({
      where: { custom_domain: domainClean, id: { not: tenantId } }
    });
    if (conflict) {
      throw new Error('Domain ini sudah digunakan oleh institusi lain.');
    }

    // 3. Ambil data tenant saat ini
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { subdomain: true, custom_domain: true, custom_domain_status: true }
    });
    if (!tenant) throw new Error('Tenant tidak ditemukan.');

    // UX Optimization: Jika domain sama dan sudah ACTIVE, tidak perlu di-reset
    if (tenant.custom_domain === domainClean && tenant.custom_domain_status === 'ACTIVE') {
      return {
        custom_domain: tenant.custom_domain,
        custom_domain_status: tenant.custom_domain_status,
        message: `Domain '${domainClean}' sudah aktif.`
      };
    }

    const tunnel = await prisma.easyTunnel.findFirst({
      where: { slug: tenant.subdomain || '' }
    });
    if (!tunnel) {
      throw new Error('Tunnel belum dikonfigurasi. Pasang lisensi Easy Tunnel terlebih dahulu sebelum mendaftarkan custom domain.');
    }

    // 4. Kirim ke License Server → update licenses.db + trigger Caddy sync
    await setLicenseCustomDomain(tunnel.license_key, domainClean);

    // 5. Cek verifikasi DNS secara instan (agar tidak perlu menunggu cron job)
    const isInstantVerified = await verifyCname(domainClean);
    const targetStatus = isInstantVerified ? 'ACTIVE' : 'PENDING';
    const verifiedAt = isInstantVerified ? new Date() : null;

    // 6. Update Tenant DB
    const updated = await prisma.tenant.update({
      where: { id: tenantId },
      data: {
        custom_domain: domainClean,
        custom_domain_status: targetStatus,
        custom_domain_verified_at: verifiedAt
      }
    });

    const userMsg = isInstantVerified 
      ? `Domain '${domainClean}' berhasil didaftarkan dan langsung aktif! 🎉`
      : `Domain '${domainClean}' berhasil didaftarkan. Silakan tambahkan CNAME record di DNS Anda.`;

    return {
      custom_domain: updated.custom_domain,
      custom_domain_status: updated.custom_domain_status,
      message: userMsg
    };
  }

  /**
   * Hapus custom domain dari tenant.
   */
  static async removeCustomDomain(tenantId: string): Promise<any> {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { subdomain: true, custom_domain: true }
    });
    if (!tenant) throw new Error('Tenant tidak ditemukan.');
    if (!tenant.custom_domain) throw new Error('Tidak ada custom domain yang terdaftar.');

    const tunnel = await prisma.easyTunnel.findFirst({
      where: { slug: tenant.subdomain || '' }
    });

    // Hapus dari License Server jika ada tunnel
    if (tunnel) {
      try {
        await removeLicenseCustomDomain(tunnel.license_key);
      } catch (e: any) {
        console.warn('[EasyTunnel] Gagal hapus domain dari License Server:', e.message);
      }
    }

    // Clear dari Tenant DB
    await prisma.tenant.update({
      where: { id: tenantId },
      data: {
        custom_domain: null,
        custom_domain_status: 'NONE',
        custom_domain_verified_at: null
      }
    });

    return { message: 'Custom domain berhasil dihapus.' };
  }

  static async getTunnelTelemetry(tunnelId: string, tenantId?: string): Promise<any> {
    const tunnel = await prisma.easyTunnel.findUnique({
      where: { id: tunnelId }
    });
    if (!tunnel) throw new Error('Terowongan tidak ditemukan.');
    await this.verifyTunnelTenant(tunnel.slug, tenantId);

    const { getStatsForSlug } = require('../../../middlewares/accessSourceMiddleware');
    const liveStats = getStatsForSlug(tunnel.slug);

    const totalLocal = (tunnel.local_requests_today || 0) + liveStats.localHits;
    const totalPublic = (tunnel.public_requests_today || 0) + liveStats.publicHits;
    const grandTotal = totalLocal + totalPublic;

    const localPct = grandTotal > 0 ? parseFloat((totalLocal / grandTotal * 100).toFixed(1)) : (totalLocal > 0 ? 100 : 0);
    const publicPct = grandTotal > 0 ? parseFloat((totalPublic / grandTotal * 100).toFixed(1)) : (totalPublic > 0 ? 100 : 0);

    return {
      slug: tunnel.slug,
      status: tunnel.status,
      network_mode: tunnel.network_mode || 'HYBRID_SPLIT_DNS',
      last_synced_at: tunnel.last_synced_at,
      grand_total_requests: grandTotal,
      local: {
        hits: totalLocal,
        percentage: localPct,
        avg_response_time_ms: liveStats.localAvgMs || tunnel.local_avg_response_time_ms || 2.4
      },
      public: {
        hits: totalPublic,
        percentage: publicPct,
        avg_response_time_ms: liveStats.publicAvgMs || tunnel.public_avg_response_time_ms || 28.1
      }
    };
  }

  /**
   * Ambil status custom domain tenant saat ini.
   */
  static async getCustomDomainStatus(tenantId?: string): Promise<any> {
    let tenant: any = null;
    if (tenantId) {
      tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          custom_domain: true,
          custom_domain_status: true,
          custom_domain_verified_at: true,
          subdomain: true
        }
      });
    }

    if (!tenant) {
      tenant = await prisma.tenant.findFirst({
        select: {
          custom_domain: true,
          custom_domain_status: true,
          custom_domain_verified_at: true,
          subdomain: true
        }
      });
    }

    if (!tenant) {
      return {
        custom_domain: null,
        custom_domain_status: 'NONE',
        custom_domain_verified_at: null,
        platform_subdomain: null,
        platform_url: null
      };
    }

    return {
      custom_domain: tenant.custom_domain,
      custom_domain_status: tenant.custom_domain_status || 'NONE',
      custom_domain_verified_at: tenant.custom_domain_verified_at,
      platform_subdomain: tenant.subdomain,
      platform_url: tenant.subdomain
        ? `${tenant.subdomain}.${process.env.EASY_TUNNEL_BASE_DOMAIN || 'absenta.id'}`
        : null
    };
  }
}

export const easyTunnelService = new EasyTunnelService();
