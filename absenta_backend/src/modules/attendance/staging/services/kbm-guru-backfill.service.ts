import { randomUUID } from 'crypto';
import { prisma } from '@/utils/prisma';
import { AttendanceStagingService } from './attendance-staging.service';
import { resolveKbmOperationalFilterRange } from '@/modules/attendance/helpers/kbm-operational-period.helper';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { cacheService } from '@/utils/cache.service';
import { activityLogService } from '@/modules/activity/services/activity-log.service';
import type { Hari } from '@prisma/client';

const JS_DAY_TO_HARI: Hari[] = [
  'MINGGU',
  'SENIN',
  'SELASA',
  'RABU',
  'KAMIS',
  'JUMAT',
  'SABTU',
];

const PLACEHOLDER_GURU_STATUSES = new Set([
  'BELUM HADIR',
  'BELUM_HADIR',
  'BELUM_ABSEN',
  'PENDING',
  '',
]);

const NON_HADIR_GURU_STATUSES = new Set(['SAKIT', 'IZIN', 'ALPA', 'DISPEN']);

export interface KbmGuruOption {
  guru_id: string;
  nama_guru: string;
  nip: string | null;
  total_slot_per_minggu: number;
  hari_list: Hari[];
}

export interface KbmGuruExistingException {
  guru_id: string;
  kelas_id?: string;
  mapel_id?: string;
  status: 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN';
}

export interface KbmGuruSessionItem {
  kelas_id: string;
  kelas_nama: string;
  mapel_id: string;
  mapel_nama: string;
  jam_mulai: string;
  jam_selesai: string;
  jp: number;
  existing_status?: string | null;
}

export interface KbmGuruDateCandidate {
  tanggal: string; // YYYY-MM-DD
  hari: Hari;
  total_scheduled_teachers: number;
  total_scheduled_sessions: number;
  total_scheduled_jp: number;
  existing_absen_guru_count: number;
  fully_filled: boolean;
  scheduled_guru_ids: string[];
  guru_session_counts: Record<string, { sessions: number; jp: number }>;
  guru_sessions: Record<string, KbmGuruSessionItem[]>;
  existing_exceptions?: KbmGuruExistingException[];
}

export interface KbmGuruBackfillException {
  tanggal: string; // YYYY-MM-DD
  guru_id: string;
  kelas_id?: string; // Opsional: jika diisi bersama mapel_id -> pengecualian parsial khusus 1 sesi
  mapel_id?: string;
  status: 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN';
  catatan?: string;
}

export interface KbmGuruBackfillPayload {
  dates: string[];
  guru_ids?: string[]; // Opsional: batasi hanya guru tertentu; kosong = semua guru terjadwal
  exceptions: KbmGuruBackfillException[];
  skip_existing?: boolean;
  overwrite_dates?: string[]; // Tanggal eksisting yang dipilih eksplisit untuk koreksi in-place
}

interface DailyTeacherSessionBlock {
  guru_id: string;
  kelas_id: string;
  kelas_nama: string;
  mapel_id: string;
  mapel_nama: string;
  jadwal_kbm_id: string;
  jam_mulai: string;
  jam_selesai: string;
  slot_count: number;
}

function assertKurikulumOrAdmin(user: any): void {
  const allowed = new Set([
    'ADMIN',
    'SUPERADMIN',
    'KURIKULUM',
    'WAKAKUR',
    'WAKA_KURIKULUM',
    'STAF_KURIKULUM',
    'KEPSEK',
    'KEPALA_SEKOLAH',
  ]);

  const rawRole =
    user?.roleName ||
    user?.Role?.name ||
    (typeof user?.role === 'string' ? user.role : user?.role?.name) ||
    '';
  const primaryRole = String(rawRole).trim().toUpperCase();
  if (allowed.has(primaryRole)) return;

  // Cek structural positions dari organizationalScope (misal Guru dengan jabatan Kurikulum / Kepsek)
  const positions: any[] = Array.isArray(user?.organizationalScope?.positions)
    ? user.organizationalScope.positions
    : Array.isArray(user?.positions)
      ? user.positions
      : [];
  const hasAllowedPosition = positions.some((p: any) => {
    const code = String(p?.code || p?.name || p || '').trim().toUpperCase();
    return allowed.has(code) || code.includes('KURIKULUM') || code.includes('KEPALA_SEKOLAH');
  });
  if (hasAllowedPosition) return;

  // Cek additional roles / capabilities bila tersedia
  const extraRoles: any[] = Array.isArray(user?.roles)
    ? user.roles
    : Array.isArray(user?.additional_roles)
      ? user.additional_roles
      : [];
  if (extraRoles.some((r: any) => allowed.has(String(r?.name || r || '').trim().toUpperCase()))) {
    return;
  }

  const caps: string[] = Array.isArray(user?.capabilities) ? user.capabilities : [];
  if (caps.some((c) => c.startsWith('curriculum.') || c === 'organization.scope.tenant_wide')) {
    return;
  }

  const err: any = new Error('Akses ditolak: Hanya Kurikulum atau Admin yang berhak melakukan Backfill Kehadiran Guru KBM.');
  err.statusCode = 403;
  throw err;
}

function parseTimeOnDateWib(dateStr: string, hhmm: string): Date {
  const [h, m] = String(hhmm || '07:30')
    .split(':')
    .map((v) => Number(v) || 0);
  const hh = String(Math.min(23, Math.max(0, h))).padStart(2, '0');
  const mm = String(Math.min(59, Math.max(0, m))).padStart(2, '0');
  return new Date(`${dateStr}T${hh}:${mm}:00+07:00`);
}

