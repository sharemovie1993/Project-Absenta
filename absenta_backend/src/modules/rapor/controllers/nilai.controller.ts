import { appLogger } from '@/utils/app-logger';
import { prisma } from '@/utils/prisma';
import { sendResponse, sendError } from '../../../utils/response';
import { NilaiService } from '../services/nilai.service';
import { KkmService } from '../../kurikulum/services/kkm.service';
import {
  jenisNilaiCreateSchema,
  jenisNilaiUpdateSchema,
  nilaiSiswaUpsertSchema,
  bulkNilaiSiswaSchema,
} from '../services/penilaian.schema';
import { z } from 'zod';

export class NilaiController {
  // === JENIS PENILAIAN ===
  static async getAllJenis(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const result = await NilaiService.getAllJenis(tenant_id);
      return sendResponse(reply, 200, true, 'Jenis penilaian retrieved', result);
    } catch (error) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, 'Failed to retrieve jenis penilaian', error);
    }
  }

  static async createJenis(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const parsed = jenisNilaiCreateSchema.parse(req.body);

      const result = await NilaiService.createJenis(tenant_id, parsed);
      return sendResponse(reply, 201, true, 'Jenis penilaian created successfully', result);
    } catch (error) {
      appLogger.error({ err: error }, 'Rapor controller error');
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          message: error.errors.map((e) => e.message).join(', '),
          errors: error.errors,
        });
      }
      return sendError(reply, 500, 'Failed to create jenis penilaian', error);
    }
  }

  static async updateJenis(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;
      const parsed = jenisNilaiUpdateSchema.parse(req.body);

      const result = await NilaiService.updateJenis(tenant_id, id, parsed);
      return sendResponse(reply, 200, true, 'Jenis penilaian updated successfully', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          message: error.errors.map((e) => e.message).join(', '),
          errors: error.errors,
        });
      }
      return sendError(reply, error.message.includes('not found') ? 404 : 500, 'Failed to update', error);
    }
  }

  static async deleteJenis(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { id } = req.params;

      await NilaiService.deleteJenis(tenant_id, id);
      return sendResponse(reply, 200, true, 'Jenis penilaian deleted successfully');
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, error.message.includes('not found') ? 404 : 500, 'Failed to delete', error);
    }
  }

  // === NILAI SISWA ===
  static async getNilai(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { siswa_id, mapel_id, tahun_pelajaran_id, semester_id, jenis_nilai_id, kelas_id } = req.query;

      const result = await NilaiService.getNilai(tenant_id, {
        siswa_id,
        mapel_id,
        tahun_pelajaran_id,
        semester_id,
        jenis_nilai_id,
        kelas_id,
      });

      return sendResponse(reply, 200, true, 'Data nilai retrieved successfully', result);
    } catch (error) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, 'Failed to retrieve nilai', error);
    }
  }

  static async upsertNilai(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const parsed = nilaiSiswaUpsertSchema.parse(req.body);

      const result = await NilaiService.upsertNilai(tenant_id, parsed, req.user?.id);
      return sendResponse(reply, 200, true, 'Nilai saved successfully', result);
    } catch (error) {
      appLogger.error({ err: error }, 'Rapor controller error');
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          message: error.errors.map((e) => e.message).join(', '),
          errors: error.errors,
        });
      }
      return sendError(reply, 500, 'Failed to save nilai', error);
    }
  }

  static async upsertBulkNilai(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const parsed = bulkNilaiSiswaSchema.parse(req.body);

      const result = await NilaiService.upsertBulkNilai(tenant_id, parsed, req.user?.id);
      return sendResponse(reply, 200, true, `${result.length} nilai saved successfully`, result);
    } catch (error) {
      appLogger.error({ err: error }, 'Rapor controller error');
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          message: error.errors.map((e) => e.message).join(', '),
          errors: error.errors,
        });
      }
      return sendError(reply, 500, 'Failed to bulk save nilai', error);
    }
  }

  static async upsertBatchSumatif(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelas_id, mapel_id, tahun_pelajaran_id, semester_id, scores, remedial_reason, is_auto_save } = req.body;

      if (!kelas_id || !mapel_id || !tahun_pelajaran_id || !semester_id || !Array.isArray(scores)) {
        return reply.status(400).send({
          success: false,
          message: 'kelas_id, mapel_id, tahun_pelajaran_id, semester_id, dan scores (array) wajib diisi',
        });
      }

      const roleName = req.user?.role?.name || req.user?.roleName || '';
      const result = await NilaiService.upsertBatchSumatifNilai(tenant_id, {
        kelas_id,
        mapel_id,
        tahun_pelajaran_id,
        semester_id,
        remedial_reason,
        is_auto_save: Boolean(is_auto_save),
        scores,
      }, req.user?.id, roleName);

      return sendResponse(reply, 200, true, 'Batch nilai sumatif berhasil disimpan & dikalkulasi', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal menyimpan batch nilai sumatif', error);
    }
  }

  static async getTeamTeachingContext(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelas_id, mapel_id, tahun_pelajaran_id, semester_id, jurusan_id } = req.query as {
        kelas_id?: string;
        mapel_id?: string;
        tahun_pelajaran_id?: string;
        semester_id?: string;
        jurusan_id?: string;
      };

      if (!kelas_id || !mapel_id || !tahun_pelajaran_id || !semester_id) {
        return reply.status(400).send({
          success: false,
          message: 'kelas_id, mapel_id, tahun_pelajaran_id, dan semester_id wajib diisi',
        });
      }

      const roleName = req.user?.role?.name || req.user?.roleName || '';
      const data = await NilaiService.getTeamTeachingContext(
        tenant_id,
        { kelas_id, mapel_id, tahun_pelajaran_id, semester_id, jurusan_id },
        { id: req.user?.id, roleName }
      );

      return sendResponse(reply, 200, true, 'Konteks Team Teaching berhasil diambil', data);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal mengambil konteks Team Teaching', error);
    }
  }

  static async exportEraporKemendikbud(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelas_id, mapel_id, tahun_pelajaran_id, semester_id } = req.query;

      if (!kelas_id || !mapel_id || !tahun_pelajaran_id || !semester_id) {
        return reply.status(400).send({
          success: false,
          message: 'kelas_id, mapel_id, tahun_pelajaran_id, dan semester_id wajib diisi',
        });
      }

      const { filename, buffer } = await NilaiService.exportEraporKemendikbud(tenant_id, {
        kelas_id,
        mapel_id,
        tahun_pelajaran_id,
        semester_id,
      });

      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      return reply.send(buffer);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Failed to export e-Rapor Kemendikbud', error);
    }
  }

  static async exportErapor(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelas_id, mapel_id, tahun_pelajaran_id, semester_id, jenis_nilai_id } = req.query;

      if (!kelas_id || !mapel_id || !tahun_pelajaran_id || !semester_id || !jenis_nilai_id) {
        return reply.status(400).send({
          success: false,
          message: 'kelas_id, mapel_id, tahun_pelajaran_id, semester_id, dan jenis_nilai_id wajib diisi'
        });
      }

      const { filename, buffer } = await NilaiService.exportErafor(tenant_id, {
        kelas_id,
        mapel_id,
        tahun_pelajaran_id,
        semester_id,
        jenis_nilai_id
      });

      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      return reply.send(buffer);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Failed to export e-Rapor Excel', error);
    }
  }

  static async importNilai(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const fileData = await req.file();
      if (!fileData) {
        return reply.status(400).send({
          success: false,
          message: 'Berkas Excel wajib diunggah'
        });
      }

      const mapel_id = fileData.fields.mapel_id?.value;
      const tahun_pelajaran_id = fileData.fields.tahun_pelajaran_id?.value;
      const semester_id = fileData.fields.semester_id?.value;
      const kelas_id = fileData.fields.kelas_id?.value;
      const jenis_nilai_id = fileData.fields.jenis_nilai_id?.value;
      const sesi_absensi_id = fileData.fields.sesi_absensi_id?.value;
      const mode = fileData.fields.mode?.value;

      if (!mapel_id || !tahun_pelajaran_id || !semester_id || !kelas_id) {
        return reply.status(400).send({
          success: false,
          message: 'Parameter mapel_id, tahun_pelajaran_id, semester_id, dan kelas_id wajib disertakan'
        });
      }

      const buffer = await fileData.toBuffer();
      const result = await NilaiService.importNilaiExcel(tenant_id, buffer, {
        kelas_id,
        mapel_id,
        tahun_pelajaran_id,
        semester_id,
        jenis_nilai_id: jenis_nilai_id || null,
        sesi_absensi_id: sesi_absensi_id || null,
        mode
      }, req.user?.id);

      return sendResponse(
        reply,
        200,
        true,
        `Berhasil mengimpor ${result.success_count} nilai siswa. ${result.skipped.length} baris dilewati.`,
        result
      );
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal mengimpor nilai dari Excel', error);
    }
  }

  static async downloadTemplate(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelas_id, mapel_id, jenis_nilai_id, mode } = req.query;

      if (!kelas_id || !mapel_id) {
        return reply.status(400).send({
          success: false,
          message: 'kelas_id dan mapel_id wajib diisi'
        });
      }

      const { filename, buffer } = await NilaiService.generateImportTemplateExcel(tenant_id, {
        kelas_id,
        mapel_id,
        jenis_nilai_id,
        mode
      });

      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      return reply.send(buffer);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal mengunduh template Excel', error);
    }
  }

  static async getTeacherProgress(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const user = req.user!;
      const { tahun_pelajaran_id, semester_id } = req.query;

      const result = await NilaiService.getTeacherProgress(
        tenant_id,
        { id: user.id, roleName: user.roleName },
        { tahun_pelajaran_id, semester_id }
      );

      return sendResponse(reply, 200, true, 'Progres pengisian nilai berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal memuat progres pengisian nilai', error);
    }
  }

  static async getSchoolWideTeacherProgress(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { tahun_pelajaran_id, semester_id, exclude_non_kbm } = req.query;

      const result = await NilaiService.getSchoolWideTeacherProgress(
        tenant_id,
        {
          tahun_pelajaran_id,
          semester_id,
          exclude_non_kbm: String(exclude_non_kbm || '').toLowerCase() === 'true',
        }
      );

      return sendResponse(reply, 200, true, 'Monitoring progres nilai guru se-sekolah berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal memuat monitoring nilai guru', error);
    }
  }

  static async getClassSubjectProgress(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { kelas_id } = req.params;
      const { tahun_pelajaran_id, semester_id } = req.query;

      if (!kelas_id) {
        return reply.status(400).send({
          success: false,
          message: 'Parameter kelas_id wajib disertakan',
        });
      }

      const result = await NilaiService.getClassSubjectProgress(
        tenant_id,
        kelas_id,
        { tahun_pelajaran_id, semester_id }
      );

      return sendResponse(reply, 200, true, 'Kelengkapan nilai mata pelajaran kelas berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal memuat kelengkapan nilai kelas', error);
    }
  }

  static async getRadarRemedial(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const user = req.user!;
      const { tahun_pelajaran_id, semester_id, kelas_id, mapel_id, guru_id, role_mode, kkm } = req.query;

      const result = await NilaiService.getRadarRemedial(
        tenant_id,
        { id: user.id, roleName: user.roleName },
        { tahun_pelajaran_id, semester_id, kelas_id, mapel_id, guru_id, role_mode, kkm }
      );

      return sendResponse(reply, 200, true, 'Radar remedial berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal memuat radar remedial', error);
    }
  }

  static async submitRemedialSingle(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const user = req.user!;
      const data = req.body;

      const result = await NilaiService.submitRemedialSingle(
        tenant_id,
        { id: user.id, roleName: user.roleName },
        data
      );

      return sendResponse(reply, 200, true, 'Nilai remedial berhasil disimpan', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal menyimpan nilai remedial', error);
    }
  }

  static async getMatrixLintasSemester(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { siswa_id, kkm } = req.query;

      if (!siswa_id) {
        return reply.status(400).send({
          success: false,
          message: 'Parameter siswa_id wajib disertakan',
        });
      }

      const result = await NilaiService.getStudentMultiSemesterMatrix(tenant_id, {
        siswa_id,
        kkm: kkm ? Number(kkm) : 70,
      });

      return sendResponse(reply, 200, true, 'Matriks nilai lintas semester berhasil dimuat', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor controller error');
      return sendError(reply, 500, error.message || 'Gagal memuat matriks nilai lintas semester', error);
    }
  }

  static async getBroadcastConfig(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { tahun_pelajaran_id, semester_id, exclude_non_kbm } = (req.query || {}) as {
        tahun_pelajaran_id?: string;
        semester_id?: string;
        exclude_non_kbm?: string;
      };
      const originOverride = typeof req.headers?.origin === 'string' ? req.headers.origin : undefined;
      const { raporProgressBroadcastService } = await import('../services/sub/rapor-progress-broadcast.service');
      const [{ config, state }, link] = await Promise.all([
        raporProgressBroadcastService.getConfig(tenant_id),
        raporProgressBroadcastService.generatePublicLink(tenant_id, {
          tahun_pelajaran_id,
          semester_id,
          originOverride,
        }),
      ]);
      const effectiveExclude =
        exclude_non_kbm !== undefined ? exclude_non_kbm === 'true' : Boolean(config.excludeNonKbm);
      const preview = await raporProgressBroadcastService.getPreviewData(tenant_id, {
        tahun_pelajaran_id,
        semester_id,
        excludeNonKbm: effectiveExclude,
        customOpening: config.customOpening,
        url: link.url,
      });
      return sendResponse(reply, 200, true, 'Konfigurasi siaran progres rapor berhasil dimuat', {
        config,
        state,
        link,
        stats: preview.stats,
        previewMessage: preview.messageText,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Rapor broadcast config error');
      return sendError(reply, 500, error.message || 'Gagal memuat konfigurasi siaran rapor', error);
    }
  }

  static async saveBroadcastConfig(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const body = (req.body || {}) as any;
      const originOverride = typeof req.headers?.origin === 'string' ? req.headers.origin : undefined;
      const { raporProgressBroadcastService } = await import('../services/sub/rapor-progress-broadcast.service');
      const saved = await raporProgressBroadcastService.saveConfig(tenant_id, body);
      const link = await raporProgressBroadcastService.generatePublicLink(tenant_id, {
        tahun_pelajaran_id: body?.tahun_pelajaran_id,
        semester_id: body?.semester_id,
        originOverride,
      });
      return sendResponse(reply, 200, true, 'Konfigurasi siaran progres rapor disimpan', {
        ...saved,
        link,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Save rapor broadcast config error');
      return sendError(reply, 400, error.message || 'Gagal menyimpan konfigurasi siaran rapor', error);
    }
  }

  static async sendBroadcastNow(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const body = (req.body || {}) as {
        groupJid?: string;
        groupSubject?: string;
        tahun_pelajaran_id?: string;
        semester_id?: string;
      };
      const originOverride = typeof req.headers?.origin === 'string' ? req.headers.origin : undefined;
      const { raporProgressBroadcastService } = await import('../services/sub/rapor-progress-broadcast.service');
      const result = await raporProgressBroadcastService.sendBroadcastToGroup(tenant_id, {
        groupJid: body.groupJid,
        groupSubject: body.groupSubject,
        tahun_pelajaran_id: body.tahun_pelajaran_id,
        semester_id: body.semester_id,
        originOverride,
        triggerSource: 'MANUAL',
      });
      return sendResponse(reply, 200, true, 'Ringkasan & tautan papan pantau rapor berhasil dikirim ke Grup WA', result);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Send rapor broadcast error');
      return sendError(reply, 400, error.message || 'Gagal mengirim siaran ke Grup WA', error);
    }
  }

  static async getSubjectKkm(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { mapel_id, kelas_id, tingkat } = req.query as {
        mapel_id?: string;
        kelas_id?: string;
        tingkat?: string;
      };

      if (!mapel_id) {
        return sendError(reply, 400, 'Parameter mapel_id wajib disertakan');
      }

      let resolvedTingkat = tingkat ? Number(tingkat) : undefined;
      if (!resolvedTingkat && kelas_id) {
        const kelasRow = await prisma.kelas.findFirst({
          where: { id: kelas_id, tenant_id },
          select: { tingkat: true },
        });
        if (kelasRow?.tingkat) {
          resolvedTingkat = Number(kelasRow.tingkat);
        }
      }

      const [kkmpRow, kkmGlobalCfg] = await Promise.all([
        resolvedTingkat
          ? prisma.kkmp.findFirst({
              where: { tenant_id, mapel_id, tingkat: resolvedTingkat },
              select: { kkm_nilai: true },
            })
          : Promise.resolve(null),
        prisma.config.findFirst({
          where: { tenant_id, key: 'RAPOR_KKM' },
          select: { value: true },
        }),
      ]);

      const globalKkm = Number(kkmGlobalCfg?.value) || 70;
      const kkm = kkmpRow?.kkm_nilai ? Number(kkmpRow.kkm_nilai) : globalKkm;
      const source = kkmpRow?.kkm_nilai ? 'KKMP' : kkmGlobalCfg?.value ? 'GLOBAL' : 'DEFAULT';

      return sendResponse(reply, 200, true, 'KKM mapel berhasil dimuat', {
        mapel_id,
        tingkat: resolvedTingkat ?? null,
        kkm,
        source,
      });
    } catch (error: any) {
      appLogger.error({ err: error }, 'Get subject KKM error');
      return sendError(reply, 500, error.message || 'Gagal memuat KKM mapel', error);
    }
  }

  static async upsertSubjectKkm(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const body = z
        .object({
          mapel_id: z.string().min(1),
          kelas_id: z.string().optional(),
          tingkat: z.coerce.number().int().min(1).max(12).optional(),
          kkm_nilai: z.coerce.number().int().min(50).max(95),
        })
        .parse(req.body);

      let resolvedTingkat = body.tingkat;
      if (!resolvedTingkat && body.kelas_id) {
        const kelasRow = await prisma.kelas.findFirst({
          where: { id: body.kelas_id, tenant_id },
          select: { tingkat: true },
        });
        if (kelasRow?.tingkat) {
          resolvedTingkat = Number(kelasRow.tingkat);
        }
      }

      if (!resolvedTingkat) {
        return sendError(reply, 400, 'Tingkat kelas tidak ditemukan untuk menyimpan KKM');
      }

      const saved = await KkmService.upsert(tenant_id, {
        mapel_id: body.mapel_id,
        tingkat: resolvedTingkat,
        kkm_nilai: body.kkm_nilai,
      });

      return sendResponse(reply, 200, true, 'KKM mapel berhasil disinkronkan ke server', {
        mapel_id: saved.mapel_id,
        tingkat: saved.tingkat,
        kkm: saved.kkm_nilai,
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return sendError(reply, 400, error.errors.map((e) => e.message).join(', '), error);
      }
      appLogger.error({ err: error }, 'Upsert subject KKM error');
      return sendError(reply, 500, error.message || 'Gagal menyimpan KKM mapel', error);
    }
  }

  static async getEditPolicy(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { tahun_pelajaran_id, semester_id, kelas_id, mapel_id } = req.query as {
        tahun_pelajaran_id?: string;
        semester_id?: string;
        kelas_id?: string;
        mapel_id?: string;
      };

      if (!tahun_pelajaran_id) {
        return sendError(reply, 400, 'Parameter tahun_pelajaran_id wajib diisi');
      }

      const policy = await NilaiService.getEditPolicy(tenant_id, {
        tahun_pelajaran_id,
        semester_id,
        kelas_id,
        mapel_id,
      });

      return sendResponse(reply, 200, true, 'Kebijakan akses form nilai berhasil dimuat', policy);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Get nilai edit policy error');
      return sendError(reply, 500, error.message || 'Gagal memuat kebijakan akses nilai', error);
    }
  }

  static async getChangeLogs(req: any, reply: any) {
    try {
      const { tenant_id } = req.user!;
      const { tahun_pelajaran_id, semester_id, kelas_id, mapel_id, siswa_id, limit } = req.query as {
        tahun_pelajaran_id?: string;
        semester_id?: string;
        kelas_id?: string;
        mapel_id?: string;
        siswa_id?: string;
        limit?: string;
      };

      const logs = await NilaiService.getChangeLogs(tenant_id, {
        tahun_pelajaran_id,
        semester_id,
        kelas_id,
        mapel_id,
        siswa_id,
        limit: limit ? Number(limit) : undefined,
      });

      return sendResponse(reply, 200, true, 'Riwayat perubahan nilai berhasil dimuat', logs);
    } catch (error: any) {
      appLogger.error({ err: error }, 'Get nilai change logs error');
      return sendError(reply, 500, error.message || 'Gagal memuat riwayat perubahan nilai', error);
    }
  }
}

