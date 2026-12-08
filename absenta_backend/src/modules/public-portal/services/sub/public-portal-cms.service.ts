import { prisma } from '@/utils/prisma';
import type { PublicArticleSummary, PublicArticleDetail } from '../../types/public-portal.types';
import {
  getPublicCache,
  setPublicCache,
  invalidatePublicTenantCache,
} from './public-portal-cache.helper';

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
   * Daftar Berita & Artikel Terpublikasi.
   */
  public async getArticles(
    tenantId: string,
    params: { category?: string; page?: number; limit?: number; search?: string }
  ): Promise<{ data: PublicArticleSummary[]; total: number; page: number; total_pages: number }> {
    const page = Math.max(1, Number(params.page || 1));
    const limit = Math.min(50, Math.max(1, Number(params.limit || 9)));
    const skip = (page - 1) * limit;

    const cacheKey = `pub:articles:${tenantId}:${params.category || 'ALL'}:${params.search || ''}:${page}:${limit}`;
    const cached = await getPublicCache<{
      data: PublicArticleSummary[];
      total: number;
      page: number;
      total_pages: number;
    }>(cacheKey);
    if (cached) return cached;

    const where: Record<string, unknown> = { tenant_id: tenantId, is_published: true };
    if (params.category && params.category !== 'ALL') where.category = params.category;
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
    if (!article || !article.is_published) return null;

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
    return true;
  }

  public async createArticle(tenantId: string, payload: any): Promise<any> {
    const slug =
      payload.slug ||
      payload.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '') +
        '-' +
        Date.now().toString(36);

    const article = await (prisma as any).publicSchoolArticle.create({
      data: {
        tenant_id: tenantId,
        slug,
        title: payload.title,
        excerpt: payload.excerpt || null,
        content: payload.content || '',
        cover_image: payload.cover_image || null,
        category: payload.category || 'BERITA',
        author_name: payload.author_name || 'Humas Sekolah',
        is_published: payload.is_published !== false,
        published_at: payload.published_at ? new Date(payload.published_at) : new Date(),
        event_date: payload.event_date ? new Date(payload.event_date) : null,
      },
    });

    await invalidatePublicTenantCache(tenantId);
    return article;
  }

  public async updateArticle(tenantId: string, id: string, payload: any): Promise<any> {
    const dataToUpdate: Record<string, unknown> = {};
    if (payload.title !== undefined) dataToUpdate.title = payload.title;
    if (payload.slug !== undefined) dataToUpdate.slug = payload.slug;
    if (payload.excerpt !== undefined) dataToUpdate.excerpt = payload.excerpt;
    if (payload.content !== undefined) dataToUpdate.content = payload.content;
    if (payload.cover_image !== undefined) dataToUpdate.cover_image = payload.cover_image;
    if (payload.category !== undefined) dataToUpdate.category = payload.category;
    if (payload.author_name !== undefined) dataToUpdate.author_name = payload.author_name;
    if (payload.is_published !== undefined) dataToUpdate.is_published = payload.is_published;
    if (payload.published_at !== undefined) dataToUpdate.published_at = new Date(payload.published_at);
    if (payload.event_date !== undefined) {
      dataToUpdate.event_date = payload.event_date ? new Date(payload.event_date) : null;
    }

    const article = await (prisma as any).publicSchoolArticle.update({
      where: { id },
      data: dataToUpdate,
    });

    await invalidatePublicTenantCache(tenantId);
    return article;
  }

  public async deleteArticle(tenantId: string, id: string): Promise<boolean> {
    await (prisma as any).publicSchoolArticle.delete({ where: { id } });
    await invalidatePublicTenantCache(tenantId);
    return true;
  }
}

export const publicPortalCmsService = new PublicPortalCmsService();
