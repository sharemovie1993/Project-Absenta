import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { anggotaKegiatanEskulService } from '../../attendance/anggota-kegiatan-eskul/anggota-kegiatan-eskul.service';

const ESKUL_GRADES_TTL = 60; // 1 menit
import { resolveUserEskulAccess } from '../../academic/jenis-kegiatan-master/utils/eskul-access.helper';
import type { SaveNilaiEskulDto } from './eskul.schema';
import { RaporFinalizationService } from './rapor-finalization.service';
import { clearDashboardActionHubCache } from '../../dashboard/services/sub/dashboard-action-hub.service';

export class EskulService {
  /**
   * Mengambil daftar opsi ekstrakurikuler aktif beserta deteksi hak akses pembina vs supervisi
   */
  static async getEskulOptions(tenantId: string, user: any) {
    const userRole = (user?.role || '').toUpperCase();
    const isSuperAdminOrAdmin = ['SUPERADMIN', 'ADMIN', 'KEPALA_SEKOLAH', 'WAKA_KURIKULUM', 'WAKA_KESISWAAN'].includes(userRole);

    // Ambil penugasan guru sebagai Pembina ESKUL maupun Pelatih Guru Internal (SSOT)
    const access = user?.id
      ? await resolveUserEskulAccess(tenantId, String(user.id))
      : { pembinaEskulIds: [], pelatihEskulIds: [], allEskulIds: [] };

    const pembinaSet = new Set(access.pembinaEskulIds);
    const pelatihSet = new Set(access.pelatihEskulIds);
    const assignedEskulIds = new Set(access.allEskulIds);

    const isSupervisor = isSuperAdminOrAdmin || user?.capabilities?.includes('academic.manage.academic') || user?.capabilities?.includes('kesiswaan.schedules.manage');

    // Ambil seluruh master kegiatan tipe ESKUL yang aktif
    const eskulList = await prisma.jenisKegiatanMaster.findMany({
      where: {
        tenant_id: tenantId,
        tipe: 'ESKUL',
        aktif: true,
      },
      include: {
        _count: {
          select: {
            AnggotaKegiatanEskul: true,
          },
        },
      },
      orderBy: {
        nama: 'asc',
      },
    });

    const eskulOptions = eskulList.map((e) => ({
      id: e.id,
      nama: e.nama,
      tipe: e.tipe,
      total_anggota: e._count?.AnggotaKegiatanEskul || 0,
      is_pembina: assignedEskulIds.has(e.id),
      is_pembina_resmi: pembinaSet.has(e.id),
      is_pelatih: pelatihSet.has(e.id),
    }));

    return {
      can_supervise: Boolean(isSupervisor),
      is_pembina: assignedEskulIds.size > 0,
      is_pelatih: pelatihSet.size > 0,
      assigned_eskul_ids: Array.from(assignedEskulIds),
      pelatih_eskul_ids: access.pelatihEskulIds,
      eskul_options: eskulOptions,
    };
  }

