import { siswaController } from '../controllers/siswa.controller';
import { requireCapability } from '@/middlewares/requireCapability';
import { organizationalScopeMiddleware } from '@/middlewares/organizationalScope';
import { determineDataScope } from '@/middlewares/dataScope';
import { RoleName } from '../../../../constants/enums';
import { authorizationService } from '@/modules/auth/services/authorization.service';

export default async function siswaRoutes(fastify: any) {
  // GET /siswa/me - Get logged in student profile
  fastify.get('/me', {
    preHandler: [
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getSiswaMe(request, reply);
  });

  // PUT /siswa/me - Update logged in student profile
  fastify.put('/me', {
    preHandler: [
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.updateSiswaMe(request, reply);
  });

  // POST /siswa/telemetry - Record student mobile app installation and telemetry
  fastify.post('/telemetry', {
    preHandler: [
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.recordAppTelemetry(request, reply);
  });

  // GET /siswa/telemetry/stats - Get telemetry install statistics
  fastify.get('/telemetry/stats', {
    preHandler: [
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getAppTelemetryStats(request, reply);
  });

  // GET /siswa/biodata-analytics - Analitik kelengkapan biodata siswa per rombel
  fastify.get('/biodata-analytics', {
    preHandler: [
        requireCapability('academic.students.view.list'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getBiodataAnalytics(request, reply);
  });

  // GET /siswa - Get all siswa (Scoped)
  fastify.get('/', {
    preHandler: [
        requireCapability('academic.students.view.list', { exemptRoles: [RoleName.SISWA] }),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getAllSiswa(request, reply);
  });

  // GET /siswa/export - Export scoped siswa
  fastify.get('/export', {
    preHandler: [
        requireCapability('academic.students.view.list'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.exportToExcel(request, reply);
  });

  // GET /siswa/kelas-awal-candidates - Multi-jenjang & ProgramKeahlian graph candidates for "Diterima di Kelas"
  fastify.get('/kelas-awal-candidates', {
    preHandler: [
        requireCapability('academic.students.view.list'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    try {
      const tenantId = request.tenantId || request.user?.tenant_id;
      const kelasId = (request.query as any)?.kelas_id || null;
      const { getKelasAwalCandidatesForKelas } = await import('../services/helpers/kelas-awal.helper');
      const data = await getKelasAwalCandidatesForKelas(tenantId, kelasId);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat kandidat kelas awal' });
    }
  });

  // PATCH /siswa/bulk-kelas-awal - Set kelas_awal_id (FK -> Kelas) for 1 student or entire rombel
  fastify.patch('/bulk-kelas-awal', {
    preHandler: [
        requireCapability('academic.students.edit.profile'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    try {
      const tenantId = request.tenantId || request.user?.tenant_id;
      const body = (request.body as any) || {};
      const siswaIds: string[] = Array.isArray(body.siswa_ids) ? body.siswa_ids.filter(Boolean) : [];
      const kelasId: string | null = body.kelas_id || null;
      const kelasAwalId: string | null = body.kelas_awal_id || null;
      const onlyEmpty: boolean = Boolean(body.only_empty);

      if (!siswaIds.length && !kelasId) {
        return reply.status(400).send({ success: false, message: 'siswa_ids atau kelas_id wajib diisi.' });
      }

      const { prisma } = await import('@/utils/prisma');
      let resolvedKelasNama: string | null = null;
      if (kelasAwalId) {
        const targetKelas = await prisma.kelas.findFirst({
          where: { id: kelasAwalId, tenant_id: tenantId },
          select: { id: true, nama_kelas: true },
        });
        if (!targetKelas) {
          return reply.status(404).send({ success: false, message: 'Kelas awal yang dipilih tidak ditemukan.' });
        }
        resolvedKelasNama = targetKelas.nama_kelas;
      }

      const where: any = { tenant_id: tenantId };
      if (siswaIds.length > 0) {
        where.id = { in: siswaIds };
      } else if (kelasId) {
        where.kelas_id = kelasId;
      }
      if (onlyEmpty) {
        where.kelas_awal_id = null;
      }

      const updated = await prisma.siswa.updateMany({
        where,
        data: { kelas_awal_id: kelasAwalId },
      });

      return reply.send({
        success: true,
        data: {
          updated_count: updated.count,
          kelas_awal_id: kelasAwalId,
          kelas_awal: resolvedKelasNama,
        },
        message: `Kelas awal berhasil diperbarui untuk ${updated.count} siswa.`,
      });
    } catch (err: any) {
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memperbarui kelas awal siswa' });
    }
  });

  // POST /siswa/normalize-wa-phones - Normalize WA phone numbers mass
  fastify.post('/normalize-wa-phones', {
    preHandler: [
        requireCapability('academic.students.edit.profile'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.normalizeWaPhones(request, reply);
  });

  // POST /siswa/bulk-reset-password - Mass reset/generate student passwords
  fastify.post('/bulk-reset-password', {
    preHandler: [
        requireCapability('academic.students.manage'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.bulkResetPassword(request, reply);
  });

  // POST /siswa/bulk-reset-password/count - Preview student count for bulk reset
  fastify.post('/bulk-reset-password/count', {
    preHandler: [
        requireCapability('academic.students.manage'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.countBulkResetTarget(request, reply);
  });

  // GET /siswa/:id/history - Get siswa academic history
  fastify.get('/:id/history', {
    preHandler: [
        requireCapability('academic.students.view.history', { exemptRoles: [RoleName.SISWA] }),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getSiswaHistory(request, reply);
  });

  // GET /siswa/:id - Get siswa by ID
  fastify.get('/:id', {
    preHandler: [
        requireCapability('academic.students.view.detail', { exemptRoles: [RoleName.SISWA] }),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getSiswaById(request, reply);
  });

  // POST /siswa/:id/send-access - Send Parent App access
  fastify.post('/:id/send-access', {
    preHandler: [
        requireCapability([
          'academic.students.send.access.token',
          'academic.homeroom.manage',
          'academic.manage.wali.kelas'
        ]),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.sendParentAccess(request, reply);
  });

  // POST /siswa - Create new siswa
  fastify.post('/', {
    preHandler: [
        requireCapability('academic.students.create'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.createSiswa(request, reply);
  });

  // PUT /siswa/:id - Update siswa
  fastify.put('/:id', {
    preHandler: [
        requireCapability('academic.students.update', { exemptRoles: [RoleName.SISWA] }),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.updateSiswa(request, reply);
  });

  // DELETE /siswa/all - Delete ALL siswa (Bulk)
  fastify.delete('/all', {
    preHandler: [
        requireCapability('academic.students.delete'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.deleteAll(request, reply);
  });

  // DELETE /siswa/:id - Delete siswa
  fastify.delete('/:id', {
    preHandler: [
        requireCapability('academic.students.delete'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.deleteSiswa(request, reply);
  });

  // POST /siswa/bulk-status - Bulk update siswa status
  fastify.post('/bulk-status', {
    preHandler: [
        requireCapability('academic.students.update'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.bulkUpdateStatus(request, reply);
  });

  // POST /siswa/ppdb/map - Map PPDB (CALON) students to a class/rombel
  fastify.post('/ppdb/map', {
    preHandler: [
        requireCapability('academic.students.update'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.mapPpdbStudents(request, reply);
  });

  // GET /siswa/import/template
  fastify.get('/import/template', {
    preHandler: [
        requireCapability('academic.students.create'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getImportTemplate(request, reply);
  });

  // POST /siswa/import
  fastify.post('/import', {
    preHandler: [
        requireCapability('academic.students.create'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.importFromExcel(request, reply);
  });

  // POST /siswa/:id/rfid/generate
  fastify.post('/:id/rfid/generate', {
    preHandler: [
        requireCapability('academic.students.update'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.generateRfidForSiswa(request, reply);
  });

  // POST /siswa/rfid/generate-bulk
  fastify.post('/rfid/generate-bulk', {
    preHandler: [
        requireCapability('academic.students.update'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.generateRfidBulk(request, reply);
  });

  // POST /siswa/nis/generate-massal - Generate official patterned NIS for all students with temp NIS (1111xxxxx)
  fastify.post('/nis/generate-massal', {
    preHandler: [
        requireCapability('academic.students.update'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.generateNisMassal(request, reply);
  });

  // GET /siswa/nis/wizard-preview - Get kelas list with temp-NIS student counts for the NIS generation wizard
  fastify.get('/nis/wizard-preview', {
    preHandler: [
        requireCapability('academic.students.update'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getNisWizardPreview(request, reply);
  });

  // POST /siswa/rfid/bulk-pair - Pair RFID in bulk for a class
  fastify.post('/rfid/bulk-pair', {
    preHandler: [
        requireCapability('academic.students.update'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.pairRfidBulk(request, reply);
  });

  // POST /siswa/akademik/sync
  fastify.post('/akademik/sync', {
    preHandler: [
        requireCapability('academic.students.update'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.syncSiswaAkademik(request, reply);
  });

  // POST /siswa/akademik/check-status
  fastify.post('/akademik/check-status', {
    preHandler: [
        requireCapability('academic.students.view.detail', { exemptRoles: [RoleName.SISWA] }),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.checkAcademicStatus(request, reply);
  });

  fastify.get('/akademik/stats', {
    preHandler: [
        requireCapability('academic.students.view.list'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getAcademicRegistrationStats(request, reply);
  });

  // GET /siswa/tools/duplicates - Audit & deteksi duplikasi NIS dan NISN seluruh siswa
  fastify.get('/tools/duplicates', {
    preHandler: [
        requireCapability('academic.students.view.list'),
        organizationalScopeMiddleware,
        determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getDuplicateIdentifiers(request, reply);
  });

  const validateSiswaSelfOrAdmin = async (request: any, reply: any) => {
    const user = request.user;
    const roleName = user?.roleName || user?.Role?.name || user?.role?.name;
    const userId = user?.id || user?.userId;
    const { id: targetSiswaId } = request.params;

    if (roleName === RoleName.SISWA) {
      const isAuthorizedToUpdateOthers = await authorizationService.hasUserPermission(String(userId), 'academic.students.update');
      if (isAuthorizedToUpdateOthers) {
        return;
      }

      const siswaProfile = await fastify.prisma.siswa.findFirst({
        where: { user_id: userId }
      });
      if (!siswaProfile || siswaProfile.id !== targetSiswaId) {
        return reply.status(403).send({
          error: 'FORBIDDEN',
          message: 'Forbidden: Anda tidak diperbolehkan mengakses data siswa lain'
        });
      }
    }
  };

  // POST /siswa/:id/documents - Upload document
  fastify.post('/:id/documents', {
    preHandler: [
      requireCapability(['affairs.violations.report', 'academic.students.manage', 'correspondence.sign', 'academic.students.update', 'documents.upload'], { exemptRoles: [RoleName.SISWA] }),
      validateSiswaSelfOrAdmin,
      organizationalScopeMiddleware,
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.uploadSiswaDocument(request, reply);
  });

  // GET /siswa/:id/documents - List documents
  fastify.get('/:id/documents', {
    preHandler: [
      requireCapability(['academic.students.view.detail', 'documents.view.list'], { exemptRoles: [RoleName.SISWA] }),
      validateSiswaSelfOrAdmin,
      organizationalScopeMiddleware,
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getSiswaDocuments(request, reply);
  });

  // GET /siswa/:id/documents/:docId/download - Download single document
  fastify.get('/:id/documents/:docId/download', {
    preHandler: async (request: any, reply: any) => {
      const { id: siswaId, docId } = request.params;
      const doc = await fastify.prisma.siswaDocument.findFirst({
        where: { id: docId, siswa_id: siswaId },
        select: { kategori: true, mime_type: true }
      });
      // Foto profil siswa dapat diakses langsung oleh seluruh tampilan UI
      if (doc && (doc.kategori === 'FOTO' || doc.mime_type?.startsWith('image/'))) {
        return;
      }
      // Dokumen privat siswa tetap melewati verifikasi keamanan ketat (termasuk akses Guru BK untuk dokumentasi Home Visit / Asesmen)
      await requireCapability([
        'academic.students.view.detail',
        'documents.view.detail',
        'bk.cases.view.list',
        'bk.cases.view.detail',
        'bk.cases.manage',
        'bk.counseling.view.list',
        'affairs.violations.report',
      ], { exemptRoles: [RoleName.SISWA] })(request, reply);
      if (reply.sent) return;
      await validateSiswaSelfOrAdmin(request, reply);
    }
  }, async (request: any, reply: any) => {
    return siswaController.downloadSiswaDocument(request, reply);
  });

  // DELETE /siswa/:id/documents/:docId - Delete document
  fastify.delete('/:id/documents/:docId', {
    preHandler: [
      requireCapability(['affairs.violations.report', 'academic.students.manage', 'correspondence.sign', 'academic.students.update', 'documents.delete'], { exemptRoles: [RoleName.SISWA] }),
      validateSiswaSelfOrAdmin,
      organizationalScopeMiddleware,
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.deleteSiswaDocument(request, reply);
  });

  // GET /siswa/:id/timeline - Get student timeline
  fastify.get('/:id/timeline', {
    preHandler: [
      requireCapability('academic.students.view.detail', { exemptRoles: [RoleName.SISWA] }),
      organizationalScopeMiddleware,
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getSiswaTimeline(request, reply);
  });

  // POST /siswa/:id/complete-exit - Complete exit (upload Dapodik proof)
  fastify.post('/:id/complete-exit', {
    preHandler: [
      requireCapability('academic.students.manage'), // TU/Admin only
      organizationalScopeMiddleware,
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.completeSiswaExit(request, reply);
  });

  // GET /siswa/:id/exit-bundle - Get exit bundle ZIP
  fastify.get('/:id/exit-bundle', {
    preHandler: [
      requireCapability('academic.students.manage'), // TU/Admin only
      organizationalScopeMiddleware,
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return siswaController.getSiswaExitBundle(request, reply);
  });
}
