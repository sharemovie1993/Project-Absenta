import {
  addKaderSchema,
  assignEkologiPanitiaSchema,
  autoGenerateRekapSchema,
  createAksiSchema,
  createBankSampahSchema,
  createTanamanSchema,
  createZonaSchema,
  lockRekapSchema,
  saveSingleRekapSchema,
  updateConfigSchema,
  updateTanamanSchema,
  updateZonaSchema,
  upsertInspeksiSchema,
  verifyAksiBatchSchema,
} from '../services/ekologi.schema';
import { ekologiService, EkologiServiceError } from '../services/ekologi.service';

function getTenantId(request: any): string {
  return (request as any).tenantId || (request.user as any)?.tenant_id || '';
}

function getUserId(request: any): string {
  return (request.user as any)?.id || '';
}

function sendError(reply: any, err: any, fallbackMessage: string) {
  if (err instanceof EkologiServiceError) {
    return reply.code(err.statusCode).send({
      success: false,
      code: err.code,
      message: err.message,
    });
  }
  return reply.code(400).send({
    success: false,
    code: 'EKOLOGI_BAD_REQUEST',
    message: err?.message || fallbackMessage,
  });
}

class EkologiController {
  // ── CONFIG ──────────────────────────────────────────────────────────────────
  async getConfig(request: any, reply: any) {
    try {
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await ekologiService.getConfig(getTenantId(request), q.tahun_pelajaran_id, q.semester_id);
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat pengaturan Ekologi.');
    }
  }

