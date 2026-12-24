/**
 * Single Source of Truth (SSOT) untuk membentuk URL Portal Publik Sekolah.
 *
 * - Pada custom domain sekolah (misal `smkn1plered.sch.id`):
 *   Menghasilkan URL bersih tanpa prefiks ganda: `/`, `/jurusan/TP`, `/eskul/pramuka`, `/berita/...`, `/program/...`
 * - Pada subdomain `*.absenta.id`, localhost, atau IP:
 *   Menghasilkan URL eksplisit tenant: `/portal/:tenantSlug`, `/portal/:tenantSlug/jurusan/TP`, dst.
 */

export function isCustomSchoolHost(hostname?: string): boolean {
  const raw =
    hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  const cleanHost = raw.toLowerCase().replace(/^www\./, '');
  if (!cleanHost) return false;
  if (cleanHost === 'localhost' || cleanHost === '127.0.0.1') return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(cleanHost)) return false;
  if (cleanHost === 'absenta.id' || cleanHost.endsWith('.absenta.id')) return false;
  return true;
}

export function resolvePublicPortalSlug(explicitSlug?: string): string {
  const queryParams =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : new URLSearchParams();
  const querySlug =
    queryParams.get('tenant') || queryParams.get('sekolah') || queryParams.get('slug');
  const cleanHost =
    typeof window !== 'undefined'
      ? window.location.hostname.toLowerCase().replace(/^www\./, '')
      : '';

  return (
    explicitSlug ||
    querySlug ||
    (isCustomSchoolHost(cleanHost) ? cleanHost : null) ||
    (cleanHost.endsWith('.absenta.id') ? cleanHost.split('.')[0] : null) ||
    'smkn1pld'
  );
}

/**
 * Membangun path internal React Router yang bersih.
 * Contoh:
 * - buildPublicPortalPath('smkn1plered.sch.id', '/jurusan/TP') -> '/jurusan/TP' (jika diakses via smkn1plered.sch.id)
 * - buildPublicPortalPath('smkn1pld', '/jurusan/TP') -> '/portal/smkn1pld/jurusan/TP'
 */
export function buildPublicPortalPath(tenantSlug?: string, subPath = ''): string {
  const normalizedSub = subPath
    ? subPath.startsWith('/') || subPath.startsWith('#')
      ? subPath
      : `/${subPath}`
    : '';

  if (isCustomSchoolHost()) {
    if (!normalizedSub) return '/';
    if (normalizedSub.startsWith('#')) return `/${normalizedSub}`;
    return normalizedSub;
  }

  const slug = (tenantSlug || resolvePublicPortalSlug()).trim();
  const base = `/portal/${encodeURIComponent(slug)}`;
  if (!normalizedSub) return base;
  return `${base}${normalizedSub}`;
}
