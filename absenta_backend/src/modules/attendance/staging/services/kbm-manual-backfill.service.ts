import { randomUUID } from 'crypto';
import { prisma } from '@/utils/prisma';
import { AttendanceStagingService } from './attendance-staging.service';
import {
  resolveEffectiveExcludedKelasSet,
  resolveExcludedPklNonKbmKelas,
  resolveKbmOperationalFilterRange,
} from '@/modules/attendance/helpers/kbm-operational-period.helper';
import { cacheService } from '@/utils/cache.service';
import { CACHE_TTL } from '@/constants/cache-keys';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { activityLogService } from '@/modules/activity/services/activity-log.service';
import {
  getTenantTimezone,
  formatDateInTenantTimezone,
  getTenantNowParts,
  parseTimeOnDateInTimezone,
} from '@/utils/timezone.utils';
import { formatMapelUnitLabel } from '@/utils/mapel-unit-label.utils';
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

export interface KbmAssignmentOption {
  key: string;
  kelas_id: string;
  kelas_nama: string;
  tingkat: number;
  mapel_id: string;
  mapel_nama: string;
  unit_nama?: string | null;
  guru_id: string | null;
  guru_nama: string | null;
  hari_list: Hari[];
  total_slot_per_minggu: number;
}

export interface KbmDateCandidate {
  tanggal: string; // YYYY-MM-DD
  hari: Hari;
  jam_mulai: string;
  jam_selesai: string;
  jadwal_kbm_id: string;
  has_existing_session: boolean;
  existing_sesi_id?: string | null;
  suspended?: boolean;
  suspended_reason?: string;
}

export interface KbmManualBackfillException {
  tanggal: string; // YYYY-MM-DD
  siswa_id: string;
  status: 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN';
  catatan?: string;
}

export interface KbmManualBackfillPayload {
  kelas_id: string;
  mapel_id: string;
  guru_id?: string | null;
  dates: string[];
  exceptions: KbmManualBackfillException[];
  skip_existing?: boolean;
}

function isPrivilegedBackfillRole(user: any): boolean {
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
  if (allowed.has(String(rawRole).trim().toUpperCase())) return true;

  const positions: any[] = Array.isArray(user?.organizationalScope?.positions)
    ? user.organizationalScope.positions
    : [];
  return positions.some((p: any) => {
    const code = String(p?.code || p?.name || p || '').trim().toUpperCase();
    return allowed.has(code) || code.includes('KURIKULUM') || code.includes('KEPALA_SEKOLAH');
  });
}

async function resolveActorGuruId(tenantId: string, user: any): Promise<string | null> {
  const direct = user?.guru_profile?.id || user?.guru_id;
  if (direct) return String(direct);
  const userId = user?.id || user?.userId || user?.user_id;
  if (!userId) return null;
  const guru = await prisma.guru.findFirst({
    where: { tenant_id: tenantId, user_id: String(userId) },
    select: { id: true },
  });
  return guru?.id || null;
}

function resolveDefaultSemesterStartDate(todayLocal: string, semesterName?: string | null): string {
  const [yStr, mStr] = todayLocal.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || 7;
  const isGenap = Boolean(semesterName && /genap/i.test(semesterName));
  if (isGenap && m <= 6) {
    return `${y}-01-05`;
  }
  const startYear = m >= 7 ? y : y - 1;
  return `${startYear}-07-14`;
}

