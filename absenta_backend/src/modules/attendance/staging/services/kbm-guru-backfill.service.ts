import { prisma } from '@/utils/prisma';
import { AttendanceStagingService } from './attendance-staging.service';
import { resolveKbmOperationalFilter } from '@/modules/attendance/helpers/kbm-operational-period.helper';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { cacheService } from '@/utils/cache.service';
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

export interface KbmGuruOption {
  guru_id: string;
  nama_guru: string;
  nip: string | null;
  total_slot_per_minggu: number;
  hari_list: Hari[];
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
}

export interface KbmGuruBackfillException {
  tanggal: string; // YYYY-MM-DD
  guru_id: string;
  status: 'SAKIT' | 'IZIN' | 'ALPA' | 'DISPEN';
  catatan?: string;
}

export interface KbmGuruBackfillPayload {
  dates: string[];
  guru_ids?: string[]; // Opsional: batasi hanya guru tertentu; kosong = semua guru terjadwal
  exceptions: KbmGuruBackfillException[];
  skip_existing?: boolean;
}

interface DailyTeacherSessionBlock {
  guru_id: string;
  kelas_id: string;
  mapel_id: string;
  jadwal_kbm_id: string;
  jam_mulai: string;
  jam_selesai: string;
  slot_count: number;
}

function assertKurikulumOrAdmin(user: any): void {
  const role = String(user?.role || '').toUpperCase();
  const allowed = ['ADMIN', 'SUPERADMIN', 'KURIKULUM', 'WAKAKUR', 'KEPSEK'];
  if (!allowed.includes(role)) {
    const err: any = new Error('Akses ditolak: Hanya Kurikulum atau Admin yang berhak melakukan Backfill Kehadiran Guru KBM.');
    err.statusCode = 403;
    throw err;
  }
}

