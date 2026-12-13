import { prisma } from '@/utils/prisma';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import {
  rolloverKurikulumAndPlotting,
  rolloverOrganizationalAssignments,
} from '@/modules/academic/shared/academic-rollover.helper';

export type TransitionCheckStatus = 'PASS' | 'WARNING' | 'BLOCKER';
export type TransitionMode = 'IN_YEAR' | 'CROSS_YEAR';

export interface TransitionCheckItem {
  key: string;
  title: string;
  status: TransitionCheckStatus;
  summary: string;
  count?: number;
  autoFixable?: boolean;
  actionPath?: string;
}

export interface SemesterTransitionPrecheckResult {
  mode: TransitionMode;
  source: {
    tahunPelajaran: { id: string; tahun: string } | null;
    semester: { id: string; nama_semester: string } | null;
  };
  target: {
    tahunPelajaran: { id: string; tahun: string; is_active: boolean } | null;
    semester: { id: string; nama_semester: string; is_active: boolean } | null;
    semesterName: 'Ganjil' | 'Genap';
    semesterExists: boolean;
    yearAlreadyActive: boolean;
  };
  availableTargetYears: Array<{ id: string; tahun: string; is_active: boolean }>;
  metrics: {
    openSesiCount: number;
    activeCbtCount: number;
    scheduledMapelCount: number;
    gradedMapelCount: number;
    nilaiCount: number;
    raporCatatanCount: number;
    sourceActiveStudents: number;
    targetStudentsCount: number;
    pendingUpgradeStudents: number;
    sourceJadwalCount: number;
    targetJadwalCount: number;
    finalizedPlenoCount: number;
  };
  rolloverPreview: {
    guruMapelCount: number;
    piketCount: number;
    kegiatanCount: number;
    hasRaporSetting: boolean;
    strukturKurikulumCount: number;
    bkPlotingCount: number;
  };
  counts: {
    pass: number;
    warning: number;
    blocker: number;
    total: number;
  };
  canProceed: boolean;
  defaults: {
    copySiswaAkademik: boolean;
    copyJadwalKbm: boolean;
    closeOpenSesi: boolean;
  };
  checks: TransitionCheckItem[];
}

export interface ExecuteSemesterTransitionInput {
  target_tahun_pelajaran_id?: string;
  copy_siswa_akademik?: boolean;
  copy_jadwal_kbm?: boolean;
  close_open_sesi?: boolean;
  allow_warnings?: boolean;
}

export interface ExecuteSemesterTransitionResult {
  mode: TransitionMode;
  activatedYear: { id: string; tahun: string };
  activatedSemester: { id: string; nama_semester: string };
  createdNewSemester: boolean;
  carriedOverStudents: number;
  upgradedStudents: number;
  clonedGuruMapelCount: number;
  clonedUnitCount: number;
  clonedJadwalCount: number;
  closedSesiCount: number;
}

function isGanjilName(name?: string | null): boolean {
  const s = String(name || '').trim().toLowerCase();
  return s === 'ganjil' || s === '1' || s === 'semester ganjil';
}

function normalizeTargetCandidates(name: 'Ganjil' | 'Genap'): string[] {
  return name === 'Genap'
    ? ['Genap', 'genap', '2', 'Semester Genap', 'Genap / 2']
    : ['Ganjil', 'ganjil', '1', 'Semester Ganjil', 'Ganjil / 1'];
}

