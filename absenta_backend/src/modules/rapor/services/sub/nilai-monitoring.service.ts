// @ts-nocheck
import { prisma } from '@/utils/prisma';
import { appLogger } from '@/utils/app-logger';
import { cacheService } from '@/utils/cache.service';
import { CACHE_TTL } from '@/constants/cache-keys';
import { getTenantTimezone, getTenantNowParts } from '@/utils/timezone.utils';
import {
  resolveEffectiveExcludedKelasSet,
  resolveExcludedPklNonKbmKelas,
} from '@/modules/attendance/helpers/kbm-operational-period.helper';
import {
  evaluateStudentNilaiRecord,
  resolveTaskStatus,
  resolveTeacherOverallStatus,
} from './nilai-progress-ssot.helper';

export class NilaiMonitoringService {
  /**
   * Monitoring Progres Nilai Seluruh Guru di Sekolah (Untuk Kurikulum & Admin)
   */
  static async getSchoolWideTeacherProgress(
    tenantId: string,
    params: { tahun_pelajaran_id?: string; semester_id?: string; exclude_non_kbm?: boolean }
  ) {
    const excludeSuffix = params.exclude_non_kbm ? ':excl-nonkbm-v2' : '';
    const cacheKey = `rapor:${tenantId}:progress:school:ssot-v3:${params.tahun_pelajaran_id || 'active'}:${params.semester_id || 'active'}${excludeSuffix}`;

    return await cacheService.getOrSet(
      cacheKey,
      async () => {
        const tp = params.tahun_pelajaran_id
          ? await prisma.tahunPelajaran.findFirst({ where: { id: params.tahun_pelajaran_id, tenant_id: tenantId } })
          : await prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true } });

