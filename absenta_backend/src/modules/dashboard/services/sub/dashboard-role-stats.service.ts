// @ts-nocheck
import { prisma } from '@/utils/prisma';
import { AbsensiMode } from '@/constants/enums';
import { formatTenantTime, getTenantTimezone, getTenantOffsetString, getTenantDayRange } from '@/utils/timezone.utils';
import { sesiLifecycleService, SesiLifecycleService } from '@/modules/attendance/sesi-absensi/services/sesi-lifecycle.service';
import { DashboardCommonHelper } from './dashboard-common.helper';
import { STRUKTUR_CODES } from '@/config/organization-structure';
import { DashboardKaprogStatsService } from './dashboard-kaprog-stats.service';
import { DashboardKepegawaianStatsService } from './dashboard-kepegawaian-stats.service';
import { DashboardWalasStatsService } from './dashboard-walas-stats.service';
import { DashboardTuStatsService } from './dashboard-tu-stats.service';

export class DashboardRoleStatsService {
  private helper = new DashboardCommonHelper();
  private kaprogStats = new DashboardKaprogStatsService();
  private kepegawaianStats = new DashboardKepegawaianStatsService();
  private walasStats = new DashboardWalasStatsService();
  private tuStats = new DashboardTuStatsService();
  private resolveDayRange(...args: any[]) { return this.helper.resolveDayRange(...args); }

  async getHubinStats(tenantId: string, userId?: string) {
    let guruId: string | undefined;
    let isGlobalHubin = false;
    let isKaprog = false;
    let kaprogUnitIds: string[] = [];
    let isWalikelas = false;
    let walikelasKelasIds: string[] = [];

    if (userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        include: { 
          Guru: true,
          Role: {
            include: {
              rolePermissions: true
            }
          },
          organizationalAssignments: {
            where: { is_active: true },
            include: { Position: true }
          }
        }
      });

      guruId = user?.Guru?.id;
      
      // Mengacu pada position-capabilities.ts & STRUKTUR_CODES:
      const permissions = user?.Role?.rolePermissions.map(rp => rp.permission_id) || [];
      const assignedPositions = user?.organizationalAssignments?.map((oa: any) => oa.Position?.code) || [];

      // 1. Jabatan Struktural Eksekutif Hubin (tenant-wide scope):
      //    - STRUKTUR_CODES.HUBIN (Waka Hubin & Staf)
      //    - STRUKTUR_CODES.BKK (Ketua Bursa Kerja Khusus)
      //    - STRUKTUR_CODES.KEPALA_SEKOLAH (Pimpinan Satuan Pendidikan)
      const hasHubinExecutivePosition = assignedPositions.some(code => 
        code === STRUKTUR_CODES.HUBIN || 
        code === STRUKTUR_CODES.BKK || 
        code === STRUKTUR_CODES.KEPALA_SEKOLAH
      );

      // Jabatan Struktural KAPROG (Jurusan Scoped)
      const kaprogAssignments = user?.organizationalAssignments?.filter((oa: any) => 
        (oa.Position?.code === STRUKTUR_CODES.KAPROG || oa.Position?.code === 'KAPROG') && oa.unit_id
      ) || [];
      isKaprog = !hasHubinExecutivePosition && user?.Role?.name !== 'ADMIN' && kaprogAssignments.length > 0;
      if (isKaprog) {
        kaprogUnitIds = kaprogAssignments.map((a: any) => a.unit_id);
      }

      // Jabatan Struktural WALIKELAS (Kelas Scoped)
      const walikelasAssignments = user?.organizationalAssignments?.filter((oa: any) => 
        (oa.Position?.code === STRUKTUR_CODES.WALIKELAS || oa.Position?.code === 'WALIKELAS' || oa.Position?.code === 'WALI_KELAS') && oa.kelas_id
      ) || [];
      isWalikelas = !hasHubinExecutivePosition && user?.Role?.name !== 'ADMIN' && !isKaprog && walikelasAssignments.length > 0;
      if (isWalikelas) {
        walikelasKelasIds = walikelasAssignments.map((a: any) => a.kelas_id);
      }

      // 2. Kapabilitas Eksplisit Kanonikal (PoLP)
      const hasHubinManagementCap = 
        permissions.includes('dashboard.view.hubin') ||
        permissions.includes('hubin.pkl.manage') ||
        permissions.includes('hubin.partners.manage');

