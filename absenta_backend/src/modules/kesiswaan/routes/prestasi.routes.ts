import { PrestasiController } from '../controllers/prestasi.controller';
import { requireCapability } from '../../../middlewares/requireCapability';
import { organizationalScopeMiddleware, elevatedScopeMiddleware } from '../../../middlewares/organizationalScope';
import { determineDataScope } from '@/middlewares/dataScope';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { prisma } from '@/utils/prisma';

const requirePrestasiReadAccess = async (req: any, reply: any) => {
  const roleName = String(req.user?.roleName || req.user?.Role?.name || req.user?.role || '').toUpperCase();
  if (roleName === 'SISWA' || roleName === 'ORANG_TUA') {
    return reply.status(403).send({ success: false, message: 'Akses khusus pegawai/guru/pembina/manajemen.' });
  }
};

const requirePrestasiWriteAccess = async (req: any, reply: any) => {
  const user = req.user;
  if (!user) return reply.status(401).send({ success: false, message: 'Unauthorized' });
  const roleName = String(user.roleName || user.Role?.name || (typeof user.role === 'string' ? user.role : user.role?.name) || '').toUpperCase();
  if (roleName === 'SUPERADMIN' || roleName === 'ADMIN' || roleName === 'PEMBINA_ESKUL') return;

  const tenantId = req.tenantId || user.tenantId || user.tenant_id;
  const userId = user.id ?? user.userId ?? user.user_id;
  if (userId && tenantId) {
    const authRes = await authorizationService
      .isUserAuthorized(String(userId), ['affairs.achievements.create'], { user })
      .catch(() => ({ allowed: false }));
    if (authRes.allowed) return;

    const pembinaAssign = await prisma.organizationalAssignment.findFirst({
      where: {
        tenant_id: tenantId,
        user_id: userId,
        is_active: true,
        Position: {
          OR: [
            { code: { contains: 'PEMBINA_ESKUL' } },
            { code: { contains: 'ESKUL' } },
          ],
        },
      },
      select: { id: true },
    }).catch(() => null);
    if (pembinaAssign) return;
  }

  return reply.status(403).send({ success: false, message: 'Hanya Kesiswaan, Admin, atau Pembina Ekskul yang dapat mencatat prestasi.' });
};

export async function prestasiRoutes(fastify: any) {
  // === Kategori Jenis Prestasi ===
  fastify.post('/jenis-prestasi', {
    preHandler: [
      requireCapability('affairs.achievements.create'),
      elevatedScopeMiddleware,
      determineDataScope(),
  ]
  }, PrestasiController.createJenisPrestasi);

  fastify.put('/jenis-prestasi/:id', {
    preHandler: [
      requireCapability('affairs.achievements.create'),
      organizationalScopeMiddleware,
      determineDataScope(),
  ]
  }, PrestasiController.updateJenisPrestasi);

  fastify.delete('/jenis-prestasi/:id', {
    preHandler: [
      requireCapability('affairs.achievements.create'),
      organizationalScopeMiddleware,
      determineDataScope(),
  ]
  }, PrestasiController.deleteJenisPrestasi);

  fastify.get('/jenis-prestasi', {
    preHandler: [
      requirePrestasiReadAccess,
      organizationalScopeMiddleware,
      determineDataScope(),
  ]
  }, PrestasiController.getAllJenisPrestasi);

  fastify.post('/jenis-prestasi/seed', {
    preHandler: [
      requirePrestasiWriteAccess,
      elevatedScopeMiddleware,
      determineDataScope(),
  ]
  }, PrestasiController.seedDefaults);

  // === Catatan Prestasi Siswa ===
  fastify.post('/prestasi', {
    preHandler: [
      requirePrestasiWriteAccess,
      organizationalScopeMiddleware,
      determineDataScope(),
  ]
  }, PrestasiController.createPrestasiSiswa);

  fastify.put('/prestasi/:id', {
    preHandler: [
      requirePrestasiWriteAccess,
      organizationalScopeMiddleware,
      determineDataScope(),
  ]
  }, PrestasiController.updatePrestasiSiswa);

  fastify.delete('/prestasi/:id', {
    preHandler: [
      requirePrestasiWriteAccess,
      organizationalScopeMiddleware,
      determineDataScope(),
  ]
  }, PrestasiController.deletePrestasiSiswa);
  // GET /kesiswaan/prestasi/me — Siswa melihat prestasi milik sendiri (tanpa capability)
  fastify.get('/prestasi/me', {
    preHandler: [
      organizationalScopeMiddleware,
    ]
  }, PrestasiController.getMyPrestasi);

  fastify.get('/prestasi', {
    preHandler: [
      requirePrestasiReadAccess,
      organizationalScopeMiddleware,
      determineDataScope(),
  ]
  }, PrestasiController.getAllPrestasiSiswa);

  fastify.get('/prestasi/leaderboard', {
    preHandler: [
      requirePrestasiReadAccess,
      organizationalScopeMiddleware,
      determineDataScope(),
  ]
  }, PrestasiController.getLeaderboard);
}
