import { AttendanceStagingController } from '../controllers/attendance-staging.controller';

export default async function attendanceStagingRoutes(fastify: any) {
  // Guard otentikasi
  fastify.addHook('preHandler', async (req: any, reply: any) => {
    if (!req.user) {
      return reply.status(401).send({ success: false, message: 'Unauthorized' });
    }
  });

  // GET /attendance/staging/guard-status - Cek status Guard Event Resmi Staging & Backfill
  fastify.get('/guard-status', AttendanceStagingController.getGuardStatus);

  // PUT /attendance/staging/guard-status - Aktifkan / Nonaktifkan Guard Event Resmi (Admin Only)
  fastify.put('/guard-status', AttendanceStagingController.updateGuardStatus);

  // POST /attendance/staging/fetch - Unduh spreadsheet & simpan lembar ke staging
  fastify.post('/fetch', AttendanceStagingController.fetchSheet);

  // POST /attendance/staging/manual-backfill - Buat sesi & presensi via input UI manual multi-tanggal
  fastify.post('/manual-backfill', AttendanceStagingController.createManualBackfill);

  // POST /attendance/staging/manual-backfill/rollback-preview - Pratinjau sesi & absen yang akan dihapus (Dry-Run)
  fastify.post('/manual-backfill/rollback-preview', AttendanceStagingController.previewRollbackManualBackfill);

  // POST /attendance/staging/manual-backfill/rollback - Hapus massal sesi & presensi backfill multi-tanggal/multi-kelas
  fastify.post('/manual-backfill/rollback', AttendanceStagingController.executeRollbackManualBackfill);

  // GET /attendance/staging/kbm-assignments - Daftar penugasan (Kelas, Mapel) guru untuk Backfill KBM
  fastify.get('/kbm-assignments', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const actor = { ...req.user, organizationalScope: req.organizationalScope };
      const { KbmManualBackfillService } = await import('../services/kbm-manual-backfill.service');
      const data = await KbmManualBackfillService.getAssignments(tenantId, actor);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(err?.statusCode || 500).send({ success: false, message: err?.message || 'Gagal memuat penugasan KBM' });
    }
  });

  // GET /attendance/staging/kbm-dates - Tanggal pertemuan KBM efektif (filter jadwal, libur, PKL/CBT, & sesi eksisting)
  fastify.get('/kbm-dates', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const actor = { ...req.user, organizationalScope: req.organizationalScope };
      const q = (req.query as any) || {};
      const { KbmManualBackfillService } = await import('../services/kbm-manual-backfill.service');
      const data = await KbmManualBackfillService.getKbmDates(tenantId, actor, {
        kelas_id: q.kelas_id,
        mapel_id: q.mapel_id,
        start_date: q.start_date,
        end_date: q.end_date,
      });
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal memuat tanggal pertemuan KBM' });
    }
  });

  // POST /attendance/staging/kbm-manual-backfill - Commit Backfill Presensi KBM Siswa berbasis pengecualian non-hadir
  fastify.post('/kbm-manual-backfill', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const actor = { ...req.user, organizationalScope: req.organizationalScope };
      const { KbmManualBackfillService } = await import('../services/kbm-manual-backfill.service');
      const data = await KbmManualBackfillService.commitManualBackfill(tenantId, actor, req.body || {});
      return reply.send({
        success: true,
        data,
        message: `Backfill KBM berhasil: ${data.created_sessions} sesi dibuat (${data.total_hadir} Hadir, ${data.total_exceptions} Non-Hadir).`,
      });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({
        success: false,
        code: err?.code,
        message: err?.message || 'Gagal menyimpan backfill KBM',
      });
    }
  });

  // GET /attendance/staging/kbm-backfill-progress - Monitoring progres pengisian backfill KBM 1 semester per guru & kelas-mapel
  fastify.get('/kbm-backfill-progress', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const actor = { ...req.user, organizationalScope: req.organizationalScope };
      const q = (req.query as any) || {};
      const { KbmManualBackfillService } = await import('../services/kbm-manual-backfill.service');
      const data = await KbmManualBackfillService.getBackfillProgress(tenantId, actor, {
        start_date: q.start_date || undefined,
        end_date: q.end_date || undefined,
        mine_only: String(q.mine_only || '').toLowerCase() === 'true',
        leaderboard: String(q.leaderboard || '').toLowerCase() === 'true',
      });
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({
        success: false,
        message: err?.message || 'Gagal memuat progres backfill KBM guru',
      });
    }
  });

  // GET /attendance/staging/kbm-guru-dates - Daftar guru & tanggal efektif KBM untuk Backfill Guru oleh Kurikulum
  fastify.get('/kbm-guru-dates', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const actor = { ...req.user, organizationalScope: req.organizationalScope };
      const q = (req.query as any) || {};
      const { KbmGuruBackfillService } = await import('../services/kbm-guru-backfill.service');
      const data = await KbmGuruBackfillService.getScheduledDates(tenantId, actor, {
        start_date: q.start_date,
        end_date: q.end_date,
        guru_id: q.guru_id || undefined,
      });
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({
        success: false,
        message: err?.message || 'Gagal memuat jadwal guru KBM',
      });
    }
  });

  // GET /attendance/staging/kbm-guru-backfill-progress - Monitoring progres Backfill Kehadiran Guru KBM (Kurikulum / Admin)
  fastify.get('/kbm-guru-backfill-progress', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const actor = { ...req.user, organizationalScope: req.organizationalScope };
      const q = (req.query as any) || {};
      const { KbmGuruBackfillService } = await import('../services/kbm-guru-backfill.service');
      const data = await KbmGuruBackfillService.getGuruBackfillProgress(tenantId, actor, {
        start_date: q.start_date || undefined,
        end_date: q.end_date || undefined,
      });
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({
        success: false,
        message: err?.message || 'Gagal memuat progres backfill kehadiran guru KBM',
      });
    }
  });

  // POST /attendance/staging/kbm-guru-backfill - Commit Backfill Kehadiran Guru KBM (Kurikulum / Admin)
  fastify.post('/kbm-guru-backfill', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const actor = { ...req.user, organizationalScope: req.organizationalScope };
      const { KbmGuruBackfillService } = await import('../services/kbm-guru-backfill.service');
      const data = await KbmGuruBackfillService.commitGuruBackfill(tenantId, actor, req.body || {});
      const updatedPart = data.updated_absen_guru > 0 ? `, ${data.updated_absen_guru} dikoreksi` : '';
      return reply.send({
        success: true,
        data,
        message: `Backfill Guru KBM berhasil: ${data.created_absen_guru} sesi baru${updatedPart} (${data.total_hadir} Hadir / ${data.total_jp_recorded} JP, ${data.total_exceptions} Non-Hadir).`,
      });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({
        success: false,
        code: err?.code,
        message: err?.message || 'Gagal menyimpan backfill kehadiran guru KBM',
      });
    }
  });

  // POST /attendance/staging/existing-matrix - Cek & tarik data presensi fisik yang sudah ada di DB untuk recheck
  fastify.post('/existing-matrix', AttendanceStagingController.getExistingMatrix);

  // GET /attendance/staging - List seluruh lembar staging
  fastify.get('/', AttendanceStagingController.listSheets);

  // GET /attendance/staging/class-options - Daftar kelas aktif di master untuk pemetaan
  fastify.get('/class-options', AttendanceStagingController.getClassOptions);

  // GET /attendance/staging/class-students/:kelasId - Ambil daftar siswa aktif dalam kelas
  fastify.get('/class-students/:kelasId', AttendanceStagingController.getClassStudents);

  // PUT /attendance/staging/:id/remap-class - Petakan ulang kelas master untuk 1 lembar staging
  fastify.put('/:id/remap-class', AttendanceStagingController.remapClass);

  // POST /attendance/staging/bulk-remap-classes - Petakan ulang kelas master massal
  fastify.post('/bulk-remap-classes', AttendanceStagingController.bulkRemapClasses);

  // GET /attendance/staging/:id - Rincian data 1 lembar staging
  fastify.get('/:id', AttendanceStagingController.getSheetDetail);

  // GET /attendance/staging/:id/students-mapping - Ambil data pemetaan siswa
  fastify.get('/:id/students-mapping', AttendanceStagingController.getStudentsMapping);

  // PUT /attendance/staging/:id/students-mapping - Simpan pemetaan manual siswa
  fastify.put('/:id/students-mapping', AttendanceStagingController.mapStudents);

  // POST /attendance/staging/:id/sync - Sinkronisasi 1 lembar ke presensi resmi
  fastify.post('/:id/sync', AttendanceStagingController.syncSheet);

  // POST /attendance/staging/bulk-sync - Sinkronisasi massal seluruh lembar terpilih
  fastify.post('/bulk-sync', AttendanceStagingController.bulkSync);

  // DELETE /attendance/staging/:id - Hapus 1 lembar staging
  fastify.delete('/:id', AttendanceStagingController.deleteSheet);

  // POST /attendance/staging/bulk-delete - Hapus massal lembar staging
  fastify.post('/bulk-delete', AttendanceStagingController.bulkDelete);
}
