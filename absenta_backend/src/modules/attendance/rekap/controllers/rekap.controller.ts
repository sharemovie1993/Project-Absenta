import { rekapService } from '../services/rekap.service';
import { prisma } from '../../../../utils/prisma';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { RoleName } from '../../../../constants/enums';

interface AuthenticatedRequest {
  user?: {
    id: string;
    userId: string;
    tenantId: string;
    role: string;
  };
  tenant?: {
    id: string;
  };
  params: any;
  query: any;
}

// GET /api/attendance/rekap/siswa/:id/harian?tanggal=YYYY-MM-DD
export async function getRekapHarianSiswa(request: AuthenticatedRequest, reply: any) {
  try {
    let { id: siswaId } = request.params as { id: string };
    const { tanggal, tahun_pelajaran_id } = request.query as { tanggal?: string; tahun_pelajaran_id?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: 'User authentication required',
      });
    }

    if (!tanggal) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter tanggal (YYYY-MM-DD) is required',
      });
    }

    // Validate date format
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(tanggal)) {
      return reply.status(400).send({
        success: false,
        message: 'Format tanggal harus YYYY-MM-DD',
      });
    }

    // Security Check: If user is SISWA, they can only view their OWN data
    const userRole = request.user?.role?.toUpperCase();
    if (userRole === RoleName.SISWA) {
      const hasOfficerPermission = await authorizationService.hasUserPermission(userId, 'attendance.scan') || 
                                   await authorizationService.hasUserPermission(userId, 'attendance.recap.view.daily');
      
      if (!hasOfficerPermission) {
        const mySiswaId = await rekapService.getSiswaIdFromUser(tenantId, userId);
        if (siswaId === 'me' || siswaId === userId || !siswaId) {
          siswaId = mySiswaId || siswaId;
        }
        if (mySiswaId !== siswaId) {
           return reply.status(403).send({
             success: false,
             message: 'Access denied. You can only view your own attendance data.'
           });
        }
      }
    }

    const data = await rekapService.getRekapHarianSiswa(siswaId, tanggal, tenantId, tahun_pelajaran_id);
    
    // Log activity
    await rekapService.logActivity(userId, tenantId, 'VIEW_REKAP_HARIAN_SISWA', siswaId);

    return reply.status(200).send({
      success: true,
      message: 'Rekap harian siswa berhasil diambil',
      data,
    });
  } catch (error: any) {
    const errorMessage = error.message || 'Internal server error';
    
    // Handle mode-specific errors
    if (errorMessage === 'Tracking hanya tersedia untuk mode MULTI_SESI') {
      return reply.status(403).send({
        success: false,
        message: errorMessage,
        error: 'Attendance mode violation',
        details: {
          current_mode: 'SIMPLE',
          restriction: 'Tracking feature is only available in MULTI_SESI mode',
          mode_restriction: true,
          alternative: 'Use basic attendance reports instead'
        }
      });
    }

    return reply.status(500).send({
      success: false,
      message: errorMessage,
    });
  }
}

// GET /api/attendance/rekap/siswa/me/harian?tanggal=YYYY-MM-DD
export async function getRekapHarianSiswaMe(request: AuthenticatedRequest, reply: any) {
  try {
    const { tanggal, tahun_pelajaran_id } = request.query as { tanggal?: string; tahun_pelajaran_id?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: 'User authentication required',
      });
    }

    if (!tanggal) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter tanggal (YYYY-MM-DD) is required',
      });
    }

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(tanggal)) {
      return reply.status(400).send({
        success: false,
        message: 'Format tanggal harus YYYY-MM-DD',
      });
    }

    const siswaId = await rekapService.getSiswaIdFromUser(tenantId, userId);
    if (!siswaId) {
      return reply.status(404).send({
        success: false,
        message: 'Siswa profile not found',
      });
    }

    const data = await rekapService.getRekapHarianSiswa(siswaId, tanggal, tenantId, tahun_pelajaran_id);
    await rekapService.logActivity(userId, tenantId, 'VIEW_REKAP_HARIAN_SISWA', siswaId);

    return reply.status(200).send({
      success: true,
      message: 'Rekap harian siswa berhasil diambil',
      data,
    });
  } catch (error: any) {
    const errorMessage = error.message || 'Internal server error';

    if (errorMessage === 'Tracking hanya tersedia untuk mode MULTI_SESI') {
      return reply.status(403).send({
        success: false,
        message: errorMessage,
        error: 'Attendance mode violation',
        details: {
          current_mode: 'SIMPLE',
          restriction: 'Tracking feature is only available in MULTI_SESI mode',
          mode_restriction: true,
          alternative: 'Use basic attendance reports instead',
        },
      });
    }

    return reply.status(500).send({
      success: false,
      message: errorMessage,
    });
  }
}

