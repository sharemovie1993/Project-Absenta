import { publicPortalService } from '../services/public-portal.service';
import { prisma } from '@/utils/prisma';
import type { ArticleActorContext, ArticleDivisionSource } from '../types/public-portal.types';

const MODERATOR_STRUKTUR_CODES = new Set([
  'TU_HUMAS',
  'TU_KEPALA',
  'KEPALA_SEKOLAH',
  'HUBIN',
  'WAKA_HUBIN',
  'STAF_HUBIN',
]);

function mapStrukturCodeToDivision(code: string): ArticleDivisionSource | null {
  const c = code.toUpperCase();
  if (c === 'TU_HUMAS') return 'HUMAS';
  if (c === 'KEPALA_SEKOLAH') return 'KEPSEK';
  if (c.includes('HUBIN') || c.includes('BKK') || c.includes('PKL')) return 'HUBIN';
  if (c.includes('KURIKULUM')) return 'KURIKULUM';
  if (c.includes('ESKUL') || c.includes('EKSKUL')) return 'EKSKUL';
  if (
    c.includes('KESISWAAN') ||
    c.includes('OSIS') ||
    c.includes('TARUNA') ||
    c.includes('EKOLOGI') ||
    c.includes('DHUHA')
  ) {
    return 'KESISWAAN';
  }
  if (c.includes('SARPRAS') || c.includes('TOOLMAN') || c.includes('LAB')) return 'SARPRAS';
  if (c.includes('BK') || c.includes('KONSEL')) return 'BPBK';
  if (c.includes('KAPROG') || c.includes('KAJUR') || c.includes('BENGKEL')) return 'KAPROG';
  if (c.startsWith('TU_')) return 'TU';
  return null;
}

export class PublicPortalController {
  private async getResolvedTenant(request: any, reply: any) {
    const params = request.params || {};
    const headers = request.headers || {};

    let identifier = params.tenantSlug || headers['x-tenant-host'] || headers['x-tenant-slug'];

    if (!identifier && headers.host) {
      // e.g. smkn1pld.absenta.id -> smkn1pld
      const host = String(headers.host).split(':')[0].toLowerCase();
      if (host.endsWith('.absenta.id')) {
        identifier = host.replace('.absenta.id', '');
      } else {
        identifier = host;
      }
    }

    if (!identifier) {
      reply.status(400).send({
        success: false,
        message: 'Tenant identifier missing (tenantSlug param or X-Tenant-Host header required)',
      });
      return null;
    }

    const tenant = await publicPortalService.resolveTenant(identifier);
    if (!tenant) {
      reply.status(404).send({
        success: false,
        message: `Sekolah atau institusi tidak ditemukan untuk identifier '${identifier}'`,
      });
      return null;
    }

    return tenant;
  }

  public async getProfile(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const profile = await publicPortalService.getSchoolProfile(tenant.id);
    if (!profile) {
      return reply.status(404).send({ success: false, message: 'Profil sekolah tidak ditemukan' });
    }

    return reply.send({ success: true, data: profile });
  }

  public async getLivePulse(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const pulse = await publicPortalService.getLivePulse(tenant.id);
    return reply.send({ success: true, data: pulse });
  }

  public async getCalendarAndEkskul(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const data = await publicPortalService.getCalendarAndEkskul(tenant.id);
    return reply.send({ success: true, data });
  }

  public async getCurriculumAndP5(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const data = await publicPortalService.getCurriculumAndP5(tenant.id);
    return reply.send({ success: true, data });
  }

  public async getClassSchedule(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const query = request.query || {};
    const data = await publicPortalService.getPublicClassSchedule(tenant.id, query.kelas_id);
    return reply.send({ success: true, data });
  }

  public async getPublicDocuments(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const docs = await publicPortalService.getPublicDocuments(tenant.id);
    return reply.send({ success: true, data: docs, count: docs.length });
  }

  public async getWave4Ecosystem(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const data = await publicPortalService.getWave4Ecosystem(tenant.id);
    return reply.send({ success: true, data });
  }

