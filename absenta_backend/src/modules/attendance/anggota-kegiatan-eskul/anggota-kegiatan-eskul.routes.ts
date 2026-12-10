import { RoleName } from '@/constants/enums';
import { anggotaKegiatanEskulController } from './anggota-kegiatan-eskul.controller';
import { requireCapability } from '@/middlewares/requireCapability';
import { determineDataScope } from '@/middlewares/dataScope';

export async function anggotaKegiatanEskulRoutes(fastify: any) {
  // GET /api/attendance/anggota-kegiatan-eskul/siswa-picker?search=&kelas_id=
  fastify.get('/siswa-picker', {
    preHandler: [requireCapability('attendance.schedules.view.list', { exemptRoles: [RoleName.SISWA, RoleName.GURU] }), determineDataScope()]
  }, anggotaKegiatanEskulController.getSiswaAkademikList);

  // GET /api/attendance/anggota-kegiatan-eskul/:jenisKegiatanId
  fastify.get('/:jenisKegiatanId', {
    preHandler: [
      requireCapability(['attendance.schedules.view.list', 'kesiswaan.schedules.view.list'], { exemptRoles: [RoleName.SISWA, RoleName.GURU] }),
      determineDataScope()
    ]
  }, anggotaKegiatanEskulController.getMembers);

  // POST /api/attendance/anggota-kegiatan-eskul/move
  fastify.post('/move', {
    preHandler: [
      requireCapability(['attendance.schedules.create', 'attendance.schedules.update', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, anggotaKegiatanEskulController.moveMembers);

  // POST /api/attendance/anggota-kegiatan-eskul/:jenisKegiatanId/pull
  fastify.post('/:jenisKegiatanId/pull', {
    preHandler: [
      requireCapability(['attendance.schedules.create', 'attendance.schedules.update', 'kesiswaan.schedules.create', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, anggotaKegiatanEskulController.pullMembers);

  // POST /api/attendance/anggota-kegiatan-eskul/:jenisKegiatanId/add
  fastify.post('/:jenisKegiatanId/add', {
    preHandler: [
      requireCapability(['attendance.schedules.create', 'kesiswaan.schedules.create', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, anggotaKegiatanEskulController.addMembers);

  // DELETE /api/attendance/anggota-kegiatan-eskul/member/:anggotaId
  fastify.delete('/member/:anggotaId', {
    preHandler: [
      requireCapability(['attendance.schedules.delete', 'kesiswaan.schedules.delete', 'kesiswaan.schedules.update'], { exemptRoles: [RoleName.GURU] }),
      determineDataScope()
    ]
  }, anggotaKegiatanEskulController.removeMember);
}