// GET /api/attendance/rekap/siswa/:id/bulanan?bulan=YYYY-MM
export async function getRekapBulananSiswa(request: AuthenticatedRequest, reply: any) {
  try {
    let { id: siswaId } = request.params as { id: string };
    const { bulan, tahun_pelajaran_id } = request.query as { bulan?: string; tahun_pelajaran_id?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: 'User authentication required',
      });
    }

    if (!bulan) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter bulan (YYYY-MM) is required',
      });
    }

    // Validate month format
    const monthRegex = /^\d{4}-\d{2}$/;
    if (!monthRegex.test(bulan)) {
      return reply.status(400).send({
        success: false,
        message: 'Format bulan harus YYYY-MM',
      });
    }

    // Security Check: If user is SISWA, they can only view their OWN data
    const userRole = request.user?.role?.toUpperCase();
    if (userRole === RoleName.SISWA) {
      const hasOfficerPermission = await authorizationService.hasUserPermission(userId, 'attendance.scan') || 
                                   await authorizationService.hasUserPermission(userId, 'attendance.recap.view.monthly');
      
      if (!hasOfficerPermission) {
        const mySiswaId = await rekapService.getSiswaIdFromUser(tenantId, userId);
        if (siswaId === 'me' || siswaId === userId || !siswaId) {
          siswaId = mySiswaId || siswaId;
        }
        if (mySiswaId !== siswaId) {
           return reply.status(403).send({
             success: false,
             message: 'Access denied. You can only view your own attendance data.'
           });
        }
      }
    }

    const data = await rekapService.getRekapBulananSiswa(siswaId, bulan, tenantId, tahun_pelajaran_id);
    
    // Log activity
    await rekapService.logActivity(userId, tenantId, 'VIEW_REKAP_BULANAN_SISWA', siswaId);

    return reply.status(200).send({
      success: true,
      message: 'Rekap bulanan siswa berhasil diambil',
      data,
    });
  } catch (error: any) {
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error',
    });
  }
}

