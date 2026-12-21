import { determineDataScope } from '@/middlewares/dataScope';
import { UploadService } from '@/modules/upload/services/upload.service';
import {
  SaranError,
  SaranActor,
  isSaranManager,
  hasInboxAccess,
  listPetugasOptions,
  resolveAudiensFromRole,
  listKotak,
  getKotak,
  createKotak,
  updateKotak,
  deleteKotak,
  duplicateKotak,
  upsertKategori,
  deleteKategori,
  setPetugas,
  listSaran,
  getSaranDetail,
  updateSaran,
  addTanggapan,
  getStats,
  exportSaranCsv,
  listKotakForAudiens,
  getKotakBySlugForAudiens,
  submitSaran,
  mySaran,
  listPkksSaranPresets,
  instantiatePkksSaranPreset,
} from '../services/saran.service';

const saranUploadService = new UploadService();
const ALLOWED_SARAN_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function getTenantId(request: any): string | undefined {
  return request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
}

function getActor(request: any): SaranActor {
  const u = request.user || {};
  return {
    userId: u.id,
    roleName: String(u.roleName || u.role?.name || u.role || ''),
    nama: u.name || u.nama || u.username || undefined,
  };
}

function wrap(handler: (request: any, tenantId: string, actor: SaranActor) => Promise<any>) {
  return async (request: any, reply: any) => {
    try {
      const tenantId = getTenantId(request);
      if (!tenantId) {
        reply.status(401);
        return { success: false, message: 'Autentikasi tenant tidak valid.' };
      }
      const data = await handler(request, tenantId, getActor(request));
      return { success: true, data };
    } catch (err: any) {
      if (err instanceof SaranError) {
        reply.status(err.status);
        return { success: false, message: err.message };
      }
      request.log?.error?.(err);
      reply.status(500);
      return { success: false, message: 'Terjadi kesalahan pada modul Kotak Saran.' };
    }
  };
}

function managerOnly(handler: (request: any, tenantId: string, actor: SaranActor) => Promise<any>) {
  return wrap(async (request, tenantId, actor) => {
    if (!(await isSaranManager(tenantId, actor))) {
      throw new SaranError('Hanya pengelola Kotak Saran (Admin/Kepsek/Humas) yang berhak melakukan ini.', 403);
    }
    return handler(request, tenantId, actor);
  });
}