  /**
   * Mengambil seluruh anggota eskul terdaftar beserta nilai ekstrakurikuler semester terpilih
   */
  static async getMembersAndGrades(
    tenantId: string,
    params: {
      jenis_kegiatan_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
      kelas_id?: string;
    }
  ) {
    const cacheKey = `eskul:${tenantId}:grades:${params.jenis_kegiatan_id}:${params.tahun_pelajaran_id}:${params.semester_id}:${params.kelas_id || 'ALL'}`;
    try {
      const cached = await cacheService.get<any>(cacheKey);
      if (cached) return cached;
    } catch {
      // Lanjutkan ke query database
    }

    // 1. Pastikan sinkronisasi pilihan eskul dari biodata siswa berjalan
    await anggotaKegiatanEskulService.syncSiswaBiodataEskul(tenantId).catch(() => {});

    // 2. Ambil master eskul
    const eskulMaster = await prisma.jenisKegiatanMaster.findFirst({
      where: {
        id: params.jenis_kegiatan_id,
        tenant_id: tenantId,
      },
    });

    if (!eskulMaster) {
      throw new Error('Kegiatan ekstrakurikuler tidak ditemukan');
    }

    // 3. Ambil seluruh anggota terdaftar di eskul ini
    const memberRecords = await prisma.anggotaKegiatanEskul.findMany({
      where: {
        tenant_id: tenantId,
        jenis_kegiatan_id: params.jenis_kegiatan_id,
      },
      include: {
        SiswaAkademik: {
          include: {
            siswa: {
              select: {
                id: true,
                nis: true,
                nisn: true,
                nama_siswa: true,
                kelas_id: true,
              },
            },
            kelas: {
              select: {
                id: true,
                nama_kelas: true,
                tingkat: true,
              },
            },
          },
        },
      },
      orderBy: {
        SiswaAkademik: {
          siswa: {
            nama_siswa: 'asc',
          },
        },
      },
    });

    // Filter opsional per kelas jika diminta
    const filteredMembers = params.kelas_id
      ? memberRecords.filter((m) => m.SiswaAkademik?.kelas?.id === params.kelas_id || m.SiswaAkademik?.siswa?.kelas_id === params.kelas_id)
      : memberRecords;

    const studentIds = filteredMembers
      .map((m) => m.SiswaAkademik?.siswa?.id)
      .filter((id): id is string => !!id);

    // 4. Ambil nilai yang sudah tersimpan pada semester & TP ini
    const existingGrades = await prisma.nilaiEskul.findMany({
      where: {
        tenant_id: tenantId,
        jenis_kegiatan_id: params.jenis_kegiatan_id,
        tahun_pelajaran_id: params.tahun_pelajaran_id,
        semester_id: params.semester_id,
        siswa_id: { in: studentIds },
      },
      include: {
        SiswaAkademik: true,
      },
    });

    const gradeMap = new Map<string, { predikat: string; keterangan: string | null }>();
    existingGrades.forEach((g) => {
      gradeMap.set(g.siswa_id, {
        predikat: g.predikat,
        keterangan: g.keterangan,
      });
    });

    // 5. Susun hasil akhir matriks anggota & nilai
    const members = filteredMembers
      .map((m) => {
        const siswa = m.SiswaAkademik?.siswa;
        const kelas = m.SiswaAkademik?.kelas;
        if (!siswa) return null;

        const grade = gradeMap.get(siswa.id);
        return {
          siswa_id: siswa.id,
          nama_siswa: siswa.nama_siswa,
          nis: siswa.nis || '-',
          nisn: siswa.nisn || '-',
          kelas_id: kelas?.id || siswa.kelas_id || '-',
          kelas_nama: kelas?.nama_kelas || '—',
          tingkat: kelas?.tingkat || 10,
          predikat: grade?.predikat || null,
          keterangan: grade?.keterangan || null,
          is_saved: Boolean(grade),
        };
      })
      .filter((m): m is NonNullable<typeof m> => !!m);

    const result = {
      eskul: {
        id: eskulMaster.id,
        nama: eskulMaster.nama,
        tipe: eskulMaster.tipe,
      },
      total_anggota: members.length,
      members,
    };

    try {
      await cacheService.set(cacheKey, result, ESKUL_GRADES_TTL);
    } catch {
      // Abaikan kegagalan penulisan cache
    }
    return result;
  }

  /**
   * Menyimpan / memperbarui matriks nilai ekstrakurikuler secara atomik
   */
  static async saveMatrix(tenantId: string, payload: SaveNilaiEskulDto, currentUser?: any) {
    const { jenis_kegiatan_id, tahun_pelajaran_id, semester_id, grades } = payload;

    // Verifikasi keberadaan master kegiatan
    const eskul = await prisma.jenisKegiatanMaster.findFirst({
      where: { id: jenis_kegiatan_id, tenant_id: tenantId },
    });

    if (!eskul) {
      throw new Error('Kegiatan ekstrakurikuler tidak valid');
    }

    await RaporFinalizationService.assertModuleNotLockedForEdit(tenantId, {
      module_key: 'ESKUL',
      scope_key: jenis_kegiatan_id,
      tahun_pelajaran_id,
      semester_id,
    });

    if (currentUser) {
      const role = String(currentUser.roleName || currentUser.role?.name || currentUser.role || '').toUpperCase();
      const orgPositions: string[] = Array.isArray(currentUser.organizationalScope?.positions)
        ? currentUser.organizationalScope.positions.map((p: any) => String(p?.code || p || '').toUpperCase())
        : [];
      const isSupervisor =
        ['SUPERADMIN', 'ADMIN', 'KEPALA_SEKOLAH', 'KESISWAAN', 'KURIKULUM', 'WAKA_KURIKULUM', 'WAKA_KESISWAAN'].includes(role) ||
        orgPositions.includes('KESISWAAN') ||
        orgPositions.includes('KURIKULUM') ||
        currentUser.capabilities?.includes('academic.manage.academic') ||
        currentUser.capabilities?.includes('kesiswaan.schedules.manage');

      if (!isSupervisor) {
        const userId = String(currentUser.id || currentUser.userId || '');
        const access = await resolveUserEskulAccess(tenantId, userId);
        if (!access.allEskulIds.includes(jenis_kegiatan_id)) {
          const err: any = new Error('Akses ditolak: Anda hanya dapat mengisi nilai pada ekstrakurikuler yang Anda bina atau latih.');
          err.statusCode = 403;
          throw err;
        }
      }
    }

    // Resolusi / upsert SiswaAkademik untuk seluruh siswa dalam payload
    const uniqueSiswaIds = [...new Set(grades.map((g) => g.siswa_id))];
    const saMap = new Map<string, string>();

    const existingSas = await prisma.siswaAkademik.findMany({
      where: {
        siswa_id: { in: uniqueSiswaIds },
        tahun_pelajaran_id,
        semester_id,
      },
      select: { id: true, siswa_id: true },
    });
    existingSas.forEach((sa) => saMap.set(sa.siswa_id, sa.id));

    const missingSiswaIds = uniqueSiswaIds.filter((id) => !saMap.has(id));
    if (missingSiswaIds.length > 0) {
      const students = await prisma.siswa.findMany({
        where: { id: { in: missingSiswaIds }, tenant_id: tenantId, kelas_id: { not: null } },
        select: { id: true, kelas_id: true },
      });
      for (const s of students) {
        if (s.kelas_id) {
          const createdSa = await prisma.siswaAkademik.upsert({
            where: {
              siswa_id_tahun_pelajaran_id_semester_id: {
                siswa_id: s.id,
                tahun_pelajaran_id,
                semester_id,
              },
            },
            create: {
              siswa_id: s.id,
              kelas_id: s.kelas_id,
              tahun_pelajaran_id,
              semester_id,
              status: 'AKTIF',
            },
            update: {},
            select: { id: true },
          });
          saMap.set(s.id, createdSa.id);
        }
      }
    }

    // Transaksi atomik upsert seluruh baris nilai
    await prisma.$transaction(
      grades.map((item) => {
        const saId = item.siswa_akademik_id || saMap.get(item.siswa_id) || null;
        return prisma.nilaiEskul.upsert({
          where: {
            unique_nilai_eskul_semester: {
              tenant_id: tenantId,
              siswa_id: item.siswa_id,
              jenis_kegiatan_id,
              tahun_pelajaran_id,
              semester_id,
            },
          },
          update: {
            predikat: item.predikat,
            keterangan: item.keterangan || null,
            ...(saId ? { siswa_akademik_id: saId } : {}),
            updated_at: new Date(),
          },
          create: {
            tenant_id: tenantId,
            siswa_id: item.siswa_id,
            siswa_akademik_id: saId,
            jenis_kegiatan_id,
            tahun_pelajaran_id,
            semester_id,
            predikat: item.predikat,
            keterangan: item.keterangan || null,
          },
        });
      })
    );

    try {
      await cacheService.deletePattern(`eskul:${tenantId}:*`);
    } catch {
      // Abaikan kegagalan invalidasi cache
    }
    clearDashboardActionHubCache(tenantId);

    return {
      success: true,
      saved_count: grades.length,
      jenis_kegiatan_nama: eskul.nama,
    };
  }