// GET /api/attendance/rekap/siswa/:id/semester?tahun_pelajaran_id=...&semester_id=...
export async function getRekapSemesterSiswa(request: AuthenticatedRequest, reply: any) {
  try {
    const { id: siswaId } = request.params as { id: string };
    const { tahun_pelajaran_id, semester_id } = request.query as {
      tahun_pelajaran_id?: string;
      semester_id?: string;
    };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId || !userId) {
      return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant or User not found' });
    }

    let semester = semester_id
      ? await prisma.semester.findFirst({
          where: { id: semester_id, tenant_id: tenantId },
          include: { TahunPelajaran: true },
        })
      : null;

    if (!semester) {
      semester = await prisma.semester.findFirst({
        where: {
          tenant_id: tenantId,
          is_active: true,
          ...(tahun_pelajaran_id ? { tahun_pelajaran_id } : {}),
        },
        include: { TahunPelajaran: true },
        orderBy: { created_at: 'desc' },
      });
    }

    const tpId = tahun_pelajaran_id || semester?.tahun_pelajaran_id;
    const now = new Date();
    const semName = String(semester?.nama_semester || '').toLowerCase();
    const isGenap = semName.includes('genap') || semName.includes('2');
    const tpStr = String(semester?.TahunPelajaran?.tahun || '');
    const tpMatch = tpStr.match(/(\d{4})\s*\/\s*(\d{4})/);
    const ganjilYear = tpMatch
      ? Number(tpMatch[1])
      : now.getMonth() >= 6
        ? now.getFullYear()
        : now.getFullYear() - 1;
    const genapYear = tpMatch
      ? Number(tpMatch[2])
      : ganjilYear + 1;

    const startDate = isGenap ? new Date(genapYear, 0, 1) : new Date(ganjilYear, 6, 1);
    const rawEndDate = isGenap ? new Date(genapYear, 5, 30) : new Date(ganjilYear, 11, 31);
    const endDate = rawEndDate > now ? now : rawEndDate;

    const months: string[] = [];
    const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    const limitEnd = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
    while (cursor <= limitEnd && months.length < 7) {
      months.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
      cursor.setMonth(cursor.getMonth() + 1);
    }
    if (months.length === 0) {
      months.push(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
    }

    const monthlyResults = await Promise.all(
      months.map((m) =>
        rekapService.getRekapBulananSiswa(siswaId, m, tenantId, tpId).catch(() => null)
      )
    );

    type Bucket = {
      hadir: number;
      terlambat: number;
      sakit: number;
      izin: number;
      alpa: number;
      total: number;
      persentase: number;
    };
    const emptyBucket = (): Bucket => ({
      hadir: 0,
      terlambat: 0,
      sakit: 0,
      izin: 0,
      alpa: 0,
      total: 0,
      persentase: 100,
    });
    const applyStatus = (b: Bucket, statusRaw?: string | null) => {
      const s = String(statusRaw || '').toUpperCase();
      if (!s) return;
      if (s === 'HADIR' || s === 'TEPAT_WAKTU') {
        b.hadir++;
        b.total++;
      } else if (s === 'TERLAMBAT') {
        b.terlambat++;
        b.total++;
      } else if (s === 'SAKIT') {
        b.sakit++;
        b.total++;
      } else if (s === 'IZIN') {
        b.izin++;
        b.total++;
      } else if (s === 'ALPA') {
        b.alpa++;
        b.total++;
      }
    };
    const finalizePct = (b: Bucket): Bucket => ({
      ...b,
      persentase: b.total > 0 ? Math.round(((b.hadir + b.terlambat) / b.total) * 100) : 100,
    });

    const summary = emptyBucket();
    const gerbangByMonth: Record<string, Bucket> = {};
    const gerbangTotal = emptyBucket();
    const pembiasaanByMonth: Record<string, Bucket> = {};
    const pembiasaanTotal = emptyBucket();

    const subjectMap = new Map<
      string,
      {
        mapel_id: string;
        nama_mapel: string;
        by_month: Record<string, Bucket>;
        total_bucket: Bucket;
      }
    >();
    const monthlyBreakdown: Array<{
      bulan: string;
      hadir: number;
      terlambat: number;
      sakit: number;
      izin: number;
      alpa: number;
      persentase: number;
    }> = [];

    monthlyResults.forEach((res: any, idx: number) => {
      const mKey = months[idx];
      const mGerbang = emptyBucket();
      const mPembiasaan = emptyBucket();
      const mOverall = emptyBucket();

      if (res) {
        const matrix = res.mapel_matrix;
        const mapelList: Array<{ id: string; nama_mapel: string }> = Array.isArray(matrix?.mapel_list)
          ? matrix.mapel_list
          : [];
        const records: any[] = Array.isArray(matrix?.records) ? matrix.records : [];

        for (const mp of mapelList) {
          if (!mp?.id) continue;
          if (!subjectMap.has(mp.id)) {
            subjectMap.set(mp.id, {
              mapel_id: mp.id,
              nama_mapel: mp.nama_mapel || 'Mata Pelajaran',
              by_month: {},
              total_bucket: emptyBucket(),
            });
          }
        }

        for (const rec of records) {
          if (rec?.gerbang?.datang_status) {
            const stGerbang = rec.gerbang.is_terlambat ? 'TERLAMBAT' : rec.gerbang.datang_status;
            applyStatus(mGerbang, stGerbang);
            applyStatus(gerbangTotal, stGerbang);
          }
          if (rec?.pembiasaan?.status) {
            applyStatus(mPembiasaan, rec.pembiasaan.status);
            applyStatus(pembiasaanTotal, rec.pembiasaan.status);
          }
          const sessions = rec?.mapel_sessions;
          if (sessions && typeof sessions === 'object') {
            for (const [mId, sess] of Object.entries(sessions) as Array<[string, any]>) {
              if (!sess || !sess.status) continue;
              if (!subjectMap.has(mId)) {
                const fallbackName = matrix?.summary_per_mapel?.[mId]?.nama_mapel || 'Mata Pelajaran';
                subjectMap.set(mId, {
                  mapel_id: mId,
                  nama_mapel: fallbackName,
                  by_month: {},
                  total_bucket: emptyBucket(),
                });
              }
              const subEntry = subjectMap.get(mId)!;
              if (!subEntry.by_month[mKey]) subEntry.by_month[mKey] = emptyBucket();
              applyStatus(subEntry.by_month[mKey], sess.status);
              applyStatus(subEntry.total_bucket, sess.status);
              applyStatus(mOverall, sess.status);
              applyStatus(summary, sess.status);
            }
          }
        }
      }

      gerbangByMonth[mKey] = finalizePct(mGerbang);
      pembiasaanByMonth[mKey] = finalizePct(mPembiasaan);
      const finalizedOverall = finalizePct(mOverall);
      monthlyBreakdown.push({
        bulan: mKey,
        hadir: finalizedOverall.hadir,
        terlambat: finalizedOverall.terlambat,
        sakit: finalizedOverall.sakit,
        izin: finalizedOverall.izin,
        alpa: finalizedOverall.alpa,
        persentase: finalizedOverall.total > 0 ? finalizedOverall.persentase : 0,
      });
    });

    const finalizedSummary = finalizePct(summary);

    // Wali Kelas resmi rombel siswa (SSOT resolveWaliKelasInfo), bukan user yang login
    let waliKelas: { nama_guru: string; nip: string | null } | null = null;
    let resolvedKelasId = '';
    let kelasNamaResolved = '';
    try {
      const akademik = await prisma.siswaAkademik.findFirst({
        where: {
          siswa_id: siswaId,
          ...(tpId ? { tahun_pelajaran_id: tpId } : {}),
        },
        orderBy: { created_at: 'desc' },
        include: { kelas: true },
      });
      if (akademik?.kelas_id) {
        resolvedKelasId = akademik.kelas_id;
        kelasNamaResolved = (akademik as any)?.kelas?.nama_kelas || '';
      } else {
        const siswaRow = await prisma.siswa.findFirst({
          where: { id: siswaId, tenant_id: tenantId },
          select: { kelas_id: true, Kelas: { select: { nama_kelas: true } } },
        });
        if (siswaRow?.kelas_id) {
          resolvedKelasId = siswaRow.kelas_id;
          kelasNamaResolved = siswaRow.Kelas?.nama_kelas || '';
        }
      }
      if (resolvedKelasId) {
        waliKelas = await rekapService.resolveWaliKelasInfo(resolvedKelasId, tenantId);
      }
    } catch (_) {
      waliKelas = null;
    }

    return reply.status(200).send({
      success: true,
      message: 'Akumulasi kehadiran 1 semester siswa berhasil diambil',
      data: {
        semester_nama: semester?.nama_semester || 'Semester Aktif',
        wali_kelas: waliKelas,
        kelas_id: resolvedKelasId || '',
        kelas_nama: kelasNamaResolved,
        months,
        summary: {
          hadir: finalizedSummary.hadir,
          terlambat: finalizedSummary.terlambat,
          sakit: finalizedSummary.sakit,
          izin: finalizedSummary.izin,
          alpa: finalizedSummary.alpa,
          total_hari_efektif: finalizedSummary.total,
          persentase_kehadiran: finalizedSummary.persentase,
        },
        gerbang: {
          ...finalizePct(gerbangTotal),
          by_month: gerbangByMonth,
        },
        pembiasaan: {
          ...finalizePct(pembiasaanTotal),
          by_month: pembiasaanByMonth,
        },
        monthly_breakdown: monthlyBreakdown,
        subjects: Array.from(subjectMap.values())
          .map((sub) => {
            const finalizedByMonth: Record<string, Bucket> = {};
            for (const mKey of months) {
              finalizedByMonth[mKey] = finalizePct(sub.by_month[mKey] || emptyBucket());
            }
            const tot = finalizePct(sub.total_bucket);
            return {
              mapel_id: sub.mapel_id,
              nama_mapel: sub.nama_mapel,
              hadir: tot.hadir,
              terlambat: tot.terlambat,
              sakit: tot.sakit,
              izin: tot.izin,
              alpa: tot.alpa,
              total: tot.total,
              persentase: tot.persentase,
              by_month: finalizedByMonth,
            };
          })
          .sort((a, b) => a.nama_mapel.localeCompare(b.nama_mapel)),
      },
    });
  } catch (error: any) {
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error',
    });
  }
}

