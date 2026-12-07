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
import { formatTwoWordsName } from '@/utils/normalization';
import { WhatsappService } from './whatsapp.service';

export type KlasemenSingleMode = 'combined' | 'nilai' | 'backfill';
export type KlasemenBroadcastMode = 'split' | KlasemenSingleMode;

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
  nilai_fair_score: number;
  nilai_tuntas_rombel: number;
  nilai_total_rombel: number;
  nilai_siswa_terisi: number;
  nilai_total_siswa: number;
  has_backfill: boolean;
  backfill_pct: number;
  backfill_fair_score: number;
  backfill_filled: number;
  backfill_expected: number;
  backfill_last_filled_at: string | null;
  combined_pct: number;
  combined_fair_score: number;
  active_pct: number;
  fair_score: number;
  is_complete: boolean;
  rank: number;
}

export interface KlasemenRankSnapshotRow {
  guru_id: string;
  nama_guru: string;
  rank: number;
  pct: number;
  fair_score?: number;
  nilai_pct: number;
  backfill_pct: number;
  is_complete: boolean;
}

export interface KlasemenBroadcastSnapshot {
  sentAt: string;
  sentDateLocal: string;
  sentSlot: string;
  mode: KlasemenBroadcastMode;
  signature: string;
  rankings: KlasemenRankSnapshotRow[];
  nilaiRankings?: KlasemenRankSnapshotRow[];
  backfillRankings?: KlasemenRankSnapshotRow[];
}

export interface KlasemenBlockData {
  rankedList: KlasemenRankingEntry[];
  topList: KlasemenRankingEntry[];
  totalCandidates: number;
  completeCount: number;
}

export interface KlasemenComputedData {
  rankedList: KlasemenRankingEntry[];
  topList: KlasemenRankingEntry[];
  totalCandidates: number;
  completeCount: number;
  nilaiBlock?: KlasemenBlockData;
  backfillBlock?: KlasemenBlockData;
  excludedKelasCount: number;
  excludedPeriodNames: string[];
  tahunPelajaran: string;
  semester: string;
}

type MergedTeacherAcc = Omit<KlasemenRankingEntry, 'active_pct' | 'fair_score' | 'is_complete' | 'rank'>;

function computePositiveMedian(values: number[]): number {
  const positives = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (positives.length === 0) return 0;
  const mid = Math.floor(positives.length / 2);
  if (positives.length % 2 === 1) return positives[mid];
  return (positives[mid - 1] + positives[mid]) / 2;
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
  split: '2 Blok (Input Nilai & Backfill KBM)',
  combined: 'Gabungan (Nilai & Backfill)',
  nilai: 'Progres Input Nilai',
  backfill: 'Progres Backfill KBM',
};

const whatsappService = new WhatsappService();

function normalizeMode(raw?: string | null): KlasemenBroadcastMode {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'split' || val === 'combined' || val === 'nilai' || val === 'backfill') {
    return val;
  }
  return 'split';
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
    mode: 'split',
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

function toSnapshotRows(entries: KlasemenRankingEntry[]): KlasemenRankSnapshotRow[] {
  return entries.map((e) => ({
    guru_id: e.guru_id,
    nama_guru: e.nama_guru,
    rank: e.rank,
    pct: e.active_pct,
    fair_score: e.fair_score,
    nilai_pct: e.nilai_pct,
    backfill_pct: e.backfill_pct,
    is_complete: e.is_complete,
  }));
}

function hashTopList(topList: KlasemenRankingEntry[], completeCount: number): string {
  const rowsSig = topList
    .map((e) => `${e.rank}:${e.guru_id}:${e.fair_score}:${e.active_pct}:${e.is_complete ? 1 : 0}`)
    .join('|');
  return `${completeCount}::${rowsSig}`;
}

function buildLeaderboardSignature(
  mode: KlasemenBroadcastMode,
  data: KlasemenComputedData
): string {
  if (mode === 'split' && data.nilaiBlock && data.backfillBlock) {
    return (
      `split::N[${hashTopList(data.nilaiBlock.topList, data.nilaiBlock.completeCount)}]` +
      `::B[${hashTopList(data.backfillBlock.topList, data.backfillBlock.completeCount)}]`
    );
  }
  return `${mode}::${hashTopList(data.topList, data.completeCount)}`;
}

