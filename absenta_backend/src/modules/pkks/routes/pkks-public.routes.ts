import {
  PkksError,
  getPublicVisitasiByToken,
  submitPublicVisitasiCatatan,
} from '../services/pkks.service';

export async function pkksPublicRoutes(fastify: any) {
  const readConfig = { skipAuth: true, public: true, rateLimit: { max: 120, timeWindow: '1 minute' } };
  const writeConfig = { skipAuth: true, public: true, rateLimit: { max: 15, timeWindow: '1 minute' } };

  fastify.get('/visitasi/:token', { config: readConfig }, async (request: any, reply: any) => {
    try {
      const token = String(request.params?.token || '');
      const pin = request.query?.pin ? String(request.query.pin) : undefined;
      const data = await getPublicVisitasiByToken(token, pin);
      return { success: true, data };
    } catch (err: any) {
      if (err instanceof PkksError) {
        reply.status(err.status);
        return { success: false, message: err.message };
      }
      request.log?.error?.(err);
      reply.status(500);
      return { success: false, message: 'Gagal memuat data visitasi PKKS.' };
    }
  });

  fastify.post('/visitasi/:token/catatan', { config: writeConfig }, async (request: any, reply: any) => {
    try {
      const token = String(request.params?.token || '');
      const body = (request.body || {}) as Record<string, unknown>;
      const pin = body.pin ? String(body.pin) : (request.query?.pin ? String(request.query.pin) : undefined);
      const data = await submitPublicVisitasiCatatan(token, pin, body);
      return { success: true, data };
    } catch (err: any) {
      if (err instanceof PkksError) {
        reply.status(err.status);
        return { success: false, message: err.message };
      }
      request.log?.error?.(err);
      reply.status(500);
      return { success: false, message: 'Gagal menyimpan catatan visitasi pengawas.' };
    }
  });
}
