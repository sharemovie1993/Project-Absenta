import { ekologiController } from '../controllers/ekologi.controller';

async function requireStaffForEkologi(request: any, reply: any) {
  const role = String((request.user as any)?.role || '').toUpperCase();
  if (role === 'SISWA' || role === 'ORANG_TUA') {
    return reply.code(403).send({
      success: false,
      code: 'FORBIDDEN_STUDENT_ROLE',
      message: 'Akses pengelolaan Ekologi & Adiwiyata hanya untuk Koordinator, Wali Kelas, Guru, Kesiswaan, atau Admin.',
    });
  }
}

export async function ekologiRoutes(fastify: any) {
  // Config (dibaca Siswa & Staff, diubah hanya Staff)
  fastify.get('/config', ekologiController.getConfig);
  fastify.put('/config', { preHandler: [requireStaffForEkologi] }, ekologiController.updateConfig);

  // Portal Siswa
  fastify.get('/my-portal', ekologiController.getMyPortal);

  // Overview & Portofolio Adiwiyata
  fastify.get('/overview', { preHandler: [requireStaffForEkologi] }, ekologiController.getOverview);
  fastify.get('/portfolio-report', { preHandler: [requireStaffForEkologi] }, ekologiController.getPortfolioReport);

  // Master Zona
  fastify.get('/zonas', ekologiController.listZonas);
  fastify.post('/zonas', { preHandler: [requireStaffForEkologi] }, ekologiController.createZona);
  fastify.post('/zonas/auto-generate', { preHandler: [requireStaffForEkologi] }, ekologiController.autoGenerateZonas);
  fastify.patch('/zonas/:id', { preHandler: [requireStaffForEkologi] }, ekologiController.updateZona);
  fastify.delete('/zonas/:id', { preHandler: [requireStaffForEkologi] }, ekologiController.deleteZona);

  // Kader Adiwiyata
  fastify.get('/kaders', { preHandler: [requireStaffForEkologi] }, ekologiController.listKaders);
  fastify.post('/kaders', { preHandler: [requireStaffForEkologi] }, ekologiController.addKader);
  fastify.delete('/kaders/:id', { preHandler: [requireStaffForEkologi] }, ekologiController.removeKader);

  // Inspeksi Zona (Green Class)
  fastify.get('/inspeksi', { preHandler: [requireStaffForEkologi] }, ekologiController.listInspeksi);
  fastify.post('/inspeksi', { preHandler: [requireStaffForEkologi] }, ekologiController.upsertInspeksi);

  // Bank Sampah 3R
  fastify.get('/bank-sampah', { preHandler: [requireStaffForEkologi] }, ekologiController.listBankSampah);
  fastify.post('/bank-sampah', { preHandler: [requireStaffForEkologi] }, ekologiController.createBankSampah);
  fastify.delete('/bank-sampah/:id', { preHandler: [requireStaffForEkologi] }, ekologiController.deleteBankSampah);

  // Pohon Asuh & Kebun Sekolah (Siswa bisa lihat & rawat pohon asuh)
  fastify.get('/tanaman', ekologiController.listTanaman);
  fastify.post('/tanaman', ekologiController.createTanaman);
  fastify.patch('/tanaman/:id', ekologiController.updateTanaman);
  fastify.delete('/tanaman/:id', { preHandler: [requireStaffForEkologi] }, ekologiController.deleteTanaman);

  // Jurnal Aksi Ekologi (Siswa kirim aksi, Staff verifikasi)
  fastify.get('/aksi', ekologiController.listAksi);
  fastify.post('/aksi', ekologiController.createAksi);
  fastify.post('/aksi/verify', { preHandler: [requireStaffForEkologi] }, ekologiController.verifyAksi);

  // Rekap Semester & Rapor Kokurikuler
  fastify.get('/rekap', { preHandler: [requireStaffForEkologi] }, ekologiController.getRekap);
  fastify.post('/rekap/auto-generate', { preHandler: [requireStaffForEkologi] }, ekologiController.autoGenerateRekap);
  fastify.post('/rekap/save', { preHandler: [requireStaffForEkologi] }, ekologiController.saveSingleRekap);
  fastify.post('/rekap/lock', { preHandler: [requireStaffForEkologi] }, ekologiController.lockRekap);

  // Struktur Kepanitiaan Tim Ekologi (OrganizationalAssignment)
  fastify.get('/kepanitiaan', { preHandler: [requireStaffForEkologi] }, ekologiController.getKepanitiaan);
  fastify.post('/kepanitiaan/assign', { preHandler: [requireStaffForEkologi] }, ekologiController.assignPanitia);
  fastify.delete('/kepanitiaan/:id', { preHandler: [requireStaffForEkologi] }, ekologiController.removePanitia);
}
