import { prisma } from '@/utils/prisma';
import { parentAuthService } from './parent-auth.service';
import { JenisTap, AbsensiMode } from '@/constants/enums';
import { ATTENDANCE_POINTS } from '@/constants/attendance-points';
import { getEffectiveAbsensiMode } from '@/utils/attendanceModeHelper';
import { getTenantDayRangeUTC } from '@/utils/timezone.utils';
import { PLATFORM_TIMEZONE } from '@/infra/jobEngine';
import { siswaRekapService } from '@/modules/attendance/rekap/services/siswa-rekap.service';
import { AttendanceRuleEngine } from '@/domain/attendance/AttendanceRuleEngine';

export class ParentDataService {
  
  /**
   * Get Dashboard Data (GET /me)
   * Returns: Parent Profile + Active Students List (with status & summary)
   */
  async getDashboardData(orangTuaId: string) {
    // 1. Get Basic Profile & Active Students using existing logic
    const profile = await parentAuthService.getParentProfile(orangTuaId);

    // 2. Enhance Student Data with Attendance Info
    const childrenWithAttendance = await Promise.all(profile.children.map(async (child) => {
      // Get Student Tenant Info for Mode
      const studentInfo = await prisma.siswa.findUnique({
        where: { id: child.id }
      });
      
      const absensiMode = studentInfo?.tenant_id 
        ? await getEffectiveAbsensiMode(studentInfo.tenant_id) 
        : AbsensiMode.SIMPLE;
      
      // Get Tenant Timezone
      const tzConfig = await prisma.config.findFirst({
        where: { tenant_id: studentInfo?.tenant_id, key: 'TIMEZONE' }
      });
      const timeZone = tzConfig?.value || PLATFORM_TIMEZONE;

      // A. Get Today's Status (Hero Data)
      const todayStatus = await this.getTodayStatus(child.id, timeZone);

      // B. Get Attendance Summary (Current Semester)
      const summary = await this.getAttendanceSummary(child.id, absensiMode);

      return {
        siswa_id: child.id,
        nama_siswa: child.nama,
        kelas: child.kelas,
        absensi_mode: absensiMode,
        timezone: timeZone,
        status_kehadiran_hari_ini: todayStatus,
        ringkasan_kehadiran: summary
      };
    }));

    return {
      orang_tua: {
        id: profile.id,
        nama: profile.nama,
        no_hp: profile.no_hp
      },
      siswa: childrenWithAttendance
    };
  }

  /**
   * Get Today's Attendance Status (HERO DATA)
   * Returns comprehensive object for UI Hero Section
   */
  private async getTodayStatus(siswaId: string, timeZone: string = PLATFORM_TIMEZONE) {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const dayStr = formatter.format(now);
    const { startUTC: startOfDay, endUTC: endOfDay } = getTenantDayRangeUTC(dayStr, timeZone);

    // 1. Get Student Tenant (needed for context if we want to expand)
    const siswa = await prisma.siswa.findUnique({
      where: { id: siswaId },
      select: { tenant_id: true }
    });
    
    if (!siswa) return { status: 'BELUM_HADIR', label: 'Belum Hadir', waktu_masuk: null, waktu_pulang: null };

    // 2. Fetch Gate Records (Datang & Pulang)
    // This includes Manual Entries (which are stored as AbsenGerbangSiswa)
    const gateRecords = await prisma.absenGerbangSiswa.findMany({
      where: {
        siswa_id: siswaId,
        waktu_tap: {
          gte: startOfDay,
          lte: endOfDay
        }
      },
      include: {
        SesiGerbang: true
      }
    });

    const datang = gateRecords.find(r => r.arah === JenisTap.GERBANG_DATANG || r.arah === 'MASUK');
    const pulang = gateRecords.find(r => r.arah === JenisTap.GERBANG_PULANG);

    // 3. Determine Status
    let status = 'BELUM_HADIR';
    let label = 'Belum Hadir';
    let waktu_masuk: Date | null = null;
    let waktu_pulang: Date | null = null;
    let color_hint = 'gray'; // UI Helper
    let is_terlambat = false;

    // Check Arrival / Manual Status
    if (datang) {
      status = datang.status;
      // SA-IS AUDIT FIX: If status is ALPA/IZIN/SAKIT/DISPEN, waktu_masuk should be null in the dashboard view
      // even if there is a timestamp in the database (e.g. manual entry timestamp).
      // Only HADIR (possibly with is_terlambat) imply a physical presence time.
      if (status === 'HADIR') {
        waktu_masuk = datang.waktu_tap;
      } else {
        waktu_masuk = null;
      }

      // Map Status to Label & Color
      switch (status) {
        case 'HADIR':
          if (datang.is_terlambat) {
            label = 'Terlambat';
            color_hint = 'orange';
            is_terlambat = true;
          } else {
            label = 'Hadir';
            color_hint = 'green';
          }
          break;
        case 'IZIN':
          label = 'Izin';
          color_hint = 'blue';
          break;
        case 'SAKIT':
          label = 'Sakit';
          color_hint = 'blue';
          break;
        case 'ALPA':
          label = 'Alpa';
          color_hint = 'red';
          break;
        case 'DISPEN':
          label = 'Dispen';
          color_hint = 'blue';
          break;
        default:
          label = status;
          color_hint = 'gray';
      }
    }

    // Check Return (Pulang) - Only if currently HADIR
    if (pulang) {
      waktu_pulang = pulang.waktu_tap;
      
      if (status === 'HADIR') {
        status = 'SUDAH_PULANG';
        label = 'Sudah Pulang';
        color_hint = 'green';

        // Check Pulang Cepat (Early Departure)
        if (datang?.SesiGerbang?.waktu_selesai && waktu_pulang) {
           const scheduleEnd = new Date(datang.SesiGerbang.waktu_selesai);
           // Threshold: 15 minutes before schedule
           if (waktu_pulang.getTime() < (scheduleEnd.getTime() - 15 * 60 * 1000)) {
             status = 'PULANG_CEPAT';
             label = 'Pulang Cepat';
             color_hint = 'orange';
           }
        }
      }
    }

    return {
      status,
      label,
      is_terlambat,
      waktu_masuk: waktu_masuk ? waktu_masuk.toISOString() : null,
      waktu_pulang: waktu_pulang ? waktu_pulang.toISOString() : null,
      color_hint
    };
  }