// GET /api/attendance/rekap/siswa/me/bulanan?bulan=YYYY-MM
export async function getRekapBulananSiswaMe(request: AuthenticatedRequest, reply: any) {
  try {
    const { bulan, tahun_pelajaran_id } = request.query as { bulan?: string; tahun_pelajaran_id?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: 'User authentication required',
      });
    }

    if (!bulan) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter bulan (YYYY-MM) is required',
      });
    }

    const monthRegex = /^\d{4}-\d{2}$/;
    if (!monthRegex.test(bulan)) {
      return reply.status(400).send({
        success: false,
        message: 'Format bulan harus YYYY-MM',
      });
    }

    const siswaId = await rekapService.getSiswaIdFromUser(tenantId, userId);
    if (!siswaId) {
      return reply.status(404).send({
        success: false,
        message: 'Siswa profile not found',
      });
    }

    const data = await rekapService.getRekapBulananSiswa(siswaId, bulan, tenantId, tahun_pelajaran_id);
    await rekapService.logActivity(userId, tenantId, 'VIEW_REKAP_BULANAN_SISWA', siswaId);

    return reply.status(200).send({
      success: true,
      message: 'Rekap bulanan siswa berhasil diambil',
      data,
    });
  } catch (error: any) {
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error',
    });
  }
}

