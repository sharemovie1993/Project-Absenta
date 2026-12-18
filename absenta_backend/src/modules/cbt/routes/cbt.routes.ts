import { CbtBankSoalController } from '../controllers/cbt-bank-soal.controller';
import { CbtJadwalController } from '../controllers/cbt-jadwal.controller';
import { CbtTestEngineController } from '../controllers/cbt-test-engine.controller';
import { CbtSettingsController } from '../controllers/cbt-settings.controller';
import { DenahSpasialController } from '../../sarpras/controllers/denah-spasial.controller';
import { requireCapability } from '../../../middlewares/requireCapability';
import { determineDataScope } from '@/middlewares/dataScope';

const cbtGuruExempt = {
  exemptRoles: ['ADMIN', 'SUPERADMIN', 'KURIKULUM', 'GURU', 'WALIKELAS', 'KEPALA_SEKOLAH', 'STAFF', 'OPERATOR'] as any[],
};

const cbtStudentExempt = {
  exemptRoles: ['ADMIN', 'SUPERADMIN', 'SISWA'] as any[],
};

const cbtDenahViewExempt = {
  exemptRoles: ['ADMIN', 'SUPERADMIN', 'KURIKULUM', 'GURU', 'WALIKELAS', 'SISWA'] as any[],
};