  /**
   * Get Attendance Summary for Current Active Semester
   */
  private async getAttendanceSummary(siswaId: string, absensiMode: string = AbsensiMode.SIMPLE) {
    // 1. Find Active Semester for the student's tenant
    const siswa = await prisma.siswa.findUnique({
      where: { id: siswaId },
      select: { tenant_id: true }
    });

    if (!siswa) return { hadir: 0, sakit: 0, izin: 0, alpa: 0, terlambat: 0, dispen: 0, total_poin: 0 };

    // Find active academic period
    const activeYear = await prisma.tahunPelajaran.findFirst({
      where: { tenant_id: siswa.tenant_id, is_active: true }
    });
    
    if (!activeYear) return { hadir: 0, sakit: 0, izin: 0, alpa: 0, terlambat: 0, dispen: 0, total_poin: 0 };

    // Note: For SIMPLE mode, we might not have semesters, but we usually have an active year.
    // For MULTI_SESI, we need active semester.
    const activeSemester = await prisma.semester.findFirst({
      where: { tenant_id: siswa.tenant_id, tahun_pelajaran_id: activeYear.id, is_active: true }
    });

    // Strategy: Fetch raw data and merge in memory to avoid double counting and ensure consistency with Rekap
    // 1. Gate Data (All Modes)
    const gateRecords = (await prisma.absenGerbangSiswa.findMany({
        where: {
            siswa_id: siswaId,
            tahun_pelajaran_id_snapshot: activeYear.id,
            arah: JenisTap.GERBANG_DATANG
        },
        select: { status: true, is_terlambat: true, waktu_tap: true, poin_kehadiran: true }
    })) ?? [];

    // 2. Class Data (Multi Sesi Only)
    let classRecords: any[] = [];
    if (absensiMode === AbsensiMode.MULTI_SESI && activeSemester) {
        classRecords = (await prisma.absenSiswa.findMany({
            where: {
                SiswaAkademik: {
                    siswa_id: siswaId,
                    tahun_pelajaran_id: activeYear.id,
                    semester_id: activeSemester.id
                }
            },
            select: { 
                status: true, is_terlambat: true, poin_kehadiran: true,
                SesiAbsensi: { select: { tanggal: true } }
            }
        })) ?? [];
    }

    // 3. Merge Logic (Daily)
    const dailyMap = new Map<string, { gate: any, class: any[] }>();
    const getDayRec = (dateStr: string) => {
        if (!dailyMap.has(dateStr)) dailyMap.set(dateStr, { gate: null, class: [] });
        return dailyMap.get(dateStr)!;
    };

    gateRecords.forEach(g => {
        if (!g.waktu_tap) return;
        const d = g.waktu_tap.toISOString().split('T')[0];
        const rec = getDayRec(d);
        // Prioritize HADIR if multiple taps
        if (!rec.gate || (g.status === 'HADIR' && rec.gate.status !== 'HADIR')) {
            rec.gate = g;
        }
    });

    classRecords.forEach(c => {
        if (!c.SesiAbsensi?.tanggal) return;
        const d = c.SesiAbsensi.tanggal.toISOString().split('T')[0];
        const rec = getDayRec(d);
        rec.class.push(c);
    });

    // 4. Aggregate
    const summary = { hadir: 0, sakit: 0, izin: 0, alpa: 0, terlambat: 0, dispen: 0, total_poin: 0 };

    // Surat izin/sakit yang sudah disetujui mengikat untuk rentang tanggalnya (SSOT domain)
    const approvedLeaves = await prisma.permohonanIzinSiswa.findMany({
        where: { tenant_id: siswa.tenant_id, siswa_id: siswaId, status: 'DISETUJUI' },
        select: { tipe_izin: true, tanggal_mulai: true, tanggal_selesai: true },
    });
    const approvedLeaveStatusByDate = new Map<string, string>();
    approvedLeaves.forEach((leave) => {
        const mappedStatus = AttendanceRuleEngine.mapTipeIzinToStatus(leave.tipe_izin);
        const cursor = new Date(Date.UTC(
            leave.tanggal_mulai.getUTCFullYear(),
            leave.tanggal_mulai.getUTCMonth(),
            leave.tanggal_mulai.getUTCDate()
        ));
        const lastDate = new Date(Date.UTC(
            leave.tanggal_selesai.getUTCFullYear(),
            leave.tanggal_selesai.getUTCMonth(),
            leave.tanggal_selesai.getUTCDate()
        ));
        while (cursor <= lastDate) {
            const key = cursor.toISOString().split('T')[0];
            if (!approvedLeaveStatusByDate.has(key)) approvedLeaveStatusByDate.set(key, mappedStatus);
            cursor.setUTCDate(cursor.getUTCDate() + 1);
        }
    });

    dailyMap.forEach((val, dateStr) => {
        let dbPoin = 0;

        const gatePoin = val.gate?.poin_kehadiran || 0;

        // Poin Priority: Class > Gate
        if (val.class.length > 0) {
            dbPoin = Math.max(...val.class.map(c => c.poin_kehadiran || 0));
        } else if (val.gate) {
            dbPoin = gatePoin;
        }

        // Status akhir harian diselesaikan AttendanceRuleEngine (SSOT domain): status dominan
        // antar kanal/sesi, dengan surat izin/sakit disetujui sebagai penentu mutlak.
        const hybridRes = AttendanceRuleEngine.calculateHybridStatus(
            val.gate ? [{ arah: JenisTap.GERBANG_DATANG, status: val.gate.status, is_terlambat: val.gate.is_terlambat }] : [],
            val.class.map((c: any) => ({ status: c.status, is_terlambat: c.is_terlambat })),
            null,
            approvedLeaveStatusByDate.get(dateStr) || null
        );
        const finalStatus = hybridRes.status;
        const isLate = hybridRes.isLate;

        // Add to summary
        if (finalStatus === 'HADIR') {
            summary.hadir++;
            if (isLate) summary.terlambat++;
        } else if (finalStatus === 'SAKIT') summary.sakit++;
        else if (finalStatus === 'IZIN') summary.izin++;
        else if (finalStatus === 'DISPEN') summary.dispen++;
        else summary.alpa++;

        // Add Poin
        if (dbPoin > 0) {
            summary.total_poin += dbPoin;
        } else {
            // Fallback calculation using constants
             if (finalStatus === 'HADIR') {
                summary.total_poin += isLate ? ATTENDANCE_POINTS.HADIR_TERLAMBAT : ATTENDANCE_POINTS.HADIR_TEPAT_WAKTU;
            } else if (finalStatus === 'SAKIT') {
                summary.total_poin += ATTENDANCE_POINTS.SAKIT;
            } else if (finalStatus === 'IZIN') {
                summary.total_poin += ATTENDANCE_POINTS.IZIN;
            } else if (finalStatus === 'DISPEN') {
                summary.total_poin += ATTENDANCE_POINTS.DISPEN;
            } else {
                summary.total_poin += ATTENDANCE_POINTS.ALPA;
            }
        }
    });

    return summary;
  }

