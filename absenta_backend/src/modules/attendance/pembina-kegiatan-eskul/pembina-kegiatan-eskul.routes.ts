import { RoleName } from '@/constants/enums';
import { pembinaKegiatanEskulController } from './pembina-kegiatan-eskul.controller';
import { requireCapability } from '@/middlewares/requireCapability';
import { determineDataScope } from '@/middlewares/dataScope';

export async function pembinaKegiatanEskulRoutes(fastify: any) {
  // GET /api/attendance/pembina-kegiatan-eskul/guru-picker?search=
  fastify.get('/guru-picker', {
    preHandler: [requireCapability('attendance.schedules.view.list', { exemptRoles: [RoleName.SISWA, RoleName.GURU] }), determineDataScope()]
  }, pembinaKegiatanEskulController.getGuruList);

  // GET /api/attendance/pembina-kegiatan-eskul/:jenisKegiatanId
  fastify.get('/:jenisKegiatanId', {
    preHandler: [
      requireCapability(['attendance.schedules.view.list', 'kesiswaan.schedules.view.list'], { exemptRoles: [RoleName.SISWA, RoleName.GURU] }),
      determineDataScope()
    ]
  }, pembinaKegiatanEskulController.getPembinas);

  // POST /api/attendance/pembina-kegiatan-eskul/:jenisKegiatanId/add
  fastify.post('/:jenisKegiatanId/add', {
    preHandler: [
      requireCapability(['attendance.schedules.create', 'kesiswaan.schedules.create', 'kesiswaan.schedules.update']),
      determineDataScope()
    ]
  }, pembinaKegiatanEskulController.addPembinas);

  // DELETE /api/attendance/pembina-kegiatan-eskul/member/:pembinaId
  fastify.delete('/member/:pembinaId', {
    preHandler: [
      requireCapability(['attendance.schedules.delete', 'kesiswaan.schedules.delete', 'kesiswaan.schedules.update']),
      determineDataScope()
    ]
  }, pembinaKegiatanEskulController.removePembina);
}
