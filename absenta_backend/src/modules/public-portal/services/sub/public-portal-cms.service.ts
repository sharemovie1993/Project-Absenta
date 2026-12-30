import { prisma } from '@/utils/prisma';
import type {
  PublicArticleSummary,
  PublicArticleDetail,
  ArticleActorContext,
  ArticleDivisionSource,
} from '../../types/public-portal.types';
import {
  getPublicCache,
  setPublicCache,
  invalidatePublicTenantCache,
} from './public-portal-cache.helper';
import { clearDashboardActionHubCache } from '@/modules/dashboard/services/sub/dashboard-action-hub.service';

const VALID_DIVISIONS: readonly ArticleDivisionSource[] = [
  'HUMAS',
  'HUBIN',
  'KURIKULUM',
  'KESISWAAN',
  'SARPRAS',
  'BPBK',
  'KAPROG',
  'EKSKUL',
  'TU',
  'KEPSEK',
];

function normalizeDivision(raw?: string | null, fallback: ArticleDivisionSource = 'HUMAS'): ArticleDivisionSource {
  const upper = String(raw || '').trim().toUpperCase() as ArticleDivisionSource;
  return VALID_DIVISIONS.includes(upper) ? upper : fallback;
}

const WEB_CONFIG_KEYS = [
  'web_theme_color',
  'web_hero_title',
  'web_hero_subtitle',
  'web_hero_images',
  'web_sambutan_kepsek',
  'web_foto_kepsek',
  'web_visi',
  'web_misi',
  'web_social_links',
  'web_ppdb_active',
  'web_ppdb_url',
  'web_ppdb_announcement',
  'web_graduation_announce_active',
  'web_graduation_announce_date',
  'web_tefa_whatsapp',
] as const;

export class PublicPortalCmsService {
  /**
   * Daftar Berita & Artikel Terpublikasi (Konsumsi Publik Web Sekolah).
   */
  public async getArticles(
    tenantId: string,
    params: { category?: string; source_division?: string; page?: number; limit?: number; search?: string }
  ): Promise<{ data: PublicArticleSummary[]; total: number; page: number; total_pages: number }> {
    const page = Math.max(1, Number(params.page || 1));
    const limit = Math.min(50, Math.max(1, Number(params.limit || 9)));
    const skip = (page - 1) * limit;

    const cacheKey = `pub:articles:${tenantId}:${params.category || 'ALL'}:${params.source_division || 'ALL'}:${params.search || ''}:${page}:${limit}`;
    const cached = await getPublicCache<{
      data: PublicArticleSummary[];
      total: number;
      page: number;
      total_pages: number;
    }>(cacheKey);
    if (cached) return cached;

    const where: Record<string, unknown> = {
      tenant_id: tenantId,
      is_published: true,
      approval_status: 'APPROVED',
    };
    if (params.category && params.category !== 'ALL') where.category = params.category;
    if (params.source_division && params.source_division !== 'ALL') {
      where.source_division = normalizeDivision(params.source_division);
    }
    if (params.search) {
      where.OR = [
        { title: { contains: params.search, mode: 'insensitive' } },
        { excerpt: { contains: params.search, mode: 'insensitive' } },
      ];
    }

    const [articles, total] = await Promise.all([
      (prisma as any).publicSchoolArticle.findMany({
        where,
        select: {
          id: true,
          slug: true,
          title: true,
          excerpt: true,
          cover_image: true,
          category: true,
          source_division: true,
          approval_status: true,
          author_name: true,
          published_at: true,
          event_date: true,
          views_count: true,
        },
        orderBy: { published_at: 'desc' },
        skip,
        take: limit,
      }),
      (prisma as any).publicSchoolArticle.count({ where }),
    ]);

    const result = {
      data: articles.map((a: any) => ({
        ...a,
        source_division: a.source_division || 'HUMAS',
        approval_status: a.approval_status || 'APPROVED',
        published_at: a.published_at ? a.published_at.toISOString() : new Date().toISOString(),
        event_date: a.event_date ? a.event_date.toISOString() : null,
      })),
      total,
      page,
      total_pages: Math.ceil(total / limit) || 1,
    };

    await setPublicCache(cacheKey, result);
    return result;
  }