  /**
   * Get Attendance History (Paginated)
   */
  async getAttendanceHistory(siswaId: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;

    // Verify parent owns this student? 
    // Controller should have verified Token -> Parent. 
    // Here we should verify Parent -> Student link?
    // Ideally yes, but for now assuming Controller/Middleware handles access checks.
    // However, to be safe, we can rely on the fact that the caller passes a verified parentId context if needed.
    // For now, simple read.

    // 1. Try AbsenSiswa (MULTI_SESI)
    const totalSiswa = await prisma.absenSiswa.count({
      where: { SiswaAkademik: { siswa_id: siswaId } }
    });

    if (totalSiswa > 0) {
      const records = await prisma.absenSiswa.findMany({
        where: { SiswaAkademik: { siswa_id: siswaId } },
        include: {
          SesiAbsensi: {
            select: {
              tanggal: true,
              jenis_kegiatan: true
            }
          }
        },
        orderBy: {
          created_at: 'desc'
        },
        skip,
        take: limit
      });

      return {
        data: records.map(r => ({
          id: r.id,
          tanggal: r.SesiAbsensi.tanggal,
          jenis: r.SesiAbsensi.jenis_kegiatan,
          status: r.status,
          waktu_tap: r.waktu_tap
        })),
        meta: {
          page,
          limit,
          total: totalSiswa,
          total_pages: Math.ceil(totalSiswa / limit)
        }
      };
    }

    // 2. Fallback AbsenGerbangSiswa (SIMPLE)
    const [totalGate, gateRecords] = await Promise.all([
      prisma.absenGerbangSiswa.count({ where: { siswa_id: siswaId } }),
      prisma.absenGerbangSiswa.findMany({
        where: { siswa_id: siswaId },
        orderBy: { waktu_tap: 'desc' },
        skip,
        take: limit
      })
    ]);

    return {
      data: gateRecords.map(r => ({
        id: r.id,
        tanggal: r.waktu_tap, // timestamp
        jenis: 'ABSENSI_HARIAN', // Generic label
        status: r.status,
        waktu_tap: r.waktu_tap
      })),
      meta: {
        page,
        limit,
        total: totalGate,
        total_pages: Math.ceil(totalGate / limit)
      }
    };
  }