export class KbmManualBackfillService {
  // Write serialization lock per (tenantId:kelas_id:mapel_id) untuk menjamin idempotensi penuh
  // terhadap double-click / concurrent retry agar mustahil tercipta SesiAbsensi ganda.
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
   * Ambil daftar kombinasi (Kelas, Mapel) dari JadwalKBM aktif yang berhak di-backfill oleh aktor.
   * - Guru biasa: hanya kelas & mapel ampuannya (guru_id / guru_pelaksana_id).
   * - Admin / Kurikulum: seluruh penugasan KBM aktif di tenant.
   */
  static async getAssignments(tenantId: string, user: any): Promise<{
    tahun_pelajaran: { id: string; tahun: string; tanggal_mulai?: Date | null; tanggal_selesai?: Date | null } | null;
    semester: { id: string; nama_semester: string } | null;
    default_start_date: string;
    default_end_date: string;
    assignments: KbmAssignmentOption[];
  }> {
    const [activeTp, activeSem, tenantTz] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun: true },
      }),
      prisma.semester.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, nama_semester: true },
      }),
      getTenantTimezone(tenantId),
    ]);

    const todayLocal = getTenantNowParts(tenantTz).dateStr;
    const defaultStartDate = resolveDefaultSemesterStartDate(todayLocal, activeSem?.nama_semester);

    if (!activeTp || !activeSem) {
      return {
        tahun_pelajaran: activeTp,
        semester: activeSem,
        default_start_date: defaultStartDate,
        default_end_date: todayLocal,
        assignments: [],
      };
    }

    const isPrivileged = isPrivilegedBackfillRole(user);
    const actorGuruId = await resolveActorGuruId(tenantId, user);

    if (!isPrivileged && !actorGuruId) {
      return {
        tahun_pelajaran: activeTp,
        semester: activeSem,
        default_start_date: defaultStartDate,
        default_end_date: todayLocal,
        assignments: [],
      };
    }

    const where: any = {
      tenant_id: tenantId,
      tahun_pelajaran_id: activeTp.id,
      semester_id: activeSem.id,
      jenis_kegiatan: 'KBM',
      mapel_id: { not: null },
    };

    if (!isPrivileged && actorGuruId) {
      where.OR = [
        { guru_id: actorGuruId },
        { guru_pelaksana_id: actorGuruId },
        { UnitPengajaran: { guru_id: actorGuruId } },
      ];
    }

    const jadwals = await prisma.jadwalKBM.findMany({
      where,
      include: {
        Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
        Mapel: { select: { id: true, nama_mapel: true } },
        Guru: { select: { id: true, nama_guru: true } },
        UnitPengajaran: { select: { id: true, nama_unit: true, guru_id: true } },
      },
      orderBy: [{ Kelas: { tingkat: 'asc' } }, { Kelas: { nama_kelas: 'asc' } }],
    });

    const map = new Map<string, KbmAssignmentOption>();
    for (const j of jadwals) {
      if (!j.kelas_id || !j.mapel_id || !j.Kelas || !j.Mapel) continue;
      const key = `${j.kelas_id}::${j.mapel_id}`;
      const existing = map.get(key);
      const unitNama = j.UnitPengajaran?.nama_unit || null;
      if (!existing) {
        map.set(key, {
          key,
          kelas_id: j.kelas_id,
          kelas_nama: j.Kelas.nama_kelas,
          tingkat: j.Kelas.tingkat,
          mapel_id: j.mapel_id,
          mapel_nama: formatMapelUnitLabel(j.Mapel.nama_mapel, unitNama),
          unit_nama: unitNama,
          guru_id: j.guru_pelaksana_id || j.guru_id || actorGuruId || null,
          guru_nama: j.Guru?.nama_guru || null,
          hari_list: [j.hari],
          total_slot_per_minggu: 1,
        });
      } else {
        if (!existing.unit_nama && unitNama) {
          existing.unit_nama = unitNama;
          existing.mapel_nama = formatMapelUnitLabel(j.Mapel.nama_mapel, unitNama);
        }
        existing.total_slot_per_minggu += 1;
        if (!existing.hari_list.includes(j.hari)) {
          existing.hari_list.push(j.hari);
        }
      }
    }

    return {
      tahun_pelajaran: activeTp,
      semester: activeSem,
      default_start_date: defaultStartDate,
      default_end_date: todayLocal,
      assignments: Array.from(map.values()),
    };
  }

  /**
   * Generate tanggal pertemuan KBM efektif dalam rentang [start_date, end_date]
   * berdasarkan hari di JadwalKBM, otomatis mengecualikan hari libur kalender &
   * PeriodeOperasionalKbm (PKL / KBM Blok / Event CBT), serta menandai sesi eksisting.
   */
  static async getKbmDates(
    tenantId: string,
    user: any,
    params: { kelas_id: string; mapel_id: string; start_date: string; end_date: string }
  ): Promise<{
    dates: KbmDateCandidate[];
    existing_exceptions: KbmManualBackfillException[];
    skipped_holidays: number;
    skipped_operational: number;
  }> {
    const { kelas_id, mapel_id, start_date, end_date } = params;
    const startUtc = new Date(`${start_date.slice(0, 10)}T00:00:00.000Z`);
    const endUtc = new Date(`${end_date.slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(startUtc.getTime()) || Number.isNaN(endUtc.getTime()) || startUtc > endUtc) {
      throw new Error('Rentang tanggal tidak valid.');
    }

    // Batasi maksimal 210 hari (~1 semester penuh) agar query tetap ringan
    const diffDays = Math.floor((endUtc.getTime() - startUtc.getTime()) / 86400000);
    if (diffDays > 210) {
      throw new Error('Rentang tanggal maksimal 210 hari (1 semester).');
    }

    const [activeTp, activeSem, tenantTz] = await Promise.all([
      prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
      prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
      getTenantTimezone(tenantId),
    ]);

    const isPrivileged = isPrivilegedBackfillRole(user);
    const actorGuruId = await resolveActorGuruId(tenantId, user);

    const jadwalWhere: any = {
      tenant_id: tenantId,
      kelas_id,
      mapel_id,
      jenis_kegiatan: 'KBM',
      ...(activeTp?.id ? { tahun_pelajaran_id: activeTp.id } : {}),
      ...(activeSem?.id ? { semester_id: activeSem.id } : {}),
    };
    if (!isPrivileged && actorGuruId) {
      jadwalWhere.OR = [
        { guru_id: actorGuruId },
        { guru_pelaksana_id: actorGuruId },
        { UnitPengajaran: { guru_id: actorGuruId } },
      ];
    }

    const jadwals = await prisma.jadwalKBM.findMany({
      where: jadwalWhere,
      orderBy: [{ slot_index: 'asc' }],
      select: {
        id: true,
        hari: true,
        jam_mulai: true,
        jam_selesai: true,
        kelas_id: true,
        mapel_id: true,
        unit_pengajaran_id: true,
      },
    });

    if (jadwals.length === 0) {
      return { dates: [], existing_exceptions: [], skipped_holidays: 0, skipped_operational: 0 };
    }

    // Kelompokkan 1 sesi gabungan per hari (jam mulai terawal -> jam selesai terakhir)
    const dayScheduleMap = new Map<
      Hari,
      { id: string; jam_mulai: string; jam_selesai: string; unit_pengajaran_id: string | null }
    >();
    for (const j of jadwals) {
      const cur = dayScheduleMap.get(j.hari);
      if (!cur) {
        dayScheduleMap.set(j.hari, {
          id: j.id,
          jam_mulai: j.jam_mulai,
          jam_selesai: j.jam_selesai,
          unit_pengajaran_id: j.unit_pengajaran_id || null,
        });
      } else {
        if (j.jam_mulai < cur.jam_mulai) cur.jam_mulai = j.jam_mulai;
        if (j.jam_selesai > cur.jam_selesai) cur.jam_selesai = j.jam_selesai;
        if (!cur.unit_pengajaran_id && j.unit_pengajaran_id) {
          cur.unit_pengajaran_id = j.unit_pengajaran_id;
        }
      }
    }

    // Ambil hari libur & sesi eksisting dalam rentang
    const endInclusive = new Date(`${end_date.slice(0, 10)}T23:59:59.999Z`);
    const [existingSessions, holidayList] = await Promise.all([
      prisma.sesiAbsensi.findMany({
        where: {
          tenant_id: tenantId,
          kelas_id,
          mapel_id,
          jenis_kegiatan: 'KBM',
          tanggal: { gte: startUtc, lte: endInclusive },
          ...(!isPrivileged && actorGuruId
            ? {
                OR: [
                  { guru_id: actorGuruId },
                  { guru_pelaksana_id: actorGuruId },
                  { UnitPengajaran: { guru_id: actorGuruId } },
                ],
              }
            : {}),
          // Hanya anggap "Sudah ada sesi" jika benar-benar sudah memiliki rekaman kehadiran siswa.
          // Cangkang sesi kosong (0/0 siswa, misal bekas GURU ALPA / sesi virtual tanpa absen siswa)
          // harus tetap terbuka agar guru dapat melakukan backfill kehadiran siswa.
          AbsenSiswa: { some: {} },
        },
        select: {
          id: true,
          tanggal: true,
          AbsenSiswa: {
            where: {
              status: { in: ['SAKIT', 'IZIN', 'ALPA', 'DISPEN'] },
            },
            select: {
              siswa_id: true,
              status: true,
            },
          },
        },
      }),
      prisma.kalenderAkademik
        .findMany({
          where: {
            tenant_id: tenantId,
            jenis: { contains: 'LIBUR', mode: 'insensitive' },
            tanggal_mulai: { lte: endInclusive },
            tanggal_selesai: { gte: startUtc },
          },
          select: { tanggal_mulai: true, tanggal_selesai: true },
        })
        .catch(() => []),
    ]);

    const existingByDate = new Map<string, string>();
    const existingExceptions: KbmManualBackfillException[] = [];
    for (const s of existingSessions) {
      const localDate = formatDateInTenantTimezone(s.tanggal, tenantTz);
      if (!existingByDate.has(localDate)) {
        existingByDate.set(localDate, s.id);
        for (const a of s.AbsenSiswa || []) {
          const st = String(a.status || '').toUpperCase();
          if (a.siswa_id && (st === 'SAKIT' || st === 'IZIN' || st === 'ALPA' || st === 'DISPEN')) {
            existingExceptions.push({
              tanggal: localDate,
              siswa_id: a.siswa_id,
              status: st,
            });
          }
        }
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

    // 1x batch fetch PeriodeOperasionalKbm + Event CBT untuk seluruh rentang tanggal (0 query dalam loop!)
    const opRangeFilter = await resolveKbmOperationalFilterRange(tenantId, start_date, end_date);

    const dates: KbmDateCandidate[] = [];
    let skippedHolidays = 0;
    let skippedOperational = 0;

    for (let cursor = new Date(startUtc); cursor <= endUtc; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const dateStr = cursor.toISOString().slice(0, 10);
      const hari = JS_DAY_TO_HARI[cursor.getUTCDay()];
      const sched = dayScheduleMap.get(hari);
      if (!sched) continue;

      if (isHolidayDate(dateStr)) {
        skippedHolidays += 1;
        continue;
      }

      const opCheck = opRangeFilter.checkScheduleOnDate(dateStr, { kelas_id, mapel_id });
      if (opCheck.suspended) {
        skippedOperational += 1;
        continue;
      }

      const existingId = existingByDate.get(dateStr) || null;
      dates.push({
        tanggal: dateStr,
        hari,
        jam_mulai: sched.jam_mulai,
        jam_selesai: sched.jam_selesai,
        jadwal_kbm_id: sched.id,
        has_existing_session: Boolean(existingId),
        existing_sesi_id: existingId,
      });
    }

    return {
      dates,
      existing_exceptions: existingExceptions,
      skipped_holidays: skippedHolidays,
      skipped_operational: skippedOperational,
    };
  }

  /**
   * Commit Backfill KBM Siswa Berbasis Pengecualian (Non-Hadir S/I/A/D -> selainnya otomatis HADIR).
   * Wajib patuh Guard Event Resmi Admin (`assertGuardEnabled`).
   */
  static async commitManualBackfill(
    tenantId: string,
    user: any,
    payload: KbmManualBackfillPayload
  ) {
    // 1. Wajib lolos Toggle Guard Admin
    await AttendanceStagingService.assertGuardEnabled(tenantId);

    const { kelas_id, mapel_id, dates, exceptions = [], skip_existing = true } = payload;
    if (!kelas_id || !mapel_id || !Array.isArray(dates) || dates.length === 0) {
      throw new Error('kelas_id, mapel_id, dan minimal 1 tanggal pertemuan wajib diisi.');
    }

    const actorScope = payload.guru_id || String(user?.id || 'anon');
    const lockKey = `${tenantId}:${kelas_id}:${mapel_id}:${actorScope}`;
    return this.withCommitLock(lockKey, async () => {

    const [activeTp, activeSem, kelasRecord] = await Promise.all([
      prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
      prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
      prisma.kelas.findFirst({ where: { id: kelas_id, tenant_id: tenantId }, select: { id: true, nama_kelas: true, tingkat: true } }),
    ]);

    if (!activeTp || !activeSem || !kelasRecord) {
      throw new Error('Tahun pelajaran, semester aktif, atau kelas tidak ditemukan.');
    }

    const isPrivileged = isPrivilegedBackfillRole(user);
    const actorGuruId = await resolveActorGuruId(tenantId, user);

    // 2. Verifikasi otorisasi pengampu mapel
    const jadwalWhere: any = {
      tenant_id: tenantId,
      kelas_id,
      mapel_id,
      jenis_kegiatan: 'KBM',
      tahun_pelajaran_id: activeTp.id,
      semester_id: activeSem.id,
    };
    if (!isPrivileged && actorGuruId) {
      jadwalWhere.OR = [
        { guru_id: actorGuruId },
        { guru_pelaksana_id: actorGuruId },
        { UnitPengajaran: { guru_id: actorGuruId } },
      ];
    }

    const jadwals = await prisma.jadwalKBM.findMany({
      where: jadwalWhere,
      orderBy: [{ slot_index: 'asc' }],
    });

    if (!isPrivileged && jadwals.length === 0) {
      const err: any = new Error('Akses ditolak: Anda bukan guru pengampu mapel untuk kelas ini.');
      err.statusCode = 403;
      throw err;
    }

    const effectiveGuruId =
      payload.guru_id ||
      jadwals[0]?.guru_pelaksana_id ||
      jadwals[0]?.guru_id ||
      actorGuruId ||
      null;

    // 3. Ambil seluruh siswa aktif di kelas + pastikan SiswaAkademik tersedia
    const students = await prisma.siswa.findMany({
      where: { tenant_id: tenantId, kelas_id, status: 'AKTIF' },
      select: { id: true, nama_siswa: true },
    });

    if (students.length === 0) {
      throw new Error('Tidak ada siswa aktif di kelas ini.');
    }

    const existingSaList = await prisma.siswaAkademik.findMany({
      where: {
        siswa_id: { in: students.map((s) => s.id) },
        tahun_pelajaran_id: activeTp.id,
        semester_id: activeSem.id,
      },
      select: { id: true, siswa_id: true },
    });
    const saMap = new Map<string, string>(existingSaList.map((sa) => [sa.siswa_id, sa.id]));

    // Buat SiswaAkademik yang belum ada secara BULK (1x createMany, bukan N+1 loop create)
    const missingSaPayload = students
      .filter((st) => !saMap.has(st.id))
      .map((st) => ({
        siswa_id: st.id,
        kelas_id,
        tahun_pelajaran_id: activeTp.id,
        semester_id: activeSem.id,
        status: 'AKTIF' as const,
      }));

    if (missingSaPayload.length > 0) {
      await prisma.siswaAkademik.createMany({
        data: missingSaPayload,
        skipDuplicates: true,
      });
      const refreshedSa = await prisma.siswaAkademik.findMany({
        where: {
          siswa_id: { in: missingSaPayload.map((m) => m.siswa_id) },
          tahun_pelajaran_id: activeTp.id,
          semester_id: activeSem.id,
        },
        select: { id: true, siswa_id: true },
      });
      for (const sa of refreshedSa) {
        saMap.set(sa.siswa_id, sa.id);
      }
    }

    // Index pengecualian non-hadir per (tanggal::siswa_id)
    const exceptionMap = new Map<string, { status: string; catatan?: string }>();
    for (const ex of exceptions) {
      const cleanTgl = String(ex.tanggal || '').slice(0, 10);
      const cleanStatus = String(ex.status || '').toUpperCase();
      if (cleanTgl && ex.siswa_id && ['SAKIT', 'IZIN', 'ALPA', 'DISPEN'].includes(cleanStatus)) {
        exceptionMap.set(`${cleanTgl}::${ex.siswa_id}`, {
          status: cleanStatus,
          catatan: ex.catatan,
        });
      }
    }

    const dayScheduleMap = new Map<
      Hari,
      { id: string; jam_mulai: string; jam_selesai: string; unit_pengajaran_id: string | null }
    >();
    for (const j of jadwals) {
      const cur = dayScheduleMap.get(j.hari);
      if (!cur) {
        dayScheduleMap.set(j.hari, {
          id: j.id,
          jam_mulai: j.jam_mulai,
          jam_selesai: j.jam_selesai,
          unit_pengajaran_id: j.unit_pengajaran_id || null,
        });
      } else {
        if (j.jam_mulai < cur.jam_mulai) cur.jam_mulai = j.jam_mulai;
        if (j.jam_selesai > cur.jam_selesai) cur.jam_selesai = j.jam_selesai;
        if (!cur.unit_pengajaran_id && j.unit_pengajaran_id) {
          cur.unit_pengajaran_id = j.unit_pengajaran_id;
        }
      }
    }

    const uniqueDates = Array.from(new Set(dates.map((d) => String(d).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort();
    if (uniqueDates.length === 0) {
      return {
        created_sessions: 0,
        updated_sessions: 0,
        skipped_sessions: 0,
        total_absen_rows: 0,
        total_hadir: 0,
        total_exceptions: 0,
      };
    }

    // 1x Prefetch seluruh SesiAbsensi + AbsenSiswa eksisting dalam rentang [minDate, maxDate] (nol N+1!)
    const rangeStart = new Date(`${uniqueDates[0]}T00:00:00+07:00`);
    const rangeEnd = new Date(`${uniqueDates[uniqueDates.length - 1]}T23:59:59+07:00`);
    const prefetchedSessions = await prisma.sesiAbsensi.findMany({
      where: {
        tenant_id: tenantId,
        kelas_id,
        mapel_id,
        jenis_kegiatan: 'KBM',
        tanggal: { gte: rangeStart, lte: rangeEnd },
        ...(effectiveGuruId
          ? {
              OR: [
                { guru_id: effectiveGuruId },
                { guru_pelaksana_id: effectiveGuruId },
                { UnitPengajaran: { guru_id: effectiveGuruId } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        tanggal: true,
        AbsenSiswa: {
          select: { id: true, siswa_id: true, status: true },
        },
      },
    });

    const tenantTz = await getTenantTimezone(tenantId);
    const existingSesiByDate = new Map<
      string,
      { id: string; absenRows: Array<{ id: string; siswa_id: string | null; status: string }> }
    >();
    for (const s of prefetchedSessions) {
      const localDate = formatDateInTenantTimezone(s.tanggal, tenantTz);
      const cur = existingSesiByDate.get(localDate);
      // Prioritaskan sesi yang sudah memiliki AbsenSiswa bila ada lebih dari satu
      if (!cur || (cur.absenRows.length === 0 && s.AbsenSiswa.length > 0)) {
        existingSesiByDate.set(localDate, { id: s.id, absenRows: s.AbsenSiswa });
      }
    }

    let createdSessions = 0;
    let updatedSessions = 0;
    let skippedSessions = 0;
    let totalAbsenRows = 0;
    let totalHadir = 0;
    let totalExceptions = 0;

    // Siapkan seluruh batch payload di memori sebelum eksekusi 1 transaksi DB terpadu
    const newSessionsToCreate: any[] = [];
    const emptyShellUpdates: Array<{
      id: string;
      waktuMulai: Date;
      waktuSelesai: Date;
      jadwalKbmId: string | null;
      unitPengajaranId: string | null;
    }> = [];
    const allNewAbsenRows: any[] = [];
    // Kelompokkan update koreksi berdasarkan status (maksimal 5 query batch updateMany!)
    const updatedSesiIds = new Set<string>();
    const statusUpdateBuckets: Record<
      'HADIR' | 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN',
      string[]
    > = {
      HADIR: [],
      SAKIT: [],
      IZIN: [],
      ALPA: [],
      DISPEN: [],
    };

    for (const dateStr of uniqueDates) {
      const existingSesi = existingSesiByDate.get(dateStr) || null;
      const hasExistingAbsen = Boolean(existingSesi && existingSesi.absenRows.length > 0);

      if (skip_existing && hasExistingAbsen) {
        skippedSessions += 1;
        continue;
      }

      const hari = JS_DAY_TO_HARI[new Date(`${dateStr}T00:00:00.000Z`).getUTCDay()];
      const sched = dayScheduleMap.get(hari) || jadwals[0] || null;
      const waktuMulai = parseTimeOnDateInTimezone(dateStr, sched?.jam_mulai || '07:30', tenantTz);
      const waktuSelesai = parseTimeOnDateInTimezone(dateStr, sched?.jam_selesai || '09:00', tenantTz);

      // Jalur A: Koreksi Sesi Eksisting (sudah punya AbsenSiswa & skip_existing === false)
      if (existingSesi && hasExistingAbsen) {
        const existingBySiswa = new Map(
          existingSesi.absenRows
            .filter((r) => Boolean(r.siswa_id))
            .map((r) => [r.siswa_id as string, r])
        );

        for (const st of students) {
          const ex = exceptionMap.get(`${dateStr}::${st.id}`);
          const finalStatus = (ex ? ex.status : 'HADIR') as 'HADIR' | 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN';
          if (ex) totalExceptions += 1;
          else totalHadir += 1;

          const currentRow = existingBySiswa.get(st.id);
          if (currentRow) {
            if (currentRow.status !== finalStatus) {
              statusUpdateBuckets[finalStatus].push(currentRow.id);
              updatedSesiIds.add(existingSesi.id);
            }
          } else {
            allNewAbsenRows.push({
              tenant_id: tenantId,
              sesi_id: existingSesi.id,
              siswa_id: st.id,
              siswa_akademik_id: saMap.get(st.id)!,
              status: finalStatus,
              waktu_tap: finalStatus === 'HADIR' ? waktuMulai : null,
              kelas_id_snapshot: kelasRecord.id,
              kelas_nama_snapshot: kelasRecord.nama_kelas,
              tingkat_snapshot: kelasRecord.tingkat,
              tahun_pelajaran_id_snapshot: activeTp.id,
              catatan: ex?.catatan || (ex ? 'Koreksi Backfill KBM' : null),
            });
          }
        }

        updatedSessions += 1;
        totalAbsenRows += students.length;
        continue;
      }

      // Jalur B: Isi Cangkang Kosong (0 AbsenSiswa) atau Buat Sesi Baru
      let targetSesiId: string;
      if (existingSesi && !hasExistingAbsen) {
        targetSesiId = existingSesi.id;
        emptyShellUpdates.push({
          id: existingSesi.id,
          waktuMulai,
          waktuSelesai,
          jadwalKbmId: sched?.id || null,
          unitPengajaranId: sched?.unit_pengajaran_id || null,
        });
      } else {
        targetSesiId = randomUUID();
        newSessionsToCreate.push({
          id: targetSesiId,
          tenant_id: tenantId,
          guru_id: effectiveGuruId,
          guru_pelaksana_id: effectiveGuruId,
          unit_pengajaran_id: sched?.unit_pengajaran_id || null,
          kelas_id,
          mapel_id,
          semester_id: activeSem.id,
          tahun_pelajaran_id: activeTp.id,
          tanggal: waktuMulai,
          waktu_mulai: waktuMulai,
          waktu_selesai: waktuSelesai,
          jenis_kegiatan: 'KBM',
          status: 'SELESAI',
          sumber_sesi: 'MANUAL',
          jadwal_kbm_id: sched?.id || null,
          keterangan: 'Backfill Presensi KBM Semester (Mode Pengecualian Non-Hadir)',
        });
      }

      for (const st of students) {
        const ex = exceptionMap.get(`${dateStr}::${st.id}`);
        const finalStatus = ex ? ex.status : 'HADIR';
        if (ex) totalExceptions += 1;
        else totalHadir += 1;
        allNewAbsenRows.push({
          tenant_id: tenantId,
          sesi_id: targetSesiId,
          siswa_id: st.id,
          siswa_akademik_id: saMap.get(st.id)!,
          status: finalStatus,
          waktu_tap: finalStatus === 'HADIR' ? waktuMulai : null,
          kelas_id_snapshot: kelasRecord.id,
          kelas_nama_snapshot: kelasRecord.nama_kelas,
          tingkat_snapshot: kelasRecord.tingkat,
          tahun_pelajaran_id_snapshot: activeTp.id,
          catatan: ex?.catatan || (ex ? 'Backfill KBM (Pengecualian)' : null),
        });
      }

      createdSessions += 1;
      totalAbsenRows += students.length;
    }

    // Eksekusi SELURUH operasi write dalam 1 transaksi batch (chunk 500 baris untuk hemat memori & koneksi pool)
    await prisma.$transaction(
      async (tx) => {
        if (newSessionsToCreate.length > 0) {
          await tx.sesiAbsensi.createMany({
            data: newSessionsToCreate,
            skipDuplicates: true,
          });
        }

        for (const shell of emptyShellUpdates) {
          await tx.sesiAbsensi.update({
            where: { id: shell.id },
            data: {
              guru_id: effectiveGuruId,
              guru_pelaksana_id: effectiveGuruId,
              unit_pengajaran_id: shell.unitPengajaranId,
              waktu_mulai: shell.waktuMulai,
              waktu_selesai: shell.waktuSelesai,
              status: 'SELESAI',
              jadwal_kbm_id: shell.jadwalKbmId,
              keterangan: 'Backfill Presensi KBM Semester (Mode Pengecualian Non-Hadir)',
            },
          });
        }

        const CHUNK_SIZE = 500;
        for (let i = 0; i < allNewAbsenRows.length; i += CHUNK_SIZE) {
          await tx.absenSiswa.createMany({
            data: allNewAbsenRows.slice(i, i + CHUNK_SIZE),
            skipDuplicates: true,
          });
        }

        // Batch update koreksi per status (maksimal 5 query updateMany lintas seluruh semester!)
        // Menyertakan sesi_id IN (...) agar PostgreSQL langsung mengenai composite index [tenant_id, sesi_id, status].
        const targetSesiIdList = Array.from(updatedSesiIds);
        for (const statusKey of ['HADIR', 'SAKIT', 'IZIN', 'ALPA', 'DISPEN'] as const) {
          const ids = statusUpdateBuckets[statusKey];
          if (ids.length === 0) continue;
          await tx.absenSiswa.updateMany({
            where: {
              tenant_id: tenantId,
              ...(targetSesiIdList.length > 0 ? { sesi_id: { in: targetSesiIdList } } : {}),
              id: { in: ids },
            },
            data: {
              status: statusKey,
              ...(statusKey !== 'HADIR' ? { waktu_tap: null, catatan: 'Koreksi Backfill KBM' } : { catatan: null }),
            },
          });
        }
      },
      { maxWait: 10000, timeout: 30000 }
    );

    await cacheInvalidationService.invalidateAttendanceCache(tenantId).catch(() => null);

    // Audit Log Anti-Manipulasi untuk setiap eksekusi Backfill Presensi KBM Siswa
    const actorUserId = user?.id || user?.userId || user?.user_id || null;
    const actorRole = String(user?.roleName || user?.Role?.name || user?.role || '').toUpperCase();
    activityLogService.logEvent({
      event_type: 'ATTENDANCE_KBM_SISWA_BACKFILL',
      tenant_id: tenantId,
      user_id: actorUserId ? String(actorUserId) : null,
      entity: 'SESI_ABSENSI',
      entity_id: `${kelas_id}:${mapel_id}`,
      metadata: {
        source: 'KBM_SISWA_BACKFILL',
        actor_role: actorRole,
        kelas_id,
        mapel_id,
        guru_id: effectiveGuruId,
        dates_count: uniqueDates.length,
        dates: uniqueDates.slice(0, 40),
        created_sessions: createdSessions,
        updated_sessions: updatedSessions,
        skipped_sessions: skippedSessions,
        total_absen_rows: totalAbsenRows,
        total_hadir: totalHadir,
        total_exceptions: totalExceptions,
        exceptions_sample: (exceptions || []).slice(0, 30),
      },
    });

    return {
      created_sessions: createdSessions,
      updated_sessions: updatedSessions,
      skipped_sessions: skippedSessions,
      total_absen_rows: totalAbsenRows,
      total_hadir: totalHadir,
      total_exceptions: totalExceptions,
    };
    });
  }

  /**
   * Monitoring Progres Pengisian Backfill & Kehadiran KBM 1 Semester per Guru & per (Kelas × Mapel).
   * - Zero-N+1: hanya 4 query paralel untuk seluruh sekolah (JadwalKBM, SesiAbsensi, KalenderAkademik, PeriodeOperasionalKbm).
   * - Otomatis mengecualikan Hari Libur Resmi & Periode PKL/NON_KBM/CBT menggunakan SSoT yang sama dengan getKbmDates().
   * - Privileged (Admin/Kurikulum/Kepsek): melihat seluruh guru. Guru biasa: otomatis di-scope ke dirinya sendiri.
   */
  static async getBackfillProgress(
    tenantId: string,
    user: any,
    params: { start_date?: string; end_date?: string; mine_only?: boolean; leaderboard?: boolean; exclude_non_kbm?: boolean } = {}
  ) {
    const [tenantTz, activeSemForRange] = await Promise.all([
      getTenantTimezone(tenantId),
      prisma.semester.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { nama_semester: true },
      }),
    ]);
    const todayLocal = getTenantNowParts(tenantTz).dateStr;
    const defaultStartDate = resolveDefaultSemesterStartDate(todayLocal, activeSemForRange?.nama_semester);

    const startDateStr = (params.start_date || defaultStartDate).slice(0, 10);
    const endDateStr = (params.end_date || todayLocal).slice(0, 10);

    const startUtc = new Date(`${startDateStr}T00:00:00.000Z`);
    const endUtc = new Date(`${endDateStr}T00:00:00.000Z`);
    if (Number.isNaN(startUtc.getTime()) || Number.isNaN(endUtc.getTime()) || startUtc > endUtc) {
      throw new Error('Rentang tanggal tidak valid.');
    }
    const diffDays = Math.floor((endUtc.getTime() - startUtc.getTime()) / 86400000);
    if (diffDays > 210) {
      throw new Error('Rentang tanggal maksimal 210 hari (1 semester).');
    }

    const isLeaderboard = Boolean(params.leaderboard);
    const shouldExcludeNonKbm = isLeaderboard || Boolean(params.exclude_non_kbm);

    const computeResult = async () => {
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

      const includeAllTeachers = isLeaderboard || (!params.mine_only && isPrivilegedBackfillRole(user));
      const actorGuruId = await resolveActorGuruId(tenantId, user);

      if (!activeTp || !activeSem || (!includeAllTeachers && !actorGuruId)) {
        return {
          summary: {
            start_date: startDateStr,
            end_date: endDateStr,
            tahun_pelajaran: activeTp?.tahun || null,
            semester: activeSem?.nama_semester || null,
            total_teachers: 0,
            complete_teachers: 0,
            in_progress_teachers: 0,
            not_started_teachers: 0,
            total_assignments: 0,
            total_expected_sessions: 0,
            total_filled_sessions: 0,
            total_live_sessions: 0,
            total_backfill_sessions: 0,
            overall_progress_pct: 0,
          },
          teachers: [],
        };
      }

      const jadwalWhere: any = {
        tenant_id: tenantId,
        tahun_pelajaran_id: activeTp.id,
        semester_id: activeSem.id,
        jenis_kegiatan: 'KBM',
        mapel_id: { not: null },
      };
      if (!includeAllTeachers && actorGuruId) {
        jadwalWhere.OR = [
          { guru_id: actorGuruId },
          { guru_pelaksana_id: actorGuruId },
          { UnitPengajaran: { guru_id: actorGuruId } },
        ];
      }

      const endInclusive = new Date(`${endDateStr}T23:59:59.999Z`);

      const [jadwals, sessions, holidays, opRangeFilter, excludedPklNonKbm] = await Promise.all([
        prisma.jadwalKBM.findMany({
          where: jadwalWhere,
          select: {
            kelas_id: true,
            mapel_id: true,
            guru_id: true,
            guru_pelaksana_id: true,
            hari: true,
            Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
            Mapel: { select: { id: true, nama_mapel: true } },
            Guru: { select: { id: true, nama_guru: true, nip: true, foto: true } },
            UnitPengajaran: { select: { guru_id: true, nama_unit: true } },
          },
        }),
        prisma.sesiAbsensi.findMany({
          where: {
            tenant_id: tenantId,
            jenis_kegiatan: 'KBM',
            tanggal: { gte: startUtc, lte: endInclusive },
            AbsenSiswa: { some: {} },
          },
          select: {
            kelas_id: true,
            mapel_id: true,
            guru_id: true,
            guru_pelaksana_id: true,
            tanggal: true,
            sumber_sesi: true,
            keterangan: true,
            created_at: true,
            UnitPengajaran: { select: { guru_id: true, nama_unit: true } },
          },
        }),
        prisma.kalenderAkademik.findMany({
          where: {
            tenant_id: tenantId,
            jenis: { contains: 'LIBUR', mode: 'insensitive' },
            tanggal_mulai: { lte: endInclusive },
            tanggal_selesai: { gte: startUtc },
          },
          select: { tanggal_mulai: true, tanggal_selesai: true },
        }),
        resolveKbmOperationalFilterRange(tenantId, startDateStr, endDateStr),
        shouldExcludeNonKbm
          ? resolveExcludedPklNonKbmKelas(tenantId, todayLocal)
          : Promise.resolve({
              excludeAll: false,
              excludedKelasIds: new Set<string>(),
              pklOnlyKelasIds: new Set<string>(),
              activePeriodNames: [] as string[],
            }),
      ]);

      // Pre-compute daftar tanggal non-libur dalam rentang sekali saja (O(D))
      const isHolidayDate = (dateStr: string): boolean => {
        const dMs = new Date(`${dateStr}T00:00:00.000Z`).getTime();
        for (const h of holidays) {
          const sMs = new Date(new Date(h.tanggal_mulai).toISOString().slice(0, 10) + 'T00:00:00.000Z').getTime();
          const eMs = new Date(new Date(h.tanggal_selesai || h.tanggal_mulai).toISOString().slice(0, 10) + 'T00:00:00.000Z').getTime();
          if (dMs >= sMs && dMs <= eMs) return true;
        }
        return false;
      };

      const datesByHari = new Map<Hari, string[]>();
      for (let cursor = new Date(startUtc); cursor <= endUtc; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
        const dateStr = cursor.toISOString().slice(0, 10);
        if (isHolidayDate(dateStr)) continue;
        const hari = JS_DAY_TO_HARI[cursor.getUTCDay()];
        const list = datesByHari.get(hari) || [];
        list.push(dateStr);
        datesByHari.set(hari, list);
      }

      // Index sesi eksisting per (guru_id::kelas_id::mapel_id) dan fallback per (kelas_id::mapel_id)
      const sessionIndexByTeacher = new Map<string, Map<string, { isBackfill: boolean; createdAt: Date }>>();
      const sessionIndexByKelasMapel = new Map<string, Map<string, { isBackfill: boolean; createdAt: Date }>>();
      for (const s of sessions) {
        if (!s.kelas_id || !s.mapel_id) continue;
        const localDate = formatDateInTenantTimezone(s.tanggal, tenantTz);
        const isBackfill =
          s.sumber_sesi === 'MANUAL' || String(s.keterangan || '').toLowerCase().includes('backfill');

        const kmKey = `${s.kelas_id}::${s.mapel_id}`;
        let byDateKm = sessionIndexByKelasMapel.get(kmKey);
        if (!byDateKm) {
          byDateKm = new Map();
          sessionIndexByKelasMapel.set(kmKey, byDateKm);
        }
        const prevKm = byDateKm.get(localDate);
        if (!prevKm || s.created_at > prevKm.createdAt) {
          byDateKm.set(localDate, { isBackfill, createdAt: s.created_at });
        }

        const effSesiGuruId = s.guru_pelaksana_id || s.UnitPengajaran?.guru_id || s.guru_id;
        if (effSesiGuruId) {
          const tKey = `${effSesiGuruId}::${s.kelas_id}::${s.mapel_id}`;
          let byDateT = sessionIndexByTeacher.get(tKey);
          if (!byDateT) {
            byDateT = new Map();
            sessionIndexByTeacher.set(tKey, byDateT);
          }
          const prevT = byDateT.get(localDate);
          if (!prevT || s.created_at > prevT.createdAt) {
            byDateT.set(localDate, { isBackfill, createdAt: s.created_at });
          }
        }
      }

      // Kelompokkan jadwal menjadi penugasan unik (guru_id :: kelas_id :: mapel_id)
      type AssignmentAcc = {
        guru_id: string;
        nama_guru: string;
        nip: string | null;
        foto: string | null;
        kelas_id: string;
        kelas_nama: string;
        tingkat: number;
        mapel_id: string;
        mapel_nama: string;
        unit_nama: string | null;
        hariSet: Set<Hari>;
      };

      const scheduledKelasIds = new Set<string>();
      for (const j of jadwals) {
        if (j.kelas_id) scheduledKelasIds.add(j.kelas_id);
      }
      const effectiveExcludedKelasIds = !shouldExcludeNonKbm
        ? new Set<string>()
        : includeAllTeachers
          ? resolveEffectiveExcludedKelasSet(scheduledKelasIds, excludedPklNonKbm)
          : excludedPklNonKbm.excludedKelasIds;

      const assignmentMap = new Map<string, AssignmentAcc>();
      const sameDayTeachersMap = new Map<string, Set<string>>();
      for (const j of jadwals) {
        const effGuruId = j.guru_pelaksana_id || j.UnitPengajaran?.guru_id || j.guru_id;
        if (!effGuruId || !j.kelas_id || !j.mapel_id || !j.Kelas || !j.Mapel) continue;
        if (shouldExcludeNonKbm && effectiveExcludedKelasIds.has(j.kelas_id)) {
          continue;
        }
        const dayKey = `${j.kelas_id}::${j.mapel_id}::${j.hari}`;
        let dayTeachers = sameDayTeachersMap.get(dayKey);
        if (!dayTeachers) {
          dayTeachers = new Set<string>();
          sameDayTeachersMap.set(dayKey, dayTeachers);
        }
        dayTeachers.add(effGuruId);

        const aKey = `${effGuruId}::${j.kelas_id}::${j.mapel_id}`;
        const unitNama = j.UnitPengajaran?.nama_unit || null;
        let acc = assignmentMap.get(aKey);
        if (!acc) {
          acc = {
            guru_id: effGuruId,
            nama_guru: j.Guru?.nama_guru || 'Guru',
            nip: j.Guru?.nip || null,
            foto: (j.Guru as any)?.foto || null,
            kelas_id: j.kelas_id,
            kelas_nama: j.Kelas.nama_kelas,
            tingkat: j.Kelas.tingkat,
            mapel_id: j.mapel_id,
            mapel_nama: formatMapelUnitLabel(j.Mapel.nama_mapel, unitNama),
            unit_nama: unitNama,
            hariSet: new Set<Hari>(),
          };
          assignmentMap.set(aKey, acc);
        } else if (!acc.unit_nama && unitNama) {
          acc.unit_nama = unitNama;
          acc.mapel_nama = formatMapelUnitLabel(j.Mapel.nama_mapel, unitNama);
        }
        acc.hariSet.add(j.hari);
      }

      // Hitung progres per penugasan & agregasikan per guru
      type TeacherAcc = {
        guru_id: string;
        nama_guru: string;
        nip: string | null;
        foto: string | null;
        expected_sessions: number;
        filled_sessions: number;
        live_sessions: number;
        backfill_sessions: number;
        missing_sessions: number;
        last_filled_at: Date | null;
        assignments: Array<{
          kelas_id: string;
          kelas_nama: string;
          tingkat: number;
          mapel_id: string;
          mapel_nama: string;
          unit_nama: string | null;
          expected_sessions: number;
          filled_sessions: number;
          live_sessions: number;
          backfill_sessions: number;
          missing_sessions: number;
          progress_pct: number;
          last_filled_at: string | null;
        }>;
      };

      const teacherMap = new Map<string, TeacherAcc>();

      for (const acc of assignmentMap.values()) {
        const kmKey = `${acc.kelas_id}::${acc.mapel_id}`;
        const tKey = `${acc.guru_id}::${acc.kelas_id}::${acc.mapel_id}`;
        const existingByDateTeacher = sessionIndexByTeacher.get(tKey);
        const existingByDateKm = sessionIndexByKelasMapel.get(kmKey);

        let expectedSessions = 0;
        let filledSessions = 0;
        let liveSessions = 0;
        let backfillSessions = 0;
        let lastFilledAt: Date | null = null;

        for (const hari of acc.hariSet) {
          const isSameDayTeamTeaching =
            (sameDayTeachersMap.get(`${acc.kelas_id}::${acc.mapel_id}::${hari}`)?.size || 0) > 1;
          const candidateDates = datesByHari.get(hari) || [];
          for (const dateStr of candidateDates) {
            const opCheck = opRangeFilter.checkScheduleOnDate(dateStr, {
              kelas_id: acc.kelas_id,
              mapel_id: acc.mapel_id,
            });
            if (opCheck.suspended) continue;

            expectedSessions += 1;
            const hit = isSameDayTeamTeaching
              ? existingByDateTeacher?.get(dateStr)
              : existingByDateTeacher?.get(dateStr) || existingByDateKm?.get(dateStr);
            if (hit) {
              filledSessions += 1;
              if (hit.isBackfill) backfillSessions += 1;
              else liveSessions += 1;
              if (!lastFilledAt || hit.createdAt > lastFilledAt) {
                lastFilledAt = hit.createdAt;
              }
            }
          }
        }

        const missingSessions = Math.max(0, expectedSessions - filledSessions);
        if (isLeaderboard && expectedSessions <= 0) {
          continue;
        }
        const progressPct =
          expectedSessions > 0 ? Math.min(100, Math.round((filledSessions / expectedSessions) * 1000) / 10) : 100;

        let tAcc = teacherMap.get(acc.guru_id);
        if (!tAcc) {
          tAcc = {
            guru_id: acc.guru_id,
            nama_guru: acc.nama_guru,
            nip: acc.nip,
            foto: acc.foto,
            expected_sessions: 0,
            filled_sessions: 0,
            live_sessions: 0,
            backfill_sessions: 0,
            missing_sessions: 0,
            last_filled_at: null,
            assignments: [],
          };
          teacherMap.set(acc.guru_id, tAcc);
        }

        tAcc.expected_sessions += expectedSessions;
        tAcc.filled_sessions += filledSessions;
        tAcc.live_sessions += liveSessions;
        tAcc.backfill_sessions += backfillSessions;
        tAcc.missing_sessions += missingSessions;
        if (lastFilledAt && (!tAcc.last_filled_at || lastFilledAt > tAcc.last_filled_at)) {
          tAcc.last_filled_at = lastFilledAt;
        }

        tAcc.assignments.push({
          kelas_id: acc.kelas_id,
          kelas_nama: acc.kelas_nama,
          tingkat: acc.tingkat,
          mapel_id: acc.mapel_id,
          mapel_nama: acc.mapel_nama,
          unit_nama: acc.unit_nama,
          expected_sessions: expectedSessions,
          filled_sessions: filledSessions,
          live_sessions: liveSessions,
          backfill_sessions: backfillSessions,
          missing_sessions: missingSessions,
          progress_pct: progressPct,
          last_filled_at: lastFilledAt ? lastFilledAt.toISOString() : null,
        });
      }

      let completeTeachers = 0;
      let inProgressTeachers = 0;
      let notStartedTeachers = 0;
      let totalExpected = 0;
      let totalFilled = 0;
      let totalLive = 0;
      let totalBackfill = 0;
      let totalAssignments = 0;

      const teachers = Array.from(teacherMap.values())
        .filter((t) => (!isLeaderboard || t.expected_sessions > 0))
        .map((t) => {
        const progressPct =
          t.expected_sessions > 0
            ? Math.min(100, Math.round((t.filled_sessions / t.expected_sessions) * 1000) / 10)
            : 100;
        const status: 'COMPLETE' | 'IN_PROGRESS' | 'NOT_STARTED' =
          progressPct >= 90 ? 'COMPLETE' : t.filled_sessions > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';

        if (status === 'COMPLETE') completeTeachers += 1;
        else if (status === 'IN_PROGRESS') inProgressTeachers += 1;
        else notStartedTeachers += 1;

        totalExpected += t.expected_sessions;
        totalFilled += t.filled_sessions;
        totalLive += t.live_sessions;
        totalBackfill += t.backfill_sessions;
        totalAssignments += t.assignments.length;

        t.assignments.sort((a, b) => a.progress_pct - b.progress_pct || b.missing_sessions - a.missing_sessions);

        return {
          guru_id: t.guru_id,
          nama_guru: t.nama_guru,
          nip: isLeaderboard ? null : t.nip,
          foto: t.foto,
          total_assignments: t.assignments.length,
          expected_sessions: t.expected_sessions,
          filled_sessions: t.filled_sessions,
          live_sessions: t.live_sessions,
          backfill_sessions: t.backfill_sessions,
          missing_sessions: t.missing_sessions,
          progress_pct: progressPct,
          status,
          last_filled_at: t.last_filled_at ? t.last_filled_at.toISOString() : null,
          assignments: isLeaderboard ? [] : t.assignments,
        };
      });

      if (isLeaderboard) {
        // Urutkan descending dari yang paling tuntas (progres tertinggi, lalu sesi terisi terbanyak, lalu yang paling cepat selesai)
        teachers.sort((a, b) => {
          if (b.progress_pct !== a.progress_pct) return b.progress_pct - a.progress_pct;
          if (b.filled_sessions !== a.filled_sessions) return b.filled_sessions - a.filled_sessions;
          const timeA = a.last_filled_at ? new Date(a.last_filled_at).getTime() : Number.MAX_SAFE_INTEGER;
          const timeB = b.last_filled_at ? new Date(b.last_filled_at).getTime() : Number.MAX_SAFE_INTEGER;
          if (timeA !== timeB) return timeA - timeB;
          return a.nama_guru.localeCompare(b.nama_guru);
        });
      } else {
        // Urutkan dari yang paling butuh tindak lanjut (progress terendah dulu, lalu missing terbanyak)
        teachers.sort((a, b) => a.progress_pct - b.progress_pct || b.missing_sessions - a.missing_sessions);
      }

      const overallProgressPct =
        totalExpected > 0 ? Math.min(100, Math.round((totalFilled / totalExpected) * 1000) / 10) : 0;

      return {
        summary: {
          start_date: startDateStr,
          end_date: endDateStr,
          tahun_pelajaran: activeTp.tahun,
          semester: activeSem.nama_semester,
          total_teachers: teachers.length,
          complete_teachers: completeTeachers,
          in_progress_teachers: inProgressTeachers,
          not_started_teachers: notStartedTeachers,
          total_assignments: totalAssignments,
          total_expected_sessions: totalExpected,
          total_filled_sessions: totalFilled,
          total_live_sessions: totalLive,
          total_backfill_sessions: totalBackfill,
          overall_progress_pct: overallProgressPct,
        },
        teachers,
      };
    };

    if (isLeaderboard) {
      const cacheKey = `attendance:${tenantId}:kbm-backfill-leaderboard:v5:${startDateStr}:${endDateStr}`;
      return await cacheService.getOrSet(cacheKey, computeResult, CACHE_TTL.DYNAMIC);
    }

    return await computeResult();
  }
}
