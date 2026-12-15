import { prisma } from '@/utils/prisma';
import { RoleName } from '../../../../constants/enums';
import { isSystemSuperAdmin } from '@/utils/rbac';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';

export interface CreateTahunPelajaranInput {
  tahun: string;
  is_active?: boolean;
}

export interface UpdateTahunPelajaranInput {
  tahun?: string;
  is_active?: boolean;
}

export interface TahunPelajaranResponse {
  id: string;
  tenant_id: string;
  tahun: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  _count?: {
    Siswa: number;
    Semester: number;
  };
}

export class TahunPelajaranService {
  async getAllTahunPelajaran(
    requestingUserRole: RoleName, 
    requestingUserTenantId?: string, 
    status?: string,
    search?: string
  ): Promise<TahunPelajaranResponse[]> {
    let whereClause: any = {};

    // Only system SUPERADMIN can see all tahun pelajaran; others are tenant-scoped
    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId)) {
      whereClause.tenant_id = requestingUserTenantId;
    }

    if (status === 'ACTIVE') {
      whereClause.is_active = true;
    } else if (status === 'INACTIVE') {
      whereClause.is_active = false;
    }

    if (search && search.trim()) {
      whereClause.tahun = { contains: search.trim(), mode: 'insensitive' };
    }

    const list = await prisma.tahunPelajaran.findMany({
      where: whereClause,
      include: {
        _count: {
          select: {
            Siswa: true,
            Semester: true,
            SiswaAkademik: true,
          },
        },
      },
      orderBy: {
        tahun: 'desc',
      },
    });

    return await this.attachDistinctStudentCounts(list);
  }

  private async attachDistinctStudentCounts(items: any[]): Promise<any[]> {
    return Promise.all(
      items.map(async (tp) => {
        // 1. Histori Siswa (distinct unique students ever enrolled in this school year)
        const distinctAkademik = await prisma.siswaAkademik.groupBy({
          by: ['siswa_id'],
          where: { tahun_pelajaran_id: tp.id },
        });

        let historiCount = distinctAkademik.length;
        if (historiCount === 0 && tp._count?.Siswa) {
          historiCount = tp._count.Siswa;
        }

        // 2. Siswa Aktif: Current active students for this active school year
        let siswaAktifCount = 0;
        if (tp.is_active) {
          siswaAktifCount = await prisma.siswa.count({
            where: {
              tenant_id: tp.tenant_id,
              tahun_pelajaran_id: tp.id,
              status: 'AKTIF',
            },
          });
        }

        return {
          ...tp,
          _count: {
            ...tp._count,
            Siswa: siswaAktifCount,
            SiswaAktif: siswaAktifCount,
            HistoriSiswa: historiCount,
            SiswaAkademik: historiCount,
          },
        };
      })
    );
  }

  async getTahunPelajaranById(tahunPelajaranId: string, requestingUserRole: RoleName, requestingUserTenantId?: string): Promise<TahunPelajaranResponse | null> {
    let whereClause: any = { id: tahunPelajaranId };

    // Only system SUPERADMIN can view any tahun pelajaran; others are tenant-scoped
    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId)) {
      whereClause.tenant_id = requestingUserTenantId;
    }

    const item = await prisma.tahunPelajaran.findFirst({
      where: whereClause,
      include: {
        _count: {
          select: {
            Siswa: true,
            Semester: true,
            SiswaAkademik: true,
          },
        },
      },
    });

    if (!item) return null;
    const [result] = await this.attachDistinctStudentCounts([item]);
    return result as TahunPelajaranResponse;
  }

  async createTahunPelajaran(input: CreateTahunPelajaranInput, tenantId: string): Promise<TahunPelajaranResponse> {
    // Check if tahun is unique within tenant
    const existingTahun = await prisma.tahunPelajaran.findFirst({
      where: {
        tenant_id: tenantId,
        tahun: input.tahun,
      },
    });

    if (existingTahun) {
      throw new Error('Tahun pelajaran already exists in this tenant');
    }

    // Validate tahun format (should be like "2023/2024")
    const tahunPattern = /^\d{4}\/\d{4}$/;
    if (!tahunPattern.test(input.tahun)) {
      throw new Error('Tahun format should be YYYY/YYYY (e.g., 2023/2024)');
    }

    // Extract years and validate they are consecutive
    const years = input.tahun.split('/').map(Number);
    const startYear = years[0];
    const endYear = years[1];
    if (!startYear || !endYear || endYear !== startYear + 1) {
      throw new Error('Tahun pelajaran must be consecutive years (e.g., 2023/2024)');
    }

    // Wrap in a transaction to ensure atomic creation of Tahun Pelajaran and its two semesters
    const tahunPelajaran = await prisma.$transaction(async (tx) => {
      if (input.is_active) {
        // Deactivate all other school years in the same tenant
        await tx.tahunPelajaran.updateMany({
          where: {
            tenant_id: tenantId,
          },
          data: {
            is_active: false,
          },
        });

        // Deactivate all other semesters in the same tenant
        await tx.semester.updateMany({
          where: {
            tenant_id: tenantId,
          },
          data: {
            is_active: false,
          },
        });
      }

      // Create new Tahun Pelajaran
      const createdTahun = await tx.tahunPelajaran.create({
        data: {
          tenant_id: tenantId,
          tahun: input.tahun,
          is_active: input.is_active ? true : false,
        },
      });

      // Create Semester Ganjil
      await tx.semester.create({
        data: {
          tenant_id: tenantId,
          nama_semester: 'Ganjil',
          tahun_pelajaran_id: createdTahun.id,
          is_active: input.is_active ? true : false, // Active if Year is active
        },
      });

      // Create Semester Genap
      await tx.semester.create({
        data: {
          tenant_id: tenantId,
          nama_semester: 'Genap',
          tahun_pelajaran_id: createdTahun.id,
          is_active: false, // Always inactive at start of school year
        },
      });

      // Fetch the created year with counts for response
      return await tx.tahunPelajaran.findUnique({
        where: { id: createdTahun.id },
        include: {
          _count: {
            select: {
              Siswa: true,
              Semester: true,
            },
          },
        },
      });
    });

    return tahunPelajaran as TahunPelajaranResponse;
  }

  async updateTahunPelajaran(tahunPelajaranId: string, input: UpdateTahunPelajaranInput, requestingUserRole: RoleName, requestingUserTenantId?: string): Promise<TahunPelajaranResponse> {
    // Check if tahun pelajaran exists and user has permission
    let whereClause: any = { id: tahunPelajaranId };
    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId)) {
      whereClause.tenant_id = requestingUserTenantId;
    }

    const existingTahunPelajaran = await prisma.tahunPelajaran.findFirst({
      where: whereClause,
    });

    if (!existingTahunPelajaran) {
      throw new Error('Tahun pelajaran not found or insufficient permissions');
    }

    // Check if tahun is unique within tenant (if provided and different from current)
    if (input.tahun && input.tahun !== existingTahunPelajaran.tahun) {
      const existingTahun = await prisma.tahunPelajaran.findFirst({
        where: {
          tenant_id: existingTahunPelajaran.tenant_id,
          tahun: input.tahun,
          id: { not: tahunPelajaranId },
        },
      });

      if (existingTahun) {
        throw new Error('Tahun pelajaran already exists in this tenant');
      }

      // Validate tahun format if provided
      const tahunPattern = /^\d{4}\/\d{4}$/;
      if (!tahunPattern.test(input.tahun)) {
        throw new Error('Tahun format should be YYYY/YYYY (e.g., 2023/2024)');
      }

      // Extract years and validate they are consecutive
      const years = input.tahun.split('/').map(Number);
      const startYear = years[0];
      const endYear = years[1];
      if (!startYear || !endYear || endYear !== startYear + 1) {
        throw new Error('Tahun pelajaran must be consecutive years (e.g., 2023/2024)');
      }
    }

    // Build update data dynamically to avoid exactOptionalPropertyTypes issues
    const updateData: any = {};
    if (input.tahun !== undefined) updateData.tahun = input.tahun;
    if (input.is_active !== undefined) updateData.is_active = input.is_active;

    if (input.is_active === true) {
      await prisma.tahunPelajaran.updateMany({
        where: {
          tenant_id: existingTahunPelajaran.tenant_id,
          id: { not: tahunPelajaranId },
        },
        data: {
          is_active: false,
        },
      });

      // Otomatis nonaktifkan seluruh penugasan struktural tahun lampau agar tidak bocor ke tahun ajaran baru
      await prisma.organizationalAssignment.updateMany({
        where: {
          tenant_id: existingTahunPelajaran.tenant_id,
          tahun_pelajaran_id: { not: tahunPelajaranId },
          is_active: true,
        },
        data: {
          is_active: false,
          end_date: new Date(),
        },
      });

      await cacheInvalidationService.invalidateStrukturTree(existingTahunPelajaran.tenant_id);
    }

    const tahunPelajaran = await prisma.tahunPelajaran.update({
      where: { id: tahunPelajaranId },
      data: updateData,
      include: {
        _count: {
          select: {
            Siswa: true,
            Semester: true,
          },
        },
      },
    });

    return tahunPelajaran as TahunPelajaranResponse;
  }

  async deleteTahunPelajaran(tahunPelajaranId: string, requestingUserRole: RoleName, requestingUserTenantId?: string): Promise<void> {
    // Check if tahun pelajaran exists and user has permission
    let whereClause: any = { id: tahunPelajaranId };
    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId)) {
      whereClause.tenant_id = requestingUserTenantId;
    }

    const existingTahunPelajaran = await prisma.tahunPelajaran.findFirst({
      where: whereClause,
    });

    if (!existingTahunPelajaran) {
      throw new Error('Tahun pelajaran not found or insufficient permissions');
    }

    // Check if tahun pelajaran has related records that prevent deletion
    const relatedRecords = await prisma.tahunPelajaran.findFirst({
      where: { id: tahunPelajaranId },
      include: {
        _count: {
          select: {
            Semester: true,
            Siswa: true,
            SesiAbsensi: true,
            SesiGerbang: true,
            SiswaAkademik: true,
            AbsenGuru: true,
            JadwalKBM: true,
            StrukturKurikulum: true,
          },
        },
      },
    });

    if (relatedRecords) {
      const counts = relatedRecords._count;
      if (counts.Semester > 0) throw new Error('Tidak dapat menghapus tahun pelajaran yang masih memiliki data Semester');
      if (counts.Siswa > 0) throw new Error('Tidak dapat menghapus tahun pelajaran yang masih memiliki data Siswa');
      if (counts.SesiAbsensi > 0) throw new Error('Tidak dapat menghapus tahun pelajaran yang memiliki catatan Sesi Absensi');
      if (counts.SesiGerbang > 0) throw new Error('Tidak dapat menghapus tahun pelajaran yang memiliki catatan Sesi Gerbang');
      if (counts.SiswaAkademik > 0) throw new Error('Tidak dapat menghapus tahun pelajaran yang memiliki riwayat data akademik siswa');
      if (counts.AbsenGuru > 0) throw new Error('Tidak dapat menghapus tahun pelajaran yang memiliki catatan absensi guru');
      if (counts.JadwalKBM > 0) throw new Error('Tidak dapat menghapus tahun pelajaran yang memiliki data jadwal pelajaran');
      if (counts.StrukturKurikulum > 0) throw new Error('Tidak dapat menghapus tahun pelajaran yang memiliki data Struktur Kurikulum');
    }

    await prisma.tahunPelajaran.delete({
      where: { id: tahunPelajaranId },
    });
  }

  // Additional method to get active tahun pelajaran
  async getActiveTahunPelajaran(requestingUserRole: RoleName, requestingUserTenantId?: string): Promise<TahunPelajaranResponse[]> {
    let whereClause: any = { is_active: true };

    // Only system SUPERADMIN can see all active tahun pelajaran; others are tenant-scoped
    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId)) {
      whereClause.tenant_id = requestingUserTenantId;
    }

    const list = await prisma.tahunPelajaran.findMany({
      where: whereClause,
      include: {
        _count: {
          select: {
            Siswa: true,
            Semester: true,
            SiswaAkademik: true,
          },
        },
      },
      orderBy: {
        tahun: 'desc',
      },
    });

    return await this.attachDistinctStudentCounts(list);
  }

  // Consolidated single-active getter
  async getActiveTahunPelajaranSingle(requestingUserRole: RoleName, requestingUserTenantId?: string): Promise<TahunPelajaranResponse | null> {
    let whereClause: any = { is_active: true };
    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId)) {
      whereClause.tenant_id = requestingUserTenantId;
    }
    const item = await prisma.tahunPelajaran.findFirst({
      where: whereClause,
      include: {
        _count: {
          select: {
            Siswa: true,
            Semester: true,
            SiswaAkademik: true,
          },
        },
      },
      orderBy: {
        tahun: 'desc',
      },
    });
    if (!item) return null;
    const [result] = await this.attachDistinctStudentCounts([item]);
    return result as TahunPelajaranResponse | null;
  }
  // Additional method to set tahun pelajaran as active (and deactivate others)
  async setActiveTahunPelajaran(tahunPelajaranId: string, requestingUserRole: RoleName, requestingUserTenantId?: string): Promise<TahunPelajaranResponse> {
    // Check if tahun pelajaran exists and user has permission
    let whereClause: any = { id: tahunPelajaranId };
    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId)) {
      whereClause.tenant_id = requestingUserTenantId;
    }

    const existingTahunPelajaran = await prisma.tahunPelajaran.findFirst({
      where: whereClause,
    });

    if (!existingTahunPelajaran) {
      throw new Error('Tahun pelajaran not found or insufficient permissions');
    }

    // Validasi ketat urutan periode & cegah bypass lintas tahun saat masih Semester Ganjil atau mundur
    const [currentActiveYear, currentActiveSemester] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: existingTahunPelajaran.tenant_id, is_active: true },
        select: { id: true, tahun: true },
      }),
      prisma.semester.findFirst({
        where: { tenant_id: existingTahunPelajaran.tenant_id, is_active: true },
        select: { id: true, nama_semester: true, tahun_pelajaran_id: true },
      }),
    ]);

    if (currentActiveYear && currentActiveYear.id !== tahunPelajaranId) {
      const currentSemName = String(currentActiveSemester?.nama_semester || '').trim().toLowerCase();
      const isCurrentlyGanjil = ['ganjil', '1', 'semester ganjil', 'ganjil / 1'].includes(currentSemName);

      if (isCurrentlyGanjil) {
        throw new Error(
          `Aktivasi Tahun Pelajaran diblokir: periode aktif masih berada di Semester Ganjil ${currentActiveYear.tahun}. Selesaikan Semester Genap terlebih dahulu, lalu gunakan Wizard Transisi Semester untuk berpindah tahun pelajaran.`
        );
      }

      if (existingTahunPelajaran.tahun <= currentActiveYear.tahun) {
        throw new Error(
          `Aktivasi Tahun Pelajaran diblokir: tidak dapat berpindah mundur dari ${currentActiveYear.tahun} ke ${existingTahunPelajaran.tahun}.`
        );
      }

      throw new Error(
        `Aktivasi manual Tahun Pelajaran diblokir: perpindahan dari ${currentActiveYear.tahun} ke ${existingTahunPelajaran.tahun} wajib melalui Wizard Transisi Semester agar pre-check Sidang Pleno, kenaikan kelas, dan aktivasi Semester Ganjil dijalankan secara atomik.`
      );
    }

    // Deactivate all other tahun pelajaran in the same tenant
    await prisma.tahunPelajaran.updateMany({
      where: {
        tenant_id: existingTahunPelajaran.tenant_id,
        id: { not: tahunPelajaranId },
      },
      data: {
        is_active: false,
      },
    });

    // Otomatis nonaktifkan seluruh penugasan struktural tahun lampau agar tidak bocor ke tahun ajaran baru
    await prisma.organizationalAssignment.updateMany({
      where: {
        tenant_id: existingTahunPelajaran.tenant_id,
        tahun_pelajaran_id: { not: tahunPelajaranId },
        is_active: true,
      },
      data: {
        is_active: false,
      },
    });

    // Otomatis aktifkan penugasan struktural tahun yang baru diaktifkan (jika end_date masih berlaku atau null)
    await prisma.organizationalAssignment.updateMany({
      where: {
        tenant_id: existingTahunPelajaran.tenant_id,
        tahun_pelajaran_id: tahunPelajaranId,
        OR: [
          { end_date: null },
          { end_date: { gte: new Date() } },
        ],
      },
      data: {
        is_active: true,
      },
    });

    await cacheInvalidationService.invalidateStrukturTree(existingTahunPelajaran.tenant_id);

    // Activate the selected tahun pelajaran
    const tahunPelajaran = await prisma.tahunPelajaran.update({
      where: { id: tahunPelajaranId },
      data: {
        is_active: true,
      },
      include: {
        _count: {
          select: {
            Siswa: true,
            Semester: true,
            SiswaAkademik: true,
          },
        },
      },
    });

    await cacheInvalidationService.invalidateAcademicCache(existingTahunPelajaran.tenant_id);
    return tahunPelajaran as TahunPelajaranResponse;
  }

  /**
   * Refleksi Data Akademik per Tahun Pelajaran:
   * Memposisikan diri di Tahun Pelajaran tertentu untuk mengaudit data apa saja yang sudah ada
   * vs yang belum ada (termasuk deteksi mode backfill).
   */
  async getTahunPelajaranReflection(
    tahunPelajaranId: string,
    requestingUserRole: RoleName,
    requestingUserTenantId?: string,
    semesterId?: string
  ) {
    const tp = await this.getTahunPelajaranById(tahunPelajaranId, requestingUserRole, requestingUserTenantId);
    if (!tp) {
      throw new Error('Tahun pelajaran not found');
    }

    const tenantId = tp.tenant_id;
    const semFilter = semesterId ? { semester_id: semesterId } : {};

    const [
      semesters,
      totalKelasAktif,
      siswaAkademikCount,
      walasAssignCount,
      strukturKurikulumCount,
      guruMapelCount,
      unitPengajaranCount,
      jadwalKbmCount,
      jadwalPiketCount,
      kalenderCount,
      raporSettingCount,
      nilaiSiswaCount,
      raporSiswaCount,
      sesiAbsensiCount,
      plenoSessionCount,
    ] = await Promise.all([
      prisma.semester.findMany({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id },
        select: { id: true, nama_semester: true, is_active: true },
        orderBy: { created_at: 'asc' },
      }),
      prisma.kelas.count({
        where: { tenant_id: tenantId, is_active: true },
      }),
      prisma.siswaAkademik.count({
        where: { tahun_pelajaran_id: tp.id, ...semFilter, siswa: { tenant_id: tenantId } },
      }),
      prisma.organizationalAssignment.count({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          ...(tp.is_active ? { is_active: true } : {}),
          Position: { code: { in: ['WALIKELAS', 'WALI_KELAS'] } },
        },
      }),
      prisma.strukturKurikulum.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id, ...semFilter },
      }),
      prisma.guruMapel.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id, ...semFilter },
      }),
      prisma.unitPengajaran.count({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          ...semFilter,
          ...(tp.is_active ? { is_active: true } : {}),
        },
      }),
      prisma.jadwalKBM.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id, ...semFilter },
      }),
      prisma.jadwalPiketGuru.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id, ...semFilter },
      }),
      prisma.kalenderAkademik.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id },
      }),
      prisma.raporSetting.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id, ...semFilter },
      }),
      prisma.nilaiSiswa.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id, ...semFilter },
      }),
      prisma.raporSiswa.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id, ...semFilter },
      }),
      prisma.sesiAbsensi.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id, ...semFilter },
      }),
      prisma.academicPlenoSession.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id, ...semFilter },
      }),
    ]);

    const plotingTotal = guruMapelCount + unitPengajaranCount;

    type ReflectionStatus = 'ADA' | 'SEBAGIAN' | 'TIDAK_ADA';
    const makeStatus = (count: number): ReflectionStatus => (count > 0 ? 'ADA' : 'TIDAK_ADA');

    const items: Array<{
      key: string;
      category: 'STRUKTUR' | 'KURIKULUM' | 'OPERASIONAL' | 'PENILAIAN';
      label: string;
      status: ReflectionStatus;
      count: number;
      detail: string;
      actionPath?: string;
    }> = [
      {
        key: 'semester',
        category: 'STRUKTUR',
        label: 'Data Semester (Ganjil/Genap)',
        status: makeStatus(semesters.length),
        count: semesters.length,
        detail:
          semesters.length > 0
            ? semesters.map((s) => `${s.nama_semester}${s.is_active ? ' (Aktif)' : ''}`).join(', ')
            : 'Belum ada semester terdaftar pada Tahun Pelajaran ini.',
        actionPath: '/dashboard?tab=admin&subtab=semester',
      },
      {
        key: 'wali_kelas',
        category: 'STRUKTUR',
        label: 'Pemetaan Wali Kelas',
        status:
          walasAssignCount === 0
            ? 'TIDAK_ADA'
            : totalKelasAktif > 0 && walasAssignCount < totalKelasAktif
            ? 'SEBAGIAN'
            : 'ADA',
        count: walasAssignCount,
        detail:
          walasAssignCount > 0
            ? `${walasAssignCount} rombel memiliki pemetaan Wali Kelas${!tp.is_active ? ' (arsip/nonaktif)' : ''}.`
            : 'Belum ada pemetaan Wali Kelas pada Tahun Pelajaran ini.',
        actionPath: '/dashboard?tab=kurikulum&subtab=wali_kelas',
      },
      {
        key: 'rapor_setting',
        category: 'STRUKTUR',
        label: 'Pengaturan Rapor & Kebijakan',
        status: makeStatus(raporSettingCount),
        count: raporSettingCount,
        detail:
          raporSettingCount > 0
            ? `${raporSettingCount} konfigurasi RaporSetting tersedia.`
            : 'Titimangsa & kebijakan rapor belum dikonfigurasi.',
        actionPath: '/dashboard?tab=kurikulum&subtab=titimangsa_rapor',
      },
      {
        key: 'struktur_kurikulum',
        category: 'KURIKULUM',
        label: 'Struktur Kurikulum',
        status: makeStatus(strukturKurikulumCount),
        count: strukturKurikulumCount,
        detail:
          strukturKurikulumCount > 0
            ? `${strukturKurikulumCount} baris pemetaan mata pelajaran per tingkat/jurusan.`
            : 'Struktur Kurikulum belum ada pada Tahun Pelajaran ini.',
        actionPath: '/dashboard?tab=kurikulum&subtab=struktur',
      },
      {
        key: 'ploting_guru',
        category: 'KURIKULUM',
        label: 'Ploting Guru Mapel / Unit Pengajaran',
        status: makeStatus(plotingTotal),
        count: plotingTotal,
        detail:
          plotingTotal > 0
            ? `${guruMapelCount} GuruMapel • ${unitPengajaranCount} Unit Pengajaran.`
            : 'Belum ada ploting guru pengampu mata pelajaran.',
        actionPath: '/dashboard?tab=kurikulum&subtab=guru_mapel',
      },
      {
        key: 'jadwal_kbm',
        category: 'KURIKULUM',
        label: 'Jadwal KBM Mingguan',
        status: makeStatus(jadwalKbmCount),
        count: jadwalKbmCount,
        detail:
          jadwalKbmCount > 0
            ? `${jadwalKbmCount} slot jadwal KBM tercatat.`
            : 'Jadwal KBM tidak ada (wajar jika data tahun lampau berasal dari backfill).',
        actionPath: '/dashboard?tab=kurikulum&subtab=jadwal',
      },
      {
        key: 'jadwal_piket',
        category: 'OPERASIONAL',
        label: 'Jadwal Piket Guru',
        status: makeStatus(jadwalPiketCount),
        count: jadwalPiketCount,
        detail:
          jadwalPiketCount > 0
            ? `${jadwalPiketCount} jadwal piket guru tercatat.`
            : 'Jadwal piket guru tidak ada.',
        actionPath: '/dashboard?tab=kurikulum&subtab=piket',
      },
      {
        key: 'kalender_akademik',
        category: 'OPERASIONAL',
        label: 'Kalender Akademik',
        status: makeStatus(kalenderCount),
        count: kalenderCount,
        detail:
          kalenderCount > 0
            ? `${kalenderCount} agenda kalender akademik tercatat.`
            : 'Belum ada agenda kalender akademik.',
        actionPath: '/dashboard?tab=kurikulum&subtab=kalender',
      },
      {
        key: 'sesi_absensi',
        category: 'OPERASIONAL',
        label: 'Sesi Presensi KBM',
        status: makeStatus(sesiAbsensiCount),
        count: sesiAbsensiCount,
        detail:
          sesiAbsensiCount > 0
            ? `${sesiAbsensiCount.toLocaleString('id-ID')} sesi presensi tercatat.`
            : 'Belum ada sesi presensi KBM.',
        actionPath: '/dashboard?tab=kurikulum&subtab=rekap_kbm',
      },
      {
        key: 'siswa_akademik',
        category: 'PENILAIAN',
        label: 'Snapshot Siswa per Semester (SiswaAkademik)',
        status: makeStatus(siswaAkademikCount),
        count: siswaAkademikCount,
        detail:
          siswaAkademikCount > 0
            ? `${siswaAkademikCount.toLocaleString('id-ID')} record rombel siswa tercatat.`
            : 'Snapshot rombel siswa belum terbentuk.',
        actionPath: '/dashboard?tab=admin&subtab=siswa',
      },
      {
        key: 'nilai_siswa',
        category: 'PENILAIAN',
        label: 'Data Nilai Siswa (NilaiSiswa)',
        status: makeStatus(nilaiSiswaCount),
        count: nilaiSiswaCount,
        detail:
          nilaiSiswaCount > 0
            ? `${nilaiSiswaCount.toLocaleString('id-ID')} record nilai mata pelajaran tersedia.`
            : 'Belum ada data nilai siswa.',
        actionPath: '/dashboard?tab=kurikulum&subtab=rapor',
      },
      {
        key: 'rapor_siswa',
        category: 'PENILAIAN',
        label: 'Rapor & Catatan Wali Kelas',
        status: makeStatus(raporSiswaCount),
        count: raporSiswaCount,
        detail:
          raporSiswaCount > 0
            ? `${raporSiswaCount.toLocaleString('id-ID')} record rapor siswa tersedia.`
            : 'Belum ada data rapor / catatan wali kelas.',
        actionPath: '/dashboard?tab=kurikulum&subtab=rapor',
      },
      {
        key: 'pleno_akademik',
        category: 'PENILAIAN',
        label: 'Sesi Pleno Kenaikan/Kelulusan',
        status: makeStatus(plenoSessionCount),
        count: plenoSessionCount,
        detail:
          plenoSessionCount > 0
            ? `${plenoSessionCount} sesi pleno tercatat.`
            : 'Belum ada sesi pleno akademik.',
        actionPath: '/dashboard?tab=kurikulum&subtab=pleno',
      },
    ];

    const availableCount = items.filter((i) => i.status === 'ADA' || i.status === 'SEBAGIAN').length;
    const missingCount = items.filter((i) => i.status === 'TIDAK_ADA').length;
    const isBackfillMode = nilaiSiswaCount > 0 && jadwalKbmCount === 0;

    return {
      tahun_pelajaran: {
        id: tp.id,
        tahun: tp.tahun,
        is_active: tp.is_active,
      },
      semester_id: semesterId || null,
      semesters,
      summary: {
        total_checks: items.length,
        available_count: availableCount,
        missing_count: missingCount,
        is_backfill_mode: isBackfillMode,
        headline: isBackfillMode
          ? 'Terdeteksi Data Backfill: Data nilai/rapor tersedia, namun operasional KBM (Jadwal KBM, Piket, Presensi) kosong.'
          : missingCount === 0
          ? 'Seluruh komponen data akademik pada Tahun Pelajaran ini sudah tersedia lengkap.'
          : `${availableCount} dari ${items.length} komponen data tersedia (${missingCount} belum ada).`,
      },
      items,
    };
  }
}

export const tahunPelajaranService = new TahunPelajaranService();