function rankEntriesBySingleMode(
  entries: MergedTeacherAcc[],
  singleMode: KlasemenSingleMode,
  topCount: number
): KlasemenBlockData {
  const filtered = entries.filter((e) => {
    if (singleMode === 'nilai') return e.has_nilai;
    if (singleMode === 'backfill') return e.has_backfill;
    return e.has_nilai || e.has_backfill;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (singleMode === 'nilai') {
      if (b.nilai_fair_score !== a.nilai_fair_score) return b.nilai_fair_score - a.nilai_fair_score;
      if (b.nilai_pct !== a.nilai_pct) return b.nilai_pct - a.nilai_pct;
      if (b.nilai_siswa_terisi !== a.nilai_siswa_terisi) {
        return b.nilai_siswa_terisi - a.nilai_siswa_terisi;
      }
      if (b.nilai_tuntas_rombel !== a.nilai_tuntas_rombel) {
        return b.nilai_tuntas_rombel - a.nilai_tuntas_rombel;
      }
      return a.nama_guru.localeCompare(b.nama_guru, 'id');
    }

    if (singleMode === 'backfill') {
      if (b.backfill_fair_score !== a.backfill_fair_score) {
        return b.backfill_fair_score - a.backfill_fair_score;
      }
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

    if (b.combined_fair_score !== a.combined_fair_score) {
      return b.combined_fair_score - a.combined_fair_score;
    }
    if (b.combined_pct !== a.combined_pct) return b.combined_pct - a.combined_pct;
    const workB = b.nilai_siswa_terisi + b.backfill_filled;
    const workA = a.nilai_siswa_terisi + a.backfill_filled;
    if (workB !== workA) return workB - workA;
    return a.nama_guru.localeCompare(b.nama_guru, 'id');
  });

  const rankedList: KlasemenRankingEntry[] = sorted.map((e, idx) => {
    const active_pct =
      singleMode === 'nilai'
        ? e.nilai_pct
        : singleMode === 'backfill'
        ? e.backfill_pct
        : e.combined_pct;
    const fair_score =
      singleMode === 'nilai'
        ? e.nilai_fair_score
        : singleMode === 'backfill'
        ? e.backfill_fair_score
        : e.combined_fair_score;
    const is_complete =
      singleMode === 'nilai'
        ? e.has_nilai && e.nilai_pct >= 100
        : singleMode === 'backfill'
        ? e.has_backfill && e.backfill_pct >= 90
        : (e.has_nilai || e.has_backfill) &&
          (!e.has_nilai || e.nilai_pct >= 100) &&
          (!e.has_backfill || e.backfill_pct >= 90);

    return {
      ...e,
      active_pct,
      fair_score,
      is_complete,
      rank: idx + 1,
    };
  });

  return {
    rankedList,
    topList: rankedList.slice(0, topCount),
    totalCandidates: rankedList.length,
    completeCount: rankedList.filter((e) => e.is_complete).length,
  };
}

function appendBlockSection(
  lines: string[],
  options: {
    blockTitle: string;
    blockMode: KlasemenSingleMode;
    block: KlasemenBlockData;
    topCount: number;
    prevRows?: KlasemenRankSnapshotRow[];
  }
) {
  const { blockTitle, blockMode, block, topCount, prevRows } = options;
  const prevRankMap = new Map<string, { rank: number; is_complete: boolean }>();
  const hasPrev = Boolean(prevRows && prevRows.length > 0);
  if (prevRows) {
    for (const r of prevRows) {
      prevRankMap.set(r.guru_id, { rank: r.rank, is_complete: r.is_complete });
    }
  }

  const prevLeader = hasPrev ? prevRows?.find((r) => r.rank === 1) : undefined;
  const currentLeader = block.topList[0];
  const isNewLeader = Boolean(
    hasPrev && currentLeader && prevLeader && currentLeader.guru_id !== prevLeader.guru_id
  );
  const newlyEntered = hasPrev
    ? block.topList.filter((e) => {
        const prev = prevRankMap.get(e.guru_id);
        return !prev || prev.rank > topCount;
      })
    : [];
  const newlyCompleted = hasPrev
    ? block.topList.filter((e) => {
        if (!e.is_complete) return false;
        const prev = prevRankMap.get(e.guru_id);
        return !prev || !prev.is_complete;
      })
    : [];

  lines.push('');
  lines.push(blockTitle);

  if (block.topList.length === 0) {
    lines.push('_Belum ada data klasemen aktif untuk kategori ini._');
    return;
  }

  if (isNewLeader && currentLeader) {
    lines.push(
      `👑 *Pemuncak Baru:* Selamat *${formatTwoWordsName(currentLeader.nama_guru)}* memimpin #1 (*${currentLeader.fair_score} pts* • ${currentLeader.active_pct}%)!`
    );
  }
  if (newlyEntered.length > 0) {
    lines.push(
      `🆕 *Masuk Top ${topCount}:* ${newlyEntered
        .slice(0, 3)
        .map((e) => `*${formatTwoWordsName(e.nama_guru)}* (#${e.rank})`)
        .join(', ')}`
    );
  }
  if (newlyCompleted.length > 0) {
    lines.push(
      `✅ *Baru Tuntas:* ${newlyCompleted
        .slice(0, 3)
        .map((e) => `*${formatTwoWordsName(e.nama_guru)}*`)
        .join(', ')}`
    );
  }

  lines.push(`--------------------------------------`);
  for (const entry of block.topList) {
    const medal =
      entry.rank === 1
        ? '🥇'
        : entry.rank === 2
        ? '🥈'
        : entry.rank === 3
        ? '🥉'
        : `*#${entry.rank}*`;

    let deltaBadge = '';
    if (hasPrev) {
      const prev = prevRankMap.get(entry.guru_id);
      if (!prev || prev.rank > topCount) {
        deltaBadge = ' 🆕';
      } else if (prev.rank > entry.rank) {
        deltaBadge = ` 🔺+${prev.rank - entry.rank}`;
      } else if (prev.rank < entry.rank) {
        deltaBadge = ` 🔻-${entry.rank - prev.rank}`;
      } else {
        deltaBadge = ' ➖';
      }
    }

    const shortName = formatTwoWordsName(entry.nama_guru) || entry.nama_guru;
    const checkMark = entry.is_complete ? ' ✓' : '';
    let compactDetail = '';

    if (blockMode === 'nilai') {
      compactDetail = `${entry.active_pct}% • ${entry.nilai_tuntas_rombel}/${entry.nilai_total_rombel} kls${checkMark}`;
    } else if (blockMode === 'backfill') {
      compactDetail = `${entry.active_pct}% • ${entry.backfill_filled}/${entry.backfill_expected} sesi${checkMark}`;
    } else {
      const combinedParts: string[] = [];
      if (entry.has_nilai) combinedParts.push(`N:${entry.nilai_pct}%`);
      if (entry.has_backfill) combinedParts.push(`B:${entry.backfill_pct}%`);
      compactDetail = `${combinedParts.join(' ')}${checkMark}`;
    }

    lines.push(
      `${medal} *${shortName}* — *${entry.fair_score} pts* (${compactDetail})${deltaBadge}`
    );
  }
  lines.push(
    `📌 _Tuntas: *${block.completeCount} dari ${block.totalCandidates}* pendidik aktif._`
  );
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

    const map = new Map<string, MergedTeacherAcc>();

    for (const g of nilaiTeachers) {
      if (!g?.guru_id) continue;
      map.set(g.guru_id, {
        guru_id: g.guru_id,
        nama_guru: g.nama_guru || 'Guru',
        has_nilai: Number(g.total_tugas || 0) > 0,
        nilai_pct: Number(g.percentage || 0),
        nilai_fair_score: 0,
        nilai_tuntas_rombel: Number(g.tuntas_tugas || 0),
        nilai_total_rombel: Number(g.total_tugas || 0),
        nilai_siswa_terisi: Number(g.siswa_terisi || 0),
        nilai_total_siswa: Number(g.total_siswa || 0),
        has_backfill: false,
        backfill_pct: 0,
        backfill_fair_score: 0,
        backfill_filled: 0,
        backfill_expected: 0,
        backfill_last_filled_at: null,
        combined_pct: Number(g.percentage || 0),
        combined_fair_score: 0,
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
          nilai_fair_score: 0,
          nilai_tuntas_rombel: 0,
          nilai_total_rombel: 0,
          nilai_siswa_terisi: 0,
          nilai_total_siswa: 0,
          has_backfill: true,
          backfill_pct: backfillPct,
          backfill_fair_score: 0,
          backfill_filled: Number(b.filled_sessions || 0),
          backfill_expected: expected,
          backfill_last_filled_at: b.last_filled_at || null,
          combined_pct: backfillPct,
          combined_fair_score: 0,
        });
      }
    }

    const mergedEntries = Array.from(map.values());

    // Confidence-Adjusted / Weighted Effort Score (Skor Adil Berbobot Beban)
    const nilaiPriorM = Math.max(
      36,
      Math.round(
        computePositiveMedian(
          mergedEntries
            .filter((e) => e.has_nilai && e.nilai_total_siswa > 0)
            .map((e) => e.nilai_total_siswa)
        )
      )
    );
    const backfillPriorM = Math.max(
      12,
      Math.round(
        computePositiveMedian(
          mergedEntries
            .filter((e) => e.has_backfill && e.backfill_expected > 0)
            .map((e) => e.backfill_expected)
        )
      )
    );

    for (const entry of mergedEntries) {
      entry.nilai_fair_score =
        entry.has_nilai && entry.nilai_total_siswa > 0
          ? Number(
              ((entry.nilai_siswa_terisi / (entry.nilai_total_siswa + nilaiPriorM)) * 100).toFixed(1)
            )
          : 0;
      entry.backfill_fair_score =
        entry.has_backfill && entry.backfill_expected > 0
          ? Number(
              ((entry.backfill_filled / (entry.backfill_expected + backfillPriorM)) * 100).toFixed(1)
            )
          : 0;
      entry.combined_fair_score =
        entry.has_nilai && entry.has_backfill
          ? Number(((entry.nilai_fair_score + entry.backfill_fair_score) / 2).toFixed(1))
          : entry.has_nilai
          ? entry.nilai_fair_score
          : entry.backfill_fair_score;
    }
    const metaFields = {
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

    if (options.mode === 'split') {
      const nilaiBlock = rankEntriesBySingleMode(mergedEntries, 'nilai', options.topCount);
      const backfillBlock = rankEntriesBySingleMode(mergedEntries, 'backfill', options.topCount);
      const combinedFallback = rankEntriesBySingleMode(mergedEntries, 'combined', options.topCount);
      const topList =
        nilaiBlock.topList.length > 0 ? nilaiBlock.topList : backfillBlock.topList;

      return {
        rankedList: combinedFallback.rankedList,
        topList,
        totalCandidates: mergedEntries.filter((e) => e.has_nilai || e.has_backfill).length,
        completeCount: combinedFallback.completeCount,
        nilaiBlock,
        backfillBlock,
        ...metaFields,
      };
    }

    const singleBlock = rankEntriesBySingleMode(mergedEntries, options.mode, options.topCount);
    return {
      rankedList: singleBlock.rankedList,
      topList: singleBlock.topList,
      totalCandidates: singleBlock.totalCandidates,
      completeCount: singleBlock.completeCount,
      ...metaFields,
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
    const lines: string[] = [];

    if (config.mode === 'split' && data.nilaiBlock && data.backfillBlock) {
      lines.push(`🏆 *KLASEMEN PENDIDIK — TOP ${config.topCount} (2 KATEGORI)*`);
      if (tenantName) {
        lines.push(`🏫 *${tenantName}*`);
      }
      lines.push(`📅 ${formatReadableTime(timezone, tzLabel)}`);
      if (data.tahunPelajaran !== '-' || data.semester !== '-') {
        lines.push(`🎓 Periode: ${data.tahunPelajaran} • ${data.semester}`);
      }

      if (config.customOpening) {
        lines.push('');
        lines.push(config.customOpening);
      }

      lines.push('');
      lines.push(`🎉 *Apresiasi & Ucapan Selamat*`);
      lines.push(
        `Selamat kepada para pendidik yang menempati jajaran *Top ${config.topCount}* pada kategori *Input Nilai* dan *Input Backfill KBM*!`
      );

      appendBlockSection(lines, {
        blockTitle: `📘 *BLOK 1 — KLASEMEN INPUT NILAI (TOP ${config.topCount})*`,
        blockMode: 'nilai',
        block: data.nilaiBlock,
        topCount: config.topCount,
        prevRows: prevSnapshot?.nilaiRankings,
      });

      appendBlockSection(lines, {
        blockTitle: `📗 *BLOK 2 — KLASEMEN INPUT BACKFILL KBM (TOP ${config.topCount})*`,
        blockMode: 'backfill',
        block: data.backfillBlock,
        topCount: config.topCount,
        prevRows: prevSnapshot?.backfillRankings,
      });

      lines.push('');
      lines.push(`--------------------------------------`);
      if (config.excludePklNonKbm) {
        if (data.excludedKelasCount > 0 || data.excludedPeriodNames.length > 0) {
          lines.push(
            `_⚖️ Peringkat memakai Skor Berbobot Beban (progres × volume) & mengecualikan ${data.excludedKelasCount} kelas PKL/Non-KBM._`
          );
        } else {
          lines.push(
            `_⚖️ Peringkat memakai Skor Berbobot Beban (progres × volume) & mengecualikan kelas PKL/Non-KBM._`
          );
        }
      } else {
        lines.push(`_⚖️ Peringkat dihitung berdasarkan Skor Berbobot Beban (progres × volume)._`);
      }
      lines.push(`_Terus semangat melengkapi pengisian nilai & backfill KBM tepat waktu!_`);
      return lines.join('\n');
    }

    const singleMode: KlasemenSingleMode =
      config.mode === 'nilai' || config.mode === 'backfill' ? config.mode : 'combined';
    const singleBlock: KlasemenBlockData = {
      rankedList: data.rankedList,
      topList: data.topList,
      totalCandidates: data.totalCandidates,
      completeCount: data.completeCount,
    };

    lines.push(`🏆 *KLASEMEN PROGRES PENDIDIK — TOP ${data.topList.length}*`);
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
    const currentLeader = data.topList[0];
    if (currentLeader) {
      lines.push(
        `Selamat kepada *${data.topList.length} Pendidik Terbaik* (dipimpin *${formatTwoWordsName(currentLeader.nama_guru)}* — *${currentLeader.fair_score} pts* • ${currentLeader.active_pct}%) atas dedikasi & ketepatan pengisian administrasi pembelajaran.`
      );
    }

    const prevRows =
      prevSnapshot && prevSnapshot.mode === config.mode ? prevSnapshot.rankings : undefined;

    appendBlockSection(lines, {
      blockTitle: `📋 *DAFTAR PERINGKAT TOP ${data.topList.length}*`,
      blockMode: singleMode,
      block: singleBlock,
      topCount: config.topCount,
      prevRows,
    });

    lines.push(`--------------------------------------`);
    if (config.excludePklNonKbm) {
      if (data.excludedKelasCount > 0 || data.excludedPeriodNames.length > 0) {
        lines.push(
          `_⚖️ Peringkat memakai Skor Berbobot Beban (progres × volume) & mengecualikan ${data.excludedKelasCount} kelas PKL/Non-KBM._`
        );
      } else {
        lines.push(
          `_⚖️ Peringkat memakai Skor Berbobot Beban (progres × volume) & mengecualikan kelas PKL/Non-KBM._`
        );
      }
    } else {
      lines.push(`_⚖️ Peringkat dihitung berdasarkan Skor Berbobot Beban (progres × volume)._`);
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

    const hasAnyEntries =
      effective.mode === 'split'
        ? Boolean((data.nilaiBlock?.topList.length || 0) > 0 || (data.backfillBlock?.topList.length || 0) > 0)
        : data.topList.length > 0;

    const tzLabel = TZ_LABEL[tenantTz] || 'WIB';
    const message = hasAnyEntries
      ? this.buildMessage(tenant?.name || '', effective, data, prevSnapshot, tenantTz, tzLabel)
      : 'Belum ada data klasemen pendidik yang memenuhi kriteria.';

    const signature = buildLeaderboardSignature(effective.mode, data);
    const hasChanges = !prevSnapshot || prevSnapshot.signature !== signature;

    return {
      config: effective,
      previewText: message,
      hasChanges,
      totalCandidates: data.totalCandidates,
      topCount: effective.topCount,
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

    const hasAnyEntries =
      config.mode === 'split'
        ? Boolean((data.nilaiBlock?.topList.length || 0) > 0 || (data.backfillBlock?.topList.length || 0) > 0)
        : data.topList.length > 0;

    if (!hasAnyEntries) {
      return {
        sent: false,
        skipped: true,
        reason: 'EMPTY_LEADERBOARD',
        message: 'Tidak ada data klasemen pendidik aktif untuk dikirim saat ini.',
      };
    }

    const signature = buildLeaderboardSignature(config.mode, data);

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
      rankings: toSnapshotRows(data.rankedList),
      ...(data.nilaiBlock ? { nilaiRankings: toSnapshotRows(data.nilaiBlock.rankedList) } : {}),
      ...(data.backfillBlock ? { backfillRankings: toSnapshotRows(data.backfillBlock.rankedList) } : {}),
    };

    await this.saveSnapshot(tenantId, snapshot);

    return {
      sent: true,
      skipped: false,
      message: `Ucapan & klasemen (${MODE_LABELS[config.mode]}) berhasil dikirim ke grup ${config.groupSubject || config.groupJid}.`,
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
