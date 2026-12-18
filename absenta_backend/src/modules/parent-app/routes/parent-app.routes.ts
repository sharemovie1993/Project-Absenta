import { parentAppController } from '../controllers/parent-auth.controller';
import { parentAuthGuard } from '../guards/parent-auth.guard';
import { initParentAppAttendanceEventConsumer } from '../services/event-handlers/attendance-event-consumer';
import { determineDataScope } from '@/middlewares/dataScope';

export async function parentAppRoutes(fastify: any) {
  void initParentAppAttendanceEventConsumer().catch(err => console.warn('[ParentAppRoutes] Consumer init warning:', err?.message));
  // console.log('🔥 parentAppRoutes REGISTERED');
  const NotificationController = (require('../../notification/controllers/notification.controller') as any)
    .NotificationController as any;
  const notificationController = new NotificationController();

  // Push Notification VAPID Key (Public within parent-app context)
  fastify.get('/notifications/push/vapid-public-key', {
    config: { skipAuth: true },
    handler: notificationController.getVapidPublicKey.bind(notificationController),
  });

  // Subscribe Push (Public within parent-app context)
  fastify.post('/notifications/push/subscribe', {
    config: { skipAuth: true },
    handler: notificationController.subscribePush.bind(notificationController),
  });

  // Register FCM token (Native app)
  fastify.post('/notifications/fcm/register', {
    config: { skipAuth: true },
    handler: notificationController.registerFcmToken.bind(notificationController),
  });

  // Main Dashboard (Profile + Active Students + Status)
  fastify.get('/me', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: async (request: any, reply: any) => {
      console.log('🔥🔥🔥 /api/parent-app/me HANDLER HIT');
      return parentAppController.getDashboard(request, reply);
    }
  });

  // Student Attendance History (Paginated)
  fastify.get('/siswa/:id/riwayat-kehadiran', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getAttendanceHistory.bind(parentAppController)
  });

  // Student Notifications (Paginated)
  fastify.get('/siswa/:id/notifikasi', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getNotifications.bind(parentAppController)
  });

  // Student Monthly Recap
  fastify.get('/siswa/:id/rekap-bulanan', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getMonthlyRecap.bind(parentAppController)
  });

  // Student Denah Pembagian Rapor
  fastify.get('/siswa/:id/denah-rapor', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getDenahRapor.bind(parentAppController)
  });

  // Student Semester Accumulated Recap
  fastify.get('/siswa/:id/rekap-semester', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getSemesterRecap.bind(parentAppController)
  });

  // Student Daily Tracking
  fastify.get('/siswa/:id/tracking-harian', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getDailyTracking.bind(parentAppController)
  });

  // School Operational Phase + Student PKL & Active Rapor Publish Context
  fastify.get('/siswa/:id/school-phase', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getSchoolPhase.bind(parentAppController)
  });

  // Student Points, Achievements, Violations & Parent-Visible BK Notes
  fastify.get('/siswa/:id/poin-catatan', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getPoinCatatan.bind(parentAppController)
  });

  // Personal Holistic Summary for Parents (1M | 1S, privacy-safe & empathetic)
  fastify.get('/siswa/:id/holistic-summary', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getHolisticSummary.bind(parentAppController)
  });

  // Report Absence (SAKIT/IZIN)
  fastify.post('/siswa/:id/lapor-absen', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.reportAbsence.bind(parentAppController)
  });

  // Report Card Periods & Publish Status (Rapor Online)
  fastify.get('/siswa/:id/rapor-periods', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getRaporPeriods.bind(parentAppController)
  });

  // Report Card View (Rapor Online)
  fastify.get('/siswa/:id/rapor', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getRapor.bind(parentAppController)
  });

  // P5 Projek View
  fastify.get('/siswa/:id/p5', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: parentAppController.getP5.bind(parentAppController)
  });

  // === CHAT ROUTING ===
  const { ParentChatController } = require('../controllers/parent-chat.controller');
  const { requireCapability } = require('../../../middlewares/requireCapability');

  // Wali Murid Chat Routes (Stateless Auth Guard)
  fastify.post('/chat/session', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: ParentChatController.startSession
  });

  fastify.get('/chat/sessions', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: ParentChatController.getParentSessions
  });

  fastify.get('/chat/messages/:sessionId', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: ParentChatController.getParentMessages
  });

  fastify.post('/chat/message', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: ParentChatController.sendParentMessage
  });

  // Guru / Wali Kelas Chat Routes (User Session Auth)
  fastify.get('/teacher/chat/sessions', {
    preHandler: [requireCapability('academic.teaching.view'), determineDataScope()],
    handler: ParentChatController.getTeacherSessions
  });

  fastify.get('/teacher/chat/messages/:sessionId', {
    preHandler: [requireCapability('academic.teaching.view'), determineDataScope()],
    handler: ParentChatController.getTeacherMessages
  });

  fastify.post('/teacher/chat/message', {
    preHandler: [requireCapability('academic.teaching.view'), determineDataScope()],
    handler: ParentChatController.sendTeacherMessage
  });

  // === BK CONSULTATION BOOKING (SISI ORANG TUA) ===
  const { BkKonsultasiParentController } = require('../../bpbk/controllers/bk-konsultasi.controller');

  // Buat booking konsultasi baru
  fastify.post('/bk/konsultasi', {
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: BkKonsultasiParentController.createBooking
  });

  // Riwayat booking milik orang tua
  fastify.get('/bk/konsultasi', {
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: BkKonsultasiParentController.getMyBookings
  });

  // Batalkan booking
  fastify.patch('/bk/konsultasi/:id/cancel', {
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: BkKonsultasiParentController.cancelBooking
  });

  // === KOTAK SARAN DIGITAL (SISI ORANG TUA) ===
  const {
    SaranError,
    listKotakForAudiens,
    submitSaran,
    mySaran,
  } = await import('../../saran/services/saran.service');
  const { UploadService } = await import('../../upload/services/upload.service');
  const parentSaranUpload = new UploadService();

  const resolveParentTenantId = (request: any): string | undefined =>
    request.tenantId ?? request.parent?.tenant_id ?? request.scope?.tenantId;

  fastify.get('/saran/kotak', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = resolveParentTenantId(request);
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Tenant orang tua tidak valid.' };
        }
        return { success: true, data: await listKotakForAudiens(tenantId, 'ORTU') };
      } catch (err: any) {
        reply.status(err?.status || 500);
        return { success: false, message: err?.message || 'Gagal memuat kotak saran.' };
      }
    },
  });

  fastify.post('/saran/kotak/:slug/kirim', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = resolveParentTenantId(request);
        if (!tenantId || !request.parent?.id) {
          reply.status(401);
          return { success: false, message: 'Autentikasi orang tua tidak valid.' };
        }
        const data = await submitSaran(tenantId, String(request.params.slug), 'ORTU', request.body || {}, {
          userId: `parent:${request.parent.id}`,
          roleName: 'ORTU',
          nama: request.parent?.nama,
          ipKey: request.ip,
        });
        return { success: true, data };
      } catch (err: any) {
        if (err instanceof SaranError) {
          reply.status(err.status);
          return { success: false, message: err.message };
        }
        reply.status(500);
        return { success: false, message: err?.message || 'Gagal mengirim saran.' };
      }
    },
  });

  fastify.get('/saran/saya', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = resolveParentTenantId(request);
        if (!tenantId || !request.parent?.id) {
          reply.status(401);
          return { success: false, message: 'Autentikasi orang tua tidak valid.' };
        }
        return { success: true, data: await mySaran(tenantId, `parent:${request.parent.id}`) };
      } catch (err: any) {
        reply.status(err?.status || 500);
        return { success: false, message: err?.message || 'Gagal memuat riwayat saran.' };
      }
    },
  });

  fastify.post('/saran/upload', {
    config: { skipAuth: true },
    preHandler: [parentAuthGuard, determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = resolveParentTenantId(request);
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Tenant orang tua tidak valid.' };
        }
        const file = await request.file();
        if (!file) {
          reply.status(400);
          return { success: false, message: 'Tidak ada file yang diunggah.' };
        }
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
          reply.status(400);
          return { success: false, message: 'Format lampiran harus JPG, PNG, atau WEBP.' };
        }
        const saved = await parentSaranUpload.saveFile(file, { tenantId });
        return {
          success: true,
          data: { url: saved.url, filename: file.filename, mimetype: file.mimetype, size_bytes: saved.sizeBytes },
        };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err?.message || 'Gagal mengunggah lampiran.' };
      }
    },
  });
}
