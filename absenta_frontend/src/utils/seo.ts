/**
 * Client-side SEO metadata synchronizer (pairs with Server-Side SEO Injection in scripts/start-web.cjs).
 * Keeps <title>, meta description, canonical link, OpenGraph, and Twitter Card accurate during SPA navigation.
 */

export interface PageSeoOptions {
  title: string;
  description?: string;
  image?: string | null;
  favicon?: string | null;
  type?: 'website' | 'article';
  canonicalUrl?: string;
  siteName?: string;
}

function upsertMeta(attr: 'name' | 'property', key: string, content?: string | null) {
  if (!content || typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  if (!href || typeof document === 'undefined') return;
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function applyPageSeo(opts: PageSeoOptions) {
  if (typeof document === 'undefined') return;

  const cleanTitle = opts.title.trim();
  if (cleanTitle) {
    document.title = cleanTitle;
    upsertMeta('property', 'og:title', cleanTitle);
    upsertMeta('name', 'twitter:title', cleanTitle);
  }

  const cleanDesc = opts.description?.replace(/\s+/g, ' ').trim().slice(0, 165);
  if (cleanDesc) {
    upsertMeta('name', 'description', cleanDesc);
    upsertMeta('property', 'og:description', cleanDesc);
    upsertMeta('name', 'twitter:description', cleanDesc);
  }

  const canonical = opts.canonicalUrl || (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '');
  if (canonical) {
    upsertCanonical(canonical);
    upsertMeta('property', 'og:url', canonical);
  }

  upsertMeta('property', 'og:type', opts.type || 'website');
  upsertMeta('property', 'og:locale', 'id_ID');
  if (opts.siteName) {
    upsertMeta('property', 'og:site_name', opts.siteName);
  }

  if (opts.image) {
    const absImage = opts.image.startsWith('http')
      ? opts.image
      : `${window.location.origin}${opts.image.startsWith('/') ? '' : '/'}${opts.image}`;
    upsertMeta('property', 'og:image', absImage);
    upsertMeta('name', 'twitter:image', absImage);
    upsertMeta('name', 'twitter:card', 'summary_large_image');
  }

  if (opts.favicon) {
    const absFav = opts.favicon.startsWith('http')
      ? opts.favicon
      : `${window.location.origin}${opts.favicon.startsWith('/') ? '' : '/'}${opts.favicon}`;
    for (const rel of ['icon', 'shortcut icon', 'apple-touch-icon']) {
      let link = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', rel);
        document.head.appendChild(link);
      }
      link.setAttribute('href', absFav);
    }
  }
}
