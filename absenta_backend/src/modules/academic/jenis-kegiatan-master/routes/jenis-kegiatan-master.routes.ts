import { jenisKegiatanMasterController } from '../controllers/jenis-kegiatan-master.controller';
import { requireCapability } from '../../../../middlewares/requireCapability';
import { determineDataScope } from '../../../../middlewares/dataScope';
import { RoleName } from '../../../../constants/enums';

export default async function jenisKegiatanMasterRoutes(fastify: any) {
  fastify.get('/grouped', {
    preHandler: [
      requireCapability('academic.activities.types.view', { exemptRoles: [RoleName.SISWA, RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.getGrouped(request, reply);
  });

  fastify.get('/', {
    preHandler: [
      requireCapability('academic.activities.types.view', { exemptRoles: [RoleName.SISWA, RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.getAll(request, reply);
  });


  fastify.get('/:id/struktur-organisasi', {
    preHandler: [
      requireCapability('academic.activities.types.view', { exemptRoles: [RoleName.SISWA, RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.getStrukturOrganisasi(request, reply);
  });

  fastify.put('/:id/struktur-organisasi', {
    preHandler: [
      requireCapability(['academic.activities.types.manage', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.updateStrukturOrganisasi(request, reply);
  });

  // Upload / Hapus Logo Resmi Organisasi / Ekstrakurikuler (Admin, Kesiswaan, & Pembina Eskul terkait)
  fastify.put('/:id/logo', {
    preHandler: [
      requireCapability(['academic.activities.types.manage', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.updateLogo(request, reply);
  });

  fastify.delete('/:id/logo', {
    preHandler: [
      requireCapability(['academic.activities.types.manage', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.removeLogo(request, reply);
  });

  // Jurnal Latihan & Dokumentasi per Eskul
  fastify.get('/:id/jurnal', {
    preHandler: [
      requireCapability('academic.activities.types.view', { exemptRoles: [RoleName.SISWA, RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.listJurnal(request, reply);
  });

  fastify.post('/:id/jurnal', {
    preHandler: [
      requireCapability(['academic.activities.types.manage', 'kesiswaan.schedules.create', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.createJurnal(request, reply);
  });

  fastify.put('/:id/jurnal/:jurnalId', {
    preHandler: [
      requireCapability(['academic.activities.types.manage', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.updateJurnal(request, reply);
  });

  fastify.delete('/:id/jurnal/:jurnalId', {
    preHandler: [
      requireCapability(['academic.activities.types.manage', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.deleteJurnal(request, reply);
  });

  // Program Kerja & Agenda Event per Eskul
  fastify.get('/:id/proker', {
    preHandler: [
      requireCapability('academic.activities.types.view', { exemptRoles: [RoleName.SISWA, RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.listProker(request, reply);
  });

  fastify.post('/:id/proker', {
    preHandler: [
      requireCapability(['academic.activities.types.manage', 'kesiswaan.schedules.create', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.createProker(request, reply);
  });

  fastify.put('/:id/proker/:prokerId', {
    preHandler: [
      requireCapability(['academic.activities.types.manage', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.updateProker(request, reply);
  });

  fastify.delete('/:id/proker/:prokerId', {
    preHandler: [
      requireCapability(['academic.activities.types.manage', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.deleteProker(request, reply);
  });

  fastify.get('/:id', {
    preHandler: [
      requireCapability('academic.activities.types.view', { exemptRoles: [RoleName.SISWA, RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.getById(request, reply);
  });

  const manageCaps = ['academic.activities.types.manage', 'kesiswaan.schedules.create', 'kesiswaan.schedules.update'];

  fastify.post('/sync-defaults', {
    preHandler: [
      requireCapability(manageCaps),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.syncDefaults(request, reply);
  });

  fastify.post('/generate-jurusan', {
    preHandler: [
      requireCapability(manageCaps),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.generateJurusanEskul(request, reply);
  });

  fastify.post('/', {
    preHandler: [
      requireCapability(manageCaps),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.create(request, reply);
  });

  fastify.put('/:id', {
    preHandler: [
      requireCapability(manageCaps),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.update(request, reply);
  });

  fastify.patch('/:id/registration-lock', {
    preHandler: [
      requireCapability(['academic.activities.types.manage', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.setRegistrationLock(request, reply);
  });

  fastify.delete('/:id', {
    preHandler: [
      requireCapability(manageCaps),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.remove(request, reply);
  });
}