export async function cbtRoutes(fastify: any) {
  // ==========================================
  // 1. BANK SOAL ROUTES
  // ==========================================
  fastify.get('/bank-soal', {
    preHandler: [requireCapability('cbt.bank.view', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.list);

  fastify.get('/bank-soal/:id', {
    preHandler: [requireCapability('cbt.bank.view', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.getById);

  fastify.post('/bank-soal', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.create);

  fastify.put('/bank-soal/:id', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.update);

  fastify.delete('/bank-soal/:id', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.delete);

  fastify.post('/bank-soal/:id/duplicate', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.duplicate);

  fastify.post('/bank-soal/rollover', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.rollover);

  fastify.get('/bank-soal/:id/kontributor', {
    preHandler: [requireCapability('cbt.bank.view', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.listContributors);

  fastify.put('/bank-soal/:id/kontributor', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.updateContributors);

  fastify.post('/bank-soal/:id/kontributor/sync', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.syncContributors);

  // ==========================================
  // 2. BUTIR SOAL ROUTES
  // ==========================================
  fastify.get('/bank-soal/:id/soal', {
    preHandler: [requireCapability('cbt.bank.view', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.listQuestions);

  fastify.post('/bank-soal/:id/soal', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.createQuestion);

  fastify.delete('/bank-soal/:id/soal', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.clearAllQuestions);

  fastify.post('/bank-soal/:id/soal/bulk-import', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.bulkImportQuestions);

  fastify.post('/bank-soal/parse-google-form', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.parseGoogleForm);

  fastify.put('/soal/:questionId', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.updateQuestion);

  fastify.delete('/soal/:questionId', {
    preHandler: [requireCapability('cbt.bank.manage', cbtGuruExempt), determineDataScope()],
  }, CbtBankSoalController.deleteQuestion);

  // ==========================================
  // 3. JADWAL UJIAN & SESI ROUTES
  // ==========================================
  fastify.get('/jadwal', {
    preHandler: [requireCapability('cbt.jadwal.view', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.list);

  fastify.get('/jadwal/for-rapor-pull', {
    preHandler: [requireCapability('cbt.jadwal.view', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.getSessionsForRaporPull);

  fastify.get('/jadwal/:id', {
    preHandler: [requireCapability('cbt.jadwal.view', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.getById);

  fastify.post('/jadwal', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.create);

  fastify.post('/jadwal/bulk-create', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.bulkCreate);

  fastify.post('/jadwal/bulk-delete', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.bulkDelete);

  fastify.post('/jadwal/bulk-monitoring-action', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'cbt.sesi.monitor'], cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.bulkMonitoringAction);

  fastify.post('/jadwal/send-tokens-wa', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'cbt.sesi.monitor'], cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.sendTokensToProctorsWa);

  fastify.patch('/jadwal/bulk-plotting', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.bulkUpdatePlotting);

  fastify.put('/jadwal/:id', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.update);

  fastify.delete('/jadwal/:id', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.delete);

  fastify.post('/jadwal/:id/regenerate-token', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'cbt.sesi.monitor'], cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.regenerateToken);

  fastify.post('/jadwal/:id/activate', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'cbt.sesi.monitor'], cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.activate);

  fastify.post('/jadwal/:id/pause', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'cbt.sesi.monitor'], cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.pause);

  fastify.post('/jadwal/:id/complete', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'cbt.sesi.monitor'], cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.complete);

  // Live Proctor & Participant Monitoring
  fastify.get('/jadwal/:id/peserta', {
    preHandler: [requireCapability('cbt.sesi.monitor', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.getPesertaList);

  fastify.post('/jadwal/:id/peserta/:siswaId/reset', {
    preHandler: [requireCapability('cbt.sesi.monitor', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.resetPeserta);

  fastify.post('/jadwal/:id/peserta/:siswaId/block-absent', {
    preHandler: [requireCapability('cbt.sesi.monitor', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.blockAbsentPeserta);

  fastify.post('/jadwal/:id/peserta/:siswaId/dispensasi', {
    preHandler: [requireCapability('cbt.sesi.monitor', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.grantDispensasiTerlambat);

  fastify.get('/jadwal/:id/peserta/:siswaId/essay', {
    preHandler: [requireCapability(['cbt.sesi.monitor', 'cbt.jadwal.manage', 'cbt.bank.manage'], cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.getEssayGradingDetail);

  fastify.post('/jadwal/:id/peserta/:siswaId/grade-essay', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'cbt.bank.manage', 'cbt.sesi.monitor'], cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.gradeEssayAnswers);

  fastify.post('/jadwal/:id/transfer-rapor', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.transferToRapor);

  fastify.post('/jadwal/:id/clear-rapor-slot', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.clearRaporSlot);

  fastify.post('/jadwal/:id/merge-remedial', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.mergeRemedialSessions);

  fastify.get('/jadwal/:id/remedial-history', {
    preHandler: [requireCapability('cbt.sesi.monitor', cbtGuruExempt), determineDataScope()],
  }, CbtJadwalController.getRemedialHistory);

  // ==========================================
  // 4. STUDENT EXAM ENGINE ROUTES
  // ==========================================
  fastify.get('/engine/my-exams', {
    preHandler: [requireCapability('cbt.exam.take', cbtStudentExempt), determineDataScope()],
  }, CbtTestEngineController.getMyExams);

  fastify.get('/engine/jadwal/:jadwalId/bundle', {
    preHandler: [requireCapability('cbt.exam.take', cbtStudentExempt), determineDataScope()],
  }, CbtTestEngineController.getEncryptedBundle);

  fastify.post('/engine/verify-token', {
    preHandler: [requireCapability('cbt.exam.take', cbtStudentExempt), determineDataScope()],
  }, CbtTestEngineController.verifyToken);

  fastify.post('/engine/start', {
    preHandler: [requireCapability('cbt.exam.take', cbtStudentExempt), determineDataScope()],
  }, CbtTestEngineController.startSession);

  fastify.post('/engine/jadwal/:jadwalId/sync', {
    preHandler: [requireCapability('cbt.exam.take', cbtStudentExempt), determineDataScope()],
  }, CbtTestEngineController.syncAnswers);

  fastify.post('/engine/jadwal/:jadwalId/violation', {
    preHandler: [requireCapability('cbt.exam.take', cbtStudentExempt), determineDataScope()],
  }, CbtTestEngineController.recordViolation);

  fastify.post('/engine/jadwal/:jadwalId/submit', {
    preHandler: [requireCapability('cbt.exam.take', cbtStudentExempt), determineDataScope()],
  }, CbtTestEngineController.submitFinal);

  // ==========================================
  // 5. DENAH SPASIAL RUANG UJIAN (CBT)
  // ==========================================
  fastify.get('/denah', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'sarpras.denah.view', 'cbt.denah.view'], cbtDenahViewExempt), determineDataScope()],
  }, DenahSpasialController.list);

  fastify.get('/denah/:id', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'sarpras.denah.view', 'cbt.denah.view'], cbtDenahViewExempt), determineDataScope()],
  }, DenahSpasialController.getById);

  fastify.post('/denah', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'sarpras.denah.manage', 'cbt.denah.manage'], cbtGuruExempt), determineDataScope()],
  }, DenahSpasialController.create);

  fastify.put('/denah/:id', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'sarpras.denah.manage', 'cbt.denah.manage'], cbtGuruExempt), determineDataScope()],
  }, DenahSpasialController.update);

  fastify.delete('/denah/:id', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'sarpras.denah.manage', 'cbt.denah.manage'], cbtGuruExempt), determineDataScope()],
  }, DenahSpasialController.delete);

  fastify.post('/denah/:id/clone', {
    preHandler: [requireCapability(['cbt.jadwal.manage', 'sarpras.denah.manage', 'cbt.denah.manage'], cbtGuruExempt), determineDataScope()],
  }, DenahSpasialController.clone);

  // ==========================================
  // 6. CBT EVENT SETTINGS & HIERARCHY ROUTES
  // ==========================================
  fastify.get('/settings/events', {
    preHandler: [requireCapability('cbt.jadwal.view', cbtDenahViewExempt), determineDataScope()],
  }, CbtSettingsController.getEventsSummary);

  fastify.post('/settings/events', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtSettingsController.upsertEvent);

  fastify.post('/settings/events/set-active', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtSettingsController.setActiveEvent);

  fastify.post('/settings/events/close-active', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtSettingsController.closeActiveEvent);

  fastify.post('/settings/events/rollover', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtSettingsController.rolloverEvent);

  fastify.delete('/settings/events/:id', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtSettingsController.deleteEvent);

  fastify.get('/settings/nudge-history', {
    preHandler: [requireCapability('cbt.jadwal.view', cbtGuruExempt), determineDataScope()],
  }, CbtSettingsController.getNudgeHistory);

  fastify.post('/settings/nudge-history', {
    preHandler: [requireCapability('cbt.jadwal.view', cbtGuruExempt), determineDataScope()],
  }, CbtSettingsController.recordNudge);

  fastify.post('/settings/events/:eventId/kandidat-broadcast-wa', {
    preHandler: [requireCapability('cbt.jadwal.manage', cbtGuruExempt), determineDataScope()],
  }, CbtSettingsController.broadcastKandidatWa);
}
