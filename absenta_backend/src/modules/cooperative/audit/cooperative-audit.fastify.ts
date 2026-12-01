import { FastifyPluginAsync } from 'fastify';
import { prisma } from '@/utils/prisma';
import { STRUKTUR_CODES } from '@/config/organization-structure';
import { CooperativeAuditService } from './cooperative-audit.service';

async function canViewCooperativeAuditLogs(tenantId: string, user: any): Promise<boolean> {
  const role = String(user?.role || '').toUpperCase();
  if (['ADMIN', 'SUPERADMIN'].includes(role)) return true;

  const userId = user?.id || user?.userId || user?.user_id;
  if (!userId) return false;

  const now = new Date();
  const assignment = await prisma.organizationalAssignment.findFirst({
    where: {
      tenant_id: tenantId,
      user_id: String(userId),
      is_active: true,
      Position: {
        code: { in: [STRUKTUR_CODES.KETUA_KOPERASI, STRUKTUR_CODES.PENGAWAS_KOPERASI] },
      },
      AND: [
        { OR: [{ start_date: null }, { start_date: { lte: now } }] },
        { OR: [{ end_date: null }, { end_date: { gte: now } }] },
      ],
    },
    select: { id: true },
  });

  return Boolean(assignment);
}

const cooperativeAuditRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /cooperative/audit-logs
  fastify.get('/', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      if (!tenantId) {
        return reply.status(401).send({ success: false, message: 'Unauthorized' });
      }

      const allowed = await canViewCooperativeAuditLogs(tenantId, req.user);
      if (!allowed) {
        return reply.status(403).send({
          success: false,
          message: 'Akses ditolak: Log Aktivitas Koperasi hanya dapat diakses oleh Ketua Koperasi, Pengawas, atau Admin.',
        });
      }

      const q = (req.query as any) || {};
      const data = await CooperativeAuditService.listLogs(tenantId, {
        page: q.page ? Number(q.page) : 1,
        limit: q.limit ? Number(q.limit) : 25,
        entity: q.entity || undefined,
        delegated_only: String(q.delegated_only || '').toLowerCase() === 'true',
        search: q.search || undefined,
        start_date: q.start_date || undefined,
        end_date: q.end_date || undefined,
      });

      return reply.send({ success: true, data });
    } catch (err: any) {
      req.log?.error?.(err);
      return reply.status(500).send({
        success: false,
        message: err?.message || 'Gagal memuat log aktivitas koperasi.',
      });
    }
  });
};

export default cooperativeAuditRoutes;
