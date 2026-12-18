import { CbtJadwalService } from '../services/cbt-jadwal.service';
import { sendResponse, sendError } from '../../../utils/response';
import {
  createJadwalUjianSchema,
  updateJadwalUjianSchema,
  queryJadwalUjianSchema,
  transferNilaiRaporSchema,
  bulkPlottingJadwalSchema,
  bulkCreateJadwalSchema,
  gradeEssayAnswersSchema,
} from '../schemas/cbt.schema';
import { z } from 'zod';

export class CbtJadwalController {
  static async list(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const query = queryJadwalUjianSchema.parse(req.query);
      const result = await CbtJadwalService.list(tenant_id, query);
      return sendResponse(reply, 200, true, 'Daftar jadwal ujian berhasil diambil', result);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '));
      }
      return sendError(reply, 500, 'Gagal mengambil jadwal ujian', error);
    }
  }

  static async getById(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const result = await CbtJadwalService.getById(tenant_id, id);
      return sendResponse(reply, 200, true, 'Detail jadwal ujian berhasil diambil', result);
    } catch (error: any) {
      return sendError(reply, 404, error.message || 'Jadwal ujian tidak ditemukan');
    }
  }

  static async create(req: any, reply: any) {
    try {
      const { tenant_id, roleName, role } = req.user!;
      const userRole = roleName || (typeof role === 'string' ? role : role?.name);
      const parsed = createJadwalUjianSchema.parse(req.body);
      const result = await CbtJadwalService.create(tenant_id, parsed, userRole);
      return sendResponse(reply, 201, true, 'Jadwal ujian berhasil dibuat', result);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '));
      }
      return sendError(reply, 400, error.message || 'Gagal membuat jadwal ujian');
    }
  }

  static async update(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const parsed = updateJadwalUjianSchema.parse(req.body);
      const result = await CbtJadwalService.update(tenant_id, id, parsed, req.user);
      return sendResponse(reply, 200, true, 'Jadwal ujian berhasil diperbarui', result);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '));
      }
      return sendError(reply, error.statusCode || 400, error.message || 'Gagal memperbarui jadwal ujian');
    }
  }

  static async regenerateToken(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const result = await CbtJadwalService.regenerateToken(tenant_id, id, req.user);
      return sendResponse(reply, 200, true, 'Token ujian baru berhasil digenerate', result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal memperbarui token ujian');
    }
  }

  static async activate(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const result = await CbtJadwalService.activateJadwal(tenant_id, id, req.user);
      return sendResponse(reply, 200, true, 'Sesi ujian berhasil diaktifkan & bundle soal ter-cache', result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal mengaktifkan jadwal ujian');
    }
  }

  static async pause(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const result = await CbtJadwalService.pauseJadwal(tenant_id, id, req.user);
      return sendResponse(reply, 200, true, 'Sesi ujian berhasil dijeda', result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal menjeda jadwal ujian');
    }
  }

  static async complete(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const result = await CbtJadwalService.completeJadwal(tenant_id, id, req.user);
      return sendResponse(reply, 200, true, 'Sesi ujian berhasil diselesaikan', result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal menyelesaikan jadwal ujian');
    }
  }

  static async getPesertaList(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params; // jadwal_id
      const result = await CbtJadwalService.getPesertaList(tenant_id, id, req.query);
      return sendResponse(reply, 200, true, 'Daftar peserta ujian berhasil diambil', result);
    } catch (error: any) {
      return sendError(reply, 500, 'Gagal mengambil peserta ujian', error);
    }
  }

  static async resetPeserta(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id, siswaId } = req.params;
      const mode = req.body?.mode; // 'reconnect' | 'retake'
      const result = await CbtJadwalService.resetPeserta(tenant_id, id, siswaId, mode, req.user);
      const msg = mode === 'retake'
        ? 'Ujian siswa berhasil di-reset total dari nol untuk remedial/retake'
        : 'Sesi peserta berhasil di-reset untuk login ulang';
      return sendResponse(reply, 200, true, msg, result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal me-reset peserta ujian');
    }
  }

  static async blockAbsentPeserta(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id, siswaId } = req.params;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : undefined;
      const result = await CbtJadwalService.blockAbsentPeserta(tenant_id, id, siswaId, reason, req.user);
      return sendResponse(
        reply,
        200,
        true,
        'Peserta berhasil ditandai tidak hadir dan diblokir dari sesi ujian ini',
        result
      );
    } catch (error: any) {
      return sendError(reply, error.statusCode || 400, error.message || 'Gagal memblokir peserta tidak hadir');
    }
  }

  static async grantDispensasiTerlambat(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id, siswaId } = req.params;
      const result = await CbtJadwalService.grantDispensasiTerlambat(tenant_id, id, siswaId, req.user);
      return sendResponse(reply, 200, true, 'Dispensasi keterlambatan berhasil diberikan', result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal memberikan dispensasi keterlambatan');
    }
  }

  static async transferToRapor(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const parsed = transferNilaiRaporSchema.parse(req.body);
      const result = await CbtJadwalService.transferToRapor(tenant_id, id, parsed);
      return sendResponse(
        reply,
        200,
        true,
        `Berhasil mentransfer ${result.transferred_count} nilai siswa ke e-Rapor`,
        result
      );
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        const issues = (error as any).issues || error.errors || [];
        return sendError(reply, 400, issues.map((e: any) => e.message).join(', '));
      }
      return sendError(reply, 400, error.message || 'Gagal mentransfer nilai ke e-Rapor');
    }
  }

  static async clearRaporSlot(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const parsed = transferNilaiRaporSchema.parse(req.body);
      const result = await CbtJadwalService.clearRaporSlot(tenant_id, id, parsed);
      return sendResponse(
        reply,
        200,
        true,
        `Berhasil mengosongkan ${result.cleared_count} nilai pada slot tujuan e-Rapor`,
        result
      );
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        const issues = (error as any).issues || error.errors || [];
        return sendError(reply, 400, issues.map((e: any) => e.message).join(', '));
      }
      return sendError(reply, 400, error.message || 'Gagal mengosongkan slot nilai e-Rapor');
    }
  }

  static async mergeRemedialSessions(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const sourceJadwalId = req.body?.source_jadwal_id;
      if (!sourceJadwalId || typeof sourceJadwalId !== 'string') {
        return sendError(reply, 400, 'Parameter source_jadwal_id wajib diisi.');
      }
      const result = await CbtJadwalService.mergeRemedialSessions(tenant_id, id, sourceJadwalId);
      return sendResponse(
        reply,
        200,
        true,
        `Berhasil menggabungkan sesi remedial (${result.moved_count} dipindah, ${result.upgraded_count} nilai lebih tinggi dipakai).`,
        result
      );
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal menggabungkan sesi remedial');
    }
  }

  static async getRemedialHistory(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const result = await CbtJadwalService.getRemedialHistory(tenant_id, id);
      return sendResponse(reply, 200, true, 'Berhasil memuat rekap historis before-after remedial', result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal memuat historis remedial');
    }
  }

  static async getSessionsForRaporPull(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelas_id, mapel_id, tahun_pelajaran_id, semester_id } = req.query || {};
      const result = await CbtJadwalService.getSessionsForRaporPull(tenant_id, {
        kelas_id,
        mapel_id,
        tahun_pelajaran_id,
        semester_id,
      });
      return sendResponse(reply, 200, true, 'Berhasil memuat daftar sesi CBT untuk tarik nilai', result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal memuat sesi CBT');
    }
  }

  static async sendTokensToProctorsWa(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const jadwalIds: string[] = Array.isArray(req.body?.jadwal_ids) ? req.body.jadwal_ids : [];
      const customNote: string = typeof req.body?.custom_note === 'string' ? req.body.custom_note.trim() : '';
      if (jadwalIds.length === 0) {
        return sendError(reply, 400, 'Pilih minimal 1 jadwal ujian untuk dikirim ke pengawas');
      }
      const result = await CbtJadwalService.sendTokensToProctorsWa(tenant_id, jadwalIds, customNote);
      return sendResponse(
        reply,
        200,
        true,
        `Token berhasil dikirim via WA ke ${result.sent_count} pengawas`,
        result
      );
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal mengirim token ke pengawas via WA');
    }
  }

  static async bulkUpdatePlotting(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const parsed = bulkPlottingJadwalSchema.parse(req.body);
      const result = await CbtJadwalService.bulkUpdatePlotting(tenant_id, parsed.items);
      return sendResponse(
        reply,
        200,
        true,
        `Berhasil menyimpan ploting pengawas & ruang untuk ${result.updated_count} jadwal ujian`,
        result
      );
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        const issues = (error as any).issues || error.errors || [];
        return sendError(reply, 400, issues.map((e: any) => e.message).join(', '));
      }
      return sendError(reply, 400, error.message || 'Gagal menyimpan ploting massal pengawas');
    }
  }

  static async bulkCreate(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const parsed = bulkCreateJadwalSchema.parse(req.body);
      const result = await CbtJadwalService.bulkCreate(tenant_id, parsed.items);
      const parts: string[] = [];
      if (result.created_count > 0) parts.push(`${result.created_count} jadwal baru`);
      if ((result as any).updated_count > 0) parts.push(`${(result as any).updated_count} jadwal diperbarui`);

      const message =
        parts.length > 0
          ? `Berhasil memproses ${parts.join(' & ')} serentak`
          : (result as any).message || `Seluruh jadwal ujian sudah sesuai di database`;

      return sendResponse(
        reply,
        201,
        true,
        message,
        result
      );
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        const issues = (error as any).issues || error.errors || [];
        return sendError(reply, 400, issues.map((e: any) => e.message).join(', '));
      }
      return sendError(reply, 400, error.message || 'Gagal membuat jadwal ujian massal');
    }
  }

  static async delete(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const remedialOnly = String(req.query?.remedial_only || '').toLowerCase() === 'true';
      const result = await CbtJadwalService.delete(tenant_id, id, req.user, { remedialOnly });
      return sendResponse(reply, 200, true, result.message || 'Jadwal ujian berhasil dihapus', result);
    } catch (error: any) {
      return sendError(reply, error.statusCode || 400, error.message || 'Gagal menghapus jadwal ujian');
    }
  }

  static async bulkDelete(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const result = await CbtJadwalService.bulkDelete(tenant_id, req.body || {}, req.user);
      return sendResponse(reply, 200, true, result.message || 'Jadwal ujian berhasil dihapus', result);
    } catch (error: any) {
      return sendError(reply, error.statusCode || 400, error.message || 'Gagal menghapus jadwal ujian massal');
    }
  }

  static async bulkMonitoringAction(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { jadwal_ids, action, event_id } = req.body || {};
      if (!Array.isArray(jadwal_ids) || !['RETAKE_ALL', 'COMPLETE_ALL', 'UNBLOCK_ALL'].includes(action)) {
        return sendError(reply, 400, 'Parameter jadwal_ids atau action tidak valid');
      }
      const result = await CbtJadwalService.bulkMonitoringAction(
        tenant_id,
        jadwal_ids,
        action,
        req.user,
        typeof event_id === 'string' && event_id.trim() ? event_id.trim() : undefined
      );
      return sendResponse(reply, 200, true, result.message, result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal menjalankan aksi monitoring massal');
    }
  }

  static async getEssayGradingDetail(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id, siswaId } = req.params;
      const result = await CbtJadwalService.getEssayGradingDetail(tenant_id, id, siswaId);
      return sendResponse(reply, 200, true, 'Detail lembar esai peserta berhasil dimuat', result);
    } catch (error: any) {
      return sendError(reply, 400, error.message || 'Gagal memuat lembar esai peserta');
    }
  }

  static async gradeEssayAnswers(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id, siswaId } = req.params;
      const parsed = gradeEssayAnswersSchema.parse(req.body);
      const result = await CbtJadwalService.gradeEssayAnswers(
        tenant_id,
        id,
        siswaId,
        parsed.grades,
        req.user
      );
      return sendResponse(reply, 200, true, 'Penilaian esai berhasil disimpan & nilai akhir diperbarui', result);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        const issues = (error as any).issues || error.errors || [];
        return sendError(reply, 400, issues.map((e: any) => e.message).join(', '));
      }
      return sendError(reply, 400, error.message || 'Gagal menyimpan penilaian esai');
    }
  }
}
