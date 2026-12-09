import { AsyncLocalStorage } from 'node:async_hooks';
import type { PrismaClient } from '@prisma/client';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';

export interface MapelAliasRecord {
  id: string;
  tenant_id: string;
  mapel_id: string;
  tahun_pelajaran_id: string;
  semester_id: string | null;
  tingkat: number | null;
  nama_mapel: string;
  kode_mapel: string | null;
  catatan: string | null;
}

interface TenantAliasContext {
  activeTahunPelajaranId: string | null;
  byMapelAndTp: Map<string, MapelAliasRecord[]>;
  expiresAt: number;
}

const ALIAS_CACHE_TTL_MS = 60 * 1000;
const tenantAliasCache = new Map<string, TenantAliasContext>();
const bypassAliasStorage = new AsyncLocalStorage<boolean>();

const SKIP_MODELS = new Set([
  'MapelPeriodeAlias',
  'TahunPelajaran',
  'Semester',
  'Tenant',
  'Subscription',
  'Plan',
  'User',
  'Role',
  'AuditLog',
  'ActivityLog',
]);

/**
 * Menjalankan operasi tanpa menerapkan substitusi alias Mapel (dipakai di layar manajemen alias & loader internal).
 */
export async function runWithoutMapelAlias<T>(fn: () => Promise<T>): Promise<T> {
  return bypassAliasStorage.run(true, fn);
}

export function isMapelAliasBypassed(): boolean {
  return bypassAliasStorage.getStore() === true;
}

export function invalidateMapelPeriodeAliasCache(tenantId?: string): void {
  if (!tenantId) {
    tenantAliasCache.clear();
    return;
  }
  tenantAliasCache.delete(tenantId);
}

/**
 * Memilih alias paling spesifik untuk pasangan (mapelId, tahunPelajaranId, semesterId, tingkat).
 * Prioritas: (semester + tingkat) > (semester saja) > (tingkat saja) > (umum seluruh TP).
 */
export function pickBestMapelAlias(
  candidates: MapelAliasRecord[] | undefined,
  semesterId?: string | null,
  tingkat?: number | null
): MapelAliasRecord | null {
  if (!candidates || candidates.length === 0) return null;

  let best: MapelAliasRecord | null = null;
  let bestScore = -1;

  for (const c of candidates) {
    if (c.semester_id && c.semester_id !== semesterId) continue;
    if (c.tingkat !== null && c.tingkat !== undefined && c.tingkat !== tingkat) continue;

    let score = 0;
    if (c.semester_id && c.semester_id === semesterId) score += 2;
    if (c.tingkat !== null && c.tingkat !== undefined && c.tingkat === tingkat) score += 1;

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  return best;
}

async function getTenantAliasContext(prismaClient: PrismaClient, tenantId: string): Promise<TenantAliasContext> {
  const now = Date.now();
  const cached = tenantAliasCache.get(tenantId);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const [aliases, activeTp] = await runWithoutMapelAlias(() =>
    Promise.all([
      (prismaClient as any).mapelPeriodeAlias.findMany({
        where: { tenant_id: tenantId },
        select: {
          id: true,
          tenant_id: true,
          mapel_id: true,
          tahun_pelajaran_id: true,
          semester_id: true,
          tingkat: true,
          nama_mapel: true,
          kode_mapel: true,
          catatan: true,
        },
      }),
      prismaClient.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      }),
    ])
  );

  const byMapelAndTp = new Map<string, MapelAliasRecord[]>();
  for (const row of aliases as MapelAliasRecord[]) {
    const key = `${row.mapel_id}::${row.tahun_pelajaran_id}`;
    const list = byMapelAndTp.get(key) || [];
    list.push(row);
    byMapelAndTp.set(key, list);
  }

  const ctx: TenantAliasContext = {
    activeTahunPelajaranId: activeTp?.id || null,
    byMapelAndTp,
    expiresAt: now + ALIAS_CACHE_TTL_MS,
  };
  tenantAliasCache.set(tenantId, ctx);
  return ctx;
}

interface TraversalContext {
  tenantId?: string | null;
  tahunPelajaranId?: string | null;
  semesterId?: string | null;
  tingkat?: number | null;
}

function extractNodeContext(obj: any, inherited: TraversalContext): TraversalContext {
  if (!obj || typeof obj !== 'object') return inherited;

  const rawTingkat =
    obj.tingkat !== undefined && obj.tingkat !== null
      ? Number(obj.tingkat)
      : obj.Kelas?.tingkat !== undefined && obj.Kelas?.tingkat !== null
        ? Number(obj.Kelas.tingkat)
        : obj.kelas?.tingkat !== undefined && obj.kelas?.tingkat !== null
          ? Number(obj.kelas.tingkat)
          : inherited.tingkat;

  return {
    tenantId: typeof obj.tenant_id === 'string' ? obj.tenant_id : inherited.tenantId,
    tahunPelajaranId:
      typeof obj.tahun_pelajaran_id === 'string' ? obj.tahun_pelajaran_id : inherited.tahunPelajaranId,
    semesterId: typeof obj.semester_id === 'string' ? obj.semester_id : inherited.semesterId,
    tingkat: Number.isFinite(rawTingkat as number) ? (rawTingkat as number) : inherited.tingkat,
  };
}

