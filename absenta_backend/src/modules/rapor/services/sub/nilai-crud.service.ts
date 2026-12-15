// @ts-nocheck
import { getTenantNowParts, getTenantTimezone } from '@/utils/timezone.utils';
import {
  resolveEffectiveExcludedKelasSet,
  resolveExcludedPklNonKbmKelas,
} from '@/modules/attendance/helpers/kbm-operational-period.helper';
import {
  evaluateStudentNilaiRecord,
  resolveTaskStatus,
} from './nilai-progress-ssot.helper';
import { appLogger } from '@/utils/app-logger';
import { prisma } from '@/utils/prisma';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { activityLogService } from '@/modules/activity/services/activity-log.service';
import { cacheService } from '@/utils/cache.service';
import { CACHE_TTL } from '@/constants/cache-keys';
import { formatMapelUnitLabel } from '@/utils/mapel-unit-label.utils';
import { RaporFinalizationService } from '../rapor-finalization.service';
import {
  resolveNilaiEditPolicy,
  recordNilaiChangeLogs,
  notifySubjectTeachersOnNilaiChange,
  SUMATIF_TRACKED_FIELDS,
  type NilaiEditPolicy,
} from './nilai-edit-policy.helper';

export type SumatifSlotField = 'sumatif_1' | 'sumatif_2' | 'sumatif_3' | 'sumatif_4' | 'sumatif_5' | 'sumatif_6';

function parseSumatifSlotNumber(raw: unknown): 1 | 2 | 3 | 4 | 5 | 6 | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().toUpperCase();
  if (!s) return null;
  const match = s.match(/([1-6])/);
  if (!match) return null;
  const num = Number(match[1]);
  return num >= 1 && num <= 6 ? (num as 1 | 2 | 3 | 4 | 5 | 6) : null;
}

function slotNumberToField(n: 1 | 2 | 3 | 4 | 5 | 6): SumatifSlotField {
  return `sumatif_${n}` as SumatifSlotField;
}

export class NilaiCrudService {
  static async getNilai(
    tenantId: string,
    filter: {
      siswa_id?: string;
      mapel_id?: string;
      tahun_pelajaran_id?: string;
      semester_id?: string;
      jenis_nilai_id?: string;
      kelas_id?: string; // Filter berdasarkan siswa di kelas tertentu
    }
  ) {
    const records = await prisma.nilaiSiswa.findMany({
      where: {
        tenant_id: tenantId,
        ...(filter.siswa_id ? { siswa_id: filter.siswa_id } : {}),
        ...(filter.mapel_id ? { mapel_id: filter.mapel_id } : {}),
        ...(filter.tahun_pelajaran_id ? { tahun_pelajaran_id: filter.tahun_pelajaran_id } : {}),
        ...(filter.semester_id ? { semester_id: filter.semester_id } : {}),
        ...(filter.jenis_nilai_id ? { jenis_nilai_id: filter.jenis_nilai_id } : {}),
        ...(filter.kelas_id
          ? {
              OR: [
                { Siswa: { kelas_id: filter.kelas_id } },
                {
                  Siswa: {
                    RaporSiswa: {
                      some: {
                        kelas_id: filter.kelas_id,
                        ...(filter.tahun_pelajaran_id ? { tahun_pelajaran_id: filter.tahun_pelajaran_id } : {}),
                        ...(filter.semester_id ? { semester_id: filter.semester_id } : {}),
                      },
                    },
                  },
                },
                {
                  Siswa: {
                    SiswaAkademik: {
                      some: {
                        kelas_id: filter.kelas_id,
                        ...(filter.tahun_pelajaran_id ? { tahun_pelajaran_id: filter.tahun_pelajaran_id } : {}),
                        ...(filter.semester_id ? { semester_id: filter.semester_id } : {}),
                      },
                    },
                  },
                },
              ],
            }
          : {}),
      },
      include: {
        Siswa: {
          select: {
            id: true,
            nis: true,
            nama_siswa: true,
          },
        },
        Mapel: true,
        JenisNilai: true,
      },
      orderBy: [
        { Siswa: { nama_siswa: 'asc' } },
        { Mapel: { nama_mapel: 'asc' } },
      ],
    });

    return (records || []).map((item) => ({
      ...item,
      sumatif_akhir: item.nilai_akhir_sumatif ?? null,
      deskripsi_cp: item.capaian_kompetensi || item.catatan_deskripsi || '',
    }));
  }

  /**
   * 🛡️ DEFENSIVE GUARD: Integritas Akademik & Anti-Overwriting Data Arsip
   * Mencegah mutasi nilai pada Tahun Pelajaran / Semester yang telah ditutup (Non-Aktif/Arsip).
   */
  static async assertTahunPelajaranAktif(
    tenantId: string,
    tahunPelajaranId: string,
    semesterId?: string,
    kelasId?: string | null,
    mapelId?: string | null
  ): Promise<NilaiEditPolicy> {
    const policy = await resolveNilaiEditPolicy(
      tenantId,
      tahunPelajaranId,
      semesterId,
      kelasId,
      mapelId
    );
    if (!policy.can_edit) {
      throw new Error(policy.reason);
    }
    return policy;
  }

  static async upsertNilai(
    tenantId: string,
    data: {
      siswa_id: string;
      mapel_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
      jenis_nilai_id: string;
      nilai: number;
      catatan_deskripsi?: string | null;
      sesi_absensi_id?: string | null;
      kelas_id?: string | null;
      siswa_akademik_id?: string | null;
    },
    userId?: string
  ) {
    const editPolicy = await this.assertTahunPelajaranAktif(
      tenantId,
      data.tahun_pelajaran_id,
      data.semester_id,
      data.kelas_id,
      data.mapel_id
    );
    if (editPolicy.mode !== 'REMEDIAL_WINDOW' && data.kelas_id && data.mapel_id) {
      await RaporFinalizationService.assertModuleNotLockedForEdit(tenantId, {
        module_key: 'NILAI_MAPEL',
        scope_key: `${data.kelas_id}::${data.mapel_id}`,
        tahun_pelajaran_id: data.tahun_pelajaran_id,
        semester_id: data.semester_id,
      });
    }

    const existingSingle = await prisma.nilaiSiswa.findUnique({
      where: {
        siswa_id_mapel_id_tahun_pelajaran_id_semester_id: {
          siswa_id: data.siswa_id,
          mapel_id: data.mapel_id,
          tahun_pelajaran_id: data.tahun_pelajaran_id,
          semester_id: data.semester_id,
        },
      },
    });

    let saId = data.siswa_akademik_id || null;
    if (!saId) {
      const sa = await prisma.siswaAkademik.findFirst({
        where: {
          siswa_id: data.siswa_id,
          tahun_pelajaran_id: data.tahun_pelajaran_id,
          semester_id: data.semester_id,
        },
        select: { id: true },
      });
      if (sa) {
        saId = sa.id;
      } else if (data.kelas_id) {
        const createdSa = await prisma.siswaAkademik.upsert({
          where: {
            siswa_id_tahun_pelajaran_id_semester_id: {
              siswa_id: data.siswa_id,
              tahun_pelajaran_id: data.tahun_pelajaran_id,
              semester_id: data.semester_id,
            },
          },
          create: {
            siswa_id: data.siswa_id,
            kelas_id: data.kelas_id,
            tahun_pelajaran_id: data.tahun_pelajaran_id,
            semester_id: data.semester_id,
            status: 'AKTIF',
          },
          update: {
            kelas_id: data.kelas_id,
            status: 'AKTIF',
          },
          select: { id: true },
        });
        saId = createdSa.id;
      }
    }

    const result = await prisma.nilaiSiswa.upsert({
      where: {
        siswa_id_mapel_id_tahun_pelajaran_id_semester_id: {
          siswa_id: data.siswa_id,
          mapel_id: data.mapel_id,
          tahun_pelajaran_id: data.tahun_pelajaran_id,
          semester_id: data.semester_id,
        },
      },
      update: {
        nilai: data.nilai,
        catatan_deskripsi: data.catatan_deskripsi || null,
        sesi_absensi_id: data.sesi_absensi_id || null,
        ...(saId ? { siswa_akademik_id: saId } : {}),
        ...(data.jenis_nilai_id ? { jenis_nilai_id: data.jenis_nilai_id } : {}),
      },
      create: {
        tenant_id: tenantId,
        siswa_id: data.siswa_id,
        siswa_akademik_id: saId,
        mapel_id: data.mapel_id,
        tahun_pelajaran_id: data.tahun_pelajaran_id,
        semester_id: data.semester_id,
        jenis_nilai_id: data.jenis_nilai_id || null,
        nilai: data.nilai,
        catatan_deskripsi: data.catatan_deskripsi || null,
        sesi_absensi_id: data.sesi_absensi_id || null,
      },
    });

    // Invalidate leger cache — nilai berubah, leger harus direcalculate
    void cacheInvalidationService.invalidateRaporCache(tenantId);

    try {
      const actorUser = userId
        ? await prisma.user.findUnique({ where: { id: userId }, select: { full_name: true } })
        : null;
      await recordNilaiChangeLogs({
        tenantId,
        tahunPelajaranId: data.tahun_pelajaran_id,
        semesterId: data.semester_id,
        kelasId: data.kelas_id,
        mapelId: data.mapel_id,
        jenisPerubahan: editPolicy.mode === 'REMEDIAL_WINDOW' ? 'REMEDIAL_PASCA_SEMESTER' : 'REGULER',
        alasan: editPolicy.mode === 'REMEDIAL_WINDOW' ? 'Perbaikan nilai pada Masa Perbaikan pasca-semester' : null,
        actor: { id: userId, name: actorUser?.full_name || null, role: null },
        diffs: [
          {
            siswaId: data.siswa_id,
            before: existingSingle,
            after: { nilai: data.nilai },
            fields: ['nilai'],
          },
        ],
      });
    } catch (auditErr) {
      console.error('[upsertNilai] Failed to record NilaiChangeLog:', auditErr);
    }

    try {
      const [siswa, mapel] = await Promise.all([
        prisma.siswa.findUnique({ where: { id: data.siswa_id }, select: { nama_siswa: true, nis: true } }),
        prisma.mapel.findUnique({ where: { id: data.mapel_id }, select: { nama_mapel: true } }),
      ]);
      activityLogService.logEvent({
        event_type: 'ACADEMIC_NILAI_UPDATED',
        tenant_id: tenantId,
        user_id: userId ?? null,
        entity: 'NilaiSiswa',
        entity_id: result.id,
        metadata: {
          siswa_id: data.siswa_id,
          nama_siswa: siswa?.nama_siswa,
          nis: siswa?.nis,
          mapel_id: data.mapel_id,
          mapel_name: mapel?.nama_mapel,
          nilai: data.nilai,
          catatan_deskripsi: data.catatan_deskripsi,
        },
      });
    } catch (logErr) {
      console.error('[upsertNilai] Failed to log activity:', logErr);
    }

    return result;
  }

