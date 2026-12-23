import { prisma } from '@/utils/prisma';

const GRAPH_API_BASE = 'https://graph.facebook.com/v21.0';

const SOCIAL_CONFIG_KEYS = [
  'web_social_autopost_enabled',
  'web_social_auto_on_approve',
  'web_meta_fb_page_id',
  'web_meta_ig_account_id',
  'web_meta_access_token',
  'web_social_default_hashtags',
] as const;

export interface SocialAutoPostConfig {
  enabled: boolean;
  auto_on_approve: boolean;
  fb_page_id: string;
  ig_account_id: string;
  has_access_token: boolean;
  access_token_masked: string;
  default_hashtags: string;
}

export interface SocialPublishResult {
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'SKIPPED';
  fb_post_id: string | null;
  fb_post_url?: string | null;
  ig_media_id: string | null;
  ig_post_url?: string | null;
  logs: string[];
  message: string;
}

function stripHtmlToPlainText(html: string): string {
  return (html || '')
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function maskToken(token: string): string {
  const clean = (token || '').trim();
  if (!clean) return '';
  if (clean.length <= 12) return '••••••••••••';
  return `${clean.slice(0, 6)}••••••••${clean.slice(-4)}`;
}

function extractFirstImageFromHtml(html: string): string | null {
  const m = (html || '').match(/<img[^>]+src=["']([^"']+)["']/i);
  return m?.[1]?.trim() || null;
}

function resolvePublicHttpsUrl(rawUrl: string | null | undefined, absentaBaseUrl: string): string | null {
  const u = (rawUrl || '').trim().replace(/^(\.\.\/)+/, '/');
  if (!u || /^data:/i.test(u)) return null;
  if (/^https:\/\//i.test(u)) return u;
  if (/^http:\/\//i.test(u)) {
    // Jika URL masih http:// di domain Absenta/sekolah, coba upgrade ke https:// agar lolos syarat Meta IG
    return u.replace(/^http:\/\//i, 'https://');
  }
  const cleanBase = absentaBaseUrl.replace(/\/+$/, '');
  if (!cleanBase) return null;
  if (u.startsWith('/')) {
    return `${cleanBase}${u}`;
  }
  return `${cleanBase}/${u}`;
}

/**
 * Meta Graph API mewajibkan Page Access Token (bukan System User Token langsung)
 * saat melakukan POST ke /{page_id}/feed atau /{page_id}/photos.
 * Helper ini otomatis menukar System User Token -> Page Access Token via
 * GET /{page_id}?fields=access_token, lalu fallback ke token asli jika sudah berupa Page Token.
 */
async function resolveFacebookPageAccessToken(
  fbPageId: string,
  token: string
): Promise<{ pageToken: string; exchanged: boolean; error?: string }> {
  const res = await metaGraphFetch(
    `${GRAPH_API_BASE}/${encodeURIComponent(fbPageId)}?fields=id,name,access_token&access_token=${encodeURIComponent(token)}`
  );
  if (res.ok && typeof res.data?.access_token === 'string' && res.data.access_token.trim()) {
    return { pageToken: res.data.access_token.trim(), exchanged: true };
  }
  return {
    pageToken: token,
    exchanged: false,
    error: res.ok ? undefined : res.errorMessage,
  };
}

async function metaGraphFetch(url: string, init?: RequestInit): Promise<{ ok: boolean; data: any; errorMessage?: string }> {
  try {
    const res = await fetch(url, init);
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || json?.error) {
      const msg = json?.error?.message || `HTTP ${res.status}`;
      return { ok: false, data: json, errorMessage: msg };
    }
    return { ok: true, data: json };
  } catch (err: any) {
    return { ok: false, data: null, errorMessage: err?.message || 'Koneksi ke Meta Graph API gagal' };
  }
}

export class PublicPortalSocialService {
  private static inFlightArticles = new Set<string>();

  private async readRawConfig(tenantId: string): Promise<Record<string, string>> {
    const rows = await prisma.config.findMany({
      where: {
        tenant_id: tenantId,
        key: { in: [...SOCIAL_CONFIG_KEYS] },
      },
      select: { key: true, value: true },
    });
    const map: Record<string, string> = {};
    for (const r of rows) {
      map[r.key] = r.value || '';
    }
    return map;
  }

  private async upsertConfig(tenantId: string, key: string, value: string): Promise<void> {
    const existing = await prisma.config.findFirst({ where: { tenant_id: tenantId, key } });
    if (existing) {
      await prisma.config.update({ where: { id: existing.id }, data: { value } });
    } else {
      await prisma.config.create({ data: { tenant_id: tenantId, key, value } });
    }
  }

  public async getSocialConfig(tenantId: string): Promise<SocialAutoPostConfig> {
    const raw = await this.readRawConfig(tenantId);
    const token = (raw.web_meta_access_token || '').trim();
    return {
      enabled: raw.web_social_autopost_enabled === 'true',
      auto_on_approve: raw.web_social_auto_on_approve === 'true',
      fb_page_id: (raw.web_meta_fb_page_id || '').trim(),
      ig_account_id: (raw.web_meta_ig_account_id || '').trim(),
      has_access_token: Boolean(token),
      access_token_masked: maskToken(token),
      default_hashtags: (raw.web_social_default_hashtags || '#BeritaSekolah #InfoSekolah').trim(),
    };
  }

  public async saveSocialConfig(
    tenantId: string,
    payload: {
      enabled?: boolean;
      auto_on_approve?: boolean;
      fb_page_id?: string;
      ig_account_id?: string;
      access_token?: string;
      clear_access_token?: boolean;
      default_hashtags?: string;
    }
  ): Promise<SocialAutoPostConfig> {
    if (payload.enabled !== undefined) {
      await this.upsertConfig(tenantId, 'web_social_autopost_enabled', payload.enabled ? 'true' : 'false');
    }
    if (payload.auto_on_approve !== undefined) {
      await this.upsertConfig(
        tenantId,
        'web_social_auto_on_approve',
        payload.auto_on_approve ? 'true' : 'false'
      );
    }
    if (payload.fb_page_id !== undefined) {
      await this.upsertConfig(tenantId, 'web_meta_fb_page_id', payload.fb_page_id.trim());
    }
    if (payload.ig_account_id !== undefined) {
      await this.upsertConfig(tenantId, 'web_meta_ig_account_id', payload.ig_account_id.trim());
    }
    if (payload.default_hashtags !== undefined) {
      await this.upsertConfig(tenantId, 'web_social_default_hashtags', payload.default_hashtags.trim());
    }
    if (payload.clear_access_token) {
      await this.upsertConfig(tenantId, 'web_meta_access_token', '');
    } else if (
      typeof payload.access_token === 'string' &&
      payload.access_token.trim() &&
      !payload.access_token.includes('••••')
    ) {
      await this.upsertConfig(tenantId, 'web_meta_access_token', payload.access_token.trim());
    }

    return this.getSocialConfig(tenantId);
  }

  public async testConnection(tenantId: string): Promise<{
    facebook: { configured: boolean; connected: boolean; name?: string; error?: string };
    instagram: { configured: boolean; connected: boolean; username?: string; error?: string };
  }> {
    const raw = await this.readRawConfig(tenantId);
    const token = (raw.web_meta_access_token || '').trim();
    const fbPageId = (raw.web_meta_fb_page_id || '').trim();
    const igAccountId = (raw.web_meta_ig_account_id || '').trim();

    if (!token) {
      return {
        facebook: { configured: Boolean(fbPageId), connected: false, error: 'Meta Access Token belum diisi' },
        instagram: { configured: Boolean(igAccountId), connected: false, error: 'Meta Access Token belum diisi' },
      };
    }

    const result: {
      facebook: { configured: boolean; connected: boolean; name?: string; error?: string };
      instagram: { configured: boolean; connected: boolean; username?: string; error?: string };
    } = {
      facebook: { configured: Boolean(fbPageId), connected: false },
      instagram: { configured: Boolean(igAccountId), connected: false },
    };

    if (fbPageId) {
      const fbRes = await metaGraphFetch(
        `${GRAPH_API_BASE}/${encodeURIComponent(fbPageId)}?fields=id,name&access_token=${encodeURIComponent(token)}`
      );
      if (fbRes.ok && fbRes.data?.id) {
        result.facebook = { configured: true, connected: true, name: fbRes.data.name || fbPageId };
      } else {
        result.facebook = { configured: true, connected: false, error: fbRes.errorMessage };
      }
    }

    if (igAccountId) {
      const igRes = await metaGraphFetch(
        `${GRAPH_API_BASE}/${encodeURIComponent(igAccountId)}?fields=id,username,name&access_token=${encodeURIComponent(token)}`
      );
      if (igRes.ok && igRes.data?.id) {
        result.instagram = {
          configured: true,
          connected: true,
          username: igRes.data.username ? `@${igRes.data.username}` : igRes.data.name || igAccountId,
        };
      } else {
        result.instagram = { configured: true, connected: false, error: igRes.errorMessage };
      }
    }

    return result;
  }

  public buildCaption(params: {
    title: string;
    content: string;
    excerpt?: string | null;
    division?: string | null;
    category?: string | null;
    articleUrl?: string | null;
    defaultHashtags?: string;
  }): string {
    const titleLine = params.title.trim().toUpperCase();
    const bodyText = stripHtmlToPlainText(params.content) || (params.excerpt || '').trim();

    const tagsSet = new Set<string>();
    for (const t of (params.defaultHashtags || '').split(/\s+/)) {
      const clean = t.trim();
      if (clean) tagsSet.add(clean.startsWith('#') ? clean : `#${clean}`);
    }
    if (params.division) {
      const divTag = `#${params.division.replace(/[^a-zA-Z0-9]/g, '')}`;
      if (divTag.length > 1) tagsSet.add(divTag);
    }
    if (params.category) {
      const catTag = `#${params.category.replace(/[^a-zA-Z0-9]/g, '')}`;
      if (catTag.length > 1) tagsSet.add(catTag);
    }

    const footerParts: string[] = [];
    if (params.articleUrl) {
      footerParts.push(`Baca selengkapnya:\n${params.articleUrl}`);
    }
    if (tagsSet.size > 0) {
      footerParts.push(Array.from(tagsSet).join(' '));
    }
    const footer = footerParts.join('\n\n');

    // Batas aman Instagram 2.200 karakter
    const maxTotal = 2150;
    const overhead = titleLine.length + footer.length + 6;
    const maxBody = Math.max(120, maxTotal - overhead);
    const trimmedBody =
      bodyText.length > maxBody ? `${bodyText.slice(0, maxBody - 3).trimEnd()}...` : bodyText;

    return [titleLine, trimmedBody, footer].filter(Boolean).join('\n\n');
  }

  public async publishArticleToSocialMedia(
    tenantId: string,
    articleId: string,
    options?: { force?: boolean; facebook?: boolean; instagram?: boolean }
  ): Promise<SocialPublishResult> {
    const lockKey = `${tenantId}:${articleId}`;
    if (PublicPortalSocialService.inFlightArticles.has(lockKey)) {
      return {
        status: 'SKIPPED',
        fb_post_id: null,
        ig_media_id: null,
        logs: ['Proses posting untuk berita ini sedang berjalan — mencegah posting ganda.'],
        message: 'Berita ini sedang dalam proses posting ke Facebook & Instagram, harap tunggu selesai.',
      };
    }

    PublicPortalSocialService.inFlightArticles.add(lockKey);
    try {
      return await this.executePublishArticleToSocialMedia(tenantId, articleId, options);
    } finally {
      PublicPortalSocialService.inFlightArticles.delete(lockKey);
    }
  }

  private async executePublishArticleToSocialMedia(
    tenantId: string,
    articleId: string,
    options?: { force?: boolean; facebook?: boolean; instagram?: boolean }
  ): Promise<SocialPublishResult> {
    const raw = await this.readRawConfig(tenantId);
    const enabled = raw.web_social_autopost_enabled === 'true';
    const token = (raw.web_meta_access_token || '').trim();
    const fbPageId = (raw.web_meta_fb_page_id || '').trim();
    const igAccountId = (raw.web_meta_ig_account_id || '').trim();

    if (!options?.force && !enabled) {
      return {
        status: 'SKIPPED',
        fb_post_id: null,
        ig_media_id: null,
        logs: ['Auto-Post media sosial sedang nonaktif'],
        message: 'Auto-Post media sosial sedang nonaktif',
      };
    }

    if (!token || (!fbPageId && !igAccountId)) {
      return {
        status: 'SKIPPED',
        fb_post_id: null,
        ig_media_id: null,
        logs: ['Konfigurasi Meta Access Token / Page ID / IG Account ID belum lengkap'],
        message: 'Konfigurasi Meta Graph API belum lengkap',
      };
    }

    const [article, tenant, sekolah] = await Promise.all([
      (prisma as any).publicSchoolArticle.findFirst({ where: { id: articleId, tenant_id: tenantId } }),
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { subdomain: true, custom_domain: true } }),
      prisma.sekolah.findFirst({ where: { tenant_id: tenantId }, select: { website: true } }),
    ]);

    if (!article) {
      const err: any = new Error('Warta tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    const absentaBaseUrl = tenant?.custom_domain
      ? `https://${tenant.custom_domain.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`
      : tenant?.subdomain
      ? `https://${tenant.subdomain}.absenta.id`
      : '';

    const rawWebsite = (sekolah?.website || '').trim();
    const normalizedWebsite = absentaBaseUrl
      ? absentaBaseUrl
      : rawWebsite
      ? /^https?:\/\//i.test(rawWebsite)
        ? rawWebsite.replace(/\/+$/, '')
        : `https://${rawWebsite.replace(/\/+$/, '')}`
      : '';

    const articleUrl = tenant?.custom_domain
      ? `${absentaBaseUrl}/berita/${article.slug}`
      : tenant?.subdomain
      ? `${absentaBaseUrl}/portal/${tenant.subdomain}/berita/${article.slug}`
      : normalizedWebsite
      ? `${normalizedWebsite}/berita/${article.slug}`
      : '';

    const rawImageCandidate = article.cover_image || extractFirstImageFromHtml(article.content || '');
    const imageUrl = resolvePublicHttpsUrl(rawImageCandidate, absentaBaseUrl || normalizedWebsite);

    const caption = this.buildCaption({
      title: article.title,
      content: article.content || '',
      excerpt: article.excerpt,
      division: article.source_division,
      category: article.category,
      articleUrl,
      defaultHashtags: raw.web_social_default_hashtags || '#BeritaSekolah #InfoSekolah',
    });

    const wantFb = options?.facebook !== false && Boolean(fbPageId);
    const wantIg = options?.instagram !== false && Boolean(igAccountId);

    let fbPostId: string | null = article.fb_post_id || null;
    let fbPostUrl: string | null = null;
    let igMediaId: string | null = article.ig_media_id || null;
    let igPostUrl: string | null = null;
    let successCount = 0;
    let attemptCount = 0;
    const logs: string[] = [];

    // 1. Facebook Page Post (otomatis tukar System User Token -> Page Access Token)
    if (wantFb) {
      attemptCount++;
      const { pageToken } = await resolveFacebookPageAccessToken(fbPageId, token);

      if (imageUrl) {
        const body = new URLSearchParams({
          url: imageUrl,
          caption,
          access_token: pageToken,
        });
        const fbRes = await metaGraphFetch(`${GRAPH_API_BASE}/${encodeURIComponent(fbPageId)}/photos`, {
          method: 'POST',
          body,
        });
        if (fbRes.ok && (fbRes.data?.post_id || fbRes.data?.id)) {
          fbPostId = String(fbRes.data.post_id || fbRes.data.id);
          fbPostUrl = `https://www.facebook.com/${fbPostId}`;
          const permRes = await metaGraphFetch(
            `${GRAPH_API_BASE}/${encodeURIComponent(fbPostId)}?fields=permalink_url&access_token=${encodeURIComponent(pageToken)}`
          );
          if (permRes.ok && permRes.data?.permalink_url) {
            fbPostUrl = String(permRes.data.permalink_url);
          }
          successCount++;
          logs.push(`Facebook Page: berhasil terposting (ID: ${fbPostId}) [FB_URL:${fbPostUrl}]`);
        } else {
          logs.push(`Facebook Page gagal: ${fbRes.errorMessage || 'Unknown error'}`);
        }
      } else {
        const params: Record<string, string> = {
          message: caption,
          access_token: pageToken,
        };
        if (articleUrl) params.link = articleUrl;
        const fbRes = await metaGraphFetch(`${GRAPH_API_BASE}/${encodeURIComponent(fbPageId)}/feed`, {
          method: 'POST',
          body: new URLSearchParams(params),
        });
        if (fbRes.ok && fbRes.data?.id) {
          fbPostId = String(fbRes.data.id);
          fbPostUrl = `https://www.facebook.com/${fbPostId}`;
          const permRes = await metaGraphFetch(
            `${GRAPH_API_BASE}/${encodeURIComponent(fbPostId)}?fields=permalink_url&access_token=${encodeURIComponent(pageToken)}`
          );
          if (permRes.ok && permRes.data?.permalink_url) {
            fbPostUrl = String(permRes.data.permalink_url);
          }
          successCount++;
          logs.push(`Facebook Page (teks/link): berhasil terposting (ID: ${fbPostId}) [FB_URL:${fbPostUrl}]`);
        } else {
          logs.push(`Facebook Page gagal: ${fbRes.errorMessage || 'Unknown error'}`);
        }
      }
    }

    // 2. Instagram Business Post (2-step container -> media_publish)
    if (wantIg) {
      attemptCount++;
      if (!imageUrl || !/^https:\/\//i.test(imageUrl)) {
        logs.push(
          rawImageCandidate
            ? `Instagram dilewati: URL Foto Sampul tidak valid HTTPS publik (${rawImageCandidate})`
            : 'Instagram dilewati: Berita ini belum memiliki Foto Sampul (upload foto sampul agar bisa diposting ke Instagram)'
        );
      } else {
        const containerRes = await metaGraphFetch(
          `${GRAPH_API_BASE}/${encodeURIComponent(igAccountId)}/media`,
          {
            method: 'POST',
            body: new URLSearchParams({
              image_url: imageUrl,
              caption,
              access_token: token,
            }),
          }
        );

        if (!containerRes.ok || !containerRes.data?.id) {
          logs.push(`Instagram container gagal: ${containerRes.errorMessage || 'Unknown error'}`);
        } else {
          const creationId = String(containerRes.data.id);
          // Beri jeda singkat agar Meta selesai memproses gambar container
          await new Promise((resolve) => setTimeout(resolve, 1500));

          const publishRes = await metaGraphFetch(
            `${GRAPH_API_BASE}/${encodeURIComponent(igAccountId)}/media_publish`,
            {
              method: 'POST',
              body: new URLSearchParams({
                creation_id: creationId,
                access_token: token,
              }),
            }
          );

          if (publishRes.ok && publishRes.data?.id) {
            igMediaId = String(publishRes.data.id);
            const igPermRes = await metaGraphFetch(
              `${GRAPH_API_BASE}/${encodeURIComponent(igMediaId)}?fields=permalink&access_token=${encodeURIComponent(token)}`
            );
            if (igPermRes.ok && igPermRes.data?.permalink) {
              igPostUrl = String(igPermRes.data.permalink);
            } else {
              const igUserRes = await metaGraphFetch(
                `${GRAPH_API_BASE}/${encodeURIComponent(igAccountId)}?fields=username&access_token=${encodeURIComponent(token)}`
              );
              if (igUserRes.ok && igUserRes.data?.username) {
                igPostUrl = `https://www.instagram.com/${igUserRes.data.username}/`;
              }
            }
            successCount++;
            logs.push(
              igPostUrl
                ? `Instagram: berhasil terposting (Media ID: ${igMediaId}) [IG_URL:${igPostUrl}]`
                : `Instagram: berhasil terposting (Media ID: ${igMediaId})`
            );
          } else {
            logs.push(`Instagram publish gagal: ${publishRes.errorMessage || 'Unknown error'}`);
          }
        }
      }
    }

    const status: SocialPublishResult['status'] =
      attemptCount === 0
        ? 'SKIPPED'
        : successCount === attemptCount
        ? 'SUCCESS'
        : successCount > 0
        ? 'PARTIAL'
        : 'FAILED';

    const logText = logs.join(' | ');
    await (prisma as any).publicSchoolArticle.update({
      where: { id: article.id },
      data: {
        fb_post_id: fbPostId,
        ig_media_id: igMediaId,
        social_post_status: status,
        social_post_log: logText,
        social_posted_at: successCount > 0 ? new Date() : article.social_posted_at,
      },
    });

    const message =
      status === 'SUCCESS'
        ? 'Berita berhasil dibagikan otomatis ke Media Sosial!'
        : status === 'PARTIAL'
        ? `Sebagian berhasil dibagikan: ${logText}`
        : `Gagal membagikan ke Media Sosial: ${logText}`;

    return {
      status,
      fb_post_id: fbPostId,
      fb_post_url: fbPostUrl,
      ig_media_id: igMediaId,
      ig_post_url: igPostUrl,
      logs,
      message,
    };
  }
}

export const publicPortalSocialService = new PublicPortalSocialService();