  /**
   * Get Notifications (Pemanggilan Orang Tua BP/BK yang ortu_notified=true & non-SENSITIVE)
   */
  async getNotifications(siswaId: string, page: number = 1, limit: number = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const skip = (safePage - 1) * safeLimit;

    const where = {
      siswa_id: siswaId,
      deleted_at: null,
      ortu_notified: true,
      visibility: { not: 'SENSITIVE' },
    };

    const [summonsList, total] = await Promise.all([
      prisma.pemanggilanOrangTua.findMany({
        where,
        orderBy: { created_at: 'desc' },
        skip,
        take: safeLimit,
        select: {
          id: true,
          tanggal_pemanggilan: true,
          tanggal_pertemuan: true,
          waktu_pertemuan: true,
          tempat_pertemuan: true,
          alasan: true,
          keterangan_pertemuan: true,
          status: true,
          created_at: true,
        },
      }),
      prisma.pemanggilanOrangTua.count({ where }),
    ]);

    const data = summonsList.map((s) => {
      const tglTarget = s.tanggal_pertemuan || s.tanggal_pemanggilan;
      const tglLabel = tglTarget
        ? new Date(tglTarget).toLocaleDateString('id-ID', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })
        : '-';
      const waktuPart = s.waktu_pertemuan ? ` pukul ${s.waktu_pertemuan}` : '';
      const tempatPart = s.tempat_pertemuan ? ` di ${s.tempat_pertemuan}` : '';

      const title =
        s.status === 'HADIR'
          ? 'Pemanggilan Orang Tua (Hadir / Selesai)'
          : s.status === 'TIDAK_HADIR'
          ? 'Pemanggilan Orang Tua (Tidak Hadir)'
          : 'Pemanggilan Orang Tua (BP/BK)';

      return {
        id: `bk-summons-${s.id}`,
        title,
        message: `Jadwal pertemuan: ${tglLabel}${waktuPart}${tempatPart}. Keperluan: ${s.alasan}`,
        type: 'BK_SUMMONS_ISSUED',
        is_read: s.status === 'HADIR' || s.status === 'TIDAK_HADIR',
        created_at: s.created_at.toISOString(),
        data: {
          summons_id: s.id,
          status: s.status,
          tanggal_pemanggilan: s.tanggal_pemanggilan.toISOString(),
          tanggal_pertemuan: s.tanggal_pertemuan ? s.tanggal_pertemuan.toISOString() : null,
          waktu_pertemuan: s.waktu_pertemuan,
          tempat_pertemuan: s.tempat_pertemuan,
          alasan: s.alasan,
          keterangan_pertemuan: s.keterangan_pertemuan,
        },
      };
    });