  /**
   * Daftar Berita Pengelola (Terfilter per Divisi & Alur Draft -> ACC Humas).
   */
  public async getManageArticles(
    tenantId: string,
    params: {
      source_division?: string;
      approval_status?: string;
      category?: string;
      search?: string;
      page?: number;
      limit?: number;
    },
    actor: ArticleActorContext
  ): Promise<{
    data: PublicArticleDetail[];
    total: number;
    page: number;
    total_pages: number;
    summary: { total: number; draft: number; pending_review: number; approved: number; rejected: number };
  }> {
    const page = Math.max(1, Number(params.page || 1));
    const limit = Math.min(100, Math.max(1, Number(params.limit || 25)));
    const skip = (page - 1) * limit;

    const baseScopeWhere: Record<string, unknown> = { tenant_id: tenantId };

    if (actor.allowedDivisions !== 'ALL') {
      const requested = params.source_division && params.source_division !== 'ALL'
        ? normalizeDivision(params.source_division)
        : null;
      if (requested && actor.allowedDivisions.includes(requested)) {
        baseScopeWhere.source_division = requested;
      } else {
        baseScopeWhere.source_division = { in: actor.allowedDivisions };
      }
    } else if (params.source_division && params.source_division !== 'ALL') {
      baseScopeWhere.source_division = normalizeDivision(params.source_division);
    }

    const where: Record<string, unknown> = { ...baseScopeWhere };
    if (params.approval_status && params.approval_status !== 'ALL') {
      where.approval_status = params.approval_status;
    }
    if (params.category && params.category !== 'ALL') {
      where.category = params.category;
    }
    if (params.search) {
      where.OR = [
        { title: { contains: params.search, mode: 'insensitive' } },
        { excerpt: { contains: params.search, mode: 'insensitive' } },
        { author_name: { contains: params.search, mode: 'insensitive' } },
      ];
    }

    const [articles, total, groupedCounts] = await Promise.all([
      (prisma as any).publicSchoolArticle.findMany({
        where,
        orderBy: [{ updated_at: 'desc' }, { created_at: 'desc' }],
        skip,
        take: limit,
      }),
      (prisma as any).publicSchoolArticle.count({ where }),
      (prisma as any).publicSchoolArticle.groupBy({
        by: ['approval_status'],
        where: baseScopeWhere,
        _count: { _all: true },
      }),
    ]);

    const summary = { total: 0, draft: 0, pending_review: 0, approved: 0, rejected: 0 };
    for (const row of groupedCounts || []) {
      const count = Number(row._count?._all || 0);
      summary.total += count;
      if (row.approval_status === 'DRAFT') summary.draft += count;
      else if (row.approval_status === 'PENDING_REVIEW') summary.pending_review += count;
      else if (row.approval_status === 'APPROVED') summary.approved += count;
      else if (row.approval_status === 'REJECTED') summary.rejected += count;
    }

    return {
      data: articles.map((a: any) => ({
        id: a.id,
        slug: a.slug,
        title: a.title,
        excerpt: a.excerpt,
        content: a.content,
        cover_image: a.cover_image,
        category: a.category,
        source_division: a.source_division || 'HUMAS',
        approval_status: a.approval_status || (a.is_published ? 'APPROVED' : 'DRAFT'),
        rejection_note: a.rejection_note || null,
        is_published: Boolean(a.is_published),
        author_name: a.author_name,
        created_by_id: a.created_by_id || null,
        reviewed_by_id: a.reviewed_by_id || null,
        reviewed_at: a.reviewed_at ? a.reviewed_at.toISOString() : null,
        published_at: a.published_at ? a.published_at.toISOString() : new Date().toISOString(),
        event_date: a.event_date ? a.event_date.toISOString() : null,
        views_count: a.views_count || 0,
        fb_post_id: a.fb_post_id || null,
        ig_media_id: a.ig_media_id || null,
        social_post_status: a.social_post_status || null,
        social_post_log: a.social_post_log || null,
        social_posted_at: a.social_posted_at ? a.social_posted_at.toISOString() : null,
        created_at: a.created_at ? a.created_at.toISOString() : undefined,
        updated_at: a.updated_at ? a.updated_at.toISOString() : undefined,
      })),
      total,
      page,
      total_pages: Math.ceil(total / limit) || 1,
      summary,
    };
  }

  /**
   * Detail Berita & Artikel Berdasarkan Slug.
   */
  public async getArticleBySlug(
    tenantId: string,
    slug: string
  ): Promise<PublicArticleDetail | null> {
    const cacheKey = `pub:article_detail:${tenantId}:${slug}`;
    const cached = await getPublicCache<PublicArticleDetail>(cacheKey);
    if (cached) return cached;

    const article = await (prisma as any).publicSchoolArticle.findUnique({
      where: { tenant_id_slug: { tenant_id: tenantId, slug } },
    });
    if (!article || !article.is_published || article.approval_status !== 'APPROVED') return null;

    (prisma as any).publicSchoolArticle
      .update({ where: { id: article.id }, data: { views_count: { increment: 1 } } })
      .catch(() => {});

    const detail: PublicArticleDetail = {
      id: article.id,
      slug: article.slug,
      title: article.title,
      excerpt: article.excerpt,
      content: article.content,
      cover_image: article.cover_image,
      category: article.category,
      source_division: article.source_division || 'HUMAS',
      approval_status: article.approval_status || 'APPROVED',
      author_name: article.author_name,
      published_at: article.published_at
        ? article.published_at.toISOString()
        : new Date().toISOString(),
      event_date: article.event_date ? article.event_date.toISOString() : null,
      views_count: article.views_count + 1,
    };

    await setPublicCache(cacheKey, detail, 300);
    return detail;
  }