    const sem = params.semester_id
      ? await prisma.semester.findFirst({ where: { id: params.semester_id, tenant_id: tenantId } })
      : await prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true } });

    if (!tp || !sem) {
      return {
        meta: {
          tahun_pelajaran: null,
          semester: null,
          total_guru: 0,
          guru_completed: 0,
          guru_partial: 0,
          guru_empty: 0,
          total_tasks: 0,
          completed_tasks: 0,
          percentage: 0,
        },
        teachers: [],
      };
    }

    // 1. Ambil seluruh Guru
    const teachers = await prisma.guru.findMany({
      where: { tenant_id: tenantId },
      select: {
        id: true,
        nama_guru: true,
        nip: true,
        no_hp: true,
        foto: true,
      },
      orderBy: { nama_guru: 'asc' },
    });


    // 2. Ambil seluruh Jadwal KBM pada TP & Semester ini (+ filter eksklusi PKL/Non-KBM bila diminta)
    let excludedPklNonKbm = {
      excludeAll: false,
      excludedKelasIds: new Set<string>(),
      pklOnlyKelasIds: new Set<string>(),
      activePeriodNames: [] as string[],
    };
    if (params.exclude_non_kbm) {
      const tenantTz = await getTenantTimezone(tenantId);
      const todayLocal = getTenantNowParts(tenantTz).dateStr;
      excludedPklNonKbm = await resolveExcludedPklNonKbmKelas(tenantId, todayLocal);
    }

    let schedules = await prisma.jadwalKBM.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
      },
      include: {
        Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
        Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
        UnitPengajaran: { select: { guru_id: true, is_active: true } },
      },
    });

    if (schedules.length === 0) {
      schedules = await prisma.jadwalKBM.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
        },
        include: {
          Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
          Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
          UnitPengajaran: { select: { guru_id: true, is_active: true } },
        },
      });
    }

    const activeUnits = await prisma.unitPengajaran.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
        is_active: true,
      },
      include: {
        Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
        Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
      },
    });

    const scheduledKelasIds = new Set<string>();
    schedules.forEach((s) => {
      if (s.kelas_id) scheduledKelasIds.add(s.kelas_id);
    });
    activeUnits.forEach((u) => {
      if (u.kelas_id) scheduledKelasIds.add(u.kelas_id);
    });
    const effectiveExcludedKelasIds = params.exclude_non_kbm
      ? resolveEffectiveExcludedKelasSet(scheduledKelasIds, excludedPklNonKbm)
      : new Set<string>();

    // 3. Petakan task unik per guru (guru_id, guru_pelaksana_id, UnitPengajaran.guru_id) -> Map key kelas_id + mapel_id
    const teacherTaskMap = new Map<
      string,
      Map<
        string,
        {
          kelas_id: string;
          nama_kelas: string;
          tingkat: number;
          mapel_id: string;
          nama_mapel: string;
          kode_mapel: string | null;
        }
      >
    >();
    const allClassIds = new Set<string>();
    const allMapelIds = new Set<string>();
    const classTingkatMap = new Map<string, number>();
    const excludedClassIdsHit = new Set<string>();

    const registerTaskForTeacher = (
      gId: string | null | undefined,
      kelas: { id: string; nama_kelas: string; tingkat: number },
      mapel: { id: string; nama_mapel: string; kode_mapel: string | null }
    ) => {
      if (!gId) return;
      if (params.exclude_non_kbm && effectiveExcludedKelasIds.has(kelas.id)) {
        excludedClassIdsHit.add(kelas.id);
        return;
      }
      allClassIds.add(kelas.id);
      allMapelIds.add(mapel.id);
      classTingkatMap.set(kelas.id, kelas.tingkat || 10);

      if (!teacherTaskMap.has(gId)) {
        teacherTaskMap.set(gId, new Map());
      }
      const gTasks = teacherTaskMap.get(gId)!;
      const key = `${kelas.id}_${mapel.id}`;
      if (!gTasks.has(key)) {
        gTasks.set(key, {
          kelas_id: kelas.id,
          nama_kelas: kelas.nama_kelas,
          tingkat: kelas.tingkat || 10,
          mapel_id: mapel.id,
          nama_mapel: mapel.nama_mapel,
          kode_mapel: mapel.kode_mapel,
        });
      }
    };

    schedules.forEach((s) => {
      if (s.kelas_id && s.mapel_id && s.Kelas && s.Mapel) {
        registerTaskForTeacher(s.guru_id, s.Kelas, s.Mapel);
        registerTaskForTeacher(s.guru_pelaksana_id, s.Kelas, s.Mapel);
        if (s.UnitPengajaran?.is_active && s.UnitPengajaran.guru_id) {
          registerTaskForTeacher(s.UnitPengajaran.guru_id, s.Kelas, s.Mapel);
        }
      }
    });

    activeUnits.forEach((u) => {
      if (u.guru_id && u.kelas_id && u.mapel_id && u.Kelas && u.Mapel) {
        registerTaskForTeacher(u.guru_id, u.Kelas, u.Mapel);
      }
    });

    // 4. Hitung jumlah siswa per kelas
    const classIdList = Array.from(allClassIds);
    const mapelIdList = Array.from(allMapelIds);
    const students = await prisma.siswa.findMany({
      where: {
        tenant_id: tenantId,
        kelas_id: { in: classIdList },
        status: { in: ['AKTIF', 'ACTIVE', 'Aktif', 'active'] },
      },
      select: { id: true, kelas_id: true },
    });

    const studentClassMap = new Map<string, string>();
    const studentsPerClass = new Map<string, number>();
    students.forEach((s) => {
      if (s.kelas_id) {
        studentClassMap.set(s.id, s.kelas_id);
        studentsPerClass.set(s.kelas_id, (studentsPerClass.get(s.kelas_id) || 0) + 1);
      }
    });

    // 5. Ambil nilai siswa + KKMP pada TP & Semester ini (paralel, SSOT dengan getTeacherProgress)
    const [existingNilai, kkmpList, kkmGlobalCfg] = await Promise.all([
      prisma.nilaiSiswa.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
          siswa_id: { in: students.map((s) => s.id) },
        },
        select: {
          siswa_id: true,
          mapel_id: true,
          nilai: true,
          nilai_rapor_final: true,
          sumatif_1: true,
          sumatif_2: true,
          sumatif_3: true,
          sumatif_4: true,
          nilai_akhir_sumatif: true,
        },
      }),
      prisma.kkmp.findMany({
        where: { tenant_id: tenantId, mapel_id: { in: mapelIdList } },
        select: { mapel_id: true, tingkat: true, kkm_nilai: true },
      }),
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: 'RAPOR_KKM' },
        select: { value: true },
      }),
    ]);

    const defaultKkm = Number(kkmGlobalCfg?.value) || 70;
    const kkmpMap = new Map<string, number>();
    kkmpList.forEach((k) => {
      kkmpMap.set(`${k.mapel_id}_${k.tingkat}`, Number(k.kkm_nilai) || defaultKkm);
    });

    // O(N) pre-aggregation per kelas_id + mapel_id (@@unique([siswa_id, mapel_id, tahun_pelajaran_id, semester_id]) menjamin 1 record per siswa)
    const completeCountMap = new Map<string, number>();
    const partialCountMap = new Map<string, number>();
    const remedialCountMap = new Map<string, number>();
    existingNilai.forEach((n) => {
      const kId = studentClassMap.get(n.siswa_id);
      if (!kId || !n.mapel_id || !n.siswa_id) return;

      const tingkat = classTingkatMap.get(kId) || 10;
      const kkm = kkmpMap.get(`${n.mapel_id}_${tingkat}`) ?? defaultKkm;
      const evalResult = evaluateStudentNilaiRecord(n, kkm);

      const kmKey = `${kId}_${n.mapel_id}`;
      if (evalResult.isComplete) {
        completeCountMap.set(kmKey, (completeCountMap.get(kmKey) || 0) + 1);
      }
      if (evalResult.isAnyFilled) {
        partialCountMap.set(kmKey, (partialCountMap.get(kmKey) || 0) + 1);
        if (evalResult.hasRedScore) {
          remedialCountMap.set(kmKey, (remedialCountMap.get(kmKey) || 0) + 1);
        }
      }
    });

    // 6. Agregasi per Guru
    let schoolTotalTasks = 0;
    let schoolCompletedTasks = 0;
    let schoolRemedialTasks = 0;
    let schoolGuruCompleted = 0;
    let schoolGuruRemedial = 0;
    let schoolGuruPartial = 0;
    let schoolGuruEmpty = 0;
    let schoolTotalSiswa = 0;
    let schoolFilledSiswa = 0;

    const teacherProgressList = teachers
      .map((guru) => {
        const taskMap = teacherTaskMap.get(guru.id);
        const tasks = taskMap ? Array.from(taskMap.values()) : [];

        let completed = 0;
        let remedial = 0;
        let partial = 0;
        let empty = 0;
        let teacherRemedialSiswa = 0;

        const detailedTasks = tasks.map((t) => {
          const totalSiswa = studentsPerClass.get(t.kelas_id) || 0;
          const kkm = kkmpMap.get(`${t.mapel_id}_${t.tingkat}`) ?? defaultKkm;
          const kmKey = `${t.kelas_id}_${t.mapel_id}`;
          const filledCount = completeCountMap.get(kmKey) || 0;
          const anyFilledCount = partialCountMap.get(kmKey) || 0;
          const remedialCount = remedialCountMap.get(kmKey) || 0;

          const status = resolveTaskStatus({
            completeStudents: filledCount,
            totalStudents: totalSiswa,
            anyFilledStudents: anyFilledCount,
            remedialStudents: remedialCount,
          });
          if (status === 'needs_remedial') remedial++;
          else if (status === 'completed') completed++;
          else if (status === 'partial') partial++;
          else empty++;

          teacherRemedialSiswa += remedialCount;

          return {
            ...t,
            total_siswa: totalSiswa,
            siswa_terisi: filledCount,
            siswa_remedial: remedialCount,
            kkm,
            status,
          };
        });

        let teacherTotalSiswa = 0;
        let teacherFilledSiswa = 0;
        detailedTasks.forEach((t) => {
          teacherTotalSiswa += t.total_siswa;
          teacherFilledSiswa += t.siswa_terisi;
        });

        const totalTasks = tasks.length;
        // Persentase riil: rasio siswa terisi terhadap total seluruh siswa yang diampu
        const percentage = teacherTotalSiswa > 0 
          ? Number(((teacherFilledSiswa / teacherTotalSiswa) * 100).toFixed(1)) 
          : 0;

        const guruStatus = resolveTeacherOverallStatus({
          totalTasks,
          completed,
          remedial,
          partial,
        });
        if (totalTasks > 0) {
          if (guruStatus === 'completed') schoolGuruCompleted++;
          else if (guruStatus === 'needs_remedial') schoolGuruRemedial++;
          else if (guruStatus === 'partial') schoolGuruPartial++;
          else schoolGuruEmpty++;

          schoolTotalTasks += totalTasks;
          schoolCompletedTasks += completed;
          schoolRemedialTasks += remedial;
          schoolTotalSiswa += teacherTotalSiswa;
          schoolFilledSiswa += teacherFilledSiswa;
        }

        return {
          guru_id: guru.id,
          nama_guru: guru.nama_guru,
          nip: guru.nip || '-',
          no_telepon: guru.no_hp || null,
          foto: guru.foto || null,

          total_tugas: totalTasks,
          tuntas_tugas: completed,
          remedial_tugas: remedial,
          partial_tugas: partial,
          empty_tugas: empty,
          total_siswa: teacherTotalSiswa,
          siswa_terisi: teacherFilledSiswa,
          total_siswa_remedial: teacherRemedialSiswa,
          percentage,
          status: guruStatus,
          tasks: detailedTasks,
        };
      })
      .filter((g) => g.total_tugas > 0); // Hanya guru yang memiliki jadwal mengajar

    const schoolPercentage =
      schoolTotalSiswa > 0 ? Number(((schoolFilledSiswa / schoolTotalSiswa) * 100).toFixed(1)) : 0;

    appLogger.info(
      { tenantId, totalGuru: teacherProgressList.length, schoolPercentage, schoolFilledSiswa, schoolTotalSiswa },
      'School-wide teacher progress evaluated'
    );

        return {
          meta: {
            tahun_pelajaran: { id: tp.id, tahun: tp.tahun },
            semester: { id: sem.id, nama_semester: sem.nama_semester },
            total_guru: teacherProgressList.length,
            guru_completed: schoolGuruCompleted,
            guru_remedial: schoolGuruRemedial,
            guru_partial: schoolGuruPartial,
            guru_empty: schoolGuruEmpty,
            total_tasks: schoolTotalTasks,
            completed_tasks: schoolCompletedTasks,
            remedial_tasks: schoolRemedialTasks,
            total_siswa: schoolTotalSiswa,
            siswa_terisi: schoolFilledSiswa,
            percentage: schoolPercentage,
            excluded_pkl_non_kbm_kelas_count: excludedClassIdsHit.size,
            excluded_period_names: excludedPklNonKbm.activePeriodNames,
          },
          teachers: teacherProgressList,
        };
      },
      CACHE_TTL.DYNAMIC
    );
  }

  /**
   * Monitoring Kelengkapan Mapel per Rombel / Kelas (Untuk Wali Kelas)
   */
  static async getClassSubjectProgress(
    tenantId: string,
    kelasId: string,
    params: { tahun_pelajaran_id?: string; semester_id?: string }
  ) {
    const cacheKey = `rapor:${tenantId}:progress:kelas:v3-jadwal-ssot:${kelasId}:${params.tahun_pelajaran_id || 'active'}:${params.semester_id || 'active'}`;

    return await cacheService.getOrSet(
      cacheKey,
      async () => {
        const tp = params.tahun_pelajaran_id
          ? await prisma.tahunPelajaran.findFirst({ where: { id: params.tahun_pelajaran_id, tenant_id: tenantId } })
          : (await prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true } }))
            || (await prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId }, orderBy: { created_at: 'desc' } }));

        const sem = params.semester_id
          ? await prisma.semester.findFirst({ where: { id: params.semester_id, tenant_id: tenantId } })
          : (await prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true } }))
            || (tp ? await prisma.semester.findFirst({ where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id } }) : null)
            || (await prisma.semester.findFirst({ where: { tenant_id: tenantId } }));

    const kelas = await prisma.kelas.findFirst({
      where: { id: kelasId, tenant_id: tenantId },
      include: {
        Jurusan: { select: { id: true, nama: true, kode: true } },
      },
    });

    if (!kelas || !tp || !sem) {
      return {
        kelas: null,
        total_siswa: 0,
        total_mapel: 0,
        mapel_completed: 0,
        mapel_partial: 0,
        mapel_empty: 0,
        percentage: 0,
        subjects: [],
      };
    }

    // Ambil wali kelas dari OrganizationalAssignment (terisolasi ketat per tahun pelajaran & kelas, mendukung lintas TP aktif/arsip)
    const waliAssignment = await prisma.organizationalAssignment.findFirst({
      where: {
        tenant_id: tenantId,
        kelas_id: kelasId,
        tahun_pelajaran_id: tp.id,
        Position: { OR: [{ code: 'WALIKELAS' }, { name: { contains: 'Wali', mode: 'insensitive' } }] },
      },
      orderBy: [{ is_active: 'desc' }, { updated_at: 'desc' }],
      include: {
        User: {
          select: {
            full_name: true,
            Guru: { select: { id: true, nama_guru: true, nip: true } },
          },
        },
      },
    });

    const cleanWalasNip = waliAssignment?.User?.Guru?.nip
      ? String(waliAssignment.User.Guru.nip)
          .trim()
          .replace(/^(?:(?:nip|nuptk)\.?\s*:?\s*)+/i, '')
          .replace(/\D/g, '')
      : '';

    const waliKelasInfo = waliAssignment?.User?.Guru
      ? { nama_guru: waliAssignment.User.Guru.nama_guru, nip: cleanWalasNip }
      : waliAssignment?.User
      ? { nama_guru: waliAssignment.User.full_name, nip: '' }
      : null;

    // 1. Ambil daftar siswa untuk kelas, tahun pelajaran, dan semester ini.
    // Utamakan data riwayat akademik resmi (RaporSiswa / SiswaAkademik) sambil menyaring siswa keluar/pindah/DO/non-aktif
    // (tetap mempertahankan NAIK & LULUS agar arsip tahun ajaran lampau tetap akurat).
    const EXIT_STATUSES = ['PINDAH', 'KELUAR', 'DO', 'DROPOUT', 'MENGUNDURKAN_DIRI', 'NONAKTIF'];
    const historicalRapor = await prisma.raporSiswa.findMany({
      where: {
        tenant_id: tenantId,
        kelas_id: kelasId,
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
        Siswa: { status: { notIn: EXIT_STATUSES } },
        OR: [
          { siswa_akademik_id: null },
          { SiswaAkademik: { status: { not: 'PINDAH' } } },
        ],
      },
      select: { siswa_id: true },
    });

    let studentIds: string[] = [];
    if (historicalRapor.length > 0) {
      studentIds = Array.from(new Set(historicalRapor.map((r) => r.siswa_id)));
    } else {
      const historicalAkademik = await prisma.siswaAkademik.findMany({
        where: {
          kelas_id: kelasId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
          status: { not: 'PINDAH' },
          siswa: { tenant_id: tenantId, status: { notIn: EXIT_STATUSES } },
        },
        select: { siswa_id: true },
      });
      if (historicalAkademik.length > 0) {
        studentIds = Array.from(new Set(historicalAkademik.map((a) => a.siswa_id)));
      } else {
        // Fallback untuk tahun ajaran aktif berjalan jika belum dibuat lembar rapor
        const currentStudents = await prisma.siswa.findMany({
          where: {
            tenant_id: tenantId,
            kelas_id: kelasId,
            status: { in: ['AKTIF', 'ACTIVE', 'Aktif', 'active'] },
          },
          select: { id: true },
        });
        studentIds = currentStudents.map((s) => s.id);
      }
    }
    const totalSiswa = studentIds.length;

    // 2. Ambil seluruh mapel yang dijadwalkan di kelas ini via JadwalKBM
    let schedules = await prisma.jadwalKBM.findMany({
      where: {
        tenant_id: tenantId,
        kelas_id: kelasId,
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
      },
      include: {
        Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
        Guru: { select: { id: true, nama_guru: true, nip: true, no_hp: true } },
      },
    });

    // Fallback JadwalKBM jika semester_id belum terikat spesifik (namun tetap dalam TP yang sama)
    if (schedules.length === 0) {
      schedules = await prisma.jadwalKBM.findMany({
        where: {
          tenant_id: tenantId,
          kelas_id: kelasId,
          tahun_pelajaran_id: tp.id,
        },
        include: {
          Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
          Guru: { select: { id: true, nama_guru: true, nip: true, no_hp: true } },
        },
      });
    }

    // 3. Ambil daftar mapel resmi dari Struktur Kurikulum sebagai Single Source of Truth (mutlak berbasis mapel_id, tanpa parsing nama)
    const [kurikulumList, existingGradesMapels, plottedMapels, allJurusans] = await Promise.all([
      prisma.strukturKurikulum.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          tingkat: kelas.tingkat,
          OR: [{ semester_id: sem.id }, { semester_id: null }],
          ...(kelas.jurusan_id
            ? {
                AND: [
                  {
                    OR: [{ jurusan_id: null }, { jurusan_id: kelas.jurusan_id }],
                  },
                ],
              }
            : { jurusan_id: null }),
        },
        include: {
          Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true, kelompok_mapel: true } },
        },
        orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }],
      }),
      studentIds.length > 0
        ? prisma.nilaiSiswa.findMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: tp.id,
              semester_id: sem.id,
              siswa_id: { in: studentIds },
            },
            select: {
              mapel_id: true,
              Mapel: {
                select: { id: true, nama_mapel: true, kode_mapel: true },
              },
            },
            distinct: ['mapel_id'],
          })
        : Promise.resolve([]),
      prisma.guruMapel?.findMany
        ? prisma.guruMapel
            .findMany({
              where: {
                tenant_id: tenantId,
                kelas_id: kelasId,
                tahun_pelajaran_id: tp.id,
                OR: [{ semester_id: sem.id }, { semester_id: null }],
              },
              select: { mapel_id: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      prisma.jurusan?.findMany
        ? prisma.jurusan
            .findMany({
              where: { tenant_id: tenantId },
              select: { id: true, kode: true, singkatan: true, nama: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const mapelTaskMap = new Map<
      string,
      {
        mapel_id: string;
        nama_mapel: string;
        kode_mapel: string | null;
        guru_id: string | null;
        nama_guru: string | null;
        nip_guru: string | null;
        no_telepon_guru: string | null;
      }
    >();

    const scheduledMapelIds = new Set<string>(
      schedules.map((s) => s.mapel_id).filter((id): id is string => Boolean(id))
    );
    const gradedMapelIds = new Set<string>(
      existingGradesMapels.map((g) => g.mapel_id).filter((id): id is string => Boolean(id))
    );
    const plottedMapelIds = new Set<string>(
      (plottedMapels || []).map((p: any) => p.mapel_id).filter((id): id is string => Boolean(id))
    );
    const deactivatedMapelIds = new Set<string>();
    const rejectedForeignJurusanMapelIds = new Set<string>();

    const hasClassScheduleOrGrades =
      scheduledMapelIds.size > 0 || gradedMapelIds.size > 0 || plottedMapelIds.size > 0;

    // Token jurusan lain untuk mencegah mapel kejuruan spesifik jurusan lain (mis. DDPK TOI) bocor ke kelas jurusan berbeda (mis. X TE 5 / TAV)
    const ownJurusanTokens = new Set<string>(
      [
        (kelas as any).Jurusan?.kode,
        (kelas as any).Jurusan?.singkatan,
        ...String(kelas.nama_kelas || '').split(/[\s\-()]+/),
      ]
        .map((t) => String(t || '').trim().toUpperCase())
        .filter((t) => t.length >= 2)
    );
    const foreignJurusanCodes = (allJurusans || [])
      .filter((j: any) => j.id !== kelas.jurusan_id)
      .flatMap((j: any) => [j.kode, j.singkatan])
      .map((c: any) => String(c || '').trim().toUpperCase())
      .filter((c: string) => c.length >= 2 && !ownJurusanTokens.has(c));
    const hasForeignJurusanCode = (labelUpper: string) =>
      foreignJurusanCodes.some((code) =>
        new RegExp(`\\b${code.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}\\b`).test(labelUpper)
      );

    if (kurikulumList.length > 0) {
      // Resolusi 2-pass mutlak berbasis mapel_id: spesifik jurusan > global, spesifik semester > tahunan, is_active=false disembunyikan
      const byMapelId = new Map<string, typeof kurikulumList>();
      kurikulumList.forEach((k) => {
        if (!k.mapel_id || !k.Mapel) return;
        const arr = byMapelId.get(k.mapel_id) || [];
        arr.push(k);
        byMapelId.set(k.mapel_id, arr);
      });

      byMapelId.forEach((rows, mapelId) => {
        const jurusanSpecific = kelas.jurusan_id
          ? rows.filter((r) => r.jurusan_id === kelas.jurusan_id)
          : [];
        const pool = jurusanSpecific.length > 0 ? jurusanSpecific : rows.filter((r) => !r.jurusan_id);
        if (pool.length === 0) {
          rejectedForeignJurusanMapelIds.add(mapelId);
          return;
        }

        const semSpecific = pool.filter((r) => r.semester_id === sem.id);
        const chosenList = semSpecific.length > 0 ? semSpecific : pool;
        const chosen = chosenList[0];

        const isDeactivated = chosenList.some((r) => (r as any).is_active === false);
        if (isDeactivated) {
          deactivatedMapelIds.add(mapelId);
          return;
        }

        // Jika kelas sudah memiliki JadwalKBM / GuruMapel / NilaiSiswa, hanya mapel yang benar-benar ada di kelas ini (by mapel_id) yang masuk,
        // agar mapel jurusan lain yang nyasar di StrukturKurikulum (mis. DDPK TOI di kelas X TE 5 / TAV) tidak ikut terjaring.
        if (
          hasClassScheduleOrGrades &&
          !scheduledMapelIds.has(mapelId) &&
          !gradedMapelIds.has(mapelId) &&
          !plottedMapelIds.has(mapelId)
        ) {
          return;
        }

        // Guard lintas jurusan saat fallback StrukturKurikulum (kelas belum punya jadwal sama sekali)
        const kelompokUpper = String(chosen.kelompok || (chosen.Mapel as any)?.kelompok_mapel || '').toUpperCase();
        const mapelLabelUpper = `${chosen.Mapel?.nama_mapel || ''} ${chosen.Mapel?.kode_mapel || ''}`.toUpperCase();
        const isVocational =
          kelompokUpper.includes('KEJURUAN') ||
          kelompokUpper.includes('KONSENTRASI') ||
          kelompokUpper.includes('DASAR PROGRAM') ||
          kelompokUpper.includes('PRODUKTIF') ||
          kelompokUpper.includes('VOKASI') ||
          kelompokUpper === 'C2' ||
          kelompokUpper === 'C3' ||
          /\b(DDPK|KK)\b/.test(mapelLabelUpper);
        if (kelas.jurusan_id && !chosen.jurusan_id && isVocational) {
          return;
        }
        if (
          !scheduledMapelIds.has(mapelId) &&
          !gradedMapelIds.has(mapelId) &&
          !plottedMapelIds.has(mapelId) &&
          hasForeignJurusanCode(mapelLabelUpper)
        ) {
          return;
        }

        if (chosen.Mapel && !mapelTaskMap.has(mapelId)) {
          mapelTaskMap.set(mapelId, {
            mapel_id: mapelId,
            nama_mapel: chosen.Mapel.nama_mapel,
            kode_mapel: chosen.Mapel.kode_mapel,
            guru_id: null,
            nama_guru: null,
            nip_guru: null,
            no_telepon_guru: null,
          });
        }
      });

      // Tautkan guru pengampu dari JadwalKBM mutlak berdasarkan mapel_id (dan tambahkan bila mapel kelas terjadwal belum ada di StrukturKurikulum)
      schedules.forEach((s) => {
        if (!s.mapel_id || !s.Mapel || deactivatedMapelIds.has(s.mapel_id)) return;
        const existing = mapelTaskMap.get(s.mapel_id);
        if (existing) {
          if (!existing.guru_id && s.Guru) {
            existing.guru_id = s.Guru.id;
            existing.nama_guru = s.Guru.nama_guru;
            existing.nip_guru = s.Guru.nip;
            existing.no_telepon_guru = s.Guru.no_hp;
          }
        } else {
          mapelTaskMap.set(s.mapel_id, {
            mapel_id: s.mapel_id,
            nama_mapel: s.Mapel.nama_mapel,
            kode_mapel: s.Mapel.kode_mapel,
            guru_id: s.Guru?.id || null,
            nama_guru: s.Guru?.nama_guru || null,
            nip_guru: s.Guru?.nip || null,
            no_telepon_guru: s.Guru?.no_hp || null,
          });
        }
      });
    } else if (schedules.length > 0) {
      // Fallback darurat jika sekolah belum mengisi Struktur Kurikulum sama sekali tapi ada JadwalKBM
      schedules.forEach((s) => {
        if (s.mapel_id && s.Mapel) {
          if (!mapelTaskMap.has(s.mapel_id)) {
            mapelTaskMap.set(s.mapel_id, {
              mapel_id: s.mapel_id,
              nama_mapel: s.Mapel.nama_mapel,
              kode_mapel: s.Mapel.kode_mapel,
              guru_id: s.Guru?.id || null,
              nama_guru: s.Guru?.nama_guru || null,
              nip_guru: s.Guru?.nip || null,
              no_telepon_guru: s.Guru?.no_hp || null,
            });
          }
        }
      });
    }

    // Pastikan mapel yang sudah punya NilaiSiswa nyata di kelas ini tetap tercatat berdasarkan mapel_id (kecuali dinonaktifkan
    // atau berasal dari nilai pindahan siswa lintas jurusan yang tidak punya JadwalKBM / GuruMapel di kelas ini)
    existingGradesMapels.forEach((eg) => {
      if (eg.mapel_id && eg.Mapel && !deactivatedMapelIds.has(eg.mapel_id) && !mapelTaskMap.has(eg.mapel_id)) {
        const isUnscheduledAndUnplotted =
          !scheduledMapelIds.has(eg.mapel_id) && !plottedMapelIds.has(eg.mapel_id);
        const egLabelUpper = `${eg.Mapel.nama_mapel || ''} ${eg.Mapel.kode_mapel || ''}`.toUpperCase();
        if (
          isUnscheduledAndUnplotted &&
          (rejectedForeignJurusanMapelIds.has(eg.mapel_id) || hasForeignJurusanCode(egLabelUpper))
        ) {
          return;
        }
        mapelTaskMap.set(eg.mapel_id, {
          mapel_id: eg.mapel_id,
          nama_mapel: eg.Mapel.nama_mapel,
          kode_mapel: eg.Mapel.kode_mapel,
          guru_id: null,
          nama_guru: null,
          nip_guru: null,
          no_telepon_guru: null,
        });
      }
    });

    // Prioritaskan PIC Guru Dapodik jika sudah ditandai di Ploting Guru / Unit Pengajaran
    const mapelIdsForDapodik = Array.from(mapelTaskMap.keys());
    if (mapelIdsForDapodik.length > 0) {
      const [dapodikUnits, dapodikGmRows] = await Promise.all([
        prisma.unitPengajaran?.findMany
          ? prisma.unitPengajaran
              .findMany({
                where: {
                  tenant_id: tenantId,
                  mapel_id: { in: mapelIdsForDapodik },
                  is_active: true,
                  is_dapodik: true,
                  OR: [{ kelas_id: kelasId }, { kelas_id: null }],
                },
                include: { Guru: { select: { id: true, nama_guru: true, nip: true, no_hp: true } } },
              })
              .catch(() => [])
          : Promise.resolve([]),
        prisma.guruMapel?.findMany
          ? prisma.guruMapel
              .findMany({
                where: {
                  tenant_id: tenantId,
                  mapel_id: { in: mapelIdsForDapodik },
                  is_dapodik: true,
                  OR: [{ kelas_id: kelasId }, { kelas_id: null }],
                },
                include: { Guru: { select: { id: true, nama_guru: true, nip: true, no_hp: true } } },
              })
              .catch(() => [])
          : Promise.resolve([]),
      ]);

      dapodikGmRows.forEach((gm) => {
        const entry = mapelTaskMap.get(gm.mapel_id);
        if (entry && gm.Guru) {
          entry.guru_id = gm.Guru.id;
          entry.nama_guru = gm.Guru.nama_guru;
          entry.nip_guru = gm.Guru.nip;
          entry.no_telepon_guru = gm.Guru.no_hp;
        }
      });

      dapodikUnits.forEach((u) => {
        const entry = mapelTaskMap.get(u.mapel_id);
        if (entry && u.Guru) {
          entry.guru_id = u.Guru.id;
          entry.nama_guru = u.Guru.nama_guru;
          entry.nip_guru = u.Guru.nip;
          entry.no_telepon_guru = u.Guru.no_hp;
        }
      });
    }

    const uniqueMapels = Array.from(mapelTaskMap.values());

    // 4. Hitung keterisian nilai per mapel di kelas ini
    let completedCount = 0;
    let partialCount = 0;
    let emptyCount = 0;

    const subjectList = await Promise.all(
      uniqueMapels.map(async (m) => {
        const grades = await prisma.nilaiSiswa.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tp.id,
            semester_id: sem.id,
            mapel_id: m.mapel_id,
            siswa_id: { in: studentIds },
          },
          select: {
            siswa_id: true,
            nilai: true,
            sumatif_1: true,
            sumatif_2: true,
            sumatif_3: true,
            sumatif_4: true,
            nilai_akhir_sumatif: true,
          },
        });

        const completeSiswaIds = new Set<string>();
        const anyFilledSiswaIds = new Set<string>();
        grades.forEach((g) => {
          const hasHarian =
            [g.sumatif_1, g.sumatif_2, g.sumatif_3, g.sumatif_4].some(
              (v) => v !== null && v !== undefined && !isNaN(Number(v))
            );
          const hasAkhir =
            g.nilai_akhir_sumatif !== null &&
            g.nilai_akhir_sumatif !== undefined &&
            !isNaN(Number(g.nilai_akhir_sumatif));
          if (hasHarian && hasAkhir) {
            completeSiswaIds.add(g.siswa_id);
          }
          if (hasHarian || hasAkhir || (g.nilai !== null && g.nilai !== undefined && g.nilai > 0)) {
            anyFilledSiswaIds.add(g.siswa_id);
          }
        });

        const filledCount = completeSiswaIds.size;
        const anyFilledCount = anyFilledSiswaIds.size;
        let status: 'completed' | 'partial' | 'empty' = 'empty';

        if (filledCount >= totalSiswa && totalSiswa > 0) {
          status = 'completed';
          completedCount++;
        } else if (anyFilledCount > 0) {
          status = 'partial';
          partialCount++;
        } else {
          emptyCount++;
        }

        return {
          ...m,
          total_siswa: totalSiswa,
          siswa_terisi: filledCount,
          status,
        };
      })
    );

    const totalMapel = subjectList.length;
    const percentage = totalMapel > 0 ? Number(((completedCount / totalMapel) * 100).toFixed(1)) : 0;

        return {
          kelas: {
            id: kelas.id,
            nama_kelas: kelas.nama_kelas,
            tingkat: kelas.tingkat,
            jurusan: kelas.Jurusan?.nama || null,
            wali_kelas: waliKelasInfo,
          },
          tahun_pelajaran: { id: tp.id, tahun: tp.tahun },
          semester: { id: sem.id, nama_semester: sem.nama_semester },
          total_siswa: totalSiswa,
          total_mapel: totalMapel,
          mapel_completed: completedCount,
          mapel_partial: partialCount,
          mapel_empty: emptyCount,
          percentage,
          subjects: subjectList.sort((a, b) => a.nama_mapel.localeCompare(b.nama_mapel)),
        };
      },
      CACHE_TTL.DYNAMIC
    );
  }

  /**
   * SSOT Kesiapan Fase Nilai & Rapor terscope ke Konteks Akademik Aktif (TP & Semester Aktif)
   * Menggabungkan progres keterisian nilai sumatif guru, kesiapan biodata siswa, dan catatan wali kelas.
   */
  static async getAcademicScopedRaporReadiness(tenantId: string) {
    const [tp, sem] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun: true },
      }),
      prisma.semester.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, nama_semester: true },
      }),
    ]);

    if (!tp || !sem) {
      return {
        academicContext: 'Belum Ada Periode Aktif',
        totalSiswaAkademik: 0,
        biodataLengkapCount: 0,
        biodataSiapPct: 0,
        totalGuruMapel: 0,
        guruCompleted: 0,
        guruPartial: 0,
        guruEmpty: 0,
        totalTasks: 0,
        completedTasks: 0,
        totalSiswaNilaiTarget: 0,
        siswaNilaiTerisi: 0,
        nilaiSumatifPct: 0,
        catatanWalasCount: 0,
        catatanWalasPct: 0,
      };
    }

    const [teacherProgress, siswaAkademikList, raporCatatanCount] = await Promise.all([
      this.getSchoolWideTeacherProgress(tenantId, {
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
      }),
      prisma.siswa.findMany({
        where: {
          tenant_id: tenantId,
          status: 'AKTIF',
          SiswaAkademik: {
            some: {
              tahun_pelajaran_id: tp.id,
              semester_id: sem.id,
              status: 'AKTIF',
            },
          },
        },
        select: {
          id: true,
          nisn: true,
          tempat_lahir: true,
          tanggal_lahir: true,
          alamat: true,
          nama_ibu: true,
          nama_ayah: true,
        },
      }),
      prisma.raporSiswa.count({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
          catatan_wali: { not: null },
        },
      }),
    ]);

    const totalSiswaAkademik = siswaAkademikList.length;
    let biodataLengkapCount = 0;
    for (const s of siswaAkademikList) {
      if (s.nisn && s.tempat_lahir && s.tanggal_lahir && s.alamat && (s.nama_ibu || s.nama_ayah)) {
        biodataLengkapCount++;
      }
    }

    const biodataSiapPct =
      totalSiswaAkademik > 0 ? Math.round((biodataLengkapCount / totalSiswaAkademik) * 100) : 0;
    const catatanWalasPct =
      totalSiswaAkademik > 0 ? Math.round((raporCatatanCount / totalSiswaAkademik) * 100) : 0;

    const meta = (teacherProgress as any)?.meta || {};
    const nilaiSumatifPct = Math.round(Number(meta.percentage || 0));

    return {
      academicContext: `${tp.tahun} (${sem.nama_semester})`,
      totalSiswaAkademik,
      biodataLengkapCount,
      biodataSiapPct,
      totalGuruMapel: Number(meta.total_guru || 0),
      guruCompleted: Number(meta.guru_completed || 0),
      guruPartial: Number(meta.guru_partial || 0),
      guruEmpty: Number(meta.guru_empty || 0),
      totalTasks: Number(meta.total_tasks || 0),
      completedTasks: Number(meta.completed_tasks || 0),
      totalSiswaNilaiTarget: Number(meta.total_siswa || 0),
      siswaNilaiTerisi: Number(meta.siswa_terisi || 0),
      nilaiSumatifPct,
      catatanWalasCount: raporCatatanCount,
      catatanWalasPct,
    };
  }
}
