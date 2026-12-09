import { BpbkPlotingService } from '../services/sub/bpbk-ploting.service';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { sendResponse, sendError } from '@/utils/response';

function resolveActor(req: any) {
  const tenantId = req.user?.tenant_id || req.user?.tenantId || req.tenantId;
  const userId = req.user?.id || req.user?.userId;
  return { tenantId, userId };
}

export class BpbkPlotingController {
  static async getOverview(req: any, reply: any) {
    try {
      const { tenantId, userId } = resolveActor(req);
      const capabilities = userId
        ? await authorizationService.resolveUserCapabilities(String(userId), { user: req.user })
        : [];
      const data = await BpbkPlotingService.getOverview(tenantId, userId, capabilities, req.query || {});
      return sendResponse(reply, 200, true, 'Data ploting kelas binaan & delegasi BK berhasil dimuat', data);
    } catch (error: any) {
      return sendError(reply, 500, error?.message || 'Gagal memuat data ploting kelas binaan BK', error);
    }
  }

  static async assignClasses(req: any, reply: any) {
    try {
      const { tenantId, userId } = resolveActor(req);
      const data = await BpbkPlotingService.assignClasses(tenantId, req.body || {}, userId);
      return sendResponse(reply, 200, true, 'Ploting kelas binaan BK berhasil disimpan', data);
    } catch (error: any) {
      return sendError(reply, 400, error?.message || 'Gagal menyimpan ploting kelas binaan BK', error);
    }
  }

  static async unassignClass(req: any, reply: any) {
    try {
      const { tenantId } = resolveActor(req);
      const { kelasId } = req.params;
      const { tahun_pelajaran_id } = req.query || {};
      const data = await BpbkPlotingService.unassignClass(tenantId, kelasId, tahun_pelajaran_id);
      return sendResponse(reply, 200, true, 'Ploting kelas binaan berhasil dilepas', data);
    } catch (error: any) {
      return sendError(reply, 400, error?.message || 'Gagal melepas ploting kelas binaan', error);
    }
  }

  static async createDelegasi(req: any, reply: any) {
    try {
      const { tenantId, userId } = resolveActor(req);
      const data = await BpbkPlotingService.createDelegasi(tenantId, req.body || {}, userId);
      return sendResponse(reply, 201, true, 'Delegasi antar Guru BK berhasil dibuat', data);
    } catch (error: any) {
      return sendError(reply, 400, error?.message || 'Gagal membuat delegasi antar Guru BK', error);
    }
  }

  static async revokeDelegasi(req: any, reply: any) {
    try {
      const { tenantId, userId } = resolveActor(req);
      const { id } = req.params;
      const data = await BpbkPlotingService.revokeDelegasi(tenantId, id, userId);
      return sendResponse(reply, 200, true, 'Delegasi antar Guru BK berhasil dicabut', data);
    } catch (error: any) {
      return sendError(reply, 400, error?.message || 'Gagal mencabut delegasi antar Guru BK', error);
    }
  }
}
