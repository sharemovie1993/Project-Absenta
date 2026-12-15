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

  fastify.get('/:tenantSlug/stand/:jurusanKey', { config: publicConfig }, ExpoController.getPublicStandInfo);
  fastify.post('/:tenantSlug/checkin', { config: publicConfig }, ExpoController.submitPublicGuest);
}

export async function expoRoutes(fastify: any) {
  fastify.get(
    '/dashboard',
    { preHandler: [requireCapability(['academic.teaching.view', 'whatsapp.manage.config', 'academic.manage.academic']), determineDataScope()] },
    ExpoController.getAdminDashboard
  );
  fastify.delete(
    '/guests/:id',
    { preHandler: [requireCapability(['academic.manage.academic', 'whatsapp.manage.config']), determineDataScope()] },
    ExpoController.deleteGuest
  );
}