      if (isKaprog || isWalikelas) {
        isGlobalHubin = false;
      } else {
        isGlobalHubin = user?.Role?.name === 'ADMIN' ||
                        hasHubinExecutivePosition ||
                        hasHubinManagementCap;
      }
    }

    // Dapatkan Tahun Pelajaran yang sedang aktif di tenant
    const activeTp = await prisma.tahunPelajaran.findFirst({
      where: { tenant_id: tenantId, is_active: true }
    });

    const baseWhere: any = { tenant_id: tenantId };
    const pklWhere: any = { tenant_id: tenantId };

    if (isKaprog && kaprogUnitIds.length > 0) {
      pklWhere.Siswa = {
        OR: [
          { jurusan_id: { in: kaprogUnitIds } },
          { Kelas: { jurusan_id: { in: kaprogUnitIds } } }
        ]
      };
    } else if (isWalikelas && walikelasKelasIds.length > 0) {
      pklWhere.Siswa = {
        kelas_id: { in: walikelasKelasIds }
      };
    } else if (!isGlobalHubin && guruId) {
      pklWhere.pembimbing_id = guruId;
    }

    // Batasi siswa PKL pada Tahun Pelajaran yang sedang aktif & siswa berstatus akademik AKTIF
    pklWhere.AND = [
      { Siswa: { status: 'AKTIF' } },
      { OR: [{ siswa_akademik_id: null }, { SiswaAkademik: { status: 'AKTIF' } }] },
      ...(activeTp
        ? [{
            OR: [
              { SiswaAkademik: { tahun_pelajaran_id: activeTp.id } },
              { Siswa: { tahun_pelajaran_id: activeTp.id } }
            ]
          }]
        : []),
    ];

    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

    // Get all unique student IDs with status LULUS or in SiswaAkademik with status LULUS
    const alumniStudents = await prisma.siswa.findMany({
      where: {
        tenant_id: tenantId,
        OR: [
          { status: 'LULUS' },
          { SiswaAkademik: { some: { status: 'LULUS' } } }
        ]
      },
      select: { id: true }
    });
    const totalAlumni = alumniStudents.length;

    const todayDateStr = new Intl.DateTimeFormat('en-CA', { 
      timeZone: 'Asia/Jakarta', 
      year: 'numeric', 
      month: '2-digit', 
      day: '2-digit' 
    }).format(new Date());
    const todayDate = new Date(`${todayDateStr}T00:00:00.000Z`);

    const [
      totalMitra,
      totalSiswaPkl,
      pklAktif,
      pendingReports,
      mouExpiringCount,
      totalLowonganAktif,
      totalAlumniTraced,
      statusBekerjaCount,
      statusWirausahaCount,
      totalRecruitmentSuccess,
      topMitraGroup,
      tracedAlumni,
      todayAbsensiList,
      pklGradingList,
      tefaTotalOrders,
      tefaActiveOrders
    ] = await Promise.all([
      prisma.mitraIndustri.count({ where: baseWhere }),
      prisma.siswaPkl.count({ where: pklWhere }),
      prisma.siswaPkl.count({ where: { ...pklWhere, status: 'AKTIF' } }),
      prisma.absensiPkl.count({
        where: {
          SiswaPkl: pklWhere,
          is_verified: false
        }
      }),
      prisma.mitraIndustri.count({
        where: {
          ...baseWhere,
          mou_tanggal_berakhir: {
            gte: new Date(),
            lte: thirtyDaysFromNow
          }
        }
      }),
      prisma.hubinLowongan.count({
        where: {
          ...baseWhere,
          status: 'BUKA',
          deleted_at: null
        }
      }),
      prisma.hubinTracerStudy.count({
        where: { ...baseWhere, deleted_at: null }
      }),
      prisma.hubinTracerStudy.count({
        where: { ...baseWhere, status_alumni: 'BEKERJA', deleted_at: null }
      }),
      prisma.hubinTracerStudy.count({
        where: { ...baseWhere, status_alumni: 'WIRAUSAHA', deleted_at: null }
      }),
      prisma.hubinLamaran.count({
        where: { ...baseWhere, status_seleksi: 'DITERIMA', deleted_at: null }
      }),
      prisma.siswaPkl.groupBy({
        by: ['mitra_id'],
        where: {
          tenant_id: tenantId,
          status: 'AKTIF',
          AND: [
            { Siswa: { status: 'AKTIF' } },
            { OR: [{ siswa_akademik_id: null }, { SiswaAkademik: { status: 'AKTIF' } }] },
          ],
        },
        _count: { siswa_id: true },
        orderBy: { _count: { siswa_id: 'desc' } },
        take: 5
      }),
      prisma.hubinTracerStudy.findMany({
        where: {
          tenant_id: tenantId,
          status_alumni: { in: ['BEKERJA', 'WIRAUSAHA'] },
          deleted_at: null
        },
        include: {
          Siswa: {
            include: {
              Kelas: {
                include: {
                  Jurusan: true
                }
              }
            }
          }
        }
      }),
      prisma.absensiPkl.findMany({
        where: {
          tenant_id: tenantId,
          tanggal: todayDate,
          SiswaPkl: pklWhere
        },
        select: {
          id: true,
          status: true,
          is_verified: true
        }
      }),
      prisma.siswaPkl.findMany({
        where: pklWhere,
        select: {
          id: true,
          siswa_id: true,
          status: true,
          tanggal_selesai: true,
          instruktur_nama: true,
          penanggung_jawab_nama: true,
          nilai_akhir_pkl: true,
          nilai_json: true,
          nomor_sertifikat: true,
          hard_kompetensi_teknis: true,
          hard_sop_k3lh: true,
          hard_alur_bisnis: true,
          soft_kedisiplinan: true,
          soft_kerajinan_inisiatif: true,
          soft_kerjasama: true,
          soft_kejujuran: true,
          soft_tanggung_jawab: true,
        }
      }),
      prisma.hubinTefaOrder.count({ where: { ...baseWhere, deleted_at: null } }),
      prisma.hubinTefaOrder.count({ where: { ...baseWhere, status_proyek: { in: ['PERENCANAAN', 'BERJALAN'] }, deleted_at: null } })
    ]);

    // Tracer Coverage
    const tracerCoverage = totalAlumni > 0 ? (totalAlumniTraced / totalAlumni) * 100 : 0;

    // Employment Rate
    const employmentRate = totalAlumniTraced > 0 ? ((statusBekerjaCount + statusWirausahaCount) / totalAlumniTraced) * 100 : 0;

    // Top Mitra Detail
    const topMitraIds = topMitraGroup.map(g => g.mitra_id);
    const topMitrasDetail = await prisma.mitraIndustri.findMany({
      where: { id: { in: topMitraIds } },
      select: { id: true, nama: true, bidang: true, alamat: true, kuota_pkl: true }
    });
    const topMitra = topMitraGroup.map(g => {
      const detail = topMitrasDetail.find(m => m.id === g.mitra_id);
      return {
        id: g.mitra_id,
        nama: detail?.nama || 'Tidak Diketahui',
        bidang_usaha: detail?.bidang || 'DU-DI Rekanan PKL',
        kota: detail?.alamat || null,
        kuota_pkl: detail?.kuota_pkl || 0,
        count: g._count.siswa_id
      };
    });

    // Top Jurusan Terserap
    const jurusanCounts: Record<string, { nama: string; count: number }> = {};
    tracedAlumni.forEach(ta => {
      const jurusan = ta.Siswa?.Kelas?.Jurusan;
      if (jurusan) {
        if (!jurusanCounts[jurusan.id]) {
          jurusanCounts[jurusan.id] = {
            nama: jurusan.nama,
            count: 0
          };
        }
        jurusanCounts[jurusan.id]!.count++;
      }
    });
    const topJurusanTerserap = Object.values(jurusanCounts)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const tracerGroups = await prisma.hubinTracerStudy.groupBy({
      by: ['status_alumni'],
      where: { ...baseWhere, deleted_at: null },
      _count: { status_alumni: true }
    });

    const tracerStats = {
      BEKERJA: 0,
      KULIAH: 0,
      WIRAUSAHA: 0,
      MENCARI_KERJA: 0
    };

    tracerGroups.forEach(g => {
      const key = g.status_alumni as keyof typeof tracerStats;
      if (tracerStats[key] !== undefined) {
        tracerStats[key] = g._count.status_alumni;
      }
    });

    const recentPkl = await prisma.siswaPkl.findMany({
      where: pklWhere,
      include: {
        Siswa: { 
          select: { 
            nama_siswa: true,
            nis: true,
            Kelas: { select: { nama_kelas: true } }
          } 
        },
        Mitra: { select: { nama: true, alamat: true, bidang: true } }
      },
      orderBy: { created_at: 'desc' },
      take: 6
    });

    const hadirToday = todayAbsensiList.filter(a => a.status === 'HADIR' || a.status === 'TERLAMBAT').length;
    const sakitToday = todayAbsensiList.filter(a => a.status === 'SAKIT').length;
    const izinToday = todayAbsensiList.filter(a => a.status === 'IZIN').length;
    const unverifiedToday = todayAbsensiList.filter(a => !a.is_verified).length;

    // Deduplikasi dan agregasi berbasis siswa_id unik (mencegah double-counting jika siswa mutasi/pindah DUDI)
    const uniqueSiswaIds = new Set<string>();
    const activeSiswaIds = new Set<string>();
    const overdueSiswaIds = new Set<string>();
    const gradingPerSiswa = new Map<string, { sudahDinilai: boolean; sertifikat: boolean }>();

    for (const p of pklGradingList) {
      uniqueSiswaIds.add(p.siswa_id);
      if (p.status === 'AKTIF') {
        const finishDate = p.tanggal_selesai ? new Date(p.tanggal_selesai) : null;
        if (finishDate) {
          finishDate.setHours(23, 59, 59, 999);
        }
        const isOverdue = finishDate !== null && finishDate.getTime() < todayDate.getTime();
        if (isOverdue) {
          overdueSiswaIds.add(p.siswa_id);
        } else {
          activeSiswaIds.add(p.siswa_id);
        }
      }
      const isPositiveNum = (v: unknown) => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v)) && Number(v) > 0;
      const dudiAspects = [
        p.hard_kompetensi_teknis,
        p.hard_sop_k3lh,
        p.hard_alur_bisnis,
        p.soft_kedisiplinan,
        p.soft_kerajinan_inisiatif,
        p.soft_kerjasama,
        p.soft_kejujuran,
        p.soft_tanggung_jawab,
      ];
      const hasPimpinan = typeof p.penanggung_jawab_nama === 'string' && p.penanggung_jawab_nama.trim().length > 0;
      const hasInstruktur = typeof p.instruktur_nama === 'string' && p.instruktur_nama.trim().length > 0;
      const isGraded = dudiAspects.every(isPositiveNum) && hasPimpinan && hasInstruktur;
      const hasCert = Boolean(p.nomor_sertifikat && p.nomor_sertifikat.trim() !== '');
      const curr = gradingPerSiswa.get(p.siswa_id) || { sudahDinilai: false, sertifikat: false };
      gradingPerSiswa.set(p.siswa_id, {
        sudahDinilai: curr.sudahDinilai || isGraded,
        sertifikat: curr.sertifikat || hasCert,
      });
    }

    // Jika seorang siswa memiliki record aktif yang masih in-season, jangan masukkan ke overdue
    for (const id of activeSiswaIds) {
      overdueSiswaIds.delete(id);
    }

    // Siswa yang praktiknya selesai (tidak lagi memiliki status AKTIF in-season maupun overdue)
    const finishedSiswaIds = new Set<string>();
    for (const p of pklGradingList) {
      if (p.status === 'SELESAI' && !activeSiswaIds.has(p.siswa_id) && !overdueSiswaIds.has(p.siswa_id)) {
        finishedSiswaIds.add(p.siswa_id);
      }
    }

    const totalUniqueSiswaPkl = uniqueSiswaIds.size;
    const resolvedPklAktif = activeSiswaIds.size;
    const resolvedPklOverdue = overdueSiswaIds.size;
    const resolvedPklSelesai = finishedSiswaIds.size;

    let sudahDinilaiCount = 0;
    let sertifikatTerbitCount = 0;
    let selesaiBelumDinilaiCount = 0;

    for (const [sId, info] of gradingPerSiswa.entries()) {
      if (info.sudahDinilai) sudahDinilaiCount++;
      if (info.sertifikat) sertifikatTerbitCount++;
      if (finishedSiswaIds.has(sId) && !info.sudahDinilai) {
        selesaiBelumDinilaiCount++;
      }
    }

    const belumDinilaiCount = Math.max(0, totalUniqueSiswaPkl - sudahDinilaiCount);
    const persenDinilai = totalUniqueSiswaPkl > 0 ? Math.round((sudahDinilaiCount / totalUniqueSiswaPkl) * 100) : 0;

    // Evaluasi 4 Fase Siklus PKL SSOT
    let fasePkl: 'IN_SEASON_ACTIVE' | 'ROLLING_MIXED' | 'POST_SEASON_EVALUATION' | 'OFF_SEASON_PREPARATION' = 'OFF_SEASON_PREPARATION';
    const totalFinishedOrOverdue = resolvedPklSelesai + resolvedPklOverdue;
    if (resolvedPklAktif > 0 && totalFinishedOrOverdue > 0) {
      fasePkl = 'ROLLING_MIXED';
    } else if (resolvedPklAktif > 0) {
      fasePkl = 'IN_SEASON_ACTIVE';
    } else if (belumDinilaiCount > 0) {
      fasePkl = 'POST_SEASON_EVALUATION';
    } else {
      fasePkl = 'OFF_SEASON_PREPARATION';
    }

    return {
      totalMitra,
      totalSiswaPkl: totalUniqueSiswaPkl,
      pklAktif: resolvedPklAktif,
      pklOverdue: resolvedPklOverdue,
      pklSelesai: resolvedPklSelesai,
      fasePkl,
      pendingReports,
      mouExpiringCount,
      totalLowonganAktif,
      totalAlumniTraced,
      tracerStats,
      tracerCoverage,
      employmentRate,
      topMitra,
      topJurusanTerserap,
      totalRecruitmentSuccess,
      tahunPelajaran: activeTp ? {
        id: activeTp.id,
        nama: activeTp.tahun,
        is_active: activeTp.is_active
      } : null,
      todayPresensi: {
        hadir: hadirToday,
        sakit: sakitToday,
        izin: izinToday,
        unverified: unverifiedToday,
        totalHariIni: todayAbsensiList.length
      },
      penilaianStats: {
        sudahDinilai: sudahDinilaiCount,
        belumDinilai: belumDinilaiCount,
        totalSiswaPkl: totalUniqueSiswaPkl,
        persenSelesai: persenDinilai,
        sertifikatTerbit: sertifikatTerbitCount,
        selesaiPraktikCount: resolvedPklSelesai,
        selesaiBelumDinilaiCount: selesaiBelumDinilaiCount
      },
      tefaStats: {
        totalOrders: tefaTotalOrders,
        activeOrders: tefaActiveOrders
      },
      recentPkl: recentPkl.map(p => ({
        id: p.id,
        siswa: p.Siswa?.nama_siswa || 'Siswa',
        kelas: p.Siswa?.Kelas?.nama_kelas || null,
        nis: p.Siswa?.nis || null,
        mitra: p.Mitra?.nama || 'Mitra',
        mitra_kota: p.Mitra?.alamat || null,
        bidang_usaha: p.Mitra?.bidang || null,
        status: p.status,
        tanggal: (p.tanggal_mulai || p.created_at).toISOString()
      }))
    };
  }

  /**
   * 🆕 Get Sarpras (Inventory) Stats
   */
  async getSarprasStats(tenantId: string) {
    const [totalAssets, totalLoaned, totalBroken, totalRooms, pendingRepairs] = await Promise.all([
      prisma.sarprasAsset.count({ where: { tenant_id: tenantId } }),
      prisma.sarprasLoan.count({ where: { tenant_id: tenantId, status: 'ACTIVE' } }),
      prisma.sarprasAsset.count({ where: { tenant_id: tenantId, kondisi: 'RUSAK' } }),
      prisma.masterRuangan.count({ where: { tenant_id: tenantId } }),
      prisma.sarprasAssetRepair.count({ where: { tenant_id: tenantId, status: 'PROSES' } }),
    ]);

    const recentLoans = await prisma.sarprasLoan.findMany({
      where: { tenant_id: tenantId },
      include: {
        Asset: { select: { nama: true } },
        Peminjam: { select: { full_name: true } }
      },
      orderBy: { created_at: 'desc' },
      take: 5
    });

    return {
      totalAssets,
      total_assets: totalAssets,
      totalLoaned,
      active_loans: totalLoaned,
      totalBroken,
      totalRooms,
      total_rooms: totalRooms,
      pendingRepairs,
      pending_repairs: pendingRepairs,
      recentLoans: recentLoans.map(l => ({
        id: l.id,
        asset: l.Asset.nama,
        borrower: l.Peminjam.full_name,
        status: l.status,
        date: l.tanggal_pinjam.toISOString()
      }))
    };
  }

  /**
   * 🆕 Get TU (Administration) Stats
   */
  async getTUStats(tenantId: string, userId?: string, options?: any) {
    const tuData = await this.tuStats.getTuStats(tenantId, userId || '', options);
    // Backward compatibility with legacy suratMasuk
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const suratMasukCount = await prisma.suratMasuk.count({
      where: {
        tenant_id: tenantId,
        tanggal_terima: { gte: startOfMonth },
      },
    });

    return {
      ...tuData,
      suratMasukBulanIni: suratMasukCount,
      incoming_letters: tuData?.suratMasuk?.baru ?? 0,
      pending_sign: tuData?.suratKeluar?.draft ?? 0,
    };
  }

  /**
   * 🆕 Get Gerbang (Gate) Stats
   */
  async getGerbangStats(tenantId: string) {
    const { startOfDay: today, endOfDay } = await this.resolveDayRange(tenantId);

    const [totalTaps, masukCount, keluarCount, terlambatCount, totalSiswa, tamuCount, izinCount] = await Promise.all([
      prisma.absenGerbangSiswa.count({
        where: {
          tenant_id: tenantId,
          created_at: { gte: today, lte: endOfDay }
        }
      }),
      prisma.absenGerbangSiswa.count({
        where: {
          tenant_id: tenantId,
          arah: 'GERBANG_DATANG',
          created_at: { gte: today, lte: endOfDay }
        }
      }),
      prisma.absenGerbangSiswa.count({
        where: {
          tenant_id: tenantId,
          arah: 'GERBANG_PULANG',
          created_at: { gte: today, lte: endOfDay }
        }
      }),
      prisma.absenGerbangSiswa.count({
        where: {
          tenant_id: tenantId,
          arah: 'GERBANG_DATANG',
          is_terlambat: true,
          created_at: { gte: today, lte: endOfDay }
        }
      }),
      prisma.siswa.count({
        where: {
          tenant_id: tenantId,
          status: 'AKTIF'
        }
      }).catch(() => 0),
      prisma.logAksesGerbang.count({
        where: {
          tenant_id: tenantId,
          arah: 'MASUK',
          status: 'BERKUNJUNG',
          created_at: { gte: today, lte: endOfDay }
        }
      }).catch(() => 0),
      prisma.izinKeluarSiswa.count({
        where: {
          tenant_id: tenantId,
          status: 'DI_LUAR',
          created_at: { gte: today, lte: endOfDay }
        }
      }).catch(() => 0)
    ]);

    const lastActivities = await prisma.absenGerbangSiswa.findMany({
      where: {
        tenant_id: tenantId,
        created_at: { gte: today, lte: endOfDay }
      },
      include: {
        Siswa: {
          select: {
            id: true,
            nama_siswa: true,
            nisn: true,
            nis: true,
            foto: true,
            Kelas: { select: { nama_kelas: true } }
          }
        }
      },
      orderBy: { created_at: 'desc' },
      take: 20
    });

    const tepatWaktu = Math.max(0, masukCount - terlambatCount);
    const belumHadir = Math.max(0, (totalSiswa || 0) - masukCount);
    const persentase = totalSiswa > 0 ? Math.round((masukCount / totalSiswa) * 100) : 0;

    return {
      total_taps_today: totalTaps,
      total_masuk: masukCount,
      total_keluar: keluarCount,
      hadir_hari_ini: masukCount,
      tepat_waktu: tepatWaktu,
      terlambat: terlambatCount,
      belum_hadir: belumHadir,
      total_siswa: totalSiswa,
      tamu_di_sekolah: tamuCount,
      izin_keluar_aktif: izinCount,
      persentase: persentase,
      active_devices: 1,
      last_activity: lastActivities[0]?.created_at?.toISOString() || new Date().toISOString(),
      recent_activities: lastActivities.map(l => ({
        id: l.id,
        siswa_id: l.siswa_id,
        nama: l.Siswa?.nama_siswa || 'Siswa',
        nisn: l.Siswa?.nisn || l.Siswa?.nis || '-',
        kelas: l.Siswa?.Kelas?.nama_kelas || l.kelas_nama_snapshot || '-',
        status: l.is_terlambat ? 'TERLAMBAT' : (l.arah === 'GERBANG_PULANG' ? 'PULANG' : 'HADIR'),
        jam: new Date(l.waktu_tap || l.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        gate: 'Pos Gerbang Utama 1',
        foto: l.Siswa?.foto || undefined
      }))
    };
  }

  /**
   * 🆕 Get Petugas (Officer) Stats
   */
  async getPetugasStats(tenantId: string, userId: string) {
    const { startOfDay: today, endOfDay } = await this.resolveDayRange(tenantId);

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { Guru: true }
    });

    const guruId = user?.Guru?.id;

    const [totalSesi, sesiHariIni, sesiSelesai] = await Promise.all([
      prisma.sesiAbsensi.count({
        where: {
          tenant_id: tenantId,
          ...(guruId ? { guru_id: guruId } : {})
        }
      }),
      prisma.sesiAbsensi.count({
        where: {
          tenant_id: tenantId,
          ...(guruId ? { guru_id: guruId } : {}),
          tanggal: { gte: today, lte: endOfDay }
        }
      }),
      prisma.sesiAbsensi.count({
        where: {
          tenant_id: tenantId,
          ...(guruId ? { guru_id: guruId } : {}),
          status: 'SELESAI'
        }
      })
    ]);

    return {
      total_sesi: totalSesi,
      sesi_hari_ini: sesiHariIni,
      sesi_selesai: sesiSelesai,
    };
  }

  /**
   * 🆕 Get Kaprog (Kepala Program) Stats
   * Didelegasikan ke DashboardKaprogStatsService (Anti-God-File & Real Data Engine)
   */
  async getKaprogStats(tenantId: string, userId: string, options?: any) {
    return this.kaprogStats.getKaprogStats(tenantId, userId, options);
  }

  /**
   * 🆕 Get Walas (Wali Kelas) Stats
   * Didelegasikan ke DashboardWalasStatsService (Scoped Kelas & Periode Akademik SSOT)
   */
  async getWalasStats(tenantId: string, userId: string, options?: any) {
    return this.walasStats.getWalasStats(tenantId, userId, options);
  }

  /**
   * 🆕 Get Kepegawaian (TU Kepegawaian & Dapodik) Stats
   * Didelegasikan ke DashboardKepegawaianStatsService
   */
  async getKepegawaianStats(tenantId: string, userId: string, options?: any) {
    return this.kepegawaianStats.getKepegawaianStats(tenantId, userId, options);
  }

  /**
   * 🆕 Get Toolman Stats (Scoped Jurusan/Bengkel + Info Petugas Toolman)
   * - Admin: opsional filter `jurusanId` (kosong = Semua Lab/Bengkel)
   * - Toolman: otomatis terkunci ke `unit_id` (Jurusan) sesuai SK OrganizationalAssignment
   */
  async getToolmanStats(
    tenantId: string,
    userId?: string,
    options?: { jurusanId?: string; isAdmin?: boolean }
  ) {
    const now = new Date();
    let effectiveJurusanId: string | undefined = options?.isAdmin ? options?.jurusanId : undefined;

    // Jika bukan Admin, kunci otomatis ke Jurusan/Unit SK penugasan Toolman
    if (!options?.isAdmin && userId) {
      const assignment = await prisma.organizationalAssignment.findFirst({
        where: {
          user_id: userId,
          tenant_id: tenantId,
          is_active: true,
          AND: [
            { OR: [{ start_date: null }, { start_date: { lte: now } }] },
            { OR: [{ end_date: null }, { end_date: { gte: now } }] },
          ],
          Position: {
            OR: [
              { code: { contains: 'TOOLMAN', mode: 'insensitive' } },
              { code: { contains: 'KABENG', mode: 'insensitive' } },
              { name: { contains: 'Toolman', mode: 'insensitive' } },
            ],
          },
        },
        select: { unit_id: true },
      });
      if (assignment?.unit_id) {
        effectiveJurusanId = assignment.unit_id;
      }
    }

    const assetWhere: any = {
      tenant_id: tenantId,
      deleted_at: null,
      ...(effectiveJurusanId ? { Location: { unit_id: effectiveJurusanId } } : {}),
    };

    const loanWhere: any = {
      tenant_id: tenantId,
      status: 'ACTIVE',
      ...(effectiveJurusanId ? { Asset: { Location: { unit_id: effectiveJurusanId } } } : {}),
    };

    const repairWhere: any = {
      tenant_id: tenantId,
      status: 'PROSES',
      ...(effectiveJurusanId ? { Asset: { Location: { unit_id: effectiveJurusanId } } } : {}),
    };

    const [
      toolsBorrowed,
      totalAssets,
      damagedReports,
      activeLoansRaw,
      pendingRepairsRaw,
      unitInfo,
      toolmanAssignments,
    ] = await Promise.all([
      prisma.sarprasLoan.count({ where: loanWhere }),
      prisma.sarprasAsset.count({ where: assetWhere }),
      prisma.sarprasAsset.count({ where: { ...assetWhere, kondisi: 'RUSAK' } }),
      prisma.sarprasLoan.findMany({
        where: loanWhere,
        orderBy: { tanggal_pinjam: 'desc' },
        take: 5,
        include: {
          Asset: { select: { nama: true, kode: true } },
          Peminjam: { select: { full_name: true } },
        },
      }),
      prisma.sarprasAssetRepair.findMany({
        where: repairWhere,
        orderBy: { tanggal_mulai: 'desc' },
        take: 5,
        include: {
          Asset: { select: { nama: true, kode: true } },
        },
      }),
      effectiveJurusanId
        ? prisma.jurusan.findFirst({
            where: { id: effectiveJurusanId, tenant_id: tenantId },
            select: { id: true, nama: true, singkatan: true, kode: true },
          })
        : Promise.resolve(null),
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          ...(effectiveJurusanId ? { unit_id: effectiveJurusanId } : {}),
          AND: [
            { OR: [{ start_date: null }, { start_date: { lte: now } }] },
            { OR: [{ end_date: null }, { end_date: { gte: now } }] },
          ],
          Position: {
            OR: [
              { code: { contains: 'TOOLMAN', mode: 'insensitive' } },
              { name: { contains: 'Toolman', mode: 'insensitive' } },
            ],
          },
        },
        select: {
          user_id: true,
          User: { select: { full_name: true } },
          Position: { select: { name: true } },
          Unit: { select: { id: true, nama: true, singkatan: true } },
        },
        take: 10,
      }),
    ]);

    const toolsAvailable = Math.max(0, totalAssets - toolsBorrowed - damagedReports);

    return {
      toolsBorrowed,
      toolsAvailable,
      damagedReports,
      tools_borrowed: toolsBorrowed,
      tools_available: toolsAvailable,
      damaged_reports: damagedReports,
      total_tools: totalAssets,
      unit_info: unitInfo,
      toolman_officers: toolmanAssignments.map((a) => ({
        user_id: a.user_id,
        name: a.User?.full_name || 'Petugas Toolman',
        position_name: a.Position?.name || 'Toolman',
        unit_name: a.Unit?.nama || a.Unit?.singkatan || null,
      })),
      active_loans: activeLoansRaw.map((l: any) => ({
        id: l.id,
        nama_peminjam: l.Peminjam?.full_name || 'Siswa/Guru',
        nama_alat: l.Asset?.nama || 'Alat Praktik',
        kode_alat: l.Asset?.kode,
        tanggal_pinjam: l.tanggal_pinjam,
        status: l.status,
      })),
      pending_maintenance: pendingRepairsRaw.map((r: any) => ({
        id: r.id,
        nama_alat: r.Asset?.nama || 'Perkakas Lab',
        teknisi: r.teknisi,
        status: r.status,
        tanggal_mulai: r.tanggal_mulai,
      })),
    };
  }

  /**
   * 🆕 Get Kabeng (Kepala Bengkel) Stats
   * - activeBengkel: ruang/bengkel yang aktif digunakan hari ini
   * - availableTools: alat tersedia di bengkel
   * - practiceSchedules: jadwal praktik hari ini
   */
  async getKabengStats(tenantId: string, userId: string) {
    const { startOfDay: today, endOfDay } = await this.resolveDayRange(tenantId);

    const where = tenantId ? { tenant_id: tenantId } : {};

    // Cari assignment Kabeng
    const now = new Date();
    const assignment = await prisma.organizationalAssignment.findFirst({
      where: {
        user_id: userId,
        ...(tenantId ? { tenant_id: tenantId } : {}),
        is_active: true,
        AND: [
          { OR: [{ start_date: null }, { start_date: { lte: now } }] },
          { OR: [{ end_date: null }, { end_date: { gte: now } }] }
        ],
        Position: { code: { contains: 'KABENG', mode: 'insensitive' } }
      },
      include: { Position: { select: { name: true } } }
    });

    const bengkelName = assignment?.Position?.name?.replace(/KABENG|KEPALA BENGKEL/gi, '').trim() || 'Bengkel';

    // Sesi praktik: sesi absensi yang berjalan hari ini (proxy untuk jadwal bengkel)
    const [activeBengkel, availableTools, practiceSchedules] = await Promise.all([
      // Ruang bengkel aktif: sesi dengan status BERLANGSUNG hari ini
      prisma.sesiAbsensi.count({
        where: { ...where, tanggal: { gte: today, lte: endOfDay }, status: 'BERLANGSUNG' }
      }),
      // Alat tersedia
      prisma.sarprasAsset.count({
        where: { ...where, kondisi: { not: 'RUSAK' } }
      }),
      // Jadwal praktik hari ini (total sesi hari ini)
      prisma.sesiAbsensi.count({
        where: { ...where, tanggal: { gte: today, lte: endOfDay } }
      })
    ]);

    return {
      activeBengkel,
      availableTools,
      practiceSchedules,
      bengkelName
    };
  }

  /**
   * 🆕 Get BKK (Bursa Kerja Khusus) Stats
   * - alumniPlaced: alumni yang sudah ditempatkan/bekerja (status PKL SELESAI)
   * - activeJobs: lowongan kerja aktif (jika ada model Job/Lowongan)
   * - pendingApplications: lamaran yang pending (dari siswaPkl yang belum aktif)
   */
  async getBkkStats(tenantId: string) {
    const where = tenantId ? { tenant_id: tenantId, deleted_at: null } : { deleted_at: null };

    const [activeJobs, totalApplicants, pendingInterviews, alumniPlaced, totalMitra] = await Promise.all([
      // Lowongan aktif BKK
      prisma.hubinLowongan.count({ where: { ...where, status: 'BUKA' } }),
      // Total lamaran yang masuk
      prisma.hubinLamaran.count({ where }),
      // Pelamar yang sedang proses seleksi / interview / tes
      prisma.hubinLamaran.count({ where: { ...where, status_seleksi: { in: ['SELEKSI', 'INTERVIEW', 'TES'] } } }),
      // Pelamar yang diterima kerja
      prisma.hubinLamaran.count({ where: { ...where, status_seleksi: 'DITERIMA' } }),
      // Total mitra DUDI rekanan
      prisma.mitraIndustri.count({ where: tenantId ? { tenant_id: tenantId } : {} })
    ]);

    return {
      active_jobs: activeJobs,
      total_applicants: totalApplicants,
      pending_interviews: pendingInterviews,
      alumni_placed: alumniPlaced,
      activeJobs,
      totalApplicants,
      pendingInterviews,
      alumniPlaced,
      totalMitra,
      pendingApplications: pendingInterviews
    };
  }

}