export async function saranRoutes(fastify: any) {
  const pre = { preHandler: [determineDataScope()] };

  // â”€â”€ Sisi warga sekolah (login) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  fastify.get('/kotak/tersedia', pre, wrap(async (_req, tenantId, actor) =>
    listKotakForAudiens(tenantId, resolveAudiensFromRole(actor.roleName))
  ));

  fastify.get('/kotak/tersedia/:slug', pre, wrap(async (req, tenantId, actor) => {
    const k = await getKotakBySlugForAudiens(tenantId, String(req.params.slug), resolveAudiensFromRole(actor.roleName));
    const all = await listKotakForAudiens(tenantId, resolveAudiensFromRole(actor.roleName));
    return all.find((x) => x.id === k.id);
  }));

  fastify.post('/kotak/:slug/kirim', { ...pre, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    wrap(async (req, tenantId, actor) =>
      submitSaran(tenantId, String(req.params.slug), resolveAudiensFromRole(actor.roleName), req.body || {}, {
        ...actor,
        ipKey: req.ip,
      })
    )
  );

  fastify.get('/saya', pre, wrap(async (_req, tenantId, actor) => {
    if (!actor.userId) throw new SaranError('Autentikasi tidak valid.', 401);
    return mySaran(tenantId, actor.userId);
  }));

  fastify.post('/upload', pre, wrap(async (req, tenantId) => {
    const file = await req.file();
    if (!file) throw new SaranError('Tidak ada file yang diunggah.');
    if (!ALLOWED_SARAN_IMAGE_TYPES.includes(file.mimetype)) {
      throw new SaranError('Format lampiran harus berupa gambar JPG, PNG, atau WEBP.');
    }
    const saved = await saranUploadService.saveFile(file, { tenantId });
    return { url: saved.url, filename: file.filename, mimetype: file.mimetype, size_bytes: saved.sizeBytes };
  }));

  // â”€â”€ Manajemen kotak (pengelola) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  fastify.get('/manage/kotak', pre, managerOnly(async (_req, tenantId) => listKotak(tenantId)));
  fastify.get('/manage/petugas-options', pre, managerOnly(async (_req, tenantId) => listPetugasOptions(tenantId)));
  fastify.get('/manage/kotak/:id', pre, managerOnly(async (req, tenantId) => getKotak(tenantId, String(req.params.id))));
  fastify.post('/manage/kotak', pre, managerOnly(async (req, tenantId, actor) => createKotak(tenantId, actor, req.body || {})));
  fastify.put('/manage/kotak/:id', pre, managerOnly(async (req, tenantId) => updateKotak(tenantId, String(req.params.id), req.body || {})));
  fastify.delete('/manage/kotak/:id', pre, managerOnly(async (req, tenantId) => deleteKotak(tenantId, String(req.params.id))));
  fastify.post('/manage/kotak/:id/duplikat', pre, managerOnly(async (req, tenantId, actor) => duplicateKotak(tenantId, actor, String(req.params.id))));
  fastify.post('/manage/kotak/:id/kategori', pre, managerOnly(async (req, tenantId) => upsertKategori(tenantId, String(req.params.id), req.body || {})));
  fastify.delete('/manage/kotak/:id/kategori/:kid', pre, managerOnly(async (req, tenantId) =>
    deleteKategori(tenantId, String(req.params.id), String(req.params.kid))
  ));
  fastify.put('/manage/kotak/:id/petugas', pre, managerOnly(async (req, tenantId) =>
    setPetugas(tenantId, String(req.params.id), (req.body || {}).petugas || [])
  ));
  fastify.get('/manage/pkks-presets', pre, managerOnly(async (_req, tenantId) => listPkksSaranPresets(tenantId)));
  fastify.post('/manage/pkks-presets/:code/instantiate', pre, managerOnly(async (req, tenantId, actor) =>
    instantiatePkksSaranPreset(tenantId, actor, String(req.params.code), {
      fase: (req.body as any)?.fase,
    })
  ));

  // â”€â”€ Inbox & tindak lanjut (pengelola atau petugas yang ditugaskan) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  fastify.get('/inbox', pre, wrap(async (req, tenantId, actor) => listSaran(tenantId, actor, req.query || {})));
  fastify.get('/inbox/export', pre, async (req: any, reply: any) => {
    try {
      const tenantId = getTenantId(req);
      if (!tenantId) {
        reply.status(401);
        return { success: false, message: 'Autentikasi tenant tidak valid.' };
      }
      const { filename, csv } = await exportSaranCsv(tenantId, getActor(req), req.query || {});
      reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', 'attachment; filename="' + filename + '"');
      return csv;
    } catch (err: any) {
      if (err instanceof SaranError) {
        reply.status(err.status);
        return { success: false, message: err.message };
      }
      req.log?.error?.(err);
      reply.status(500);
      return { success: false, message: 'Gagal mengekspor Kotak Saran.' };
    }
  });
  fastify.get('/inbox/stats', pre, wrap(async (req, tenantId, actor) => getStats(tenantId, actor, req.query?.kotak_id, req.query?.unit_tujuan)));
  fastify.get('/inbox/akses', pre, wrap(async (_req, tenantId, actor) => hasInboxAccess(tenantId, actor)));
  fastify.get('/inbox/:id', pre, wrap(async (req, tenantId, actor) => getSaranDetail(tenantId, actor, String(req.params.id))));
  fastify.patch('/inbox/:id', pre, wrap(async (req, tenantId, actor) => updateSaran(tenantId, actor, String(req.params.id), req.body || {})));
  fastify.post('/inbox/:id/tanggapan', pre, wrap(async (req, tenantId, actor) =>
    addTanggapan(tenantId, actor, String(req.params.id), req.body || {})
  ));
}
