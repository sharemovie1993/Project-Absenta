import { NilaiController } from '../controllers/nilai.controller';
import { requireCapability } from '../../../middlewares/requireCapability';
import { determineDataScope } from '@/middlewares/dataScope';

export default async function nilaiRoutes(fastify: any) {
  // Jenis Penilaian Master (Admin / Kurikulum level)
  fastify.get('/jenis', { preHandler: [requireCapability('academic.subjects.view.list'), determineDataScope()]}, NilaiController.getAllJenis);
  fastify.post('/jenis', { preHandler: [requireCapability('academic.manage.academic'), determineDataScope()]}, NilaiController.createJenis);
  fastify.put('/jenis/:id', { preHandler: [requireCapability('academic.manage.academic'), determineDataScope()]}, NilaiController.updateJenis);
  fastify.delete('/jenis/:id', { preHandler: [requireCapability('academic.manage.academic'), determineDataScope()]}, NilaiController.deleteJenis);

  // Nilai Siswa (Guru level / KBM)
  fastify.get('/', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getNilai);
  fastify.post('/', { preHandler: [requireCapability(['academic.schedules.manage', 'academic.homeroom.manage', 'academic.teaching.manage']), determineDataScope()]}, NilaiController.upsertNilai);
  fastify.post('/bulk', { preHandler: [requireCapability(['academic.schedules.manage', 'academic.homeroom.manage', 'academic.teaching.manage']), determineDataScope()]}, NilaiController.upsertBulkNilai);
  fastify.post('/sumatif-batch', { preHandler: [requireCapability(['academic.schedules.manage', 'academic.homeroom.manage', 'academic.teaching.manage']), determineDataScope()]}, NilaiController.upsertBatchSumatif);
  fastify.get('/team-teaching-context', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getTeamTeachingContext);
  fastify.get('/edit-policy', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getEditPolicy);
  fastify.get('/change-logs', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getChangeLogs);
  fastify.get('/kkm', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getSubjectKkm);
  fastify.put('/kkm', { preHandler: [requireCapability('academic.schedules.manage'), determineDataScope()]}, NilaiController.upsertSubjectKkm);
  fastify.get('/export-erafor', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.exportErapor);
  fastify.get('/export-erapor-kemendikbud', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.exportEraporKemendikbud);
  fastify.get('/progress', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getTeacherProgress);
  fastify.get('/monitoring/guru', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getSchoolWideTeacherProgress);
  fastify.get('/monitoring/broadcast-config', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getBroadcastConfig);
  fastify.put('/monitoring/broadcast-config', { preHandler: [requireCapability('academic.manage.academic'), determineDataScope()]}, NilaiController.saveBroadcastConfig);
  fastify.post('/monitoring/broadcast-send', { preHandler: [requireCapability('academic.manage.academic'), determineDataScope()]}, NilaiController.sendBroadcastNow);
  fastify.get('/monitoring/kelas/:kelas_id', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getClassSubjectProgress);
  fastify.post('/import', { preHandler: [requireCapability('academic.schedules.manage'), determineDataScope()]}, NilaiController.importNilai);
  fastify.get('/import/template', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.downloadTemplate);

  // Radar Remedial (Early Detection Hub)
  fastify.get('/radar-remedial', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getRadarRemedial);
  fastify.post('/radar-remedial/submit', { preHandler: [requireCapability('academic.schedules.manage'), determineDataScope()]}, NilaiController.submitRemedialSingle);

  // Matriks Pola Nilai Lintas Semester (Multi-Tenant & Multi-Jenjang)
  fastify.get('/matrix-lintas-semester', { preHandler: [requireCapability('academic.teaching.view'), determineDataScope()]}, NilaiController.getMatrixLintasSemester);
}