  static async upsertBulkNilai(
    tenantId: string,
    data: {
      kelas_id: string;
      mapel_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
      jenis_nilai_id?: string | null;
      sesi_absensi_id?: string | null;
      scores: Array<{
        siswa_id: string;
        nilai: number;
        catatan_deskripsi?: string | null;
      }>;
    },
    userId?: string
  ) {
    const editPolicy = await this.assertTahunPelajaranAktif(
      tenantId,
      data.tahun_pelajaran_id,
      data.semester_id,
      data.kelas_id,
      data.mapel_id
    );
    if (editPolicy.mode !== 'REMEDIAL_WINDOW' && data.kelas_id && data.mapel_id) {
      await RaporFinalizationService.assertModuleNotLockedForEdit(tenantId, {
        module_key: 'NILAI_MAPEL',
        scope_key: `${data.kelas_id}::${data.mapel_id}`,
        tahun_pelajaran_id: data.tahun_pelajaran_id,
        semester_id: data.semester_id,
      });
    }

    // ── 1. Upsert SiswaAkademik: Jamin snapshot rombel per siswa per semester ──
    const uniqueSiswaIds = [...new Set(data.scores.map((s) => s.siswa_id))];
    const saMap = new Map<string, string>();

    if (uniqueSiswaIds.length > 0 && data.kelas_id) {
      const saRecords = await Promise.all(
        uniqueSiswaIds.map((siswaId) =>
          prisma.siswaAkademik.upsert({
            where: {
              siswa_id_tahun_pelajaran_id_semester_id: {
                siswa_id: siswaId,
                tahun_pelajaran_id: data.tahun_pelajaran_id,
                semester_id: data.semester_id,
              },
            },
            create: {
              siswa_id: siswaId,
              kelas_id: data.kelas_id,
              tahun_pelajaran_id: data.tahun_pelajaran_id,
              semester_id: data.semester_id,
              status: 'AKTIF',
            },
            update: {
              kelas_id: data.kelas_id,
              status: 'AKTIF',
            },
            select: { id: true, siswa_id: true },
          })
        )
      );
      saRecords.forEach((sa) => saMap.set(sa.siswa_id, sa.id));
    }

    // ── 2. Upsert NilaiSiswa dengan Relasi Eksplisit siswa_akademik_id ──
    const existingBulkRows = uniqueSiswaIds.length > 0
      ? await prisma.nilaiSiswa.findMany({
          where: {
            tenant_id: tenantId,
            mapel_id: data.mapel_id,
            tahun_pelajaran_id: data.tahun_pelajaran_id,
            semester_id: data.semester_id,
            siswa_id: { in: uniqueSiswaIds },
          },
        })
      : [];
    const existingBulkMap = new Map<string, any>();
    existingBulkRows.forEach((r) => existingBulkMap.set(r.siswa_id, r));

    const operations = data.scores.map((score) => {
      const saId = saMap.get(score.siswa_id) || null;
      return prisma.nilaiSiswa.upsert({
        where: {
          siswa_id_mapel_id_tahun_pelajaran_id_semester_id: {
            siswa_id: score.siswa_id,
            mapel_id: data.mapel_id,
            tahun_pelajaran_id: data.tahun_pelajaran_id,
            semester_id: data.semester_id,
          },
        },
        update: {
          nilai: score.nilai,
          catatan_deskripsi: score.catatan_deskripsi || null,
          sesi_absensi_id: data.sesi_absensi_id || null,
          ...(saId ? { siswa_akademik_id: saId } : {}),
          ...(data.jenis_nilai_id ? { jenis_nilai_id: data.jenis_nilai_id } : {}),
        },
        create: {
          tenant_id: tenantId,
          siswa_id: score.siswa_id,
          siswa_akademik_id: saId,
          mapel_id: data.mapel_id,
          tahun_pelajaran_id: data.tahun_pelajaran_id,
          semester_id: data.semester_id,
          jenis_nilai_id: data.jenis_nilai_id || null,
          nilai: score.nilai,
          catatan_deskripsi: score.catatan_deskripsi || null,
          sesi_absensi_id: data.sesi_absensi_id || null,
        },
      });
    });

    const filteredOperations = operations.filter((op): op is NonNullable<typeof op> => op !== null);
    const results = filteredOperations.length > 0 ? await prisma.$transaction(filteredOperations) : [];

    // Invalidate leger cache — batch nilai berubah, leger harus direcalculate
    void cacheInvalidationService.invalidateRaporCache(tenantId);

    try {
      const actorUser = userId
        ? await prisma.user.findUnique({ where: { id: userId }, select: { full_name: true } })
        : null;
      await recordNilaiChangeLogs({
        tenantId,
        tahunPelajaranId: data.tahun_pelajaran_id,
        semesterId: data.semester_id,
        kelasId: data.kelas_id,
        mapelId: data.mapel_id,
        jenisPerubahan: editPolicy.mode === 'REMEDIAL_WINDOW' ? 'REMEDIAL_PASCA_SEMESTER' : 'REGULER',
        alasan: editPolicy.mode === 'REMEDIAL_WINDOW' ? 'Perbaikan nilai pada Masa Perbaikan pasca-semester' : null,
        actor: { id: userId, name: actorUser?.full_name || null, role: null },
        diffs: data.scores.map((s) => ({
          siswaId: s.siswa_id,
          before: existingBulkMap.get(s.siswa_id) || null,
          after: { nilai: s.nilai },
          fields: ['nilai'],
        })),
      });
    } catch (auditErr) {
      console.error('[upsertBulkNilai] Failed to record NilaiChangeLog:', auditErr);
    }

    try {
      const [kelas, mapel] = await Promise.all([
        prisma.kelas.findUnique({ where: { id: data.kelas_id }, select: { nama_kelas: true } }),
        prisma.mapel.findUnique({ where: { id: data.mapel_id }, select: { nama_mapel: true } }),
      ]);
      activityLogService.logEvent({
        event_type: 'ACADEMIC_NILAI_BULK_SAVED',
        tenant_id: tenantId,
        user_id: userId ?? null,
        entity: 'NilaiSiswa',
        entity_id: data.kelas_id,
        metadata: {
          kelas_id: data.kelas_id,
          kelas_name: kelas?.nama_kelas,
          mapel_id: data.mapel_id,
          mapel_name: mapel?.nama_mapel,
          total_siswa: data.scores.length,
        },
      });
    } catch (logErr) {
      console.error('[upsertBulkNilai] Failed to log activity:', logErr);
    }

    return results;
  }

