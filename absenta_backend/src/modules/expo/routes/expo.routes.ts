import { ExpoController } from '../controllers/expo.controller';
import { requireCapability } from '@/middlewares/requireCapability';
import { determineDataScope } from '@/middlewares/dataScope';

export async function publicExpoRoutes(fastify: any) {
  const publicConfig = {
    skipAuth: true,
    public: true,
    rateLimit: {
      max: 60,
      timeWindow: '1 minute',
    },
  };

  const checkinConfig = {
    skipAuth: true,
    public: true,
    rateLimit: {
      max: 15,
      timeWindow: '1 minute',
    },
  };

  fastify.get('/:tenantSlug/stand/:jurusanKey', { config: publicConfig }, ExpoController.getPublicStandInfo);
  fastify.get('/:tenantSlug/brochure/:jurusanKey', { config: publicConfig }, ExpoController.getPublicStandBrochure);
  fastify.get('/brochure-file/:brochureId', { config: publicConfig }, ExpoController.getPublicBrochureFileById);
  fastify.get('/guest-photo/:guestId', { config: publicConfig }, ExpoController.getPublicGuestPhoto);
  fastify.post('/:tenantSlug/checkin', { config: checkinConfig }, ExpoController.submitPublicGuest);
}

export async function expoRoutes(fastify: any) {
  fastify.get(
    '/dashboard',
    { preHandler: [requireCapability(['academic.teaching.view', 'whatsapp.manage.config', 'academic.manage.academic']), determineDataScope()] },
    ExpoController.getAdminDashboard
  );
  fastify.post(
    '/stand/:jurusanId/brochure',
    { preHandler: [requireCapability(['academic.teaching.view', 'whatsapp.manage.config', 'academic.manage.academic']), determineDataScope()] },
    ExpoController.uploadStandBrochure
  );
  fastify.delete(
    '/stand/:jurusanId/brochure',
    { preHandler: [requireCapability(['academic.teaching.view', 'whatsapp.manage.config', 'academic.manage.academic']), determineDataScope()] },
    ExpoController.deleteStandBrochure
  );
  fastify.delete(
    '/guests/:id',
    { preHandler: [requireCapability(['academic.manage.academic', 'whatsapp.manage.config']), determineDataScope()] },
    ExpoController.deleteGuest
  );
}
