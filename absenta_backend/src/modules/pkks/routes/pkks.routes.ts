import { determineDataScope } from '@/middlewares/dataScope';
import { UploadService } from '@/modules/upload/services/upload.service';
import {
  PkksError,
  type PkksActor,
  canManagePkks,
  canViewPkks,
  getActiveSiklusWorkspace,
  updateSiklus,
  spawnAndLinkSurvey,
  syncAutoBuktiDukung,
  createBuktiDukung,
  updateBuktiDukung,
  deleteBuktiDukung,
  configureVisitasiToken,
} from '../services/pkks.service';

const pkksUploadService = new UploadService();
const ALLOWED_PKKS_UPLOAD_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];

function getTenantId(request: any): string | undefined {
  return request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
}

function getActor(request: any): PkksActor {
  const u = request.user || {};
  return {
    userId: u.id,
    roleName: String(u.roleName || u.role?.name || u.role || ''),
    nama: u.full_name || u.name || u.nama || u.username || undefined,
  };
}

function wrap(handler: (request: any, tenantId: string, actor: PkksActor) => Promise<any>) {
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
      if (err instanceof PkksError) {
        reply.status(err.status);
        return { success: false, message: err.message };
      }
      request.log?.error?.(err);
      reply.status(500);
      return { success: false, message: 'Terjadi kesalahan pada modul Portofolio PKKS.' };
    }
  };
}

function viewGuard(handler: (request: any, tenantId: string, actor: PkksActor) => Promise<any>) {
  return wrap(async (request, tenantId, actor) => {
    if (!(await canViewPkks(tenantId, actor))) {
      throw new PkksError('Anda tidak memiliki akses untuk melihat Portofolio PKKS.', 403);
    }
    return handler(request, tenantId, actor);
  });
}

function manageGuard(handler: (request: any, tenantId: string, actor: PkksActor) => Promise<any>) {
  return wrap(async (request, tenantId, actor) => {
    if (!(await canManagePkks(tenantId, actor))) {
      throw new PkksError('Hanya Kepala Sekolah, Admin, Kurikulum, atau Tata Usaha yang berhak mengelola Portofolio PKKS.', 403);
    }
    return handler(request, tenantId, actor);
  });
}

export async function pkksRoutes(fastify: any) {
  const pre = { preHandler: [determineDataScope()] };

  fastify.get('/workspace', pre, viewGuard(async (req, tenantId, actor) => {
    const q = (req.query || {}) as { tahunPelajaranId?: string; semesterId?: string };
    const [workspace, canManage] = await Promise.all([
      getActiveSiklusWorkspace(tenantId, q, actor),
      canManagePkks(tenantId, actor),
    ]);
    return { ...workspace, can_manage: canManage };
  }));

  fastify.put('/siklus/:id', pre, manageGuard(async (req, tenantId) =>
    updateSiklus(tenantId, String(req.params.id), (req.body || {}) as Record<string, unknown>)
  ));

  fastify.post('/siklus/:id/sync-auto', pre, manageGuard(async (req, tenantId, actor) =>
    syncAutoBuktiDukung(tenantId, String(req.params.id), actor)
  ));

  fastify.post('/siklus/:id/spawn-survey', pre, manageGuard(async (req, tenantId, actor) => {
    const fase = String((req.body as any)?.fase || 'MIDLINE').toUpperCase() === 'ENDLINE' ? 'ENDLINE' : 'MIDLINE';
    return spawnAndLinkSurvey(tenantId, String(req.params.id), fase, actor);
  }));

  fastify.post('/siklus/:id/bukti', pre, manageGuard(async (req, tenantId, actor) =>
    createBuktiDukung(tenantId, String(req.params.id), actor, (req.body || {}) as Record<string, unknown>)
  ));

  fastify.put('/bukti/:buktiId', pre, manageGuard(async (req, tenantId) =>
    updateBuktiDukung(tenantId, String(req.params.buktiId), (req.body || {}) as Record<string, unknown>)
  ));

  fastify.delete('/bukti/:buktiId', pre, manageGuard(async (req, tenantId) =>
    deleteBuktiDukung(tenantId, String(req.params.buktiId))
  ));

  fastify.post('/siklus/:id/visitasi-token', pre, manageGuard(async (req, tenantId) =>
    configureVisitasiToken(tenantId, String(req.params.id), (req.body || {}) as any)
  ));

  fastify.post('/upload', pre, manageGuard(async (req, tenantId) => {
    const file = await req.file();
    if (!file) throw new PkksError('Tidak ada file yang diunggah.');
    if (!ALLOWED_PKKS_UPLOAD_TYPES.includes(file.mimetype)) {
      throw new PkksError('Format berkas bukti dukung harus berupa PDF, JPG, PNG, atau WEBP.');
    }
    const saved = await pkksUploadService.saveFile(file, { tenantId });
    return { url: saved.url, filename: file.filename, mimetype: file.mimetype, size_bytes: saved.sizeBytes };
  }));
}
