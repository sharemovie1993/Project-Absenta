import { kaihController } from '../controllers/kaih.controller';

async function requireStaffForKaih(request: any, reply: any) {
  const role = String((request.user as any)?.role || '').toUpperCase();
  if (role === 'SISWA' || role === 'ORANG_TUA') {
    return reply.code(403).send({
      success: false,
      message: 'Akses monitoring 7 KAIH hanya untuk Wali Kelas, Guru/BK, Kesiswaan, atau Admin.',
    });
  }
}

export async function kaihRoutes(fastify: any) {
  // ─── PENGATURAN AKTIVASI PROGRAM (Bisa dibaca Siswa & Staff, diubah oleh Staff) ──
  fastify.get('/config', kaihController.getConfig);
  fastify.put('/config', { preHandler: [requireStaffForKaih] }, kaihController.updateConfig);

  // ─── PORTAL SISWA (Self Check-in & History) ────────────────────────────────
  fastify.get('/my-journal', kaihController.getMyJournal);
  fastify.post('/my-journal', kaihController.upsertMyJournal);

  // ─── MONITORING WALI KELAS, KESISWAAN, BK, KEPSEK, ADMIN ───────────────────
  fastify.get('/monitoring', { preHandler: [requireStaffForKaih] }, kaihController.getMonitoring);
  fastify.get('/students/:siswaId', { preHandler: [requireStaffForKaih] }, kaihController.getStudentDetail);
  fastify.post('/verify', { preHandler: [requireStaffForKaih] }, kaihController.verifyEntries);
  fastify.post('/rekap', { preHandler: [requireStaffForKaih] }, kaihController.saveRekap);
  fastify.post('/auto-generate', { preHandler: [requireStaffForKaih] }, kaihController.autoGenerateNarratives);
}
