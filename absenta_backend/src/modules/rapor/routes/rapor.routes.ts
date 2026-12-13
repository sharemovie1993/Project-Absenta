import { RaporController } from '../controllers/rapor.controller';
import { RaporStagingController } from '../controllers/rapor-staging.controller';
import { requireCapability } from '../../../middlewares/requireCapability';
import { determineDataScope } from '@/middlewares/dataScope';
import { RoleName } from '../../../constants/enums';

export default async function raporRoutes(fastify: any) {
  const academicStaffCaps = [
    'academic.view.wali.kelas',
    'academic.homeroom.manage',
    'academic.teaching.view',
    'academic.manage.academic',
    'dashboard.view.kepsek',
    'hubin.pkl.manage',
    'hubin.guidance.manage',
    'dashboard.view.hubin',
  ];
  const academicManageCaps = [
    'academic.manage.wali.kelas',
    'academic.homeroom.manage',
    'academic.manage.academic',
  ];

  fastify.post('/', { preHandler: [requireCapability(academicManageCaps), determineDataScope()]}, RaporController.upsert);
  fastify.get('/detail', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()]}, RaporController.getDetail);
  fastify.get('/leger', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()]}, RaporController.getLeger);
  fastify.get('/leger/export', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()]}, RaporController.exportLeger);
  fastify.get('/transkrip', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()] }, RaporController.getTranskrip);
  fastify.get('/transkrip/:siswa_id', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()] }, RaporController.getTranskrip);
  const settingsReadCaps = [
    ...academicStaffCaps,
    'core.sekolah.update.profile',
  ];

  fastify.get('/settings/summary', { preHandler: [requireCapability(settingsReadCaps), determineDataScope()] }, RaporController.getSettingsSummary);
  fastify.get('/settings', { preHandler: [requireCapability(settingsReadCaps), determineDataScope()] }, RaporController.getSettings);
  fastify.put('/settings', { preHandler: [requireCapability(['academic.manage.academic', 'dashboard.view.kepsek', 'core.sekolah.update.profile']), determineDataScope()] }, RaporController.updateSettings);
  fastify.get('/parent-publish', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()] }, RaporController.getParentPublishStatus);
  fastify.put('/parent-publish', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporController.updateParentPublishStatus);

  // ── Print Gate Readiness & Module Tuntas-Kunci Finalization ──
  const finalizationReadCaps = [
    ...academicStaffCaps,
    'academic.activities.grades.view',
    'academic.activities.grades.manage',
    'kesiswaan.schedules.view.list',
    'kesiswaan.schedules.manage',
  ];
  const finalizationLockCaps = [
    ...academicManageCaps,
    'academic.schedules.manage',
    'academic.activities.grades.manage',
    'kesiswaan.schedules.manage',
  ];
  fastify.get('/readiness', { preHandler: [requireCapability(academicStaffCaps, { exemptRoles: [RoleName.GURU] }), determineDataScope()] }, RaporController.getClassPrintReadiness);
  fastify.get('/readiness/school', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()] }, RaporController.getSchoolClassReadinessSummary);
  fastify.get('/eskul/school-progress', { preHandler: [requireCapability(finalizationReadCaps), determineDataScope()] }, RaporController.getSchoolEskulProgressSummary);
  fastify.get('/finalization/status', { preHandler: [requireCapability(finalizationReadCaps, { exemptRoles: [RoleName.GURU] }), determineDataScope()] }, RaporController.getModuleLockStatus);
  fastify.post('/finalization/lock', { preHandler: [requireCapability(finalizationLockCaps, { exemptRoles: [RoleName.GURU] }), determineDataScope()] }, RaporController.setModuleLockStatus);
  fastify.post('/finalization/bulk-lock', { preHandler: [requireCapability(['academic.manage.academic', 'dashboard.view.kepsek']), determineDataScope()] }, RaporController.bulkLockClassByKurikulum);

  // ── Rapor Staging Hub (Google Sheet Integrator) ──
  fastify.post('/staging/scan-folder', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporStagingController.scanFolder);
  fastify.post('/staging/fetch', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporStagingController.fetchAndStage);
  fastify.get('/staging', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()] }, RaporStagingController.getList);
  fastify.get('/staging/:id', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()] }, RaporStagingController.getDetail);
  fastify.get('/staging/:id/pre-sync', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()] }, RaporStagingController.checkPreSync);
  fastify.post('/staging/:id/sync', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporStagingController.sync);
  fastify.post('/staging/repair-mapel', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporStagingController.repairMapel);
  fastify.post('/staging/pre-sync-batch', { preHandler: [requireCapability(academicStaffCaps), determineDataScope()] }, RaporStagingController.checkPreSyncBatch);
  fastify.post('/staging/sync-batch', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporStagingController.syncBatch);
  fastify.post('/staging/rollback-batch', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporStagingController.rollbackBatch);
  fastify.post('/staging/bulk-delete', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporStagingController.bulkDelete);
  fastify.delete('/staging/:id', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporStagingController.delete);
  fastify.post('/staging/backfill-master/preview', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporStagingController.previewMasterBackfill);
  fastify.post('/staging/backfill-master/execute', { preHandler: [requireCapability(academicManageCaps), determineDataScope()] }, RaporStagingController.executeMasterBackfill);
}