function parseTimeOnDateWib(dateStr: string, hhmm: string): Date {
  const [h, m] = String(hhmm || '07:30')
    .split(':')
    .map((v) => Number(v) || 0);
  const hh = String(Math.min(23, Math.max(0, h))).padStart(2, '0');
  const mm = String(Math.min(59, Math.max(0, m))).padStart(2, '0');
  return new Date(`${dateStr}T${hh}:${mm}:00+07:00`);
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
          mapel_id: j.mapel_id,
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
  /**
   * Ambil daftar guru terjadwal KBM + tanggal efektif mengajar dalam rentang [start_date, end_date].
   * Otomatis melewati hari libur kalender & PeriodeOperasionalKbm (PKL / KBM Blok / CBT).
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
    const startUtc = new Date(`${String(start_date || '').slice(0, 10)}T00:00:00.000Z`);
    const endUtc = new Date(`${String(end_date || '').slice(0, 10)}T00:00:00.000Z`);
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

    const endInclusive = new Date(`${end_date.slice(0, 10)}T23:59:59.999Z`);
    const [existingAbsenGuru, holidayList] = await Promise.all([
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
    ]);

    const existingKeys = new Set<string>();
    for (const ag of existingAbsenGuru) {
      const sesiTgl = ag.SesiAbsensi?.tanggal;
      if (!sesiTgl) continue;
      const wibDate = new Date(sesiTgl.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
      existingKeys.add(`${wibDate}::${ag.guru_id}::${ag.SesiAbsensi.kelas_id}::${ag.SesiAbsensi.mapel_id || ''}`);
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

      const opFilter = await resolveKbmOperationalFilter(tenantId, dateStr);
      const activeBlocks = dayBlocks.filter((b) => !opFilter.checkSchedule({ kelas_id: b.kelas_id, mapel_id: b.mapel_id }).suspended);
      if (activeBlocks.length === 0) {
        skippedOperational += 1;
        continue;
      }

      const guruSessionCounts: Record<string, { sessions: number; jp: number }> = {};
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
        if (existingKeys.has(exKey)) {
          existingCount += 1;
        }
      }

      const scheduledGuruIds = Object.keys(guruSessionCounts);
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
   * Idempoten & rekonsiliatif: jika SesiAbsensi sudah dibuat (misal oleh backfill siswa),
   * cukup menempelkan AbsenGuru tanpa menduplikasi SesiAbsensi.
   */
  static async commitGuruBackfill(
    tenantId: string,
    user: any,
    payload: KbmGuruBackfillPayload
  ) {
    assertKurikulumOrAdmin(user);

    // 1. Wajib lolos Toggle Guard Admin
    await AttendanceStagingService.assertGuardEnabled(tenantId);

    const { dates, guru_ids, exceptions = [], skip_existing = true } = payload;
    if (!Array.isArray(dates) || dates.length === 0) {
      throw new Error('Minimal 1 tanggal KBM wajib dipilih.');
    }

    const [activeTp, activeSem] = await Promise.all([
      prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
      prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
    ]);

    if (!activeTp || !activeSem) {
      throw new Error('Tahun pelajaran atau semester aktif tidak ditemukan.');
    }

    const guruFilterSet = Array.isArray(guru_ids) && guru_ids.length > 0 ? new Set(guru_ids) : null;

    const jadwals = await prisma.jadwalKBM.findMany({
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
    });

    const { blocksByDay } = buildDailyTeacherBlocks(jadwals);

    // Index pengecualian non-hadir per (tanggal::guru_id)
    const exceptionMap = new Map<string, { status: string; catatan?: string }>();
    for (const ex of exceptions) {
      const cleanTgl = String(ex.tanggal || '').slice(0, 10);
      const cleanStatus = String(ex.status || '').toUpperCase();
      if (cleanTgl && ex.guru_id && ['SAKIT', 'IZIN', 'ALPA', 'DISPEN'].includes(cleanStatus)) {
        exceptionMap.set(`${cleanTgl}::${ex.guru_id}`, {
          status: cleanStatus,
          catatan: ex.catatan,
        });
      }
    }

    const uniqueDates = Array.from(
      new Set(dates.map((d) => String(d).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
    ).sort();

    let createdSessions = 0;
    let reconciledSessions = 0;
    let createdAbsenGuru = 0;
    let skippedExisting = 0;
    let totalHadir = 0;
    let totalExceptions = 0;
    let totalJpRecorded = 0;

    for (const dateStr of uniqueDates) {
      const hari = JS_DAY_TO_HARI[new Date(`${dateStr}T00:00:00.000Z`).getUTCDay()];
      const dayBlocks = blocksByDay.get(hari) || [];
      if (dayBlocks.length === 0) continue;

      const opFilter = await resolveKbmOperationalFilter(tenantId, dateStr);
      const dayStart = new Date(`${dateStr}T00:00:00+07:00`);
      const dayEnd = new Date(`${dateStr}T23:59:59+07:00`);

      for (const block of dayBlocks) {
        if (guruFilterSet && !guruFilterSet.has(block.guru_id)) continue;
        if (opFilter.checkSchedule({ kelas_id: block.kelas_id, mapel_id: block.mapel_id }).suspended) {
          continue;
        }

        const ex = exceptionMap.get(`${dateStr}::${block.guru_id}`);
        const finalStatus = ex ? ex.status : 'HADIR';
        const waktuMulai = parseTimeOnDateWib(dateStr, block.jam_mulai);
        const waktuSelesai = parseTimeOnDateWib(dateStr, block.jam_selesai);

        // Cek apakah SesiAbsensi untuk (kelas, mapel, tanggal) sudah ada
        const existingSesi = await prisma.sesiAbsensi.findFirst({
          where: {
            tenant_id: tenantId,
            kelas_id: block.kelas_id,
            mapel_id: block.mapel_id,
            jenis_kegiatan: 'KBM',
            tanggal: { gte: dayStart, lte: dayEnd },
          },
          select: { id: true, slot_kbm: true },
        });

        if (existingSesi) {
          const existingAg = await prisma.absenGuru.findUnique({
            where: {
              sesi_id_guru_id: {
                sesi_id: existingSesi.id,
                guru_id: block.guru_id,
              },
            },
            select: { id: true, status: true },
          });

          const existingStatusNorm = String(existingAg?.status || '').trim().toUpperCase();
          const isPlaceholderStatus = ['BELUM HADIR', 'BELUM_HADIR', 'BELUM_ABSEN', 'PENDING', ''].includes(existingStatusNorm);

          if (existingAg && !isPlaceholderStatus && skip_existing) {
            skippedExisting += 1;
            continue;
          }

          await prisma.$transaction(async (tx) => {
            await tx.sesiAbsensi.update({
              where: { id: existingSesi.id },
              data: {
                ...(existingSesi.slot_kbm ? {} : { slot_kbm: block.slot_count }),
                status: finalStatus === 'HADIR' ? 'SELESAI' : 'BATAL',
              },
            });

            if (existingAg) {
              await tx.absenGuru.update({
                where: { id: existingAg.id },
                data: {
                  status: finalStatus,
                  waktu_tap: finalStatus === 'HADIR' ? waktuMulai : null,
                  catatan: ex?.catatan || (ex ? 'Backfill Guru KBM Kurikulum (Pengecualian)' : 'Backfill Guru KBM Kurikulum'),
                },
              });
            } else {
              await tx.absenGuru.create({
                data: {
                  tenant_id: tenantId,
                  sesi_id: existingSesi.id,
                  guru_id: block.guru_id,
                  status: finalStatus,
                  waktu_tap: finalStatus === 'HADIR' ? waktuMulai : null,
                  tahun_pelajaran_id: activeTp.id,
                  semester_id: activeSem.id,
                  catatan: ex?.catatan || (ex ? 'Backfill Guru KBM Kurikulum (Pengecualian)' : 'Backfill Guru KBM Kurikulum'),
                },
              });
            }
          });

          reconciledSessions += 1;
          createdAbsenGuru += 1;
        } else {
          await prisma.$transaction(async (tx) => {
            const sesi = await tx.sesiAbsensi.create({
              data: {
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
              },
              select: { id: true },
            });

            await tx.absenGuru.create({
              data: {
                tenant_id: tenantId,
                sesi_id: sesi.id,
                guru_id: block.guru_id,
                status: finalStatus,
                waktu_tap: finalStatus === 'HADIR' ? waktuMulai : null,
                tahun_pelajaran_id: activeTp.id,
                semester_id: activeSem.id,
                catatan: ex?.catatan || (ex ? 'Backfill Guru KBM Kurikulum (Pengecualian)' : 'Backfill Guru KBM Kurikulum'),
              },
            });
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

    await Promise.all([
      cacheInvalidationService.invalidateAttendanceCache(tenantId).catch(() => null),
      cacheService.deletePattern(`academic:${tenantId}:rekap_kbm_guru:*`).catch(() => null),
    ]);

    return {
      created_sessions: createdSessions,
      reconciled_sessions: reconciledSessions,
      created_absen_guru: createdAbsenGuru,
      skipped_existing: skippedExisting,
      total_hadir: totalHadir,
      total_exceptions: totalExceptions,
      total_jp_recorded: totalJpRecorded,
    };
  }
}
