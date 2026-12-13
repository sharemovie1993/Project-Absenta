import crypto from 'crypto';
import { prisma } from '@/utils/prisma';
import { appLogger } from '@/utils/app-logger';
import { getTenantTimezone, getTenantNowParts } from '@/utils/timezone.utils';
import { NilaiMonitoringService } from './nilai-monitoring.service';
import { RaporFinalizationService } from '../rapor-finalization.service';
import { WhatsappService } from '@/modules/whatsapp/services/whatsapp.service';

export interface RaporProgressBroadcastConfig {
  isEnabled: boolean;
  groupJid: string;
  groupSubject: string;
  scheduleTimes: string[];
  tokenTtlDays: number;
  tokenVersion: number;
  customOpening: string;
  excludeNonKbm: boolean;
}

export interface RaporProgressBroadcastState {
  lastSentAt: string | null;
  lastSentDateLocal: string | null;
  lastSentSlot: string | null;
  lastTriggerSource: 'MANUAL' | 'CRON' | null;
  lastGroupSubject?: string | null;
}

interface RaporBoardTokenPayload {
  tenantId: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  v: number;
  exp: number;
  purpose: 'RAPOR_PROGRESS_BOARD';
}

const CONFIG_KEY = 'rapor_progress_broadcast_config';
const STATE_KEY = 'rapor_progress_broadcast_state';

const DEFAULT_CONFIG: RaporProgressBroadcastConfig = {
  isEnabled: false,
  groupJid: '',
  groupSubject: '',
  scheduleTimes: ['07:30', '15:00'],
  tokenTtlDays: 7,
  tokenVersion: 1,
  customOpening: '',
  excludeNonKbm: true,
};

const DEFAULT_STATE: RaporProgressBroadcastState = {
  lastSentAt: null,
  lastSentDateLocal: null,
  lastSentSlot: null,
  lastTriggerSource: null,
  lastGroupSubject: null,
};

function getTokenSecret(): string {
  return process.env.JWT_SECRET || process.env.APP_KEY || 'absenta-rapor-board-secret';
}

function signPayload(payload: RaporBoardTokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(body).digest('base64url');
  return `${body}~${sig}`;
}

function verifyTokenSignature(token: string): RaporBoardTokenPayload {
  const parts = String(token || '').trim().split(/[.~]/);
  if (parts.length !== 2) {
    throw new Error('Format token papan pantau tidak valid.');
  }
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getTokenSecret()).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new Error('Token papan pantau tidak sah.');
  }
  const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as RaporBoardTokenPayload;
  if (parsed?.purpose !== 'RAPOR_PROGRESS_BOARD' || !parsed?.tenantId) {
    throw new Error('Token tidak sesuai peruntukan papan pantau rapor.');
  }
  if (!parsed.exp || Date.now() > parsed.exp) {
    throw new Error('Masa berlaku tautan papan pantau sudah berakhir. Silakan minta tautan terbaru dari Kurikulum.');
  }
  return parsed;
}

function formatTenantHHmm(tz: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

function normalizeScheduleTimes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ['07:30', '15:00'];
  const valid = raw
    .map((t) => String(t || '').trim())
    .filter((t) => /^\d{2}:\d{2}$/.test(t));
  return Array.from(new Set(valid)).sort();
}

export class RaporProgressBroadcastService {
  async getConfig(tenantId: string): Promise<{
    config: RaporProgressBroadcastConfig;
    state: RaporProgressBroadcastState;
  }> {
    const rows = await prisma.config.findMany({
      where: {
        tenant_id: tenantId,
        key: { in: [CONFIG_KEY, STATE_KEY] },
      },
      select: { key: true, value: true },
    });

    const cfgRow = rows.find((r) => r.key === CONFIG_KEY);
    const stateRow = rows.find((r) => r.key === STATE_KEY);

    let config: RaporProgressBroadcastConfig = { ...DEFAULT_CONFIG };
    if (cfgRow?.value) {
      try {
        const parsed = JSON.parse(cfgRow.value);
        config = {
          ...DEFAULT_CONFIG,
          ...parsed,
          scheduleTimes: normalizeScheduleTimes(parsed?.scheduleTimes),
          tokenTtlDays: Math.min(Math.max(Number(parsed?.tokenTtlDays) || 7, 1), 30),
          tokenVersion: Math.max(Number(parsed?.tokenVersion) || 1, 1),
        };
      } catch {}
    }

    let state: RaporProgressBroadcastState = { ...DEFAULT_STATE };
    if (stateRow?.value) {
      try {
        state = { ...DEFAULT_STATE, ...JSON.parse(stateRow.value) };
      } catch {}
    }

    return { config, state };
  }

