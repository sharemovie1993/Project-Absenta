import { Hari } from '@prisma/client';
import { prisma } from '@/utils/prisma';
import { appLogger } from '@/utils/app-logger';
import {
  getTenantTimezone,
  getTenantNowParts,
  TZ_LABEL,
} from '@/utils/timezone.utils';
import { NilaiMonitoringService } from '@/modules/rapor/services/sub/nilai-monitoring.service';
import { KbmManualBackfillService } from '@/modules/attendance/staging/services/kbm-manual-backfill.service';
import { WhatsappService } from './whatsapp.service';

export type KlasemenBroadcastMode = 'combined' | 'nilai' | 'backfill';

export interface KlasemenBroadcastConfig {
  isEnabled: boolean;
  groupJid: string;
  groupSubject: string;
  mode: KlasemenBroadcastMode;
  topCount: number;
  scheduleTimes: string[];
  onlyIfChanged: boolean;
  excludePklNonKbm: boolean;
  customOpening: string;
}

export interface KlasemenRankingEntry {
  guru_id: string;
  nama_guru: string;
  has_nilai: boolean;
  nilai_pct: number;
  nilai_tuntas_rombel: number;
  nilai_total_rombel: number;
  nilai_siswa_terisi: number;
  nilai_total_siswa: number;
  has_backfill: boolean;
  backfill_pct: number;
  backfill_filled: number;
  backfill_expected: number;
  backfill_last_filled_at: string | null;
  combined_pct: number;
  active_pct: number;
  is_complete: boolean;
  rank: number;
}

export interface KlasemenBroadcastSnapshot {
  sentAt: string;
  sentDateLocal: string;
  sentSlot: string;
  mode: KlasemenBroadcastMode;
  signature: string;
  rankings: Array<{
    guru_id: string;
    nama_guru: string;
    rank: number;
    pct: number;
    nilai_pct: number;
    backfill_pct: number;
    is_complete: boolean;
  }>;
}

export interface KlasemenComputedData {
  rankedList: KlasemenRankingEntry[];
  topList: KlasemenRankingEntry[];
  totalCandidates: number;
  completeCount: number;
  excludedKelasCount: number;
  excludedPeriodNames: string[];
  tahunPelajaran: string;
  semester: string;
}

const CONFIG_KEY = 'klasemen_wa_broadcast';
const SNAPSHOT_KEY = 'klasemen_wa_broadcast_snapshot';

const DAY_INDEX_TO_HARI: Hari[] = [
  'MINGGU',
  'SENIN',
  'SELASA',
  'RABU',
  'KAMIS',
  'JUMAT',
  'SABTU',
];

const MODE_LABELS: Record<KlasemenBroadcastMode, string> = {
  combined: 'Gabungan (Nilai & Backfill)',
  nilai: 'Progres Input Nilai',
  backfill: 'Progres Backfill KBM',
};

const whatsappService = new WhatsappService();

function normalizeMode(raw?: string | null): KlasemenBroadcastMode {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'nilai' || val === 'backfill') return val;
  return 'combined';
}

function clampTopCount(raw?: number | string | null): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 10;
  return Math.max(3, Math.min(20, Math.round(num)));
}

export function sanitizeScheduleTimes(raw?: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[,\s;]+/)
    : ['12:00', '16:00'];

  const valid = new Set<string>();
  for (const item of list) {
    const str = String(item || '').trim();
    const match = str.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (match) {
      valid.add(`${match[1].padStart(2, '0')}:${match[2]}`);
    }
    if (valid.size >= 6) break;
  }

  return Array.from(valid).sort();
}

function defaultConfig(): KlasemenBroadcastConfig {
  return {
    isEnabled: false,
    groupJid: '',
    groupSubject: '',
    mode: 'combined',
    topCount: 10,
    scheduleTimes: ['12:00', '16:00'],
    onlyIfChanged: true,
    excludePklNonKbm: true,
    customOpening: '',
  };
}

function getLocalClockHHmm(timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const h = parts.find((p) => p.type === 'hour')?.value || '00';
    const m = parts.find((p) => p.type === 'minute')?.value || '00';
    return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
  } catch {
    const d = new Date(Date.now() + 7 * 3600 * 1000);
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  }
}