  /**
   * Membantu Wali Kelas memantau kelengkapan nilai eskul untuk siswa di rombel binaannya
   */
  static async getWaliKelasOverview(
    tenantId: string,
    params: {
      kelas_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
    }
  ) {
    const students = await prisma.siswa.findMany({
      where: {
        tenant_id: tenantId,
        kelas_id: params.kelas_id,
        status: 'AKTIF',
      },
      select: {
        id: true,
        nama_siswa: true,
        nis: true,
        nisn: true,
        ekskul_1: true,
        ekskul_2: true,
      },
      orderBy: { nama_siswa: 'asc' },
    });

    const studentIds = students.map((s) => s.id);

    // Ambil penugasan anggota eskul
    const eskulMemberships = await prisma.anggotaKegiatanEskul.findMany({
      where: {
        tenant_id: tenantId,
        SiswaAkademik: {
          siswa_id: { in: studentIds },
        },
      },
      include: {
        JenisKegiatanMaster: { select: { id: true, nama: true } },
        SiswaAkademik: { select: { siswa_id: true } },
      },
    });

    // Ambil nilai eskul yang sudah tersimpan
    const savedGrades = await prisma.nilaiEskul.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: params.tahun_pelajaran_id,
        semester_id: params.semester_id,
        siswa_id: { in: studentIds },
      },
      include: {
        JenisKegiatanMaster: { select: { id: true, nama: true } },
        SiswaAkademik: true,
      },
    });

    const overview = students.map((s) => {
      const studentMemberships = eskulMemberships.filter((m) => m.SiswaAkademik?.siswa_id === s.id);
      const studentGrades = savedGrades.filter((g) => g.siswa_id === s.id);

      // Gabungkan nama eskul dari membership atau biodata
      const eskulNames = new Set<string>();
      studentMemberships.forEach((m) => eskulNames.add(m.JenisKegiatanMaster.nama));
      if (s.ekskul_1) eskulNames.add(s.ekskul_1);
      if (s.ekskul_2) eskulNames.add(s.ekskul_2);

      const items = Array.from(eskulNames).map((eName) => {
        const foundGrade = studentGrades.find(
          (g) => g.JenisKegiatanMaster.nama.toLowerCase() === eName.toLowerCase()
        );
        return {
          nama_eskul: eName,
          predikat: foundGrade?.predikat || '-',
          keterangan: foundGrade?.keterangan || '-',
          is_graded: Boolean(foundGrade),
        };
      });

      return {
        siswa_id: s.id,
        nama_siswa: s.nama_siswa,
        nis: s.nis,
        nisn: s.nisn,
        total_eskul: items.length,
        eskul_items: items,
        all_graded: items.length > 0 && items.every((i) => i.is_graded),
      };
    });

    return {
      kelas_id: params.kelas_id,
      total_siswa: students.length,
      overview,
    };
  }
}
