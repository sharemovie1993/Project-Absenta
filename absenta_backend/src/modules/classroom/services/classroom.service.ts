import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/utils/prisma';
import {
  getTenantNowParts,
  getTenantOffsetString,
  getTenantTimezone,
} from '@/utils/timezone.utils';
import { formatMapelUnitLabel } from '@/utils/mapel-unit-label.utils';

const DAY_OF_WEEK_TO_HARI = [
  'MINGGU',
  'SENIN',
  'SELASA',
  'RABU',
  'KAMIS',
  'JUMAT',
  'SABTU',
] as const;

function parseDateTimeInTenantTz(raw?: string | null, timezone?: string | null): Date | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  // Jika sudah membawa offset eksplisit (Z atau ±HH:mm), parse langsung
  if (/(Z|[+-]\d{2}:\d{2})$/i.test(trimmed)) {
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  // Format naive (misal dari input datetime-local "YYYY-MM-DDTHH:mm") → gunakan offset SSOT tenant
  const offset = getTenantOffsetString(timezone);
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed}:00${offset}`
    : `${trimmed}${offset}`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export interface ClassroomAttachment {
  nama: string;
  url: string;
  tipe: 'FILE' | 'LINK' | 'PERANGKAT_AJAR';
}

export interface ClassroomQuizQuestion {
  id: string;
  pertanyaan: string;
  opsi: {
    A: string;
    B: string;
    C: string;
    D: string;
    E?: string;
  };
  kunci: 'A' | 'B' | 'C' | 'D' | 'E';
  pembahasan?: string;
}

function normalizeQuizQuestions(raw: any): ClassroomQuizQuestion[] {
  if (!Array.isArray(raw)) return [];
  const validKeys = new Set(['A', 'B', 'C', 'D', 'E']);
  return raw
    .filter((q) => q && typeof q.pertanyaan === 'string' && q.pertanyaan.trim().length > 0 && q.opsi)
    .slice(0, 50)
    .map((q, idx) => {
      const opsiA = String(q.opsi?.A || '').trim().slice(0, 400);
      const opsiB = String(q.opsi?.B || '').trim().slice(0, 400);
      const opsiC = String(q.opsi?.C || '').trim().slice(0, 400);
      const opsiD = String(q.opsi?.D || '').trim().slice(0, 400);
      const opsiE = q.opsi?.E ? String(q.opsi.E).trim().slice(0, 400) : '';
      const rawKunci = String(q.kunci || 'A').trim().toUpperCase();
      const kunci = (validKeys.has(rawKunci) ? rawKunci : 'A') as 'A' | 'B' | 'C' | 'D' | 'E';
      return {
        id: String(q.id || `q_${idx + 1}`).slice(0, 40),
        pertanyaan: String(q.pertanyaan).trim().slice(0, 1000),
        opsi: {
          A: opsiA,
          B: opsiB,
          C: opsiC,
          D: opsiD,
          ...(opsiE ? { E: opsiE } : {}),
        },
        kunci,
        ...(q.pembahasan ? { pembahasan: String(q.pembahasan).trim().slice(0, 600) } : {}),
      };
    })
    .filter((q) => q.opsi.A && q.opsi.B);
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function isSafeAttachmentUrl(rawUrl: string): boolean {
  const u = rawUrl.trim();
  if (!u) return false;
  if (u === 'INTERNAL_DIGITAL_READER') return true;
  if (u.startsWith('/uploads/') && !u.includes('..')) return true;
  if (/^https?:\/\//i.test(u)) return true;
  return false;
}

function normalizeAttachments(raw: any): ClassroomAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a) => a && typeof a.url === 'string' && isSafeAttachmentUrl(a.url))
    .slice(0, 8)
    .map((a) => ({
      nama: String(a.nama || a.url).trim().slice(0, 180),
      url: String(a.url).trim().slice(0, 1000),
      tipe: a.tipe === 'FILE' || a.tipe === 'PERANGKAT_AJAR' ? a.tipe : 'LINK',
    }));
}

export interface ClassroomAcademicParams {
  tahun_pelajaran_id?: string;
  semester_id?: string;
}

async function resolveAcademicPeriod(tenantId: string, params?: ClassroomAcademicParams) {
  const requestedTpId = params?.tahun_pelajaran_id ? String(params.tahun_pelajaran_id).trim() : '';
  const requestedSemId = params?.semester_id ? String(params.semester_id).trim() : '';

  const tp = requestedTpId
    ? await prisma.tahunPelajaran.findFirst({
        where: { id: requestedTpId, tenant_id: tenantId },
        select: {
          id: true,
          tahun: true,
          is_active: true,
          Semester: {
            select: { id: true, nama_semester: true, is_active: true },
            orderBy: { is_active: 'desc' },
          },
        },
      })
    : await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: {
          id: true,
          tahun: true,
          is_active: true,
          Semester: {
            select: { id: true, nama_semester: true, is_active: true },
            orderBy: { is_active: 'desc' },
          },
        },
      });

  const semesters = tp?.Semester || [];
  const sem = requestedSemId
    ? semesters.find((s) => s.id === requestedSemId) || semesters.find((s) => s.is_active) || semesters[0] || null
    : semesters.find((s) => s.is_active) || semesters[0] || null;

  const isAcademicActive = Boolean(tp?.is_active && (sem ? sem.is_active : true));

  return {
    tpId: tp?.id || null,
    tpTahun: tp?.tahun || '-',
    semId: sem?.id || null,
    semNama: sem?.nama_semester || '-',
    isAcademicActive,
  };
}

async function getActivePeriod(tenantId: string) {
  return resolveAcademicPeriod(tenantId);
}

export class ClassroomService {
  /**
   * Daftar kartu kelas/mapel (Zero Join-Code) untuk Siswa maupun Guru Pengampu.
   */
  static async getMyCourses(
    tenantId: string,
    userId: string,
    opts?: { guru_id?: string; tahun_pelajaran_id?: string; semester_id?: string }
  ) {
    const guruIdOverride = opts?.guru_id;
    const { tpId, tpTahun, semId, semNama, isAcademicActive } = await resolveAcademicPeriod(tenantId, opts);

    const [siswa, guru] = await Promise.all([
      prisma.siswa.findFirst({
        where: { tenant_id: tenantId, user_id: userId },
        select: { id: true, kelas_id: true, nama_siswa: true, Kelas: { select: { nama_kelas: true } } },
      }),
      guruIdOverride
        ? prisma.guru.findFirst({ where: { id: guruIdOverride, tenant_id: tenantId }, select: { id: true, nama_guru: true, foto: true } })
        : prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true, nama_guru: true, foto: true } }),
    ]);

    // ── MODE SISWA ──
    if (siswa?.kelas_id && !guru) {
      const scheduleRows = await prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT DISTINCT ON (jk.mapel_id)
          jk.kelas_id,
          k.nama_kelas,
          j.nama AS jurusan_nama,
          j.singkatan AS jurusan_singkatan,
          j.warna AS jurusan_warna,
          j.logo_url AS jurusan_logo_url,
          jk.mapel_id,
          m.nama_mapel,
          m.kode_mapel,
          jk.guru_id,
          g.nama_guru,
          g.foto AS guru_foto
        FROM "JadwalKBM" jk
        INNER JOIN "Kelas" k ON k.id = jk.kelas_id
        LEFT JOIN "Jurusan" j ON j.id = k.jurusan_id
        INNER JOIN "Mapel" m ON m.id = jk.mapel_id
        LEFT JOIN "Guru" g ON g.id = jk.guru_id
        WHERE jk.tenant_id = ${tenantId}
          AND jk.kelas_id = ${siswa.kelas_id}
          ${tpId ? Prisma.sql`AND jk.tahun_pelajaran_id = ${tpId}` : Prisma.empty}
          ${semId ? Prisma.sql`AND jk.semester_id = ${semId}` : Prisma.empty}
        ORDER BY jk.mapel_id, jk.created_at DESC
      `);

      const mapelIds = scheduleRows.map((r) => String(r.mapel_id));
      const HARI_ORDER = ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU', 'MINGGU'] as const;
      const tenantTimezone = await getTenantTimezone(tenantId);
      const { dayOfWeek } = getTenantNowParts(tenantTimezone);
      const todayHari = DAY_OF_WEEK_TO_HARI[dayOfWeek] || 'SENIN';

      const nowDate = new Date();
      const [items, mySubmissions, latestJurnal, weeklySlots, meetingCounts] = await Promise.all([
        mapelIds.length > 0
          ? prisma.classroomItem.findMany({
              where: {
                tenant_id: tenantId,
                kelas_id: siswa.kelas_id,
                mapel_id: { in: mapelIds },
                status: 'PUBLISHED',
                OR: [{ published_at: null }, { published_at: { lte: nowDate } }],
                ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
                ...(semId ? { semester_id: semId } : {}),
              },
              select: { id: true, mapel_id: true, tipe: true, wajib_kumpul: true, judul: true, tenggat_waktu: true, created_at: true },
              orderBy: { created_at: 'desc' },
            })
          : Promise.resolve([]),
        prisma.classroomSubmission.findMany({
          where: { tenant_id: tenantId, siswa_id: siswa.id },
          select: { item_id: true, status: true, nilai: true },
        }),
        mapelIds.length > 0
          ? prisma.$queryRaw<any[]>(Prisma.sql`
              SELECT DISTINCT ON (s.mapel_id)
                s.mapel_id,
                pm.judul_materi,
                s.tanggal
              FROM "SesiAbsensi" s
              INNER JOIN "ProgresMateri" pm ON pm.sesi_id = s.id
              WHERE s.tenant_id = ${tenantId}
                AND s.kelas_id = ${siswa.kelas_id}
                AND s.mapel_id IN (${Prisma.join(mapelIds)})
                ${tpId ? Prisma.sql`AND s.tahun_pelajaran_id = ${tpId}` : Prisma.empty}
                ${semId ? Prisma.sql`AND s.semester_id = ${semId}` : Prisma.empty}
              ORDER BY s.mapel_id, s.tanggal DESC
            `).catch(() => [])
          : Promise.resolve([]),
        mapelIds.length > 0
          ? prisma.jadwalKBM.findMany({
              where: {
                tenant_id: tenantId,
                kelas_id: siswa.kelas_id,
                mapel_id: { in: mapelIds },
                ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
                ...(semId ? { semester_id: semId } : {}),
              },
              select: { mapel_id: true, hari: true, jam_mulai: true, jam_selesai: true },
            })
          : Promise.resolve([]),
        mapelIds.length > 0
          ? prisma.$queryRaw<any[]>(Prisma.sql`
              SELECT s.mapel_id, COUNT(*)::int AS total_meetings
              FROM "SesiAbsensi" s
              WHERE s.tenant_id = ${tenantId}
                AND s.kelas_id = ${siswa.kelas_id}
                AND s.mapel_id IN (${Prisma.join(mapelIds)})
                AND s.jenis_kegiatan = 'KBM'
                AND s.status <> 'MENDATANG'
                ${tpId ? Prisma.sql`AND s.tahun_pelajaran_id = ${tpId}` : Prisma.empty}
                ${semId ? Prisma.sql`AND s.semester_id = ${semId}` : Prisma.empty}
              GROUP BY s.mapel_id
            `).catch(() => [])
          : Promise.resolve([]),
      ]);

      const subMap = new Map(mySubmissions.map((s) => [s.item_id, s]));
      const jurnalMap = new Map(latestJurnal.map((j) => [String(j.mapel_id), j]));
      const meetingCountMap = new Map(meetingCounts.map((m) => [String(m.mapel_id), Number(m.total_meetings || 0)]));

      const scheduleMetaMap = new Map<
        string,
        { days: Set<string>; todayStarts: string[]; todayEnds: string[] }
      >();
      for (const slot of weeklySlots) {
        if (!slot.mapel_id) continue;
        const mId = String(slot.mapel_id);
        let entry = scheduleMetaMap.get(mId);
        if (!entry) {
          entry = { days: new Set<string>(), todayStarts: [], todayEnds: [] };
          scheduleMetaMap.set(mId, entry);
        }
        const h = String(slot.hari);
        entry.days.add(h);
        if (h === todayHari) {
          if (slot.jam_mulai) entry.todayStarts.push(String(slot.jam_mulai));
          if (slot.jam_selesai) entry.todayEnds.push(String(slot.jam_selesai));
        }
      }

      const courses = scheduleRows
        .map((r) => {
          const mId = String(r.mapel_id);
          const courseItems = items.filter((i) => i.mapel_id === mId);
          const tasks = courseItems.filter((i) => i.tipe === 'TUGAS' && i.wajib_kumpul !== false);
          const pendingTasks = tasks.filter((t) => !subMap.has(t.id));
          const nextDeadline = pendingTasks
            .filter((t) => t.tenggat_waktu)
            .sort((a, b) => new Date(a.tenggat_waktu!).getTime() - new Date(b.tenggat_waktu!).getTime())[0];
          const j = jurnalMap.get(mId);
          const schedMeta = scheduleMetaMap.get(mId);
          const scheduleDays = schedMeta
            ? Array.from(schedMeta.days).sort(
                (a, b) =>
                  HARI_ORDER.indexOf(a as (typeof HARI_ORDER)[number]) -
                  HARI_ORDER.indexOf(b as (typeof HARI_ORDER)[number])
              )
            : [];
          const isToday = schedMeta ? schedMeta.days.has(todayHari) : false;
          const sortedStarts = schedMeta ? [...schedMeta.todayStarts].sort() : [];
          const sortedEnds = schedMeta ? [...schedMeta.todayEnds].sort() : [];
          const todayTimeRange =
            isToday && sortedStarts.length > 0
              ? `${sortedStarts[0]}–${sortedEnds[sortedEnds.length - 1] || sortedStarts[0]}`
              : null;

          return {
            kelas_id: String(r.kelas_id),
            nama_kelas: String(r.nama_kelas),
            jurusan_nama: r.jurusan_nama ? String(r.jurusan_nama) : null,
            jurusan_singkatan: r.jurusan_singkatan ? String(r.jurusan_singkatan) : null,
            jurusan_warna: r.jurusan_warna ? String(r.jurusan_warna) : null,
            jurusan_logo_url: r.jurusan_logo_url ? String(r.jurusan_logo_url) : null,
            mapel_id: mId,
            nama_mapel: String(r.nama_mapel),
            kode_mapel: r.kode_mapel ? String(r.kode_mapel) : null,
            guru_id: r.guru_id ? String(r.guru_id) : null,
            nama_guru: r.nama_guru ? String(r.nama_guru) : 'Guru Pengampu',
            guru_foto: r.guru_foto ? String(r.guru_foto) : null,
            total_items: courseItems.length,
            total_tasks: tasks.length,
            pending_tasks: pendingTasks.length,
            ungraded_count: 0,
            total_siswa: 0,
            next_deadline: nextDeadline?.tenggat_waktu ? nextDeadline.tenggat_waktu.toISOString() : null,
            next_deadline_title: nextDeadline?.judul || null,
            last_material: j?.judul_materi ? String(j.judul_materi) : courseItems[0]?.judul || null,
            is_today: isToday,
            today_time_range: todayTimeRange,
            schedule_days: scheduleDays,
            total_meetings: meetingCountMap.get(mId) || 0,
          };
        })
        .sort((a, b) => b.pending_tasks - a.pending_tasks || a.nama_mapel.localeCompare(b.nama_mapel));

      return {
        role_mode: 'siswa' as const,
        tahun_pelajaran_id: tpId,
        tahun_pelajaran: tpTahun,
        semester_id: semId,
        semester: semNama,
        is_academic_active: isAcademicActive,
        today_hari: todayHari,
        courses,
      };
    }

    // ── MODE GURU ──
    if (guru) {
      const scheduleRows = await prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT DISTINCT ON (jk.kelas_id, jk.mapel_id)
          jk.kelas_id,
          k.nama_kelas,
          k.tingkat,
          j.nama AS jurusan_nama,
          j.singkatan AS jurusan_singkatan,
          j.warna AS jurusan_warna,
          j.logo_url AS jurusan_logo_url,
          jk.mapel_id,
          m.nama_mapel,
          m.kode_mapel,
          up.nama_unit AS unit_nama
        FROM "JadwalKBM" jk
        INNER JOIN "Kelas" k ON k.id = jk.kelas_id
        LEFT JOIN "Jurusan" j ON j.id = k.jurusan_id
        INNER JOIN "Mapel" m ON m.id = jk.mapel_id
        LEFT JOIN "UnitPengajaran" up ON up.id = jk.unit_pengajaran_id
        WHERE jk.tenant_id = ${tenantId}
          AND (jk.guru_id = ${guru.id} OR jk.guru_pelaksana_id = ${guru.id} OR up.guru_id = ${guru.id})
          ${tpId ? Prisma.sql`AND jk.tahun_pelajaran_id = ${tpId}` : Prisma.empty}
          ${semId ? Prisma.sql`AND jk.semester_id = ${semId}` : Prisma.empty}
        ORDER BY jk.kelas_id, jk.mapel_id, (CASE WHEN up.nama_unit IS NOT NULL THEN 0 ELSE 1 END), jk.created_at DESC
      `);

      const kelasIds = Array.from(new Set(scheduleRows.map((r) => String(r.kelas_id))));
      const [items, siswaCounts, guruMeetingCounts] = await Promise.all([
        prisma.classroomItem.findMany({
          where: {
            tenant_id: tenantId,
            guru_id: guru.id,
            status: 'PUBLISHED',
            ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
            ...(semId ? { semester_id: semId } : {}),
          },
          include: {
            Submissions: { select: { status: true } },
          },
          orderBy: { created_at: 'desc' },
        }),
        kelasIds.length > 0
          ? prisma.siswa.groupBy({
              by: ['kelas_id'],
              where: { tenant_id: tenantId, status: 'AKTIF', kelas_id: { in: kelasIds } },
              _count: { id: true },
            })
          : Promise.resolve([]),
        kelasIds.length > 0
          ? prisma.$queryRaw<any[]>(Prisma.sql`
              SELECT s.kelas_id, s.mapel_id, COUNT(*)::int AS total_meetings
              FROM "SesiAbsensi" s
              LEFT JOIN "UnitPengajaran" up ON up.id = s.unit_pengajaran_id
              WHERE s.tenant_id = ${tenantId}
                AND s.kelas_id IN (${Prisma.join(kelasIds)})
                AND (s.guru_id = ${guru.id} OR s.guru_pelaksana_id = ${guru.id} OR up.guru_id = ${guru.id})
                AND s.jenis_kegiatan = 'KBM'
                AND s.status <> 'MENDATANG'
                ${tpId ? Prisma.sql`AND s.tahun_pelajaran_id = ${tpId}` : Prisma.empty}
                ${semId ? Prisma.sql`AND s.semester_id = ${semId}` : Prisma.empty}
              GROUP BY s.kelas_id, s.mapel_id
            `).catch(() => [])
          : Promise.resolve([]),
      ]);

      const countMap = new Map(siswaCounts.map((c) => [String(c.kelas_id), c._count.id]));
      const guruMeetingMap = new Map(
        guruMeetingCounts.map((m) => [`${m.kelas_id}::${m.mapel_id}`, Number(m.total_meetings || 0)])
      );

      const courses = scheduleRows.map((r) => {
        const kId = String(r.kelas_id);
        const mId = String(r.mapel_id);
        const courseItems = items.filter((i) => i.kelas_id === kId && i.mapel_id === mId);
        const tasks = courseItems.filter((i) => i.tipe === 'TUGAS' && i.wajib_kumpul !== false);
        const ungradedCount = tasks.reduce(
          (acc, t) => acc + t.Submissions.filter((s) => s.status === 'DISERAHKAN' || s.status === 'TERLAMBAT').length,
          0
        );

        return {
          kelas_id: kId,
          nama_kelas: String(r.nama_kelas),
          tingkat: r.tingkat != null ? Number(r.tingkat) : null,
          jurusan_nama: r.jurusan_nama ? String(r.jurusan_nama) : null,
          jurusan_singkatan: r.jurusan_singkatan ? String(r.jurusan_singkatan) : null,
          jurusan_warna: r.jurusan_warna ? String(r.jurusan_warna) : null,
          jurusan_logo_url: r.jurusan_logo_url ? String(r.jurusan_logo_url) : null,
          mapel_id: mId,
          nama_mapel: formatMapelUnitLabel(String(r.nama_mapel), r.unit_nama ? String(r.unit_nama) : null),
          unit_nama: r.unit_nama ? String(r.unit_nama) : null,
          kode_mapel: r.kode_mapel ? String(r.kode_mapel) : null,
          guru_id: guru.id,
          nama_guru: guru.nama_guru,
          guru_foto: guru.foto || null,
          total_items: courseItems.length,
          total_tasks: tasks.length,
          pending_tasks: 0,
          ungraded_count: ungradedCount,
          total_siswa: countMap.get(kId) || 0,
          next_deadline: null as string | null,
          next_deadline_title: null as string | null,
          last_material: courseItems[0]?.judul || null,
          total_meetings: guruMeetingMap.get(`${kId}::${mId}`) || 0,
        };
      }).sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas) || a.nama_mapel.localeCompare(b.nama_mapel));

      return {
        role_mode: 'guru' as const,
        tahun_pelajaran_id: tpId,
        tahun_pelajaran: tpTahun,
        semester_id: semId,
        semester: semNama,
        is_academic_active: isAcademicActive,
        courses,
      };
    }

    return {
      role_mode: 'siswa' as const,
      tahun_pelajaran_id: tpId,
      tahun_pelajaran: tpTahun,
      semester_id: semId,
      semester: semNama,
      is_academic_active: isAcademicActive,
      courses: [],
    };
  }

  /**
   * Detail Ruang Kelas Digital: Aliran (Stream), Tugas & Materi, Jurnal KBM, Perangkat Ajar, CBT, dan Progres Siswa.
   */
  static async getCourseStream(
    tenantId: string,
    userId: string,
    kelasId: string,
    mapelId: string,
    opts?: ClassroomAcademicParams
  ) {
    const { tpId, semId, isAcademicActive } = await resolveAcademicPeriod(tenantId, opts);

    const [siswa, guru, kelasRow, mapelRow, jadwalRow] = await Promise.all([
      prisma.siswa.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true, kelas_id: true } }),
      prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true, nama_guru: true } }),
      prisma.kelas.findFirst({ where: { id: kelasId, tenant_id: tenantId }, select: { id: true, nama_kelas: true } }),
      prisma.mapel.findFirst({ where: { id: mapelId, tenant_id: tenantId }, select: { id: true, nama_mapel: true, kode_mapel: true } }),
      prisma.jadwalKBM.findFirst({
        where: {
          tenant_id: tenantId,
          kelas_id: kelasId,
          mapel_id: mapelId,
          ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
          ...(semId ? { semester_id: semId } : {}),
        },
        include: { Guru: { select: { id: true, nama_guru: true, foto: true } } },
      }),
    ]);

    if (!kelasRow || !mapelRow) {
      throw new Error('Ruang kelas atau mata pelajaran tidak ditemukan.');
    }

    const isStudent = Boolean(siswa && !guru);
    // Hardening IDOR: siswa hanya boleh mengakses ruang kelas milik rombelnya sendiri
    if (isStudent && siswa?.kelas_id && siswa.kelas_id !== kelasId) {
      throw new Error('Anda tidak memiliki akses ke ruang kelas ini.');
    }
    const totalSiswaKelas = await prisma.siswa.count({
      where: { tenant_id: tenantId, kelas_id: kelasId, status: 'AKTIF' },
    });

    const nowDate = new Date();
    const [items, kbmSessions, perangkatAjar, cbtExamsRaw, atpRecords, kbmTelemetryRows, classAbsRows] = await Promise.all([
      prisma.classroomItem.findMany({
        where: {
          tenant_id: tenantId,
          kelas_id: kelasId,
          mapel_id: mapelId,
          ...(isStudent
            ? {
                status: 'PUBLISHED',
                OR: [{ published_at: null }, { published_at: { lte: nowDate } }],
              }
            : {
                status: { in: ['PUBLISHED', 'DRAFT'] },
              }),
          ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
          ...(semId ? { semester_id: semId } : {}),
        },
        include: {
          Submissions: isStudent && siswa
            ? { where: { siswa_id: siswa.id } }
            : { select: { id: true, status: true, nilai: true } },
          Comments: {
            where: { is_deleted: false },
            orderBy: { created_at: 'asc' },
            take: 30,
          },
          ReadReceipts: isStudent && siswa
            ? { where: { siswa_id: siswa.id }, select: { read_at: true } }
            : { select: { siswa_id: true } },
        },
        orderBy: [{ is_pinned: 'desc' }, { created_at: 'desc' }],
        take: 60,
      }),

      // Riwayat Jurnal KBM (ProgresMateri) untuk otomatis mengisi Aliran Materi
      prisma.sesiAbsensi.findMany({
        where: {
          tenant_id: tenantId,
          kelas_id: kelasId,
          mapel_id: mapelId,
          jenis_kegiatan: 'KBM',
          ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
          ...(semId ? { semester_id: semId } : {}),
          ProgresMateri: { isNot: null },
        },
        select: {
          id: true,
          tanggal: true,
          status: true,
          ProgresMateri: {
            select: {
              id: true,
              judul_materi: true,
              deskripsi: true,
              mode_pelaksanaan: true,
              instruksi_tugas: true,
              file_tugas_url: true,
              referensi_json: true,
              perangkat_ajar_id: true,
            },
          },
        },
        orderBy: { tanggal: 'desc' },
        take: 20,
      }),

      // Perangkat Ajar / Bahan Ajar milik mapel ini (termasuk PROTA, PROMES, ATP, MODUL_AJAR, KKTP)
      prisma.perangkatAjar.findMany({
        where: {
          tenant_id: tenantId,
          mapel_id: mapelId,
          ...(jadwalRow?.Guru?.id ? { guru_id: jadwalRow.Guru.id } : {}),
          ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
          ...(semId ? { semester_id: semId } : {}),
        },
        select: { id: true, judul: true, jenis: true, file_url: true, fase: true, total_alokasi_jp: true, created_at: true },
        orderBy: { created_at: 'desc' },
        take: 25,
      }),

      // Jadwal CBT terkait mapel ini (+ status & nilai siswa / partisipasi kelas)
      prisma.cbtJadwalUjian.findMany({
        where: {
          tenant_id: tenantId,
          ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
          ...(semId ? { semester_id: semId } : {}),
          BankSoal: { mapel_id: mapelId },
        },
        select: {
          id: true,
          nama_sesi: true,
          tanggal_mulai: true,
          tanggal_selesai: true,
          durasi_menit: true,
          status: true,
          target_kelas_ids: true,
          Peserta: isStudent && siswa
            ? {
                where: { siswa_id: siswa.id },
                select: { status: true, nilai_akhir: true },
                take: 1,
              }
            : {
                where: { Siswa: { kelas_id: kelasId } },
                select: { status: true, nilai_akhir: true },
              },
        },
        orderBy: { tanggal_mulai: 'desc' },
        take: 15,
      }).catch(() => []),

      // Peta Kurikulum ATP & Tujuan Pembelajaran (Opsional — hanya tampil jika guru menyusun ATP)
      prisma.alurTujuanPembelajaran.findMany({
        where: {
          tenant_id: tenantId,
          mapel_id: mapelId,
          ...(jadwalRow?.Guru?.id ? { guru_id: jadwalRow.Guru.id } : {}),
          ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
          ...(semId ? { semester_id: semId } : {}),
        },
        select: {
          id: true,
          nama_atp: true,
          fase: true,
          total_alokasi_jp: true,
          TujuanPembelajaran: {
            select: {
              id: true,
              kode_tp: true,
              judul_materi: true,
              deskripsi_tp: true,
              alokasi_jp: true,
              urutan: true,
              is_completed: true,
            },
            orderBy: { urutan: 'asc' },
          },
        },
        orderBy: { created_at: 'desc' },
        take: 5,
      }).catch(() => []),

      // Telemetri Total Pertemuan Fisik KBM & Kelengkapan Jurnal (Read-Only dari SesiAbsensi)
      prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COUNT(*)::int AS total_meetings,
          COUNT(pm.id)::int AS jurnal_filled_count,
          MAX(s.tanggal) AS last_meeting_date
        FROM "SesiAbsensi" s
        LEFT JOIN "ProgresMateri" pm ON pm.sesi_id = s.id
        WHERE s.tenant_id = ${tenantId}
          AND s.kelas_id = ${kelasId}
          AND s.mapel_id = ${mapelId}
          AND s.jenis_kegiatan = 'KBM'
          AND s.status <> 'MENDATANG'
          ${tpId ? Prisma.sql`AND s.tahun_pelajaran_id = ${tpId}` : Prisma.empty}
          ${semId ? Prisma.sql`AND s.semester_id = ${semId}` : Prisma.empty}
      `).catch(() => []),

      // Rata-rata Kehadiran Kelas pada Mapel ini (untuk Guru)
      !isStudent
        ? prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              COUNT(*) FILTER (WHERE a.status IN ('HADIR', 'TERLAMBAT'))::int AS hadir,
              COUNT(*)::int AS total
            FROM "AbsenSiswa" a
            INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
            WHERE a.tenant_id = ${tenantId}
              AND s.kelas_id = ${kelasId}
              AND s.mapel_id = ${mapelId}
              AND s.jenis_kegiatan = 'KBM'
              AND s.status <> 'MENDATANG'
              ${tpId ? Prisma.sql`AND s.tahun_pelajaran_id = ${tpId}` : Prisma.empty}
              ${semId ? Prisma.sql`AND s.semester_id = ${semId}` : Prisma.empty}
          `).catch(() => [])
        : Promise.resolve([]),
    ]);

    const kbmTel = kbmTelemetryRows[0] || {};
    const totalMeetings = Number(kbmTel.total_meetings || 0);
    const jurnalFilledCount = Number(kbmTel.jurnal_filled_count || 0);
    const lastMeetingDate = kbmTel.last_meeting_date ? new Date(kbmTel.last_meeting_date).toISOString() : null;
    const classAbs = classAbsRows[0] || {};
    const classTotalAbs = Number(classAbs.total || 0);
    const classAvgHadirPct = classTotalAbs > 0 ? round1((Number(classAbs.hadir || 0) / classTotalAbs) * 100) : null;
    let myHadirCount: number | null = null;
    let myTotalAbsen: number | null = null;

    // Hitung progres pribadi siswa di mapel ini
    let myProgress: {
      hadir_pct: number | null;
      alpa_count: number;
      tasks_completed: number;
      tasks_total: number;
      avg_task_score: number | null;
      rapor_nilai: number | null;
    } | null = null;

    if (isStudent && siswa) {
      const [absRows, nilaiRow] = await Promise.all([
        prisma.$queryRaw<any[]>(Prisma.sql`
          SELECT
            COUNT(*) FILTER (WHERE a.status IN ('HADIR', 'TERLAMBAT'))::int AS hadir,
            COUNT(*) FILTER (WHERE a.status = 'ALPA')::int AS alpa,
            COUNT(*)::int AS total
          FROM "AbsenSiswa" a
          INNER JOIN "SesiAbsensi" s ON s.id = a.sesi_id
          WHERE a.tenant_id = ${tenantId}
            AND a.siswa_id = ${siswa.id}
            AND s.kelas_id = ${kelasId}
            AND s.mapel_id = ${mapelId}
            AND s.jenis_kegiatan = 'KBM'
            AND s.status <> 'MENDATANG'
            ${tpId ? Prisma.sql`AND s.tahun_pelajaran_id = ${tpId}` : Prisma.empty}
            ${semId ? Prisma.sql`AND s.semester_id = ${semId}` : Prisma.empty}
        `).catch(() => []),
        tpId
          ? prisma.nilaiSiswa.findFirst({
              where: {
                tenant_id: tenantId,
                siswa_id: siswa.id,
                mapel_id: mapelId,
                tahun_pelajaran_id: tpId,
                ...(semId ? { semester_id: semId } : {}),
              },
              select: { nilai_rapor_final: true, rata_rata_sumatif: true, nilai: true },
            })
          : Promise.resolve(null),
      ]);

      const abs = absRows[0] || {};
      const totalAbs = Number(abs.total || 0);
      myHadirCount = Number(abs.hadir || 0);
      myTotalAbsen = totalAbs;
      const tasks = items.filter((i) => i.tipe === 'TUGAS' && i.wajib_kumpul !== false);
      const submittedTasks = tasks.filter((t) => t.Submissions.length > 0);
      const gradedScores = submittedTasks
        .map((t) => (t.Submissions[0] as any)?.nilai)
        .filter((n): n is number => typeof n === 'number');

      const raporVal = nilaiRow?.nilai_rapor_final ?? nilaiRow?.rata_rata_sumatif ?? (nilaiRow?.nilai && nilaiRow.nilai > 0 ? nilaiRow.nilai : null);

      myProgress = {
        hadir_pct: totalAbs > 0 ? round1((Number(abs.hadir || 0) / totalAbs) * 100) : null,
        alpa_count: Number(abs.alpa || 0),
        tasks_completed: submittedTasks.length,
        tasks_total: tasks.length,
        avg_task_score: gradedScores.length > 0 ? round1(gradedScores.reduce((a, b) => a + b, 0) / gradedScores.length) : null,
        rapor_nilai: raporVal != null ? round1(Number(raporVal)) : null,
      };
    }

    // Tarik foto profil pengirim komentar secara batch (Guru / Siswa) agar PersonPhoto tampil penuh
    const commentUserIds = Array.from(
      new Set(items.flatMap((it) => it.Comments.map((c) => c.user_id)).filter(Boolean))
    );
    const commentPhotoMap = new Map<string, string | null>();
    if (commentUserIds.length > 0) {
      const [gPhotos, sPhotos] = await Promise.all([
        prisma.guru.findMany({ where: { user_id: { in: commentUserIds } }, select: { user_id: true, foto: true } }),
        prisma.siswa.findMany({ where: { user_id: { in: commentUserIds } }, select: { user_id: true, foto: true } }),
      ]);
      for (const g of gPhotos) if (g.user_id) commentPhotoMap.set(g.user_id, g.foto || null);
      for (const s of sPhotos) if (s.user_id && !commentPhotoMap.has(s.user_id)) commentPhotoMap.set(s.user_id, s.foto || null);
    }

    const nowMs = nowDate.getTime();
    const formattedItems = items.map((item) => {
      const subs = item.Submissions as any[];
      const reads = (item as any).ReadReceipts as any[] | undefined;
      const mySub = isStudent ? subs[0] || null : null;
      const rawQuiz = normalizeQuizQuestions((item as any).quiz_questions_json);
      // Kunci jawaban & pembahasan HANYA dikirim ke Guru — tidak pernah dibocorkan ke Siswa (mencegah bocor ke teman)
      const canSeeAnswerKey = !isStudent;
      const safeQuiz = rawQuiz.map((q) => ({
        id: q.id,
        pertanyaan: q.pertanyaan,
        opsi: q.opsi,
        ...(canSeeAnswerKey ? { kunci: q.kunci, pembahasan: q.pembahasan } : {}),
      }));
      return {
        id: item.id,
        tipe: item.tipe as 'PENGUMUMAN' | 'MATERI' | 'TUGAS',
        topik: item.topik || null,
        status: item.status as 'PUBLISHED' | 'DRAFT',
        published_at: item.published_at ? item.published_at.toISOString() : null,
        is_scheduled: Boolean(item.status === 'PUBLISHED' && item.published_at && item.published_at.getTime() > nowMs),
        judul: item.judul,
        deskripsi: item.deskripsi,
        lampiran: normalizeAttachments(item.lampiran_json),
        perangkat_ajar_id: item.perangkat_ajar_id || null,
        wajib_kumpul: item.tipe === 'TUGAS' && item.wajib_kumpul !== false,
        quiz_questions: safeQuiz,
        tenggat_waktu: item.tenggat_waktu ? item.tenggat_waktu.toISOString() : null,
        izinkan_terlambat: item.izinkan_terlambat,
        skor_maksimal: item.skor_maksimal,
        target_sumatif_slot: item.target_sumatif_slot,
        is_pinned: item.is_pinned,
        created_at: item.created_at.toISOString(),
        my_read_at: isStudent && reads?.[0]?.read_at ? reads[0].read_at.toISOString() : null,
        read_count: !isStudent ? (reads?.length || 0) : null,
        my_submission: mySub,
        submission_stats: !isStudent
          ? {
              submitted: subs.length,
              graded: subs.filter((s) => s.status === 'DINILAI').length,
              total_siswa: totalSiswaKelas,
            }
          : null,
        comments: item.Comments.map((c) => ({
          id: c.id,
          author_role: c.author_role,
          author_name: c.author_name,
          author_foto: commentPhotoMap.get(c.user_id) || null,
          isi: c.isi,
          created_at: c.created_at.toISOString(),
        })),
      };
    });

    return {
      role_mode: isStudent ? ('siswa' as const) : ('guru' as const),
      is_academic_active: isAcademicActive,
      course: {
        kelas_id: kelasRow.id,
        nama_kelas: kelasRow.nama_kelas,
        mapel_id: mapelRow.id,
        nama_mapel: mapelRow.nama_mapel,
        kode_mapel: mapelRow.kode_mapel,
        guru_id: jadwalRow?.Guru?.id || guru?.id || null,
        nama_guru: jadwalRow?.Guru?.nama_guru || guru?.nama_guru || 'Guru Pengampu',
        guru_foto: jadwalRow?.Guru?.foto || null,
        total_siswa: totalSiswaKelas,
      },
      items: formattedItems,
      kbm_progress: {
        total_meetings: totalMeetings,
        jurnal_filled_count: jurnalFilledCount,
        last_meeting_date: lastMeetingDate,
        class_avg_hadir_pct: classAvgHadirPct,
        my_hadir_count: myHadirCount,
        my_total_absen: myTotalAbsen,
      },
      kbm_sessions: kbmSessions.map((s, idx) => ({
        sesi_id: s.id,
        pertemuan_ke: Math.max(1, jurnalFilledCount - idx),
        tanggal: s.tanggal.toISOString(),
        status: s.status,
        judul_materi: s.ProgresMateri?.judul_materi || 'Pertemuan KBM',
        deskripsi: s.ProgresMateri?.deskripsi || null,
        mode_pelaksanaan: s.ProgresMateri?.mode_pelaksanaan || 'TATAP_MUKA',
        instruksi_tugas: s.ProgresMateri?.instruksi_tugas || null,
        file_tugas_url: s.ProgresMateri?.file_tugas_url || null,
        referensi: Array.isArray(s.ProgresMateri?.referensi_json) ? s.ProgresMateri?.referensi_json : [],
      })),
      perangkat_ajar: (() => {
        if (!isStudent) return perangkatAjar;
        // Isolasi ketat siswa: hanya tampilkan modul yang benar-benar dibagikan ke kelas ini
        const sharedIds = new Set<string>();
        for (const it of items) {
          if (it.perangkat_ajar_id) sharedIds.add(it.perangkat_ajar_id);
        }
        for (const s of kbmSessions) {
          if (s.ProgresMateri?.perangkat_ajar_id) sharedIds.add(s.ProgresMateri.perangkat_ajar_id);
        }
        return perangkatAjar.filter((p) => sharedIds.has(p.id));
      })(),
      curriculum_roadmap: (() => {
        const visiblePerangkat = (() => {
          if (!isStudent) return perangkatAjar;
          const sharedIds = new Set<string>();
          for (const it of items) {
            if (it.perangkat_ajar_id) sharedIds.add(it.perangkat_ajar_id);
          }
          for (const s of kbmSessions) {
            if (s.ProgresMateri?.perangkat_ajar_id) sharedIds.add(s.ProgresMateri.perangkat_ajar_id);
          }
          return perangkatAjar.filter((p) => sharedIds.has(p.id));
        })();
        const protaPromesDocs = visiblePerangkat
          .filter((p) => ['PROTA', 'PROMES', 'ATP', 'KKTP'].includes(String(p.jenis || '').toUpperCase()))
          .map((p) => ({
            id: p.id,
            judul: p.judul,
            jenis: p.jenis,
            file_url: p.file_url,
            total_alokasi_jp: Number(p.total_alokasi_jp || 0),
          }));
        const atpList = (atpRecords as any[]).map((a) => ({
          id: a.id,
          nama_atp: a.nama_atp,
          fase: a.fase,
          total_alokasi_jp: Number(a.total_alokasi_jp || 0),
          tujuan: (a.TujuanPembelajaran || []).map((t: any) => ({
            id: t.id,
            kode_tp: t.kode_tp,
            judul_materi: t.judul_materi,
            deskripsi_tp: t.deskripsi_tp,
            alokasi_jp: Number(t.alokasi_jp || 0),
            urutan: Number(t.urutan || 1),
            is_completed: Boolean(t.is_completed),
          })),
        }));
        const totalJpFromAtp = atpList.reduce((acc, a) => acc + a.total_alokasi_jp, 0);
        const totalJpFromDocs = protaPromesDocs.reduce((acc, d) => acc + d.total_alokasi_jp, 0);
        return {
          has_plan: protaPromesDocs.length > 0 || atpList.length > 0,
          total_alokasi_jp: totalJpFromAtp > 0 ? totalJpFromAtp : totalJpFromDocs,
          prota_promes_docs: protaPromesDocs,
          atp_list: atpList,
        };
      })(),
      cbt_exams: (cbtExamsRaw as any[])
        .filter((c) => {
          const targets = Array.isArray(c.target_kelas_ids) ? c.target_kelas_ids : [];
          return targets.length === 0 || targets.includes(kelasId);
        })
        .map((c: any) => {
          const pesertaList: any[] = Array.isArray(c.Peserta) ? c.Peserta : [];
          const myPeserta = isStudent ? pesertaList[0] || null : null;
          const finishedList = !isStudent ? pesertaList.filter((p) => p.status === 'FINISHED') : [];
          const finishedScores = finishedList
            .map((p) => Number(p.nilai_akhir))
            .filter((n) => Number.isFinite(n));
          const classAvgScore =
            finishedScores.length > 0
              ? round1(finishedScores.reduce((acc, v) => acc + v, 0) / finishedScores.length)
              : null;

          return {
            id: c.id,
            nama_sesi: c.nama_sesi,
            waktu_mulai: c.tanggal_mulai ? new Date(c.tanggal_mulai).toISOString() : '',
            waktu_selesai: c.tanggal_selesai ? new Date(c.tanggal_selesai).toISOString() : '',
            durasi_menit: c.durasi_menit,
            status_sesi: c.status || 'TERJADWAL',
            my_status: myPeserta ? String(myPeserta.status) : null,
            my_score: myPeserta && myPeserta.status === 'FINISHED' ? round1(Number(myPeserta.nilai_akhir || 0)) : null,
            class_finished_count: finishedList.length,
            class_avg_score: classAvgScore,
          };
        }),
      my_progress: myProgress,
    };
  }

  /**
   * Guru membuat Pengumuman / Materi / Tugas (mendukung broadcast multi-kelas sekaligus).
   */
  static async createItems(
    tenantId: string,
    userId: string,
    payload: {
      kelas_ids: string[];
      mapel_id: string;
      tipe: 'PENGUMUMAN' | 'MATERI' | 'TUGAS';
      topik?: string | null;
      judul: string;
      deskripsi?: string;
      lampiran?: ClassroomAttachment[];
      perangkat_ajar_id?: string | null;
      source_item_id?: string | null;
      wajib_kumpul?: boolean;
      quiz_questions?: ClassroomQuizQuestion[];
      tenggat_waktu?: string | null;
      published_at?: string | null;
      status?: 'PUBLISHED' | 'DRAFT';
      izinkan_terlambat?: boolean;
      skor_maksimal?: number;
      target_sumatif_slot?: number | null;
      is_pinned?: boolean;
    }
  ) {
    const guru = await prisma.guru.findFirst({
      where: { tenant_id: tenantId, user_id: userId },
      select: { id: true },
    });
    if (!guru) throw new Error('Hanya guru pengampu yang dapat membuat konten Classroom.');

    const kelasIds = Array.from(new Set((payload.kelas_ids || []).filter(Boolean)));
    if (kelasIds.length === 0 || !payload.mapel_id) {
      throw new Error('Kelas tujuan dan mata pelajaran wajib dipilih.');
    }
    const judul = String(payload.judul || '').trim();
    if (!judul) throw new Error('Judul wajib diisi.');

    const tipe = ['PENGUMUMAN', 'MATERI', 'TUGAS'].includes(String(payload.tipe).toUpperCase())
      ? (String(payload.tipe).toUpperCase() as 'PENGUMUMAN' | 'MATERI' | 'TUGAS')
      : 'TUGAS';
    const nextStatus = payload.status === 'DRAFT' ? 'DRAFT' : 'PUBLISHED';
    const cleanTopik = payload.topik ? String(payload.topik).trim().slice(0, 120) : null;

    const [{ tpId, semId }, tenantTimezone] = await Promise.all([
      getActivePeriod(tenantId),
      getTenantTimezone(tenantId),
    ]);
    const lampiran = normalizeAttachments(payload.lampiran);
    const quizQuestions = tipe === 'TUGAS' ? normalizeQuizQuestions(payload.quiz_questions) : [];
    const wajibKumpul = tipe === 'TUGAS' ? (quizQuestions.length > 0 ? true : payload.wajib_kumpul !== false) : false;
    const tenggat = parseDateTimeInTenantTz(payload.tenggat_waktu, tenantTimezone);
    const publishedAt = nextStatus === 'PUBLISHED' ? parseDateTimeInTenantTz(payload.published_at, tenantTimezone) : null;
    const slot =
      wajibKumpul && payload.target_sumatif_slot && [1, 2, 3, 4].includes(Number(payload.target_sumatif_slot))
        ? Number(payload.target_sumatif_slot)
        : null;

    const created = await prisma.$transaction(
      kelasIds.map((kelasId) =>
        prisma.classroomItem.create({
          data: {
            tenant_id: tenantId,
            guru_id: guru.id,
            kelas_id: kelasId,
            mapel_id: payload.mapel_id,
            tahun_pelajaran_id: tpId,
            semester_id: semId,
            tipe,
            topik: cleanTopik || null,
            judul: judul.slice(0, 200),
            deskripsi: payload.deskripsi ? String(payload.deskripsi).trim() : null,
            lampiran_json: lampiran.length > 0 ? (lampiran as any) : undefined,
            perangkat_ajar_id: payload.perangkat_ajar_id || null,
            source_item_id: payload.source_item_id || null,
            quiz_questions_json: quizQuestions.length > 0 ? (quizQuestions as any) : undefined,
            wajib_kumpul: wajibKumpul,
            tenggat_waktu: tenggat && !Number.isNaN(tenggat.getTime()) ? tenggat : null,
            published_at: publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt : null,
            izinkan_terlambat: payload.izinkan_terlambat !== false,
            skor_maksimal: wajibKumpul ? Math.max(10, Math.min(1000, Number(payload.skor_maksimal) || 100)) : 0,
            target_sumatif_slot: slot,
            is_pinned: Boolean(payload.is_pinned),
            status: nextStatus,
          },
        })
      )
    );

    return { count: created.length, items: created };
  }

  /**
   * Guru memperbarui konten Classroom (Judul, Topik, Uraian, Tenggat, Jadwal Terbit, Lampiran, Mode Kumpul, & Soal PG).
   */
  static async updateItem(
    tenantId: string,
    userId: string,
    itemId: string,
    payload: {
      topik?: string | null;
      judul?: string;
      deskripsi?: string;
      lampiran?: ClassroomAttachment[];
      perangkat_ajar_id?: string | null;
      wajib_kumpul?: boolean;
      quiz_questions?: ClassroomQuizQuestion[];
      tenggat_waktu?: string | null;
      published_at?: string | null;
      status?: 'PUBLISHED' | 'DRAFT';
      izinkan_terlambat?: boolean;
      skor_maksimal?: number;
      target_sumatif_slot?: number | null;
      is_pinned?: boolean;
    }
  ) {
    const guru = await prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true } });
    if (!guru) throw new Error('Akses khusus guru.');

    const existing = await prisma.classroomItem.findFirst({
      where: { id: itemId, tenant_id: tenantId, guru_id: guru.id },
    });
    if (!existing) throw new Error('Konten Classroom tidak ditemukan atau bukan milik Anda.');

    const judul = payload.judul !== undefined ? String(payload.judul).trim() : existing.judul;
    if (!judul) throw new Error('Judul wajib diisi.');

    const tenantTimezone = await getTenantTimezone(tenantId);
    const tenggat =
      payload.tenggat_waktu !== undefined
        ? parseDateTimeInTenantTz(payload.tenggat_waktu, tenantTimezone)
        : existing.tenggat_waktu;
    const nextStatus =
      payload.status !== undefined
        ? payload.status === 'DRAFT'
          ? 'DRAFT'
          : 'PUBLISHED'
        : existing.status;
    const publishedAt =
      nextStatus === 'DRAFT'
        ? null
        : payload.published_at !== undefined
        ? parseDateTimeInTenantTz(payload.published_at, tenantTimezone)
        : existing.published_at;

    const lampiran = payload.lampiran !== undefined ? normalizeAttachments(payload.lampiran) : undefined;
    const quizQuestions =
      existing.tipe === 'TUGAS' && payload.quiz_questions !== undefined
        ? normalizeQuizQuestions(payload.quiz_questions)
        : undefined;

    const nextWajibKumpul =
      existing.tipe === 'TUGAS'
        ? quizQuestions && quizQuestions.length > 0
          ? true
          : payload.wajib_kumpul !== undefined
          ? Boolean(payload.wajib_kumpul)
          : existing.wajib_kumpul
        : false;

    const slot =
      payload.target_sumatif_slot !== undefined
        ? nextWajibKumpul && payload.target_sumatif_slot && [1, 2, 3, 4].includes(Number(payload.target_sumatif_slot))
          ? Number(payload.target_sumatif_slot)
          : null
        : nextWajibKumpul
        ? existing.target_sumatif_slot
        : null;

    const updated = await prisma.classroomItem.update({
      where: { id: existing.id },
      data: {
        ...(payload.topik !== undefined ? { topik: payload.topik ? String(payload.topik).trim().slice(0, 120) : null } : {}),
        judul: judul.slice(0, 200),
        deskripsi: payload.deskripsi !== undefined ? (String(payload.deskripsi).trim() || null) : existing.deskripsi,
        ...(lampiran !== undefined ? { lampiran_json: lampiran.length > 0 ? (lampiran as any) : Prisma.JsonNull } : {}),
        ...(payload.perangkat_ajar_id !== undefined ? { perangkat_ajar_id: payload.perangkat_ajar_id || null } : {}),
        ...(quizQuestions !== undefined
          ? { quiz_questions_json: quizQuestions.length > 0 ? (quizQuestions as any) : Prisma.JsonNull }
          : {}),
        wajib_kumpul: nextWajibKumpul,
        tenggat_waktu: tenggat && !Number.isNaN(tenggat.getTime()) ? tenggat : null,
        published_at: publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt : null,
        status: nextStatus,
        ...(payload.izinkan_terlambat !== undefined ? { izinkan_terlambat: Boolean(payload.izinkan_terlambat) } : {}),
        skor_maksimal: nextWajibKumpul
          ? Math.max(10, Math.min(1000, Number(payload.skor_maksimal ?? existing.skor_maksimal) || 100))
          : 0,
        target_sumatif_slot: slot,
        ...(payload.is_pinned !== undefined ? { is_pinned: Boolean(payload.is_pinned) } : {}),
      },
    });

    return updated;
  }

  /**
   * Sematkan / lepas sematan (Pin) kiriman di bagian paling atas Aliran Kelas.
   */
  static async togglePinItem(tenantId: string, userId: string, itemId: string) {
    const guru = await prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true } });
    if (!guru) throw new Error('Akses khusus guru.');

    const existing = await prisma.classroomItem.findFirst({
      where: { id: itemId, tenant_id: tenantId, guru_id: guru.id },
      select: { id: true, is_pinned: true },
    });
    if (!existing) throw new Error('Konten Classroom tidak ditemukan atau bukan milik Anda.');

    const updated = await prisma.classroomItem.update({
      where: { id: existing.id },
      data: { is_pinned: !existing.is_pinned },
      select: { id: true, is_pinned: true },
    });
    return updated;
  }

  /**
   * Terbitkan Draft / item terjadwal sekarang juga.
   */
  static async publishDraftItem(tenantId: string, userId: string, itemId: string) {
    const guru = await prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true } });
    if (!guru) throw new Error('Akses khusus guru.');

    const existing = await prisma.classroomItem.findFirst({
      where: { id: itemId, tenant_id: tenantId, guru_id: guru.id },
      select: { id: true },
    });
    if (!existing) throw new Error('Konten Classroom tidak ditemukan atau bukan milik Anda.');

    return prisma.classroomItem.update({
      where: { id: existing.id },
      data: { status: 'PUBLISHED', published_at: null },
      select: { id: true, status: true, published_at: true },
    });
  }

  /**
   * Tanda "Sudah Dibaca" (Read Receipt) oleh Siswa untuk Materi, Pengumuman, & Tugas Baca.
   */
  static async markItemRead(tenantId: string, userId: string, itemId: string) {
    const siswa = await prisma.siswa.findFirst({
      where: { tenant_id: tenantId, user_id: userId },
      select: { id: true, kelas_id: true },
    });
    if (!siswa?.kelas_id) throw new Error('Hanya siswa kelas terkait yang dapat menandai bacaan.');

    const item = await prisma.classroomItem.findFirst({
      where: { id: itemId, tenant_id: tenantId, kelas_id: siswa.kelas_id, status: 'PUBLISHED' },
      select: { id: true },
    });
    if (!item) throw new Error('Konten Classroom tidak ditemukan.');

    const receipt = await prisma.classroomReadReceipt.upsert({
      where: { item_id_siswa_id: { item_id: item.id, siswa_id: siswa.id } },
      create: { tenant_id: tenantId, item_id: item.id, siswa_id: siswa.id },
      update: {},
      select: { read_at: true },
    });

    return { read_at: receipt.read_at.toISOString() };
  }

  /**
   * Impor soal PG dari Bank Soal CBT ke builder Latihan PG Classroom.
   */
  static async getCbtBankQuestions(tenantId: string, userId: string, mapelId: string) {
    const guru = await prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true } });
    if (!guru) throw new Error('Akses khusus guru.');
    if (!mapelId) return [];

    const banks = await prisma.cbtBankSoal.findMany({
      where: {
        tenant_id: tenantId,
        mapel_id: mapelId,
        OR: [{ guru_id: guru.id }, { is_shared: true }],
      },
      select: {
        id: true,
        judul: true,
        kode_bank: true,
        tingkat: true,
        Soal: {
          where: { jenis_soal: 'PG' },
          select: {
            id: true,
            nomor_urut: true,
            konten_pertanyaan: true,
            opsi_jawaban_json: true,
            kunci_jawaban: true,
            pembahasan: true,
          },
          orderBy: { nomor_urut: 'asc' },
          take: 50,
        },
      },
      orderBy: { created_at: 'desc' },
      take: 15,
    });

    const stripHtml = (s: any) =>
      String(s || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    return banks
      .filter((b) => (b.Soal || []).length > 0)
      .map((b) => ({
        id: b.id,
        judul: b.judul,
        kode_bank: b.kode_bank,
        tingkat: b.tingkat,
        questions: b.Soal.map((s, idx): ClassroomQuizQuestion => {
          const rawOpsi = s.opsi_jawaban_json as any;
          const opsiMap: Record<string, string> = {};
          if (Array.isArray(rawOpsi)) {
            for (const item of rawOpsi) {
              const kode = String(item?.kode || '').trim().toUpperCase();
              if (kode) opsiMap[kode] = stripHtml(item?.teks);
            }
          } else if (rawOpsi && typeof rawOpsi === 'object') {
            for (const k of ['A', 'B', 'C', 'D', 'E']) {
              if (rawOpsi[k]) opsiMap[k] = stripHtml(rawOpsi[k]);
            }
          }
          const kunciRaw = String(s.kunci_jawaban || 'A').trim().toUpperCase();
          const kunci = (['A', 'B', 'C', 'D', 'E'].includes(kunciRaw) ? kunciRaw : 'A') as 'A' | 'B' | 'C' | 'D' | 'E';
          return {
            id: `cbt_${s.id}_${idx + 1}`,
            pertanyaan: stripHtml(s.konten_pertanyaan).slice(0, 1000),
            opsi: {
              A: (opsiMap.A || '-').slice(0, 400),
              B: (opsiMap.B || '-').slice(0, 400),
              C: (opsiMap.C || '').slice(0, 400),
              D: (opsiMap.D || '').slice(0, 400),
              ...(opsiMap.E ? { E: opsiMap.E.slice(0, 400) } : {}),
            },
            kunci,
            ...(s.pembahasan ? { pembahasan: stripHtml(s.pembahasan).slice(0, 600) } : {}),
          };
        }),
      }));
  }

  /**
   * Matriks Rekap Nilai Kelas (Gradebook) per mapel & kelas (Batch query — zero N+1).
   */
  static async getCourseGradebook(
    tenantId: string,
    userId: string,
    kelasId: string,
    mapelId: string,
    opts?: ClassroomAcademicParams
  ) {
    const guru = await prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true } });
    if (!guru) throw new Error('Hanya guru pengampu yang dapat melihat Rekap Nilai kelas.');

    const { tpId, semId, tpTahun, semNama } = await resolveAcademicPeriod(tenantId, opts);

    const [students, tasks, cbtExamsRaw] = await Promise.all([
      prisma.siswa.findMany({
        where: { tenant_id: tenantId, kelas_id: kelasId, status: 'AKTIF' },
        select: { id: true, nama_siswa: true, nis: true, foto: true },
        orderBy: { nama_siswa: 'asc' },
      }),
      prisma.classroomItem.findMany({
        where: {
          tenant_id: tenantId,
          kelas_id: kelasId,
          mapel_id: mapelId,
          tipe: 'TUGAS',
          wajib_kumpul: true,
          status: 'PUBLISHED',
          ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
          ...(semId ? { semester_id: semId } : {}),
        },
        select: {
          id: true,
          judul: true,
          topik: true,
          skor_maksimal: true,
          target_sumatif_slot: true,
          quiz_questions_json: true,
          created_at: true,
          Submissions: {
            select: { siswa_id: true, status: true, nilai: true },
          },
        },
        orderBy: { created_at: 'asc' },
      }),
      prisma.cbtJadwalUjian.findMany({
        where: {
          tenant_id: tenantId,
          ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
          ...(semId ? { semester_id: semId } : {}),
          BankSoal: { mapel_id: mapelId },
        },
        select: {
          id: true,
          nama_sesi: true,
          target_kelas_ids: true,
          Peserta: {
            where: { Siswa: { kelas_id: kelasId } },
            select: { siswa_id: true, status: true, nilai_akhir: true },
          },
        },
        orderBy: { tanggal_mulai: 'asc' },
      }).catch(() => []),
    ]);

    const cbtExams = (cbtExamsRaw as any[]).filter((c) => {
      const targets = Array.isArray(c.target_kelas_ids) ? c.target_kelas_ids : [];
      return targets.length === 0 || targets.includes(kelasId);
    });

    const columns: Array<{
      id: string;
      kind: 'TUGAS' | 'PG' | 'CBT';
      title: string;
      max_score: number;
      sumatif_slot: number | null;
    }> = [
      ...tasks.map((t) => ({
        id: `task:${t.id}`,
        kind: (normalizeQuizQuestions((t as any).quiz_questions_json).length > 0 ? 'PG' : 'TUGAS') as 'TUGAS' | 'PG',
        title: t.judul,
        max_score: t.skor_maksimal || 100,
        sumatif_slot: t.target_sumatif_slot ?? null,
      })),
      ...cbtExams.map((c: any) => ({
        id: `cbt:${c.id}`,
        kind: 'CBT' as const,
        title: c.nama_sesi,
        max_score: 100,
        sumatif_slot: null,
      })),
    ];

    const taskSubMaps = new Map<string, Map<string, { status: string; nilai: number | null }>>();
    for (const t of tasks) {
      const m = new Map<string, { status: string; nilai: number | null }>();
      for (const s of t.Submissions) {
        m.set(s.siswa_id, { status: s.status, nilai: s.nilai });
      }
      taskSubMaps.set(`task:${t.id}`, m);
    }

    const cbtSubMaps = new Map<string, Map<string, { status: string; nilai: number | null }>>();
    for (const c of cbtExams) {
      const m = new Map<string, { status: string; nilai: number | null }>();
      for (const p of c.Peserta || []) {
        m.set(p.siswa_id, {
          status: p.status === 'FINISHED' ? 'DINILAI' : String(p.status),
          nilai: p.status === 'FINISHED' ? round1(Number(p.nilai_akhir || 0)) : null,
        });
      }
      cbtSubMaps.set(`cbt:${c.id}`, m);
    }

    const rows = students.map((st) => {
      const scores: Record<string, { value: number | null; status: string }> = {};
      const numericPctValues: number[] = [];
      let completedCount = 0;

      for (const col of columns) {
        const entry =
          col.kind === 'CBT'
            ? cbtSubMaps.get(col.id)?.get(st.id)
            : taskSubMaps.get(col.id)?.get(st.id);
        const status = entry?.status || 'BELUM_KUMPUL';
        const rawVal = entry?.nilai ?? null;
        if (status !== 'BELUM_KUMPUL' && status !== 'STANDBY') {
          completedCount++;
        }
        if (rawVal !== null && Number.isFinite(rawVal)) {
          const pct = col.max_score === 100 ? rawVal : round1((rawVal / col.max_score) * 100);
          numericPctValues.push(pct);
        }
        scores[col.id] = { value: rawVal, status };
      }

      const avg =
        numericPctValues.length > 0
          ? round1(numericPctValues.reduce((a, b) => a + b, 0) / numericPctValues.length)
          : null;

      return {
        siswa_id: st.id,
        nama_siswa: st.nama_siswa,
        nis: st.nis,
        foto: st.foto,
        scores,
        completed_count: completedCount,
        total_columns: columns.length,
        average: avg,
      };
    });

    return {
      columns,
      rows,
      meta: {
        tahun_pelajaran: tpTahun,
        semester: semNama,
      },
    };
  }

  /**
   * 1-Klik Pengingat (WA Queue) ke siswa yang belum mengumpulkan tugas.
   */
  static async remindUnsubmittedStudents(
    tenantId: string,
    userId: string,
    itemId: string,
    targetChannel: 'SISWA' | 'ORTU' | 'BOTH' = 'BOTH'
  ) {
    const guru = await prisma.guru.findFirst({
      where: { tenant_id: tenantId, user_id: userId },
      select: { id: true, nama_guru: true },
    });
    if (!guru) throw new Error('Akses khusus guru.');

    const item = await prisma.classroomItem.findFirst({
      where: { id: itemId, tenant_id: tenantId, guru_id: guru.id },
      select: { id: true, judul: true, kelas_id: true, mapel_id: true, tenggat_waktu: true },
    });
    if (!item) throw new Error('Tugas tidak ditemukan atau bukan milik Anda.');

    const [students, submittedRows, mapelRow, tenantTz] = await Promise.all([
      prisma.siswa.findMany({
        where: { tenant_id: tenantId, kelas_id: item.kelas_id, status: 'AKTIF' },
        select: {
          id: true,
          nama_siswa: true,
          no_hp: true,
          no_hp_ortu: true,
          no_hp_ayah: true,
          no_hp_ibu: true,
          no_hp_wali: true,
        },
      }),
      prisma.classroomSubmission.findMany({
        where: { tenant_id: tenantId, item_id: item.id },
        select: { siswa_id: true },
      }),
      prisma.mapel.findFirst({ where: { id: item.mapel_id }, select: { nama_mapel: true } }),
      getTenantTimezone(tenantId),
    ]);

    const submittedSet = new Set(submittedRows.map((s) => s.siswa_id));
    const unsubmitted = students.filter((st) => !submittedSet.has(st.id));
    if (unsubmitted.length === 0) {
      return { total_unsubmitted: 0, queued_count: 0, skipped_no_phone: 0 };
    }

    const { getNotificationQueue } = await import('@/modules/notification/notification.queue');
    const { WhatsAppService } = await import('@/modules/notification/services/whatsapp.service');
    const waHelper = new WhatsAppService();
    const queue = getNotificationQueue();

    const deadlineStr = item.tenggat_waktu
      ? new Intl.DateTimeFormat('id-ID', {
          timeZone: tenantTz,
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(item.tenggat_waktu)
      : 'secepatnya';

    let queuedCount = 0;
    let skippedNoPhone = 0;

    for (const st of unsubmitted) {
      const phones = new Set<string>();
      const studentPhone = st.no_hp ? waHelper.formatPhoneNumber(String(st.no_hp)) : '';
      const parentRaw = st.no_hp_ortu || st.no_hp_ibu || st.no_hp_ayah || st.no_hp_wali || '';
      const parentPhone = parentRaw ? waHelper.formatPhoneNumber(String(parentRaw)) : '';

      if ((targetChannel === 'SISWA' || targetChannel === 'BOTH') && studentPhone.length >= 10) {
        phones.add(studentPhone);
      }
      if ((targetChannel === 'ORTU' || targetChannel === 'BOTH') && parentPhone.length >= 10) {
        phones.add(parentPhone);
      }

      if (phones.size === 0) {
        skippedNoPhone++;
        continue;
      }

      const messageText =
        `*Pengingat Tugas Classroom*\n` +
        `Ananda *${st.nama_siswa}* belum mengumpulkan tugas:\n` +
        `• Mapel: *${mapelRow?.nama_mapel || '-'}*\n` +
        `• Tugas: *${item.judul}*\n` +
        `• Batas Waktu: ${deadlineStr}\n` +
        `• Pengampu: ${guru.nama_guru}\n\n` +
        `Mohon segera dikumpulkan melalui aplikasi Absenta menu Classroom.`;

      for (const phoneNumber of phones) {
        try {
          await queue.add('classroom-task-reminder', {
            kind: 'whatsapp',
            eventType: 'notification.whatsapp.send-requested',
            tenantId,
            payload: {
              phoneNumber,
              message: messageText,
              tenantId,
              relatedId: item.id,
              subject: `Pengingat Tugas: ${item.judul}`,
              event: 'CLASSROOM_TASK_REMINDER',
            },
          });
          queuedCount++;
        } catch {
          skippedNoPhone++;
        }
      }
    }

    return {
      total_unsubmitted: unsubmitted.length,
      queued_count: queuedCount,
      skipped_no_phone: skippedNoPhone,
    };
  }

  static async deleteItem(tenantId: string, userId: string, itemId: string) {
    const guru = await prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true } });
    if (!guru) throw new Error('Akses ditolak.');

    const item = await prisma.classroomItem.findFirst({
      where: { id: itemId, tenant_id: tenantId, guru_id: guru.id },
      select: { id: true },
    });
    if (!item) throw new Error('Item Classroom tidak ditemukan.');

    await prisma.classroomItem.update({
      where: { id: item.id },
      data: { status: 'ARCHIVED' },
    });
    return { deleted: true };
  }

  /**
   * Daftar konten (Tugas, Tugas PG, Materi, Pengumuman) milik guru pada mapel yang sama
   * dari seluruh periode akademik agar siap di-reuse 1 klik pada semester/TP berikutnya.
   */
  static async getReusableItems(tenantId: string, userId: string, mapelId: string) {
    const guru = await prisma.guru.findFirst({
      where: { tenant_id: tenantId, user_id: userId },
      select: { id: true },
    });
    if (!guru) throw new Error('Akses khusus guru.');
    if (!mapelId) return [];

    const rows = await prisma.classroomItem.findMany({
      where: {
        tenant_id: tenantId,
        guru_id: guru.id,
        mapel_id: mapelId,
        status: { in: ['PUBLISHED', 'DRAFT'] },
      },
      select: {
        id: true,
        tipe: true,
        topik: true,
        judul: true,
        deskripsi: true,
        lampiran_json: true,
        perangkat_ajar_id: true,
        wajib_kumpul: true,
        izinkan_terlambat: true,
        skor_maksimal: true,
        quiz_questions_json: true,
        tahun_pelajaran_id: true,
        semester_id: true,
        created_at: true,
      },
      orderBy: { created_at: 'desc' },
      take: 80,
    });

    const tpIds = Array.from(new Set(rows.map((r) => r.tahun_pelajaran_id).filter(Boolean) as string[]));
    const semIds = Array.from(new Set(rows.map((r) => r.semester_id).filter(Boolean) as string[]));
    const [tps, sems] = await Promise.all([
      tpIds.length > 0
        ? prisma.tahunPelajaran.findMany({ where: { id: { in: tpIds } }, select: { id: true, tahun: true } })
        : Promise.resolve([]),
      semIds.length > 0
        ? prisma.semester.findMany({ where: { id: { in: semIds } }, select: { id: true, nama_semester: true } })
        : Promise.resolve([]),
    ]);
    const tpMap = new Map(tps.map((t) => [t.id, t.tahun]));
    const semMap = new Map(sems.map((s) => [s.id, s.nama_semester]));

    // Deduplikasi item broadcast multi-kelas agar daftar reuse rapi
    const seen = new Set<string>();
    const result: any[] = [];
    for (const r of rows) {
      const key = `${r.tahun_pelajaran_id || ''}::${r.semester_id || ''}::${r.tipe}::${r.judul.trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const quiz = normalizeQuizQuestions(r.quiz_questions_json);
      result.push({
        id: r.id,
        tipe: r.tipe,
        topik: r.topik || null,
        judul: r.judul,
        deskripsi: r.deskripsi || '',
        lampiran: normalizeAttachments(r.lampiran_json),
        perangkat_ajar_id: r.perangkat_ajar_id || null,
        wajib_kumpul: r.wajib_kumpul !== false,
        izinkan_terlambat: r.izinkan_terlambat !== false,
        skor_maksimal: r.skor_maksimal || 100,
        quiz_questions: quiz,
        tahun_pelajaran: r.tahun_pelajaran_id ? tpMap.get(r.tahun_pelajaran_id) || '-' : '-',
        semester: r.semester_id ? semMap.get(r.semester_id) || '-' : '-',
        created_at: r.created_at.toISOString(),
      });
    }
    return result.slice(0, 40);
  }

  /**
   * Siswa menyerahkan atau memperbarui jawaban tugas (termasuk auto-grade instan untuk Tugas PG).
   */
  static async submitAssignment(
    tenantId: string,
    userId: string,
    itemId: string,
    payload: { jawaban_teks?: string; lampiran?: ClassroomAttachment[]; quiz_answers?: Record<string, string> }
  ) {
    const siswa = await prisma.siswa.findFirst({
      where: { tenant_id: tenantId, user_id: userId },
      select: { id: true, kelas_id: true },
    });
    if (!siswa?.kelas_id) throw new Error('Profil siswa tidak ditemukan.');

    const item = await prisma.classroomItem.findFirst({
      where: { id: itemId, tenant_id: tenantId, kelas_id: siswa.kelas_id, tipe: 'TUGAS', status: 'PUBLISHED' },
    });
    if (!item) throw new Error('Tugas tidak ditemukan atau bukan untuk kelas Anda.');
    if (!item.wajib_kumpul) {
      throw new Error('Tugas ini bersifat bacaan / mandiri dan tidak memerlukan pengumpulan jawaban.');
    }

    const now = new Date();
    const isLate = Boolean(item.tenggat_waktu && now.getTime() > item.tenggat_waktu.getTime());
    if (isLate && !item.izinkan_terlambat) {
      throw new Error('Batas waktu pengumpulan tugas ini sudah berakhir.');
    }

    const quizQuestions = normalizeQuizQuestions((item as any).quiz_questions_json);
    const isQuizTask = quizQuestions.length > 0;

    if (isQuizTask) {
      // Anti-replay: siswa hanya dapat mengerjakan tugas PG 1 kali kecuali dikembalikan oleh guru
      const existingSub = await prisma.classroomSubmission.findUnique({
        where: { item_id_siswa_id: { item_id: item.id, siswa_id: siswa.id } },
        select: { status: true },
      });
      if (existingSub && existingSub.status !== 'DIKEMBALIKAN') {
        throw new Error('Latihan Pilihan Ganda ini sudah Anda kumpulkan dan dinilai otomatis.');
      }

      const rawAnswers = payload.quiz_answers && typeof payload.quiz_answers === 'object' ? payload.quiz_answers : {};
      const cleanAnswers: Record<string, string> = {};
      let correctCount = 0;
      for (const q of quizQuestions) {
        const chosen = String(rawAnswers[q.id] || '').trim().toUpperCase();
        if (['A', 'B', 'C', 'D', 'E'].includes(chosen)) {
          cleanAnswers[q.id] = chosen;
          if (chosen === q.kunci) correctCount++;
        }
      }
      if (Object.keys(cleanAnswers).length < quizQuestions.length) {
        throw new Error(`Mohon jawab seluruh ${quizQuestions.length} soal Pilihan Ganda sebelum mengumpulkan.`);
      }

      const maxScore = item.skor_maksimal > 0 ? item.skor_maksimal : 100;
      const autoScore = round1((correctCount / quizQuestions.length) * maxScore);
      const feedbackText = `Auto-Grade PG: ${correctCount}/${quizQuestions.length} jawaban benar.`;

      const submission = await prisma.classroomSubmission.upsert({
        where: { item_id_siswa_id: { item_id: item.id, siswa_id: siswa.id } },
        create: {
          tenant_id: tenantId,
          item_id: item.id,
          siswa_id: siswa.id,
          jawaban_teks: feedbackText,
          quiz_answers_json: cleanAnswers as any,
          status: 'DINILAI',
          submitted_at: now,
          nilai: autoScore,
          feedback_guru: feedbackText,
          graded_at: now,
          graded_by: 'AUTO_GRADE_PG',
        },
        update: {
          jawaban_teks: feedbackText,
          quiz_answers_json: cleanAnswers as any,
          status: 'DINILAI',
          submitted_at: now,
          nilai: autoScore,
          feedback_guru: feedbackText,
          graded_at: now,
          graded_by: 'AUTO_GRADE_PG',
        },
      });

      return {
        ...submission,
        auto_grade: {
          correct: correctCount,
          total: quizQuestions.length,
          score: autoScore,
        },
      };
    }

    const jawabanTeks = payload.jawaban_teks ? String(payload.jawaban_teks).trim() : null;
    const lampiran = normalizeAttachments(payload.lampiran);
    if (!jawabanTeks && lampiran.length === 0) {
      throw new Error('Isi jawaban teks atau lampirkan minimal 1 file/link.');
    }

    const submission = await prisma.classroomSubmission.upsert({
      where: { item_id_siswa_id: { item_id: item.id, siswa_id: siswa.id } },
      create: {
        tenant_id: tenantId,
        item_id: item.id,
        siswa_id: siswa.id,
        jawaban_teks: jawabanTeks,
        lampiran_json: lampiran.length > 0 ? (lampiran as any) : undefined,
        status: isLate ? 'TERLAMBAT' : 'DISERAHKAN',
        submitted_at: now,
      },
      update: {
        jawaban_teks: jawabanTeks,
        lampiran_json: lampiran.length > 0 ? (lampiran as any) : undefined,
        status: isLate ? 'TERLAMBAT' : 'DISERAHKAN',
        submitted_at: now,
      },
    });

    return submission;
  }

  /**
   * Guru melihat daftar seluruh siswa kelas + status pengumpulan tugas.
   */
  static async getItemSubmissions(tenantId: string, userId: string, itemId: string) {
    const guru = await prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true } });
    if (!guru) throw new Error('Akses khusus guru.');

    const item = await prisma.classroomItem.findFirst({
      where: { id: itemId, tenant_id: tenantId, guru_id: guru.id },
    });
    if (!item) throw new Error('Tugas tidak ditemukan atau bukan milik Anda.');

    const [students, submissions] = await Promise.all([
      prisma.siswa.findMany({
        where: { tenant_id: tenantId, kelas_id: item.kelas_id, status: 'AKTIF' },
        select: { id: true, nama_siswa: true, nis: true, foto: true },
        orderBy: { nama_siswa: 'asc' },
      }),
      prisma.classroomSubmission.findMany({
        where: { tenant_id: tenantId, item_id: item.id },
      }),
    ]);

    const subMap = new Map(submissions.map((s) => [s.siswa_id, s]));

    const roster = students.map((st) => {
      const sub = subMap.get(st.id);
      return {
        siswa_id: st.id,
        nama_siswa: st.nama_siswa,
        nis: st.nis,
        foto: st.foto,
        submission_id: sub?.id || null,
        status: sub?.status || 'BELUM_KUMPUL',
        jawaban_teks: sub?.jawaban_teks || null,
        lampiran: sub ? normalizeAttachments(sub.lampiran_json) : [],
        submitted_at: sub?.submitted_at ? sub.submitted_at.toISOString() : null,
        nilai: sub?.nilai ?? null,
        feedback_guru: sub?.feedback_guru || null,
        graded_at: sub?.graded_at ? sub.graded_at.toISOString() : null,
      };
    });

    return {
      item: {
        id: item.id,
        judul: item.judul,
        skor_maksimal: item.skor_maksimal,
        target_sumatif_slot: item.target_sumatif_slot,
        tenggat_waktu: item.tenggat_waktu ? item.tenggat_waktu.toISOString() : null,
      },
      summary: {
        total_siswa: roster.length,
        submitted: roster.filter((r) => r.status !== 'BELUM_KUMPUL').length,
        graded: roster.filter((r) => r.status === 'DINILAI').length,
        late: roster.filter((r) => r.status === 'TERLAMBAT').length,
      },
      roster,
    };
  }

  /**
   * Guru memberi nilai dan feedback pada pengumpulan siswa.
   */
  static async gradeSubmission(
    tenantId: string,
    userId: string,
    submissionId: string,
    payload: { nilai?: number | null; feedback_guru?: string; status?: 'DINILAI' | 'DIKEMBALIKAN' }
  ) {
    const guru = await prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true } });
    if (!guru) throw new Error('Akses khusus guru.');

    const sub = await prisma.classroomSubmission.findFirst({
      where: { id: submissionId, tenant_id: tenantId },
      include: { Item: { select: { skor_maksimal: true, guru_id: true } } },
    });
    if (!sub || sub.Item?.guru_id !== guru.id) {
      throw new Error('Pengumpulan siswa tidak ditemukan atau bukan pada tugas Anda.');
    }

    const nextStatus = payload.status === 'DIKEMBALIKAN' ? 'DIKEMBALIKAN' : 'DINILAI';
    const maxScore = sub.Item?.skor_maksimal || 100;
    const parsedScore =
      payload.nilai !== undefined && payload.nilai !== null && !Number.isNaN(Number(payload.nilai))
        ? Math.max(0, Math.min(maxScore, Number(payload.nilai)))
        : null;

    return prisma.classroomSubmission.update({
      where: { id: sub.id },
      data: {
        nilai: parsedScore,
        feedback_guru: payload.feedback_guru ? String(payload.feedback_guru).trim() : null,
        status: nextStatus,
        graded_at: new Date(),
        graded_by: guru.id,
      },
    });
  }

  /**
   * Sinkronisasi 1-klik nilai tugas Classroom ke kolom Sumatif Harian (sumatif_1..4) di Buku Nilai.
   */
  static async syncItemToRapor(tenantId: string, userId: string, itemId: string, sumatifSlot: number) {
    if (![1, 2, 3, 4].includes(sumatifSlot)) {
      throw new Error('Pilih slot Sumatif 1 sampai 4.');
    }
    const guru = await prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true } });
    if (!guru) throw new Error('Akses khusus guru.');

    const item = await prisma.classroomItem.findFirst({
      where: { id: itemId, tenant_id: tenantId, guru_id: guru.id },
      include: {
        Submissions: { where: { status: 'DINILAI', nilai: { not: null } } },
      },
    });
    if (!item) throw new Error('Tugas tidak ditemukan atau bukan milik Anda.');

    const { tpId, semId } = await getActivePeriod(tenantId);
    const effectiveTpId = item.tahun_pelajaran_id || tpId;
    const effectiveSemId = item.semester_id || semId;
    if (!effectiveTpId || !effectiveSemId) {
      throw new Error('Tahun Pelajaran / Semester aktif tidak ditemukan.');
    }

    const slotField = `sumatif_${sumatifSlot}` as 'sumatif_1' | 'sumatif_2' | 'sumatif_3' | 'sumatif_4';
    const maxScore = item.skor_maksimal || 100;
    const validSubs = item.Submissions.filter((s) => s.nilai !== null && s.nilai !== undefined);
    const siswaIds = Array.from(new Set(validSubs.map((s) => s.siswa_id)));

    // Batch fetch NilaiSiswa (hindari N+1 query dalam loop)
    const existingRows =
      siswaIds.length > 0
        ? await prisma.nilaiSiswa.findMany({
            where: {
              tenant_id: tenantId,
              siswa_id: { in: siswaIds },
              mapel_id: item.mapel_id,
              tahun_pelajaran_id: effectiveTpId,
              semester_id: effectiveSemId,
            },
          })
        : [];
    const existingMap = new Map(existingRows.map((r) => [r.siswa_id, r]));

    const ops: any[] = [];
    for (const sub of validSubs) {
      const normalizedScore = maxScore === 100 ? round1(sub.nilai!) : round1((sub.nilai! / maxScore) * 100);
      const existing = existingMap.get(sub.siswa_id);

      if (existing) {
        const s1 = slotField === 'sumatif_1' ? normalizedScore : existing.sumatif_1;
        const s2 = slotField === 'sumatif_2' ? normalizedScore : existing.sumatif_2;
        const s3 = slotField === 'sumatif_3' ? normalizedScore : existing.sumatif_3;
        const s4 = slotField === 'sumatif_4' ? normalizedScore : existing.sumatif_4;
        const validSums = [s1, s2, s3, s4].filter((v): v is number => typeof v === 'number' && v > 0);
        const avgSum = validSums.length > 0 ? round1(validSums.reduce((a, b) => a + b, 0) / validSums.length) : null;

        ops.push(
          prisma.nilaiSiswa.update({
            where: { id: existing.id },
            data: {
              [slotField]: normalizedScore,
              rata_rata_sumatif: avgSum,
            },
          })
        );
      } else {
        ops.push(
          prisma.nilaiSiswa.create({
            data: {
              tenant_id: tenantId,
              siswa_id: sub.siswa_id,
              mapel_id: item.mapel_id,
              tahun_pelajaran_id: effectiveTpId,
              semester_id: effectiveSemId,
              nilai: normalizedScore,
              [slotField]: normalizedScore,
              rata_rata_sumatif: normalizedScore,
            },
          })
        );
      }
    }

    ops.push(
      prisma.classroomItem.update({
        where: { id: item.id },
        data: { target_sumatif_slot: sumatifSlot },
      })
    );

    await prisma.$transaction(ops);

    return { synced_count: validSubs.length, sumatif_slot: sumatifSlot };
  }

  /**
   * Tambah komentar diskusi pada item Classroom.
   */
  static async addComment(tenantId: string, userId: string, itemId: string, isi: string) {
    const cleanIsi = String(isi || '').trim();
    if (!cleanIsi) throw new Error('Komentar tidak boleh kosong.');

    const [user, guru, siswa, item] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { full_name: true } }),
      prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true, nama_guru: true } }),
      prisma.siswa.findFirst({ where: { tenant_id: tenantId, user_id: userId }, select: { id: true, kelas_id: true } }),
      prisma.classroomItem.findFirst({
        where: { id: itemId, tenant_id: tenantId, status: 'PUBLISHED' },
        select: { id: true, kelas_id: true, guru_id: true },
      }),
    ]);

    if (!item) throw new Error('Konten Classroom tidak ditemukan.');
    // Hardening IDOR: hanya guru pengampu atau siswa di kelas tersebut yang boleh berkomentar
    const isAuthorized = Boolean(
      (guru && guru.id === item.guru_id) ||
      (siswa && siswa.kelas_id && siswa.kelas_id === item.kelas_id)
    );
    if (!isAuthorized) {
      throw new Error('Anda tidak memiliki izin berkomentar pada ruang kelas ini.');
    }

    const comment = await prisma.classroomComment.create({
      data: {
        tenant_id: tenantId,
        item_id: item.id,
        user_id: userId,
        author_role: guru ? 'GURU' : 'SISWA',
        author_name: (guru?.nama_guru || user?.full_name || 'Pengguna').slice(0, 150),
        isi: cleanIsi.slice(0, 500),
      },
    });

    return {
      id: comment.id,
      author_role: comment.author_role,
      author_name: comment.author_name,
      isi: comment.isi,
      created_at: comment.created_at.toISOString(),
    };
  }

  /**
   * Upload berkas lampiran Classroom (maks 10MB) ke folder lokal uploads/classroom/{tenantId}/.
   */
  static async saveUploadedFile(tenantId: string, filePart: any): Promise<ClassroomAttachment> {
    if (!filePart) throw new Error('Berkas tidak ditemukan.');

    const origName = String(filePart.filename || 'lampiran').replace(/[^a-zA-Z0-9._-]/g, '_');
    const ext = path.extname(origName).toLowerCase();
    const allowedExt = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.zip']);
    if (!allowedExt.has(ext)) {
      throw new Error('Format berkas tidak didukung. Gunakan PDF, Gambar, Office (DOC/XLS/PPT), TXT, atau ZIP.');
    }

    const mimetype = String(filePart.mimetype || '').toLowerCase();
    if (mimetype.startsWith('video/')) {
      throw new Error('Upload file video langsung tidak diperbolehkan. Gunakan tautan YouTube/TikTok/Instagram/Facebook/Drive.');
    }

    const buffer: Buffer = await filePart.toBuffer();
    if (buffer.length > 10 * 1024 * 1024) {
      throw new Error('Ukuran berkas maksimal 10MB.');
    }

    // Magic-byte check untuk mencegah file video (MP4/MOV/MKV/WebM/AVI) yang di-rename menjadi .pdf/.jpg
    const isMp4OrMov = buffer.length >= 12 && buffer.slice(4, 8).toString('ascii') === 'ftyp';
    const isMkvOrWebm = buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
    const isAvi = buffer.length >= 12 && buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'AVI ';
    if (isMp4OrMov || isMkvOrWebm || isAvi) {
      throw new Error('Berkas terdeteksi sebagai video. Silakan unggah ke YouTube/TikTok/Instagram/Facebook/Drive lalu tempel tautannya.');
    }

    const uploadDir = path.join(process.cwd(), 'uploads', 'classroom', tenantId);
    fs.mkdirSync(uploadDir, { recursive: true });

    const uniqueName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${origName.slice(-60)}`;
    const fullPath = path.join(uploadDir, uniqueName);
    fs.writeFileSync(fullPath, buffer);

    return {
      nama: origName.slice(0, 180),
      url: `/uploads/classroom/${tenantId}/${uniqueName}`,
      tipe: 'FILE',
    };
  }
}
