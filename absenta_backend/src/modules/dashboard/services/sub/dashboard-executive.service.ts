// @ts-nocheck
import { prisma } from '@/utils/prisma';
import { AbsensiMode } from '@/constants/enums';
import { formatTenantTime, getTenantTimezone, getTenantOffsetString, getTenantDayRange } from '@/utils/timezone.utils';
import { sesiLifecycleService, SesiLifecycleService } from '@/modules/attendance/sesi-absensi/services/sesi-lifecycle.service';
import { CACHE_KEYS, CACHE_TTL } from '@/constants/cache-keys';
import { cacheService } from '@/utils/cache.service';
import { applyDataScope } from '@/utils/applyDataScope';
import { AttendanceRuleEngine } from '@/domain/attendance/AttendanceRuleEngine';
import { DashboardCommonHelper } from './dashboard-common.helper';

export class DashboardExecutiveService {
  private helper = new DashboardCommonHelper();
  private resolveDayRange(...args: any[]) { return this.helper.resolveDayRange(...args); }

  async getOverview(tenantId: string | null, tanggal?: string, scope?: DataScope) {
    const { startOfDay, endOfDay, dateStr } = await this.resolveDayRange(tenantId, tanggal);
    // Cache key should include scope fingerprints if scope is restricted
    const scopeKey = scope?.kelasIds ? `scope-${scope.kelasIds.join(',')}` : 'global';
    const cacheKey = CACHE_KEYS.DASHBOARD.OVERVIEW(tenantId, `${dateStr}-${scopeKey}`);
    
    // 📊 Cache overview dengan TTL pendek karena data real-time
    return await cacheService.getOrSet(
      cacheKey,
      async () => {
    // Build where clause based on tenantId
    const siswaWhereClause: any = {
      status: 'AKTIF'
    };
    const guruWhereClause: any = {};

    // If tenantId is provided, filter by tenant; otherwise get all data (SUPERADMIN)
    if (tenantId) {
      siswaWhereClause.tenant_id = tenantId;
      guruWhereClause.tenant_id = tenantId;
    }

    if (scope) {
      // applyDataScope updates the where clause based on tenant, user, and kelas scopes
      const siswaScope = applyDataScope(siswaWhereClause, scope, 'kelas_id');
      Object.assign(siswaWhereClause, siswaScope);
    }

    // Filter sesi berdasarkan SesiAbsensi.tanggal / SesiGerbang.tanggal (bukan created_at)
    // agar data backfill pertemuan semester lalu yang diinput hari ini tidak ikut terhitung.
    const sessionDateWhere: any = {
      tanggal: {
        gte: startOfDay,
        lte: endOfDay
      }
    };
    if (tenantId) {
      sessionDateWhere.tenant_id = tenantId;
    }

    const [sesiAbsensiToday, sesiGerbangToday] = await Promise.all([
      prisma.sesiAbsensi.findMany({
        where: sessionDateWhere,
        select: { id: true }
      }),
      prisma.sesiGerbang.findMany({
        where: sessionDateWhere,
        select: { id: true }
      })
    ]);

    const sesiIds = sesiAbsensiToday.map((s) => s.id);
    const sesiGerbangIds = sesiGerbangToday.map((s) => s.id);

    const absenSiswaWhere: any = {
      sesi_id: { in: sesiIds },
      ...(tenantId ? { tenant_id: tenantId } : {})
    };
    const gerbangSiswaWhere: any = {
      sesi_gerbang_id: { in: sesiGerbangIds },
      arah: 'GERBANG_DATANG',
      ...(tenantId ? { tenant_id: tenantId } : {})
    };

    if (scope) {
      Object.assign(absenSiswaWhere, applyDataScope(absenSiswaWhere, scope, 'kelas_id_snapshot'));
      Object.assign(gerbangSiswaWhere, applyDataScope(gerbangSiswaWhere, scope, 'kelas_id_snapshot'));
    }

    const absenGuruWhere: any = {
      sesi_id: { in: sesiIds },
      ...(tenantId ? { tenant_id: tenantId } : {})
    };
    const gerbangGuruWhere: any = {
      sesi_gerbang_id: { in: sesiGerbangIds },
      arah: 'GERBANG_DATANG',
      ...(tenantId ? { tenant_id: tenantId } : {})
    };

    // Total & Kehadiran (Siswa, Guru, Gerbang) - Executed in Parallel via Promise.all
    const [
      totalSiswa,
      totalGuru,
      absenSiswaRows,
      absenGuruRows,
      gerbangSiswaRows,
      gerbangGuruRows
    ] = await Promise.all([
      prisma.siswa.count({ where: siswaWhereClause }),
      prisma.guru.count({ where: guruWhereClause }),
      sesiIds.length > 0
        ? prisma.absenSiswa.findMany({
            where: absenSiswaWhere,
            select: { siswa_id: true, siswa_akademik_id: true, status: true }
          })
        : Promise.resolve([]),
      sesiIds.length > 0
        ? prisma.absenGuru.findMany({
            where: absenGuruWhere,
            select: { guru_id: true, status: true }
          })
        : Promise.resolve([]),
      sesiGerbangIds.length > 0
        ? prisma.absenGerbangSiswa.findMany({
            where: gerbangSiswaWhere,
            select: { siswa_id: true, status: true }
          })
        : Promise.resolve([]),
      sesiGerbangIds.length > 0
        ? prisma.absenGerbangGuru.findMany({
            where: gerbangGuruWhere,
            select: { guru_id: true, status: true }
          })
        : Promise.resolve([])
    ]);

    type CanonicalStatus = 'HADIR' | 'SAKIT' | 'IZIN' | 'ALPA';
    const statusPriority: Record<CanonicalStatus, number> = {
      HADIR: 4,
      SAKIT: 3,
      IZIN: 2,
      ALPA: 1
    };
    const normalizeStatus = (raw: unknown): CanonicalStatus | null => {
      const s = String(raw || '').toUpperCase();
      if (s === 'HADIR' || s === 'TERLAMBAT' || s === 'TAP_MASUK') return 'HADIR';
      if (s === 'SAKIT') return 'SAKIT';
      if (s === 'IZIN' || s === 'DISPEN') return 'IZIN';
      if (s === 'ALPA' || s === 'ALPHA') return 'ALPA';
      return null;
    };
    const mergeStatus = (map: Map<string, CanonicalStatus>, entityKey: string | null | undefined, rawStatus: unknown) => {
      if (!entityKey) return;
      const normalized = normalizeStatus(rawStatus);
      if (!normalized) return;
      const prev = map.get(entityKey);
      if (!prev || statusPriority[normalized] > statusPriority[prev]) {
        map.set(entityKey, normalized);
      }
    };

    // Deduplikasi per siswa unik (1 siswa = maksimal 1 status per hari).
    // Status siswa diselesaikan AttendanceRuleEngine (SSOT domain): status dominan antar
    // kanal/sesi, dengan surat izin/sakit disetujui sebagai penentu mutlak.
    const approvedLeaves = await prisma.permohonanIzinSiswa.findMany({
      where: {
        ...(tenantId ? { tenant_id: tenantId } : {}),
        status: 'DISETUJUI',
        tanggal_mulai: { lte: endOfDay },
        tanggal_selesai: { gte: startOfDay },
      },
      select: { siswa_id: true, tipe_izin: true },
    });
    const approvedLeaveStatusBySiswa = new Map<string, string>();
    approvedLeaves.forEach((l) => {
      if (l.siswa_id && !approvedLeaveStatusBySiswa.has(l.siswa_id)) {
        approvedLeaveStatusBySiswa.set(l.siswa_id, AttendanceRuleEngine.mapTipeIzinToStatus(l.tipe_izin));
      }
    });

    const studentTapsMap = new Map<string, { gate: any[]; class: any[] }>();
    const getStudentTaps = (key: string) => {
      if (!studentTapsMap.has(key)) studentTapsMap.set(key, { gate: [], class: [] });
      return studentTapsMap.get(key)!;
    };
    for (const row of absenSiswaRows) {
      const key = row.siswa_id || row.siswa_akademik_id;
      if (!key) continue;
      getStudentTaps(key).class.push({ status: row.status });
    }
    for (const row of gerbangSiswaRows) {
      if (!row.siswa_id) continue;
      getStudentTaps(row.siswa_id).gate.push({ arah: 'GERBANG_DATANG', status: row.status });
    }

    let siswaHadir = 0;
    let siswaSakit = 0;
    let siswaIzin = 0;
    let siswaAlpa = 0;
    for (const [siswaKey, taps] of studentTapsMap.entries()) {
      const res = AttendanceRuleEngine.calculateHybridStatus(
        taps.gate,
        taps.class,
        null,
        approvedLeaveStatusBySiswa.get(siswaKey) || null
      );
      const st = res.status === 'DISPEN' ? 'IZIN' : res.status;
      if (st === 'HADIR') siswaHadir++;
      else if (st === 'SAKIT') siswaSakit++;
      else if (st === 'IZIN') siswaIzin++;
      else siswaAlpa++;
    }

    // Deduplikasi per guru unik (gabungkan KBM & Gerbang Datang)
    const guruStatusMap = new Map<string, CanonicalStatus>();
    for (const row of absenGuruRows) {
      mergeStatus(guruStatusMap, row.guru_id, row.status);
    }
    for (const row of gerbangGuruRows) {
      mergeStatus(guruStatusMap, row.guru_id, row.status);
    }

    let guruHadir = 0;
    let guruTidakHadir = 0;
    for (const st of guruStatusMap.values()) {
      if (st === 'HADIR') guruHadir++;
      else if (st === 'ALPA') guruTidakHadir++;
    }

    const gateMasuk =
      new Set(gerbangSiswaRows.map((r) => r.siswa_id).filter(Boolean)).size +
      new Set(gerbangGuruRows.map((r) => r.guru_id).filter(Boolean)).size;

    // Hitung persentase (cap maksimal 100%)
    const persentaseSiswa = totalSiswa > 0 ? Math.min(100, Math.round((siswaHadir / totalSiswa) * 100)) : 0;
    const persentaseGuru = totalGuru > 0 ? Math.min(100, Math.round((guruHadir / totalGuru) * 100)) : 0;

    return {
      tanggal: dateStr,
      total_siswa: totalSiswa,
      total_guru: totalGuru,
      siswa_hadir: siswaHadir,
      siswa_izin: siswaIzin,
      siswa_sakit: siswaSakit,
      siswa_alpa: siswaAlpa,
      guru_hadir: guruHadir,
      guru_tidak_hadir: guruTidakHadir,
      persentase_siswa: persentaseSiswa,
      persentase_guru: persentaseGuru,
      gate_masuk: gateMasuk
    };
      },
      CACHE_TTL.DASHBOARD
    );
  }

