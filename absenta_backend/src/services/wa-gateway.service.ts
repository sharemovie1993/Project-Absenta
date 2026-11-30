import {
  callMasterViaRpc,
  waGatewayServiceLocal,
  getGroupsCacheKey,
  initClusterRpc,
  isMasterInstance
} from './wa-gateway/wa-engine';
import { getRedisConnection } from '@/queue/redis';

export const waGatewayService = {
  async initTenant(tenantId: string): Promise<void> {
    return callMasterViaRpc('initTenant', tenantId);
  },
  async sendMessage(tenantId: string, nomor: string, pesan: string, options?: { mentions?: string[] }): Promise<boolean> {
    return callMasterViaRpc('sendMessage', tenantId, [nomor, pesan, options]);
  },
  async sendMessageToJid(tenantId: string, jidTarget: string, pesan: string, options?: { mentions?: string[] }): Promise<boolean> {
    return callMasterViaRpc('sendMessageToJid', tenantId, [jidTarget, pesan, options]);
  },
  async sendDocument(
    tenantId: string,
    target: string,
    fileBase64: string,
    fileName: string,
    mimetype = 'application/pdf',
    caption = '',
  ): Promise<boolean> {
    return callMasterViaRpc('sendDocument', tenantId, [target, fileBase64, fileName, mimetype, caption]);
  },
  async sendImage(
    tenantId: string,
    target: string,
    imageBase64: string,
    caption = '',
    mimetype = 'image/jpeg',
    options?: { mentions?: string[] },
  ): Promise<boolean> {
    return callMasterViaRpc('sendImage', tenantId, [target, imageBase64, caption, mimetype, options]);
  },
  async sendMessageSoft(tenantId: string, nomor: string | null | undefined, pesan: string, source?: string): Promise<void> {
    return waGatewayServiceLocal.sendMessageSoft(tenantId, nomor, pesan, source);
  },
  async hasWaSubscription(tenantId: string): Promise<boolean> {
    return waGatewayServiceLocal.hasWaSubscription(tenantId);
  },
  async getStatus(tenantId: string) {
    return callMasterViaRpc('getStatus', tenantId);
  },
  async getHealthStatus(tenantId: string) {
    return callMasterViaRpc('getHealthStatus', tenantId);
  },
  async getQRBase64(tenantId: string): Promise<string | null> {
    return callMasterViaRpc('getQRBase64', tenantId);
  },
  clearTenantAuth(tenantId: string) {
    return waGatewayServiceLocal.clearTenantAuth(tenantId);
  },
  async disconnectTenant(tenantId: string): Promise<void> {
    return callMasterViaRpc('disconnectTenant', tenantId);
  },
  async getParticipatingGroups(tenantId: string, forceRefresh = false) {
    const redis = getRedisConnection();
    const cacheKey = getGroupsCacheKey(tenantId);
    const backupKey = `${cacheKey}:backup`;

    if (!forceRefresh && redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
        // Stale-while-revalidate: jika cache utama kedaluwarsa, kembalikan backup langsung (<1ms) & refresh di background
        const backup = await redis.get(backupKey);
        if (backup) {
          const parsedBackup = JSON.parse(backup);
          if (Array.isArray(parsedBackup) && parsedBackup.length > 0) {
            callMasterViaRpc('getParticipatingGroups', tenantId, [true]).catch(() => null);
            return parsedBackup;
          }
        }
      } catch (_) {}
    }

    try {
      return await callMasterViaRpc('getParticipatingGroups', tenantId, [forceRefresh]);
    } catch (rpcErr) {
      if (redis) {
        try {
          const backup = await redis.get(backupKey);
          if (backup) {
            const parsedBackup = JSON.parse(backup);
            if (Array.isArray(parsedBackup) && parsedBackup.length > 0) {
              return parsedBackup;
            }
          }
        } catch (_) {}
      }
      throw rpcErr;
    }
  },
  async invalidateGroupsCache(tenantId: string): Promise<void> {
    return callMasterViaRpc('invalidateGroupsCache', tenantId);
  },
  on(tenantId: string, event: string, listener: (...args: any[]) => void) {
    return waGatewayServiceLocal.on(tenantId, event, listener);
  },
  async restoreConnections(): Promise<void> {
    initClusterRpc();
    if (isMasterInstance()) {
      return waGatewayServiceLocal.restoreConnections();
    }
  },
  async shutdownAll(): Promise<void> {
    return waGatewayServiceLocal.shutdownAll();
  },
};
