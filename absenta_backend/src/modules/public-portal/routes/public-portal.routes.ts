import { publicPortalController } from '../controllers/public-portal.controller';

export async function publicPortalRoutes(fastify: any) {
  const getClientIpKey = (req: any) => {
    const cfIp = req.headers?.['cf-connecting-ip'] ? String(req.headers['cf-connecting-ip']).trim() : '';
    const xff = req.headers?.['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : '';
    return cfIp || xff || req.ip || 'unknown';
  };

  const publicConfig = {
    skipAuth: true,
    public: true,
    rateLimit: {
      max: 120,
      timeWindow: '1 minute',
      keyGenerator: getClientIpKey,
    },
  };

  // Rate limit lebih ketat untuk pencarian data sensitif (Verifikasi Dokumen, Cek Kelulusan, Lacak Tiket)
  const publicLookupConfig = {
    skipAuth: true,
    public: true,
    rateLimit: {
      max: 15,
      timeWindow: '1 minute',
      keyGenerator: getClientIpKey,
    },
  };

  // Rate limit sangat ketat untuk form publik (Buku Tamu, Aspirasi) guna mencegah spam bot
  const publicWriteConfig = {
    skipAuth: true,
    public: true,
    rateLimit: {
      max: 6,
      timeWindow: '1 minute',
      keyGenerator: getClientIpKey,
    },
  };

  // ── Routes dengan parameter explicit :tenantSlug ──
  fastify.get('/:tenantSlug/profile', { config: publicConfig }, publicPortalController.getProfile.bind(publicPortalController));
  fastify.get('/:tenantSlug/insight', { config: publicConfig }, publicPortalController.getInsight.bind(publicPortalController));
  fastify.get('/:tenantSlug/insight/ketarunaan', { config: publicConfig }, publicPortalController.getInsightKetarunaan.bind(publicPortalController));
  fastify.get('/:tenantSlug/insight/kaih', { config: publicConfig }, publicPortalController.getInsightKaih.bind(publicPortalController));
  fastify.get('/:tenantSlug/insight/ekologi', { config: publicConfig }, publicPortalController.getInsightEkologi.bind(publicPortalController));
  fastify.get('/:tenantSlug/insight/eskul', { config: publicConfig }, publicPortalController.getInsightEskulGlobal.bind(publicPortalController));
  fastify.get('/:tenantSlug/insight/eskul/:eskulSlug', { config: publicConfig }, publicPortalController.getInsightEskulDetail.bind(publicPortalController));
  fastify.get('/:tenantSlug/live-pulse', { config: publicConfig }, publicPortalController.getLivePulse.bind(publicPortalController));
  fastify.get('/:tenantSlug/calendar-ekskul', { config: publicConfig }, publicPortalController.getCalendarAndEkskul.bind(publicPortalController));
  fastify.get('/:tenantSlug/curriculum-p5', { config: publicConfig }, publicPortalController.getCurriculumAndP5.bind(publicPortalController));
  fastify.get('/:tenantSlug/class-schedule', { config: publicConfig }, publicPortalController.getClassSchedule.bind(publicPortalController));
  fastify.get('/:tenantSlug/ppid-docs', { config: publicConfig }, publicPortalController.getPublicDocuments.bind(publicPortalController));
  fastify.get('/:tenantSlug/ecosystem', { config: publicConfig }, publicPortalController.getWave4Ecosystem.bind(publicPortalController));
  fastify.get('/:tenantSlug/track-ticket/:code', { config: publicLookupConfig }, publicPortalController.trackTicket.bind(publicPortalController));
  fastify.get('/:tenantSlug/staff', { config: publicConfig }, publicPortalController.getStaff.bind(publicPortalController));
  fastify.get('/:tenantSlug/programs', { config: publicConfig }, publicPortalController.getPrograms.bind(publicPortalController));
  fastify.get('/:tenantSlug/jurusan/:jurusanKey', { config: publicConfig }, publicPortalController.getJurusanDetail.bind(publicPortalController));
  fastify.get('/:tenantSlug/eskul/:eskulKey', { config: publicConfig }, publicPortalController.getEskulDetail.bind(publicPortalController));
  fastify.get('/:tenantSlug/achievements', { config: publicConfig }, publicPortalController.getAchievements.bind(publicPortalController));
  fastify.get('/:tenantSlug/hubin', { config: publicConfig }, publicPortalController.getHubin.bind(publicPortalController));
  fastify.get('/:tenantSlug/facilities', { config: publicConfig }, publicPortalController.getFacilities.bind(publicPortalController));
  fastify.get('/:tenantSlug/articles', { config: publicConfig }, publicPortalController.getArticles.bind(publicPortalController));
  fastify.get('/:tenantSlug/articles/:slug', { config: publicConfig }, publicPortalController.getArticleDetail.bind(publicPortalController));
  fastify.get('/:tenantSlug/verify/:docType/:code', { config: publicLookupConfig }, publicPortalController.verifyDocument.bind(publicPortalController));
  fastify.post('/:tenantSlug/graduation-check', { config: publicLookupConfig }, publicPortalController.checkGraduation.bind(publicPortalController));
  fastify.post('/:tenantSlug/guestbook', { config: publicWriteConfig }, publicPortalController.submitGuestBook.bind(publicPortalController));
  fastify.post('/:tenantSlug/aspirasi', { config: publicWriteConfig }, publicPortalController.submitAspirasi.bind(publicPortalController));

  // ── Routes berbasis Host / Domain Header (Resolusi Otomatis Subdomain / Custom Domain) ──
  fastify.get('/profile', { config: publicConfig }, publicPortalController.getProfile.bind(publicPortalController));
  fastify.get('/insight', { config: publicConfig }, publicPortalController.getInsight.bind(publicPortalController));
  fastify.get('/insight/ketarunaan', { config: publicConfig }, publicPortalController.getInsightKetarunaan.bind(publicPortalController));
  fastify.get('/insight/kaih', { config: publicConfig }, publicPortalController.getInsightKaih.bind(publicPortalController));
  fastify.get('/insight/ekologi', { config: publicConfig }, publicPortalController.getInsightEkologi.bind(publicPortalController));
  fastify.get('/insight/eskul', { config: publicConfig }, publicPortalController.getInsightEskulGlobal.bind(publicPortalController));
  fastify.get('/insight/eskul/:eskulSlug', { config: publicConfig }, publicPortalController.getInsightEskulDetail.bind(publicPortalController));
  fastify.get('/live-pulse', { config: publicConfig }, publicPortalController.getLivePulse.bind(publicPortalController));
  fastify.get('/calendar-ekskul', { config: publicConfig }, publicPortalController.getCalendarAndEkskul.bind(publicPortalController));
  fastify.get('/curriculum-p5', { config: publicConfig }, publicPortalController.getCurriculumAndP5.bind(publicPortalController));
  fastify.get('/class-schedule', { config: publicConfig }, publicPortalController.getClassSchedule.bind(publicPortalController));
  fastify.get('/ppid-docs', { config: publicConfig }, publicPortalController.getPublicDocuments.bind(publicPortalController));
  fastify.get('/ecosystem', { config: publicConfig }, publicPortalController.getWave4Ecosystem.bind(publicPortalController));
  fastify.get('/track-ticket/:code', { config: publicLookupConfig }, publicPortalController.trackTicket.bind(publicPortalController));
  fastify.get('/staff', { config: publicConfig }, publicPortalController.getStaff.bind(publicPortalController));
  fastify.get('/programs', { config: publicConfig }, publicPortalController.getPrograms.bind(publicPortalController));
  fastify.get('/jurusan/:jurusanKey', { config: publicConfig }, publicPortalController.getJurusanDetail.bind(publicPortalController));
  fastify.get('/eskul/:eskulKey', { config: publicConfig }, publicPortalController.getEskulDetail.bind(publicPortalController));
  fastify.get('/achievements', { config: publicConfig }, publicPortalController.getAchievements.bind(publicPortalController));
  fastify.get('/hubin', { config: publicConfig }, publicPortalController.getHubin.bind(publicPortalController));
  fastify.get('/facilities', { config: publicConfig }, publicPortalController.getFacilities.bind(publicPortalController));
  fastify.get('/articles', { config: publicConfig }, publicPortalController.getArticles.bind(publicPortalController));
  fastify.get('/articles/:slug', { config: publicConfig }, publicPortalController.getArticleDetail.bind(publicPortalController));
  fastify.get('/verify/:docType/:code', { config: publicLookupConfig }, publicPortalController.verifyDocument.bind(publicPortalController));
  fastify.post('/graduation-check', { config: publicLookupConfig }, publicPortalController.checkGraduation.bind(publicPortalController));
  fastify.post('/guestbook', { config: publicWriteConfig }, publicPortalController.submitGuestBook.bind(publicPortalController));
  fastify.post('/aspirasi', { config: publicWriteConfig }, publicPortalController.submitAspirasi.bind(publicPortalController));

  // ── CMS Management Endpoints (Admin / Humas / Divisi Pengirim Berita) ──
  fastify.post('/manage/config', publicPortalController.saveConfig.bind(publicPortalController));
  fastify.get('/manage/insight', publicPortalController.getInsightToggles.bind(publicPortalController));
  fastify.post('/manage/insight', publicPortalController.saveInsightToggles.bind(publicPortalController));
  fastify.get('/manage/articles', publicPortalController.getManageArticles.bind(publicPortalController));
  fastify.post('/manage/articles', publicPortalController.createArticle.bind(publicPortalController));
  fastify.put('/manage/articles/:id', publicPortalController.updateArticle.bind(publicPortalController));
  fastify.post('/manage/articles/:id/submit', publicPortalController.submitArticleForReview.bind(publicPortalController));
  fastify.post('/manage/articles/:id/review', publicPortalController.reviewArticle.bind(publicPortalController));
  fastify.post('/manage/articles/:id/social-post', publicPortalController.postArticleToSocial.bind(publicPortalController));
  fastify.delete('/manage/articles/:id', publicPortalController.deleteArticle.bind(publicPortalController));
  fastify.get('/manage/social-config', publicPortalController.getSocialConfig.bind(publicPortalController));
  fastify.post('/manage/social-config', publicPortalController.saveSocialConfig.bind(publicPortalController));
  fastify.post('/manage/social-config/test', publicPortalController.testSocialConnection.bind(publicPortalController));
}