function collectTenantIds(value: any, acc: Set<string>, depth = 0): void {
  if (!value || typeof value !== 'object' || depth > 5) return;
  if (Array.isArray(value)) {
    for (const item of value) collectTenantIds(item, acc, depth + 1);
    return;
  }
  if (typeof value.tenant_id === 'string' && value.tenant_id) {
    acc.add(value.tenant_id);
  }
  if (value.Mapel && typeof value.Mapel === 'object' && typeof value.Mapel.tenant_id === 'string') {
    acc.add(value.Mapel.tenant_id);
  }
  for (const key of Object.keys(value)) {
    if (key === 'Mapel' || key === 'mapel' || key === 'Kelas' || key === 'kelas') continue;
    const child = value[key];
    if (child && typeof child === 'object') {
      collectTenantIds(child, acc, depth + 1);
    }
  }
}

/**
 * Mengaplikasikan alias nama/kode mapel sesuai konteks Tahun Pelajaran, Semester, & Tingkat
 * secara seragam pada hasil query Prisma (baik top-level `Mapel` maupun nested `include: { Mapel }`).
 */
export async function applyMapelAliasesToQueryResult(
  prismaClient: PrismaClient,
  model: string | undefined,
  args: any,
  result: any
): Promise<any> {
  if (!result || (model && SKIP_MODELS.has(model)) || isMapelAliasBypassed()) {
    return result;
  }

  const where = args?.where || {};
  const initialCtx: TraversalContext = {
    tenantId: typeof where.tenant_id === 'string' ? where.tenant_id : null,
    tahunPelajaranId: typeof where.tahun_pelajaran_id === 'string' ? where.tahun_pelajaran_id : null,
    semesterId: typeof where.semester_id === 'string' ? where.semester_id : null,
    tingkat: typeof where.tingkat === 'number' ? where.tingkat : null,
  };

  const tenantIds = new Set<string>();
  if (initialCtx.tenantId) tenantIds.add(initialCtx.tenantId);
  collectTenantIds(result, tenantIds);
  if (tenantIds.size === 0) return result;

  const ctxByTenant = new Map<string, TenantAliasContext>();
  let anyAliasesExist = false;
  for (const tid of tenantIds) {
    const tCtx = await getTenantAliasContext(prismaClient, tid);
    ctxByTenant.set(tid, tCtx);
    if (tCtx.byMapelAndTp.size > 0) anyAliasesExist = true;
  }
  if (!anyAliasesExist) return result;

  const visited = new WeakSet<object>();

  const applyToMapelObj = (mapelObj: any, ctx: TraversalContext, fallbackMapelId?: string | null) => {
    if (!mapelObj || typeof mapelObj !== 'object' || typeof mapelObj.nama_mapel !== 'string') return;
    const tid = (typeof mapelObj.tenant_id === 'string' ? mapelObj.tenant_id : null) || ctx.tenantId;
    if (!tid) return;

    const tCtx = ctxByTenant.get(tid);
    if (!tCtx || tCtx.byMapelAndTp.size === 0) return;

    const mapelId = (typeof mapelObj.id === 'string' ? mapelObj.id : null) || fallbackMapelId;
    const tpId = ctx.tahunPelajaranId || tCtx.activeTahunPelajaranId;
    if (!mapelId || !tpId) return;

    const candidates = tCtx.byMapelAndTp.get(`${mapelId}::${tpId}`);
    const alias = pickBestMapelAlias(candidates, ctx.semesterId, ctx.tingkat);
    if (!alias) return;

    if (mapelObj.nama_mapel_master === undefined) {
      mapelObj.nama_mapel_master = mapelObj.nama_mapel;
    }
    mapelObj.nama_mapel = alias.nama_mapel;

    if (alias.kode_mapel) {
      if (mapelObj.kode_mapel_master === undefined) {
        mapelObj.kode_mapel_master = mapelObj.kode_mapel ?? null;
      }
      mapelObj.kode_mapel = alias.kode_mapel;
    }
  };

  const walk = (node: any, inherited: TraversalContext, isTopMapelModel: boolean, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 6) return;
    if (node instanceof Date) return;

    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item, inherited, isTopMapelModel, depth);
      }
      return;
    }

    if (visited.has(node)) return;
    visited.add(node);

    const ctx = extractNodeContext(node, inherited);

    if (isTopMapelModel && depth === 0) {
      applyToMapelObj(node, ctx, node.id);
      return;
    }

    const parentMapelId = typeof node.mapel_id === 'string' ? node.mapel_id : null;
    if (node.Mapel && typeof node.Mapel === 'object') {
      applyToMapelObj(node.Mapel, ctx, parentMapelId);
    }
    if (node.mapel && typeof node.mapel === 'object') {
      applyToMapelObj(node.mapel, ctx, parentMapelId);
    }

    for (const key of Object.keys(node)) {
      if (key === 'Mapel' || key === 'mapel') continue;
      const val = node[key];
      if (val && typeof val === 'object' && !(val instanceof Date)) {
        walk(val, ctx, false, depth + 1);
      }
    }
  };

  walk(result, initialCtx, model === 'Mapel', 0);
  return result;
}

