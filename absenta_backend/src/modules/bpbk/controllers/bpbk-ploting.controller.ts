import { BpbkPlotingService } from '../services/sub/bpbk-ploting.service';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { sendResponse, sendError } from '@/utils/response';

export class BpbkPlotingController {
  static async getOverview(req: any, reply: any) {
    try {
      const { tenant_id, id: userId } = req.user!;
      const capabilities = await authorizationService.resolveUserCapabilities(userId, { user: req.user });
      const data = await BpbkPlotingService.getOverview(tenant_id, userId, capabilities, req.query || {});
      return sendResponse(reply, 200, true, 'Data ploting kelas binaan & delegasi BK berhasil dimuat', data);
    } catch (error: any) {
      return sendError(reply, 500, error?.message || 'Gagal memuat data ploting kelas binaan BK', error);
    }
  }

  static async assignClasses(req: any, reply: any) {
    try {
      const { tenant_id, id: userId } = req.user!;
      const data = await BpbkPlotingService.assignClasses(tenant_id, req.body || {}, userId);
      return sendResponse(reply, 200, true, 'Ploting kelas binaan BK berhasil disimpan', data);
    } catch (error: any) {
      return sendError(reply, 400, error?.message || 'Gagal menyimpan ploting kelas binaan BK', error);
    }
  }

  static async unassignClass(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelasId } = req.params;
      const { tahun_pelajaran_id } = req.query || {};
      const data = await BpbkPlotingService.unassignClass(tenant_id, kelasId, tahun_pelajaran_id);
      return sendResponse(reply, 200, true, 'Ploting kelas binaan berhasil dilepas', data);
    } catch (error: any) {
      return sendError(reply, 400, error?.message || 'Gagal melepas ploting kelas binaan', error);
    }
  }

  static async createDelegasi(req: any, reply: any) {
    try {
      const { tenant_id, id: userId } = req.user!;
      const data = await BpbkPlotingService.createDelegasi(tenant_id, req.body || {}, userId);
      return sendResponse(reply, 201, true, 'Delegasi antar Guru BK berhasil dibuat', data);
    } catch (error: any) {
      return sendError(reply, 400, error?.message || 'Gagal membuat delegasi antar Guru BK', error);
    }
  }

  static async revokeDelegasi(req: any, reply: any) {
    try {
      const { tenant_id, id: userId } = req.user!;
      const { id } = req.params;
      const data = await BpbkPlotingService.revokeDelegasi(tenant_id, id, userId);
      return sendResponse(reply, 200, true, 'Delegasi antar Guru BK berhasil dicabut', data);
    } catch (error: any) {
      return sendError(reply, 400, error?.message || 'Gagal mencabut delegasi antar Guru BK', error);
    }
  }
}