// GET /api/attendance/rekap/kelas/me/bulanan?bulan=YYYY-MM&scope=KELAS|JURUSAN|SEKOLAH
export async function getRekapBulananKelasMe(request: AuthenticatedRequest, reply: any) {
  try {
    const { bulan, tahun_pelajaran_id, scope } = request.query as { bulan?: string; tahun_pelajaran_id?: string; scope?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: 'User authentication required',
      });
    }

    if (!bulan) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter bulan (YYYY-MM) is required',
      });
    }

    const siswaId = await rekapService.getSiswaIdFromUser(tenantId, userId);
    if (!siswaId) {
      return reply.status(404).send({
        success: false,
        message: 'Siswa profile not found',
      });
    }

    let data: any;
    if (scope === 'SEKOLAH') {
      data = await rekapService.getRekapBulananSekolah(tenantId, bulan);
    } else if (scope === 'JURUSAN') {
      const siswa = await prisma.siswa.findFirst({
        where: { id: siswaId, tenant_id: tenantId },
        select: { Kelas: { select: { jurusan_id: true } } }
      });
      data = await rekapService.getRekapBulananSekolah(tenantId, bulan, siswa?.Kelas?.jurusan_id || undefined);
    } else {
      const siswa = await prisma.siswa.findFirst({
        where: { id: siswaId, tenant_id: tenantId },
        select: { kelas_id: true }
      });

      if (!siswa?.kelas_id) {
        return reply.status(404).send({
          success: false,
          message: 'Siswa belum terdaftar dalam kelas manapun',
        });
      }

      data = await rekapService.getRekapBulananKelas(siswa.kelas_id, bulan, tenantId, tahun_pelajaran_id);
    }

    return reply.status(200).send({
      success: true,
      message: 'Klasemen bulanan siswa berhasil diambil',
      data,
    });
  } catch (error: any) {
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error',
    });
  }
}

// GET /api/attendance/rekap/kelas/:id/bulanan?bulan=YYYY-MM
export async function getRekapBulananKelas(request: AuthenticatedRequest, reply: any) {
  try {
    const { id: kelasId } = request.params as { id: string };
    const { bulan, tahun_pelajaran_id, jenis_kegiatan } = request.query as {
      bulan?: string;
      tahun_pelajaran_id?: string;
      jenis_kegiatan?: string;
    };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: 'User authentication required',
      });
    }

    if (!bulan) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter bulan (YYYY-MM) is required',
      });
    }

    // Validate month format
    const monthRegex = /^\d{4}-\d{2}$/;
    if (!monthRegex.test(bulan)) {
      return reply.status(400).send({
        success: false,
        message: 'Format bulan harus YYYY-MM',
      });
    }

    const scope = (request as any).dataScope;
    const data = await rekapService.getRekapBulananKelas(kelasId, bulan, tenantId, tahun_pelajaran_id, scope, jenis_kegiatan);
    
    // Log activity
    await rekapService.logActivity(userId, tenantId, 'VIEW_REKAP_BULANAN_KELAS', kelasId);

    const normalized =
      Array.isArray(data)
        ? data
        : Array.isArray((data as any)?.students)
          ? (data as any).students.map((s: any) => ({
              siswa_id: s.id ?? s.siswa_id ?? '',
              nama_siswa: s.nama ?? s.nama_siswa ?? '',
              nis: s.nis ?? null,
              HADIR: Number(s.hadir ?? s.HADIR ?? 0),
              IZIN: Number(s.izin ?? s.IZIN ?? 0),
              SAKIT: Number(s.sakit ?? s.SAKIT ?? 0),
              ALPA: Number(s.alpa ?? s.ALPA ?? 0),
              TERLAMBAT: Number(s.telat ?? s.TERLAMBAT ?? 0),
              total_poin: Number(s.total_poin ?? 0),
              dailyMap: s.dailyMap ?? {},
            }))
          : data;

    return reply.status(200).send({
      success: true,
      wali_kelas: (data as any)?.wali_kelas || null,
      data: normalized
    });

  } catch (error) {
    console.error('Error getting monthly recap:', error);
    return reply.status(500).send({
      success: false,
      message: 'Failed to get monthly recap'
    });
  }
}