function formatReadableTime(timezone: string, tzLabel: string): string {
  try {
    const formatted = new Intl.DateTimeFormat('id-ID', {
      timeZone: timezone,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date());
    return `${formatted} ${tzLabel}`;
  } catch {
    return `${getLocalClockHHmm(timezone)} ${tzLabel}`;
  }
}

function buildLeaderboardSignature(
  mode: KlasemenBroadcastMode,
  topList: KlasemenRankingEntry[],
  completeCount: number
): string {
  const rowsSig = topList
    .map((e) => `${e.rank}:${e.guru_id}:${e.active_pct}:${e.is_complete ? 1 : 0}`)
    .join('|');
  return `${mode}::${completeCount}::${rowsSig}`;
}

export class WaKlasemenBroadcastService {
  async getConfig(tenantId: string): Promise<KlasemenBroadcastConfig> {
    const fallback = defaultConfig();
    try {
      const row = await prisma.config.findFirst({
        where: { tenant_id: tenantId, key: CONFIG_KEY },
      });
      if (!row?.value) return fallback;
      const parsed = JSON.parse(String(row.value));
      const scheduleTimes = sanitizeScheduleTimes(parsed.scheduleTimes);
      return {
        isEnabled: Boolean(parsed.isEnabled),
        groupJid: String(parsed.groupJid || '').trim(),
        groupSubject: String(parsed.groupSubject || '').trim(),
        mode: normalizeMode(parsed.mode),
        topCount: clampTopCount(parsed.topCount),
        scheduleTimes: scheduleTimes.length > 0 ? scheduleTimes : fallback.scheduleTimes,
        onlyIfChanged: parsed.onlyIfChanged !== undefined ? Boolean(parsed.onlyIfChanged) : true,
        excludePklNonKbm:
          parsed.excludePklNonKbm !== undefined ? Boolean(parsed.excludePklNonKbm) : true,
        customOpening: String(parsed.customOpening || '').trim(),
      };
    } catch {
      return fallback;
    }
  }

  async saveConfig(
    tenantId: string,
    patch: Partial<KlasemenBroadcastConfig>
  ): Promise<KlasemenBroadcastConfig> {
    const current = await this.getConfig(tenantId);
    const nextTimes =
      patch.scheduleTimes !== undefined
        ? sanitizeScheduleTimes(patch.scheduleTimes)
        : current.scheduleTimes;

    const updated: KlasemenBroadcastConfig = {
      isEnabled: patch.isEnabled !== undefined ? Boolean(patch.isEnabled) : current.isEnabled,
      groupJid: patch.groupJid !== undefined ? String(patch.groupJid || '').trim() : current.groupJid,
      groupSubject:
        patch.groupSubject !== undefined
          ? String(patch.groupSubject || '').trim()
          : current.groupSubject,
      mode: patch.mode !== undefined ? normalizeMode(patch.mode) : current.mode,
      topCount: patch.topCount !== undefined ? clampTopCount(patch.topCount) : current.topCount,
      scheduleTimes: nextTimes.length > 0 ? nextTimes : current.scheduleTimes,
      onlyIfChanged:
        patch.onlyIfChanged !== undefined ? Boolean(patch.onlyIfChanged) : current.onlyIfChanged,
      excludePklNonKbm:
        patch.excludePklNonKbm !== undefined
          ? Boolean(patch.excludePklNonKbm)
          : current.excludePklNonKbm,
      customOpening:
        patch.customOpening !== undefined
          ? String(patch.customOpening || '').trim()
          : current.customOpening,
    };

    const value = JSON.stringify(updated);
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: CONFIG_KEY },
    });

    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: {
          value,
          description: 'Konfigurasi Broadcast Otomatis Klasemen Pendidik ke Grup WA',
        },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: CONFIG_KEY,
          value,
          description: 'Konfigurasi Broadcast Otomatis Klasemen Pendidik ke Grup WA',
        },
      });
    }

    return updated;
  }

  async getSnapshot(tenantId: string): Promise<KlasemenBroadcastSnapshot | null> {
    try {
      const row = await prisma.config.findFirst({
        where: { tenant_id: tenantId, key: SNAPSHOT_KEY },
      });
      if (!row?.value) return null;
      return JSON.parse(String(row.value)) as KlasemenBroadcastSnapshot;
    } catch {
      return null;
    }
  }

  async saveSnapshot(tenantId: string, snapshot: KlasemenBroadcastSnapshot): Promise<void> {
    const value = JSON.stringify(snapshot);
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: SNAPSHOT_KEY },
    });

    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: {
          value,
          description: 'Snapshot Peringkat Terakhir Broadcast WA Klasemen Pendidik',
        },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: SNAPSHOT_KEY,
          value,
          description: 'Snapshot Peringkat Terakhir Broadcast WA Klasemen Pendidik',
        },
      });
    }
  }

  async computeLeaderboard(
    tenantId: string,
    options: { mode: KlasemenBroadcastMode; excludePklNonKbm: boolean; topCount: number }
  ): Promise<KlasemenComputedData> {
    const [monitoringRes, backfillRes] = await Promise.all([
      NilaiMonitoringService.getSchoolWideTeacherProgress(tenantId, {
        exclude_non_kbm: options.excludePklNonKbm,
      }).catch(() => null),
      KbmManualBackfillService.getBackfillProgress(
        tenantId,
        { roleName: 'ADMIN' },
        { leaderboard: true }
      ).catch(() => null),
    ]);

    const nilaiTeachers: any[] = Array.isArray(monitoringRes?.teachers) ? monitoringRes.teachers : [];
    const backfillTeachers: any[] = Array.isArray(backfillRes?.teachers) ? backfillRes.teachers : [];

    type EntryAcc = Omit<KlasemenRankingEntry, 'active_pct' | 'is_complete' | 'rank'>;
    const map = new Map<string, EntryAcc>();

    for (const g of nilaiTeachers) {
      if (!g?.guru_id) continue;
      map.set(g.guru_id, {
        guru_id: g.guru_id,
        nama_guru: g.nama_guru || 'Guru',
        has_nilai: Number(g.total_tugas || 0) > 0,
        nilai_pct: Number(g.percentage || 0),
        nilai_tuntas_rombel: Number(g.tuntas_tugas || 0),
        nilai_total_rombel: Number(g.total_tugas || 0),
        nilai_siswa_terisi: Number(g.siswa_terisi || 0),
        nilai_total_siswa: Number(g.total_siswa || 0),
        has_backfill: false,
        backfill_pct: 0,
        backfill_filled: 0,
        backfill_expected: 0,
        backfill_last_filled_at: null,
        combined_pct: Number(g.percentage || 0),
      });
    }

    for (const b of backfillTeachers) {
      if (!b?.guru_id) continue;
      const expected = Number(b.expected_sessions ?? 0);
      const hasBackfill = options.excludePklNonKbm
        ? expected > 0
        : expected > 0 || Number(b.total_assignments ?? 0) > 0;
      const backfillPct = Number(b.progress_pct || 0);
      const existing = map.get(b.guru_id);

      if (existing) {
        existing.has_backfill = hasBackfill;
        existing.backfill_pct = backfillPct;
        existing.backfill_filled = Number(b.filled_sessions || 0);
        existing.backfill_expected = expected;
        existing.backfill_last_filled_at = b.last_filled_at || null;
        existing.combined_pct =
          existing.has_nilai && hasBackfill
            ? Number(((existing.nilai_pct + backfillPct) / 2).toFixed(1))
            : existing.has_nilai
            ? existing.nilai_pct
            : backfillPct;
      } else if (hasBackfill) {
        map.set(b.guru_id, {
          guru_id: b.guru_id,
          nama_guru: b.nama_guru || 'Guru',
          has_nilai: false,
          nilai_pct: 0,
          nilai_tuntas_rombel: 0,
          nilai_total_rombel: 0,
          nilai_siswa_terisi: 0,
          nilai_total_siswa: 0,
          has_backfill: true,
          backfill_pct: backfillPct,
          backfill_filled: Number(b.filled_sessions || 0),
          backfill_expected: expected,
          backfill_last_filled_at: b.last_filled_at || null,
          combined_pct: backfillPct,
        });
      }
    }

    const mode = options.mode;
    const filtered = Array.from(map.values()).filter((e) => {
      if (mode === 'nilai') return e.has_nilai;
      if (mode === 'backfill') return e.has_backfill;
      return e.has_nilai || e.has_backfill;
    });

    filtered.sort((a, b) => {
      if (mode === 'nilai') {
        if (b.nilai_pct !== a.nilai_pct) return b.nilai_pct - a.nilai_pct;
        if (b.nilai_tuntas_rombel !== a.nilai_tuntas_rombel) {
          return b.nilai_tuntas_rombel - a.nilai_tuntas_rombel;
        }
        if (b.nilai_siswa_terisi !== a.nilai_siswa_terisi) {
          return b.nilai_siswa_terisi - a.nilai_siswa_terisi;
        }
        return a.nama_guru.localeCompare(b.nama_guru, 'id');
      }

      if (mode === 'backfill') {
        if (b.backfill_pct !== a.backfill_pct) return b.backfill_pct - a.backfill_pct;
        if (b.backfill_filled !== a.backfill_filled) return b.backfill_filled - a.backfill_filled;
        const timeA = a.backfill_last_filled_at
          ? new Date(a.backfill_last_filled_at).getTime()
          : Number.MAX_SAFE_INTEGER;
        const timeB = b.backfill_last_filled_at
          ? new Date(b.backfill_last_filled_at).getTime()
          : Number.MAX_SAFE_INTEGER;
        if (timeA !== timeB) return timeA - timeB;
        return a.nama_guru.localeCompare(b.nama_guru, 'id');
      }

      if (b.combined_pct !== a.combined_pct) return b.combined_pct - a.combined_pct;
      const workB = b.nilai_tuntas_rombel + b.backfill_filled;
      const workA = a.nilai_tuntas_rombel + a.backfill_filled;
      if (workB !== workA) return workB - workA;
      return a.nama_guru.localeCompare(b.nama_guru, 'id');
    });

    const rankedList: KlasemenRankingEntry[] = filtered.map((e, idx) => {
      const active_pct =
        mode === 'nilai' ? e.nilai_pct : mode === 'backfill' ? e.backfill_pct : e.combined_pct;
      const is_complete =
        mode === 'nilai'
          ? e.has_nilai && e.nilai_pct >= 100
          : mode === 'backfill'
          ? e.has_backfill && e.backfill_pct >= 90
          : (e.has_nilai || e.has_backfill) &&
            (!e.has_nilai || e.nilai_pct >= 100) &&
            (!e.has_backfill || e.backfill_pct >= 90);

      return {
        ...e,
        active_pct,
        is_complete,
        rank: idx + 1,
      };
    });

    const topList = rankedList.slice(0, options.topCount);
    const completeCount = rankedList.filter((e) => e.is_complete).length;

    return {
      rankedList,
      topList,
      totalCandidates: rankedList.length,
      completeCount,
      excludedKelasCount: Number(monitoringRes?.meta?.excluded_pkl_non_kbm_kelas_count || 0),
      excludedPeriodNames: Array.isArray(monitoringRes?.meta?.excluded_period_names)
        ? monitoringRes.meta.excluded_period_names
        : [],
      tahunPelajaran: String(
        monitoringRes?.meta?.tahun_pelajaran?.tahun ||
          backfillRes?.summary?.tahun_pelajaran ||
          '-'
      ),
      semester: String(
        monitoringRes?.meta?.semester?.nama_semester ||
          backfillRes?.summary?.semester ||
          '-'
      ),
    };
  }

  buildMessage(
    tenantName: string,
    config: KlasemenBroadcastConfig,
    data: KlasemenComputedData,
    prevSnapshot: KlasemenBroadcastSnapshot | null,
    timezone: string,
    tzLabel: string
  ): string {
    const topN = data.topList.length;
    const prevRankMap = new Map<string, { rank: number; is_complete: boolean }>();
    const hasComparablePrev = Boolean(prevSnapshot && prevSnapshot.mode === config.mode);

    if (hasComparablePrev && prevSnapshot) {
      for (const item of prevSnapshot.rankings) {
        prevRankMap.set(item.guru_id, {
          rank: item.rank,
          is_complete: item.is_complete,
        });
      }
    }

    const prevLeader = hasComparablePrev
      ? prevSnapshot?.rankings.find((r) => r.rank === 1)
      : undefined;
    const currentLeader = data.topList[0];
    const isNewLeader = Boolean(
      hasComparablePrev && currentLeader && prevLeader && currentLeader.guru_id !== prevLeader.guru_id
    );

    const newlyEnteredTop = hasComparablePrev
      ? data.topList.filter((e) => {
          const prev = prevRankMap.get(e.guru_id);
          return !prev || prev.rank > config.topCount;
        })
      : [];

    const newlyCompleted = hasComparablePrev
      ? data.topList.filter((e) => {
          if (!e.is_complete) return false;
          const prev = prevRankMap.get(e.guru_id);
          return !prev || !prev.is_complete;
        })
      : [];

    const lines: string[] = [];
    lines.push(`🏆 *KLASEMEN PROGRES PENDIDIK — TOP ${topN}*`);
    if (tenantName) {
      lines.push(`🏫 *${tenantName}*`);
    }
    lines.push(`📅 ${formatReadableTime(timezone, tzLabel)}`);
    lines.push(`📊 Kategori: *${MODE_LABELS[config.mode]}*`);
    if (data.tahunPelajaran !== '-' || data.semester !== '-') {
      lines.push(`🎓 Periode: ${data.tahunPelajaran} • ${data.semester}`);
    }

    if (config.customOpening) {
      lines.push('');
      lines.push(config.customOpening);
    }

    lines.push('');
    lines.push(`🎉 *Apresiasi & Ucapan Selamat*`);
    if (isNewLeader && currentLeader) {
      lines.push(
        `👑 *Pemuncak Baru!* Selamat kepada *${currentLeader.nama_guru}* yang memimpin posisi #1 dengan capaian *${currentLeader.active_pct}%*!`
      );
    } else if (currentLeader) {
      lines.push(
        `Selamat kepada *10 Pendidik Terbaik* (dipimpin *${currentLeader.nama_guru}* — *${currentLeader.active_pct}%*) atas dedikasi & ketepatan pengisian administrasi pembelajaran.`
      );
    }

    if (newlyEnteredTop.length > 0) {
      const names = newlyEnteredTop.slice(0, 3).map((e) => `*${e.nama_guru}* (#${e.rank})`).join(', ');
      lines.push(`🆕 *Pendatang Baru Top ${config.topCount}:* ${names}`);
    }
    if (newlyCompleted.length > 0) {
      const names = newlyCompleted.slice(0, 3).map((e) => `*${e.nama_guru}*`).join(', ');
      lines.push(`✅ *Baru Tuntas:* ${names}`);
    }

    lines.push('');
    lines.push(`--------------------------------------`);

    for (const entry of data.topList) {
      const medal =
        entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `*#${entry.rank}*`;

      let deltaBadge = '';
      if (hasComparablePrev) {
        const prev = prevRankMap.get(entry.guru_id);
        if (!prev || prev.rank > config.topCount) {
          deltaBadge = ' 🆕';
        } else if (prev.rank > entry.rank) {
          deltaBadge = ` 🔺+${prev.rank - entry.rank}`;
        } else if (prev.rank < entry.rank) {
          deltaBadge = ` 🔻-${entry.rank - prev.rank}`;
        } else {
          deltaBadge = ' ➖';
        }
      }

      const detailParts: string[] = [];
      if (config.mode === 'combined') {
        if (entry.has_nilai) detailParts.push(`Nilai ${entry.nilai_pct}%`);
        if (entry.has_backfill) detailParts.push(`Backfill ${entry.backfill_pct}%`);
      } else if (config.mode === 'nilai') {
        detailParts.push(`${entry.nilai_tuntas_rombel}/${entry.nilai_total_rombel} kelas`);
      } else {
        detailParts.push(`${entry.backfill_filled}/${entry.backfill_expected} sesi`);
      }
      if (entry.is_complete) detailParts.push('Tuntas ✓');

      lines.push(
        `${medal} *${entry.nama_guru}* — *${entry.active_pct}%*${deltaBadge}`
      );
      if (detailParts.length > 0) {
        lines.push(`    _${detailParts.join(' • ')}_`);
      }
    }

    lines.push(`--------------------------------------`);
    lines.push(
      `📈 Total Pendidik Tuntas: *${data.completeCount} dari ${data.totalCandidates}* pendidik aktif.`
    );

    if (config.excludePklNonKbm) {
      if (data.excludedKelasCount > 0 || data.excludedPeriodNames.length > 0) {
        lines.push(
          `_⚖️ Filter Keadilan Aktif: Kelas sedang PKL/Non-KBM (${data.excludedKelasCount} kelas) dikecualikan dari klasemen._`
        );
      } else {
        lines.push(
          `_⚖️ Filter Keadilan Aktif: Guru kelas PKL/Non-KBM otomatis dikecualikan._`
        );
      }
    }

    lines.push(`_Terus semangat melengkapi pengisian tepat waktu!_`);

    return lines.join('\n');
  }

  async previewBroadcast(
    tenantId: string,
    override?: Partial<KlasemenBroadcastConfig>
  ) {
    const saved = await this.getConfig(tenantId);
    const effective: KlasemenBroadcastConfig = {
      ...saved,
      ...(override || {}),
      mode: override?.mode ? normalizeMode(override.mode) : saved.mode,
      topCount: override?.topCount !== undefined ? clampTopCount(override.topCount) : saved.topCount,
      excludePklNonKbm:
        override?.excludePklNonKbm !== undefined
          ? Boolean(override.excludePklNonKbm)
          : saved.excludePklNonKbm,
      customOpening:
        override?.customOpening !== undefined
          ? String(override.customOpening).trim()
          : saved.customOpening,
    };

    const [tenant, tenantTz, prevSnapshot, data] = await Promise.all([
      prisma.tenant.findFirst({ where: { id: tenantId }, select: { name: true } }),
      getTenantTimezone(tenantId),
      this.getSnapshot(tenantId),
      this.computeLeaderboard(tenantId, {
        mode: effective.mode,
        excludePklNonKbm: effective.excludePklNonKbm,
        topCount: effective.topCount,
      }),
    ]);

    const tzLabel = TZ_LABEL[tenantTz] || 'WIB';
    const message =
      data.topList.length > 0
        ? this.buildMessage(tenant?.name || '', effective, data, prevSnapshot, tenantTz, tzLabel)
        : 'Belum ada data klasemen pendidik yang memenuhi kriteria.';

    const signature = buildLeaderboardSignature(effective.mode, data.topList, data.completeCount);
    const hasChanges = !prevSnapshot || prevSnapshot.signature !== signature;

    return {
      config: effective,
      previewText: message,
      hasChanges,
      totalCandidates: data.totalCandidates,
      topCount: data.topList.length,
      completeCount: data.completeCount,
      excludedKelasCount: data.excludedKelasCount,
      excludedPeriodNames: data.excludedPeriodNames,
      lastSentAt: prevSnapshot?.sentAt || null,
    };
  }

  async sendBroadcastNow(
    tenantId: string,
    options: { force?: boolean; slot?: string } = {}
  ): Promise<{
    sent: boolean;
    skipped: boolean;
    reason?: string;
    message: string;
    sentCount?: number;
    totalCandidates?: number;
    previewText?: string;
  }> {
    const config = await this.getConfig(tenantId);
    if (!config.groupJid) {
      throw new Error('Grup WhatsApp tujuan Klasemen Pendidik belum dipilih.');
    }

    const [tenant, tenantTz, prevSnapshot, data] = await Promise.all([
      prisma.tenant.findFirst({ where: { id: tenantId }, select: { name: true } }),
      getTenantTimezone(tenantId),
      this.getSnapshot(tenantId),
      this.computeLeaderboard(tenantId, {
        mode: config.mode,
        excludePklNonKbm: config.excludePklNonKbm,
        topCount: config.topCount,
      }),
    ]);

    if (data.topList.length === 0) {
      return {
        sent: false,
        skipped: true,
        reason: 'EMPTY_LEADERBOARD',
        message: 'Tidak ada data klasemen pendidik aktif untuk dikirim saat ini.',
      };
    }

    const signature = buildLeaderboardSignature(config.mode, data.topList, data.completeCount);

    if (!options.force && config.onlyIfChanged && prevSnapshot?.signature === signature) {
      return {
        sent: false,
        skipped: true,
        reason: 'NO_CHANGES',
        message: 'Belum ada perubahan posisi atau progres sejak kiriman terakhir.',
      };
    }

    const tzLabel = TZ_LABEL[tenantTz] || 'WIB';
    const nowParts = getTenantNowParts(tenantTz);
    const messageText = this.buildMessage(
      tenant?.name || '',
      config,
      data,
      prevSnapshot,
      tenantTz,
      tzLabel
    );

    await whatsappService.sendTextMessage(tenantId, config.groupJid, messageText);

    const snapshot: KlasemenBroadcastSnapshot = {
      sentAt: new Date().toISOString(),
      sentDateLocal: nowParts.dateStr,
      sentSlot: options.slot || 'MANUAL',
      mode: config.mode,
      signature,
      rankings: data.rankedList.map((e) => ({
        guru_id: e.guru_id,
        nama_guru: e.nama_guru,
        rank: e.rank,
        pct: e.active_pct,
        nilai_pct: e.nilai_pct,
        backfill_pct: e.backfill_pct,
        is_complete: e.is_complete,
      })),
    };

    await this.saveSnapshot(tenantId, snapshot);

    return {
      sent: true,
      skipped: false,
      message: `Ucapan & klasemen Top ${data.topList.length} berhasil dikirim ke grup ${config.groupSubject || config.groupJid}.`,
      sentCount: data.topList.length,
      totalCandidates: data.totalCandidates,
      previewText: messageText,
    };
  }

  async dispatchDueTenantBroadcasts(): Promise<{
    processedCount: number;
    sentCount: number;
    skippedCount: number;
  }> {
    let processedCount = 0;
    let sentCount = 0;
    let skippedCount = 0;

    const configRows = await prisma.config.findMany({
      where: { key: CONFIG_KEY },
      select: { tenant_id: true, value: true },
    });

    if (configRows.length === 0) {
      return { processedCount, sentCount, skippedCount };
    }

    const tenantIds = configRows.map((r) => r.tenant_id);
    const tenants = await prisma.tenant.findMany({
      where: { id: { in: tenantIds }, status: 'ACTIVE' },
      select: { id: true, name: true, hari_sekolah: true },
    });
    const tenantMap = new Map(tenants.map((t) => [t.id, t]));

    for (const row of configRows) {
      const tenant = tenantMap.get(row.tenant_id);
      if (!tenant) continue;

      let parsed: Partial<KlasemenBroadcastConfig> = {};
      try {
        parsed = JSON.parse(String(row.value || '{}'));
      } catch {
        continue;
      }

      if (!parsed.isEnabled || !parsed.groupJid) continue;
      const scheduleTimes = sanitizeScheduleTimes(parsed.scheduleTimes);
      if (scheduleTimes.length === 0) continue;

      processedCount += 1;

      try {
        const tenantTz = await getTenantTimezone(tenant.id);
        const nowHHmm = getLocalClockHHmm(tenantTz);
        if (!scheduleTimes.includes(nowHHmm)) {
          skippedCount += 1;
          continue;
        }

        const nowParts = getTenantNowParts(tenantTz);
        const hariEnum = DAY_INDEX_TO_HARI[nowParts.dayOfWeek];
        const effectiveSchoolDays: Hari[] =
          Array.isArray(tenant.hari_sekolah) && tenant.hari_sekolah.length > 0
            ? tenant.hari_sekolah
            : ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT'];

        if (!effectiveSchoolDays.includes(hariEnum)) {
          skippedCount += 1;
          continue;
        }

        const prevSnapshot = await this.getSnapshot(tenant.id);
        if (prevSnapshot?.sentDateLocal === nowParts.dateStr && prevSnapshot?.sentSlot === nowHHmm) {
          skippedCount += 1;
          continue;
        }

        const dateOnlyUtc = new Date(`${nowParts.dateStr}T00:00:00.000Z`);
        const [globalLibur, academicHoliday] = await Promise.all([
          prisma.absensiKejadianKhusus.findFirst({
            where: {
              tenant_id: tenant.id,
              tanggal: dateOnlyUtc,
              kelas_id: null,
              mode_kejadian: 'LIBUR',
            },
            select: { id: true },
          }),
          prisma.kalenderAkademik.findFirst({
            where: {
              tenant_id: tenant.id,
              tanggal_mulai: { lte: dateOnlyUtc },
              tanggal_selesai: { gte: dateOnlyUtc },
              jenis: { startsWith: 'LIBUR' },
            },
            select: { id: true },
          }),
        ]);

        if (globalLibur || academicHoliday) {
          skippedCount += 1;
          continue;
        }

        const res = await this.sendBroadcastNow(tenant.id, { force: false, slot: nowHHmm });
        if (res.sent) {
          sentCount += 1;
          appLogger.info(
            {
              tenantId: tenant.id,
              slot: nowHHmm,
              groupJid: parsed.groupJid,
              sentCount: res.sentCount,
            },
            `[WaKlasemenBroadcast] Terkirim otomatis ke ${tenant.name}`
          );
        } else {
          skippedCount += 1;
        }
      } catch (err: any) {
        skippedCount += 1;
        appLogger.warn(
          { err: err?.message, tenantId: tenant.id },
          '[WaKlasemenBroadcast] Gagal mengirim broadcast klasemen tenant'
        );
      }
    }

    return { processedCount, sentCount, skippedCount };
  }
}

export const waKlasemenBroadcastService = new WaKlasemenBroadcastService();
