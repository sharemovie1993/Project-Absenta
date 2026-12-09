import { PrismaClient } from '@prisma/client';
import * as os from 'os';
import { appLogger } from './app-logger';
import {
  applyMapelAliasesToQueryResult,
  invalidateMapelPeriodeAliasCache,
} from '@/modules/academic/mapel/services/mapel-periode-alias.service';

declare global {
  var __prisma: PrismaClient | undefined;
}

const resolveAdaptivePoolLimit = (): string => {
  const explicitRaw = parseInt(String(process.env.DB_POOL_SIZE_PER_WORKER || '').trim(), 10);
  if (Number.isFinite(explicitRaw) && explicitRaw >= 2 && explicitRaw <= 100) {
    return String(explicitRaw);
  }
  // Adaptive per-worker budget: target ~60 total connections per physical node across CPU cores
  // With max_connections=300 on PostgreSQL, this safely allows up to 4-5 physical nodes without PgBouncer
  const cpuCount = Math.max(1, os.cpus()?.length || 4);
  const adaptive = Math.max(5, Math.min(15, Math.floor(60 / cpuCount)));
  return String(adaptive);
};

const applyPrismaPoolDefaults = () => {
  try {
    const raw = String(process.env.DATABASE_URL || '').trim();
    if (!raw) return;
    if (!(raw.startsWith('postgres://') || raw.startsWith('postgresql://'))) return;
    const u = new URL(raw);
    if (!u.searchParams.has('connection_limit')) {
      u.searchParams.set('connection_limit', resolveAdaptivePoolLimit());
    }
    if (!u.searchParams.has('pool_timeout')) u.searchParams.set('pool_timeout', '20');
    if (u.port === '6432' && !u.searchParams.has('pgbouncer')) {
      u.searchParams.set('pgbouncer', 'true');
    }
    process.env.DATABASE_URL = u.toString();
  } catch {}
};

applyPrismaPoolDefaults();

const slowQueryMsRaw = Number.parseInt(String(process.env.PRISMA_SLOW_QUERY_MS ?? ''), 10);
const slowQueryMs = Number.isFinite(slowQueryMsRaw) && slowQueryMsRaw > 0 ? slowQueryMsRaw : null;

const prismaOptions: any = slowQueryMs
  ? { log: [{ emit: 'event', level: 'query' }, { emit: 'stdout', level: 'warn' }, { emit: 'stdout', level: 'error' }] }
  : { log: ['info', 'warn', 'error'] };

const prisma = globalThis.__prisma || new PrismaClient(prismaOptions);

// Enforce trial limit of 10 records for unpaid modules
prisma.$use(async (params, next) => {
  const targetModels: Record<string, { module: string; tenantField: string; checkDeleted?: boolean }> = {
    // Absensi
    SesiAbsensi: { module: 'ABSENSI', tenantField: 'tenant_id' },
    SesiGerbang: { module: 'ABSENSI', tenantField: 'tenant_id' },
    AttendanceDevice: { module: 'ABSENSI', tenantField: 'tenant_id' },

    // Koperasi
    Member: { module: 'KOPERASI', tenantField: 'tenantId' },
    Product: { module: 'KOPERASI', tenantField: 'tenantId' },
    Sale: { module: 'KOPERASI', tenantField: 'tenantId' },
    CoopStockIn: { module: 'KOPERASI', tenantField: 'tenantId' },
    CoopStockOpname: { module: 'KOPERASI', tenantField: 'tenantId' },

    // Hubin
    MitraIndustri: { module: 'HUBIN', tenantField: 'tenant_id' },
    SiswaPkl: { module: 'HUBIN', tenantField: 'tenant_id' },
    AbsensiPkl: { module: 'HUBIN', tenantField: 'tenant_id' },
    HubinMoUHistory: { module: 'HUBIN', tenantField: 'tenant_id', checkDeleted: true },
    HubinLowongan: { module: 'HUBIN', tenantField: 'tenant_id', checkDeleted: true },
    HubinLamaran: { module: 'HUBIN', tenantField: 'tenant_id', checkDeleted: true },
    HubinTracerStudy: { module: 'HUBIN', tenantField: 'tenant_id', checkDeleted: true },
    HubinTefaOrder: { module: 'HUBIN', tenantField: 'tenant_id', checkDeleted: true },

    // Sarpras
    SarprasAsset: { module: 'SARPRAS', tenantField: 'tenant_id', checkDeleted: true },
    SarprasLoan: { module: 'SARPRAS', tenantField: 'tenant_id' },
    SarprasAssetRepair: { module: 'SARPRAS', tenantField: 'tenant_id' }
  };

  if ((params.action === 'create' || params.action === 'createMany') && params.model && targetModels[params.model]) {
    // Lewati limit kuota trial saat proses backup/restore/migrasi administratif berlangsung
    if ((globalThis as any).__bypassPrismaTrialLimit) {
      return next(params);
    }

    const config = targetModels[params.model];
    const data = params.args?.data;
    const firstItem = Array.isArray(data) ? data[0] : data;
    const tenantField = config.tenantField;
    const tenantId = firstItem ? (firstItem[tenantField] || firstItem.tenant_id || firstItem.tenantId) : null;

    if (tenantId && tenantId !== 'system') {
      // 1. Resolve subscription features directly
      const now = new Date();
      // Allow a 7-day grace period consistent with tenantEntitlementService
      const graceThreshold = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const subscriptions = await prisma.subscription.findMany({
        where: {
          tenant_id: tenantId,
          status: { in: ['ACTIVE', 'TRIAL', 'UPGRADE_PENDING'] as any },
          end_date: { gt: graceThreshold },
        },
        include: { Plan: true },
      });

      const activeFeatures = new Set<string>(['CORE']);
      for (const sub of subscriptions) {
        const mid = sub.Plan?.module_id ? sub.Plan.module_id.toUpperCase() : '';
        const sCode = sub.service_code ? sub.service_code.toUpperCase() : '';
        const pName = sub.Plan?.name ? sub.Plan.name.toUpperCase() : '';

        if (mid) activeFeatures.add(mid);

        // Jika berlangganan PAKET_LENGKAP, buka modul sekolah (Koperasi mandiri dikecualikan)
        const isPaketLengkap = mid === 'PAKET_LENGKAP' || sCode === 'PAKET_LENGKAP' || pName.includes('PAKET LENGKAP');
        if (isPaketLengkap) {
          activeFeatures.add('PAKET_LENGKAP');
          activeFeatures.add('ABSENSI');
          activeFeatures.add('HUBIN');
          activeFeatures.add('SARPRAS');
          activeFeatures.add('WHATSAPP');
        }

        if (Array.isArray(sub.Plan?.features_json)) {
          sub.Plan.features_json.forEach((f: any) => {
            if (typeof f === 'string') {
              const feat = f.toUpperCase().trim();
              if (isPaketLengkap && (feat === 'KOPERASI' || feat.startsWith('KOPERASI') || feat === 'COOPERATIVE')) {
                return;
              }
              activeFeatures.add(feat);
              // Dukung varian sub-fitur (misal: ABSENSI-MULTI_SESI, ABSENSI-SIMPLE -> modul ABSENSI)
              if (feat.startsWith('ABSENSI')) activeFeatures.add('ABSENSI');
              if (feat.startsWith('KOPERASI')) activeFeatures.add('KOPERASI');
              if (feat.startsWith('HUBIN')) activeFeatures.add('HUBIN');
              if (feat.startsWith('SARPRAS')) activeFeatures.add('SARPRAS');
            }
          });
        }
      }

      // 2. If feature is not subscribed, enforce max 10 records limit
      if (!activeFeatures.has(config.module)) {
        const modelName = params.model;
        const dbName = modelName.charAt(0).toLowerCase() + modelName.slice(1);
        const count = await (prisma as any)[dbName].count({
          where: {
            [tenantField]: tenantId,
            ...(config.checkDeleted ? { deleted_at: null } : {})
          }
        });

        const newRecordsCount = Array.isArray(data) ? data.length : 1;

        if (count + newRecordsCount > 10) {
          const err: any = new Error(`Batas maksimal 10 data untuk versi uji coba gratis modul ${config.module} telah tercapai. Silakan aktifkan modul ini di menu Paket & Langganan.`);
          err.statusCode = 400;
          err.code = 'FREE_TRIAL_LIMIT_EXCEEDED';
          throw err;
        }
      }
    }
  }

  return next(params);
});

