import { ClassroomService } from '../services/classroom.service';

export default async function classroomRoutes(fastify: any) {
  // 1. Daftar kelas/mapel (Siswa & Guru)
  fastify.get('/my-courses', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });

      const data = await ClassroomService.getMyCourses(tenantId, userId, {
        guru_id: req.query?.guru_id,
        tahun_pelajaran_id: req.query?.tahun_pelajaran_id,
        semester_id: req.query?.semester_id,
      });
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat daftar kelas.' });
    }
  });

  // 2. Aliran & detail ruang kelas
  fastify.get('/courses/:kelasId/:mapelId/stream', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      const { kelasId, mapelId } = req.params || {};
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });

      const data = await ClassroomService.getCourseStream(tenantId, userId, kelasId, mapelId, {
        tahun_pelajaran_id: req.query?.tahun_pelajaran_id,
        semester_id: req.query?.semester_id,
      });
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal memuat ruang kelas.' });
    }
  });

  // 3. Buat Pengumuman / Materi / Tugas (Multi-kelas)
  fastify.post('/items', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });

      const data = await ClassroomService.createItems(tenantId, userId, req.body || {});
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal membuat konten Classroom.' });
    }
  });

  // 3b. Daftar konten historis milik guru untuk di-reuse ke periode akademik berikutnya
  fastify.get('/reusable-items', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });

      const data = await ClassroomService.getReusableItems(tenantId, userId, String(req.query?.mapel_id || ''));
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal memuat daftar tugas sebelumnya.' });
    }
  });

  // 3c. Edit Pengumuman / Materi / Tugas (Guru)
  fastify.patch('/items/:itemId', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { itemId } = req.params || {};
      const data = await ClassroomService.updateItem(tenantId, userId, itemId, req.body || {});
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal memperbarui konten Classroom.' });
    }
  });

  // 4. Hapus / Arsipkan item (Guru)
  fastify.delete('/items/:itemId', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { itemId } = req.params || {};
      const data = await ClassroomService.deleteItem(tenantId, userId, itemId);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal menghapus konten.' });
    }
  });

  // 4b. Toggle Pin kiriman di Aliran Kelas (Guru)
  fastify.post('/items/:itemId/toggle-pin', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { itemId } = req.params || {};
      const data = await ClassroomService.togglePinItem(tenantId, userId, itemId);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal mengubah sematan.' });
    }
  });

  // 4c. Terbitkan Draft / Terjadwal sekarang juga (Guru)
  fastify.post('/items/:itemId/publish', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { itemId } = req.params || {};
      const data = await ClassroomService.publishDraftItem(tenantId, userId, itemId);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal menerbitkan konten.' });
    }
  });

  // 4d. Tanda "Sudah Dibaca" (Read Receipt) oleh Siswa
  fastify.post('/items/:itemId/read', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { itemId } = req.params || {};
      const data = await ClassroomService.markItemRead(tenantId, userId, itemId);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal menandai bacaan.' });
    }
  });

  // 4e. 1-Klik Pengingat ke Siswa Belum Kumpul (Guru)
  fastify.post('/items/:itemId/remind', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { itemId } = req.params || {};
      const target = req.body?.target === 'SISWA' || req.body?.target === 'ORTU' ? req.body.target : 'BOTH';
      const data = await ClassroomService.remindUnsubmittedStudents(tenantId, userId, itemId, target);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal mengirim pengingat.' });
    }
  });

  // 4f. Daftar soal PG dari Bank Soal CBT (Guru)
  fastify.get('/cbt-bank-questions', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const data = await ClassroomService.getCbtBankQuestions(tenantId, userId, String(req.query?.mapel_id || ''));
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal memuat Bank Soal CBT.' });
    }
  });

  // 4g. Matriks Rekap Nilai Kelas (Gradebook) untuk Guru
  fastify.get('/courses/:kelasId/:mapelId/gradebook', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { kelasId, mapelId } = req.params || {};
      const data = await ClassroomService.getCourseGradebook(tenantId, userId, kelasId, mapelId, {
        tahun_pelajaran_id: req.query?.tahun_pelajaran_id,
        semester_id: req.query?.semester_id,
      });
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal memuat Rekap Nilai.' });
    }
  });

  // 5. Siswa mengumpulkan jawaban tugas
  fastify.post('/items/:itemId/submit', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { itemId } = req.params || {};
      const data = await ClassroomService.submitAssignment(tenantId, userId, itemId, req.body || {});
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal menyerahkan tugas.' });
    }
  });

  // 6. Daftar pengumpulan seluruh siswa di 1 tugas (Guru)
  fastify.get('/items/:itemId/submissions', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { itemId } = req.params || {};
      const data = await ClassroomService.getItemSubmissions(tenantId, userId, itemId);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal memuat daftar pengumpulan.' });
    }
  });

  // 7. Penilaian tugas oleh Guru
  fastify.post('/submissions/:submissionId/grade', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { submissionId } = req.params || {};
      const data = await ClassroomService.gradeSubmission(tenantId, userId, submissionId, req.body || {});
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal menyimpan nilai.' });
    }
  });

  // 8. Sinkronisasi 1-klik nilai tugas ke Buku Nilai (Sumatif 1..4)
  fastify.post('/items/:itemId/sync-to-rapor', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { itemId } = req.params || {};
      const slot = Number(req.body?.sumatif_slot || 1);
      const data = await ClassroomService.syncItemToRapor(tenantId, userId, itemId, slot);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal menyinkronkan ke Buku Nilai.' });
    }
  });

  // 9. Komentar diskusi kelas
  fastify.post('/items/:itemId/comments', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const { itemId } = req.params || {};
      const data = await ClassroomService.addComment(tenantId, userId, itemId, req.body?.isi);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal mengirim komentar.' });
    }
  });

  // 10. Upload file lampiran tugas/materi (maks 10MB)
  fastify.post('/upload', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) return reply.status(401).send({ success: false, message: 'Sesi tidak valid.' });
      const filePart = await req.file();
      const attachment = await ClassroomService.saveUploadedFile(tenantId, filePart);
      return reply.send({ success: true, data: attachment });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal mengunggah berkas.' });
    }
  });
}
