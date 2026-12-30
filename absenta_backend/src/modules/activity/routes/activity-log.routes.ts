import { activityLogController } from '../controllers/activity-log.controller';
import { extractClientIp, tenantSecurityService } from '../services/tenant-security.service';
import { twoFactorService } from '@/modules/auth/services/two-factor.service';
import { turnstileService } from '@/modules/auth/services/turnstile.service';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { requireCapability } from '@/middlewares/requireCapability';
import { determineDataScope } from '@/middlewares/dataScope';

const AUDIT_ALLOWED_ROLES = new Set([
  'ADMIN',
  'SUPERADMIN',
  'KEPALA_SEKOLAH',
  'TATA_USAHA',
  'TU',
  'OPERATOR',
  'STAFF',
]);

const AUDIT_BLOCKED_ROLES = new Set(['SISWA', 'ORANG_TUA', 'ALUMNI']);

const AUDIT_LEADERSHIP_CAPABILITIES = new Set([
  'core.sekolah.manage.settings',
  'system.audit.view',
  'dashboard.view.kepsek',
  'dashboard.view.kurikulum',
  'dashboard.view.tu',
  'academic.curriculum.manage',
  'academic.students.manage',
]);

const requireAuditViewer = async (request: any, reply: any) => {
  const user = request.user;
  if (!user) {
    return reply.status(401).send({ success: false, message: 'Unauthorized' });
  }
  const rawRole = user?.roleName || user?.Role?.name || (typeof user?.role === 'string' ? user.role : user?.role?.name);
  const roleName = String(rawRole || '').trim().toUpperCase();

  if (AUDIT_ALLOWED_ROLES.has(roleName)) {
    return;
  }

  if (AUDIT_BLOCKED_ROLES.has(roleName)) {
    return reply.status(403).send({
      success: false,
      message: 'Akses ditolak: Log aktivitas hanya dapat diakses oleh Administrator, Pimpinan, atau Staf berwenang.',
    });
  }

  const userId = user.id ?? user.userId ?? user.user_id;
  if (userId) {
    const caps = await authorizationService.getCapabilities(String(userId));
    if (caps.some((c) => AUDIT_LEADERSHIP_CAPABILITIES.has(c))) {
      return;
    }
  }

  return reply.status(403).send({
    success: false,
    message: 'Akses ditolak: Anda tidak memiliki hak akses audit log aktivitas.',
  });
};

const requireAdminOnly = async (request: any, reply: any) => {
  const user = request.user;
  const rawRole = user?.roleName || user?.Role?.name || (typeof user?.role === 'string' ? user.role : user?.role?.name);
  const roleName = String(rawRole || '').trim().toUpperCase();
  if (roleName !== 'ADMIN' && roleName !== 'SUPERADMIN') {
    return reply.status(403).send({
      success: false,
      message: 'Akses ditolak: Security Center hanya dapat diakses oleh Administrator Sekolah.',
    });
  }
};