  async updateConfig(request: any, reply: any) {
    try {
      const parsed = updateConfigSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Pengaturan Ekologi tidak valid.',
          errors: parsed.error.flatten(),
        });
      }
      const data = await ekologiService.upsertConfig(getTenantId(request), parsed.data);
      return reply.send({ success: true, data, message: 'Pengaturan program Ekologi berhasil disimpan.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal menyimpan pengaturan Ekologi.');
    }
  }

  // ── OVERVIEW ────────────────────────────────────────────────────────────────
  async getOverview(request: any, reply: any) {
    try {
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await ekologiService.getOverview(getTenantId(request), {
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        semester_id: q.semester_id,
        kelas_id: q.kelas_id,
        jurusan_id: q.jurusan_id,
      });
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat ringkasan Ekologi.');
    }
  }

  // ── ZONA ────────────────────────────────────────────────────────────────────
  async listZonas(request: any, reply: any) {
    try {
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await ekologiService.listZonas(getTenantId(request), {
        kelas_id: q.kelas_id,
        jurusan_id: q.jurusan_id,
      });
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat daftar zona ekologi.');
    }
  }

  async createZona(request: any, reply: any) {
    try {
      const parsed = createZonaSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Data zona tidak valid.',
        });
      }
      const data = await ekologiService.createZona(getTenantId(request), parsed.data);
      return reply.code(201).send({ success: true, data, message: 'Zona ekologi berhasil ditambahkan.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal menambahkan zona ekologi.');
    }
  }

  async autoGenerateZonas(request: any, reply: any) {
    try {
      const body = (request.body || {}) as {
        include_bengkel?: boolean;
        include_sarpras?: boolean;
        include_umum_defaults?: boolean;
      };
      const data = await ekologiService.autoGenerateZonasFromKelas(getTenantId(request), body);
      return reply.send({
        success: true,
        data,
        message: `${data.created} zona ekologi baru dibuat (Kelas: ${data.breakdown.kelas}, Bengkel: ${data.breakdown.bengkel}, Sarpras: ${data.breakdown.sarpras}, Standar Adiwiyata: ${data.breakdown.standar_adiwiyata}).`,
      });
    } catch (err) {
      return sendError(reply, err, 'Gagal membuat zona ekologi otomatis.');
    }
  }

  async updateZona(request: any, reply: any) {
    try {
      const { id } = request.params as { id: string };
      const parsed = updateZonaSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ success: false, code: 'VALIDATION_ERROR', message: 'Data perubahan zona tidak valid.' });
      }
      const data = await ekologiService.updateZona(getTenantId(request), id, parsed.data);
      return reply.send({ success: true, data, message: 'Zona ekologi berhasil diperbarui.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal memperbarui zona.');
    }
  }

  async deleteZona(request: any, reply: any) {
    try {
      const { id } = request.params as { id: string };
      const data = await ekologiService.deleteZona(getTenantId(request), id);
      return reply.send({ success: true, data, message: 'Zona ekologi dinonaktifkan.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal menonaktifkan zona.');
    }
  }

  // ── KADER ADIWIYATA ─────────────────────────────────────────────────────────
  async listKaders(request: any, reply: any) {
    try {
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await ekologiService.listKaders(getTenantId(request), {
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        kelas_id: q.kelas_id,
        jurusan_id: q.jurusan_id,
      });
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat daftar Kader Adiwiyata.');
    }
  }

  async addKader(request: any, reply: any) {
    try {
      const parsed = addKaderSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ success: false, code: 'VALIDATION_ERROR', message: 'Data kader tidak valid.' });
      }
      const data = await ekologiService.addKader(getTenantId(request), parsed.data);
      return reply.code(201).send({ success: true, data, message: 'Kader Adiwiyata berhasil ditetapkan.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal menetapkan kader Adiwiyata.');
    }
  }

  async removeKader(request: any, reply: any) {
    try {
      const { id } = request.params as { id: string };
      const data = await ekologiService.removeKader(getTenantId(request), id);
      return reply.send({ success: true, data, message: 'Kader Adiwiyata berhasil dihapus.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal menghapus kader.');
    }
  }

  // ── INSPEKSI ZONA ───────────────────────────────────────────────────────────
  async listInspeksi(request: any, reply: any) {
    try {
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await ekologiService.listInspeksi(getTenantId(request), {
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        semester_id: q.semester_id,
        kelas_id: q.kelas_id,
        jurusan_id: q.jurusan_id,
        zona_id: q.zona_id,
      });
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat riwayat inspeksi zona.');
    }
  }

  async upsertInspeksi(request: any, reply: any) {
    try {
      const parsed = upsertInspeksiSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Data inspeksi zona tidak valid.',
        });
      }
      const data = await ekologiService.upsertInspeksi(getTenantId(request), getUserId(request), parsed.data);
      return reply.code(201).send({ success: true, data, message: 'Inspeksi zona berhasil disimpan.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal menyimpan inspeksi zona.');
    }
  }

  // ── BANK SAMPAH ─────────────────────────────────────────────────────────────
  async listBankSampah(request: any, reply: any) {
    try {
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await ekologiService.listBankSampah(getTenantId(request), {
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        semester_id: q.semester_id,
        kelas_id: q.kelas_id,
        jurusan_id: q.jurusan_id,
        siswa_id: q.siswa_id,
      });
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat log Bank Sampah.');
    }
  }

  async createBankSampah(request: any, reply: any) {
    try {
      const parsed = createBankSampahSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Data setoran Bank Sampah tidak valid.',
        });
      }
      const data = await ekologiService.createBankSampah(getTenantId(request), getUserId(request), parsed.data);
      return reply.code(201).send({ success: true, data, message: 'Setoran Bank Sampah berhasil dicatat.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal mencatat setoran Bank Sampah.');
    }
  }

  async deleteBankSampah(request: any, reply: any) {
    try {
      const { id } = request.params as { id: string };
      const data = await ekologiService.deleteBankSampah(getTenantId(request), id);
      return reply.send({ success: true, data, message: 'Log Bank Sampah berhasil dihapus.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal menghapus log Bank Sampah.');
    }
  }

  // ── TANAMAN & POHON ASUH ────────────────────────────────────────────────────
  async listTanaman(request: any, reply: any) {
    try {
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await ekologiService.listTanaman(getTenantId(request), {
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        kelas_id: q.kelas_id,
        jurusan_id: q.jurusan_id,
        siswa_id: q.siswa_id,
        kondisi: q.kondisi,
      });
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat data tanaman.');
    }
  }

  async createTanaman(request: any, reply: any) {
    try {
      const parsed = createTanamanSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Data tanaman tidak valid.',
        });
      }
      const data = await ekologiService.createTanaman(getTenantId(request), request.user, parsed.data);
      return reply.code(201).send({ success: true, data, message: 'Tanaman / Pohon Asuh berhasil dicatat.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal mencatat data tanaman.');
    }
  }

  async updateTanaman(request: any, reply: any) {
    try {
      const { id } = request.params as { id: string };
      const parsed = updateTanamanSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ success: false, code: 'VALIDATION_ERROR', message: 'Data perubahan tanaman tidak valid.' });
      }
      const data = await ekologiService.updateTanaman(getTenantId(request), request.user, id, parsed.data);
      return reply.send({ success: true, data, message: 'Kondisi tanaman berhasil diperbarui.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal memperbarui kondisi tanaman.');
    }
  }

  async deleteTanaman(request: any, reply: any) {
    try {
      const { id } = request.params as { id: string };
      const data = await ekologiService.deleteTanaman(getTenantId(request), id);
      return reply.send({ success: true, data, message: 'Data tanaman dihapus.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal menghapus data tanaman.');
    }
  }

  // ── JURNAL AKSI EKOLOGI & VERIFIKASI ────────────────────────────────────────
  async listAksi(request: any, reply: any) {
    try {
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await ekologiService.listAksi(getTenantId(request), request.user, {
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        semester_id: q.semester_id,
        kelas_id: q.kelas_id,
        jurusan_id: q.jurusan_id,
        status: q.status,
        aspek_prlh: q.aspek_prlh,
        myOnly: q.my_only === 'true',
      });
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat jurnal aksi ekologi.');
    }
  }

  async createAksi(request: any, reply: any) {
    try {
      const parsed = createAksiSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Data jurnal aksi ekologi tidak valid.',
        });
      }
      const data = await ekologiService.createAksi(getTenantId(request), request.user, parsed.data);
      return reply.code(201).send({ success: true, data, message: 'Jurnal aksi ekologi berhasil dikirim!' });
    } catch (err) {
      return sendError(reply, err, 'Gagal mengirim jurnal aksi ekologi.');
    }
  }

  async verifyAksi(request: any, reply: any) {
    try {
      const parsed = verifyAksiBatchSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ success: false, code: 'VALIDATION_ERROR', message: 'Payload verifikasi aksi tidak valid.' });
      }
      const data = await ekologiService.verifyAksiBatch(getTenantId(request), getUserId(request), parsed.data);
      return reply.send({
        success: true,
        data,
        message: `${data.updated_count} jurnal aksi berhasil diperbarui menjadi ${data.status}.`,
      });
    } catch (err) {
      return sendError(reply, err, 'Gagal memverifikasi jurnal aksi.');
    }
  }

  // ── PORTAL SISWA ────────────────────────────────────────────────────────────
  async getMyPortal(request: any, reply: any) {
    try {
      const data = await ekologiService.getMyPortal(getTenantId(request), request.user);
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat portal Ekologi siswa.');
    }
  }

  // ── REKAP SEMESTER, LOCK, & PORTOFOLIO ──────────────────────────────────────
  async getRekap(request: any, reply: any) {
    try {
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await ekologiService.getRekap(getTenantId(request), {
        kelas_id: q.kelas_id,
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        semester_id: q.semester_id,
      });
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat rekap penilaian Ekologi.');
    }
  }

  async autoGenerateRekap(request: any, reply: any) {
    try {
      const parsed = autoGenerateRekapSchema.safeParse(request.body || {});
      if (!parsed.success) {
        return reply.code(400).send({ success: false, code: 'VALIDATION_ERROR', message: 'Parameter generate tidak valid.' });
      }
      const data = await ekologiService.autoGenerateRekap(getTenantId(request), parsed.data);
      return reply.send({
        success: true,
        data,
        message: `Berhasil menyusun nilai & narasi Ekologi untuk ${data.generated} siswa${
          data.skipped_locked > 0 ? ` (${data.skipped_locked} terkunci dilewati)` : ''
        }.`,
      });
    } catch (err) {
      return sendError(reply, err, 'Gagal menyusun nilai otomatis Ekologi.');
    }
  }

  async saveSingleRekap(request: any, reply: any) {
    try {
      const parsed = saveSingleRekapSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ success: false, code: 'VALIDATION_ERROR', message: 'Data rekap Ekologi tidak valid.' });
      }
      const data = await ekologiService.saveSingleRekap(getTenantId(request), parsed.data);
      return reply.send({ success: true, data, message: 'Narasi & predikat Ekologi siswa berhasil disimpan.' });
    } catch (err) {
      return sendError(reply, err, 'Gagal menyimpan rekap Ekologi siswa.');
    }
  }

  async lockRekap(request: any, reply: any) {
    try {
      const parsed = lockRekapSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ success: false, code: 'VALIDATION_ERROR', message: 'Payload kunci rekap tidak valid.' });
      }
      const data = await ekologiService.toggleLockRekap(getTenantId(request), parsed.data, getUserId(request));
      return reply.send({
        success: true,
        data,
        message: data.is_locked
          ? `Rekap Ekologi berhasil dikunci untuk ${data.updated} siswa.`
          : `Kunci rekap Ekologi dibuka untuk ${data.updated} siswa.`,
      });
    } catch (err) {
      return sendError(reply, err, 'Gagal mengubah status kunci rekap Ekologi.');
    }
  }

  async getPortfolioReport(request: any, reply: any) {
    try {
      const q = (request.query || {}) as Record<string, string | undefined>;
      const data = await ekologiService.getPortfolioReport(getTenantId(request), {
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        semester_id: q.semester_id,
        kelas_id: q.kelas_id,
        jurusan_id: q.jurusan_id,
      });
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat portofolio Adiwiyata sekolah.');
    }
  }

  // ── KEPANITIAAN TIM EKOLOGI (ORGANIZATIONAL ASSIGNMENT) ─────────────────────
  async getKepanitiaan(request: any, reply: any) {
    try {
      const data = await ekologiService.getKepanitiaan(getTenantId(request));
      return reply.send({ success: true, data });
    } catch (err) {
      return sendError(reply, err, 'Gagal memuat struktur kepanitiaan Ekologi.');
    }
  }

  async assignPanitia(request: any, reply: any) {
    try {
      const parsed = assignEkologiPanitiaSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Data penugasan kepanitiaan tidak valid.',
        });
      }
      const data = await ekologiService.assignPanitia(getTenantId(request), parsed.data);
      return reply.code(201).send({ success: true, data: data.assignment, message: data.message });
    } catch (err) {
      return sendError(reply, err, 'Gagal menetapkan anggota Tim Ekologi.');
    }
  }

  async removePanitia(request: any, reply: any) {
    try {
      const { id } = request.params as { id: string };
      const data = await ekologiService.removePanitia(getTenantId(request), id);
      return reply.send({ success: true, data, message: data.message });
    } catch (err) {
      return sendError(reply, err, 'Gagal menghapus anggota Tim Ekologi.');
    }
  }
}

export const ekologiController = new EkologiController();