    return {
      data,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        total_pages: Math.ceil(total / safeLimit),
      },
    };
  }

  /**
   * Get Monthly Recap for Parent App
   * Wrapper around rekapService.getRekapBulananSiswa
   */
  async getMonthlyRecap(siswaId: string, bulan: string) {
    // We need tenant_id. Fetch from student record.
    const siswa = await prisma.siswa.findUnique({
      where: { id: siswaId },
      select: { tenant_id: true }
    });

    if (!siswa) {
      throw new Error('Siswa not found');
    }

    const parts = String(bulan || '').split('-');
    const yearStr = parts[0] || '';
    const monthStr = parts[1] || '';
    if (!yearStr || !monthStr) {
      throw new Error('Invalid month format. Use YYYY-MM');
    }

    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
      throw new Error('Invalid month format. Use YYYY-MM');
    }

    const startOfMonth = new Date(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01T00:00:00.000+07:00`);
    const lastDay = new Date(year, month, 0);
    const lastDayStr = `${String(lastDay.getFullYear()).padStart(4, '0')}-${String(lastDay.getMonth() + 1).padStart(2, '0')}-${String(lastDay.getDate()).padStart(2, '0')}`;
    const endOfMonth = new Date(`${lastDayStr}T23:59:59.999+07:00`);

    const statistik: any = { HADIR: 0, IZIN: 0, SAKIT: 0, ALPA: 0, TERLAMBAT: 0, DISPEN: 0 };
    let total_poin = 0;
    const detail: Array<{ tanggal: string; status: string }> = [];

    const absenGerbang = await prisma.absenGerbangSiswa.findMany({
      where: {
        siswa_id: siswaId,
        tenant_id: siswa.tenant_id,
        created_at: { gte: startOfMonth, lte: endOfMonth },
        waktu_tap: { gte: startOfMonth, lte: endOfMonth },
      } as any,
      orderBy: { waktu_tap: 'asc' },
    });

    const attendanceByDate = new Map<string, any>();
    for (const absen of absenGerbang) {
      if (!absen.waktu_tap) continue;
      const dateKey = absen.waktu_tap.toISOString().split('T')[0];
      if (!attendanceByDate.has(dateKey)) {
        attendanceByDate.set(dateKey, absen);
      }
    }

    attendanceByDate.forEach((absen) => {
      const st = (absen.status === 'HADIR' && absen.is_terlambat) ? 'TERLAMBAT' : absen.status;
      if (statistik[st] !== undefined) statistik[st]++;
      detail.push({ tanggal: absen.waktu_tap.toISOString().split('T')[0], status: st });

      const poin = Number(absen.poin_kehadiran || 0);
      if (poin > 0) {
        total_poin += poin;
      } else {
        if (st === 'HADIR') total_poin += ATTENDANCE_POINTS.HADIR_TEPAT_WAKTU;
        else if (st === 'TERLAMBAT') total_poin += ATTENDANCE_POINTS.HADIR_TERLAMBAT;
        else if (st === 'SAKIT') total_poin += ATTENDANCE_POINTS.SAKIT;
        else if (st === 'IZIN') total_poin += ATTENDANCE_POINTS.IZIN;
        else if (st === 'DISPEN') total_poin += ATTENDANCE_POINTS.DISPEN;
        else total_poin += ATTENDANCE_POINTS.ALPA;
      }
    });

    let fullRekap: any = null;
    try {
      fullRekap = await siswaRekapService.getRekapBulananSiswa(siswaId, bulan, siswa.tenant_id);
    } catch (e: any) {
      console.warn('[ParentDataService.getMonthlyRecap] siswaRekapService fallback:', e?.message);
    }

    return {
      nama_siswa: fullRekap?.nama_siswa || (await prisma.siswa.findFirst({ where: { id: siswaId, tenant_id: siswa.tenant_id } } as any))?.nama_siswa || '',
      bulan,
      statistik: fullRekap?.statistik || statistik,
      total_poin,
      detail,
      rekap_detail: fullRekap?.detail || [],
      persentase_kehadiran: fullRekap?.persentase_kehadiran ?? null,
      mapel_matrix: fullRekap?.mapel_matrix || null,
    };
  }

  /**
   * Get Semester Accumulated Attendance Recap for Parent App (SSoT via siswaRekapService)
   */
  async getSemesterRecap(siswaId: string, options?: { semesterId?: string; bulan?: string }) {
    const siswa = await prisma.siswa.findUnique({
      where: { id: siswaId },
      select: { tenant_id: true, nama_siswa: true },
    });

    if (!siswa) {
      throw new Error('Siswa not found');
    }

    const allSemesters = await prisma.semester.findMany({
      where: { tenant_id: siswa.tenant_id },
      include: { TahunPelajaran: true },
      orderBy: [
        { TahunPelajaran: { tahun: 'desc' } },
        { is_active: 'desc' },
        { created_at: 'desc' },
      ],
    });

    let selectedSemester: (typeof allSemesters)[number] | null = null;
    if (options?.semesterId) {
      selectedSemester = allSemesters.find((s) => s.id === options.semesterId) || null;
    }

    if (!selectedSemester && options?.bulan) {
      const mMatch = String(options.bulan).match(/^(\d{4})-(\d{2})$/);
      if (mMatch) {
        const y = parseInt(mMatch[1], 10);
        const m = parseInt(mMatch[2], 10);
        const targetTpStr = m >= 7 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
        const wantGenap = m >= 1 && m <= 6;
        selectedSemester =
          allSemesters.find((s) => {
            const tpClean = String(s.TahunPelajaran?.tahun || '').replace(/\s+/g, '');
            const semIsGenap = /genap|2/i.test(s.nama_semester || '');
            return tpClean === targetTpStr && semIsGenap === wantGenap;
          }) || null;
      }
    }

    if (!selectedSemester) {
      selectedSemester = allSemesters.find((s) => s.is_active) || allSemesters[0] || null;
    }

    // Resolve rentang 6 bulan semester memakai konvensi TahunPelajaran Absenta
    const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const nowYear = nowWib.getUTCFullYear();
    const nowMonthNum = nowWib.getUTCMonth() + 1;
    const nowMonthStr = `${String(nowYear).padStart(4, '0')}-${String(nowMonthNum).padStart(2, '0')}`;

    const tpMatch = String(selectedSemester?.TahunPelajaran?.tahun || '').match(
      /^(\d{4})\s*\/\s*(\d{4})/
    );
    const fallbackStartYear = nowMonthNum >= 7 ? nowYear : nowYear - 1;
    const startYear = tpMatch ? parseInt(tpMatch[1], 10) : fallbackStartYear;
    const endYear = tpMatch ? parseInt(tpMatch[2], 10) : startYear + 1;
    const isGenap = selectedSemester
      ? /genap|2/i.test(selectedSemester.nama_semester || '')
      : nowMonthNum <= 6;

    const monthNums = isGenap ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12];
    const targetYear = isGenap ? endYear : startYear;
    const MONTH_NAMES_ID = [
      'Januari',
      'Februari',
      'Maret',
      'April',
      'Mei',
      'Juni',
      'Juli',
      'Agustus',
      'September',
      'Oktober',
      'November',
      'Desember',
    ];

    const monthTargets = monthNums.map((m) => {
      const bulanKey = `${String(targetYear).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
      return {
        bulan: bulanKey,
        label: `${MONTH_NAMES_ID[m - 1]} ${targetYear}`,
        is_future: bulanKey > nowMonthStr,
      };
    });

    const monthlyResults = await Promise.all(
      monthTargets.map(async (target) => {
        if (target.is_future) return null;
        try {
          return await siswaRekapService.getRekapBulananSiswa(
            siswaId,
            target.bulan,
            siswa.tenant_id,
            selectedSemester?.tahun_pelajaran_id
          );
        } catch (err: any) {
          console.warn(
            `[ParentDataService.getSemesterRecap] Gagal muat ${target.bulan}:`,
            err?.message
          );
          return null;
        }
      })
    );

    const statistik = { HADIR: 0, TERLAMBAT: 0, SAKIT: 0, IZIN: 0, ALPA: 0, DISPEN: 0 };
    let gerbangHadirTotal = 0;
    let gerbangTerlambatTotal = 0;
    let pembiasaanHadirTotal = 0;
    let pembiasaanAlpaTotal = 0;
    let pembiasaanTotalSesi = 0;
    let kbmHadirTotal = 0;
    let kbmTotalSesi = 0;
    let pklHadirTotal = 0;
    let pklIsActive = false;

    const mapelMap = new Map<
      string,
      {
        mapel_id: string;
        nama_mapel: string;
        hadir: number;
        terlambat: number;
        sakit: number;
        izin: number;
        alpa: number;
        total_sesi: number;
      }
    >();

    const bulanan = monthTargets.map((target, idx) => {
      const res: any = monthlyResults[idx];
      if (!res || target.is_future) {
        return {
          bulan: target.bulan,
          label: target.label,
          is_future: target.is_future,
          hadir: 0,
          terlambat: 0,
          sakit: 0,
          izin: 0,
          alpa: 0,
          dispen: 0,
          gerbang_hadir: 0,
          pembiasaan_hadir: 0,
          kbm_hadir: 0,
          kbm_total: 0,
          kbm_persentase: null as number | null,
          persentase_kehadiran: null as number | null,
        };
      }

      const st = res.statistik || {};
      const hadir = Number(st.HADIR || 0);
      const terlambat = Number(st.TERLAMBAT || 0);
      const sakit = Number(st.SAKIT || 0);
      const izin = Number(st.IZIN || 0);
      const alpa = Number(st.ALPA || 0);
      const dispen = Number(st.DISPEN || 0);

      statistik.HADIR += hadir;
      statistik.TERLAMBAT += terlambat;
      statistik.SAKIT += sakit;
      statistik.IZIN += izin;
      statistik.ALPA += alpa;
      statistik.DISPEN += dispen;

      const dayDetails: any[] = Array.isArray(res.detail) ? res.detail : [];
      let monthGerbangHadir = 0;
      let monthPembiasaanHadir = 0;

      for (const d of dayDetails) {
        if (d?.gerbang?.datang_status === 'HADIR' || d?.gerbang?.datang_status === 'TERLAMBAT') {
          monthGerbangHadir += 1;
          gerbangHadirTotal += 1;
        }
        if (d?.gerbang?.is_terlambat || d?.gerbang?.datang_status === 'TERLAMBAT') {
          gerbangTerlambatTotal += 1;
        }
        if (d?.pembiasaan?.status) {
          pembiasaanTotalSesi += 1;
          if (d.pembiasaan.status === 'HADIR') {
            monthPembiasaanHadir += 1;
            pembiasaanHadirTotal += 1;
          } else if (d.pembiasaan.status === 'ALPA') {
            pembiasaanAlpaTotal += 1;
          }
        }
        if (d?.pkl?.status) {
          pklIsActive = true;
          if (d.pkl.status === 'HADIR') pklHadirTotal += 1;
        }
      }

      let monthKbmHadir = 0;
      let monthKbmTotal = 0;
      const matrix = res.mapel_matrix;
      if (matrix?.summary_per_mapel) {
        Object.values(matrix.summary_per_mapel).forEach((m: any) => {
          monthKbmTotal += Number(m?.total_sesi || 0);
          monthKbmHadir += Number(m?.hadir || 0);
        });
      }
      kbmHadirTotal += monthKbmHadir;
      kbmTotalSesi += monthKbmTotal;

      // Akumulasi per mata pelajaran
      const mapelList: Array<{ id: string; nama_mapel: string }> = Array.isArray(matrix?.mapel_list)
        ? matrix.mapel_list
        : [];
      const records: any[] = Array.isArray(matrix?.records) ? matrix.records : [];

      for (const m of mapelList) {
        if (!m?.id) continue;
        if (!mapelMap.has(m.id)) {
          mapelMap.set(m.id, {
            mapel_id: m.id,
            nama_mapel: m.nama_mapel || 'Mata Pelajaran',
            hadir: 0,
            terlambat: 0,
            sakit: 0,
            izin: 0,
            alpa: 0,
            total_sesi: 0,
          });
        }
      }

      if (records.length > 0) {
        for (const rec of records) {
          const sessions = rec?.mapel_sessions;
          if (!sessions || typeof sessions !== 'object') continue;
          for (const [mId, sess] of Object.entries(sessions) as Array<[string, any]>) {
            if (!sess || !sess.status) continue;
            const entry = mapelMap.get(mId);
            if (!entry) continue;
            entry.total_sesi += 1;
            const statusUpper = String(sess.status).toUpperCase();
            if (statusUpper === 'HADIR' || statusUpper === 'DISPEN') {
              entry.hadir += 1;
            } else if (statusUpper === 'TERLAMBAT' || statusUpper === 'TELAT') {
              entry.terlambat += 1;
              entry.hadir += 1;
            } else if (statusUpper === 'SAKIT') {
              entry.sakit += 1;
            } else if (statusUpper === 'IZIN') {
              entry.izin += 1;
            } else if (statusUpper === 'ALPA') {
              entry.alpa += 1;
            }
          }
        }
      } else if (matrix?.summary_per_mapel) {
        for (const [mId, mSum] of Object.entries(matrix.summary_per_mapel) as Array<[string, any]>) {
          const entry = mapelMap.get(mId) || {
            mapel_id: mId,
            nama_mapel: mSum?.nama_mapel || 'Mata Pelajaran',
            hadir: 0,
            terlambat: 0,
            sakit: 0,
            izin: 0,
            alpa: 0,
            total_sesi: 0,
          };
          entry.hadir += Number(mSum?.hadir || 0);
          entry.alpa += Number(mSum?.alpa || 0);
          entry.total_sesi += Number(mSum?.total_sesi || 0);
          mapelMap.set(mId, entry);
        }
      }

      const monthTotalHari = hadir + terlambat + sakit + izin + alpa + dispen;
      const monthPct =
        res.persentase_kehadiran !== undefined && res.persentase_kehadiran !== null
          ? Number(res.persentase_kehadiran)
          : monthTotalHari > 0
          ? Math.round(((hadir + terlambat + dispen) / monthTotalHari) * 1000) / 10
          : null;

      return {
        bulan: target.bulan,
        label: target.label,
        is_future: false,
        hadir,
        terlambat,
        sakit,
        izin,
        alpa,
        dispen,
        gerbang_hadir: monthGerbangHadir,
        pembiasaan_hadir: monthPembiasaanHadir,
        kbm_hadir: monthKbmHadir,
        kbm_total: monthKbmTotal,
        kbm_persentase: monthKbmTotal > 0 ? Math.round((monthKbmHadir / monthKbmTotal) * 100) : null,
        persentase_kehadiran: monthPct,
      };
    });

    const totalHariTercatat =
      statistik.HADIR +
      statistik.TERLAMBAT +
      statistik.SAKIT +
      statistik.IZIN +
      statistik.ALPA +
      statistik.DISPEN;

    const persentaseKehadiran =
      totalHariTercatat > 0
        ? Math.round(
            ((statistik.HADIR + statistik.TERLAMBAT + statistik.DISPEN) / totalHariTercatat) * 1000
          ) / 10
        : null;

    const mapelAkumulasi = Array.from(mapelMap.values())
      .sort((a, b) => a.nama_mapel.localeCompare(b.nama_mapel, 'id'))
      .map((m) => ({
        ...m,
        persentase: m.total_sesi > 0 ? Math.round((m.hadir / m.total_sesi) * 100) : 100,
      }));

    return {
      nama_siswa: siswa.nama_siswa,
      semester: {
        id: selectedSemester?.id || '',
        nama_semester: selectedSemester?.nama_semester || (isGenap ? 'Genap' : 'Ganjil'),
        tahun_pelajaran: selectedSemester?.TahunPelajaran?.tahun || `${startYear}/${endYear}`,
        is_active: Boolean(selectedSemester?.is_active),
        range_label: `${monthTargets[0].label} – ${monthTargets[monthTargets.length - 1].label}`,
      },
      available_semesters: allSemesters.slice(0, 6).map((s) => ({
        id: s.id,
        nama_semester: s.nama_semester,
        tahun_pelajaran: s.TahunPelajaran?.tahun || '',
        is_active: s.is_active,
        label: `${s.nama_semester}${s.TahunPelajaran?.tahun ? ` • ${s.TahunPelajaran.tahun}` : ''}${s.is_active ? ' (Aktif)' : ''}`,
      })),
      statistik: {
        ...statistik,
        total_hari_tercatat: totalHariTercatat,
        persentase_kehadiran: persentaseKehadiran,
      },
      channel_summary: {
        gerbang: { total_hadir: gerbangHadirTotal, total_terlambat: gerbangTerlambatTotal },
        pembiasaan: {
          total_hadir: pembiasaanHadirTotal,
          total_alpa: pembiasaanAlpaTotal,
          total_sesi: pembiasaanTotalSesi,
        },
        kbm: {
          hadir_sesi: kbmHadirTotal,
          total_sesi: kbmTotalSesi,
          persentase: kbmTotalSesi > 0 ? Math.round((kbmHadirTotal / kbmTotalSesi) * 100) : 100,
        },
        pkl: { is_active: pklIsActive, total_hadir: pklHadirTotal },
      },
      bulanan,
      mapel_akumulasi: mapelAkumulasi,
    };
  }

  /**
   * Get Daily Tracking for Parent App
   * Wrapper around rekapService.getTrackingHarianSiswa
   */
  async getDailyTracking(siswaId: string, tanggal: string) {
    // We need tenant_id. Fetch from student record.
    const siswa = await prisma.siswa.findUnique({
      where: { id: siswaId },
      select: { tenant_id: true }
    });

    if (!siswa) {
      throw new Error('Siswa not found');
    }

    const absensiMode = await getEffectiveAbsensiMode(siswa.tenant_id);

    const tzConfig = await prisma.config.findFirst({
      where: { tenant_id: siswa.tenant_id, key: 'TIMEZONE' },
    });
    const timeZone = tzConfig?.value || 'Asia/Jakarta';

    const TZ_OFFSET: Record<string, number> = {
      'Asia/Jakarta': 7,
      'Asia/Makassar': 8,
      'Asia/Jayapura': 9,
    };
    const offset = TZ_OFFSET[timeZone] ?? 7;

    const dayStr = String(tanggal);
    const startOfDay = new Date(new Date(`${dayStr}T00:00:00.000Z`).getTime() - (offset * 60 * 60 * 1000));
    const endOfDay = new Date(new Date(`${dayStr}T23:59:59.999Z`).getTime() - (offset * 60 * 60 * 1000));

    const formatTime = (date: Date) => {
      return new Intl.DateTimeFormat('id-ID', {
        timeZone: timeZone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(date).replace('.', ':');
    };

    let kegiatan: { waktu: string; timestamp?: Date | null; jenis_kegiatan: string; status: any }[] = [];

    const gerbangTaps = await prisma.absenGerbangSiswa.findMany({
      where: {
        siswa_id: siswaId,
        tenant_id: siswa.tenant_id,
        waktu_tap: { gte: startOfDay, lte: endOfDay },
      } as any,
      orderBy: { waktu_tap: 'asc' },
    });

    kegiatan = kegiatan.concat(
      gerbangTaps.map((tap) => ({
        waktu: tap.waktu_tap ? formatTime(tap.waktu_tap) : '-',
        timestamp: tap.waktu_tap,
        jenis_kegiatan: tap.arah === 'GERBANG_DATANG' ? 'Datang (Gerbang)' : 'Pulang (Gerbang)',
        status: tap.status === 'HADIR' && tap.is_terlambat ? 'TERLAMBAT' : tap.status,
      })),
    );

    if (absensiMode === AbsensiMode.MULTI_SESI) {
      const sessionTaps = await prisma.absenSiswa.findMany({
        where: {
          tenant_id: siswa.tenant_id,
          SiswaAkademik: { siswa_id: siswaId },
          SesiAbsensi: {
            tanggal: { gte: startOfDay, lte: endOfDay },
          },
        } as any,
        include: {
          SesiAbsensi: {
            include: { Mapel: true } as any,
          } as any,
        } as any,
        orderBy: { SesiAbsensi: { waktu_mulai: 'asc' } } as any,
      });

      const isUUID = (str: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

      kegiatan = kegiatan.concat(
        sessionTaps.map((tap: any) => {
          const effectiveTime = tap.waktu_tap || tap.SesiAbsensi?.waktu_mulai;
          const mapelName = tap.SesiAbsensi?.Mapel?.nama_mapel;
          const rawJenis = tap.SesiAbsensi?.jenis_kegiatan || 'KBM';
          const cleanJenis = isUUID(String(rawJenis)) ? 'KBM' : rawJenis;
          const activityName = mapelName ? `${cleanJenis} - ${mapelName}` : (isUUID(String(rawJenis)) ? 'Sesi Kelas' : rawJenis);
          return {
            waktu: effectiveTime ? formatTime(effectiveTime) : '-',
            timestamp: effectiveTime,
            jenis_kegiatan: activityName,
            status: tap.status === 'HADIR' && tap.is_terlambat ? 'TERLAMBAT' : tap.status,
          };
        }),
      );
    }

    kegiatan.sort((a, b) => {
      if (!a.timestamp && !b.timestamp) return 0;
      if (!a.timestamp) return 1;
      if (!b.timestamp) return -1;
      return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
    });

    const siswaRow = await prisma.siswa.findFirst({ where: { id: siswaId, tenant_id: siswa.tenant_id } } as any);
    return {
      nama: String((siswaRow as any)?.nama_siswa || ''),
      tanggal: tanggal,
      kegiatan,
    };
  }

  async logParentAppActivity(tenantId: string, action: string, entityId: string | null, metadata?: any) {
    await prisma.activityLog.create({
      data: {
        tenant_id: tenantId,
        user_id: null,
        action,
        entity: 'ParentApp',
        entity_id: entityId,
        metadata: metadata ? JSON.stringify(metadata) : null,
      },
    });
  }

  /**
   * SHARED DOMAIN SERVICE METHOD:
   * Mengambil data kontak Wali Kelas seluruh ananda dari seorang Orang Tua.
   */
  async getOrtuWaliKelasAnanda(orangTuaId: string) {
    const anakLinks = await prisma.orangTuaSiswa.findMany({
      where: { orang_tua_id: orangTuaId },
      include: { Siswa: { include: { Kelas: true } } },
    });

    const result = [];
    for (let i = 0; i < anakLinks.length; i++) {
      const s = anakLinks[i].Siswa;
      let wali: any = null;

      if (s.kelas_id) {
        try {
          wali = await prisma.organizationalAssignment.findFirst({
            where: {
              kelas_id: s.kelas_id,
              is_active: true,
              Position: { OR: [{ code: 'WALIKELAS' }, { name: { contains: 'Wali', mode: 'insensitive' } }] },
            },
            include: {
              User: { include: { Guru: { select: { nama_guru: true, no_hp: true } } } },
            },
          });
        } catch {
          wali = null;
        }
      }

      const waliNama = wali?.User?.Guru?.nama_guru || wali?.User?.name || 'Belum ditentukan';
      const waliHp = wali?.User?.Guru?.no_hp || wali?.User?.no_hp || '-';

      result.push({
        siswa: s,
        waliKelasNama: waliNama,
        waliKelasHp: waliHp,
      });
    }

    return result;
  }

  /**
   * Mengambil Denah Lokasi Pembagian Rapor / Denah Sekolah untuk Portal Orang Tua
   * beserta informasi kelas & wali kelas siswa terkait untuk auto-highlight.
   */
  async getStudentDenahRapor(siswaId: string) {
    const siswa = await prisma.siswa.findUnique({
      where: { id: siswaId },
      select: {
        id: true,
        tenant_id: true,
        nama_siswa: true,
        kelas_id: true,
        Kelas: {
          select: {
            id: true,
            nama_kelas: true,
            tingkat: true,
          },
        },
      },
    });

    if (!siswa) {
      throw new Error('Data siswa tidak ditemukan');
    }

    let waliNama = 'Belum ditentukan';
    let waliHp = '-';
    if (siswa.kelas_id) {
      try {
        const wali = await prisma.organizationalAssignment.findFirst({
          where: {
            kelas_id: siswa.kelas_id,
            is_active: true,
            Position: { OR: [{ code: 'WALIKELAS' }, { name: { contains: 'Wali', mode: 'insensitive' } }] },
          },
          include: {
            User: { include: { Guru: { select: { nama_guru: true, no_hp: true } } } },
          },
        });
        waliNama = wali?.User?.Guru?.nama_guru || wali?.User?.full_name || 'Belum ditentukan';
        waliHp = wali?.User?.Guru?.no_hp || wali?.User?.no_hp || '-';
      } catch {
        // Fallback jika assignment tidak tersedia
      }
    }

    const allDenah = await prisma.denahSpasial.findMany({
      where: {
        tenant_id: siswa.tenant_id,
        is_active: true,
        is_published: true,
      },
      orderBy: [{ lantai: 'asc' }, { created_at: 'desc' }],
    });

    const eventRaporList = allDenah.filter((d) => (d.tipe as string) === 'EVENT_RAPOR');
    const masterList = allDenah.filter((d) => (d.tipe as string) === 'MASTER_SARPRAS');
    const denahList =
      eventRaporList.length > 0
        ? eventRaporList
        : masterList.length > 0
        ? masterList
        : allDenah;

    return {
      siswa: {
        id: siswa.id,
        nama_siswa: siswa.nama_siswa,
        kelas_id: siswa.kelas_id,
        nama_kelas: siswa.Kelas?.nama_kelas || null,
        tingkat: siswa.Kelas?.tingkat || null,
      },
      wali_kelas: {
        nama: waliNama,
        no_hp: waliHp,
      },
      has_event_rapor: eventRaporList.length > 0,
      denah_list: denahList,
    };
  }
}


export const parentDataService = new ParentDataService();
