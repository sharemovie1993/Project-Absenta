import { prisma } from '@/utils/prisma';
import {
  CHAIRMAN_DELEGATION_CONFIG_KEY,
  parseChairmanDelegationConfig,
  resolveDelegatedChairmanCapabilities,
} from '../settings/chairman-delegation';
import { STRUKTUR_CODES } from '@/config/organization-structure';

const SENSITIVE_KEYS = new Set([
  'password',
  'newpassword',
  'oldpassword',
  'pin',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'signature',
]);

export interface ParsedCoopRouteMeta {
  entity: string;
  moduleLabel: string;
  action: string;
  actionLabel: string;
  entityId: string | null;
}

const MODULE_MAP: Array<{ prefix: string; entity: string; label: string }> = [
  { prefix: '/loans', entity: 'COOP_LOANS', label: 'Pinjaman' },
  { prefix: '/savings', entity: 'COOP_SAVINGS', label: 'Simpanan' },
  { prefix: '/saving-categories', entity: 'COOP_SAVINGS', label: 'Kategori Simpanan' },
  { prefix: '/members', entity: 'COOP_MEMBERS', label: 'Keanggotaan' },
  { prefix: '/toko', entity: 'COOP_TOKO', label: 'Toko & POS' },
  { prefix: '/ppob', entity: 'COOP_PPOB', label: 'PPOB' },
  { prefix: '/shu', entity: 'COOP_SHU', label: 'SHU' },
  { prefix: '/assets', entity: 'COOP_ASSETS', label: 'Aset Koperasi' },
  { prefix: '/expenses', entity: 'COOP_EXPENSES', label: 'Biaya & Kas' },
  { prefix: '/accounts', entity: 'COOP_ACCOUNTS', label: 'Bagan Akun (COA)' },
  { prefix: '/suppliers', entity: 'COOP_SUPPLIERS', label: 'Pemasok' },
  { prefix: '/vouchers', entity: 'COOP_VOUCHERS', label: 'Voucher & Promo' },
  { prefix: '/rat', entity: 'COOP_RAT', label: 'RAT' },
  { prefix: '/tickets', entity: 'COOP_TICKETS', label: 'Pusat Bantuan' },
  { prefix: '/announcements', entity: 'COOP_ANNOUNCEMENTS', label: 'Pengumuman' },
  { prefix: '/setup', entity: 'COOP_SETUP', label: 'Setup Koperasi' },
  { prefix: '/settings/delegation', entity: 'COOP_DELEGATION', label: 'Delegasi Ketua' },
  { prefix: '/settings', entity: 'COOP_SETTINGS', label: 'Pengaturan Koperasi' },
  { prefix: '/points', entity: 'COOP_POINTS', label: 'Poin Anggota' },
  { prefix: '/reports', entity: 'COOP_REPORTS', label: 'Laporan Keuangan' },
  { prefix: '/accounting', entity: 'COOP_REPORTS', label: 'Akuntansi' },
];

