import { raporProgressBroadcastService } from '../services/sub/rapor-progress-broadcast.service';

export async function raporPublicRoutes(fastify: any) {
  const handleProgress = async (request: any, reply: any) => {
    try {
      const token = String(request.params?.token || request.query?.token || '').trim();
      if (!token) {
        return reply.status(400).send({ success: false, message: 'Token tidak ditemukan.' });
      }
      const data = await raporProgressBroadcastService.getPublicProgressByToken(token);
      return reply.send({
        success: true,
        message: 'Data papan pantau progres nilai rapor berhasil dimuat',
        data,
      });
    } catch (err: any) {
      const msg = err?.message || 'Tautan papan pantau tidak valid atau sudah kadaluarsa.';
      const status = msg.includes('berakhir') || msg.includes('dicabut') || msg.includes('sah') ? 401 : 400;
      return reply.status(status).send({
        success: false,
        message: msg,
      });
    }
  };

  fastify.get('/progress', { config: { skipAuth: true, public: true } }, handleProgress);
  fastify.get('/progress/:token', { config: { skipAuth: true, public: true } }, handleProgress);
}