  /**
   * Menyimpan Konfigurasi Web Sekolah Publik (CMS Pengaturan).
   */
  public async saveWebConfig(tenantId: string, payload: Record<string, unknown>): Promise<boolean> {
    for (const key of WEB_CONFIG_KEYS) {
      if (payload[key] !== undefined) {
        const raw = payload[key];
        const valStr = typeof raw === 'object' ? JSON.stringify(raw) : String(raw ?? '');

        const existing = await prisma.config.findFirst({ where: { tenant_id: tenantId, key } });
        if (existing) {
          await prisma.config.update({ where: { id: existing.id }, data: { value: valStr } });
        } else {
          await prisma.config.create({ data: { tenant_id: tenantId, key, value: valStr } });
        }
      }
    }

    await invalidatePublicTenantCache(tenantId);
    clearDashboardActionHubCache(tenantId);
    return true;
  }

  public async createArticle(
    tenantId: string,
    payload: any,
    actor?: ArticleActorContext
  ): Promise<any> {
    const slug =
      payload.slug ||
      payload.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '') +
        '-' +
        Date.now().toString(36);

    const canApprove = Boolean(actor?.canApprove);
    const defaultDivision: ArticleDivisionSource =
      actor && actor.allowedDivisions !== 'ALL' && actor.allowedDivisions.length > 0
        ? actor.allowedDivisions[0]
        : 'HUMAS';
    let sourceDivision = normalizeDivision(payload.source_division, defaultDivision);

    if (actor && actor.allowedDivisions !== 'ALL' && !actor.allowedDivisions.includes(sourceDivision)) {
      sourceDivision = actor.allowedDivisions[0] || defaultDivision;
    }

    const submitAction = String(payload.submit_action || (canApprove ? 'PUBLISH' : 'DRAFT')).toUpperCase();
    let approvalStatus: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' = 'DRAFT';
    let isPublished = false;

    if (canApprove && submitAction === 'PUBLISH') {
      approvalStatus = 'APPROVED';
      isPublished = true;
    } else if (submitAction === 'SUBMIT_REVIEW') {
      approvalStatus = 'PENDING_REVIEW';
      isPublished = false;
    } else {
      approvalStatus = 'DRAFT';
      isPublished = false;
    }

    const article = await (prisma as any).publicSchoolArticle.create({
      data: {
        tenant_id: tenantId,
        slug,
        title: payload.title,
        excerpt: payload.excerpt || null,
        content: payload.content || '',
        cover_image: payload.cover_image || null,
        category: payload.category || 'BERITA',
        source_division: sourceDivision,
        approval_status: approvalStatus,
        rejection_note: null,
        author_name: payload.author_name || actor?.fullName || 'Humas Sekolah',
        created_by_id: actor?.userId || null,
        reviewed_by_id: isPublished ? actor?.userId || null : null,
        reviewed_at: isPublished ? new Date() : null,
        is_published: isPublished,
        published_at: payload.published_at ? new Date(payload.published_at) : new Date(),
        event_date: payload.event_date ? new Date(payload.event_date) : null,
      },
    });