  async saveConfig(
    tenantId: string,
    patch: Partial<RaporProgressBroadcastConfig> & { regenerateToken?: boolean }
  ) {
    const { config: current, state } = await this.getConfig(tenantId);
    const nextConfig: RaporProgressBroadcastConfig = {
      ...current,
      ...(patch.isEnabled !== undefined ? { isEnabled: Boolean(patch.isEnabled) } : {}),
      ...(patch.groupJid !== undefined ? { groupJid: String(patch.groupJid || '').trim() } : {}),
      ...(patch.groupSubject !== undefined ? { groupSubject: String(patch.groupSubject || '').trim() } : {}),
      ...(patch.scheduleTimes !== undefined ? { scheduleTimes: normalizeScheduleTimes(patch.scheduleTimes) } : {}),
      ...(patch.tokenTtlDays !== undefined
        ? { tokenTtlDays: Math.min(Math.max(Number(patch.tokenTtlDays) || 7, 1), 30) }
        : {}),
      ...(patch.customOpening !== undefined ? { customOpening: String(patch.customOpening || '').trim() } : {}),
      ...(patch.excludeNonKbm !== undefined ? { excludeNonKbm: Boolean(patch.excludeNonKbm) } : {}),
      tokenVersion: patch.regenerateToken ? current.tokenVersion + 1 : current.tokenVersion,
    };

    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: CONFIG_KEY },
      select: { id: true },
    });
    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: { value: JSON.stringify(nextConfig) },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: CONFIG_KEY,
          value: JSON.stringify(nextConfig),
        },
      });
    }

    return { config: nextConfig, state };
  }

  private async saveState(tenantId: string, state: RaporProgressBroadcastState) {
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: STATE_KEY },
      select: { id: true },
    });
    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: { value: JSON.stringify(state) },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: STATE_KEY,
          value: JSON.stringify(state),
        },
      });
    }
  }

  async resolveTenantBaseUrl(tenantId: string, originOverride?: string): Promise<string> {
    if (originOverride && /^https?:\/\//i.test(originOverride.trim())) {
      return originOverride.trim().replace(/\/+$/, '');
    }
    const tenant = await prisma.tenant.findFirst({
      where: { id: tenantId },
      select: { custom_domain: true, subdomain: true },
    });
    if (tenant?.custom_domain) {
      return `https://${tenant.custom_domain.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
    }
    if (tenant?.subdomain) {
      return `https://${tenant.subdomain}.absenta.id`;
    }
    return (process.env.FRONTEND_URL || 'https://absenta.id').replace(/\/+$/, '');
  }

  async generatePublicLink(
    tenantId: string,
    params?: { tahun_pelajaran_id?: string; semester_id?: string; originOverride?: string }
  ) {
    const { config } = await this.getConfig(tenantId);
    const expiresAtMs = Date.now() + config.tokenTtlDays * 24 * 60 * 60 * 1000;
    const token = signPayload({
      tenantId,
      tahunPelajaranId: params?.tahun_pelajaran_id || undefined,
      semesterId: params?.semester_id || undefined,
      v: config.tokenVersion,
      exp: expiresAtMs,
      purpose: 'RAPOR_PROGRESS_BOARD',
    });
    const baseUrl = await this.resolveTenantBaseUrl(tenantId, params?.originOverride);
    return {
      token,
      url: `${baseUrl}/public/rapor-progres/${token}`,
      expiresAt: new Date(expiresAtMs).toISOString(),
      tokenVersion: config.tokenVersion,
    };
  }

  async getPublicProgressByToken(token: string) {
    const payload = verifyTokenSignature(token);
    const { config } = await this.getConfig(payload.tenantId);

    if (payload.v !== config.tokenVersion) {
      throw new Error('Tautan ini telah dicabut oleh Tim Kurikulum. Gunakan tautan terbaru dari grup sekolah.');
    }

    const tpId = payload.tahunPelajaranId || undefined;
    const semId = payload.semesterId || undefined;

    const [tenant, progress] = await Promise.all([
      prisma.tenant.findFirst({
        where: { id: payload.tenantId },
        select: { id: true, name: true, subdomain: true },
      }),
      NilaiMonitoringService.getSchoolWideTeacherProgress(payload.tenantId, {
        tahun_pelajaran_id: tpId,
        semester_id: semId,
        exclude_non_kbm: config.excludeNonKbm,
      }),
    ]);

    if (!tenant) {
      throw new Error('Institusi sekolah tidak ditemukan.');
    }

    const effectiveTpId = tpId || (progress.meta as any)?.tahun_pelajaran?.id;
    const effectiveSemId = semId || (progress.meta as any)?.semester?.id;

    const [classReadinessRaw, eskulProgressRaw] =
      effectiveTpId && effectiveSemId
        ? await Promise.all([
            RaporFinalizationService.getSchoolClassReadinessSummary(payload.tenantId, {
              tahun_pelajaran_id: effectiveTpId,
              semester_id: effectiveSemId,
            }).catch(() => null),
            RaporFinalizationService.getSchoolEskulProgressSummary(payload.tenantId, {
              tahun_pelajaran_id: effectiveTpId,
              semester_id: effectiveSemId,
            }).catch(() => null),
          ])
        : [null, null];

    // Sanitasi ketat: buang seluruh data pribadi (NIP & No. HP) untuk konsumsi publik
    const sanitizedTeachers = (progress.teachers || []).map((t: any) => ({
      guru_id: t.guru_id,
      nama_guru: t.nama_guru,
      foto: t.foto || null,
      total_tugas: t.total_tugas,
      tuntas_tugas: t.tuntas_tugas,
      remedial_tugas: t.remedial_tugas ?? 0,
      partial_tugas: t.partial_tugas,
      empty_tugas: t.empty_tugas,
      total_siswa: t.total_siswa,
      siswa_terisi: t.siswa_terisi,
      total_siswa_remedial: t.total_siswa_remedial ?? 0,
      percentage: t.percentage,
      status: t.status,
      tasks: (t.tasks || []).map((task: any) => ({
        nama_kelas: task.nama_kelas,
        nama_mapel: task.nama_mapel,
        kode_mapel: task.kode_mapel,
        total_siswa: task.total_siswa,
        siswa_terisi: task.siswa_terisi,
        siswa_remedial: task.siswa_remedial ?? 0,
        status: task.status,
      })),
    }));

    const sanitizedClassReadiness = classReadinessRaw
      ? {
          meta: classReadinessRaw.meta,
          classes: classReadinessRaw.classes.map((c) => ({
            kelas_id: c.kelas_id,
            nama_kelas: c.nama_kelas,
            tingkat: c.tingkat,
            jurusan_nama: c.jurusan_nama,
            wali_kelas_nama: c.wali_kelas?.nama_guru || null,
            is_ready_to_print: c.is_ready_to_print,
            gates_ok: c.gates_ok,
            gates_total: c.gates_total,
            pending_gates: c.pending_gates,
          })),
        }
      : null;

    const sanitizedEskulProgress = eskulProgressRaw
      ? {
          meta: eskulProgressRaw.meta,
          eskuls: eskulProgressRaw.eskuls.map((e) => ({
            jenis_kegiatan_id: e.jenis_kegiatan_id,
            nama_eskul: e.nama_eskul,
            pembina_names: e.pembina_list.map((p) => p.nama_guru),
            total_anggota: e.total_anggota,
            graded_count: e.graded_count,
            percentage: e.percentage,
            is_completed: e.is_completed,
            is_locked: e.is_locked,
          })),
        }
      : null;

    return {
      school: {
        name: tenant.name,
        slug: tenant.subdomain || tenant.id,
      },
      meta: progress.meta,
      teachers: sanitizedTeachers,
      class_readiness: sanitizedClassReadiness,
      eskul_progress: sanitizedEskulProgress,
      expires_at: new Date(payload.exp).toISOString(),
      generated_at: new Date().toISOString(),
    };
  }

  buildBroadcastMessage(params: {
    meta: any;
    classReadinessMeta?: {
      total_kelas: number;
      clear_count: number;
      pending_count: number;
      percentage: number;
    };
    url: string;
    customOpening?: string;
    schoolName?: string;
  }): {
    messageText: string;
    stats: {
      totalGuru: number;
      guruTuntas: number;
      guruRemedial: number;
      guruProses: number;
      guruBelum: number;
      totalKelas: number;
      kelasClear: number;
      kelasPending: number;
      kelasClearPct: number;
      periodLabel: string;
      schoolName: string;
    };
  } {
    const meta = params.meta || {};
    const totalGuru = Number(meta.total_guru || 0);
    const guruTuntas = Number(meta.guru_completed || 0);
    const guruRemedial = Number(meta.guru_remedial || 0);
    const guruProses = Number(meta.guru_partial || 0);
    const guruBelum = Number(meta.guru_empty || 0);
    const totalKelas = Number(params.classReadinessMeta?.total_kelas || 0);
    const kelasClear = Number(params.classReadinessMeta?.clear_count || 0);
    const kelasPending = Number(params.classReadinessMeta?.pending_count || 0);
    const kelasClearPct = Number(params.classReadinessMeta?.percentage || 0);
    const periodLabel = [meta.tahun_pelajaran?.tahun, meta.semester?.nama_semester].filter(Boolean).join(' • ');
    const schoolName = params.schoolName || 'Sekolah';
    const opening = (params.customOpening || '').trim();

    const lines = [
      `🤖 *[ABSENTA BOT • INFO OTOMATIS]*`,
      `📊 *Update Progres Nilai Rapor*`,
      periodLabel ? `_${periodLabel}_` : '',
      opening ? `` : '',
      opening,
      ``,
      `✅ Tuntas: *${guruTuntas} Guru*`,
      guruRemedial > 0 ? `🟠 Perlu Remedial: *${guruRemedial} Guru*` : '',
      `🟡 Dalam Proses: *${guruProses} Guru*`,
      `🔴 Belum Sama Sekali: *${guruBelum} Guru*`,
      ...(totalKelas > 0
        ? [
            ``,
            `🏫 *Kesiapan Cetak Rapor (Wali Kelas)*`,
            `🖨️ Siap Cetak (Clear): *${kelasClear}/${totalKelas} Kelas (${kelasClearPct}%)*`,
            `⏳ Belum Clear: *${kelasPending} Kelas*`,
          ]
        : []),
      ``,
      `Detail lengkap klik link:`,
      `🔗 ${params.url}`,
      ``,
      `_Pesan ini dikirim otomatis oleh sistem._`,
    ];

    const messageText = lines
      .filter((line, idx, arr) => !(line === '' && (idx === 0 || arr[idx - 1] === '')))
      .join('\n');

    return {
      messageText,
      stats: {
        totalGuru,
        guruTuntas,
        guruRemedial,
        guruProses,
        guruBelum,
        totalKelas,
        kelasClear,
        kelasPending,
        kelasClearPct,
        periodLabel,
        schoolName,
      },
    };
  }

  private async resolveClassReadinessMeta(
    tenantId: string,
    tpId?: string,
    semId?: string
  ) {
    if (!tpId || !semId) return undefined;
    try {
      const summary = await RaporFinalizationService.getSchoolClassReadinessSummary(tenantId, {
        tahun_pelajaran_id: tpId,
        semester_id: semId,
      });
      return summary.meta;
    } catch {
      return undefined;
    }
  }

  async getPreviewData(
    tenantId: string,
    opts?: {
      tahun_pelajaran_id?: string;
      semester_id?: string;
      excludeNonKbm?: boolean;
      customOpening?: string;
      url?: string;
    }
  ) {
    const [tenant, progress] = await Promise.all([
      prisma.tenant.findFirst({ where: { id: tenantId }, select: { name: true } }),
      NilaiMonitoringService.getSchoolWideTeacherProgress(tenantId, {
        tahun_pelajaran_id: opts?.tahun_pelajaran_id,
        semester_id: opts?.semester_id,
        exclude_non_kbm: opts?.excludeNonKbm,
      }),
    ]);

    const classReadinessMeta = await this.resolveClassReadinessMeta(
      tenantId,
      opts?.tahun_pelajaran_id || (progress.meta as any)?.tahun_pelajaran?.id,
      opts?.semester_id || (progress.meta as any)?.semester?.id
    );

    return this.buildBroadcastMessage({
      meta: progress.meta,
      classReadinessMeta,
      url: opts?.url || '',
      customOpening: opts?.customOpening,
      schoolName: tenant?.name || 'Sekolah',
    });
  }

  async sendBroadcastToGroup(
    tenantId: string,
    opts?: {
      groupJid?: string;
      groupSubject?: string;
      tahun_pelajaran_id?: string;
      semester_id?: string;
      originOverride?: string;
      triggerSource?: 'MANUAL' | 'CRON';
      slotKey?: string;
    }
  ) {
    const { config } = await this.getConfig(tenantId);
    const targetGroupJid = (opts?.groupJid || config.groupJid || '').trim();
    if (!targetGroupJid) {
      throw new Error('Grup WhatsApp tujuan belum dipilih.');
    }

    const [tenant, progress, linkInfo, tz] = await Promise.all([
      prisma.tenant.findFirst({ where: { id: tenantId }, select: { name: true } }),
      NilaiMonitoringService.getSchoolWideTeacherProgress(tenantId, {
        tahun_pelajaran_id: opts?.tahun_pelajaran_id,
        semester_id: opts?.semester_id,
        exclude_non_kbm: config.excludeNonKbm,
      }),
      this.generatePublicLink(tenantId, {
        tahun_pelajaran_id: opts?.tahun_pelajaran_id,
        semester_id: opts?.semester_id,
        originOverride: opts?.originOverride,
      }),
      getTenantTimezone(tenantId),
    ]);

    const classReadinessMeta = await this.resolveClassReadinessMeta(
      tenantId,
      opts?.tahun_pelajaran_id || (progress.meta as any)?.tahun_pelajaran?.id,
      opts?.semester_id || (progress.meta as any)?.semester?.id
    );

    const nowParts = getTenantNowParts(tz);
    const nowHHmm = formatTenantHHmm(tz);
    const { messageText } = this.buildBroadcastMessage({
      meta: progress.meta,
      classReadinessMeta,
      url: linkInfo.url,
      customOpening: config.customOpening,
      schoolName: tenant?.name || 'Sekolah',
    });

    const waService = new WhatsappService();
    await waService.sendTextMessage(tenantId, targetGroupJid, messageText);

    const nextState: RaporProgressBroadcastState = {
      lastSentAt: new Date().toISOString(),
      lastSentDateLocal: nowParts.dateStr,
      lastSentSlot: opts?.slotKey || `${nowParts.dateStr}_${nowHHmm}`,
      lastTriggerSource: opts?.triggerSource || 'MANUAL',
      lastGroupSubject: opts?.groupSubject || config.groupSubject || targetGroupJid,
    };
    await this.saveState(tenantId, nextState);

    return {
      sent: true,
      url: linkInfo.url,
      expiresAt: linkInfo.expiresAt,
      state: nextState,
    };
  }

  async dispatchDueTenantBroadcasts(): Promise<{
    processedCount: number;
    sentCount: number;
    skippedCount: number;
  }> {
    const configs = await prisma.config.findMany({
      where: { key: CONFIG_KEY },
      select: { tenant_id: true, value: true },
    });

    let processedCount = 0;
    let sentCount = 0;
    let skippedCount = 0;

    for (const row of configs) {
      processedCount++;
      try {
        const parsed = JSON.parse(row.value || '{}') as Partial<RaporProgressBroadcastConfig>;
        if (!parsed.isEnabled || !parsed.groupJid) {
          skippedCount++;
          continue;
        }
        const times = normalizeScheduleTimes(parsed.scheduleTimes);
        const tz = await getTenantTimezone(row.tenant_id);
        const nowParts = getTenantNowParts(tz);
        const nowHHmm = formatTenantHHmm(tz);
        if (!times.includes(nowHHmm)) {
          skippedCount++;
          continue;
        }

        const slotKey = `${nowParts.dateStr}_${nowHHmm}`;
        const { state } = await this.getConfig(row.tenant_id);
        if (state.lastSentSlot === slotKey) {
          skippedCount++;
          continue;
        }

        await this.sendBroadcastToGroup(row.tenant_id, {
          triggerSource: 'CRON',
          slotKey,
        });
        sentCount++;
      } catch (err: any) {
        skippedCount++;
        appLogger.error(
          { tenantId: row.tenant_id, err: err?.message },
          '[RaporProgressBroadcast] Gagal mengirim jadwal otomatis'
        );
      }
    }

    return { processedCount, sentCount, skippedCount };
  }
}

export const raporProgressBroadcastService = new RaporProgressBroadcastService();
