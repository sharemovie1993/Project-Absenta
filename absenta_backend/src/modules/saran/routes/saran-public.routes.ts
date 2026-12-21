import { prisma } from '@/utils/prisma';
import { UploadService } from '@/modules/upload/services/upload.service';
import {
  SaranError,
  listKotakForAudiens,
  getKotakBySlugForAudiens,
  submitSaran,
  trackByKode,
  listPublished,
} from '../services/saran.service';

const saranPublicUploadService = new UploadService();
const ALLOWED_PUBLIC_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

async function resolvePublicTenantId(request: any): Promise<string | null> {
  const { tenantSlug } = request.params || {};
  if (tenantSlug) {
    const t = await prisma.tenant.findFirst({
      where: { OR: [{ subdomain: String(tenantSlug) }, { id: String(tenantSlug) }] },
      select: { id: true },
    });
    if (t?.id) return t.id;
  }

  const headerTenantId = request.headers?.['x-tenant-id'];
  if (headerTenantId) return String(headerTenantId);

  const host = String(request.headers?.['x-forwarded-host'] || request.headers?.host || '').split(':')[0];
  if (host && host.includes('.')) {
    const sub = host.split('.')[0];
    if (sub && sub !== 'api' && sub !== 'www' && sub !== 'localhost') {
      const t = await prisma.tenant.findFirst({
        where: { OR: [{ subdomain: sub }, { custom_domain: host }] },
        select: { id: true },
      });
      if (t?.id) return t.id;
    }
  }
  const firstTenant = await prisma.tenant.findFirst({ select: { id: true } });
  return firstTenant?.id || null;
}

export async function saranPublicRoutes(fastify: any) {
  const readConfig = { skipAuth: true, public: true, rateLimit: { max: 120, timeWindow: '1 minute' } };
  const writeConfig = { skipAuth: true, public: true, rateLimit: { max: 10, timeWindow: '1 minute' } };

  const guarded =
    (fn: (request: any, tenantId: string) => Promise<any>) =>
    async (request: any, reply: any) => {
      try {
        const tenantId = await resolvePublicTenantId(request);
        if (!tenantId) {
          reply.status(404);
          return { success: false, message: 'Sekolah tidak ditemukan.' };
        }
        return { success: true, data: await fn(request, tenantId) };
      } catch (err: any) {
        if (err instanceof SaranError) {
          reply.status(err.status);
          return { success: false, message: err.message };
        }
        request.log?.error?.(err);
        reply.status(500);
        return { success: false, message: 'Terjadi kesalahan pada Kotak Saran.' };
      }
    };

  const branding = guarded(async (_req, tenantId) => {
    const [tenant, sekolah] = await Promise.all([
      prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { name: true, logo_url: true },
      }),
      prisma.sekolah.findFirst({
        where: { tenant_id: tenantId },
        select: { nama: true, logo_url: true, alamat: true },
      }),
    ]);
    return {
      name: sekolah?.nama || tenant?.name || 'Sekolah',
      logo_url: sekolah?.logo_url || tenant?.logo_url || null,
      alamat: sekolah?.alamat || null,
    };
  });
  const kotakList = guarded(async (_req, tenantId) => listKotakForAudiens(tenantId, 'PUBLIK'));
  const kotakDetail = guarded(async (req, tenantId) => {
    const k = await getKotakBySlugForAudiens(tenantId, String(req.params.slug), 'PUBLIK');
    const all = await listKotakForAudiens(tenantId, 'PUBLIK');
    return all.find((x) => x.id === k.id);
  });
  const kirim = guarded(async (req, tenantId) =>
    submitSaran(tenantId, String(req.params.slug), 'PUBLIK', req.body || {}, { ipKey: req.ip })
  );
  const lacak = guarded(async (req, tenantId) => {
    const r = await trackByKode(tenantId, String(req.params.code));
    if (!r) throw new SaranError('Nomor tiket tidak ditemukan.', 404);
    return r;
  });
  const tayang = guarded(async (_req, tenantId) => listPublished(tenantId));
  const upload = guarded(async (req, tenantId) => {
    const file = await req.file();
    if (!file) throw new SaranError('Tidak ada file yang diunggah.');
    if (!ALLOWED_PUBLIC_IMAGE_TYPES.includes(file.mimetype)) {
      throw new SaranError('Format lampiran harus berupa gambar JPG, PNG, atau WEBP.');
    }
    const saved = await saranPublicUploadService.saveFile(file, { tenantId });
    return { url: saved.url, filename: file.filename, mimetype: file.mimetype, size_bytes: saved.sizeBytes };
  });

  for (const prefix of ['/:tenantSlug', '']) {
    fastify.get(`${prefix}/branding`, { config: readConfig }, branding);
    fastify.get(`${prefix}/kotak`, { config: readConfig }, kotakList);
    fastify.get(`${prefix}/kotak/:slug`, { config: readConfig }, kotakDetail);
    fastify.post(`${prefix}/kotak/:slug/kirim`, { config: writeConfig }, kirim);
    fastify.post(`${prefix}/upload`, { config: writeConfig }, upload);
    fastify.get(`${prefix}/lacak/:code`, { config: readConfig }, lacak);
    fastify.get(`${prefix}/tayang`, { config: readConfig }, tayang);
  }
}