    await invalidatePublicTenantCache(tenantId);
    clearDashboardActionHubCache(tenantId);
    return article;
  }

  public async updateArticle(
    tenantId: string,
    id: string,
    payload: any,
    actor?: ArticleActorContext
  ): Promise<any> {
    const existing = await (prisma as any).publicSchoolArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      const err: any = new Error('Warta tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    const canApprove = Boolean(actor?.canApprove);
    if (
      actor &&
      actor.allowedDivisions !== 'ALL' &&
      !actor.allowedDivisions.includes(normalizeDivision(existing.source_division))
    ) {
      const err: any = new Error('Anda hanya dapat mengelola berita milik divisi Anda sendiri');
      err.statusCode = 403;
      throw err;
    }

    const dataToUpdate: Record<string, unknown> = {};
    if (payload.title !== undefined) dataToUpdate.title = payload.title;
    if (payload.slug !== undefined) dataToUpdate.slug = payload.slug;
    if (payload.excerpt !== undefined) dataToUpdate.excerpt = payload.excerpt;
    if (payload.content !== undefined) dataToUpdate.content = payload.content;
    if (payload.cover_image !== undefined) dataToUpdate.cover_image = payload.cover_image;
    if (payload.category !== undefined) dataToUpdate.category = payload.category;
    if (payload.author_name !== undefined) dataToUpdate.author_name = payload.author_name;
    if (payload.published_at !== undefined) dataToUpdate.published_at = new Date(payload.published_at);
    if (payload.event_date !== undefined) {
      dataToUpdate.event_date = payload.event_date ? new Date(payload.event_date) : null;
    }

    if (canApprove && payload.source_division !== undefined) {
      dataToUpdate.source_division = normalizeDivision(payload.source_division);
    }

    const submitAction = payload.submit_action ? String(payload.submit_action).toUpperCase() : null;
    if (canApprove) {
      if (submitAction === 'PUBLISH') {
        dataToUpdate.approval_status = 'APPROVED';
        dataToUpdate.is_published = true;
        dataToUpdate.rejection_note = null;
        dataToUpdate.reviewed_by_id = actor?.userId || null;
        dataToUpdate.reviewed_at = new Date();
      } else if (submitAction === 'DRAFT') {
        dataToUpdate.approval_status = 'DRAFT';
        dataToUpdate.is_published = false;
      } else if (payload.is_published !== undefined) {
        dataToUpdate.is_published = Boolean(payload.is_published);
        dataToUpdate.approval_status = payload.is_published ? 'APPROVED' : 'DRAFT';
      }
    } else {
      // Divisi pengirim tidak bisa langsung publish tanpa ACC Humas
      dataToUpdate.is_published = false;
      dataToUpdate.rejection_note = null;
      dataToUpdate.approval_status = submitAction === 'SUBMIT_REVIEW' ? 'PENDING_REVIEW' : 'DRAFT';
    }

    const article = await (prisma as any).publicSchoolArticle.update({
      where: { id },
      data: dataToUpdate,
    });

    await invalidatePublicTenantCache(tenantId);
    clearDashboardActionHubCache(tenantId);
    return article;
  }

  public async submitArticleForReview(
    tenantId: string,
    id: string,
    actor: ArticleActorContext
  ): Promise<any> {
    const existing = await (prisma as any).publicSchoolArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      const err: any = new Error('Warta tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    if (
      actor.allowedDivisions !== 'ALL' &&
      !actor.allowedDivisions.includes(normalizeDivision(existing.source_division))
    ) {
      const err: any = new Error('Anda hanya dapat mengajukan berita milik divisi Anda sendiri');
      err.statusCode = 403;
      throw err;
    }

    const updated = await (prisma as any).publicSchoolArticle.update({
      where: { id },
      data: {
        approval_status: 'PENDING_REVIEW',
        is_published: false,
        rejection_note: null,
      },
    });

    await invalidatePublicTenantCache(tenantId);
    clearDashboardActionHubCache(tenantId);
    return updated;
  }

  public async reviewArticle(
    tenantId: string,
    id: string,
    action: 'APPROVE' | 'REJECT',
    rejectionNote: string | undefined,
    actor: ArticleActorContext
  ): Promise<any> {
    if (!actor.canApprove) {
      const err: any = new Error('Hanya Humas / Admin / Pimpinan yang berwenang menyetujui (ACC) berita');
      err.statusCode = 403;
      throw err;
    }

    const existing = await (prisma as any).publicSchoolArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      const err: any = new Error('Warta tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    const isApprove = action === 'APPROVE';
    const updated = await (prisma as any).publicSchoolArticle.update({
      where: { id },
      data: {
        approval_status: isApprove ? 'APPROVED' : 'REJECTED',
        is_published: isApprove,
        published_at: isApprove ? existing.published_at || new Date() : existing.published_at,
        rejection_note: isApprove
          ? null
          : (rejectionNote || '').trim() || 'Mohon perbaiki redaksi/foto sebelum diajukan kembali.',
        reviewed_by_id: actor.userId || null,
        reviewed_at: new Date(),
      },
    });

    await invalidatePublicTenantCache(tenantId);
    clearDashboardActionHubCache(tenantId);
    return updated;
  }

  public async deleteArticle(
    tenantId: string,
    id: string,
    actor?: ArticleActorContext
  ): Promise<boolean> {
    const existing = await (prisma as any).publicSchoolArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      const err: any = new Error('Warta tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    if (
      actor &&
      actor.allowedDivisions !== 'ALL' &&
      !actor.allowedDivisions.includes(normalizeDivision(existing.source_division))
    ) {
      const err: any = new Error('Anda hanya dapat menghapus berita milik divisi Anda sendiri');
      err.statusCode = 403;
      throw err;
    }

    await (prisma as any).publicSchoolArticle.delete({ where: { id } });
    await invalidatePublicTenantCache(tenantId);
    clearDashboardActionHubCache(tenantId);
    return true;
  }
}

export const publicPortalCmsService = new PublicPortalCmsService();
