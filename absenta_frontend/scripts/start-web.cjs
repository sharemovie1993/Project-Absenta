const http = require('http');
const path = require('path');
const fs = require('fs');

process.title = 'absenta-web';

const frontendPort = parseInt(process.env.PORT || '5175', 10);
const backendPort = parseInt(process.env.BACKEND_PORT || '3003', 10);
const backendHost = process.env.BACKEND_HOST || '127.0.0.1';
const distPath = path.resolve(__dirname, '..', 'dist');

if (!fs.existsSync(distPath)) {
  console.error('\x1b[31m[Frontend] ERROR: Folder "dist" tidak ditemukan!\x1b[0m');
  console.error('\x1b[33m[Frontend] Silakan jalankan "npm run build" terlebih dahulu.\x1b[0m');
  process.exit(1);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const STATIC_ASSET_EXTENSIONS = new Set([
  '.js', '.mjs', '.cjs', '.css', '.map',
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.avif',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.json', '.txt', '.xml', '.pdf', '.csv',
  '.mp3', '.wav', '.ogg', '.mp4', '.webm', '.wasm', '.webmanifest',
]);

// ── Lightweight In-Memory SEO & Sitemap Cache (5 minutes TTL) ──
const SEO_CACHE_TTL_MS = 5 * 60 * 1000;
const seoCache = new Map();

function getCached(key) {
  const entry = seoCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    seoCache.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCached(key, value, ttlMs = SEO_CACHE_TTL_MS) {
  if (seoCache.size > 500) {
    const firstKey = seoCache.keys().next().value;
    if (firstKey) seoCache.delete(firstKey);
  }
  seoCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function fetchBackendJson(apiPath, timeoutMs = 800) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: backendHost,
        port: backendPort,
        path: apiPath,
        timeout: timeoutMs,
        headers: { Accept: 'application/json' },
      },
      (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          resolve(null);
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 512 * 1024) {
            req.destroy();
            resolve(null);
          }
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

function escapeHtmlAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function stripHtmlTags(str) {
  return String(str ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveHostInfo(req) {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .split(':')[0]
    .trim()
    .toLowerCase();
  const cleanHost = rawHost.replace(/^www\./, '');
  const isIpOrLocal =
    !cleanHost ||
    cleanHost === 'localhost' ||
    cleanHost === '127.0.0.1' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(cleanHost);
  const isAbsentaSubdomain = cleanHost.endsWith('.absenta.id');
  const isCustomSchoolDomain = !isIpOrLocal && !isAbsentaSubdomain && cleanHost !== 'absenta.id';

  let identifier = null;
  if (isCustomSchoolDomain) {
    identifier = cleanHost;
  } else if (isAbsentaSubdomain) {
    identifier = cleanHost.replace(/\.absenta\.id$/, '');
  }

  return {
    rawHost: rawHost || 'absenta.id',
    cleanHost,
    isIpOrLocal,
    isAbsentaSubdomain,
    isCustomSchoolDomain,
    identifier,
    origin: `https://${rawHost || 'absenta.id'}`,
  };
}

function resolveAbsoluteUrl(origin, maybeUrl) {
  if (!maybeUrl) return null;
  const s = String(maybeUrl).trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('/')) return `${origin}${s}`;
  return `${origin}/${s}`;
}

async function getSchoolProfileCached(identifier) {
  if (!identifier) return null;
  const key = `profile:${identifier}`;
  const cached = getCached(key);
  if (cached !== undefined) return cached;
  const res = await fetchBackendJson(`/api/public/portal/${encodeURIComponent(identifier)}/profile`);
  const profile = res && res.success && res.data ? res.data : null;
  setCached(key, profile, profile ? SEO_CACHE_TTL_MS : 60 * 1000);
  return profile;
}

async function getArticleCached(identifier, slug) {
  if (!identifier || !slug) return null;
  const key = `article:${identifier}:${slug}`;
  const cached = getCached(key);
  if (cached !== undefined) return cached;
  const res = await fetchBackendJson(
    `/api/public/portal/${encodeURIComponent(identifier)}/articles/${encodeURIComponent(slug)}`
  );
  const article = res && res.success && res.data ? res.data : null;
  setCached(key, article, article ? SEO_CACHE_TTL_MS : 60 * 1000);
  return article;
}

function buildSchoolJsonLd(profile, origin, canonicalUrl, imageUrl) {
  const addressParts = {
    '@type': 'PostalAddress',
    ...(profile.alamat ? { streetAddress: profile.alamat } : {}),
    ...(profile.kota ? { addressLocality: profile.kota } : {}),
    ...(profile.provinsi ? { addressRegion: profile.provinsi } : {}),
    ...(profile.kode_pos ? { postalCode: profile.kode_pos } : {}),
    addressCountry: 'ID',
  };

  const socialLinks = profile.web_config && profile.web_config.social_links
    ? Object.values(profile.web_config.social_links).filter((v) => typeof v === 'string' && /^https?:\/\//i.test(v))
    : [];

  return {
    '@context': 'https://schema.org',
    '@type': profile.jenjang === 'SMK' || profile.jenjang === 'SMA' ? 'HighSchool' : 'EducationalOrganization',
    name: profile.nama,
    url: canonicalUrl || origin,
    ...(profile.logo_url ? { logo: resolveAbsoluteUrl(origin, profile.logo_url) } : {}),
    ...(imageUrl ? { image: imageUrl } : {}),
    ...(profile.telepon ? { telephone: profile.telepon } : {}),
    ...(profile.email ? { email: profile.email } : {}),
    ...(Object.keys(addressParts).length > 2 ? { address: addressParts } : {}),
    ...(socialLinks.length > 0 ? { sameAs: socialLinks } : {}),
  };
}

function injectSeoIntoHtml(baseHtml, seo) {
  let html = baseHtml;
  const safeTitle = escapeHtmlAttr(seo.title);
  const safeDesc = escapeHtmlAttr(seo.description);
  const safeUrl = escapeHtmlAttr(seo.canonicalUrl);
  const safeSiteName = escapeHtmlAttr(seo.siteName);
  const safeType = escapeHtmlAttr(seo.ogType || 'website');

  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );
  html = html.replace(
    /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:type" content="${safeType}" />`
  );

  const extraTags = [
    `<link rel="canonical" href="${safeUrl}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta property="og:site_name" content="${safeSiteName}" />`,
    `<meta property="og:locale" content="id_ID" />`,
    `<meta name="twitter:card" content="${seo.imageUrl ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
  ];

  if (seo.imageUrl) {
    const safeImg = escapeHtmlAttr(seo.imageUrl);
    extraTags.push(`<meta property="og:image" content="${safeImg}" />`);
    extraTags.push(`<meta name="twitter:image" content="${safeImg}" />`);
  }

  if (seo.robots) {
    extraTags.push(`<meta name="robots" content="${escapeHtmlAttr(seo.robots)}" />`);
  }

  if (seo.jsonLd) {
    const safeJsonLd = JSON.stringify(seo.jsonLd).replace(/</g, '\\u003c');
    extraTags.push(`<script type="application/ld+json">${safeJsonLd}</script>`);
  }

  if (seo.faviconUrl) {
    const safeFav = escapeHtmlAttr(seo.faviconUrl);
    html = html.replace(
      /<link\s+rel="icon"[^>]*\/?>/i,
      `<link rel="icon" href="${safeFav}" />\n    <link rel="shortcut icon" href="${safeFav}" />\n    <link rel="apple-touch-icon" href="${safeFav}" />`
    );
  }

  html = html.replace(/<\/head>/i, `    ${extraTags.join('\n    ')}\n  </head>`);
  return html;
}

async function resolvePageSeo(req, decodedPath) {
  const hostInfo = resolveHostInfo(req);
  if (hostInfo.isIpOrLocal || !hostInfo.identifier) {
    return null;
  }

  const profile = await getSchoolProfileCached(hostInfo.identifier);
  if (!profile || !profile.nama) {
    return null;
  }

  const cleanPath = decodedPath === '/' ? '/' : decodedPath.replace(/\/+$/, '');
  const canonicalUrl = `${hostInfo.origin}${cleanPath === '/' ? '/' : cleanPath}`;
  const schoolName = profile.nama;
  const loc = [profile.kota, profile.provinsi].filter(Boolean).join(', ');
  const heroImage =
    (profile.web_config && Array.isArray(profile.web_config.hero_images) && profile.web_config.hero_images[0]) ||
    profile.logo_url ||
    null;
  const defaultImageUrl = resolveAbsoluteUrl(hostInfo.origin, heroImage) || resolveAbsoluteUrl(hostInfo.origin, '/logo.png');
  const schoolLogoUrl = resolveAbsoluteUrl(hostInfo.origin, profile.logo_url);
  // Untuk custom domain web sekolah & portal /portal/:slug, gunakan logo masing-masing sekolah sebagai favicon
  const faviconUrl = (hostInfo.isCustomSchoolDomain || cleanPath.startsWith('/portal/')) ? schoolLogoUrl : null;

  // 1. Article detail page (/berita/:slug or /portal/:tenant/berita/:slug)
  const articleMatch = cleanPath.match(/^(?:\/portal\/[^/]+)?\/berita\/([^/]+)$/i);
  if (articleMatch) {
    const slug = articleMatch[1];
    const article = await getArticleCached(hostInfo.identifier, slug);
    if (article && article.title) {
      const excerpt = stripHtmlTags(article.excerpt || article.content || '').slice(0, 160);
      const artImage = resolveAbsoluteUrl(hostInfo.origin, article.thumbnail_url) || defaultImageUrl;
      return {
        title: `${article.title} — ${schoolName}`,
        description: excerpt || `Berita dan informasi resmi terbaru dari ${schoolName}.`,
        canonicalUrl,
        siteName: schoolName,
        ogType: 'article',
        imageUrl: artImage,
        faviconUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'NewsArticle',
          headline: article.title,
          description: excerpt || `Berita resmi ${schoolName}`,
          ...(artImage ? { image: [artImage] } : {}),
          ...(article.published_at || article.created_at
            ? { datePublished: article.published_at || article.created_at }
            : {}),
          author: { '@type': 'Organization', name: schoolName },
          publisher: {
            '@type': 'Organization',
            name: schoolName,
            ...(profile.logo_url ? { logo: { '@type': 'ImageObject', url: resolveAbsoluteUrl(hostInfo.origin, profile.logo_url) } } : {}),
          },
          mainEntityOfPage: canonicalUrl,
        },
      };
    }
  }

  // 2. Jurusan / Program Keahlian detail page
  const jurusanMatch = cleanPath.match(/^(?:\/portal\/[^/]+)?\/jurusan\/([^/]+)$/i);
  if (jurusanMatch) {
    const jurName = decodeURIComponent(jurusanMatch[1]).replace(/[-_]+/g, ' ');
    return {
      title: `Program Keahlian ${jurName} — ${schoolName}`,
      description: `Informasi lengkap kompetensi keahlian ${jurName}, kurikulum, prospek karir, dan fasilitas praktik di ${schoolName}${loc ? ` (${loc})` : ''}.`,
      canonicalUrl,
      siteName: schoolName,
      ogType: 'website',
      imageUrl: defaultImageUrl,
      faviconUrl,
      jsonLd: buildSchoolJsonLd(profile, hostInfo.origin, canonicalUrl, defaultImageUrl),
    };
  }

  // 3. Ekstrakurikuler detail page
  const eskulMatch = cleanPath.match(/^(?:\/portal\/[^/]+)?\/eskul\/([^/]+)$/i);
  if (eskulMatch) {
    const eskulName = decodeURIComponent(eskulMatch[1]).replace(/[-_]+/g, ' ');
    return {
      title: `Ekstrakurikuler ${eskulName} — ${schoolName}`,
      description: `Profil kegiatan, prestasi, dan jadwal ekstrakurikuler ${eskulName} di ${schoolName}.`,
      canonicalUrl,
      siteName: schoolName,
      ogType: 'website',
      imageUrl: defaultImageUrl,
      faviconUrl,
      jsonLd: buildSchoolJsonLd(profile, hostInfo.origin, canonicalUrl, defaultImageUrl),
    };
  }

  // 4. Custom School Website Homepage / Public Sections (e.g. smkn1plered.sch.id)
  if (hostInfo.isCustomSchoolDomain || cleanPath.startsWith('/portal/')) {
    const subtitle = stripHtmlTags(profile.web_config && profile.web_config.hero_subtitle);
    const statJurusan = profile.stats && profile.stats.total_jurusan > 0 ? `${profile.stats.total_jurusan} program keahlian, ` : '';
    const desc =
      (subtitle && subtitle.length >= 40 ? subtitle : null) ||
      `Website resmi ${schoolName}${loc ? `, ${loc}` : ''}. Informasi profil sekolah, ${statJurusan}berita terkini, prestasi siswa, PPDB, dan layanan publik digital.`;

    return {
      title: `${schoolName} — Website Resmi Sekolah`,
      description: desc.slice(0, 165),
      canonicalUrl,
      siteName: schoolName,
      ogType: 'website',
      imageUrl: defaultImageUrl,
      faviconUrl,
      jsonLd: buildSchoolJsonLd(profile, hostInfo.origin, canonicalUrl, defaultImageUrl),
    };
  }

  // 5. Internal Absenta School Portal Subdomain (e.g. smkn1pld.absenta.id)
  return {
    title: `${schoolName} — Portal Presensi & Akademik Digital`,
    description: `Portal resmi sistem presensi, jadwal KBM, rapor, dan manajemen akademik digital ${schoolName}${loc ? ` (${loc})` : ''} berbasis Absenta.`,
    canonicalUrl,
    siteName: `${schoolName} — Absenta`,
    ogType: 'website',
    imageUrl: resolveAbsoluteUrl(hostInfo.origin, profile.logo_url) || defaultImageUrl,
    jsonLd: buildSchoolJsonLd(profile, hostInfo.origin, canonicalUrl, defaultImageUrl),
  };
}

async function serveDynamicRobotsTxt(req, res) {
  const hostInfo = resolveHostInfo(req);
  const lines = [
    'User-agent: *',
    'Disallow: /reset-password',
    'Disallow: /verify-email',
    'Disallow: /invoice/public/',
    'Disallow: /payment/status/',
    'Disallow: /admin/',
    'Disallow: /dashboard/',
    'Allow: /',
    '',
    `Sitemap: ${hostInfo.origin}/sitemap.xml`,
    '',
  ];
  const body = lines.join('\n');
  res.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'public, max-age=3600',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

async function serveDynamicSitemapXml(req, res) {
  const hostInfo = resolveHostInfo(req);
  const cacheKey = `sitemap:${hostInfo.rawHost}`;
  let xml = getCached(cacheKey);

  if (!xml) {
    const today = new Date().toISOString().slice(0, 10);
    const urls = [
      { loc: `${hostInfo.origin}/`, lastmod: today, changefreq: 'daily', priority: '1.0' },
    ];

    if (hostInfo.isCustomSchoolDomain && hostInfo.identifier) {
      const idEnc = encodeURIComponent(hostInfo.identifier);
      const [articlesRes, programsRes, calRes] = await Promise.all([
        fetchBackendJson(`/api/public/portal/${idEnc}/articles?limit=100`, 1500),
        fetchBackendJson(`/api/public/portal/${idEnc}/programs`, 1500),
        fetchBackendJson(`/api/public/portal/${idEnc}/calendar-ekskul`, 1500),
      ]);

      // Main showcase sections
      for (const sec of ['/ketarunaan', '/kaih', '/ekologi', '/ekstrakurikuler']) {
        urls.push({ loc: `${hostInfo.origin}${sec}`, lastmod: today, changefreq: 'weekly', priority: '0.7' });
      }

      // Jurusan / Program Keahlian
      const programs = (programsRes && programsRes.success && Array.isArray(programsRes.data)) ? programsRes.data : [];
      for (const prog of programs) {
        const key = prog.singkatan || prog.kode || prog.nama;
        if (key) {
          urls.push({
            loc: `${hostInfo.origin}/jurusan/${encodeURIComponent(String(key))}`,
            lastmod: today,
            changefreq: 'monthly',
            priority: '0.8',
          });
        }
      }

      // Ekstrakurikuler
      const ekskulList =
        (calRes && calRes.success && calRes.data && Array.isArray(calRes.data.ekskul))
          ? calRes.data.ekskul
          : [];
      for (const esk of ekskulList) {
        const key = esk.slug || esk.nama;
        if (key) {
          urls.push({
            loc: `${hostInfo.origin}/eskul/${encodeURIComponent(String(key))}`,
            lastmod: today,
            changefreq: 'monthly',
            priority: '0.6',
          });
        }
      }

      // Published Articles
      const articles = (articlesRes && articlesRes.success && Array.isArray(articlesRes.data)) ? articlesRes.data : [];
      for (const art of articles) {
        if (art.slug) {
          const dt = art.updated_at || art.published_at || art.created_at;
          const lastmod = dt ? String(dt).slice(0, 10) : today;
          urls.push({
            loc: `${hostInfo.origin}/berita/${encodeURIComponent(String(art.slug))}`,
            lastmod,
            changefreq: 'weekly',
            priority: '0.85',
          });
        }
      }
    }

    const urlNodes = urls
      .map(
        (u) =>
          `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
      )
      .join('\n');

    xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>\n`;
    setCached(cacheKey, xml, 10 * 60 * 1000);
  }

  res.writeHead(200, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Content-Length': Buffer.byteLength(xml),
    'Cache-Control': 'public, max-age=600',
  });
  res.end(req.method === 'HEAD' ? undefined : xml);
}

let cachedIndexHtml = null;
let cachedIndexMtime = 0;

function readIndexHtml() {
  const indexHtmlPath = path.join(distPath, 'index.html');
  const stats = fs.statSync(indexHtmlPath);
  if (!cachedIndexHtml || stats.mtimeMs !== cachedIndexMtime) {
    cachedIndexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
    cachedIndexMtime = stats.mtimeMs;
  }
  return cachedIndexHtml;
}

async function sendSeoIndexHtml(req, res, decodedPath) {
  try {
    const baseHtml = readIndexHtml();
    const seo = await resolvePageSeo(req, decodedPath);
    const finalHtml = seo ? injectSeoIntoHtml(baseHtml, seo) : baseHtml;
    const buf = Buffer.from(finalHtml, 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': buf.length,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });
    res.end(req.method === 'HEAD' ? undefined : buf);
  } catch {
    const indexHtmlPath = path.join(distPath, 'index.html');
    sendFileSafe(indexHtmlPath, req, res, false);
  }
}

function sendFileSafe(filePath, req, res, isImmutableAsset = false) {
  fs.stat(filePath, (statErr, stats) => {
    if (statErr || !stats.isFile()) {
      if (!res.headersSent) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 Not Found');
      }
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': isImmutableAsset
        ? 'public, max-age=31536000, immutable'
        : ext === '.html'
        ? 'no-cache, no-store, must-revalidate'
        : 'public, max-age=3600',
    };

    if (req.method === 'HEAD') {
      res.writeHead(200, headers);
      res.end();
      return;
    }

    res.writeHead(200, headers);
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      if (!res.writableEnded) {
        res.end();
      }
    });
    stream.pipe(res);
  });
}

const server = http.createServer((req, res) => {
  try {
    const rawUrl = (req.url || '/').split('?')[0].split('#')[0];
    let decodedPath = '/';
    try {
      decodedPath = decodeURIComponent(rawUrl);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('Bad Request');
      return;
    }

    // Dynamic per-domain robots.txt & sitemap.xml
    if (decodedPath === '/robots.txt') {
      serveDynamicRobotsTxt(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        if (!res.writableEnded) res.end();
      });
      return;
    }
    if (decodedPath === '/sitemap.xml') {
      serveDynamicSitemapXml(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        if (!res.writableEnded) res.end();
      });
      return;
    }

    // Dynamic per-tenant school favicon for /favicon.ico & /favicon.png on custom school domains
    if (decodedPath === '/favicon.ico' || decodedPath === '/favicon.png') {
      const hostInfo = resolveHostInfo(req);
      if (hostInfo.isCustomSchoolDomain && hostInfo.identifier) {
        getSchoolProfileCached(hostInfo.identifier)
          .then((profile) => {
            const logoAbs = profile && profile.logo_url ? resolveAbsoluteUrl(hostInfo.origin, profile.logo_url) : null;
            if (logoAbs) {
              res.writeHead(302, {
                Location: logoAbs,
                'Cache-Control': 'public, max-age=3600',
              });
              res.end();
              return;
            }
            sendFileSafe(path.join(distPath, 'favicon.png'), req, res, false);
          })
          .catch(() => {
            sendFileSafe(path.join(distPath, 'favicon.png'), req, res, false);
          });
        return;
      }
    }

    const safeRelPath = path.normalize(decodedPath).replace(/^(\.\.(\/|\\|$))+/, '').replace(/^[/\\]+/, '');
    const candidatePath = path.resolve(distPath, safeRelPath);

    // Path traversal guard
    if (!candidatePath.startsWith(distPath)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }

    // Root '/' or '/index.html' -> Server-Side SEO Injection
    if (decodedPath === '/' || decodedPath === '/index.html') {
      sendSeoIndexHtml(req, res, '/');
      return;
    }

    fs.stat(candidatePath, (err, stats) => {
      if (!err && stats.isFile()) {
        const isHashedAsset = decodedPath.startsWith('/assets/');
        sendFileSafe(candidatePath, req, res, isHashedAsset);
        return;
      }

      // If request is explicitly for a missing static asset file (e.g. old chunk hash after deploy), return 404 cleanly instead of crashing
      const ext = path.extname(decodedPath).toLowerCase();
      if (decodedPath.startsWith('/assets/') || STATIC_ASSET_EXTENSIONS.has(ext)) {
        res.writeHead(404, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end('Asset Not Found');
        return;
      }

      // SPA Fallback -> Server-Side SEO Injected index.html
      sendSeoIndexHtml(req, res, decodedPath);
    });
  } catch {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
    }
    if (!res.writableEnded) {
      res.end('Internal Server Error');
    }
  }
});

server.on('error', (err) => {
  console.error('[Frontend] HTTP Server Error:', err.message);
});

server.listen(frontendPort, '0.0.0.0', () => {
  console.log(`[Frontend] Native SPA Static Server (with Dynamic SEO & Sitemap) listening on http://0.0.0.0:${frontendPort}`);
  if (process.send) {
    process.send('ready');
  }
});

function shutdown() {
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
