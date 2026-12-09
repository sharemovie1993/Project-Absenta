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
      const data = await DashboardHolisticAnalyticsService.getStudentHolisticAnalytics(
        tenantId,
        req.query || {},
        req.dataScope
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
      const data = await DashboardHolisticAnalyticsService.getTeacherHolisticAnalytics(
        tenantId,
        req.query || {},
        req.dataScope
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
