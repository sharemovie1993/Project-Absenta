// @ts-nocheck
import { DashboardController } from '../../controllers/dashboard.controller';
import { requireCapability } from '@/middlewares/requireCapability';
import { organizationalScopeMiddleware } from '@/middlewares/organizationalScope';
import { determineDataScope } from '@/middlewares/dataScope';

export async function dashboardAnalyticsRoutes(fastify: any) {
  const dashboardController = new DashboardController();
  fastify.get('/stats', {
    preHandler: [requireCapability("dashboard.view.financial.summary"), determineDataScope()],
    schema: {
      description: 'Get dashboard analytics statistics',
      tags: ['Dashboard'],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: {
              type: 'object',
              properties: {
                totalUsers: { type: 'number' },
                totalBilling: { type: 'number' },
                totalPayments: { type: 'number' },
                totalRevenue: { type: 'number' },
                userGrowth: { type: 'number' },
                billingGrowth: { type: 'number' },
                paymentGrowth: { type: 'number' },
                revenueGrowth: { type: 'number' }
              }
            }
          }
        }
      }
    }
  }, dashboardController.getDashboardStats.bind(dashboardController));

  /**
   * 7️⃣ Recent Payments
   * GET /dashboard/recent-payments
   */
  fastify.get('/recent-payments', {
    preHandler: [requireCapability("dashboard.view.financial.summary"), determineDataScope()],
    schema: {
      description: 'Get recent payments for analytics',
      tags: ['Dashboard'],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  billingId: { type: 'string' },
                  amount: { type: 'number' },
                  status: { type: 'string' },
                  paymentTime: { type: 'string' }
                }
              }
            }
          }
        }
      }
    }
  }, dashboardController.getRecentPayments.bind(dashboardController));

  /**
   * 8️⃣ Payment Chart Data
   * GET /dashboard/payment-chart
   */
  fastify.get('/payment-chart', {
    preHandler: [requireCapability("dashboard.view.financial.summary"), determineDataScope()],
    schema: {
      description: 'Get payment chart data for analytics',
      tags: ['Dashboard'],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  month: { type: 'string' },
                  amount: { type: 'number' }
                }
              }
            }
          }
        }
      }
    }
  }, dashboardController.getPaymentChart.bind(dashboardController));

  /**
   * 9️⃣ Effective Capabilities per Guru
   * GET /dashboard/guru/:guruId/capabilities
   */
  fastify.get('/guru/:guruId/capabilities', {
    preHandler: [requireCapability(['academic.teachers.view.detail', 'academic.teachers.update']), determineDataScope()],
    schema: {
      description: 'Get effective capabilities for a guru based on active structures',
      tags: ['Dashboard'],
      params: {
        type: 'object',
        required: ['guruId'],
        properties: {
          guruId: {
            type: 'string',
            description: 'Guru ID'
          }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: {
              type: 'object',
              properties: {
                guru: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    nama_guru: { type: 'string' },
                    tenant_id: { type: 'string' }
                  }
                },
                structures: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      struktur_id: { type: 'string' },
                      kode: { type: 'string' },
                      nama: { type: 'string' },
                      start_date: { type: 'string', format: 'date-time' },
                      end_date: { type: ['string', 'null'], format: 'date-time' },
                      is_active: { type: 'boolean' },
                      capabilities: {
                        type: 'array',
                        items: { type: 'string' }
                      }
                    }
                  }
                },
                capabilities: {
                  type: 'array',
                  items: { type: 'string' }
                }
              }
            }
          }
        }
      }
    }
  }, dashboardController.getGuruCapabilities.bind(dashboardController));

  // 🔟 Executive Holistic Analytics — Objek Siswa (Akademik KBM + Non-Akademik)
  fastify.get('/analytics/student-holistic', {
    preHandler: [organizationalScopeMiddleware, determineDataScope()],
  }, async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant tidak ditemukan.' });
      }
      const { DashboardHolisticAnalyticsService } = await import('../../services/holistic/dashboard-holistic-analytics.service');
      const isPublicView = String(req.query?.public_view || '').toLowerCase() === 'true';
      const data = await DashboardHolisticAnalyticsService.getStudentHolisticAnalytics(
        tenantId,
        req.query || {},
        isPublicView ? undefined : req.dataScope
      );
      return reply.send({ success: true, data });
    } catch (err: any) {
      req.log?.error?.(err);
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat analitik holistik siswa.' });
    }
  });

  // 1️⃣1️⃣ Executive Holistic Analytics — Objek Guru (KBM Mengajar + Kedisiplinan)
  fastify.get('/analytics/teacher-holistic', {
    preHandler: [determineDataScope()],
  }, async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant tidak ditemukan.' });
      }
      const { DashboardHolisticAnalyticsService } = await import('../../services/holistic/dashboard-holistic-analytics.service');
      const isPublicView = String(req.query?.public_view || '').toLowerCase() === 'true';
      const data = await DashboardHolisticAnalyticsService.getTeacherHolisticAnalytics(
        tenantId,
        req.query || {},
        isPublicView ? undefined : req.dataScope
      );
      return reply.send({ success: true, data });
    } catch (err: any) {
      req.log?.error?.(err);
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat analitik holistik guru.' });
    }
  });

  // 1️⃣2️⃣ BKK Holistic Analytics — Talent Pool Kelas Akhir 360°, Funnel Rekrutmen & Serapan BMW
  fastify.get('/analytics/bkk-holistic', {
    preHandler: [determineDataScope()],
  }, async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant tidak ditemukan.' });
      }
      const { BkkHolisticAnalyticsService } = await import('../../services/holistic/bkk-holistic-analytics.service');
      const data = await BkkHolisticAnalyticsService.getBkkHolisticAnalytics(
        tenantId,
        req.query || {}
      );
      return reply.send({ success: true, data });
    } catch (err: any) {
      req.log?.error?.(err);
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat analitik holistik BKK.' });
    }
  });

  // 1️⃣4️⃣ Informasi Umum Sekolah (Public-to-Staff: Progres Rapor, Kesiapan Walas, Eskul, & Input Nilai tanpa filter role)
  fastify.get('/analytics/informasi-umum', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const roleUpper = String(req.user?.roleName || req.user?.role || '').toUpperCase();
      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant tidak ditemukan.' });
      }
      if (roleUpper === 'SISWA' || roleUpper === 'ORANG_TUA') {
        return reply.status(403).send({ success: false, message: 'Akses khusus pegawai/guru/manajemen.' });
      }

      const { prisma } = await import('@/utils/prisma');
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun: true },
      });
      const activeSem = activeTp
        ? await prisma.semester.findFirst({
            where: { tenant_id: tenantId, tahun_pelajaran_id: activeTp.id, is_active: true },
            select: { id: true, nama_semester: true },
          })
        : null;

      if (!activeTp?.id || !activeSem?.id) {
        return reply.send({
          success: true,
          data: {
            periode: null,
            readiness: null,
            eskul: null,
            input_nilai: null,
          },
        });
      }

      const [{ RaporFinalizationService }, { NilaiService }] = await Promise.all([
        import('@/modules/rapor/services/rapor-finalization.service'),
        import('@/modules/rapor/services/nilai.service'),
      ]);

      const [readiness, eskul, inputNilai] = await Promise.all([
        RaporFinalizationService.getSchoolClassReadinessSummary(tenantId, {
          tahun_pelajaran_id: activeTp.id,
          semester_id: activeSem.id,
        }).catch(() => null),
        RaporFinalizationService.getSchoolEskulProgressSummary(tenantId, {
          tahun_pelajaran_id: activeTp.id,
          semester_id: activeSem.id,
        }).catch(() => null),
        NilaiService.getSchoolWideTeacherProgress(tenantId, {
          tahun_pelajaran_id: activeTp.id,
          semester_id: activeSem.id,
          exclude_non_kbm: true,
        }).catch(() => null),
      ]);

      return reply.send({
        success: true,
        data: {
          periode: {
            tahun_pelajaran_id: activeTp.id,
            tahun: activeTp.tahun,
            semester_id: activeSem.id,
            nama_semester: activeSem.nama_semester,
          },
          readiness,
          eskul,
          input_nilai: inputNilai,
        },
      });
    } catch (err: any) {
      req.log?.error?.(err);
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat Informasi Umum.' });
    }
  });

  // 1️⃣5️⃣ Informasi Umum Operasional: Kalender, Periode Non-KBM/PKL, Piket Hari Ini, Struktur Organisasi, & Kehadiran Sekolah
  fastify.get('/analytics/informasi-umum/operasional', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const roleUpper = String(req.user?.roleName || req.user?.role || '').toUpperCase();
      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant tidak ditemukan.' });
      }
      if (roleUpper === 'SISWA' || roleUpper === 'ORANG_TUA') {
        return reply.status(403).send({ success: false, message: 'Akses khusus pegawai/guru/manajemen.' });
      }

      const rawScope = String(req.query?.scope || '1_bulan').toLowerCase();
      const scope: '1_minggu' | '1_bulan' | '1_semester' | '1_tahun' =
        rawScope === '1_minggu' || rawScope === '1_semester' || rawScope === '1_tahun'
          ? (rawScope as any)
          : '1_bulan';

      const { prisma } = await import('@/utils/prisma');
      const { getTenantTimezone, getTenantNowParts } = await import('@/utils/timezone.utils');
      const { strukturOrganisasiService } = await import('@/modules/academic/struktur-organisasi/services/struktur-organisasi.service');
      const { kelasRekapService } = await import('@/modules/attendance/rekap/services/kelas-rekap.service');

      const tz = await getTenantTimezone(tenantId);
      const nowParts = getTenantNowParts(tz);
      const currentMonthStr = nowParts.dateStr.slice(0, 7);
      const dayEnumByJsDay = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'] as const;
      const jsDay = new Date(`${nowParts.dateStr}T12:00:00Z`).getUTCDay();
      const todayHari = dayEnumByJsDay[jsDay] || 'SENIN';

      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun: true },
      });
      const activeSem = activeTp
        ? await prisma.semester.findFirst({
            where: { tenant_id: tenantId, tahun_pelajaran_id: activeTp.id, is_active: true },
            select: { id: true, nama_semester: true },
          })
        : null;

      const todayUtc = new Date(`${nowParts.dateStr}T00:00:00.000Z`);
      const tpYears = String(activeTp?.tahun || '').match(/(\d{4})\D+(\d{4})/);
      const tpStartYear = tpYears ? Number(tpYears[1]) : todayUtc.getUTCFullYear();
      const tpEndYear = tpYears ? Number(tpYears[2]) : tpStartYear + 1;
      const isGenap = String(activeSem?.nama_semester || '').toUpperCase().includes('GENAP');

      let rangeStart = new Date(todayUtc);
      let rangeEnd = new Date(todayUtc);
      if (scope === '1_minggu') {
        rangeStart.setUTCDate(rangeStart.getUTCDate() - 7);
        rangeEnd.setUTCDate(rangeEnd.getUTCDate() + 7);
      } else if (scope === '1_bulan') {
        rangeStart = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), 1));
        rangeEnd = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth() + 1, 0, 23, 59, 59));
      } else if (scope === '1_semester') {
        rangeStart = isGenap
          ? new Date(Date.UTC(tpEndYear, 0, 1))
          : new Date(Date.UTC(tpStartYear, 6, 1));
        rangeEnd = isGenap
          ? new Date(Date.UTC(tpEndYear, 5, 30, 23, 59, 59))
          : new Date(Date.UTC(tpStartYear, 11, 31, 23, 59, 59));
      } else {
        rangeStart = new Date(Date.UTC(tpStartYear, 6, 1));
        rangeEnd = new Date(Date.UTC(tpEndYear, 5, 30, 23, 59, 59));
      }

      const [kalender, periodeOps, piketRows, strukturTree, jurusanRows] = await Promise.all([
        activeTp?.id
          ? prisma.kalenderAkademik
              .findMany({
                where: {
                  tenant_id: tenantId,
                  tahun_pelajaran_id: activeTp.id,
                  tanggal_selesai: { gte: rangeStart },
                  tanggal_mulai: { lte: rangeEnd },
                },
                orderBy: { tanggal_mulai: 'asc' },
                take: 40,
              })
              .catch(() => [])
          : Promise.resolve([]),
        prisma.periodeOperasionalKbm
          .findMany({
            where: { tenant_id: tenantId, aktif: true },
            orderBy: { tanggal_mulai: 'asc' },
          })
          .catch(() => []),
        activeTp?.id && activeSem?.id && todayHari !== 'MINGGU'
          ? prisma.jadwalPiketGuru
              .findMany({
                where: {
                  tenant_id: tenantId,
                  tahun_pelajaran_id: activeTp.id,
                  semester_id: activeSem.id,
                  hari: todayHari as any,
                },
                include: {
                  Guru: { select: { id: true, nama_guru: true, foto: true } },
                },
                orderBy: [{ slot_mulai: 'asc' }, { pos_piket: 'asc' }],
              })
              .catch(() => [])
          : Promise.resolve([]),
        strukturOrganisasiService.getTree(tenantId, activeTp?.id).catch(() => ({})),
        prisma.jurusan
          .findMany({
            where: { tenant_id: tenantId },
            select: { id: true, nama: true, kode: true, singkatan: true },
          })
          .catch(() => []),
      ]);

      let rekapSekolah: { students: any[] } = { students: [] };
      if (scope === '1_semester' || scope === '1_tahun') {
        const activeClasses = await prisma.kelas
          .findMany({
            where: { tenant_id: tenantId, is_active: true },
            select: { id: true, nama_kelas: true },
            orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }],
          })
          .catch(() => []);
        const semFilter = scope === '1_semester' ? activeSem?.id : undefined;
        const chunkedStudents: any[] = [];
        for (let i = 0; i < activeClasses.length; i += 8) {
          const chunk = activeClasses.slice(i, i + 8);
          const resChunk = await Promise.all(
            chunk.map((c) =>
              kelasRekapService
                .getRekapSemesterKelas(c.id, tenantId, semFilter, activeTp?.id)
                .then((r: any) =>
                  (r?.students || []).map((st: any) => ({ ...st, nama_kelas: c.nama_kelas }))
                )
                .catch(() => [])
            )
          );
          resChunk.forEach((arr) => chunkedStudents.push(...arr));
        }
        rekapSekolah = { students: chunkedStudents };
      } else {
        rekapSekolah = await kelasRekapService
          .getRekapBulananSekolah(tenantId, currentMonthStr)
          .catch(() => ({ students: [] }));
      }

      const jurusansMap: Record<string, string> = {};
      jurusanRows.forEach((j: any) => {
        jurusansMap[j.id] = j.singkatan || j.kode || j.nama;
      });

      return reply.send({
        success: true,
        data: {
          scope,
          today: nowParts.dateStr,
          hari: todayHari,
          bulan: currentMonthStr,
          kalender,
          periode_operasional: periodeOps,
          piket_hari_ini: piketRows,
          struktur: {
            tree: strukturTree,
            jurusans: jurusansMap,
          },
          kehadiran_sekolah: rekapSekolah,
        },
      });
    } catch (err: any) {
      req.log?.error?.(err);
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat informasi operasional.' });
    }
  });

  // 1️⃣6️⃣ Informasi Umum Kinerja Guru (Mode Apresiasi & Agregat Aman Privasi — tanpa catatan supervisi personal)
  fastify.get('/analytics/informasi-umum/kinerja', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const roleUpper = String(req.user?.roleName || req.user?.role || '').toUpperCase();
      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant tidak ditemukan.' });
      }
      if (roleUpper === 'SISWA' || roleUpper === 'ORANG_TUA') {
        return reply.status(403).send({ success: false, message: 'Akses khusus pegawai/guru/manajemen.' });
      }

      const { prisma } = await import('@/utils/prisma');
      const { EvaluasiKinerjaService } = await import('@/modules/kurikulum/services/evaluasi-kinerja.service');
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      const activeSem = activeTp
        ? await prisma.semester.findFirst({
            where: { tenant_id: tenantId, tahun_pelajaran_id: activeTp.id, is_active: true },
            select: { id: true },
          })
        : null;
      const result = await EvaluasiKinerjaService.getEvaluasiList(tenantId, {
        tahun_pelajaran_id: activeTp?.id,
        semester_id: activeSem?.id,
      });
      const list: any[] = Array.isArray(result?.data) ? result.data : [];

      const topPerformers = list
        .filter((t) => t.predikat === 'A' || t.predikat === 'B')
        .sort((a, b) => Number(b.compositeScore || 0) - Number(a.compositeScore || 0))
        .slice(0, 10)
        .map((t) => ({
          id: t.id,
          nama: t.nama,
          foto: t.foto || null,
          mapel: t.mapel || '-',
          jabatan: t.jabatan || 'Guru',
          compositeScore: Number(t.compositeScore || 0),
          predikat: t.predikat,
          predikatLabel: t.predikatLabel,
          keunggulan: Array.isArray(t.keunggulan) ? t.keunggulan.slice(0, 2) : [],
        }));

      return reply.send({
        success: true,
        data: {
          summary: {
            totalGuru: result?.summary?.totalGuru ?? 0,
            avgScore: result?.summary?.avgScore ?? 0,
            predikatDist: result?.summary?.predikatDist ?? { A: 0, B: 0, C: 0, D: 0 },
            pillarAverages: result?.summary?.pillarAverages ?? {
              presensi: 0,
              kbmJam: 0,
              jurnalKbm: 0,
              perangkatAjar: 0,
              supervisi: 0,
              tugasTambahan: 0,
            },
          },
          topPerformers,
        },
      });
    } catch (err: any) {
      req.log?.error?.(err);
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat ringkasan kinerja guru.' });
    }
  });

  // 1️⃣3️⃣ Analitik Mikro Guru Pengampu — Korelasi Kehadiran vs Nilai Mapel Diampu
  fastify.get('/analytics/teacher-micro', {
    preHandler: [determineDataScope()],
  }, async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant tidak ditemukan.' });
      }
      const { TeacherMicroAnalyticsService } = await import('../../services/holistic/teacher-micro-analytics.service');
      const data = await TeacherMicroAnalyticsService.getTeacherMicroAnalytics(
        tenantId,
        userId,
        req.query || {}
      );
      return reply.send({ success: true, data });
    } catch (err: any) {
      req.log?.error?.(err);
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat analitik mikro guru.' });
    }
  });

  // 1️⃣4️⃣ Refleksi Kelas Anonim (Exit Ticket) — Guru & Siswa
  fastify.post('/analytics/refleksi-kelas/prompts', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) {
        return reply.status(401).send({ success: false, message: 'Sesi pengguna tidak valid.' });
      }
      const { RefleksiKelasService } = await import('../../services/holistic/refleksi-kelas.service');
      const data = await RefleksiKelasService.createPrompt(tenantId, userId, req.body || {});
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal membuka refleksi kelas.' });
    }
  });

  fastify.get('/analytics/refleksi-kelas/teacher-summary', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) {
        return reply.status(401).send({ success: false, message: 'Sesi pengguna tidak valid.' });
      }
      const { RefleksiKelasService } = await import('../../services/holistic/refleksi-kelas.service');
      const data = await RefleksiKelasService.getTeacherSummary(tenantId, userId, req.query || {});
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat ringkasan refleksi kelas.' });
    }
  });

  fastify.get('/analytics/refleksi-kelas/student-pending', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) {
        return reply.status(401).send({ success: false, message: 'Sesi pengguna tidak valid.' });
      }
      const { RefleksiKelasService } = await import('../../services/holistic/refleksi-kelas.service');
      const data = await RefleksiKelasService.getStudentPendingPrompts(tenantId, userId);
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat refleksi kelas aktif.' });
    }
  });

  fastify.post('/analytics/refleksi-kelas/submit', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      const userId = req.user?.id || req.user?.userId || '';
      if (!tenantId || !userId) {
        return reply.status(401).send({ success: false, message: 'Sesi pengguna tidak valid.' });
      }
      const { RefleksiKelasService } = await import('../../services/holistic/refleksi-kelas.service');
      const data = await RefleksiKelasService.submitStudentResponse(tenantId, userId, req.body || {});
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal mengirim refleksi anonim.' });
    }
  });

  fastify.get('/analytics/refleksi-kelas/school-climate', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant tidak ditemukan.' });
      }
      const { RefleksiKelasService } = await import('../../services/holistic/refleksi-kelas.service');
      const data = await RefleksiKelasService.getSchoolClimateAggregate(tenantId, req.query || {});
      return reply.send({ success: true, data });
    } catch (err: any) {
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat indeks iklim pembelajaran.' });
    }
  });

  fastify.get('/analytics/holistic/ews-policy', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant tidak ditemukan.' });
      }
      const { DashboardHolisticAnalyticsService } = await import('../../services/holistic/dashboard-holistic-analytics.service');
      const policy = await DashboardHolisticAnalyticsService.getEwsPolicy(tenantId);
      const presets = DashboardHolisticAnalyticsService.getEwsPresets();
      return reply.send({ success: true, data: { policy, presets } });
    } catch (err: any) {
      return reply.status(500).send({ success: false, message: err?.message || 'Gagal memuat kebijakan EWS.' });
    }
  });

  fastify.put('/analytics/holistic/ews-policy', async (req: any, reply: any) => {
    try {
      const tenantId = req.tenantId || req.user?.tenant_id;
      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant tidak ditemukan.' });
      }
      const { DashboardHolisticAnalyticsService } = await import('../../services/holistic/dashboard-holistic-analytics.service');
      const policy = await DashboardHolisticAnalyticsService.updateEwsPolicy(tenantId, req.body || {});
      return reply.send({ success: true, message: 'Kebijakan bobot & ambang EWS berhasil disimpan.', data: policy });
    } catch (err: any) {
      return reply.status(400).send({ success: false, message: err?.message || 'Gagal menyimpan kebijakan EWS.' });
    }
  });

  // Recent tenant registrations (SUPERADMIN only)
  // Hubin Stats
}