  public async trackTicket(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const params = request.params || {};
    const query = request.query || {};
    const code = params.code || query.code || '';
    const result = await publicPortalService.trackServiceTicket(tenant.id, code);
    return reply.send({ success: true, data: result });
  }

  private sanitizePublicText(value: unknown, maxLength: number): string {
    return String(value ?? '')
      .replace(/<[^>]*>/g, '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .trim()
      .slice(0, maxLength);
  }

  public async submitAspirasi(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const body = request.body || {};
    // Honeypot anti-bot: jika field tersembunyi terisi, balas sukses palsu tanpa menulis ke DB
    if (body._hp || body.website_url) {
      return reply.status(201).send({
        success: true,
        data: { kode_tiket: 'ASP-OK' },
        message: 'Aspirasi / Laporan SRA berhasil dikirim.',
      });
    }

    const isiLaporan = this.sanitizePublicText(body.isi_laporan, 2000);
    if (!isiLaporan || isiLaporan.length < 5) {
      return reply.status(400).send({
        success: false,
        message: 'Isi laporan atau aspirasi wajib diisi (minimal 5 karakter).',
      });
    }

    const ticket = await publicPortalService.submitPublicAspirasi(tenant.id, {
      nama_pengirim: this.sanitizePublicText(body.nama_pengirim, 120) || undefined,
      peran_pengirim: this.sanitizePublicText(body.peran_pengirim, 60) || undefined,
      kategori_aspirasi: this.sanitizePublicText(body.kategori_aspirasi, 60) || 'SARAN_LAYANAN',
      isi_laporan: isiLaporan,
      is_anonim: Boolean(body.is_anonim),
    });

    return reply.status(201).send({
      success: true,
      data: ticket,
      message: 'Aspirasi / Laporan SRA berhasil dikirim.',
    });
  }

  public async getStaff(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const query = request.query || {};
    const staff = await publicPortalService.getStaffDirectory(tenant.id, {
      jenis_ptk: query?.jenis_ptk,
      search: query?.search,
    });

    return reply.send({ success: true, data: staff, count: staff.length });
  }

  public async getPrograms(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const programs = await publicPortalService.getPrograms(tenant.id);
    return reply.send({ success: true, data: programs, count: programs.length });
  }

  public async getJurusanDetail(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const rawKey = String(request.params?.jurusanKey || '').trim();
    if (!rawKey || rawKey.length > 120) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter jurusan tidak valid.',
      });
    }

    const detail = await publicPortalService.getJurusanDetail(tenant.id, rawKey);
    if (!detail) {
      return reply.status(404).send({
        success: false,
        message: 'Konsentrasi keahlian / jurusan tidak ditemukan.',
      });
    }
    reply.header('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
    return reply.send({ success: true, data: detail });
  }

  public async getEskulDetail(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const rawKey = String(request.params?.eskulKey || '').trim();
    if (!rawKey || rawKey.length > 120) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter ekstrakurikuler tidak valid.',
      });
    }

    const query = request.query || {};
    const detail = await publicPortalService.getEskulDetail(tenant.id, rawKey, {
      range: typeof query.range === 'string' ? query.range : undefined,
      month: typeof query.month === 'string' ? query.month : undefined,
    });
    if (!detail) {
      return reply.status(404).send({
        success: false,
        message: 'Ekstrakurikuler atau program pembiasaan tidak ditemukan.',
      });
    }
    reply.header('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
    return reply.send({ success: true, data: detail });
  }

  public async getAchievements(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const query = request.query || {};
    const limit = query?.limit ? parseInt(query.limit, 10) : 12;
    const achievements = await publicPortalService.getAchievements(tenant.id, limit);

    return reply.send({ success: true, data: achievements, count: achievements.length });
  }

  public async getHubin(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const hubin = await publicPortalService.getHubinData(tenant.id);
    return reply.send({ success: true, data: hubin });
  }

  public async getFacilities(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const facilities = await publicPortalService.getFacilities(tenant.id);
    return reply.send({ success: true, data: facilities, count: facilities.length });
  }

  public async getArticles(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const query = request.query || {};
    const articles = await publicPortalService.getArticles(tenant.id, {
      category: query?.category,
      source_division: query?.source_division,
      page: query?.page ? parseInt(query.page, 10) : 1,
      limit: query?.limit ? parseInt(query.limit, 10) : 9,
      search: query?.search,
    });

    return reply.send({ success: true, ...articles });
  }

  public async getArticleDetail(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const params = request.params || {};
    const article = await publicPortalService.getArticleBySlug(tenant.id, params.slug);
    if (!article) {
      return reply.status(404).send({ success: false, message: 'Artikel atau berita tidak ditemukan' });
    }

    return reply.send({ success: true, data: article });
  }

  public async verifyDocument(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const params = request.params || {};
    const result = await publicPortalService.verifyDocument(tenant.id, params.docType, params.code);
    if (!result) {
      return reply.status(404).send({
        success: false,
        valid: false,
        message: 'Dokumen tidak valid atau tidak terdaftar dalam arsip resmi sekolah',
      });
    }

    return reply.send({ success: true, data: result });
  }

  public async checkGraduation(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const body = request.body || {};
    const queryNumber = body.nisn || body.nis || body.nomor || '';
    const result = await publicPortalService.checkGraduationStatus(tenant.id, queryNumber);

    return reply.send({ success: true, data: result });
  }

  public async submitGuestBook(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const body = request.body || {};
    // Honeypot anti-bot
    if (body._hp || body.website_url) {
      return reply.status(201).send({
        success: true,
        data: { kode_tiket: 'TAMU-OK' },
        message: 'Registrasi kunjungan Buku Tamu Digital berhasil dicatat.',
      });
    }

    const namaTamu = this.sanitizePublicText(body.nama_tamu, 120);
    const keperluanTamu = this.sanitizePublicText(body.keperluan_tamu, 1000);
    if (!namaTamu || !keperluanTamu) {
      return reply.status(400).send({
        success: false,
        message: 'Nama tamu dan keperluan kunjungan wajib diisi.',
      });
    }

    const sanitizedPayload = {
      ...body,
      nama_tamu: namaTamu,
      keperluan_tamu: keperluanTamu,
      instansi: this.sanitizePublicText(body.instansi, 150) || undefined,
      no_hp: this.sanitizePublicText(body.no_hp, 30) || undefined,
      bertemu_dengan: this.sanitizePublicText(body.bertemu_dengan, 120) || undefined,
    };

    const ticket = await publicPortalService.submitGuestBook(tenant.id, sanitizedPayload);
    return reply.status(201).send({
      success: true,
      data: ticket,
      message: 'Registrasi kunjungan Buku Tamu Digital berhasil dicatat.',
    });
  }

  // ── CMS Management Methods (Internal Admin / Humas) ──

  private resolveCmsTenantId(request: any): string | null {
    return (
      request.user?.tenant_id ||
      request.user?.tenantId ||
      request.tenantId ||
      request.body?.tenant_id ||
      request.headers?.['x-tenant-id'] ||
      request.query?.tenant_id ||
      '8535b49c-d3fc-4598-922a-7774b49ee7c5' // Fallback to SMKN 1 Plered
    );
  }

  public async getInsight(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    try {
      const { publicPortalInsightService } = await import('../services/public-portal-insight.service');
      const data = await publicPortalInsightService.getInsight(tenant.id);
      return reply.send({ success: true, data });
    } catch {
      return reply.status(500).send({ success: false, message: 'Gagal memuat Sekolah dalam Angka' });
    }
  }

  public async getInsightKetarunaan(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    try {
      const { publicPortalInsightService } = await import('../services/public-portal-insight.service');
      const data = await publicPortalInsightService.getKetarunaanStats(tenant.id);
      return reply.send({ success: true, data });
    } catch {
      return reply.status(500).send({ success: false, message: 'Gagal memuat statistik Ketarunaan' });
    }
  }

  public async getInsightKaih(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    try {
      const { publicKaihInsightService } = await import('../services/insight/insight-kaih.service');
      const data = await publicKaihInsightService.getStats(tenant.id);
      return reply.send({ success: true, data });
    } catch {
      return reply.status(500).send({ success: false, message: 'Gagal memuat statistik KAIH' });
    }
  }

  public async getInsightEkologi(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    try {
      const { publicEkologiInsightService } = await import('../services/insight/insight-ekologi.service');
      const data = await publicEkologiInsightService.getStats(tenant.id);
      return reply.send({ success: true, data });
    } catch {
      return reply.status(500).send({ success: false, message: 'Gagal memuat statistik Ekologi' });
    }
  }

  public async getInsightEskulGlobal(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    try {
      const { publicEskulInsightService } = await import('../services/insight/insight-eskul.service');
      const data = await publicEskulInsightService.getGlobalStats(tenant.id);
      return reply.send({ success: true, data });
    } catch {
      return reply.status(500).send({ success: false, message: 'Gagal memuat statistik Ekskul' });
    }
  }

  public async getInsightEskulDetail(request: any, reply: any) {
    const tenant = await this.getResolvedTenant(request, reply);
    if (!tenant) return;

    const eskulSlug = String(request.params?.eskulSlug || '').trim();
    if (!eskulSlug) {
      return reply.status(400).send({ success: false, message: 'Pengenal ekstrakurikuler diperlukan' });
    }

    try {
      const { publicEskulInsightService } = await import('../services/insight/insight-eskul.service');
      const data = await publicEskulInsightService.getDetailStats(tenant.id, eskulSlug);
      return reply.send({ success: true, data });
    } catch {
      return reply.status(500).send({ success: false, message: 'Gagal memuat statistik detail Ekskul' });
    }
  }

  public async getInsightToggles(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }
    const { publicPortalInsightService } = await import('../services/public-portal-insight.service');
    const data = await publicPortalInsightService.getToggles(tenantId);
    return reply.send({ success: true, data });
  }

  public async saveInsightToggles(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }
    const { publicPortalInsightService } = await import('../services/public-portal-insight.service');
    const data = await publicPortalInsightService.saveToggles(tenantId, request.body || {});
    return reply.send({
      success: true,
      message: 'Pengaturan Sekolah dalam Angka berhasil disimpan',
      data,
    });
  }

  public async saveConfig(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }

    await publicPortalService.saveWebConfig(tenantId, request.body || {});
    return reply.send({ success: true, message: 'Pengaturan Web Sekolah berhasil diperbarui' });
  }

  private async resolveArticleActor(request: any, tenantId: string): Promise<ArticleActorContext> {
    const user = request.user || {};
    const userId: string | null = user.id || user.userId || null;
    const fullName: string | null = user.full_name || user.fullName || user.username || null;
    const rawRole =
      user.roleName ||
      user.role_name ||
      user.Role?.name ||
      (typeof user.role === 'string' ? user.role : user.role?.name);
    let roleUpper = String(rawRole || '').trim().toUpperCase();

    // Fallback ke database jika role tidak terbawa pada payload JWT
    if (!roleUpper && userId) {
      try {
        const dbUser = await prisma.user.findUnique({
          where: { id: userId },
          include: { Role: { select: { name: true } } },
        });
        roleUpper = String((dbUser as any)?.Role?.name || '').trim().toUpperCase();
      } catch {
        // abaikan
      }
    }

    if (
      roleUpper === 'SUPERADMIN' ||
      roleUpper === 'SUPER_ADMIN' ||
      roleUpper === 'ADMIN' ||
      roleUpper === 'ADMIN_SEKOLAH'
    ) {
      return { userId, fullName, canApprove: true, allowedDivisions: 'ALL' };
    }

    const caps: string[] = Array.isArray(request.userCapabilities)
      ? request.userCapabilities
      : Array.isArray(user.capabilities)
      ? user.capabilities
      : [];
    if (caps.includes('public.portal.articles.approve') || caps.includes('tu.humas.guestbook.manage')) {
      return { userId, fullName, canApprove: true, allowedDivisions: 'ALL' };
    }

    const divisions = new Set<ArticleDivisionSource>();
    let canApprove = false;

    if (userId) {
      try {
        const assignments = await prisma.organizationalAssignment.findMany({
          where: { tenant_id: tenantId, user_id: userId, is_active: true },
          include: { Position: { select: { code: true } } },
        });
        for (const asg of assignments) {
          const kode = String(asg.Position?.code || '').toUpperCase();
          if (!kode) continue;
          if (MODERATOR_STRUKTUR_CODES.has(kode) || kode.includes('HUBIN')) {
            canApprove = true;
          }
          const div = mapStrukturCodeToDivision(kode);
          if (div) divisions.add(div);
        }
      } catch {
        // fallback ke role jika query assignment gagal
      }
    }

    if (canApprove) {
      return { userId, fullName, canApprove: true, allowedDivisions: 'ALL' };
    }

    if (divisions.size === 0) {
      if (roleUpper.includes('TU')) divisions.add('TU');
      else if (roleUpper.includes('KEPSEK')) {
        return { userId, fullName, canApprove: true, allowedDivisions: 'ALL' };
      }
    }

    return {
      userId,
      fullName,
      canApprove: false,
      allowedDivisions: divisions.size > 0 ? Array.from(divisions) : ['HUMAS'],
    };
  }

  public async getManageArticles(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }

    const actor = await this.resolveArticleActor(request, tenantId);
    const query = request.query || {};
    const result = await publicPortalService.getManageArticles(
      tenantId,
      {
        source_division: query?.source_division,
        approval_status: query?.approval_status,
        category: query?.category,
        search: query?.search,
        page: query?.page ? parseInt(query.page, 10) : 1,
        limit: query?.limit ? parseInt(query.limit, 10) : 25,
      },
      actor
    );

    return reply.send({
      success: true,
      ...result,
      actor: {
        can_approve: actor.canApprove,
        allowed_divisions: actor.allowedDivisions,
      },
    });
  }

  public async createArticle(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }

    const actor = await this.resolveArticleActor(request, tenantId);
    const body = request.body || {};
    const article = await publicPortalService.createArticle(tenantId, body, actor);

    // Publikasi ke FB/IG dipicu secara manual melalui tombol "Post FB/IG" agar admin dapat
    // memeriksa tampilan berita di Web Sekolah terlebih dahulu (tidak auto-post diam-diam).
    let socialResult: any = null;
    if (article.approval_status === 'APPROVED' && body.post_to_social === true) {
      socialResult = await publicPortalService
        .publishArticleToSocialMedia(tenantId, article.id, { force: true })
        .catch(() => null);
    }

    const msg =
      article.approval_status === 'APPROVED'
        ? socialResult?.status === 'SUCCESS'
          ? 'Warta diterbitkan ke Web Sekolah & otomatis terposting ke FB/IG'
          : 'Warta berhasil diterbitkan ke Web Sekolah'
        : article.approval_status === 'PENDING_REVIEW'
        ? 'Warta berhasil diajukan ke Humas untuk ACC publikasi'
        : 'Draft warta berhasil disimpan';
    return reply.status(201).send({ success: true, data: article, social: socialResult, message: msg });
  }

  public async updateArticle(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }
    const { id } = request.params || {};
    const actor = await this.resolveArticleActor(request, tenantId);

    try {
      const article = await publicPortalService.updateArticle(tenantId, id, request.body || {}, actor);
      return reply.send({ success: true, data: article, message: 'Warta berhasil diperbarui' });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal memperbarui warta' });
    }
  }

  public async submitArticleForReview(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }
    const { id } = request.params || {};
    const actor = await this.resolveArticleActor(request, tenantId);

    try {
      const article = await publicPortalService.submitArticleForReview(tenantId, id, actor);
      return reply.send({
        success: true,
        data: article,
        message: 'Draft berita berhasil diajukan ke Humas untuk persetujuan (ACC)',
      });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal mengajukan warta' });
    }
  }

  public async reviewArticle(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }
    const { id } = request.params || {};
    const body = request.body || {};
    const action = String(body.action || '').toUpperCase();
    if (action !== 'APPROVE' && action !== 'REJECT') {
      return reply.status(400).send({ success: false, message: 'Aksi review harus APPROVE atau REJECT' });
    }

    const actor = await this.resolveArticleActor(request, tenantId);

    try {
      const article = await publicPortalService.reviewArticle(
        tenantId,
        id,
        action as 'APPROVE' | 'REJECT',
        body.rejection_note,
        actor
      );

      // Publikasi ke FB/IG dipicu secara manual melalui tombol "Post FB/IG" (foreground modal)
      let socialResult: any = null;
      if (action === 'APPROVE' && body.post_to_social === true) {
        socialResult = await publicPortalService
          .publishArticleToSocialMedia(tenantId, id, { force: true })
          .catch(() => null);
      }

      return reply.send({
        success: true,
        data: article,
        social: socialResult,
        message:
          action === 'APPROVE'
            ? socialResult?.status === 'SUCCESS'
              ? 'Berita disetujui (ACC), tayang di Web Sekolah & otomatis terposting ke FB/IG!'
              : socialResult?.status === 'PARTIAL' || socialResult?.status === 'FAILED'
              ? `Berita tayang di Web Sekolah. Info Sosmed: ${socialResult.message}`
              : 'Berita disetujui (ACC) dan langsung tayang di Web Sekolah'
            : 'Berita dikembalikan ke divisi pengirim untuk revisi',
      });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal memproses review berita' });
    }
  }

  public async deleteArticle(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }
    const { id } = request.params || {};
    const actor = await this.resolveArticleActor(request, tenantId);

    try {
      await publicPortalService.deleteArticle(tenantId, id, actor);
      return reply.send({ success: true, message: 'Warta berhasil dihapus' });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal menghapus warta' });
    }
  }

  public async getSocialConfig(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }
    const actor = await this.resolveArticleActor(request, tenantId);
    if (!actor.canApprove) {
      return reply.status(403).send({ success: false, message: 'Hanya Humas / Admin yang dapat mengelola pengaturan Media Sosial' });
    }
    const data = await publicPortalService.getSocialConfig(tenantId);
    return reply.send({ success: true, data });
  }

  public async saveSocialConfig(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }
    const actor = await this.resolveArticleActor(request, tenantId);
    if (!actor.canApprove) {
      return reply.status(403).send({ success: false, message: 'Hanya Humas / Admin yang dapat menyimpan pengaturan Media Sosial' });
    }
    const data = await publicPortalService.saveSocialConfig(tenantId, request.body || {});
    return reply.send({
      success: true,
      data,
      message: 'Pengaturan Auto-Post Facebook & Instagram berhasil disimpan',
    });
  }

  public async testSocialConnection(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }
    const actor = await this.resolveArticleActor(request, tenantId);
    if (!actor.canApprove) {
      return reply.status(403).send({ success: false, message: 'Hanya Humas / Admin yang dapat menguji koneksi Media Sosial' });
    }
    const data = await publicPortalService.testSocialConnection(tenantId);
    return reply.send({ success: true, data });
  }

  public async postArticleToSocial(request: any, reply: any) {
    const tenantId = this.resolveCmsTenantId(request);
    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID tidak teridentifikasi' });
    }
    const actor = await this.resolveArticleActor(request, tenantId);
    if (!actor.canApprove) {
      return reply.status(403).send({ success: false, message: 'Hanya Humas / Admin yang dapat memposting ke Media Sosial' });
    }
    const { id } = request.params || {};
    const body = request.body || {};

    try {
      const result = await publicPortalService.publishArticleToSocialMedia(tenantId, id, {
        force: true,
        facebook: body.facebook,
        instagram: body.instagram,
      });
      return reply.send({
        success: result.status === 'SUCCESS' || result.status === 'PARTIAL',
        data: result,
        message: result.message,
      });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({
        success: false,
        message: err?.message || 'Gagal memposting berita ke Media Sosial',
      });
    }
  }
}

export const publicPortalController = new PublicPortalController();