// GET /api/attendance/rekap/kelas/:id/semester?semester_id=...&tahun_pelajaran_id=...
export async function getRekapSemesterKelas(request: AuthenticatedRequest, reply: any) {
  try {
    const { id: kelasId } = request.params as { id: string };
    const { semester_id, tahun_pelajaran_id, jenis_kegiatan } = request.query as {
      semester_id?: string;
      tahun_pelajaran_id?: string;
      jenis_kegiatan?: string;
    };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: 'User authentication required',
      });
    }

    const scope = (request as any).dataScope;
    const data = await rekapService.getRekapSemesterKelas(kelasId, tenantId, semester_id, tahun_pelajaran_id, scope, jenis_kegiatan);

    await rekapService.logActivity(userId, tenantId, 'VIEW_REKAP_SEMESTER_KELAS', kelasId);

    const normalized = Array.isArray((data as any)?.students)
      ? (data as any).students.map((s: any) => ({
          siswa_id: s.id ?? s.siswa_id ?? '',
          nama_siswa: s.nama ?? s.nama_siswa ?? '',
          nis: s.nis ?? null,
          HADIR: Number(s.hadir ?? s.HADIR ?? 0),
          IZIN: Number(s.izin ?? s.IZIN ?? 0),
          SAKIT: Number(s.sakit ?? s.SAKIT ?? 0),
          ALPA: Number(s.alpa ?? s.ALPA ?? 0),
          TERLAMBAT: Number(s.telat ?? s.TERLAMBAT ?? 0),
          persentase: Number(s.persentase ?? 0),
          total_poin: Number(s.total_poin ?? 0),
        }))
      : [];

    return reply.status(200).send({
      success: true,
      semester_id: (data as any)?.semester_id || '',
      nama_semester: (data as any)?.nama_semester || 'Semester Aktif',
      tahun_pelajaran: (data as any)?.tahun_pelajaran || '',
      wali_kelas: (data as any)?.wali_kelas || null,
      data: normalized,
    });
  } catch (error: any) {
    console.error('Error getting semester class recap:', error);
    const statusCode = typeof error?.message === 'string' && error.message.startsWith('Forbidden:') ? 403 : 500;
    return reply.status(statusCode).send({
      success: false,
      message: error?.message || 'Failed to get semester class recap',
    });
  }
}

// GET /api/attendance/rekap/kelas/:id/lineage?tahun_pelajaran_id=...
export async function getKelasCohortLineage(request: AuthenticatedRequest, reply: any) {
  try {
    const { id: kelasId } = request.params as { id: string };
    const { tahun_pelajaran_id } = request.query as { tahun_pelajaran_id?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    const data = await rekapService.getKelasCohortLineage(kelasId, tenantId, tahun_pelajaran_id);
    return reply.status(200).send({
      success: true,
      data,
    });
  } catch (error: any) {
    console.error('Error getting kelas cohort lineage:', error);
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error',
    });
  }
}

// GET /api/attendance/rekap/mapel/bulanan?kelas_id=...&mapel_id=...&bulan=YYYY-MM
export async function getRekapBulananMapel(request: AuthenticatedRequest, reply: any) {
  try {
    const { kelas_id, mapel_id, bulan, tahun_pelajaran_id, unit_pengajaran_id } = request.query as {
      kelas_id?: string;
      mapel_id?: string;
      bulan?: string;
      tahun_pelajaran_id?: string;
      unit_pengajaran_id?: string;
    };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId || !userId) {
      return reply.status(401).send({ success: false, message: 'Authentication required' });
    }

    if (!kelas_id || !mapel_id || !bulan) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter kelas_id, mapel_id, dan bulan (YYYY-MM) wajib diisi',
      });
    }

    const monthRegex = /^\d{4}-\d{2}$/;
    if (!monthRegex.test(bulan)) {
      return reply.status(400).send({ success: false, message: 'Format bulan harus YYYY-MM' });
    }

    const data = await rekapService.getRekapBulananMapel(kelas_id, mapel_id, bulan, tenantId, tahun_pelajaran_id, unit_pengajaran_id);
    await rekapService.logActivity(userId, tenantId, 'VIEW_REKAP_BULANAN_MAPEL', mapel_id);

    return reply.status(200).send({
      success: true,
      mapel: data.mapel,
      guru_mapel: data.guru_mapel,
      team_pengajar: (data as any).team_pengajar || [],
      unit_options: (data as any).unit_options || [],
      date_meta: (data as any).date_meta || {},
      wali_kelas: data.wali_kelas,
      total_sesi: data.total_sesi,
      data: data.students,
    });
  } catch (error: any) {
    console.error('Error getting monthly mapel recap:', error);
    return reply.status(500).send({ success: false, message: error.message || 'Failed to get monthly mapel recap' });
  }
}