// Default sorting A-Z / Jenjang for list actions
prisma.$use(async (params, next) => {
  const sortingFields: Record<string, any> = {
    Siswa: { nama_siswa: 'asc' },
    Guru: { nama_guru: 'asc' },
    Kelas: [
      { tingkat: 'asc' },
      { nama_kelas: 'asc' }
    ],
    Jurusan: { nama: 'asc' }
  };

  if (params.action === 'findMany' && params.model && sortingFields[params.model]) {
    params.args = params.args || {};
    const hasNoOrderBy = !params.args.orderBy;
    const isDefaultCreatedAtDesc = params.args.orderBy && 
      ((typeof params.args.orderBy === 'object' && params.args.orderBy.created_at === 'desc' && Object.keys(params.args.orderBy).length === 1) ||
       (Array.isArray(params.args.orderBy) && params.args.orderBy.length === 1 && params.args.orderBy[0]?.created_at === 'desc'));

    if (hasNoOrderBy || isDefaultCreatedAtDesc) {
      params.args.orderBy = sortingFields[params.model];
    }
  }

  return next(params);
});

const MAPEL_ALIAS_READ_ACTIONS = new Set([
  'findMany',
  'findFirst',
  'findUnique',
  'findFirstOrThrow',
  'findUniqueOrThrow',
]);
const MUTATION_ACTIONS = new Set(['create', 'createMany', 'update', 'updateMany', 'upsert', 'delete', 'deleteMany']);

// Middleware SSOT: Resolusi nama/kode Mapel sesuai periode (Tahun Pelajaran / Semester / Tingkat) di seluruh sistem
prisma.$use(async (params, next) => {
  const result = await next(params);

  if ((params.model === 'TahunPelajaran' || params.model === 'MapelPeriodeAlias') && MUTATION_ACTIONS.has(params.action)) {
    invalidateMapelPeriodeAliasCache();
    return result;
  }

  if (result && MAPEL_ALIAS_READ_ACTIONS.has(params.action)) {
    try {
      return await applyMapelAliasesToQueryResult(prisma, params.model, params.args, result);
    } catch {
      return result;
    }
  }

  return result;
});

if (slowQueryMs) {
  (prisma as any).$on('query' as any, (e: any) => {
    if (typeof e?.duration === 'number' && e.duration >= slowQueryMs) {
      appLogger.warn(
        { duration_ms: e.duration, target: e.target, params: e.params },
        'prisma.slow_query'
      );
    }
  });
}

if (process.env['NODE_ENV'] === 'development') {
  globalThis.__prisma = prisma;
}

export { prisma };

// Graceful shutdown
process.on('beforeExit', async () => {
  await prisma.$disconnect();
});

process.on('SIGINT', async () => {
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await prisma.$disconnect();
  process.exit(0);
});