export async function activityLogRoutes(fastify: any) {
  fastify.get('/', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAuditViewer,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    return activityLogController.getTenantLogs(request, reply);
  });

  fastify.get('/active-users', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAuditViewer,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    return activityLogController.getActiveUsers(request, reply);
  });

  fastify.post('/send-logout-wa', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAuditViewer,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    return activityLogController.sendLogoutWarning(request, reply);
  });

  // Security Center (Khusus Admin Sekolah / Superadmin)
  fastify.get('/security-center', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAdminOnly,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    const tenantId = request.tenantId;
    if (!tenantId) {
      return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
    }
    const data = await tenantSecurityService.getSecurityOverview(tenantId);
    return reply.send({ success: true, data });
  });

  fastify.post('/security-center/unlock', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAdminOnly,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    const tenantId = request.tenantId;
    const lockoutKey = String((request.body as any)?.lockoutKey || '').trim();
    if (!tenantId) {
      return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
    }
    if (!lockoutKey) {
      return reply.status(400).send({ success: false, message: 'lockoutKey wajib diisi.' });
    }
    const result = await tenantSecurityService.unlockAccount(tenantId, lockoutKey);
    if (!result.unlocked) {
      return reply.status(404).send({ success: false, message: result.message });
    }
    return reply.send({ success: true, message: result.message });
  });

  fastify.post('/security-center/block-ip', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAdminOnly,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    const tenantId = request.tenantId;
    if (!tenantId) {
      return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
    }
    const body = (request.body || {}) as any;
    const result = await tenantSecurityService.blockIp({
      tenantId,
      ipAddress: String(body.ipAddress || '').trim(),
      reason: body.reason ? String(body.reason) : undefined,
      durationHours: body.durationHours ? Number(body.durationHours) : 24,
      actorUserId: request.user?.id,
      actorName: request.user?.full_name || request.user?.name || request.user?.email || 'Administrator',
      actorIp: extractClientIp(request),
    });
    if (!result.blocked) {
      return reply.status(400).send({ success: false, message: result.message });
    }
    return reply.send({ success: true, message: result.message, data: result.item });
  });

  fastify.post('/security-center/unblock-ip', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAdminOnly,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    const tenantId = request.tenantId;
    if (!tenantId) {
      return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
    }
    const body = (request.body || {}) as any;
    const result = await tenantSecurityService.unblockIp({
      tenantId,
      ipAddress: String(body.ipAddress || '').trim(),
      actorUserId: request.user?.id,
      actorName: request.user?.full_name || request.user?.name || request.user?.email || 'Administrator',
    });
    if (!result.unblocked) {
      return reply.status(400).send({ success: false, message: result.message });
    }
    return reply.send({ success: true, message: result.message });
  });

  fastify.post('/security-center/force-logout', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAdminOnly,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    const tenantId = request.tenantId;
    if (!tenantId) {
      return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
    }
    const body = (request.body || {}) as any;
    const targetUserId = String(body.userId || '').trim();
    const result = await tenantSecurityService.forceLogoutUser({
      tenantId,
      targetUserId,
      actorUserId: request.user?.id,
      actorName: request.user?.full_name || request.user?.name || request.user?.email || 'Administrator',
    });
    if (!result.revoked) {
      return reply.status(400).send({ success: false, message: result.message });
    }
    return reply.send({ success: true, message: result.message });
  });

  fastify.post('/security-center/reset-2fa', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAdminOnly,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    const tenantId = request.tenantId;
    if (!tenantId) {
      return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
    }
    const body = (request.body || {}) as any;
    const targetUserId = String(body.userId || '').trim();
    const result = await twoFactorService.adminResetUser2FA({
      tenantId,
      targetUserId,
      actorUserId: request.user?.id,
      actorName: request.user?.full_name || request.user?.name || request.user?.email || 'Administrator',
    });
    if (!result.reset) {
      return reply.status(400).send({ success: false, message: result.message });
    }
    return reply.send({ success: true, message: result.message });
  });

  fastify.get('/security-center/turnstile', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAdminOnly,
      determineDataScope(),
    ]
  }, async (_request: any, reply: any) => {
    const data = await turnstileService.getAdminConfig();
    return reply.send({ success: true, data });
  });

  fastify.post('/security-center/turnstile', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAdminOnly,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    const tenantId = request.tenantId || 'system';
    const body = (request.body || {}) as { siteKey?: string; secretKey?: string };
    const result = await turnstileService.saveConfig({
      tenantId,
      siteKey: String(body.siteKey || ''),
      secretKey: body.secretKey ? String(body.secretKey) : undefined,
    });
    return reply.send(result);
  });

  fastify.post('/security-center/new-login-alert', {
    preHandler: [
      requireCapability('core.sekolah.view.profile'),
      requireAdminOnly,
      determineDataScope(),
    ]
  }, async (request: any, reply: any) => {
    const tenantId = request.tenantId;
    if (!tenantId) {
      return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
    }
    const enabled = Boolean((request.body as any)?.enabled);
    const result = await tenantSecurityService.setNewLoginWaAlertEnabled(tenantId, enabled);
    return reply.send(result);
  });
}
export default activityLogRoutes;
