import { determineDataScope } from '@/middlewares/dataScope';
import {
  PerencanaanError,
  type PerencanaanActor,
  canViewPerencanaan,
  canManagePerencanaan,
  canManageBku,
  getPerencanaanWorkspace,
  createRkjm,
  updateRkjm,
  deleteRkjm,
  createRkt,
  updateRkt,
  deleteRkt,
  createRkas,
  updateRkas,
  deleteRkas,
  getBkuWorkspace,
  createBkuTransaksi,
  updateBkuTransaksi,
  deleteBkuTransaksi,
  applyPerencanaanPreset,
} from '../services/perencanaan.service';

function getTenantId(request: any): string | undefined {
  return request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
}

function getActor(request: any): PerencanaanActor {
  const u = request.user || {};
  return {
    userId: u.id,
    roleName: String(u.roleName || u.role?.name || u.role || ''),
    nama: u.full_name || u.name || u.nama || u.username || undefined,
  };
}

function wrap(handler: (request: any, tenantId: string, actor: PerencanaanActor) => Promise<any>) {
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
      if (err instanceof PerencanaanError) {
        reply.status(err.status);
        return { success: false, message: err.message };
      }
      request.log?.error?.(err);
      reply.status(500);
      return { success: false, message: 'Terjadi kesalahan pada modul Perencanaan Sekolah (RKJM/RKT/RKAS).' };
    }
  };
}

function viewGuard(handler: (request: any, tenantId: string, actor: PerencanaanActor) => Promise<any>) {
  return wrap(async (request, tenantId, actor) => {
    if (!(await canViewPerencanaan(tenantId, actor))) {
      throw new PerencanaanError('Anda tidak memiliki akses melihat Perencanaan Sekolah.', 403);
    }
    return handler(request, tenantId, actor);
  });
}

function manageGuard(handler: (request: any, tenantId: string, actor: PerencanaanActor) => Promise<any>) {
  return wrap(async (request, tenantId, actor) => {
    if (!(await canManagePerencanaan(tenantId, actor))) {
      throw new PerencanaanError('Hanya Pimpinan, Admin, Waka, atau Tata Usaha yang berhak mengelola RKJM/RKT/RKAS.', 403);
    }
    return handler(request, tenantId, actor);
  });
}

function manageBkuGuard(handler: (request: any, tenantId: string, actor: PerencanaanActor) => Promise<any>) {
  return wrap(async (request, tenantId, actor) => {
    if (!(await canManageBku(tenantId, actor))) {
      throw new PerencanaanError('Hanya petugas Bendahara BOS/BOPD (atau Pimpinan/Admin) yang berhak mengelola BKU BOS/BOPD.', 403);
    }
    return handler(request, tenantId, actor);
  });
}

export async function perencanaanRoutes(fastify: any) {
  const pre = { preHandler: [determineDataScope()] };

  fastify.get(
    '/workspace',
    pre,
    viewGuard(async (req, tenantId, actor) => {
      const q = (req.query || {}) as {
        tahunPelajaranId?: string;
        kodeSnp?: string;
        sumberDana?: string;
      };
      const [workspace, canManage] = await Promise.all([
        getPerencanaanWorkspace(tenantId, q),
        canManagePerencanaan(tenantId, actor),
      ]);
      return { ...workspace, can_manage: canManage };
    })
  );

  // RKJM
  fastify.post('/rkjm', pre, manageGuard(async (req, tenantId, actor) => createRkjm(tenantId, req.body, actor)));
  fastify.put('/rkjm/:id', pre, manageGuard(async (req, tenantId) => updateRkjm(tenantId, String(req.params.id), req.body)));
  fastify.delete('/rkjm/:id', pre, manageGuard(async (req, tenantId) => deleteRkjm(tenantId, String(req.params.id))));

  // RKT
  fastify.post('/rkt', pre, manageGuard(async (req, tenantId, actor) => createRkt(tenantId, req.body, actor)));
  fastify.put('/rkt/:id', pre, manageGuard(async (req, tenantId) => updateRkt(tenantId, String(req.params.id), req.body)));
  fastify.delete('/rkt/:id', pre, manageGuard(async (req, tenantId) => deleteRkt(tenantId, String(req.params.id))));

  // RKAS
  fastify.post('/rkas', pre, manageGuard(async (req, tenantId, actor) => createRkas(tenantId, req.body, actor)));
  fastify.put('/rkas/:id', pre, manageGuard(async (req, tenantId) => updateRkas(tenantId, String(req.params.id), req.body)));
  fastify.delete('/rkas/:id', pre, manageGuard(async (req, tenantId) => deleteRkas(tenantId, String(req.params.id))));

  // BKU & Realisasi Belanja (Bendahara BOS / BOPD — murni petugas BOS/BOPD)
  fastify.get(
    '/bku',
    pre,
    viewGuard(async (req, tenantId, actor) => {
      const q = (req.query || {}) as {
        tahunPelajaranId?: string;
        sumberDana?: string;
        triwulan?: string;
        month?: string;
      };
      const [bku, canManage] = await Promise.all([
        getBkuWorkspace(tenantId, {
          tahunPelajaranId: q.tahunPelajaranId,
          sumberDana: q.sumberDana,
          triwulan: q.triwulan ? Number(q.triwulan) : undefined,
          month: q.month ? Number(q.month) : undefined,
        }),
        canManageBku(tenantId, actor),
      ]);
      return { ...bku, can_manage: canManage };
    })
  );
  fastify.post('/bku', pre, manageBkuGuard(async (req, tenantId, actor) => createBkuTransaksi(tenantId, req.body, actor)));
  fastify.put('/bku/:id', pre, manageBkuGuard(async (req, tenantId) => updateBkuTransaksi(tenantId, String(req.params.id), req.body)));
  fastify.delete('/bku/:id', pre, manageBkuGuard(async (req, tenantId) => deleteBkuTransaksi(tenantId, String(req.params.id))));

  // Preset RKJM / RKT / RKAS Siap Pakai (8 SNP)
  fastify.post('/preset', pre, manageGuard(async (req, tenantId, actor) => applyPerencanaanPreset(tenantId, req.body, actor)));
}