function toWibDateStr(d: Date): string {
  return new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function buildDailyTeacherBlocks(jadwals: any[]): {
  teachers: KbmGuruOption[];
  blocksByDay: Map<Hari, DailyTeacherSessionBlock[]>;
} {
  const teacherMap = new Map<string, KbmGuruOption>();
  // Group per (hari :: guru_id :: kelas_id :: mapel_id) -> 1 blok sesi gabungan + slot_count (JP)
  const blockMap = new Map<string, { hari: Hari; block: DailyTeacherSessionBlock }>();

  for (const j of jadwals) {
    const effectiveGuruId = j.guru_pelaksana_id || j.guru_id;
    const effectiveGuru = j.GuruPelaksana || j.Guru;
    if (!effectiveGuruId || !j.kelas_id || !j.mapel_id) continue;

    let tOpt = teacherMap.get(effectiveGuruId);
    if (!tOpt) {
      tOpt = {
        guru_id: effectiveGuruId,
        nama_guru: effectiveGuru?.nama_guru || 'Guru',
        nip: effectiveGuru?.nip || null,
        total_slot_per_minggu: 0,
        hari_list: [],
      };
      teacherMap.set(effectiveGuruId, tOpt);
    }
    tOpt.total_slot_per_minggu += 1;
    if (!tOpt.hari_list.includes(j.hari)) {
      tOpt.hari_list.push(j.hari);
    }

    const blockKey = `${j.hari}::${effectiveGuruId}::${j.kelas_id}::${j.mapel_id}`;
    const existing = blockMap.get(blockKey);
    if (!existing) {
      blockMap.set(blockKey, {
        hari: j.hari,
        block: {
          guru_id: effectiveGuruId,
          kelas_id: j.kelas_id,
          kelas_nama: j.Kelas?.nama_kelas || 'Kelas',
          mapel_id: j.mapel_id,
          mapel_nama: j.Mapel?.nama_mapel || 'Mapel',
          jadwal_kbm_id: j.id,
          jam_mulai: j.jam_mulai || '07:30',
          jam_selesai: j.jam_selesai || '09:00',
          slot_count: 1,
        },
      });
    } else {
      existing.block.slot_count += 1;
      if (j.jam_mulai && j.jam_mulai < existing.block.jam_mulai) {
        existing.block.jam_mulai = j.jam_mulai;
      }
      if (j.jam_selesai && j.jam_selesai > existing.block.jam_selesai) {
        existing.block.jam_selesai = j.jam_selesai;
      }
    }
  }

  const blocksByDay = new Map<Hari, DailyTeacherSessionBlock[]>();
  for (const { hari, block } of blockMap.values()) {
    const list = blocksByDay.get(hari) || [];
    list.push(block);
    blocksByDay.set(hari, list);
  }

  const teachers = Array.from(teacherMap.values()).sort((a, b) =>
    a.nama_guru.localeCompare(b.nama_guru, 'id')
  );

  return { teachers, blocksByDay };
}

export class KbmGuruBackfillService {
  // Concurrency write-serialization lock per tenant untuk mencegah double-submit / race condition
  private static commitWriteLocks = new Map<string, Promise<unknown>>();

  private static async withCommitLock<T>(lockKey: string, task: () => Promise<T>): Promise<T> {
    const prev = this.commitWriteLocks.get(lockKey) || Promise.resolve();
    const next = prev.then(task, task);
    const tail = next.then(
      () => undefined,
      () => undefined
    );
    this.commitWriteLocks.set(lockKey, tail);
    try {
      return await next;
    } finally {
      if (this.commitWriteLocks.get(lockKey) === tail) {
        this.commitWriteLocks.delete(lockKey);
      }
    }
  }

  /**
   * Ambil daftar guru terjadwal KBM + tanggal efektif mengajar dalam rentang [start_date, end_date].
   * Optimasi: 1x range fetch PeriodeOperasionalKbm (zero N+1 query per hari) + preload existing_exceptions.
   */
  static async getScheduledDates(
    tenantId: string,
    user: any,
    params: { start_date: string; end_date: string; guru_id?: string }
  ): Promise<{
    tahun_pelajaran: { id: string; tahun: string } | null;
    semester: { id: string; nama_semester: string } | null;
    teachers: KbmGuruOption[];
    dates: KbmGuruDateCandidate[];
    skipped_holidays: number;
    skipped_operational: number;
  }> {
    assertKurikulumOrAdmin(user);

    const { start_date, end_date, guru_id } = params;
    const cleanStart = String(start_date || '').slice(0, 10);
    const cleanEnd = String(end_date || '').slice(0, 10);
    const startUtc = new Date(`${cleanStart}T00:00:00.000Z`);
    const endUtc = new Date(`${cleanEnd}T00:00:00.000Z`);
    if (Number.isNaN(startUtc.getTime()) || Number.isNaN(endUtc.getTime()) || startUtc > endUtc) {
      throw new Error('Rentang tanggal tidak valid.');
    }

    const diffDays = Math.floor((endUtc.getTime() - startUtc.getTime()) / 86400000);
    if (diffDays > 210) {
      throw new Error('Rentang tanggal maksimal 210 hari (1 semester).');
    }

    const [activeTp, activeSem] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun: true },
      }),
      prisma.semester.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, nama_semester: true },
      }),
    ]);

    if (!activeTp || !activeSem) {
      return {
        tahun_pelajaran: activeTp,
        semester: activeSem,
        teachers: [],
        dates: [],
        skipped_holidays: 0,
        skipped_operational: 0,
      };
    }

    const jadwalWhere: any = {
      tenant_id: tenantId,
      tahun_pelajaran_id: activeTp.id,
      semester_id: activeSem.id,
      jenis_kegiatan: 'KBM',
      mapel_id: { not: null },
    };
    if (guru_id) {
      jadwalWhere.OR = [{ guru_id }, { guru_pelaksana_id: guru_id }];
    }

    const jadwals = await prisma.jadwalKBM.findMany({
      where: jadwalWhere,
      include: {
        Guru: { select: { id: true, nama_guru: true, nip: true } },
        GuruPelaksana: { select: { id: true, nama_guru: true, nip: true } },
        Kelas: { select: { id: true, nama_kelas: true } },
        Mapel: { select: { id: true, nama_mapel: true } },
      },
      orderBy: [{ slot_index: 'asc' }],
    });

    const { teachers, blocksByDay } = buildDailyTeacherBlocks(jadwals);

    if (teachers.length === 0) {
      return {
        tahun_pelajaran: activeTp,
        semester: activeSem,
        teachers: [],
        dates: [],
        skipped_holidays: 0,
        skipped_operational: 0,
      };
    }

    const endInclusive = new Date(`${cleanEnd}T23:59:59.999Z`);
    // Parallel 1x fetch: existing AbsenGuru, libur kalender, & range PeriodeOperasionalKbm
    const [existingAbsenGuru, holidayList, opRangeFilter] = await Promise.all([
      prisma.absenGuru.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: activeTp.id,
          semester_id: activeSem.id,
          ...(guru_id ? { guru_id } : {}),
          SesiAbsensi: {
            jenis_kegiatan: 'KBM',
            tanggal: { gte: startUtc, lte: endInclusive },
          },
        },
        select: {
          guru_id: true,
          status: true,
          SesiAbsensi: { select: { tanggal: true, kelas_id: true, mapel_id: true } },
        },
      }),
      (prisma as any).kalenderPendidikan
        ? (prisma as any).kalenderPendidikan
            .findMany({
              where: {
                tenant_id: tenantId,
                is_libur: true,
                tanggal_mulai: { lte: endInclusive },
                tanggal_selesai: { gte: startUtc },
              },
              select: { tanggal_mulai: true, tanggal_selesai: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      resolveKbmOperationalFilterRange(tenantId, cleanStart, cleanEnd),
    ]);

    const existingStatusBySessionKey = new Map<string, string>();
    const existingExceptionsByDate = new Map<string, Map<string, KbmGuruExistingException>>();

    for (const ag of existingAbsenGuru) {
      const sesiTgl = ag.SesiAbsensi?.tanggal;
      if (!sesiTgl) continue;
      const statusNorm = String(ag.status || '').trim().toUpperCase();
      if (PLACEHOLDER_GURU_STATUSES.has(statusNorm)) continue;

      const wibDate = toWibDateStr(sesiTgl);
      const kelasIdVal = ag.SesiAbsensi.kelas_id || '';
      const mapelIdVal = ag.SesiAbsensi.mapel_id || '';
      const sessionKey = `${wibDate}::${ag.guru_id}::${kelasIdVal}::${mapelIdVal}`;
      existingStatusBySessionKey.set(sessionKey, statusNorm);

      if (NON_HADIR_GURU_STATUSES.has(statusNorm)) {
        let mapForDate = existingExceptionsByDate.get(wibDate);
        if (!mapForDate) {
          mapForDate = new Map();
          existingExceptionsByDate.set(wibDate, mapForDate);
        }
        mapForDate.set(`${ag.guru_id}::${kelasIdVal}::${mapelIdVal}`, {
          guru_id: ag.guru_id,
          kelas_id: kelasIdVal || undefined,
          mapel_id: mapelIdVal || undefined,
          status: statusNorm as 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN',
        });
      }
    }

    const isHolidayDate = (dateStr: string): boolean => {
      const dMs = new Date(`${dateStr}T00:00:00.000Z`).getTime();
      for (const h of holidayList || []) {
        const sMs = new Date(new Date(h.tanggal_mulai).toISOString().slice(0, 10) + 'T00:00:00.000Z').getTime();
        const eMs = new Date(new Date(h.tanggal_selesai || h.tanggal_mulai).toISOString().slice(0, 10) + 'T00:00:00.000Z').getTime();
        if (dMs >= sMs && dMs <= eMs) return true;
      }
      return false;
    };

    const dates: KbmGuruDateCandidate[] = [];
    let skippedHolidays = 0;
    let skippedOperational = 0;

    for (let cursor = new Date(startUtc); cursor <= endUtc; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const dateStr = cursor.toISOString().slice(0, 10);
      const hari = JS_DAY_TO_HARI[cursor.getUTCDay()];
      const dayBlocks = blocksByDay.get(hari);
      if (!dayBlocks || dayBlocks.length === 0) continue;

      if (isHolidayDate(dateStr)) {
        skippedHolidays += 1;
        continue;
      }

      const activeBlocks = dayBlocks.filter(
        (b) => !opRangeFilter.checkScheduleOnDate(dateStr, { kelas_id: b.kelas_id, mapel_id: b.mapel_id }).suspended
      );
      if (activeBlocks.length === 0) {
        skippedOperational += 1;
        continue;
      }

      const guruSessionCounts: Record<string, { sessions: number; jp: number }> = {};
      const guruSessions: Record<string, KbmGuruSessionItem[]> = {};
      let totalJp = 0;
      let existingCount = 0;

      for (const b of activeBlocks) {
        totalJp += b.slot_count;
        if (!guruSessionCounts[b.guru_id]) {
          guruSessionCounts[b.guru_id] = { sessions: 0, jp: 0 };
        }
        guruSessionCounts[b.guru_id].sessions += 1;
        guruSessionCounts[b.guru_id].jp += b.slot_count;

        const exKey = `${dateStr}::${b.guru_id}::${b.kelas_id}::${b.mapel_id}`;
        const existingStatus = existingStatusBySessionKey.get(exKey) || null;
        if (existingStatus) {
          existingCount += 1;
        }

        if (!guruSessions[b.guru_id]) {
          guruSessions[b.guru_id] = [];
        }
        guruSessions[b.guru_id].push({
          kelas_id: b.kelas_id,
          kelas_nama: b.kelas_nama,
          mapel_id: b.mapel_id,
          mapel_nama: b.mapel_nama,
          jam_mulai: b.jam_mulai,
          jam_selesai: b.jam_selesai,
          jp: b.slot_count,
          existing_status: existingStatus,
        });
      }

      // Urutkan sesi tiap guru berdasarkan jam_mulai
      for (const gId of Object.keys(guruSessions)) {
        guruSessions[gId].sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai));
      }

      const scheduledGuruIds = Object.keys(guruSessionCounts);
      const exMapForDate = existingExceptionsByDate.get(dateStr);
      const existingExceptions: KbmGuruExistingException[] = exMapForDate
        ? Array.from(exMapForDate.values()).filter((ex) => Boolean(guruSessionCounts[ex.guru_id]))
        : [];

      dates.push({
        tanggal: dateStr,
        hari,
        total_scheduled_teachers: scheduledGuruIds.length,
        total_scheduled_sessions: activeBlocks.length,
        total_scheduled_jp: totalJp,
        existing_absen_guru_count: existingCount,
        fully_filled: existingCount >= activeBlocks.length,
        scheduled_guru_ids: scheduledGuruIds,
        guru_session_counts: guruSessionCounts,
        guru_sessions: guruSessions,
        existing_exceptions: existingExceptions,
      });
    }

    return {
      tahun_pelajaran: activeTp,
      semester: activeSem,
      teachers,
      dates,
      skipped_holidays: skippedHolidays,
      skipped_operational: skippedOperational,
    };
  }

  /**
   * Commit Backfill Kehadiran Guru KBM (Metode Pengecualian Non-Hadir S/I/A/D -> selainnya otomatis HADIR).
   * - Idempoten & Concurrency-Safe via withCommitLock per tenant + skipDuplicates.
   * - Optimasi Bulk Read & Bulk Write (1x prefetch SesiAbsensi + AbsenGuru + range PeriodeOperasionalKbm,
   *   lalu chunked createMany & chunked $transaction).
   * - Mendukung koreksi in-place pada tanggal yang tercantum di `overwrite_dates` (atau saat `skip_existing: false`).
   */
  static async commitGuruBackfill(
    tenantId: string,
    user: any,
    payload: KbmGuruBackfillPayload
  ) {
    assertKurikulumOrAdmin(user);

    // 1. Wajib lolos Toggle Guard Admin
    await AttendanceStagingService.assertGuardEnabled(tenantId);

    const { dates, guru_ids, exceptions = [], skip_existing = true, overwrite_dates = [] } = payload;
    if (!Array.isArray(dates) || dates.length === 0) {
      throw new Error('Minimal 1 tanggal KBM wajib dipilih.');
    }

    const uniqueDates = Array.from(
      new Set(dates.map((d) => String(d).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
    ).sort();

    if (uniqueDates.length === 0) {
      throw new Error('Minimal 1 tanggal KBM valid wajib dipilih.');
    }

    const overwriteDateSet = new Set(
      (overwrite_dates || []).map((d) => String(d).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    );

    return this.withCommitLock(`guru-backfill:${tenantId}`, async () => {
      const [activeTp, activeSem] = await Promise.all([
        prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
        prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
      ]);

      if (!activeTp || !activeSem) {
        throw new Error('Tahun pelajaran atau semester aktif tidak ditemukan.');
      }

      const guruFilterSet = Array.isArray(guru_ids) && guru_ids.length > 0 ? new Set(guru_ids) : null;

      const minDate = uniqueDates[0];
      const maxDate = uniqueDates[uniqueDates.length - 1];
      const rangeStart = new Date(`${minDate}T00:00:00+07:00`);
      const rangeEnd = new Date(`${maxDate}T23:59:59+07:00`);

      // Parallel 1x bulk prefetch: JadwalKBM, range PeriodeOperasionalKbm, & SesiAbsensi+AbsenGuru eksisting
      const [jadwals, opRangeFilter, existingSessions] = await Promise.all([
        prisma.jadwalKBM.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: activeTp.id,
            semester_id: activeSem.id,
            jenis_kegiatan: 'KBM',
            mapel_id: { not: null },
          },
          include: {
            Guru: { select: { id: true, nama_guru: true, nip: true } },
            GuruPelaksana: { select: { id: true, nama_guru: true, nip: true } },
          },
          orderBy: [{ slot_index: 'asc' }],
        }),
        resolveKbmOperationalFilterRange(tenantId, minDate, maxDate),
        prisma.sesiAbsensi.findMany({
          where: {
            tenant_id: tenantId,
            jenis_kegiatan: 'KBM',
            tanggal: { gte: rangeStart, lte: rangeEnd },
          },
          select: {
            id: true,
            kelas_id: true,
            mapel_id: true,
            tanggal: true,
            slot_kbm: true,
            AbsenGuru: {
              select: { id: true, guru_id: true, status: true },
            },
          },
        }),
      ]);

      const { blocksByDay } = buildDailyTeacherBlocks(jadwals);

      // Index SesiAbsensi eksisting per (wibDate::kelas_id::mapel_id)
      const existingSesiMap = new Map<
        string,
        {
          id: string;
          slot_kbm: number | null;
          absenByGuru: Map<string, { id: string; status: string }>;
        }
      >();

      for (const sesi of existingSessions) {
        if (!sesi.tanggal || !sesi.kelas_id) continue;
        const wibDate = toWibDateStr(sesi.tanggal);
        const key = `${wibDate}::${sesi.kelas_id}::${sesi.mapel_id || ''}`;
        if (!existingSesiMap.has(key)) {
          const absenByGuru = new Map<string, { id: string; status: string }>();
          for (const ag of sesi.AbsenGuru || []) {
            absenByGuru.set(ag.guru_id, { id: ag.id, status: ag.status });
          }
          existingSesiMap.set(key, {
            id: sesi.id,
            slot_kbm: sesi.slot_kbm ?? null,
            absenByGuru,
          });
        }
      }

      // Index pengecualian non-hadir: mendukung parsial per sesi (tanggal::guru::kelas::mapel) maupun full-day (tanggal::guru)
      const sessionExceptionMap = new Map<string, { status: string; catatan?: string }>();
      const dayExceptionMap = new Map<string, { status: string; catatan?: string }>();
      for (const ex of exceptions) {
        const cleanTgl = String(ex.tanggal || '').slice(0, 10);
        const cleanStatus = String(ex.status || '').toUpperCase();
        if (!cleanTgl || !ex.guru_id || !NON_HADIR_GURU_STATUSES.has(cleanStatus)) continue;
        if (ex.kelas_id && ex.mapel_id) {
          sessionExceptionMap.set(`${cleanTgl}::${ex.guru_id}::${ex.kelas_id}::${ex.mapel_id}`, {
            status: cleanStatus,
            catatan: ex.catatan,
          });
        } else {
          dayExceptionMap.set(`${cleanTgl}::${ex.guru_id}`, {
            status: cleanStatus,
            catatan: ex.catatan,
          });
        }
      }

      let createdSessions = 0;
      let reconciledSessions = 0;
      let createdAbsenGuru = 0;
      let updatedAbsenGuru = 0;
      let skippedExisting = 0;
      let totalHadir = 0;
      let totalExceptions = 0;
      let totalJpRecorded = 0;

      const newSesiRows: any[] = [];
      const newAbsenGuruRows: any[] = [];
      const sesiUpdateOps: Array<{ id: string; data: any }> = [];
      const absenGuruUpdateOps: Array<{ id: string; data: any }> = [];

      for (const dateStr of uniqueDates) {
        const hari = JS_DAY_TO_HARI[new Date(`${dateStr}T00:00:00.000Z`).getUTCDay()];
        const dayBlocks = blocksByDay.get(hari) || [];
        if (dayBlocks.length === 0) continue;

        const allowOverwriteThisDate = !skip_existing || overwriteDateSet.has(dateStr);

        for (const block of dayBlocks) {
          if (guruFilterSet && !guruFilterSet.has(block.guru_id)) continue;
          if (
            opRangeFilter.checkScheduleOnDate(dateStr, {
              kelas_id: block.kelas_id,
              mapel_id: block.mapel_id,
            }).suspended
          ) {
            continue;
          }

          const ex =
            sessionExceptionMap.get(`${dateStr}::${block.guru_id}::${block.kelas_id}::${block.mapel_id}`) ||
            dayExceptionMap.get(`${dateStr}::${block.guru_id}`);
          const finalStatus = ex ? ex.status : 'HADIR';
          const waktuMulai = parseTimeOnDateWib(dateStr, block.jam_mulai);
          const waktuSelesai = parseTimeOnDateWib(dateStr, block.jam_selesai);
          const catatanText =
            ex?.catatan || (ex ? 'Backfill Guru KBM Kurikulum (Pengecualian)' : 'Backfill Guru KBM Kurikulum');

          const sesiKey = `${dateStr}::${block.kelas_id}::${block.mapel_id}`;
          const existingSesi = existingSesiMap.get(sesiKey);

          if (existingSesi) {
            const existingAg = existingSesi.absenByGuru.get(block.guru_id);
            const existingStatusNorm = String(existingAg?.status || '').trim().toUpperCase();
            const isPlaceholderStatus = PLACEHOLDER_GURU_STATUSES.has(existingStatusNorm);

            if (existingAg && !isPlaceholderStatus && !allowOverwriteThisDate) {
              skippedExisting += 1;
              continue;
            }

            sesiUpdateOps.push({
              id: existingSesi.id,
              data: {
                ...(existingSesi.slot_kbm ? {} : { slot_kbm: block.slot_count }),
                status: finalStatus === 'HADIR' ? 'SELESAI' : 'BATAL',
              },
            });

            if (existingAg) {
              absenGuruUpdateOps.push({
                id: existingAg.id,
                data: {
                  status: finalStatus,
                  waktu_tap: finalStatus === 'HADIR' ? waktuMulai : null,
                  catatan: catatanText,
                },
              });
              updatedAbsenGuru += 1;
            } else {
              newAbsenGuruRows.push({
                tenant_id: tenantId,
                sesi_id: existingSesi.id,
                guru_id: block.guru_id,
                status: finalStatus,
                waktu_tap: finalStatus === 'HADIR' ? waktuMulai : null,
                tahun_pelajaran_id: activeTp.id,
                semester_id: activeSem.id,
                catatan: catatanText,
              });
              createdAbsenGuru += 1;
            }

            reconciledSessions += 1;
          } else {
            const newSesiId = randomUUID();
            newSesiRows.push({
              id: newSesiId,
              tenant_id: tenantId,
              guru_id: block.guru_id,
              guru_pelaksana_id: block.guru_id,
              kelas_id: block.kelas_id,
              mapel_id: block.mapel_id,
              semester_id: activeSem.id,
              tahun_pelajaran_id: activeTp.id,
              tanggal: waktuMulai,
              waktu_mulai: waktuMulai,
              waktu_selesai: waktuSelesai,
              jenis_kegiatan: 'KBM',
              slot_kbm: block.slot_count,
              status: finalStatus === 'HADIR' ? 'SELESAI' : 'BATAL',
              sumber_sesi: 'MANUAL',
              jadwal_kbm_id: block.jadwal_kbm_id,
              keterangan:
                finalStatus === 'HADIR'
                  ? 'Backfill Kehadiran Guru KBM (Kurikulum)'
                  : `Backfill Kehadiran Guru KBM — ${finalStatus} (Kurikulum)`,
            });

            newAbsenGuruRows.push({
              tenant_id: tenantId,
              sesi_id: newSesiId,
              guru_id: block.guru_id,
              status: finalStatus,
              waktu_tap: finalStatus === 'HADIR' ? waktuMulai : null,
              tahun_pelajaran_id: activeTp.id,
              semester_id: activeSem.id,
              catatan: catatanText,
            });

            // Catat ke map agar mustahil ada blok duplikat di hari yang sama
            existingSesiMap.set(sesiKey, {
              id: newSesiId,
              slot_kbm: block.slot_count,
              absenByGuru: new Map([[block.guru_id, { id: 'pending', status: finalStatus }]]),
            });

            createdSessions += 1;
            createdAbsenGuru += 1;
          }

          if (ex) {
            totalExceptions += 1;
          } else {
            totalHadir += 1;
            totalJpRecorded += block.slot_count;
          }
        }
      }

      // Bulk Write: SesiAbsensi baru -> AbsenGuru baru -> Chunked Update eksisting
      const CREATE_CHUNK = 500;
      const UPDATE_CHUNK = 100;

      for (let i = 0; i < newSesiRows.length; i += CREATE_CHUNK) {
        await prisma.sesiAbsensi.createMany({
          data: newSesiRows.slice(i, i + CREATE_CHUNK),
          skipDuplicates: true,
        });
      }

      for (let i = 0; i < newAbsenGuruRows.length; i += CREATE_CHUNK) {
        await prisma.absenGuru.createMany({
          data: newAbsenGuruRows.slice(i, i + CREATE_CHUNK),
          skipDuplicates: true,
        });
      }

      if (sesiUpdateOps.length > 0 || absenGuruUpdateOps.length > 0) {
        const allUpdates = [
          ...sesiUpdateOps.map((op) => prisma.sesiAbsensi.update({ where: { id: op.id }, data: op.data })),
          ...absenGuruUpdateOps.map((op) => prisma.absenGuru.update({ where: { id: op.id }, data: op.data })),
        ];
        for (let i = 0; i < allUpdates.length; i += UPDATE_CHUNK) {
          await prisma.$transaction(allUpdates.slice(i, i + UPDATE_CHUNK));
        }
      }

      await Promise.all([
        cacheInvalidationService.invalidateAttendanceCache(tenantId).catch(() => null),
        cacheService.deletePattern(`academic:${tenantId}:rekap_kbm_guru:*`).catch(() => null),
      ]);

      // Audit Log Anti-Manipulasi untuk setiap eksekusi Backfill Kehadiran Guru KBM
      const actorUserId = user?.id || user?.userId || user?.user_id || null;
      const actorRole = String(user?.roleName || user?.Role?.name || user?.role || '').toUpperCase();
      activityLogService.logEvent({
        event_type: 'ATTENDANCE_KBM_GURU_BACKFILL',
        tenant_id: tenantId,
        user_id: actorUserId ? String(actorUserId) : null,
        entity: 'ABSEN_GURU',
        entity_id: Array.isArray(guru_ids) && guru_ids.length === 1 ? guru_ids[0] : 'BULK_GURU',
        metadata: {
          source: 'KBM_GURU_BACKFILL',
          actor_role: actorRole,
          dates_count: uniqueDates.length,
          dates: uniqueDates.slice(0, 40),
          overwrite_dates: Array.from(overwriteDateSet).slice(0, 40),
          guru_ids_filter: guru_ids || null,
          created_sessions: createdSessions,
          reconciled_sessions: reconciledSessions,
          created_absen_guru: createdAbsenGuru,
          updated_absen_guru: updatedAbsenGuru,
          skipped_existing: skippedExisting,
          total_hadir: totalHadir,
          total_exceptions: totalExceptions,
          total_jp_recorded: totalJpRecorded,
          exceptions_sample: (exceptions || []).slice(0, 30),
        },
      });

      return {
        created_sessions: createdSessions,
        reconciled_sessions: reconciledSessions,
        created_absen_guru: createdAbsenGuru,
        updated_absen_guru: updatedAbsenGuru,
        skipped_existing: skippedExisting,
        total_hadir: totalHadir,
        total_exceptions: totalExceptions,
        total_jp_recorded: totalJpRecorded,
      };
    });
  }

  /**
   * Analitik & monitoring progres Backfill Kehadiran Guru KBM (yang diinput Kurikulum vs Live KBM).
   */
  static async getGuruBackfillProgress(
    tenantId: string,
    user: any,
    params?: { start_date?: string; end_date?: string }
  ) {
    assertKurikulumOrAdmin(user);

    const nowWib = toWibDateStr(new Date());
    const defaultEnd = nowWib;
    const endDt = new Date(`${defaultEnd}T00:00:00.000Z`);
    endDt.setUTCDate(endDt.getUTCDate() - 150);
    const defaultStart = endDt.toISOString().slice(0, 10);

    const startDate = String(params?.start_date || defaultStart).slice(0, 10);
    const endDate = String(params?.end_date || defaultEnd).slice(0, 10);

    const scheduled = await this.getScheduledDates(tenantId, user, {
      start_date: startDate,
      end_date: endDate,
    });

    if (scheduled.teachers.length === 0 || scheduled.dates.length === 0 || !scheduled.tahun_pelajaran || !scheduled.semester) {
      return {
        summary: {
          start_date: startDate,
          end_date: endDate,
          total_effective_days: scheduled.dates.length,
          filled_days: 0,
          partial_days: 0,
          empty_days: scheduled.dates.length,
          total_teachers: scheduled.teachers.length,
          complete_teachers: 0,
          in_progress_teachers: 0,
          not_started_teachers: scheduled.teachers.length,
          total_expected_sessions: 0,
          total_filled_sessions: 0,
          total_live_sessions: 0,
          total_backfill_sessions: 0,
          total_backfill_siswa_sessions: 0,
          overall_progress_pct: 0,
          total_expected_jp: 0,
          total_filled_jp: 0,
          status_breakdown: { HADIR: 0, SAKIT: 0, IZIN: 0, ALPA: 0, DISPEN: 0 },
          last_backfill_at: null,
          last_backfill_by: null,
        },
        teachers: [],
      };
    }

    const startUtc = new Date(`${startDate}T00:00:00.000Z`);
    const endInclusive = new Date(`${endDate}T23:59:59.999Z`);

    const [absenGuruMetaRows, studentBackfillSessions, lastBackfillLog] = await Promise.all([
      prisma.absenGuru.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: scheduled.tahun_pelajaran.id,
          semester_id: scheduled.semester.id,
          SesiAbsensi: {
            jenis_kegiatan: 'KBM',
            tanggal: { gte: startUtc, lte: endInclusive },
          },
        },
        select: {
          guru_id: true,
          status: true,
          catatan: true,
          created_at: true,
          SesiAbsensi: {
            select: {
              tanggal: true,
              kelas_id: true,
              mapel_id: true,
              keterangan: true,
            },
          },
        },
      }),
      prisma.sesiAbsensi.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: scheduled.tahun_pelajaran.id,
          semester_id: scheduled.semester.id,
          jenis_kegiatan: 'KBM',
          sumber_sesi: 'MANUAL',
          status: { in: ['SELESAI', 'CLOSED'] },
          tanggal: { gte: startUtc, lte: endInclusive },
        },
        select: {
          guru_id: true,
          guru_pelaksana_id: true,
          kelas_id: true,
          mapel_id: true,
          tanggal: true,
          keterangan: true,
        },
      }),
      (prisma as any).activityLog
        ? (prisma as any).activityLog
            .findFirst({
              where: {
                tenant_id: tenantId,
                action: 'ATTENDANCE_KBM_GURU_BACKFILL',
              },
              orderBy: { created_at: 'desc' },
              select: {
                created_at: true,
                User: { select: { username: true, role: true } },
              },
            })
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    const metaBySessionKey = new Map<string, { isBackfill: boolean; createdAt: string | null }>();
    for (const row of absenGuruMetaRows) {
      const tgl = row.SesiAbsensi?.tanggal;
      if (!tgl) continue;
      const statusNorm = String(row.status || '').trim().toUpperCase();
      if (PLACEHOLDER_GURU_STATUSES.has(statusNorm)) continue;
      const wibDate = toWibDateStr(tgl);
      const key = `${wibDate}::${row.guru_id}::${row.SesiAbsensi?.kelas_id || ''}::${row.SesiAbsensi?.mapel_id || ''}`;
      const catatan = String(row.catatan || '');
      const ket = String(row.SesiAbsensi?.keterangan || '');
      const isBackfill =
        catatan.includes('Backfill Guru KBM') || ket.includes('Backfill Kehadiran Guru KBM');
      metaBySessionKey.set(key, {
        isBackfill,
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
      });
    }

    const studentBackfillSessionKeys = new Set<string>();
    for (const s of studentBackfillSessions) {
      const effGuruId = s.guru_pelaksana_id || s.guru_id;
      if (!effGuruId || !s.tanggal) continue;
      const ket = String(s.keterangan || '');
      if (ket.includes('Backfill Kehadiran Guru KBM')) continue;
      const wibDate = toWibDateStr(s.tanggal);
      studentBackfillSessionKeys.add(`${wibDate}::${effGuruId}::${s.kelas_id || ''}::${s.mapel_id || ''}`);
    }

    type TeacherAcc = {
      guru_id: string;
      nama_guru: string;
      nip: string | null;
      expected_days: number;
      filled_days: number;
      expected_sessions: number;
      filled_sessions: number;
      live_sessions: number;
      backfill_sessions: number;
      backfill_siswa_sessions: number;
      expected_jp: number;
      filled_jp: number;
      non_hadir: { SAKIT: number; IZIN: number; ALPA: number; DISPEN: number };
      last_filled_at: string | null;
    };

    const teacherAccMap = new Map<string, TeacherAcc>();
    for (const t of scheduled.teachers) {
      teacherAccMap.set(t.guru_id, {
        guru_id: t.guru_id,
        nama_guru: t.nama_guru,
        nip: t.nip,
        expected_days: 0,
        filled_days: 0,
        expected_sessions: 0,
        filled_sessions: 0,
        live_sessions: 0,
        backfill_sessions: 0,
        backfill_siswa_sessions: 0,
        expected_jp: 0,
        filled_jp: 0,
        non_hadir: { SAKIT: 0, IZIN: 0, ALPA: 0, DISPEN: 0 },
        last_filled_at: null,
      });
    }

    let filledDays = 0;
    let partialDays = 0;
    let emptyDays = 0;
    let totalExpectedSessions = 0;
    let totalFilledSessions = 0;
    let totalLiveSessions = 0;
    let totalBackfillSessions = 0;
    let totalBackfillSiswaSessions = 0;
    let totalExpectedJp = 0;
    let totalFilledJp = 0;
    const statusBreakdown = { HADIR: 0, SAKIT: 0, IZIN: 0, ALPA: 0, DISPEN: 0 };

    for (const d of scheduled.dates) {
      if (d.fully_filled) filledDays += 1;
      else if (d.existing_absen_guru_count > 0) partialDays += 1;
      else emptyDays += 1;

      for (const guruId of d.scheduled_guru_ids) {
        const acc = teacherAccMap.get(guruId);
        if (!acc) continue;
        const sessions = d.guru_sessions[guruId] || [];
        if (sessions.length === 0) continue;

        acc.expected_days += 1;
        let guruDayFilled = 0;

        for (const s of sessions) {
          acc.expected_sessions += 1;
          acc.expected_jp += s.jp;
          totalExpectedSessions += 1;
          totalExpectedJp += s.jp;

          if (s.existing_status) {
            acc.filled_sessions += 1;
            acc.filled_jp += s.jp;
            totalFilledSessions += 1;
            totalFilledJp += s.jp;
            guruDayFilled += 1;

            const st = String(s.existing_status).toUpperCase();
            if (st === 'SAKIT') {
              acc.non_hadir.SAKIT += 1;
              statusBreakdown.SAKIT += 1;
            } else if (st === 'IZIN') {
              acc.non_hadir.IZIN += 1;
              statusBreakdown.IZIN += 1;
            } else if (st === 'ALPA') {
              acc.non_hadir.ALPA += 1;
              statusBreakdown.ALPA += 1;
            } else if (st === 'DISPEN') {
              acc.non_hadir.DISPEN += 1;
              statusBreakdown.DISPEN += 1;
            } else {
              statusBreakdown.HADIR += 1;
            }

            const meta = metaBySessionKey.get(`${d.tanggal}::${guruId}::${s.kelas_id}::${s.mapel_id}`);
            if (meta?.isBackfill) {
              acc.backfill_sessions += 1;
              totalBackfillSessions += 1;
            } else {
              acc.live_sessions += 1;
              totalLiveSessions += 1;
            }
            if (meta?.createdAt && (!acc.last_filled_at || meta.createdAt > acc.last_filled_at)) {
              acc.last_filled_at = meta.createdAt;
            }
          } else if (studentBackfillSessionKeys.has(`${d.tanggal}::${guruId}::${s.kelas_id}::${s.mapel_id}`)) {
            acc.backfill_siswa_sessions += 1;
            totalBackfillSiswaSessions += 1;
          }
        }

        if (guruDayFilled >= sessions.length) {
          acc.filled_days += 1;
        }
      }
    }

    let completeTeachers = 0;
    let inProgressTeachers = 0;
    let notStartedTeachers = 0;

    const teachers = Array.from(teacherAccMap.values())
      .filter((t) => t.expected_sessions > 0)
      .map((t) => {
        const missingSessions = Math.max(0, t.expected_sessions - t.filled_sessions);
        const missingDays = Math.max(0, t.expected_days - t.filled_days);
        const progressPct =
          t.expected_sessions > 0 ? Math.round((t.filled_sessions / t.expected_sessions) * 1000) / 10 : 0;
        const status: 'COMPLETE' | 'IN_PROGRESS' | 'NOT_STARTED' =
          t.filled_sessions === 0
            ? 'NOT_STARTED'
            : progressPct >= 90
              ? 'COMPLETE'
              : 'IN_PROGRESS';

        if (status === 'COMPLETE') completeTeachers += 1;
        else if (status === 'IN_PROGRESS') inProgressTeachers += 1;
        else notStartedTeachers += 1;

        return {
          ...t,
          missing_days: missingDays,
          missing_sessions: missingSessions,
          progress_pct: progressPct,
          status,
        };
      })
      .sort((a, b) => {
        if (a.progress_pct !== b.progress_pct) return a.progress_pct - b.progress_pct;
        return b.missing_sessions - a.missing_sessions;
      });

    const overallProgressPct =
      totalExpectedSessions > 0 ? Math.round((totalFilledSessions / totalExpectedSessions) * 1000) / 10 : 0;

    return {
      summary: {
        start_date: startDate,
        end_date: endDate,
        total_effective_days: scheduled.dates.length,
        filled_days: filledDays,
        partial_days: partialDays,
        empty_days: emptyDays,
        total_teachers: teachers.length,
        complete_teachers: completeTeachers,
        in_progress_teachers: inProgressTeachers,
        not_started_teachers: notStartedTeachers,
        total_expected_sessions: totalExpectedSessions,
        total_filled_sessions: totalFilledSessions,
        total_live_sessions: totalLiveSessions,
        total_backfill_sessions: totalBackfillSessions,
        total_backfill_siswa_sessions: totalBackfillSiswaSessions,
        overall_progress_pct: overallProgressPct,
        total_expected_jp: totalExpectedJp,
        total_filled_jp: totalFilledJp,
        status_breakdown: statusBreakdown,
        last_backfill_at: lastBackfillLog?.created_at
          ? new Date(lastBackfillLog.created_at).toISOString()
          : null,
        last_backfill_by: lastBackfillLog?.User?.username || null,
      },
      teachers,
    };
  }
}