// GET /api/attendance/rekap/mapel/semester?kelas_id=...&mapel_id=...&semester_id=...
export async function getRekapSemesterMapel(request: AuthenticatedRequest, reply: any) {
  try {
    const { kelas_id, mapel_id, semester_id, tahun_pelajaran_id, unit_pengajaran_id } = request.query as {
      kelas_id?: string;
      mapel_id?: string;
      semester_id?: string;
      tahun_pelajaran_id?: string;
      unit_pengajaran_id?: string;
    };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId || !userId) {
      return reply.status(401).send({ success: false, message: 'Authentication required' });
    }

    if (!kelas_id || !mapel_id) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter kelas_id dan mapel_id wajib diisi',
      });
    }

    const data = await rekapService.getRekapSemesterMapel(kelas_id, mapel_id, tenantId, semester_id, tahun_pelajaran_id, unit_pengajaran_id);
    await rekapService.logActivity(userId, tenantId, 'VIEW_REKAP_SEMESTER_MAPEL', mapel_id);

    return reply.status(200).send({
      success: true,
      semester_id: data.semester_id,
      nama_semester: data.nama_semester,
      mapel: data.mapel,
      guru_mapel: data.guru_mapel,
      team_pengajar: (data as any).team_pengajar || [],
      unit_options: (data as any).unit_options || [],
      wali_kelas: data.wali_kelas,
      total_sesi: data.total_sesi,
      data: data.students,
    });
  } catch (error: any) {
    console.error('Error getting semester mapel recap:', error);
    return reply.status(500).send({ success: false, message: error.message || 'Failed to get semester mapel recap' });
  }
}

export async function getLeaderboard(request: any, reply: any) {
  try {
    const tenantId = request.tenantId;
    const { limit } = request.query;
    
    const data = await rekapService.getLeaderboard(tenantId, limit ? parseInt(limit) : 10);
    
    return reply.status(200).send({
      success: true,
      message: 'Leaderboard retrieved successfully',
      data
    });
  } catch (error) {
    return reply.status(500).send({ success: false, message: 'Failed to get leaderboard' });
  }
}

export async function getLeaderboardGuru(request: any, reply: any) {
  try {
    const tenantId = request.tenant?.id || request.tenantId;
    const { limit, jenis_ptk, timeframe, startDate, endDate, tahun_pelajaran_id, semester_id } = request.query || {};
    const data = await rekapService.getLeaderboardGuru(
      tenantId,
      limit ? parseInt(limit) : 50,
      jenis_ptk || 'PENDIDIK',
      { timeframe, startDate, endDate, tahun_pelajaran_id, semester_id }
    );
    return reply.status(200).send({
      success: true,
      message: 'Leaderboard guru retrieved successfully',
      data
    });
  } catch (error) {
    return reply.status(500).send({ success: false, message: 'Failed to get guru leaderboard' });
  }
}



// GET /api/attendance/rekap/guru/harian?tanggal=YYYY-MM-DD
export async function getRekapHarianGuru(request: AuthenticatedRequest, reply: any) {
  try {
    const { tanggal } = request.query as { tanggal?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: 'User authentication required',
      });
    }

    if (!tanggal) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter tanggal (YYYY-MM-DD) is required',
      });
    }

    // Validate date format
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(tanggal)) {
      return reply.status(400).send({
        success: false,
        message: 'Format tanggal harus YYYY-MM-DD',
      });
    }

    const data = await rekapService.getRekapHarianGuru(tanggal, tenantId);
    
    // Log activity
    await rekapService.logActivity(userId, tenantId, 'VIEW_REKAP_HARIAN_GURU');

    return reply.status(200).send({
      success: true,
      message: 'Rekap harian guru berhasil diambil',
      data,
    });
  } catch (error: any) {
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error',
    });
  }
}

// GET /api/attendance/rekap/siswa/:id/tracking?tanggal=YYYY-MM-DD
export async function getTrackingHarianSiswa(request: AuthenticatedRequest, reply: any) {
  try {
    let { id: siswaId } = request.params as { id: string };
    const { tanggal } = request.query as { tanggal?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: 'User authentication required',
      });
    }

    if (!tanggal) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter tanggal (YYYY-MM-DD) is required',
      });
    }

    // Validate date format
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(tanggal)) {
      return reply.status(400).send({
        success: false,
        message: 'Format tanggal harus YYYY-MM-DD',
      });
    }
    // Security Check for SISWA
    const userRole = request.user?.role?.toUpperCase();
    if (userRole === RoleName.SISWA) {
      const hasOfficerPermission = await authorizationService.hasUserPermission(userId, 'attendance.scan');
      
      if (!hasOfficerPermission) {
        const mySiswaId = await rekapService.getSiswaIdFromUser(tenantId, userId);
        if (siswaId === 'me' || siswaId === userId || !siswaId) {
          siswaId = mySiswaId || siswaId;
        }
        if (mySiswaId !== siswaId) {
           return reply.status(403).send({
             success: false,
             message: 'Access denied. You can only view your own tracking data.'
           });
        }
      }
    }

    const data = await rekapService.getTrackingHarianSiswa(siswaId, tanggal, tenantId);
    
    // Log activity
    await rekapService.logActivity(userId, tenantId, 'VIEW_TRACKING_HARIAN_SISWA', siswaId);

    return reply.status(200).send({
      success: true,
      message: 'Tracking harian siswa berhasil diambil',
      data,
    });
  } catch (error: any) {
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error',
    });
  }
}