export function classifyCooperativeMutation(method: string, rawUrl: string): ParsedCoopRouteMeta {
  const cleanUrl = String(rawUrl || '').split('?')[0];
  const subPath = cleanUrl.replace(/^\/api\/cooperative/i, '').replace(/^\/cooperative/i, '') || '/';
  const upperMethod = String(method || 'POST').toUpperCase();

  const matchedModule =
    MODULE_MAP.find((m) => subPath === m.prefix || subPath.startsWith(`${m.prefix}/`)) || {
      entity: 'COOP_GENERAL',
      label: 'Koperasi',
    };

  const lowerPath = subPath.toLowerCase();
  let action = upperMethod === 'DELETE' ? 'DELETE' : upperMethod === 'POST' ? 'CREATE' : 'UPDATE';
  let actionLabel = upperMethod === 'DELETE' ? 'Hapus Data' : upperMethod === 'POST' ? 'Tambah / Proses Data' : 'Ubah Data';

  if (lowerPath.includes('/approve')) {
    action = 'APPROVE';
    actionLabel = 'Setujui Pengajuan';
  } else if (lowerPath.includes('/reject')) {
    action = 'REJECT';
    actionLabel = 'Tolak Pengajuan';
  } else if (lowerPath.includes('/repay') || lowerPath.includes('/pay')) {
    action = 'PAYMENT';
    actionLabel = 'Catat Pembayaran';
  } else if (lowerPath.includes('/deposit')) {
    action = 'DEPOSIT';
    actionLabel = 'Setoran Simpanan';
  } else if (lowerPath.includes('/withdraw')) {
    action = 'WITHDRAW';
    actionLabel = 'Penarikan Simpanan';
  } else if (lowerPath.includes('/activate')) {
    action = 'ACTIVATE';
    actionLabel = 'Aktivasi';
  } else if (lowerPath.includes('/deactivate')) {
    action = 'DEACTIVATE';
    actionLabel = 'Nonaktifkan';
  } else if (lowerPath.includes('/calculate')) {
    action = 'CALCULATE';
    actionLabel = 'Hitung Kalkulasi';
  } else if (lowerPath.includes('/delegation')) {
    action = 'DELEGATION_UPDATE';
    actionLabel = 'Atur Delegasi Ketua';
  }

  // Ekstrak UUID / ID entitas jika ada di URL
  const segments = subPath.split('/').filter(Boolean);
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const entityId = segments.find((seg) => uuidRegex.test(seg)) || null;

  return {
    entity: matchedModule.entity,
    moduleLabel: matchedModule.label,
    action,
    actionLabel,
    entityId,
  };
}

export function sanitizeAuditPayload(body: unknown, depth: number = 0): unknown {
  if (body === null || body === undefined) return undefined;
  if (depth > 3) return '[nested]';

  if (typeof body === 'string') {
    if (body.length > 300) return `${body.slice(0, 120)}... [truncated ${body.length} chars]`;
    return body;
  }
  if (typeof body === 'number' || typeof body === 'boolean') return body;
  if (Array.isArray(body)) {
    return body.slice(0, 15).map((item) => sanitizeAuditPayload(item, depth + 1));
  }
  if (typeof body === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        const sanitized = sanitizeAuditPayload(v, depth + 1);
        if (sanitized !== undefined) out[k] = sanitized;
      }
    }
    return out;
  }
  return undefined;
}

