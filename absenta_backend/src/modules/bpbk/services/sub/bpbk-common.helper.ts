// @ts-nocheck
import { prisma } from '../../../../utils/prisma';
import { parentNotificationService } from '../../../parent-app/services/parent-notification.service';
import { ParentEventType } from '../../../parent-app/constants/parent-event-matrix';
import { BpbkPlotingService } from './bpbk-ploting.service';

export class BpbkCommonHelper {
  static async triggerParentNotification(
    tenantId: string,
    siswaId: string,
    eventType: ParentEventType,
    variables: Record<string, string>
  ) {
    try {
      const student = await prisma.siswa.findUnique({
        where: { id: siswaId },
        select: { nama_siswa: true }
      });
      if (!student) return;

      await parentNotificationService.handleEvent(eventType, {
        siswaId,
        nama_siswa: student.nama_siswa,
        timestamp: new Date(),
        ...variables
      });
      console.log(`[BK Notification] Pushed BK alert notification to parents of ${student.nama_siswa} under tenant ${tenantId}`);
    } catch (e) {
      console.error('[BK Notification] Failed to send parent app notification:', e);
    }
  }
  static async getWaliKelasClassIds(tenantId: string, userId: string): Promise<string[]> {
    const assignments = await prisma.organizationalAssignment.findMany({
      where: {
        tenant_id: tenantId,
        user_id: userId,
        status: 'ACTIVE',
        class_id: { not: null },
        structure: {
          role_name: { contains: 'WALI_KELAS', mode: 'insensitive' }
        }
      },
      select: { class_id: true }
    });
    return assignments.map(a => a.class_id).filter((id): id is string => id !== null);
  }

  static async isUserWaliKelasOfStudent(tenantId: string, userId: string, siswaId: string): Promise<boolean> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: { select: { name: true } } }
    });
    const roleName = user?.role?.name?.toUpperCase() || '';
    if (roleName !== 'WALI_KELAS' && roleName !== 'GURU') {
      return false;
    }

    const siswa = await prisma.siswa.findFirst({
      where: { id: siswaId, tenant_id: tenantId },
      select: { kelas_id: true }
    });
    if (!siswa?.kelas_id) return false;

    const waliKelasClassIds = await this.getWaliKelasClassIds(tenantId, userId);
    return waliKelasClassIds.includes(siswa.kelas_id);
  }

  static async buildVisibilityFilter(
    tenantId: string,
    userContext: { id: string; capabilities: string[] }
  ): Promise<any> {
    const hasSensitiveAccess = userContext?.capabilities?.includes('bk.counseling.view.sensitive') || 
                                userContext?.capabilities?.includes('system.platform.full_access') ||
                                userContext?.capabilities?.includes('bk.cases.manage') ||
                                userContext?.capabilities?.includes('bk.cases.view.list') ||
                                userContext?.capabilities?.includes('bk.counseling.manage') ||
                                userContext?.capabilities?.includes('bk.counseling.view.list');
                                
    if (hasSensitiveAccess) {
      // Hormati Ploting Kelas Binaan BK + Delegasi Aktif saat Guru BK utama cuti
      // (Admin / Kepsek / Koordinator BK / Guru BK belum diploting otomatis UNRESTRICTED)
      if (userContext?.id) {
        const bkScope = await BpbkPlotingService.resolveEffectiveBkScope(
          tenantId,
          userContext.id,
          userContext.capabilities || []
        );
        if (bkScope.mode === 'SCOPED' && Array.isArray(bkScope.effectiveKelasIds) && bkScope.effectiveKelasIds.length > 0) {
          return {
            Siswa: { kelas_id: { in: bkScope.effectiveKelasIds } },
          };
        }
      }
      return {};
    }

    const waliKelasClassIds = await this.getWaliKelasClassIds(tenantId, userContext.id);

    if (waliKelasClassIds.length > 0) {
      return {
        OR: [
          {
            visibility: 'PUBLIC'
          },
          {
            visibility: 'LIMITED',
            Siswa: { kelas_id: { in: waliKelasClassIds } }
          }
        ]
      };
    }

    return {
      visibility: 'PUBLIC'
    };
  }

  static async verifyOwner(modelName: string, id: string, tenantId: string) {
    const dbModel = (prisma as any)[modelName];
    if (!dbModel) {
      throw new Error('Model not found in Prisma client');
    }
    const record = await dbModel.findFirst({
      where: { id, tenant_id: tenantId }
    });
    if (!record) {
      throw new Error('Data not found or unauthorized access');
    }
  }
}