export class SemesterTransitionService {
  /**
   * Menjalankan audit kesiapan (7-point pre-check) sebelum perpindahan semester / tahun pelajaran.
   */
  async getPrecheck(
    tenantId: string,
    requestedTargetTpId?: string
  ): Promise<SemesterTransitionPrecheckResult> {
    const [activeYear, activeSemester, allYears] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun: true, is_active: true },
      }),
      prisma.semester.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, nama_semester: true, tahun_pelajaran_id: true, is_active: true },
      }),
      prisma.tahunPelajaran.findMany({
        where: { tenant_id: tenantId },
        orderBy: { tahun: 'desc' },
        select: { id: true, tahun: true, is_active: true },
      }),
    ]);

    const effectiveSourceYear =
      activeYear ||
      (activeSemester
        ? allYears.find((y) => y.id === activeSemester.tahun_pelajaran_id) || null
        : null);

    const mode: TransitionMode =
      !activeSemester || isGanjilName(activeSemester.nama_semester)
        ? 'IN_YEAR'
        : 'CROSS_YEAR';

    const targetSemesterName: 'Ganjil' | 'Genap' = mode === 'IN_YEAR' ? 'Genap' : 'Ganjil';

    const availableTargetYears = allYears
      .filter((y) => {
        if (!effectiveSourceYear) return true;
        if (mode === 'CROSS_YEAR') return y.id !== effectiveSourceYear.id && y.tahun > effectiveSourceYear.tahun;
        return y.id !== effectiveSourceYear.id;
      })
      .sort((a, b) => a.tahun.localeCompare(b.tahun));

    let targetYear: { id: string; tahun: string; is_active: boolean } | null = null;
    if (mode === 'IN_YEAR') {
      targetYear = effectiveSourceYear;
    } else if (requestedTargetTpId) {
      targetYear = availableTargetYears.find((y) => y.id === requestedTargetTpId) || null;
    } else {
      // Ambil tahun ajaran baru terdekat (> tahun aktif)
      targetYear = availableTargetYears[0] || null;
    }

    const targetSemester = targetYear
      ? await prisma.semester.findFirst({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: targetYear.id,
            nama_semester: { in: normalizeTargetCandidates(targetSemesterName) },
          },
          select: { id: true, nama_semester: true, is_active: true },
        })
      : null;

    const sourceTpId = effectiveSourceYear?.id;
    const sourceSemId = activeSemester?.id;

    // Jalankan kueri audit kesiapan secara paralel
    const [
      openSesiCount,
      activeCbtCount,
      sourceAkademikCount,
      masterActiveStudentCount,
      sourceJadwalCount,
      scheduledJadwalMapels,
      scheduledKurikulumMapels,
      gradedMapels,
      nilaiCount,
      raporCatatanCount,
      finalizedPlenoCount,
      targetStudentsCount,
      pendingUpgradeStudents,
      targetJadwalCount,
    ] = await Promise.all([
      sourceTpId && sourceSemId
        ? prisma.sesiAbsensi.count({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTpId,
              semester_id: sourceSemId,
              status: 'BERLANGSUNG',
            },
          })
        : Promise.resolve(0),
      sourceTpId && sourceSemId
        ? prisma.cbtJadwalUjian.count({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTpId,
              semester_id: sourceSemId,
              status: { in: ['ACTIVE', 'PAUSED'] },
            },
          })
        : Promise.resolve(0),
      sourceTpId && sourceSemId
        ? prisma.siswaAkademik.count({
            where: {
              tahun_pelajaran_id: sourceTpId,
              semester_id: sourceSemId,
              status: 'AKTIF',
              kelas: { tenant_id: tenantId },
            },
          })
        : Promise.resolve(0),
      prisma.siswa.count({
        where: {
          tenant_id: tenantId,
          status: 'AKTIF',
          kelas_id: { not: null },
        },
      }),
      sourceTpId && sourceSemId
        ? prisma.jadwalKBM.count({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTpId,
              semester_id: sourceSemId,
            },
          })
        : Promise.resolve(0),
      sourceTpId && sourceSemId
        ? prisma.jadwalKBM.findMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTpId,
              semester_id: sourceSemId,
              mapel_id: { not: null },
            },
            select: { mapel_id: true },
            distinct: ['mapel_id'],
          })
        : Promise.resolve([]),
      sourceTpId
        ? prisma.strukturKurikulum.findMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTpId,
              is_active: true,
              ...(sourceSemId
                ? { OR: [{ semester_id: sourceSemId }, { semester_id: null }] }
                : {}),
            },
            select: { mapel_id: true },
            distinct: ['mapel_id'],
          })
        : Promise.resolve([]),
      sourceTpId && sourceSemId
        ? prisma.nilaiSiswa.findMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTpId,
              semester_id: sourceSemId,
            },
            select: { mapel_id: true },
            distinct: ['mapel_id'],
          })
        : Promise.resolve([]),
      sourceTpId && sourceSemId
        ? prisma.nilaiSiswa.count({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTpId,
              semester_id: sourceSemId,
            },
          })
        : Promise.resolve(0),
      sourceTpId && sourceSemId
        ? prisma.raporSiswa.count({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTpId,
              semester_id: sourceSemId,
            },
          })
        : Promise.resolve(0),
      mode === 'CROSS_YEAR' && sourceTpId && sourceSemId
        ? prisma.academicPlenoSession.count({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTpId,
              semester_id: sourceSemId,
              status: 'FINALIZED',
            },
          })
        : Promise.resolve(0),
      targetYear && targetSemester
        ? prisma.siswaAkademik.count({
            where: {
              tahun_pelajaran_id: targetYear.id,
              semester_id: targetSemester.id,
              status: { in: ['AKTIF', 'NAIK', 'TINGGAL'] },
              kelas: { tenant_id: tenantId },
            },
          })
        : Promise.resolve(0),
      targetYear && targetSemester
        ? prisma.siswaAkademik.count({
            where: {
              tahun_pelajaran_id: targetYear.id,
              semester_id: targetSemester.id,
              status: { in: ['NAIK', 'TINGGAL'] },
              kelas: { tenant_id: tenantId },
            },
          })
        : Promise.resolve(0),
      targetYear && targetSemester
        ? prisma.jadwalKBM.count({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: targetYear.id,
              semester_id: targetSemester.id,
            },
          })
        : Promise.resolve(0),
    ]);

    const sourceActiveStudents = sourceAkademikCount > 0 ? sourceAkademikCount : masterActiveStudentCount;
    const scheduledMapelSet = new Set(
      (scheduledJadwalMapels.length > 0 ? scheduledJadwalMapels : scheduledKurikulumMapels)
        .map((r) => r.mapel_id)
        .filter(Boolean)
    );
    const scheduledMapelCount = scheduledMapelSet.size;
    const gradedMapelCount = gradedMapels.length;

    const checks: TransitionCheckItem[] = [];

    // 1. Validasi Periode Aktif & Target (BLOCKER jika invalid)
    if (!effectiveSourceYear || !activeSemester) {
      checks.push({
        key: 'target_period',
        title: 'Periode Aktif & Target',
        status: 'BLOCKER',
        summary: 'Tahun pelajaran atau semester aktif saat ini belum ditetapkan di sistem.',
      });
    } else if (!targetYear) {
      checks.push({
        key: 'target_period',
        title: 'Tahun Pelajaran Tujuan',
        status: 'BLOCKER',
        summary:
          'Belum ada Tahun Pelajaran baru untuk transisi lintas tahun. Buat terlebih dahulu di menu Tahun Pelajaran.',
        actionPath: '/academic/tahun-pelajaran',
      });
    } else {
      checks.push({
        key: 'target_period',
        title: 'Periode Target Valid',
        status: 'PASS',
        summary: targetSemester
          ? `Semester ${targetSemester.nama_semester} (${targetYear.tahun}) sudah terdaftar dan siap diaktifkan.`
          : `Semester ${targetSemesterName} (${targetYear.tahun}) belum ada dan akan dibuat otomatis saat transisi.`,
      });
    }

    // 2. Sesi Presensi KBM/Kegiatan yang masih BERLANGSUNG
    checks.push({
      key: 'open_sesi_absensi',
      title: 'Sesi Presensi Masih Berlangsung',
      status: openSesiCount > 0 ? 'WARNING' : 'PASS',
      summary:
        openSesiCount > 0
          ? `Masih ada ${openSesiCount} sesi presensi berstatus BERLANGSUNG pada semester ini.`
          : 'Tidak ada sesi presensi yang tertinggal terbuka.',
      count: openSesiCount,
      autoFixable: openSesiCount > 0,
      actionPath: '/attendance/ops?tab=sesi',
    });

    // 3. Sesi Ujian CBT Aktif / Dijeda
    checks.push({
      key: 'active_cbt_sessions',
      title: 'Sesi Ujian CBT Aktif',
      status: activeCbtCount > 0 ? 'WARNING' : 'PASS',
      summary:
        activeCbtCount > 0
          ? `Masih ada ${activeCbtCount} jadwal ujian CBT berstatus ACTIVE/PAUSED pada semester ini.`
          : 'Seluruh sesi ujian CBT pada semester berjalan sudah selesai / diarsipkan.',
      count: activeCbtCount,
      actionPath: '/cbt/sesi',
    });

    // 4. Kelengkapan Nilai & Rapor Semester Berjalan
    const isGradeIncomplete =
      (scheduledMapelCount > 0 && gradedMapelCount < scheduledMapelCount) ||
      (scheduledMapelCount === 0 && nilaiCount === 0);

    checks.push({
      key: 'rapor_grade_completeness',
      title: 'Kelengkapan Nilai & Catatan Rapor',
      status: isGradeIncomplete ? 'WARNING' : 'PASS',
      summary:
        scheduledMapelCount > 0
          ? `Nilai masuk dari ${gradedMapelCount}/${scheduledMapelCount} mapel (${nilaiCount} baris nilai, ${raporCatatanCount} catatan rapor).`
          : nilaiCount > 0
          ? `Tercatat ${nilaiCount} baris nilai siswa dan ${raporCatatanCount} catatan rapor.`
          : 'Belum ada nilai siswa yang tercatat pada semester berjalan.',
      count: gradedMapelCount,
      actionPath: '/rapor/cetak',
    });

    // 5. Kesiapan Data Siswa di Semester Tujuan
    if (mode === 'IN_YEAR') {
      const targetHasStudents = targetStudentsCount > 0;
      checks.push({
        key: 'target_students_readiness',
        title: 'Penempatan Siswa Semester Genap',
        status: targetHasStudents ? 'PASS' : 'WARNING',
        summary: targetHasStudents
          ? `${targetStudentsCount} siswa sudah terdaftar di Semester Genap ${targetYear?.tahun || ''}.`
          : sourceActiveStudents > 0
          ? `Belum ada snapshot siswa di Semester Genap. Aktifkan opsi penyalinan otomatis untuk ${sourceActiveStudents} siswa aktif.`
          : 'Belum ada siswa aktif yang ditemukan pada semester berjalan.',
        count: targetHasStudents ? targetStudentsCount : sourceActiveStudents,
        autoFixable: !targetHasStudents && sourceActiveStudents > 0,
      });
    } else {
      const hasPromotedStudents = targetStudentsCount > 0;
      checks.push({
        key: 'target_students_readiness',
        title: 'Penempatan Siswa Tahun Baru',
        status: hasPromotedStudents ? 'PASS' : 'WARNING',
        summary: hasPromotedStudents
          ? `${targetStudentsCount} siswa siap diaktifkan di ${targetYear?.tahun || 'tahun baru'}${
              pendingUpgradeStudents > 0 ? ` (${pendingUpgradeStudents} berstatus NAIK/TINGGAL akan menjadi AKTIF)` : ''
            }.`
          : 'Belum ada siswa hasil kenaikan kelas/PPDB di tahun ajaran tujuan. Pastikan mutasi/transisi kelas sudah dijalankan.',
        count: targetStudentsCount,
        actionPath: '/academic/transition',
      });
    }

    // 6. Status Sidang Pleno Kenaikan / Kelulusan (Khusus Transisi Lintas Tahun)
    if (mode === 'CROSS_YEAR') {
      checks.push({
        key: 'pleno_status',
        title: 'Finalisasi Sidang Pleno Kenaikan/Kelulusan',
        status: finalizedPlenoCount > 0 ? 'PASS' : 'WARNING',
        summary:
          finalizedPlenoCount > 0
            ? `${finalizedPlenoCount} sesi sidang pleno sudah berstatus FINALIZED pada periode ini.`
            : 'Belum ada sesi Sidang Pleno yang difinalisasi untuk periode berjalan.',
        count: finalizedPlenoCount,
        actionPath: '/academic/pleno',
      });
    }

    // 7. Kesiapan Jadwal KBM Semester Tujuan
    checks.push({
      key: 'target_jadwal_kbm',
      title: 'Kesiapan Jadwal KBM Tujuan',
      status: targetJadwalCount > 0 ? 'PASS' : 'WARNING',
      summary:
        targetJadwalCount > 0
          ? `Sudah tersedia ${targetJadwalCount} slot Jadwal KBM pada periode tujuan.`
          : mode === 'IN_YEAR' && sourceJadwalCount > 0
          ? `Jadwal Semester Genap masih kosong. Anda dapat menyalin ${sourceJadwalCount} slot Jadwal KBM dari Semester Ganjil.`
          : 'Belum ada slot Jadwal KBM di periode tujuan.',
      count: targetJadwalCount > 0 ? targetJadwalCount : sourceJadwalCount,
      autoFixable: mode === 'IN_YEAR' && targetJadwalCount === 0 && sourceJadwalCount > 0,
      actionPath: '/kurikulum/jadwal',
    });

    const passCount = checks.filter((c) => c.status === 'PASS').length;
    const warningCount = checks.filter((c) => c.status === 'WARNING').length;
    const blockerCount = checks.filter((c) => c.status === 'BLOCKER').length;

    const [
      guruMapelCount,
      piketCount,
      kegiatanCount,
      raporSettingCount,
      strukturKurikulumCount,
      bkPlotingCount,
    ] = sourceTpId && sourceSemId
      ? await Promise.all([
          prisma.guruMapel.count({
            where: { tenant_id: tenantId, tahun_pelajaran_id: sourceTpId, semester_id: sourceSemId },
          }),
          prisma.jadwalPiketGuru.count({
            where: { tenant_id: tenantId, tahun_pelajaran_id: sourceTpId, semester_id: sourceSemId },
          }),
          prisma.jadwalKegiatan.count({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTpId,
              aktif: true,
              ...(mode === 'CROSS_YEAR'
                ? { OR: [{ semester_id: sourceSemId }, { semester_id: null }] }
                : { semester_id: sourceSemId }),
            },
          }),
          prisma.raporSetting.count({
            where: { tenant_id: tenantId, tahun_pelajaran_id: sourceTpId, semester_id: sourceSemId },
          }),
          mode === 'CROSS_YEAR'
            ? prisma.strukturKurikulum.count({
                where: {
                  tenant_id: tenantId,
                  tahun_pelajaran_id: sourceTpId,
                  is_active: true,
                },
              })
            : Promise.resolve(0),
          mode === 'CROSS_YEAR'
            ? prisma.bkPlotingKelas.count({
                where: { tenant_id: tenantId, tahun_pelajaran_id: sourceTpId },
              })
            : Promise.resolve(0),
        ])
      : [0, 0, 0, 0, 0, 0];

    return {
      mode,
      source: {
        tahunPelajaran: effectiveSourceYear
          ? { id: effectiveSourceYear.id, tahun: effectiveSourceYear.tahun }
          : null,
        semester: activeSemester
          ? { id: activeSemester.id, nama_semester: activeSemester.nama_semester }
          : null,
      },
      target: {
        tahunPelajaran: targetYear,
        semester: targetSemester,
        semesterName: targetSemesterName,
        semesterExists: Boolean(targetSemester),
        yearAlreadyActive: Boolean(targetYear?.is_active),
      },
      availableTargetYears,
      metrics: {
        openSesiCount,
        activeCbtCount,
        scheduledMapelCount,
        gradedMapelCount,
        nilaiCount,
        raporCatatanCount,
        sourceActiveStudents,
        targetStudentsCount,
        pendingUpgradeStudents,
        sourceJadwalCount,
        targetJadwalCount,
        finalizedPlenoCount,
      },
      rolloverPreview: {
        guruMapelCount,
        piketCount,
        kegiatanCount,
        hasRaporSetting: raporSettingCount > 0,
        strukturKurikulumCount,
        bkPlotingCount,
      },
      counts: {
        pass: passCount,
        warning: warningCount,
        blocker: blockerCount,
        total: checks.length,
      },
      canProceed: blockerCount === 0,
      defaults: {
        copySiswaAkademik: mode === 'IN_YEAR' && targetStudentsCount === 0 && sourceActiveStudents > 0,
        copyJadwalKbm: false,
        closeOpenSesi: openSesiCount > 0,
      },
      checks,
    };
  }

  /**
   * Mengeksekusi transisi semester secara atomik dalam satu transaksi database:
   * - Tutup sesi presensi terbuka (opsional)
   * - Buat semester tujuan jika belum ada
   * - Carry-over SiswaAkademik ke Genap (untuk IN_YEAR)
   * - Salin JadwalKBM ke Genap (opsional)
   * - Aktifkan TahunPelajaran & Semester tujuan
   * - Ubah status NAIK/TINGGAL -> AKTIF & sinkronkan pointer Siswa
   */
  async executeTransition(
    tenantId: string,
    input: ExecuteSemesterTransitionInput
  ): Promise<ExecuteSemesterTransitionResult> {
    const precheck = await this.getPrecheck(tenantId, input.target_tahun_pelajaran_id);

    if (precheck.counts.blocker > 0 || !precheck.target.tahunPelajaran) {
      const firstBlocker = precheck.checks.find((c) => c.status === 'BLOCKER');
      throw new Error(firstBlocker?.summary || 'Transisi diblokir: periode aktif atau target belum valid.');
    }

    if (precheck.counts.warning > 0 && !input.allow_warnings) {
      throw new Error(
        'Masih terdapat peringatan kesiapan. Harap centang konfirmasi tinjauan peringatan sebelum melanjutkan transisi.'
      );
    }

    const targetTp = precheck.target.tahunPelajaran;
    const sourceTp = precheck.source.tahunPelajaran;
    const sourceSem = precheck.source.semester;
    const shouldCloseOpenSesi = input.close_open_sesi ?? true;
    const shouldCopyStudents = precheck.mode === 'IN_YEAR' && (input.copy_siswa_akademik ?? true);
    const shouldCopyJadwal = precheck.mode === 'IN_YEAR' && Boolean(input.copy_jadwal_kbm);

    const txResult = await prisma.$transaction(
      async (tx) => {
        let closedSesiCount = 0;
        let createdNewSemester = false;
        let carriedOverStudents = 0;
        let clonedGuruMapelCount = 0;
        let clonedUnitCount = 0;
        let clonedJadwalCount = 0;
        const unitIdMap = new Map<string, string>();

        // 1. Tutup sesi presensi yang masih menggantung BERLANGSUNG di semester lama
        if (shouldCloseOpenSesi && sourceTp && sourceSem) {
          const closed = await tx.sesiAbsensi.updateMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: sourceTp.id,
              semester_id: sourceSem.id,
              status: 'BERLANGSUNG',
            },
            data: {
              status: 'SELESAI',
              is_auto_closed: true,
              waktu_selesai: new Date(),
            },
          });
          closedSesiCount = closed.count;
        }

        // 2. Pastikan semester tujuan ada (buat baru jika belum terdaftar)
        let targetSem = await tx.semester.findFirst({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: targetTp.id,
            nama_semester: { in: normalizeTargetCandidates(precheck.target.semesterName) },
          },
          select: { id: true, nama_semester: true },
        });

        if (!targetSem) {
          targetSem = await tx.semester.create({
            data: {
              tenant_id: tenantId,
              tahun_pelajaran_id: targetTp.id,
              nama_semester: precheck.target.semesterName,
              is_active: false,
            },
            select: { id: true, nama_semester: true },
          });
          createdNewSemester = true;
        }

        // 3. Carry-over penempatan SiswaAkademik untuk transisi Ganjil -> Genap
        if (shouldCopyStudents && sourceTp && sourceSem) {
          const sourceRoster = await tx.siswaAkademik.findMany({
            where: {
              tahun_pelajaran_id: sourceTp.id,
              semester_id: sourceSem.id,
              status: 'AKTIF',
              kelas: { tenant_id: tenantId },
            },
            select: { siswa_id: true, kelas_id: true },
          });

          let rosterToCopy = sourceRoster;
          if (rosterToCopy.length === 0) {
            const fallbackMaster = await tx.siswa.findMany({
              where: {
                tenant_id: tenantId,
                status: 'AKTIF',
                kelas_id: { not: null },
              },
              select: { id: true, kelas_id: true },
            });
            rosterToCopy = fallbackMaster
              .filter((s): s is { id: string; kelas_id: string } => Boolean(s.kelas_id))
              .map((s) => ({ siswa_id: s.id, kelas_id: s.kelas_id }));
          }

          if (rosterToCopy.length > 0) {
            const createdRoster = await tx.siswaAkademik.createMany({
              data: rosterToCopy.map((row) => ({
                siswa_id: row.siswa_id,
                kelas_id: row.kelas_id,
                tahun_pelajaran_id: targetTp.id,
                semester_id: targetSem!.id,
                status: 'AKTIF',
              })),
              skipDuplicates: true,
            });
            carriedOverStudents = createdRoster.count;
          }
        }

        // 3B. Rollover Kurikulum & Ploting Guru via SSOT helper (IN_YEAR & CROSS_YEAR)
        if (sourceTp && sourceSem) {
          const rolloverRes = await rolloverKurikulumAndPlotting(tx, {
            tenantId,
            sourceTpId: sourceTp.id,
            sourceSemId: sourceSem.id,
            targetTpId: targetTp.id,
            targetSemId: targetSem.id,
            includeTapelLevelStruktur: precheck.mode === 'CROSS_YEAR',
            includeGuruMapel: true,
            includeTimeOff: true,
          });
          clonedGuruMapelCount = rolloverRes.clonedGuruMapelCount;
          clonedUnitCount = rolloverRes.clonedUnitCount;
          rolloverRes.unitIdMap.forEach((newId, oldId) => unitIdMap.set(oldId, newId));
        }

        // 4. Salin JadwalKBM jika diminta dan jadwal di semester tujuan masih kosong
        if (shouldCopyJadwal && sourceTp && sourceSem) {
          const existingTargetJadwal = await tx.jadwalKBM.count({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: targetTp.id,
              semester_id: targetSem.id,
            },
          });

          if (existingTargetJadwal === 0) {
            const sourceSchedules = await tx.jadwalKBM.findMany({
              where: {
                tenant_id: tenantId,
                tahun_pelajaran_id: sourceTp.id,
                semester_id: sourceSem.id,
              },
              select: {
                kelas_id: true,
                hari: true,
                slot_index: true,
                jam_mulai: true,
                jam_selesai: true,
                mapel_id: true,
                unit_pengajaran_id: true,
                guru_id: true,
                guru_pelaksana_id: true,
                jenis_kegiatan: true,
                ruangan_id: true,
                asc_id: true,
                created_by_user_id: true,
              },
            });

            if (sourceSchedules.length > 0) {
              const cloned = await tx.jadwalKBM.createMany({
                data: sourceSchedules.map((row) => ({
                  tenant_id: tenantId,
                  tahun_pelajaran_id: targetTp.id,
                  semester_id: targetSem!.id,
                  kelas_id: row.kelas_id,
                  hari: row.hari,
                  slot_index: row.slot_index,
                  jam_mulai: row.jam_mulai,
                  jam_selesai: row.jam_selesai,
                  mapel_id: row.mapel_id,
                  unit_pengajaran_id: row.unit_pengajaran_id
                    ? unitIdMap.get(row.unit_pengajaran_id) ?? row.unit_pengajaran_id
                    : null,
                  guru_id: row.guru_id,
                  guru_pelaksana_id: row.guru_pelaksana_id,
                  jenis_kegiatan: row.jenis_kegiatan,
                  ruangan_id: row.ruangan_id,
                  asc_id: row.asc_id,
                  created_by_user_id: row.created_by_user_id,
                })),
                skipDuplicates: true,
              });
              clonedJadwalCount = cloned.count;
            }
          }
        }

        // 5. Aktifkan Tahun Pelajaran & Semester tujuan secara atomik
        await tx.semester.updateMany({
          where: { tenant_id: tenantId, id: { not: targetSem.id } },
          data: { is_active: false },
        });

        await tx.semester.update({
          where: { id: targetSem.id },
          data: { is_active: true },
        });

        await tx.tahunPelajaran.updateMany({
          where: { tenant_id: tenantId, id: { not: targetTp.id } },
          data: { is_active: false },
        });

        await tx.tahunPelajaran.update({
          where: { id: targetTp.id },
          data: { is_active: true },
        });

        // 5b. Rollover & sinkronkan penugasan struktural organisasi saat transisi lintas tahun
        if (precheck.mode === 'CROSS_YEAR') {
          if (sourceTp) {
            await rolloverOrganizationalAssignments(tx, {
              tenantId,
              sourceTpId: sourceTp.id,
              targetTpId: targetTp.id,
              waliKelasMode: 'CARRY_OVER',
              includeOtherPositions: true,
            });
          }

          await tx.organizationalAssignment.updateMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: { not: targetTp.id },
              is_active: true,
            },
            data: { is_active: false },
          });

          await tx.organizationalAssignment.updateMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: targetTp.id,
              OR: [
                { end_date: null },
                { end_date: { gte: new Date() } },
              ],
            },
            data: { is_active: true },
          });
        }

        // 6. Aktifkan siswa NAIK/TINGGAL pada semester tujuan -> AKTIF
        const upgraded = await tx.siswaAkademik.updateMany({
          where: {
            semester_id: targetSem.id,
            tahun_pelajaran_id: targetTp.id,
            status: { in: ['NAIK', 'TINGGAL'] },
            kelas: { tenant_id: tenantId },
          },
          data: { status: 'AKTIF' },
        });

        // 7. Sinkronkan pointer denormalisasi pada tabel Siswa agar dashboard & modul membaca kelas/periode aktif
        const activeTargetRoster = await tx.siswaAkademik.findMany({
          where: {
            semester_id: targetSem.id,
            tahun_pelajaran_id: targetTp.id,
            status: 'AKTIF',
            kelas: { tenant_id: tenantId },
          },
          select: { siswa_id: true, kelas_id: true },
        });

        if (activeTargetRoster.length > 0) {
          const siswaIdsByKelas = new Map<string, string[]>();
          activeTargetRoster.forEach((row) => {
            const list = siswaIdsByKelas.get(row.kelas_id);
            if (list) list.push(row.siswa_id);
            else siswaIdsByKelas.set(row.kelas_id, [row.siswa_id]);
          });

          for (const [kelasId, siswaIds] of siswaIdsByKelas.entries()) {
            await tx.siswa.updateMany({
              where: { tenant_id: tenantId, id: { in: siswaIds } },
              data: {
                kelas_id: kelasId,
                tahun_pelajaran_id: targetTp.id,
                semester_id: targetSem.id,
              },
            });
          }
        }

        return {
          mode: precheck.mode,
          activatedYear: { id: targetTp.id, tahun: targetTp.tahun },
          activatedSemester: { id: targetSem.id, nama_semester: targetSem.nama_semester },
          createdNewSemester,
          carriedOverStudents,
          upgradedStudents: upgraded.count,
          clonedGuruMapelCount,
          clonedUnitCount,
          clonedJadwalCount,
          closedSesiCount,
        };
      },
      { timeout: 30000 }
    );

    if (precheck.mode === 'CROSS_YEAR') {
      await cacheInvalidationService.invalidateStrukturTree(tenantId);
    }
    await Promise.all([
      cacheInvalidationService.invalidateAcademicCache(tenantId),
      cacheInvalidationService.invalidateBebanGuruCache(tenantId),
    ]);
    return txResult;
  }

  /**
   * Menutup seluruh sesi presensi menggantung (BERLANGSUNG) pada semester aktif saat ini
   * secara aman tanpa injeksi ALPA retroaktif.
   */
  async closeOpenSessions(tenantId: string): Promise<{ closedCount: number }> {
    const [activeYear, activeSemester] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      }),
      prisma.semester.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun_pelajaran_id: true },
      }),
    ]);

    const effectiveTpId = activeYear?.id || activeSemester?.tahun_pelajaran_id;
    const effectiveSemId = activeSemester?.id;

    if (!effectiveTpId || !effectiveSemId) {
      throw new Error('Tahun pelajaran atau semester aktif tidak ditemukan.');
    }

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const closedCount = await prisma.$transaction(async (tx) => {
      // 1. Tutup sesi dengan waktu_selesai terisi yang sudah lewat atau tanggal lampau (pertahankan waktu_selesai asli)
      const withEnd = await tx.sesiAbsensi.updateMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
          status: 'BERLANGSUNG',
          waktu_selesai: { not: null },
          OR: [
            { waktu_selesai: { lt: now } },
            { tanggal: { lt: startOfToday } },
          ],
        },
        data: {
          status: 'SELESAI',
          is_auto_closed: true,
          updated_at: now,
        },
      });

      // 2. Tutup sesi dengan waktu_selesai NULL (sesi manual/kegiatan menggantung) sekaligus isi waktu_selesai
      const withoutEnd = await tx.sesiAbsensi.updateMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
          status: 'BERLANGSUNG',
          waktu_selesai: null,
        },
        data: {
          status: 'SELESAI',
          is_auto_closed: true,
          waktu_selesai: now,
          updated_at: now,
        },
      });

      return withEnd.count + withoutEnd.count;
    });

    await cacheInvalidationService.invalidateAcademicCache(tenantId);
    return { closedCount };
  }

  /**
   * Mengambil rincian item yang terjaring pada pemeriksaan pre-check (misal sesi presensi BERLANGSUNG atau CBT ACTIVE/PAUSED).
   */
  async getPrecheckDetails(tenantId: string, key: string): Promise<{
    key: string;
    title: string;
    items: Array<{
      id: string;
      primary: string;
      secondary: string;
      dateLabel: string;
      status: string;
    }>;
  }> {
    const [activeYear, activeSemester] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      }),
      prisma.semester.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun_pelajaran_id: true },
      }),
    ]);

    const effectiveTpId = activeYear?.id || activeSemester?.tahun_pelajaran_id;
    const effectiveSemId = activeSemester?.id;

    if (!effectiveTpId || !effectiveSemId) {
      return { key, title: 'Rincian Pemeriksaan', items: [] };
    }

    if (key === 'open_sesi_absensi') {
      const sessions = await prisma.sesiAbsensi.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
          status: 'BERLANGSUNG',
        },
        orderBy: [{ tanggal: 'desc' }, { waktu_mulai: 'desc' }],
        take: 100,
        select: {
          id: true,
          tanggal: true,
          jenis_kegiatan: true,
          status: true,
          Kelas: { select: { nama_kelas: true } },
          Mapel: { select: { nama_mapel: true } },
          Guru: { select: { nama_guru: true } },
          GuruPelaksana: { select: { nama_guru: true } },
        },
      });

      return {
        key,
        title: 'Rincian Sesi Presensi Masih Berlangsung',
        items: sessions.map((s) => ({
          id: s.id,
          primary: `${s.Kelas?.nama_kelas || '-'} • ${s.Mapel?.nama_mapel || s.jenis_kegiatan}`,
          secondary: s.GuruPelaksana?.nama_guru || s.Guru?.nama_guru || 'Tanpa Guru',
          dateLabel: s.tanggal ? new Date(s.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-',
          status: s.status,
        })),
      };
    }

    if (key === 'active_cbt_sessions' || key === 'active_cbt') {
      const exams = await prisma.cbtJadwalUjian.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
          status: { in: ['ACTIVE', 'PAUSED'] },
        },
        orderBy: { tanggal_mulai: 'desc' },
        take: 100,
        select: {
          id: true,
          nama_sesi: true,
          status: true,
          tanggal_mulai: true,
          BankSoal: {
            select: {
              judul: true,
              Mapel: { select: { nama_mapel: true } },
            },
          },
        },
      });

      return {
        key,
        title: 'Rincian Sesi Ujian CBT Aktif / Dijeda',
        items: exams.map((e) => ({
          id: e.id,
          primary: e.nama_sesi || e.BankSoal?.judul || 'Ujian CBT',
          secondary: e.BankSoal?.Mapel?.nama_mapel || '-',
          dateLabel: e.tanggal_mulai ? new Date(e.tanggal_mulai).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-',
          status: e.status,
        })),
      };
    }

    if (key === 'rapor_grade_completeness') {
      const [scheduledRows, gradedRows] = await Promise.all([
        prisma.jadwalKBM.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: effectiveTpId,
            semester_id: effectiveSemId,
            mapel_id: { not: null },
          },
          select: {
            mapel_id: true,
            Mapel: { select: { nama_mapel: true, kode_mapel: true } },
          },
          distinct: ['mapel_id'],
        }),
        prisma.nilaiSiswa.groupBy({
          by: ['mapel_id'],
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: effectiveTpId,
            semester_id: effectiveSemId,
          },
          _count: { id: true },
        }),
      ]);

      const gradedCountMap = new Map(gradedRows.map((g) => [g.mapel_id, g._count.id]));
      const items = scheduledRows
        .filter((r): r is typeof r & { mapel_id: string } => Boolean(r.mapel_id))
        .map((r) => {
          const count = gradedCountMap.get(r.mapel_id) || 0;
          return {
            id: r.mapel_id,
            primary: r.Mapel?.nama_mapel || 'Mata Pelajaran',
            secondary: r.Mapel?.kode_mapel ? `Kode: ${r.Mapel.kode_mapel}` : 'Terjadwal di KBM',
            dateLabel: `${count} baris nilai`,
            status: count > 0 ? 'SUDAH ADA NILAI' : 'BELUM ADA NILAI',
          };
        })
        .sort((a, b) => (a.status === 'BELUM ADA NILAI' ? -1 : 1) - (b.status === 'BELUM ADA NILAI' ? -1 : 1));

      return {
        key,
        title: 'Rincian Kelengkapan Nilai per Mata Pelajaran',
        items,
      };
    }

    if (key === 'target_jadwal_kbm') {
      const jadwalRows = await prisma.jadwalKBM.groupBy({
        by: ['kelas_id'],
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
        },
        _count: { id: true },
      });
      const kelasIds = jadwalRows.map((r) => r.kelas_id).filter(Boolean);
      const kelasList = kelasIds.length
        ? await prisma.kelas.findMany({
            where: { id: { in: kelasIds } },
            select: { id: true, nama_kelas: true, tingkat: true },
          })
        : [];
      const kelasMap = new Map(kelasList.map((k) => [k.id, k]));

      return {
        key,
        title: 'Rincian Slot Jadwal KBM per Kelas (Sumber)',
        items: jadwalRows
          .map((r) => {
            const k = kelasMap.get(r.kelas_id);
            return {
              id: r.kelas_id,
              primary: k?.nama_kelas || 'Kelas',
              secondary: k?.tingkat ? `Tingkat ${k.tingkat}` : 'Rombel aktif',
              dateLabel: `${r._count.id} slot KBM`,
              status: 'SIAP DISALIN',
            };
          })
          .sort((a, b) => a.primary.localeCompare(b.primary)),
      };
    }

    if (key === 'target_students_readiness') {
      const studentGroups = await prisma.siswaAkademik.groupBy({
        by: ['kelas_id'],
        where: {
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
          status: 'AKTIF',
          kelas: { tenant_id: tenantId },
        },
        _count: { id: true },
      });
      const kelasIds = studentGroups.map((r) => r.kelas_id).filter(Boolean);
      const kelasList = kelasIds.length
        ? await prisma.kelas.findMany({
            where: { id: { in: kelasIds } },
            select: { id: true, nama_kelas: true, tingkat: true },
          })
        : [];
      const kelasMap = new Map(kelasList.map((k) => [k.id, k]));

      return {
        key,
        title: 'Rincian Penempatan Siswa Aktif per Kelas',
        items: studentGroups
          .map((r) => {
            const k = kelasMap.get(r.kelas_id);
            return {
              id: r.kelas_id,
              primary: k?.nama_kelas || 'Kelas',
              secondary: k?.tingkat ? `Tingkat ${k.tingkat}` : 'Rombel aktif',
              dateLabel: `${r._count.id} siswa aktif`,
              status: 'SIAP DITERUSKAN',
            };
          })
          .sort((a, b) => a.primary.localeCompare(b.primary)),
      };
    }

    if (key === 'pleno_status') {
      const plenoSessions = await prisma.academicPlenoSession.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
        },
        orderBy: { created_at: 'desc' },
        select: {
          id: true,
          title: true,
          nomor_bap: true,
          status: true,
          date: true,
          created_at: true,
        },
      });

      return {
        key,
        title: 'Rincian Sidang Pleno Kenaikan / Kelulusan',
        items: plenoSessions.map((p, idx) => ({
          id: p.id,
          primary: p.title || `Sesi Sidang Pleno #${idx + 1}`,
          secondary: p.nomor_bap ? `BAP: ${p.nomor_bap}` : 'Sidang Pleno Akademik',
          dateLabel: (p.date || p.created_at) ? new Date(p.date || p.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-',
          status: p.status,
        })),
      };
    }

    return { key, title: 'Rincian Pemeriksaan', items: [] };
  }
}

export const semesterTransitionService = new SemesterTransitionService();