export class MapelPeriodeAliasService {
  static async listAliases(
    prismaClient: PrismaClient,
    tenantId: string,
    filter: { mapel_id?: string; tahun_pelajaran_id?: string } = {}
  ) {
    return runWithoutMapelAlias(() =>
      (prismaClient as any).mapelPeriodeAlias.findMany({
        where: {
          tenant_id: tenantId,
          ...(filter.mapel_id ? { mapel_id: filter.mapel_id } : {}),
          ...(filter.tahun_pelajaran_id ? { tahun_pelajaran_id: filter.tahun_pelajaran_id } : {}),
        },
        include: {
          Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true, kelompok_mapel: true } },
          TahunPelajaran: { select: { id: true, tahun: true, is_active: true } },
          Semester: { select: { id: true, nama_semester: true, is_active: true } },
        },
        orderBy: [{ updated_at: 'desc' }],
      })
    );
  }

  static async upsertAlias(
    prismaClient: PrismaClient,
    tenantId: string,
    data: {
      mapel_id: string;
      tahun_pelajaran_id: string;
      semester_id?: string | null;
      tingkat?: number | null;
      nama_mapel: string;
      kode_mapel?: string | null;
      catatan?: string | null;
    }
  ) {
    const cleanName = String(data.nama_mapel || '').trim();
    if (!cleanName) {
      throw new Error('Nama mapel tampilan periode wajib diisi.');
    }
    const cleanKode = data.kode_mapel ? String(data.kode_mapel).trim() : null;
    const semesterId = data.semester_id || null;
    const tingkat = data.tingkat !== undefined && data.tingkat !== null ? Number(data.tingkat) : null;

    const saved = await runWithoutMapelAlias(async () => {
      const existing = await (prismaClient as any).mapelPeriodeAlias.findFirst({
        where: {
          tenant_id: tenantId,
          mapel_id: data.mapel_id,
          tahun_pelajaran_id: data.tahun_pelajaran_id,
          semester_id: semesterId,
          tingkat,
        },
      });

      if (existing) {
        return (prismaClient as any).mapelPeriodeAlias.update({
          where: { id: existing.id },
          data: {
            nama_mapel: cleanName,
            kode_mapel: cleanKode,
            catatan: data.catatan ?? existing.catatan,
          },
          include: {
            Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
            TahunPelajaran: { select: { id: true, tahun: true, is_active: true } },
            Semester: { select: { id: true, nama_semester: true, is_active: true } },
          },
        });
      }

      return (prismaClient as any).mapelPeriodeAlias.create({
        data: {
          tenant_id: tenantId,
          mapel_id: data.mapel_id,
          tahun_pelajaran_id: data.tahun_pelajaran_id,
          semester_id: semesterId,
          tingkat,
          nama_mapel: cleanName,
          kode_mapel: cleanKode,
          catatan: data.catatan ?? null,
        },
        include: {
          Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
          TahunPelajaran: { select: { id: true, tahun: true, is_active: true } },
          Semester: { select: { id: true, nama_semester: true, is_active: true } },
        },
      });
    });

    invalidateMapelPeriodeAliasCache(tenantId);
    await Promise.allSettled([
      cacheInvalidationService.invalidateRaporCache(tenantId),
      cacheInvalidationService.invalidateStrukturTree(tenantId),
      cacheInvalidationService.invalidateBebanGuruCache(tenantId),
    ]);

    return saved;
  }

  static async deleteAlias(prismaClient: PrismaClient, tenantId: string, id: string) {
    const deleted = await runWithoutMapelAlias(async () => {
      const existing = await (prismaClient as any).mapelPeriodeAlias.findFirst({
        where: { id, tenant_id: tenantId },
      });
      if (!existing) {
        throw new Error('Alias mapel periode tidak ditemukan.');
      }
      return (prismaClient as any).mapelPeriodeAlias.delete({ where: { id } });
    });

    invalidateMapelPeriodeAliasCache(tenantId);
    await Promise.allSettled([
      cacheInvalidationService.invalidateRaporCache(tenantId),
      cacheInvalidationService.invalidateStrukturTree(tenantId),
      cacheInvalidationService.invalidateBebanGuruCache(tenantId),
    ]);

    return deleted;
  }
}