  /**
   * 🤝 KONTEKS TEAM TEACHING (UnitPengajaran + target_sumatif_slot)
   * Memetakan unit pengajaran & slot sumatif_1..4 milik guru pengampu pada mapel & rombel tertentu.
   */
  static async getTeamTeachingContext(
    tenantId: string,
    params: {
      kelas_id: string;
      mapel_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
      jurusan_id?: string;
    },
    user?: { id?: string; roleName?: string }
  ) {
    let currentGuruId: string | null = null;
    if (user?.id) {
      const guru = await prisma.guru.findFirst({
        where: { tenant_id: tenantId, user_id: user.id },
        select: { id: true },
      });
      currentGuruId = guru?.id || null;
    }

    const [kelasInfo, requestedJurusan] = await Promise.all([
      prisma.kelas.findUnique({
        where: { id: params.kelas_id },
        select: {
          id: true,
          nama_kelas: true,
          tingkat: true,
          jurusan_id: true,
          Jurusan: {
            select: {
              id: true,
              nama: true,
              kode: true,
              singkatan: true,
              ProgramKeahlian: { select: { id: true, nama: true, kode: true, singkatan: true } },
            },
          },
        },
      }),
      params.jurusan_id
        ? prisma.jurusan.findFirst({
            where: { id: params.jurusan_id, tenant_id: tenantId },
            select: {
              id: true,
              nama: true,
              kode: true,
              singkatan: true,
              ProgramKeahlian: { select: { id: true, nama: true, kode: true, singkatan: true } },
            },
          })
        : Promise.resolve(null),
    ]);

    const baseUnitWhere = {
      tenant_id: tenantId,
      mapel_id: params.mapel_id,
      tahun_pelajaran_id: params.tahun_pelajaran_id,
      is_active: true,
      OR: [{ kelas_id: params.kelas_id }, { kelas_id: null }],
    };

    let rawUnits = await prisma.unitPengajaran.findMany({
      where: {
        ...baseUnitWhere,
        semester_id: params.semester_id,
      },
      orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }],
      include: {
        Guru: { select: { id: true, nama_guru: true, foto: true } },
        GuruMapel: { select: { guru_id: true, teaching_mode: true } },
      },
    });

    if (rawUnits.length === 0) {
      rawUnits = await prisma.unitPengajaran.findMany({
        where: baseUnitWhere,
        orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }],
        include: {
          Guru: { select: { id: true, nama_guru: true, foto: true } },
          GuruMapel: { select: { guru_id: true, teaching_mode: true } },
        },
      });
    }

    const classSpecificUnits = rawUnits.filter((u) => u.kelas_id === params.kelas_id);
    let effectiveUnits = classSpecificUnits;
    if (effectiveUnits.length === 0) {
      const sharedUnits = rawUnits.filter((u) => !u.kelas_id);
      const requestedJurusanId = params.jurusan_id || null;
      const requestedUnits = requestedJurusanId
        ? sharedUnits.filter((u) => u.jurusan_id === requestedJurusanId)
        : [];
      const kelasJurusanUnits = kelasInfo?.jurusan_id
        ? sharedUnits.filter((u) => u.jurusan_id === kelasInfo.jurusan_id)
        : [];

      if (requestedUnits.length > 0) {
        effectiveUnits = requestedUnits;
      } else if (kelasJurusanUnits.length > 0) {
        effectiveUnits = kelasJurusanUnits;
      } else {
        const generalUnits = sharedUnits.filter((u) => !u.jurusan_id);
        effectiveUnits = generalUnits.length > 0 ? generalUnits : sharedUnits;
      }
    }

    const namedUnits = effectiveUnits.filter((u) => Boolean(u.nama_unit && u.nama_unit.trim()));
    if (namedUnits.length > 0) {
      effectiveUnits = namedUnits;
    }

    const isCollaborationMode = (mode?: string | null) =>
      mode === 'COLLABORATION' || mode === 'TEAM_TEACHING';

    // Jika unit berasal dari fallback scope bersama (kelas_id = null, misal scope Jurusan/Umum)
    // dan terdapat > 1 unit dari beberapa GuruMapel bertipe SINGLE, jangan langsung dianggap Team Teaching.
    // Saring berdasarkan JadwalKBM aktual di kelas terkait (jika tersedia) agar guru yang tampil akurat.
    if (classSpecificUnits.length === 0 && effectiveUnits.length > 1) {
      const hasCollabUnit = effectiveUnits.some((u) =>
        isCollaborationMode(u.GuruMapel?.teaching_mode)
      );
      const uniqueGuruMapelCount = new Set(effectiveUnits.map((u) => u.guru_mapel_id)).size;

      if (!hasCollabUnit && uniqueGuruMapelCount === effectiveUnits.length) {
        const jadwalKelas = await prisma.jadwalKBM.findMany({
          where: {
            tenant_id: tenantId,
            kelas_id: params.kelas_id,
            mapel_id: params.mapel_id,
            tahun_pelajaran_id: params.tahun_pelajaran_id,
            semester_id: params.semester_id,
          },
          select: {
            unit_pengajaran_id: true,
            guru_id: true,
            guru_pelaksana_id: true,
          },
        });

        const scheduledUnitIds = new Set(
          jadwalKelas.map((j) => j.unit_pengajaran_id).filter((id): id is string => Boolean(id))
        );
        const scheduledGuruIds = new Set(
          jadwalKelas
            .flatMap((j) => [j.guru_pelaksana_id, j.guru_id])
            .filter((id): id is string => Boolean(id))
        );

        const byScheduledUnit = effectiveUnits.filter((u) => scheduledUnitIds.has(u.id));
        if (byScheduledUnit.length > 0) {
          effectiveUnits = byScheduledUnit;
        } else {
          const byScheduledGuru = effectiveUnits.filter((u) => scheduledGuruIds.has(u.guru_id));
          if (byScheduledGuru.length > 0) {
            effectiveUnits = byScheduledGuru;
          } else if (currentGuruId) {
            const mineUnits = effectiveUnits.filter((u) => u.guru_id === currentGuruId);
            if (mineUnits.length > 0) {
              effectiveUnits = mineUnits;
            }
          }
        }
      }
    }

    const hasExplicitCollaboration = effectiveUnits.some((u) =>
      isCollaborationMode(u.GuruMapel?.teaching_mode)
    );
    const hasSplitUnitsInSameGuruMapel =
      effectiveUnits.length > 1 &&
      new Set(effectiveUnits.map((u) => u.guru_mapel_id)).size < effectiveUnits.length;
    const hasMultipleClassSpecificTeachers =
      classSpecificUnits.length > 1 &&
      new Set(classSpecificUnits.map((u) => u.guru_id)).size > 1;

    const isTeamTeaching =
      hasExplicitCollaboration ||
      hasSplitUnitsInSameGuruMapel ||
      hasMultipleClassSpecificTeachers;

    const slotMap: Record<
      SumatifSlotField,
      {
        unit_id: string;
        nama_unit: string;
        guru_id: string;
        nama_guru: string;
        foto_guru: string | null;
        is_mine: boolean;
      } | null
    > = {
      sumatif_1: null,
      sumatif_2: null,
      sumatif_3: null,
      sumatif_4: null,
      sumatif_5: null,
      sumatif_6: null,
    };

    const assignedUnits: Array<{
      id: string;
      nama_unit: string;
      guru_id: string;
      nama_guru: string;
      foto_guru: string | null;
      slot_field: SumatifSlotField | null;
      is_mine: boolean;
    }> = [];

    const allSlots: SumatifSlotField[] = [
      'sumatif_1',
      'sumatif_2',
      'sumatif_3',
      'sumatif_4',
      'sumatif_5',
      'sumatif_6',
    ];

    for (const u of effectiveUnits) {
      let slotNum = parseSumatifSlotNumber(u.target_sumatif_slot);
      if (!slotNum && u.urutan >= 1 && u.urutan <= 6) {
        const fallbackField = slotNumberToField(u.urutan as 1 | 2 | 3 | 4 | 5 | 6);
        if (!slotMap[fallbackField]) {
          slotNum = u.urutan as 1 | 2 | 3 | 4 | 5 | 6;
        }
      }

      let slotField = slotNum ? slotNumberToField(slotNum) : null;
      if (!slotField || slotMap[slotField]) {
        const unclaimed = allSlots.find((sf) => !slotMap[sf]);
        slotField = unclaimed || slotField;
      }
      const isMine = Boolean(currentGuruId && u.guru_id === currentGuruId);
      const unitInfo = {
        unit_id: u.id,
        nama_unit: u.nama_unit || `Unit ${u.urutan}`,
        guru_id: u.guru_id,
        nama_guru: u.Guru?.nama_guru || 'Guru Pengampu',
        foto_guru: u.Guru?.foto || null,
        is_mine: isMine,
      };

      if (slotField && !slotMap[slotField]) {
        slotMap[slotField] = unitInfo;
      }

      assignedUnits.push({
        id: u.id,
        nama_unit: unitInfo.nama_unit,
        guru_id: u.guru_id,
        nama_guru: unitInfo.nama_guru,
        foto_guru: unitInfo.foto_guru,
        slot_field: slotField,
        is_mine: isMine,
      });
    }

    const roleUpper = String(user?.roleName || '').toUpperCase();
    const isAdminUser = roleUpper === 'ADMIN' || roleUpper === 'SUPERADMIN';
    const isFullAccess = !isTeamTeaching || isAdminUser;

    const defaultSlots: SumatifSlotField[] = ['sumatif_1', 'sumatif_2', 'sumatif_3', 'sumatif_4'];
    const claimedSlots = allSlots.filter((sf) => Boolean(slotMap[sf]));
    const activeSlots: SumatifSlotField[] =
      isTeamTeaching && claimedSlots.length > 0 ? claimedSlots : defaultSlots;

    let editableSlots: SumatifSlotField[] = [];

    if (isFullAccess) {
      editableSlots = activeSlots;
    } else {
      editableSlots = activeSlots.filter((sf) => slotMap[sf]?.is_mine);

      // Jika guru adalah Guru SK utama (GuruMapel.guru_id) tanpa unit khusus, berikan slot yang belum diklaim
      const isPrimarySkTeacher = Boolean(
        currentGuruId && effectiveUnits.some((u) => u.GuruMapel?.guru_id === currentGuruId)
      );
      if (editableSlots.length === 0 && isPrimarySkTeacher) {
        const unclaimed = activeSlots.filter((sf) => !slotMap[sf]);
        editableSlots = unclaimed.length > 0 ? unclaimed : activeSlots;
      }
    }

    const resolvedJurusan = requestedJurusan || kelasInfo?.Jurusan || null;
    const resolvedKodeJurusan =
      resolvedJurusan?.kode ||
      resolvedJurusan?.singkatan ||
      resolvedJurusan?.ProgramKeahlian?.kode ||
      resolvedJurusan?.ProgramKeahlian?.singkatan ||
      null;
    const resolvedNamaJurusan =
      resolvedJurusan?.nama ||
      resolvedJurusan?.ProgramKeahlian?.nama ||
      null;

    return {
      is_team_teaching: isTeamTeaching,
      is_full_access: isFullAccess,
      current_guru_id: currentGuruId,
      active_slots: activeSlots,
      editable_slots: editableSlots,
      units: assignedUnits,
      slot_map: slotMap,
      kelas_info: kelasInfo
        ? {
            id: kelasInfo.id,
            nama_kelas: kelasInfo.nama_kelas,
            tingkat: kelasInfo.tingkat,
            jurusan_id: kelasInfo.jurusan_id || null,
            kode_jurusan:
              kelasInfo.Jurusan?.kode ||
              kelasInfo.Jurusan?.singkatan ||
              kelasInfo.Jurusan?.ProgramKeahlian?.kode ||
              kelasInfo.Jurusan?.ProgramKeahlian?.singkatan ||
              null,
            nama_jurusan:
              kelasInfo.Jurusan?.nama ||
              kelasInfo.Jurusan?.ProgramKeahlian?.nama ||
              null,
          }
        : null,
      jurusan_context: resolvedJurusan
        ? {
            id: resolvedJurusan.id,
            kode: resolvedKodeJurusan,
            nama: resolvedNamaJurusan,
            program_keahlian_nama: resolvedJurusan.ProgramKeahlian?.nama || null,
          }
        : null,
    };
  }

  /**
   * 📊 BATCH UPSERT SUMATIF (S1, S2, S3, NILAI AKHIR, CP NARASI)
   * Formula: Nilai Rapor Final = (Rata-rata(S1, S2, S3) + Nilai Akhir) / 2
   */
  static async upsertBatchSumatifNilai(
    tenantId: string,
    data: {
      kelas_id: string;
      mapel_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
      remedial_reason?: string | null;
      is_auto_save?: boolean;
      scores: Array<{
        siswa_id: string;
        sumatif_1?: number | null;
        sumatif_2?: number | null;
        sumatif_3?: number | null;
        sumatif_4?: number | null;
        sumatif_5?: number | null;
        sumatif_6?: number | null;
        nilai_akhir_sumatif?: number | null;
        sumatif_akhir?: number | null;
        capaian_kompetensi?: string | null;
        deskripsi_cp?: string | null;
        catatan_deskripsi?: string | null;
        nilai_rapor_final?: number | null;
        nilai?: number | null;
      }>;
    },
    userId?: string,
    userRoleName?: string
  ) {
    const editPolicy = await this.assertTahunPelajaranAktif(
      tenantId,
      data.tahun_pelajaran_id,
      data.semester_id,
      data.kelas_id,
      data.mapel_id
    );
    if (editPolicy.mode !== 'REMEDIAL_WINDOW' && data.kelas_id && data.mapel_id) {
      await RaporFinalizationService.assertModuleNotLockedForEdit(tenantId, {
        module_key: 'NILAI_MAPEL',
        scope_key: `${data.kelas_id}::${data.mapel_id}`,
        tahun_pelajaran_id: data.tahun_pelajaran_id,
        semester_id: data.semester_id,
      });
    }

    // 1. Cek otoritas pengaturan sumber nilai rapor (MURNI_CP_MANUAL vs FORMULA_SUMATIF)
    const [tpSumberCfg, globalSumberCfg, tp] = await Promise.all([
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: `RAPOR_SUMBER_NILAI_${data.tahun_pelajaran_id}` },
      }),
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: 'RAPOR_SUMBER_NILAI' },
      }),
      prisma.tahunPelajaran.findFirst({
        where: { id: data.tahun_pelajaran_id, tenant_id: tenantId },
      }),
    ]);

    const startYear = parseInt((tp?.tahun || '').split('/')[0].trim(), 10) || 2024;
    const defaultMode = startYear <= 2023 ? 'MURNI_CP_MANUAL' : 'FORMULA_SUMATIF';
    const activeSumberNilai = (tpSumberCfg?.value || globalSumberCfg?.value || defaultMode) as
      | 'FORMULA_SUMATIF'
      | 'MURNI_CP_MANUAL';

    // ── 2. Upsert SiswaAkademik: Jamin snapshot rombel per siswa per semester ──
    const uniqueSiswaIds = [...new Set(data.scores.map((s) => s.siswa_id))];
    const saMap = new Map<string, string>();

    if (uniqueSiswaIds.length > 0 && data.kelas_id) {
      const saRecords = await Promise.all(
        uniqueSiswaIds.map((siswaId) =>
          prisma.siswaAkademik.upsert({
            where: {
              siswa_id_tahun_pelajaran_id_semester_id: {
                siswa_id: siswaId,
                tahun_pelajaran_id: data.tahun_pelajaran_id,
                semester_id: data.semester_id,
              },
            },
            create: {
              siswa_id: siswaId,
              kelas_id: data.kelas_id,
              tahun_pelajaran_id: data.tahun_pelajaran_id,
              semester_id: data.semester_id,
              status: 'AKTIF',
            },
            update: {
              kelas_id: data.kelas_id,
              status: 'AKTIF',
            },
            select: { id: true, siswa_id: true },
          })
        )
      );
      saRecords.forEach((sa) => saMap.set(sa.siswa_id, sa.id));
    }

    // ── 2B. Konteks Team Teaching (Anti-Overwrite Slot Rekan Tim) ──
    const ttCtx = await this.getTeamTeachingContext(
      tenantId,
      {
        kelas_id: data.kelas_id,
        mapel_id: data.mapel_id,
        tahun_pelajaran_id: data.tahun_pelajaran_id,
        semester_id: data.semester_id,
      },
      userId ? { id: userId, roleName: userRoleName } : undefined
    );
    const shouldMergeTeamSlots = ttCtx.is_team_teaching && !ttCtx.is_full_access;
    const editableSlotSet = new Set<string>(ttCtx.editable_slots || []);
    const existingNilaiMap = new Map<string, any>();
    const siswaStatusMap = new Map<string, { status: string; nama_siswa: string }>();

    if (uniqueSiswaIds.length > 0) {
      const [existingRows, siswaRows] = await Promise.all([
        prisma.nilaiSiswa.findMany({
          where: {
            tenant_id: tenantId,
            mapel_id: data.mapel_id,
            tahun_pelajaran_id: data.tahun_pelajaran_id,
            semester_id: data.semester_id,
            siswa_id: { in: uniqueSiswaIds },
          },
        }),
        editPolicy.mode === 'REMEDIAL_WINDOW'
          ? prisma.siswa.findMany({
              where: { tenant_id: tenantId, id: { in: uniqueSiswaIds } },
              select: { id: true, status: true, nama_siswa: true },
            })
          : Promise.resolve([]),
      ]);
      existingRows.forEach((row) => existingNilaiMap.set(row.siswa_id, row));
      siswaRows.forEach((s) => siswaStatusMap.set(s.id, { status: s.status, nama_siswa: s.nama_siswa }));
    }

    const effectiveKkm = editPolicy.kkm ?? 75;
    const diffCandidates: Array<{
      siswaId: string;
      before: Record<string, any> | null | undefined;
      after: Record<string, any>;
    }> = [];

    // ── 3. Upsert NilaiSiswa dengan Relasi Eksplisit siswa_akademik_id ──
    const operations = data.scores.map((item) => {
      const saId = saMap.get(item.siswa_id) || null;
      const existingRow = existingNilaiMap.get(item.siswa_id) || null;

      const effS1 = shouldMergeTeamSlots && !editableSlotSet.has('sumatif_1') ? (existingRow?.sumatif_1 ?? null) : (item.sumatif_1 ?? null);
      const effS2 = shouldMergeTeamSlots && !editableSlotSet.has('sumatif_2') ? (existingRow?.sumatif_2 ?? null) : (item.sumatif_2 ?? null);
      const effS3 = shouldMergeTeamSlots && !editableSlotSet.has('sumatif_3') ? (existingRow?.sumatif_3 ?? null) : (item.sumatif_3 ?? null);
      const effS4 = shouldMergeTeamSlots && !editableSlotSet.has('sumatif_4') ? (existingRow?.sumatif_4 ?? null) : (item.sumatif_4 ?? null);
      const effS5 = shouldMergeTeamSlots && !editableSlotSet.has('sumatif_5') ? (existingRow?.sumatif_5 ?? null) : (item.sumatif_5 ?? null);
      const effS6 = shouldMergeTeamSlots && !editableSlotSet.has('sumatif_6') ? (existingRow?.sumatif_6 ?? null) : (item.sumatif_6 ?? null);

      // Calculate Rata-rata Sumatif
      const sumatifList = [effS1, effS2, effS3, effS4, effS5, effS6].filter(
        (v): v is number => v !== undefined && v !== null && !isNaN(v)
      );

      let rataRataSumatif: number | null = null;
      if (sumatifList.length > 0) {
        const total = sumatifList.reduce((acc, curr) => acc + curr, 0);
        rataRataSumatif = Number((total / sumatifList.length).toFixed(2));
      }

      // Read Nilai Akhir Sumatif (support aliases)
      const incomingNilaiAkhir = item.nilai_akhir_sumatif ?? item.sumatif_akhir;
      const nilaiAkhir = shouldMergeTeamSlots
        ? (incomingNilaiAkhir !== undefined && incomingNilaiAkhir !== null ? incomingNilaiAkhir : (existingRow?.nilai_akhir_sumatif ?? null))
        : (incomingNilaiAkhir ?? null);

      // Read Capaian Kompetensi / CP Text (support aliases)
      const incomingCp = item.capaian_kompetensi ?? item.deskripsi_cp ?? item.catatan_deskripsi;
      const cpText = shouldMergeTeamSlots
        ? (incomingCp && String(incomingCp).trim() ? incomingCp : (existingRow?.capaian_kompetensi ?? undefined))
        : (incomingCp ?? undefined);

      // Hitung Nilai Rapor Final sesuai Otoritas Pengaturan Rapor
      let nilaiRaporFinal: number | null = null;

      if (activeSumberNilai === 'MURNI_CP_MANUAL') {
        // MURNI CP MANUAL: Utamakan nilai rapor murni yang dikirim atau nilai manual guru (bebas rumus)
        nilaiRaporFinal = item.nilai_rapor_final ?? item.nilai ?? nilaiAkhir ?? rataRataSumatif ?? null;
      } else {
        // FORMULA SUMATIF: (Rata-rata Sumatif + Nilai Akhir) / 2
        if (rataRataSumatif !== null && nilaiAkhir !== undefined && nilaiAkhir !== null) {
          nilaiRaporFinal = Number(((rataRataSumatif + nilaiAkhir) / 2).toFixed(2));
        } else if (nilaiAkhir !== undefined && nilaiAkhir !== null) {
          nilaiRaporFinal = nilaiAkhir;
        } else if (rataRataSumatif !== null) {
          nilaiRaporFinal = rataRataSumatif;
        } else {
          // Preservasi nilai As-Is / backfill bila belum ada komponen sumatif
          nilaiRaporFinal = item.nilai_rapor_final ?? item.nilai ?? existingRow?.nilai_rapor_final ?? null;
        }
      }

      const mainNilai = nilaiRaporFinal ?? 0;

      const normVal = (v: unknown): string | number | null => {
        if (v === null || v === undefined) return null;
        if (typeof v === 'number') return Number.isNaN(v) ? null : Number(v.toFixed(2));
        const s = String(v).trim();
        return s === '' ? null : s;
      };

      const afterSnapshot = {
        sumatif_1: effS1,
        sumatif_2: effS2,
        sumatif_3: effS3,
        sumatif_4: effS4,
        sumatif_5: effS5,
        sumatif_6: effS6,
        nilai_akhir_sumatif: nilaiAkhir,
        nilai_rapor_final: nilaiRaporFinal,
        capaian_kompetensi:
          cpText !== undefined
            ? (normVal(cpText) === null ? null : String(cpText))
            : (existingRow?.capaian_kompetensi ?? null),
      };

      const trackedKeys = [
        'sumatif_1',
        'sumatif_2',
        'sumatif_3',
        'sumatif_4',
        'sumatif_5',
        'sumatif_6',
        'nilai_akhir_sumatif',
        'capaian_kompetensi',
      ] as const;

      const existingEffectiveFinal =
        existingRow?.nilai_rapor_final ??
        (existingRow?.nilai !== null && existingRow?.nilai !== undefined && existingRow.nilai > 0
          ? existingRow.nilai
          : null);

      const hasRowChanged = !existingRow
        ? trackedKeys.some((k) => normVal(afterSnapshot[k]) !== null) ||
          normVal(afterSnapshot.nilai_rapor_final) !== null
        : trackedKeys.some((k) => normVal(existingRow?.[k]) !== normVal(afterSnapshot[k])) ||
          normVal(existingEffectiveFinal) !== normVal(afterSnapshot.nilai_rapor_final);

      if (editPolicy.mode === 'REMEDIAL_WINDOW' && hasRowChanged) {
        const siswaMeta = siswaStatusMap.get(item.siswa_id);
        const siswaStatusUpper = String(siswaMeta?.status || '').trim().toUpperCase();
        if (siswaStatusUpper && !['AKTIF', 'ACTIVE'].includes(siswaStatusUpper)) {
          throw new Error(
            `Siswa ${siswaMeta?.nama_siswa || ''} berstatus ${siswaMeta?.status} (sudah lulus/non-aktif) sehingga nilainya dikunci permanen.`
          );
        }
        const prevScore = existingRow?.nilai_rapor_final ?? (existingRow?.nilai && existingRow.nilai > 0 ? existingRow.nilai : null);
        if (editPolicy.remedial_only_incomplete && prevScore !== null && prevScore >= effectiveKkm) {
          throw new Error(
            `Siswa sudah tuntas (nilai ${prevScore} >= KKM ${effectiveKkm}) dan dikunci selama Masa Perbaikan.`
          );
        }
        if (
          editPolicy.remedial_max_score_cap !== null &&
          nilaiRaporFinal !== null &&
          nilaiRaporFinal > editPolicy.remedial_max_score_cap
        ) {
          throw new Error(
            `Nilai hasil perbaikan (${nilaiRaporFinal}) melebihi batas maksimal kebijakan sekolah (${editPolicy.remedial_max_score_cap}).`
          );
        }
      }

      if (editPolicy.mode === 'REMEDIAL_WINDOW' && !hasRowChanged) {
        return null;
      }

      if (hasRowChanged) {
        diffCandidates.push({
          siswaId: item.siswa_id,
          before: existingRow,
          after: afterSnapshot,
          fields: SUMATIF_TRACKED_FIELDS,
        });
      }

      return prisma.nilaiSiswa.upsert({
        where: {
          siswa_id_mapel_id_tahun_pelajaran_id_semester_id: {
            siswa_id: item.siswa_id,
            mapel_id: data.mapel_id,
            tahun_pelajaran_id: data.tahun_pelajaran_id,
            semester_id: data.semester_id,
          },
        },
        update: {
          sumatif_1: effS1,
          sumatif_2: effS2,
          sumatif_3: effS3,
          sumatif_4: effS4,
          sumatif_5: effS5,
          sumatif_6: effS6,
          rata_rata_sumatif: rataRataSumatif,
          nilai_akhir_sumatif: nilaiAkhir,
          ...(saId ? { siswa_akademik_id: saId } : {}),
          ...(activeSumberNilai === 'FORMULA_SUMATIF' || nilaiRaporFinal !== null
            ? { nilai_rapor_final: nilaiRaporFinal, nilai: mainNilai }
            : {}),
          ...(cpText !== undefined
            ? { capaian_kompetensi: cpText, catatan_deskripsi: cpText }
            : {}),
        },
        create: {
          tenant_id: tenantId,
          siswa_id: item.siswa_id,
          siswa_akademik_id: saId,
          mapel_id: data.mapel_id,
          tahun_pelajaran_id: data.tahun_pelajaran_id,
          semester_id: data.semester_id,
          sumatif_1: effS1,
          sumatif_2: effS2,
          sumatif_3: effS3,
          sumatif_4: effS4,
          sumatif_5: effS5,
          sumatif_6: effS6,
          rata_rata_sumatif: rataRataSumatif,
          nilai_akhir_sumatif: nilaiAkhir,
          nilai_rapor_final: nilaiRaporFinal,
          nilai: mainNilai,
          capaian_kompetensi: cpText ?? null,
          catatan_deskripsi: cpText ?? null,
        },
      });
    });

    const filteredOperations = operations.filter((op): op is NonNullable<typeof op> => op !== null);
    const results = filteredOperations.length > 0 ? await prisma.$transaction(filteredOperations) : [];

    // Invalidate leger cache
    void cacheInvalidationService.invalidateRaporCache(tenantId);

    // Record detailed field-level change logs (SSOT Audit Trail)
    try {
      let actorName: string | null = null;
      if (userId) {
        const actorUser = await prisma.user.findUnique({
          where: { id: userId },
          select: { full_name: true },
        });
        actorName = actorUser?.full_name || null;
      }
      const recordedCount = await recordNilaiChangeLogs({
        tenantId,
        tahunPelajaranId: data.tahun_pelajaran_id,
        semesterId: data.semester_id,
        kelasId: data.kelas_id,
        mapelId: data.mapel_id,
        jenisPerubahan: editPolicy.mode === 'REMEDIAL_WINDOW' ? 'REMEDIAL_PASCA_SEMESTER' : 'REGULER',
        alasan:
          data.remedial_reason ||
          (editPolicy.mode === 'REMEDIAL_WINDOW' ? 'Perbaikan nilai pada Masa Perbaikan pasca-semester' : null),
        actor: {
          id: userId,
          name: actorName,
          role: userRoleName || null,
        },
        skipWaNotify: Boolean(data.is_auto_save),
        diffs: diffCandidates,
      });

      // Jika user klik Simpan manual setelah auto-save sempat menyimpan ke DB, kirim 1 ringkasan WA bersih (digabung per siswa+komponen)
      if (!data.is_auto_save && recordedCount === 0 && userId) {
        const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
        const lastManualSave = await prisma.activityLog.findFirst({
          where: {
            tenant_id: tenantId,
            user_id: userId,
            event_type: 'ACADEMIC_NILAI_BATCH_SAVED',
            entity_id: data.kelas_id,
            created_at: { gte: tenMinAgo },
          },
          orderBy: { created_at: 'desc' },
          select: { created_at: true },
        });
        const since = lastManualSave?.created_at && lastManualSave.created_at > tenMinAgo ? lastManualSave.created_at : tenMinAgo;

        const recentLogs = await prisma.nilaiChangeLog.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: data.tahun_pelajaran_id,
            semester_id: data.semester_id,
            kelas_id: data.kelas_id,
            mapel_id: data.mapel_id,
            changed_by_id: userId,
            created_at: { gt: since },
          },
          orderBy: { created_at: 'asc' },
          take: 100,
          select: {
            siswa_id: true,
            komponen: true,
            nilai_lama: true,
            nilai_baru: true,
            jenis_perubahan: true,
            alasan: true,
          },
        });
        const collapsedMap = new Map<
          string,
          { siswa_id: string; komponen: string; nilai_lama: string | null; nilai_baru: string | null; jenis_perubahan: string; alasan: string | null }
        >();
        for (const l of recentLogs) {
          const key = `${l.siswa_id}::${l.komponen}`;
          const existing = collapsedMap.get(key);
          if (!existing) {
            collapsedMap.set(key, { ...l });
          } else {
            existing.nilai_baru = l.nilai_baru;
            if (l.alasan) existing.alasan = l.alasan;
          }
        }
        const netRows = Array.from(collapsedMap.values()).filter((r) => r.nilai_lama !== r.nilai_baru);
        if (netRows.length > 0) {
          void notifySubjectTeachersOnNilaiChange({
            tenantId,
            tahunPelajaranId: data.tahun_pelajaran_id,
            semesterId: data.semester_id,
            kelasId: data.kelas_id,
            mapelId: data.mapel_id,
            jenisPerubahan: (netRows[netRows.length - 1].jenis_perubahan as any) || 'REGULER',
            alasan: data.remedial_reason || netRows[netRows.length - 1].alasan || null,
            actor: { id: userId, name: actorName, role: userRoleName || null },
            rows: netRows.map((l) => ({
              siswa_id: l.siswa_id,
              komponen: l.komponen,
              nilai_lama: l.nilai_lama,
              nilai_baru: l.nilai_baru,
            })),
          }).catch(() => null);
        }
      }
    } catch (auditErr) {
      console.error('[upsertBatchSumatifNilai] Failed to record NilaiChangeLog:', auditErr);
    }

    try {
      const [kelas, mapel] = await Promise.all([
        prisma.kelas.findUnique({ where: { id: data.kelas_id }, select: { nama_kelas: true } }),
        prisma.mapel.findUnique({ where: { id: data.mapel_id }, select: { nama_mapel: true } }),
      ]);
      activityLogService.logEvent({
        event_type: data.is_auto_save ? 'ACADEMIC_NILAI_BATCH_AUTOSAVED' : 'ACADEMIC_NILAI_BATCH_SAVED',
        tenant_id: tenantId,
        user_id: userId ?? null,
        entity: 'NilaiSiswa',
        entity_id: data.kelas_id,
        metadata: {
          kelas_id: data.kelas_id,
          kelas_name: kelas?.nama_kelas,
          mapel_id: data.mapel_id,
          mapel_name: mapel?.nama_mapel,
          total_siswa: data.scores.length,
          active_sumber_nilai: activeSumberNilai,
        },
      });
    } catch (logErr) {
      console.error('[upsertBatchSumatifNilai] Failed to log activity:', logErr);
    }

    return results;
  }


  static async getTeacherProgress(
    tenantId: string,
    user: { id: string; roleName: string },
    params: { tahun_pelajaran_id?: string; semester_id?: string; exclude_non_kbm?: boolean }
  ) {
    const excludeSuffix = params.exclude_non_kbm ? ':excl-nonkbm' : '';
    const cacheKey = `rapor:${tenantId}:progress:guru:v2-jurusan:${user.id}:${params.tahun_pelajaran_id || 'active'}:${params.semester_id || 'active'}${excludeSuffix}`;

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
            total_tasks: 0,
            completed_tasks: 0,
            partial_tasks: 0,
            empty_tasks: 0,
        percentage: 0,
        tasks: []
      };
    }

    let guruId: string | undefined;
    if (user.roleName === 'GURU') {
      const guru = await prisma.guru.findFirst({ where: { tenant_id: tenantId, user_id: user.id } });
      if (guru) guruId = guru.id;
    }

    const whereJadwal: any = { 
      tenant_id: tenantId,
      tahun_pelajaran_id: tp.id,
      semester_id: sem.id,
    };
    if (guruId) {
      whereJadwal.OR = [
        { guru_id: guruId },
        { guru_pelaksana_id: guruId },
        { UnitPengajaran: { is: { guru_id: guruId, is_active: true } } },
      ];
    }

    const kelasIncludeSelect = {
      id: true,
      nama_kelas: true,
      tingkat: true,
      jurusan_id: true,
      Jurusan: {
        select: {
          id: true,
          nama: true,
          kode: true,
          singkatan: true,
          ProgramKeahlian: { select: { id: true, nama: true, kode: true, singkatan: true } },
        },
      },
    };

    let schedules = await prisma.jadwalKBM.findMany({
      where: whereJadwal,
      include: {
        Kelas: { select: kelasIncludeSelect },
        Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
        UnitPengajaran: {
          select: {
            id: true,
            jurusan_id: true,
            nama_unit: true,
            target_sumatif_slot: true,
            Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
          },
        },
      }
    });

    // Fallback jika semester_id di jadwal KBM belum terikat spesifik, tetap kunci pada tahun pelajaran yang sama
    if (schedules.length === 0) {
      schedules = await prisma.jadwalKBM.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          ...(guruId
            ? {
                OR: [
                  { guru_id: guruId },
                  { guru_pelaksana_id: guruId },
                  { UnitPengajaran: { is: { guru_id: guruId, is_active: true } } },
                ],
              }
            : {}),
        },
        include: {
          Kelas: { select: kelasIncludeSelect },
          Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
          UnitPengajaran: {
            select: {
              id: true,
              jurusan_id: true,
              nama_unit: true,
              target_sumatif_slot: true,
              Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
            },
          },
        }
      });
    }

    const teacherUnits = guruId
      ? await prisma.unitPengajaran.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tp.id,
            semester_id: sem.id,
            guru_id: guruId,
            is_active: true,
          },
          include: {
            Kelas: { select: kelasIncludeSelect },
            Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
            Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
          },
          orderBy: [{ urutan: 'asc' }],
        })
      : [];

    let excludedKelasIds = new Set<string>();
    if (params.exclude_non_kbm && schedules.length > 0) {
      const tenantTz = await getTenantTimezone(tenantId);
      const todayLocal = getTenantNowParts(tenantTz).dateStr;
      const excludedPklNonKbm = await resolveExcludedPklNonKbmKelas(tenantId, todayLocal);
      if (guruId) {
        // Pada scope individu guru, seluruh kelas PKL/Non-KBM milik guru dikecualikan walau 100% jadwal guru tsb adalah kelas PKL.
        excludedKelasIds = excludedPklNonKbm.excludedKelasIds;
      } else {
        const scheduledKelasIds = new Set<string>();
        schedules.forEach((s) => {
          if (s.kelas_id) scheduledKelasIds.add(s.kelas_id);
        });
        excludedKelasIds = resolveEffectiveExcludedKelasSet(scheduledKelasIds, excludedPklNonKbm);
      }
    }

    const taskMap = new Map<
      string,
      {
        kelas_id: string;
        nama_kelas: string;
        tingkat: number;
        jurusan_id: string | null;
        kode_jurusan: string | null;
        nama_jurusan: string | null;
        program_keahlian_nama: string | null;
        unit_jurusan_id: string | null;
        unit_kode_jurusan: string | null;
        unit_nama_jurusan: string | null;
        mapel_id: string;
        nama_mapel: string;
        kode_mapel: string | null;
        unit_nama?: string | null;
        target_sumatif_slot?: string | null;
      }
    >();

    const extractTaskJurusanMeta = (kelasObj: any, unitObj?: any) => {
      const kelasJur = kelasObj?.Jurusan || null;
      const pk = kelasJur?.ProgramKeahlian || null;
      const unitJur = unitObj?.Jurusan || null;
      const kelasJurId = kelasObj?.jurusan_id || kelasJur?.id || null;
      const unitJurId = unitObj?.jurusan_id || unitJur?.id || null;

      return {
        jurusan_id: unitJurId || kelasJurId || null,
        kode_jurusan:
          kelasJur?.kode ||
          kelasJur?.singkatan ||
          pk?.kode ||
          pk?.singkatan ||
          unitJur?.kode ||
          unitJur?.singkatan ||
          null,
        nama_jurusan: kelasJur?.nama || pk?.nama || unitJur?.nama || null,
        program_keahlian_nama: pk?.nama || null,
        unit_jurusan_id: unitJurId,
        unit_kode_jurusan: unitJur?.kode || unitJur?.singkatan || null,
        unit_nama_jurusan: unitJur?.nama || null,
      };
    };

    schedules.forEach((s) => {
      if (s.kelas_id && s.mapel_id && s.Kelas && s.Mapel) {
        if (excludedKelasIds.has(s.kelas_id)) {
          return;
        }
        const key = `${s.kelas_id}_${s.mapel_id}`;
        if (!taskMap.has(key)) {
          const jMeta = extractTaskJurusanMeta(s.Kelas, s.UnitPengajaran);
          taskMap.set(key, {
            kelas_id: s.kelas_id,
            nama_kelas: s.Kelas.nama_kelas,
            tingkat: Number(s.Kelas.tingkat) || 10,
            ...jMeta,
            mapel_id: s.mapel_id,
            nama_mapel: s.Mapel.nama_mapel,
            kode_mapel: s.Mapel.kode_mapel
          });
        }
      }
    });

    teacherUnits.forEach((u) => {
      if (u.kelas_id && u.mapel_id && u.Kelas && u.Mapel) {
        if (excludedKelasIds.has(u.kelas_id)) return;
        const key = `${u.kelas_id}_${u.mapel_id}`;
        const existingTask = taskMap.get(key);
        const jMeta = extractTaskJurusanMeta(u.Kelas, u);
        if (!existingTask) {
          taskMap.set(key, {
            kelas_id: u.kelas_id,
            nama_kelas: u.Kelas.nama_kelas,
            tingkat: Number(u.Kelas.tingkat) || 10,
            ...jMeta,
            mapel_id: u.mapel_id,
            nama_mapel: formatMapelUnitLabel(u.Mapel.nama_mapel, u.nama_unit),
            kode_mapel: u.Mapel.kode_mapel,
            unit_nama: u.nama_unit || null,
            target_sumatif_slot: u.target_sumatif_slot || null,
          });
        } else {
          if (!existingTask.unit_jurusan_id && jMeta.unit_jurusan_id) {
            existingTask.jurusan_id = jMeta.jurusan_id;
            existingTask.unit_jurusan_id = jMeta.unit_jurusan_id;
            existingTask.unit_kode_jurusan = jMeta.unit_kode_jurusan;
            existingTask.unit_nama_jurusan = jMeta.unit_nama_jurusan;
          }
          if (!existingTask.unit_nama && u.nama_unit) {
            existingTask.unit_nama = u.nama_unit;
            existingTask.nama_mapel = formatMapelUnitLabel(existingTask.nama_mapel, u.nama_unit);
            existingTask.target_sumatif_slot = u.target_sumatif_slot || existingTask.target_sumatif_slot || null;
          }
        }
      }
    });

    const uniqueTasks = Array.from(taskMap.values()).sort((a, b) => {
      const tingkatDiff = (Number(a.tingkat) || 0) - (Number(b.tingkat) || 0);
      if (tingkatDiff !== 0) return tingkatDiff;
      const kelasDiff = String(a.nama_kelas || '').localeCompare(String(b.nama_kelas || ''), 'id', {
        numeric: true,
        sensitivity: 'base',
      });
      if (kelasDiff !== 0) return kelasDiff;
      return String(a.nama_mapel || '').localeCompare(String(b.nama_mapel || ''), 'id', {
        numeric: true,
        sensitivity: 'base',
      });
    });
    const tz = await getTenantTimezone(tenantId);
    appLogger.info({ tenantId, totalTasks: uniqueTasks.length, tz }, 'Monitoring nilai fetched');

    if (uniqueTasks.length === 0) {
      return {
        total_tasks: 0,
        completed_tasks: 0,
        remedial_tasks: 0,
        partial_tasks: 0,
        empty_tasks: 0,
        percentage: 0,
        tasks: []
      };
    }

    const classIds = Array.from(new Set(uniqueTasks.map(t => t.kelas_id)));
    const mapelIds = Array.from(new Set(uniqueTasks.map(t => t.mapel_id)));
    const students = await prisma.siswa.findMany({
      where: { tenant_id: tenantId, kelas_id: { in: classIds }, status: { in: ['AKTIF', 'ACTIVE', 'Aktif', 'active'] } },
      select: { id: true, kelas_id: true }
    });

    const studentClassMap = new Map<string, string>();
    const studentsPerClass = new Map<string, number>();
    students.forEach(s => {
      if (s.kelas_id) {
        studentClassMap.set(s.id, s.kelas_id);
        studentsPerClass.set(s.kelas_id, (studentsPerClass.get(s.kelas_id) || 0) + 1);
      }
    });

    const [existingNilai, kkmpList, kkmGlobalCfg] = await Promise.all([
      prisma.nilaiSiswa.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          semester_id: sem.id,
          siswa_id: { in: students.map(s => s.id) }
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
        }
      }),
      prisma.kkmp.findMany({
        where: { tenant_id: tenantId, mapel_id: { in: mapelIds } },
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
    const classTingkatMap = new Map<string, number>();
    uniqueTasks.forEach((t) => classTingkatMap.set(t.kelas_id, t.tingkat));

    const completeMap = new Map<string, Set<string>>(); // Lengkap: punya Sumatif Harian (SUM 1..4) DAN Sumatif Akhir
    const anyFilledMap = new Map<string, Set<string>>(); // Minimal punya 1 komponen terisi (mis. baru transfer CBT)
    const missingHarianMap = new Map<string, Set<string>>();
    const missingAkhirMap = new Map<string, Set<string>>();
    const remedialMap = new Map<string, Set<string>>();

    existingNilai.forEach(n => {
      const kelasId = studentClassMap.get(n.siswa_id);
      if (!kelasId || !n.mapel_id || !n.siswa_id) return;

      const tingkat = classTingkatMap.get(kelasId) || 10;
      const kkm = kkmpMap.get(`${n.mapel_id}_${tingkat}`) ?? defaultKkm;
      const evalResult = evaluateStudentNilaiRecord(n, kkm);

      if (evalResult.isAnyFilled) {
        const key = `${kelasId}_${n.mapel_id}`;
        if (!anyFilledMap.has(key)) anyFilledMap.set(key, new Set());
        anyFilledMap.get(key)!.add(n.siswa_id);

        if (evalResult.isComplete) {
          if (!completeMap.has(key)) completeMap.set(key, new Set());
          completeMap.get(key)!.add(n.siswa_id);
        } else {
          if (!evalResult.hasSumatifHarian) {
            if (!missingHarianMap.has(key)) missingHarianMap.set(key, new Set());
            missingHarianMap.get(key)!.add(n.siswa_id);
          }
          if (!evalResult.hasSumatifAkhir) {
            if (!missingAkhirMap.has(key)) missingAkhirMap.set(key, new Set());
            missingAkhirMap.get(key)!.add(n.siswa_id);
          }
        }

        if (evalResult.hasRedScore) {
          if (!remedialMap.has(key)) remedialMap.set(key, new Set());
          remedialMap.get(key)!.add(n.siswa_id);
        }
      }
    });

    let completedTasks = 0;
    let remedialTasks = 0;
    let partialTasks = 0;
    let emptyTasks = 0;

    const detailedTasks = uniqueTasks.map(t => {
      const key = `${t.kelas_id}_${t.mapel_id}`;
      const totalStudents = studentsPerClass.get(t.kelas_id) || 0;
      const completeSet = completeMap.get(key);
      const completeStudents = completeSet ? completeSet.size : 0;
      const anyFilledSet = anyFilledMap.get(key);
      const anyFilledStudents = anyFilledSet ? anyFilledSet.size : 0;
      const missingHarianStudents = missingHarianMap.get(key)?.size || 0;
      const missingAkhirStudents = missingAkhirMap.get(key)?.size || 0;
      const remedialSet = remedialMap.get(key);
      const remedialStudents = remedialSet ? remedialSet.size : 0;
      const kkm = kkmpMap.get(`${t.mapel_id}_${t.tingkat}`) ?? defaultKkm;

      const status = resolveTaskStatus({
        completeStudents,
        totalStudents,
        anyFilledStudents,
        remedialStudents,
      });
      if (status === 'needs_remedial') remedialTasks++;
      else if (status === 'completed') completedTasks++;
      else if (status === 'partial') partialTasks++;
      else emptyTasks++;

      return {
        ...t,
        total_siswa: totalStudents,
        siswa_terisi: completeStudents,
        siswa_terisi_parsial: anyFilledStudents,
        missing_sumatif_harian: missingHarianStudents,
        missing_sumatif_akhir: missingAkhirStudents,
        siswa_remedial: remedialStudents,
        kkm,
        status
      };
    });

    let totalSiswaAll = 0;
    let totalSiswaTerisiAll = 0;
    detailedTasks.forEach(t => {
      totalSiswaAll += t.total_siswa;
      totalSiswaTerisiAll += t.siswa_terisi;
    });

    const totalTasks = uniqueTasks.length;
    // Persentase riil: jika ada siswa yang terisi, hitung proporsi siswa terisi terhadap total siswa
    const percentage = totalSiswaAll > 0 
      ? Number(((totalSiswaTerisiAll / totalSiswaAll) * 100).toFixed(1)) 
      : 0;

        return {
          total_tasks: totalTasks,
          completed_tasks: completedTasks,
          remedial_tasks: remedialTasks,
          partial_tasks: partialTasks,
          empty_tasks: emptyTasks,
          total_siswa: totalSiswaAll,
          siswa_terisi: totalSiswaTerisiAll,
          percentage,
          tasks: detailedTasks
        };
      },
      CACHE_TTL.DYNAMIC
    );
  }

  static async getEditPolicy(
    tenantId: string,
    params: {
      tahun_pelajaran_id: string;
      semester_id?: string;
      kelas_id?: string;
      mapel_id?: string;
    }
  ): Promise<NilaiEditPolicy> {
    return resolveNilaiEditPolicy(
      tenantId,
      params.tahun_pelajaran_id,
      params.semester_id,
      params.kelas_id,
      params.mapel_id
    );
  }

  static async getChangeLogs(
    tenantId: string,
    filter: {
      tahun_pelajaran_id?: string;
      semester_id?: string;
      kelas_id?: string;
      mapel_id?: string;
      siswa_id?: string;
      limit?: number;
    }
  ) {
    const take = Math.min(Math.max(Number(filter.limit) || 100, 1), 500);
    const logs = await prisma.nilaiChangeLog.findMany({
      where: {
        tenant_id: tenantId,
        ...(filter.tahun_pelajaran_id ? { tahun_pelajaran_id: filter.tahun_pelajaran_id } : {}),
        ...(filter.semester_id ? { semester_id: filter.semester_id } : {}),
        ...(filter.kelas_id ? { kelas_id: filter.kelas_id } : {}),
        ...(filter.mapel_id ? { mapel_id: filter.mapel_id } : {}),
        ...(filter.siswa_id ? { siswa_id: filter.siswa_id } : {}),
      },
      include: {
        Siswa: { select: { id: true, nis: true, nama_siswa: true } },
        Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
        Kelas: { select: { id: true, nama_kelas: true } },
      },
      orderBy: { created_at: 'desc' },
      take,
    });

    return logs.map((l) => ({
      id: l.id,
      siswa_id: l.siswa_id,
      nama_siswa: l.Siswa?.nama_siswa || '-',
      nis: l.Siswa?.nis || '-',
      mapel_id: l.mapel_id,
      nama_mapel: l.Mapel?.nama_mapel || '-',
      kelas_id: l.kelas_id,
      nama_kelas: l.Kelas?.nama_kelas || '-',
      komponen: l.komponen,
      nilai_lama: l.nilai_lama,
      nilai_baru: l.nilai_baru,
      jenis_perubahan: l.jenis_perubahan,
      alasan: l.alasan,
      changed_by_name: l.changed_by_name || 'Sistem',
      changed_by_role: l.changed_by_role || '-',
      created_at: l.created_at,
    }));
  }
}