export async function getTrackingHarianGuruMe(request: AuthenticatedRequest, reply: any) {
  try {
    const tenantId = request.tenant?.id || (request as any).tenantId;
    const userId = request.user?.id;
    const guruId = (request.user as any)?.guru_profile?.id || (request.user as any)?.guru_id || userId;
    if (!userId) return reply.status(401).send({ success: false, message: 'Unauthorized' });
    const tanggal = (request.query as any)?.tanggal || new Date().toISOString().slice(0, 10);
    const data = await rekapService.getTrackingHarianGuru(guruId, tanggal, tenantId);
    return reply.status(200).send(data);
  } catch (error: any) {
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error'
    });
  }
}

// GET /api/attendance/rekap/statistik/harian?tanggal=YYYY-MM-DD
export async function getStatistikHarian(request: AuthenticatedRequest, reply: any) {
  try {
    const { tanggal, tahun_pelajaran_id } = request.query as { tanggal?: string; tahun_pelajaran_id?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        message: 'Tenant ID is required',
      });
    }

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: 'User authentication required',
      });
    }

    if (!tanggal) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter tanggal (YYYY-MM-DD) is required',
      });
    }

    // Validate date format
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(tanggal)) {
      return reply.status(400).send({
        success: false,
        message: 'Format tanggal harus YYYY-MM-DD',
      });
    }

    const scope = (request as any).dataScope;
    const data = await rekapService.getStatistikHarian(tanggal, tenantId, tahun_pelajaran_id, scope);
    
    // Log activity
    await rekapService.logActivity(userId, tenantId, 'VIEW_STATISTIK_HARIAN');

    return reply.status(200).send({
      success: true,
      message: 'Statistik harian berhasil diambil',
      data,
    });
  } catch (error: any) {
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error',
    });
  }
}

// GET /api/attendance/rekap/guru/me/bulanan?bulan=YYYY-MM
export async function getRekapBulananGuruMe(request: AuthenticatedRequest, reply: any) {
  try {
    const { bulan } = request.query as { bulan?: string; tahun_pelajaran_id?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        message: 'Authentication failed',
      });
    }

    if (!bulan) {
      return reply.status(400).send({
        success: false,
        message: 'Parameter bulan (YYYY-MM) is required',
      });
    }

    const monthRegex = /^\d{4}-\d{2}$/;
    if (!monthRegex.test(bulan)) {
      return reply.status(400).send({
        success: false,
        message: 'Format bulan harus YYYY-MM',
      });
    }

    const data = await rekapService.getRekapBulananGuruMe(userId, tenantId, bulan);
    
    return reply.status(200).send({
      success: true,
      message: 'Rekap bulanan guru berhasil diambil',
      data,
    });
  } catch (error: any) {
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error',
    });
  }
}

// GET /api/attendance/rekap/kelas/:id/harian?tanggal=YYYY-MM-DD
export async function getRekapHarianKelas(request: AuthenticatedRequest, reply: any) {
  try {
    const { id: kelasId } = request.params as { id: string };
    const { tanggal, tahun_pelajaran_id } = request.query as { tanggal?: string; tahun_pelajaran_id?: string };
    const tenantId = (request as any).tenantId ?? request.tenant?.id;
    const userId = request.user?.id;

    if (!tenantId) {
      return reply.status(400).send({ success: false, message: 'Tenant ID is required' });
    }
    if (!userId) {
      return reply.status(401).send({ success: false, message: 'User authentication required' });
    }
    if (!kelasId) {
      return reply.status(400).send({ success: false, message: 'Parameter kelas ID is required' });
    }

    // Default tanggal to today if not provided
    const today = new Date().toISOString().split('T')[0];
    const targetDate = tanggal || today;

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(targetDate)) {
      return reply.status(400).send({ success: false, message: 'Format tanggal harus YYYY-MM-DD' });
    }

    const data = await rekapService.getRekapHarianKelas(kelasId, targetDate, tenantId, tahun_pelajaran_id);

    await rekapService.logActivity(userId, tenantId, 'VIEW_REKAP_HARIAN_KELAS', kelasId);

    return reply.status(200).send({
      success: true,
      message: 'Rekap harian kelas berhasil diambil',
      data,
      meta: {
        kelasId,
        tanggal: targetDate,
        totalSiswa: data.length,
        totalHadir: data.filter((s: any) => s.status === 'HADIR' || s.status === 'TERLAMBAT').length,
        totalAbsen: data.filter((s: any) => s.status !== 'HADIR' && s.status !== 'TERLAMBAT').length,
      }
    });
  } catch (error: any) {
    return reply.status(500).send({
      success: false,
      message: error.message || 'Internal server error',
    });
  }
}