export class CooperativeAuditService {
  /**
   * Catat mutasi Koperasi secara otomatis (fire-and-forget dari Fastify onResponse hook).
   * Mendeteksi secara akurat apakah aktor mengeksekusi aksi di bawah Mandat Delegasi Ketua.
   */
  static async recordMutation(params: {
    tenantId: string;
    userId: string;
    method: string;
    url: string;
    statusCode: number;
    body?: unknown;
    ip?: string;
  }): Promise<void> {
    const { tenantId, userId, method, url, statusCode, body, ip } = params;
    if (!tenantId || !userId) return;

    const parsed = classifyCooperativeMutation(method, url);
    const now = new Date();

    const [cfg, assignments] = await Promise.all([
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: CHAIRMAN_DELEGATION_CONFIG_KEY },
        select: { value: true },
      }),
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          user_id: userId,
          is_active: true,
          AND: [
            { OR: [{ start_date: null }, { start_date: { lte: now } }] },
            { OR: [{ end_date: null }, { end_date: { gte: now } }] },
          ],
        },
        include: { Position: { select: { code: true, name: true } } },
      }),
    ]);

    const positionCodes = assignments
      .map((a: any) => String(a.Position?.code || '').trim().toUpperCase())
      .filter(Boolean);
    const positionNames = assignments
      .map((a: any) => String(a.Position?.name || '').trim())
      .filter(Boolean);

    const isChairman = positionCodes.includes(STRUKTUR_CODES.KETUA_KOPERASI);
    const delegationCfg = parseChairmanDelegationConfig(cfg?.value);
    const delegatedCaps = isChairman
      ? []
      : resolveDelegatedChairmanCapabilities(delegationCfg, positionCodes);
    const isViaDelegation = !isChairman && delegatedCaps.length > 0;

    const metadataObj = {
      method: String(method || '').toUpperCase(),
      path: String(url || '').split('?')[0],
      status_code: statusCode,
      module_label: parsed.moduleLabel,
      action_label: parsed.actionLabel,
      via_delegation: isViaDelegation,
      actor_positions: positionNames.length > 0 ? positionNames : positionCodes,
      ip: ip || null,
      payload: sanitizeAuditPayload(body),
    };

    await prisma.activityLog.create({
      data: {
        tenant_id: tenantId,
        user_id: userId,
        action: parsed.action,
        entity: parsed.entity,
        entity_id: parsed.entityId,
        metadata: JSON.stringify(metadataObj),
      },
    });
  }

  /**
   * Query halaman Log Aktivitas Koperasi (khusus Ketua Koperasi, Pengawas, & Admin).
   */
  static async listLogs(
    tenantId: string,
    query: {
      page?: number;
      limit?: number;
      entity?: string;
      delegated_only?: boolean;
      search?: string;
      start_date?: string;
      end_date?: string;
    }
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(10, Number(query.limit) || 25));

    const where: any = {
      tenant_id: tenantId,
      entity: query.entity && query.entity !== 'ALL' ? query.entity : { startsWith: 'COOP_' },
    };

    if (query.start_date || query.end_date) {
      where.created_at = {};
      if (query.start_date) where.created_at.gte = new Date(`${query.start_date.slice(0, 10)}T00:00:00+07:00`);
      if (query.end_date) where.created_at.lte = new Date(`${query.end_date.slice(0, 10)}T23:59:59+07:00`);
    }

    if (query.delegated_only) {
      where.metadata = { contains: '"via_delegation":true' };
    }

    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      where.OR = [
        { action: { contains: q, mode: 'insensitive' } },
        { entity: { contains: q, mode: 'insensitive' } },
        { metadata: { contains: q, mode: 'insensitive' } },
        { User: { full_name: { contains: q, mode: 'insensitive' } } },
        { User: { email: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [total, delegatedTotal, logs] = await Promise.all([
      prisma.activityLog.count({ where }),
      prisma.activityLog.count({
        where: {
          tenant_id: tenantId,
          entity: { startsWith: 'COOP_' },
          metadata: { contains: '"via_delegation":true' },
        },
      }),
      prisma.activityLog.findMany({
        where,
        include: {
          User: {
            select: {
              id: true,
              full_name: true,
              email: true,
              Guru: { select: { nama_guru: true } },
            },
          },
        },
        orderBy: { created_at: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const items = logs.map((row) => {
      let parsedMeta: any = {};
      try {
        parsedMeta = row.metadata ? JSON.parse(row.metadata) : {};
      } catch {
        parsedMeta = {};
      }
      return {
        id: row.id,
        created_at: row.created_at,
        action: row.action,
        entity: row.entity,
        entity_id: row.entity_id,
        actor_id: row.user_id,
        actor_name: row.User?.Guru?.nama_guru || row.User?.full_name || row.User?.email || 'Sistem',
        actor_email: row.User?.email || null,
        actor_positions: Array.isArray(parsedMeta.actor_positions) ? parsedMeta.actor_positions : [],
        via_delegation: Boolean(parsedMeta.via_delegation),
        module_label: parsedMeta.module_label || row.entity.replace(/^COOP_/, ''),
        action_label: parsedMeta.action_label || row.action,
        method: parsedMeta.method || '-',
        path: parsedMeta.path || '-',
        status_code: parsedMeta.status_code || 200,
        payload: parsedMeta.payload || null,
      };
    });

    return {
      items,
      meta: {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
        delegated_total: delegatedTotal,
      },
    };
  }
}