  /**
   * 🆕 Get Guru Attendance Status
   */

  async getAnalyticsStats(tenantId: string | null) {
    const [usersCount] = await Promise.all([
      prisma.user.count({
        where: tenantId ? { tenant_id: tenantId } : {}
      }),
    ]);

    return {
      users: usersCount,
      billings: 0,
      payments: 0,
      revenue: 0
    };
  }

  async getRecentTenantRegistrations(limit: number = 10, days: number = 30) {
    const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(100, limit)) : 10;
    const safeDays = Number.isFinite(days) ? Math.max(1, Math.min(365, days)) : 30;
    const since = new Date();
    since.setDate(since.getDate() - safeDays);

    const logs = await prisma.activityLog.findMany({
      where: {
        action: 'TENANT_REGISTERED',
        created_at: { gte: since }
      },
      orderBy: { created_at: 'desc' },
      take: safeLimit,
      include: {
        Tenant: true,
        User: {
          select: { id: true, full_name: true, email: true }
        }
      }
    });

    return (logs as any[]).map((l) => ({
      id: l.id,
      tenant_id: l.tenant_id,
      tenant_name: l.Tenant?.name,
      tenant_domain: l.Tenant?.custom_domain || (l.Tenant?.subdomain ? `${l.Tenant.subdomain}.absenta.id` : null),
      admin_user: l.User ? { id: l.User.id, full_name: l.User.full_name, email: l.User.email } : null,
      timestamp: l.created_at,
      metadata: (() => {
        try {
          return l.metadata ? JSON.parse(l.metadata) : null;
        } catch {
          return null;
        }
      })()
    }));
  }

  /**
   * 🆕 Get Violation Stats
   */

  async getViolationStats(tenantId: string | null, scope?: DataScope) {
    let where: any = {
      tenant_id: tenantId || undefined
    };

    if (scope) {
      where = applyDataScope(where, scope);
    }

    const violations = await prisma.pelanggaranSiswa.findMany({
      where,
      include: {
        Siswa: {
          include: {
            Kelas: true
          }
        }
      },
      orderBy: {
        created_at: 'desc'
      },
      take: 10
    });

    return violations.map(v => ({
      id: v.id,
      student: v.Siswa.nama_siswa,
      class: v.Siswa.Kelas?.nama_kelas || 'Tanpa Kelas',
      violation: v.jenis_pelanggaran,
      points: v.poin,
      date: v.tanggal.toISOString(),
      status: v.status
    }));
  }

  /**
   * 🆕 Get Supervision Schedule
   */
  async getSupervisionSchedule(tenantId: string | null) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endOfDay = new Date(today);
    endOfDay.setHours(23, 59, 59, 999);

    const schedules = await prisma.supervisiGuru.findMany({
      where: {
        tenant_id: tenantId || undefined,
        tanggal: {
          gte: today,
          lte: endOfDay
        }
      },
      include: {
        Guru: true
      },
      orderBy: {
        jam_ke: 'asc'
      }
    });

    return schedules.map(s => ({
      id: s.id,
      teacher: s.Guru.nama_guru,
      subject: s.mapel || '-',
      class: s.kelas || '-',
      time: s.jam_ke ? `Jam ke-${s.jam_ke}` : '-',
      status: s.status
    }));
  }

  async getKepsekEscalations(tenantId: string | null, limit: number = 10) {
    const cacheKey = CACHE_KEYS.DASHBOARD.EWS_ESCALATIONS(tenantId, limit);
    return await cacheService.getOrSet(
      cacheKey,
      async () => {
        const violations = await prisma.pelanggaranSiswa.findMany({
          where: {
            tenant_id: tenantId || undefined,
            status: { not: 'SELESAI' }
          },
          include: {
            Siswa: {
              include: {
                Kelas: true
              }
            }
          },
          orderBy: {
            created_at: 'desc'
          },
          take: Math.min(Math.max(Number(limit) || 10, 1), 50)
        });

        return violations.map(v => ({
          id: v.id,
          title: `${v.jenis_pelanggaran} - ${v.Siswa?.nama_siswa || 'Siswa'} (${v.Siswa?.Kelas?.nama_kelas || '-'})`,
          source: 'Kesiswaan',
          status: mapViolationStatusToEscalationStatus(v.status),
          created_at: v.created_at ? v.created_at.toISOString() : new Date().toISOString(),
          priority: priorityFromPoints(v.poin),
          points: v.poin
        }));
      },
      CACHE_TTL.DASHBOARD
    );
  }

  /**
   * 🆕 Get Kurikulum Global Monitoring Data
   */
  /**
   * 🆕 Get Kurikulum Global Monitoring Data
   */
  async getKurikulumMonitoringGlobal(
    tenantId: string | null,
    tanggal?: string,
    tahunPelajaranId?: string,
    semesterId?: string
  ) {
    const tz = await getTenantTimezone(tenantId);
    const dateStr = tanggal || new Date().toLocaleDateString('sv-SE', { timeZone: tz || 'Asia/Jakarta' });
    const offsetStr = getTenantOffsetString(tz);
    const cacheKey = `${CACHE_KEYS.DASHBOARD.KURIKULUM_MONITORING(tenantId, dateStr)}:${tahunPelajaranId || 'all'}:${semesterId || 'all'}`;

    return await cacheService.getOrSet(
      cacheKey,
      async () => {
        const startOfDay = new Date(`${dateStr}T00:00:00.000${offsetStr}`);
        const endOfDay = new Date(`${dateStr}T23:59:59.999${offsetStr}`);

        const where: any = { tenant_id: tenantId || undefined };

        // 1. Total & Active Classes
        const totalClasses = await prisma.kelas.count({ where });

        // Unify session list with SesiLifecycleService (includes scheduled KBM sessions)
        const lifecycleRes = await SesiLifecycleService.getInstance().list(
          tenantId || '',
          {},
          {
            tanggal: dateStr,
            include_scheduled: true,
            summary: true,
            limit: 1000,
            tahun_pelajaran_id: tahunPelajaranId,
            semester_id: semesterId,
          }
        );

        const sessionList = Array.isArray(lifecycleRes.data) ? lifecycleRes.data : [];

        // 🛡️ Isolasi KBM Murni: Pisahkan sesi pembelajaran kelas dari kegiatan pembiasaan/non-KBM
        const isKbmSession = (s: any) =>
          !s.jadwal_kegiatan_id &&
          (!s.jenis_kegiatan || String(s.jenis_kegiatan).toUpperCase() === 'KBM') &&
          !String(s.mapel_nama || s.kegiatan || '').toUpperCase().includes('KETARUNAAN') &&
          !String(s.mapel_nama || s.kegiatan || '').toUpperCase().includes('DUHA') &&
          !String(s.mapel_nama || s.kegiatan || '').toUpperCase().includes('DHUHA') &&
          !String(s.mapel_nama || s.kegiatan || '').toUpperCase().includes('UPACARA') &&
          !String(s.mapel_nama || s.kegiatan || '').toUpperCase().includes('APEL');

        const kbmSessionList = sessionList.filter(isKbmSession);
        const nonKbmSessionList = sessionList.filter((s: any) => !isKbmSession(s));

        const activeClasses = kbmSessionList.filter((s: any) => s.status === 'BERLANGSUNG' || s.isLive || s._summary?.isLive).length;

        // 2. Teacher Presence & Supervision
        const [totalTeachers, teacherPresent, supervisionCount] = await Promise.all([
          prisma.guru.count({ where }),
          prisma.absenGuru.count({
            where: {
              ...where,
              created_at: { gte: startOfDay, lte: endOfDay },
              status: { in: ['Hadir', 'Hadir / Mengajar', 'HADIR', 'HADIR / MENGAJAR'] }
            }
          }),
          prisma.supervisiGuru.count({
            where: {
              ...where,
              tanggal: { gte: startOfDay, lte: endOfDay }
            }
          })
        ]);

        // 3. Consolidated SSOT Session Stats for Monitoring Page (Murni KBM)
        const sessionStats = SesiLifecycleService.aggregateSessionStats(kbmSessionList);
        const activitySessionStats = SesiLifecycleService.aggregateSessionStats(nonKbmSessionList);

        // 4. Calculate Health Score
        const ka = activeClasses;
        const kt = totalClasses || 1;
        const gh = teacherPresent;
        const gt = totalTeachers || 1;
        const healthScore = Math.round((ka / kt) * 60 + (gh / gt) * 40);

        return {
          healthScore,
          activeClasses,
          totalClasses,
          teacherPresent,
          totalTeachers,
          supervisionCount,
          sessionStats,
          activitySessionStats,
          totalKbmSessions: kbmSessionList.length,
          totalActivitySessions: nonKbmSessionList.length,
          sessionStats,
          timestamp: new Date().toISOString()
        };
      },
      CACHE_TTL.DASHBOARD
    );
  }

  /**
   * 2️⃣ Statistik Harian per Kelas
   */
}

function mapViolationStatusToEscalationStatus(status: string): string {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'BARU' || normalized === 'PENDING') return 'Waiting';
  if (normalized === 'PROSES' || normalized === 'IN_PROGRESS') return 'Review';
  if (normalized === 'SELESAI' || normalized === 'DONE') return 'Done';
  return status;
}

function priorityFromPoints(points: number): 'High' | 'Medium' | 'Low' {
  const p = Number(points) || 0;
  if (p >= 50) return 'High';
  if (p >= 20) return 'Medium';
  return 'Low';
}

