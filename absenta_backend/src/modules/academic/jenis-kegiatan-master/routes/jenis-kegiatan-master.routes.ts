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

  fastify.delete('/:id', {
    preHandler: [
      requireCapability(manageCaps),
      determineDataScope()
    ]
  }, async (request: any, reply: any) => {
    return jenisKegiatanMasterController.remove(request, reply);
  });
}
