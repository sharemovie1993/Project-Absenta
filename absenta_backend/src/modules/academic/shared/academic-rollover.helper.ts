import type { Prisma } from '@prisma/client';

export interface AcademicRolloverParams {
  tenantId: string;
  sourceTpId: string;
  sourceSemId: string;
  targetTpId: string;
  targetSemId: string;
  /** True untuk transisi lintas Tahun Pelajaran agar StrukturKurikulum level Tapel (semester_id = null) ikut disalin. */
  includeTapelLevelStruktur?: boolean;
  includeGuruMapel?: boolean;
  includeTimeOff?: boolean;
}

export interface AcademicRolloverResult {
  clonedStrukturCount: number;
  clonedGuruMapelCount: number;
  clonedUnitCount: number;
  clonedTimeOffCount: number;
  unitIdMap: Map<string, string>;
}

/**
 * SSOT helper untuk menyalin StrukturKurikulum, GuruMapel + UnitPengajaran,
 * dan GuruTimeOff antar periode akademik secara atomik dan idempoten.
 */
export async function rolloverKurikulumAndPlotting(
  tx: Prisma.TransactionClient,
  params: AcademicRolloverParams
): Promise<AcademicRolloverResult> {
  const {
    tenantId,
    sourceTpId,
    sourceSemId,
    targetTpId,
    targetSemId,
    includeTapelLevelStruktur = false,
    includeGuruMapel = true,
    includeTimeOff = true,
  } = params;

  let clonedStrukturCount = 0;
  let clonedGuruMapelCount = 0;
  let clonedUnitCount = 0;
  let clonedTimeOffCount = 0;
  const unitIdMap = new Map<string, string>();

  // 1. Rollover StrukturKurikulum (Tapel-level &/atau semester-spesifik)
  const strukturWhere: Prisma.StrukturKurikulumWhereInput = {
    tenant_id: tenantId,
    tahun_pelajaran_id: sourceTpId,
    is_active: true,
    ...(includeTapelLevelStruktur
      ? { OR: [{ semester_id: sourceSemId }, { semester_id: null }] }
      : { semester_id: sourceSemId }),
  };

  const [sourceStruktur, existingTargetStruktur] = await Promise.all([
    tx.strukturKurikulum.findMany({ where: strukturWhere }),
    tx.strukturKurikulum.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: targetTpId,
      },
      select: { mapel_id: true, tingkat: true, jurusan_id: true, semester_id: true },
    }),
  ]);

  const strukturKey = (s: {
    mapel_id: string;
    tingkat: number;
    jurusan_id: string | null;
    semester_id: string | null;
  }) => `${s.mapel_id}::${s.tingkat}::${s.jurusan_id || 'null'}::${s.semester_id || 'null'}`;

  const existingStrukturKeys = new Set(existingTargetStruktur.map(strukturKey));
  const strukturToCreate = sourceStruktur
    .map((s) => {
      const mappedSemId = s.semester_id ? targetSemId : null;
      return {
        tenant_id: tenantId,
        mapel_id: s.mapel_id,
        tahun_pelajaran_id: targetTpId,
        semester_id: mappedSemId,
        tingkat: s.tingkat,
        jurusan_id: s.jurusan_id,
        jp_per_minggu: s.jp_per_minggu,
        kelompok: s.kelompok,
        urutan: s.urutan,
        is_active: s.is_active,
      };
    })
    .filter((s) => {
      const key = strukturKey(s);
      if (existingStrukturKeys.has(key)) return false;
      existingStrukturKeys.add(key);
      return true;
    });

  if (strukturToCreate.length > 0) {
    const createdStruktur = await tx.strukturKurikulum.createMany({
      data: strukturToCreate,
      skipDuplicates: true,
    });
    clonedStrukturCount = createdStruktur.count;
  }

  // 2. Rollover Ploting Guru (GuruMapel + UnitPengajaran)
  if (includeGuruMapel) {
    const [sourceGuruMapels, existingTargetGuruMapels] = await Promise.all([
      tx.guruMapel.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: sourceTpId,
          semester_id: sourceSemId,
        },
        include: {
          UnitPengajaran: { orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }] },
        },
      }),
      tx.guruMapel.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: targetTpId,
          semester_id: targetSemId,
        },
        include: {
          UnitPengajaran: { orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }] },
        },
      }),
    ]);

    const gmKey = (g: {
      guru_id: string;
      mapel_id: string;
      kelas_id: string | null;
      jurusan_id: string | null;
    }) => `${g.guru_id}::${g.mapel_id}::${g.kelas_id || 'null'}::${g.jurusan_id || 'null'}`;

    const targetGmByKey = new Map(existingTargetGuruMapels.map((g) => [gmKey(g), g]));

    for (const srcGm of sourceGuruMapels) {
      let targetGm = targetGmByKey.get(gmKey(srcGm));

      if (!targetGm) {
        targetGm = await tx.guruMapel.create({
          data: {
            tenant_id: tenantId,
            guru_id: srcGm.guru_id,
            mapel_id: srcGm.mapel_id,
            kelas_id: srcGm.kelas_id,
            jurusan_id: srcGm.jurusan_id,
            tahun_pelajaran_id: targetTpId,
            semester_id: targetSemId,
            teaching_mode: srcGm.teaching_mode,
          },
          include: {
            UnitPengajaran: { orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }] },
          },
        });
        targetGmByKey.set(gmKey(targetGm), targetGm);
        clonedGuruMapelCount += 1;
      }

      const existingTargetUnits = targetGm.UnitPengajaran || [];
      for (const srcUnit of srcGm.UnitPengajaran || []) {
        const matchedUnit = existingTargetUnits.find(
          (tu) =>
            tu.guru_id === srcUnit.guru_id &&
            tu.urutan === srcUnit.urutan &&
            (tu.nama_unit || '') === (srcUnit.nama_unit || '')
        );
        if (matchedUnit) {
          unitIdMap.set(srcUnit.id, matchedUnit.id);
        } else {
          const createdUnit = await tx.unitPengajaran.create({
            data: {
              tenant_id: tenantId,
              tahun_pelajaran_id: targetTpId,
              semester_id: targetSemId,
              guru_mapel_id: targetGm.id,
              mapel_id: srcUnit.mapel_id,
              kelas_id: srcUnit.kelas_id,
              jurusan_id: srcUnit.jurusan_id,
              nama_unit: srcUnit.nama_unit,
              guru_id: srcUnit.guru_id,
              jp_alokasi: srcUnit.jp_alokasi,
              target_sumatif_slot: srcUnit.target_sumatif_slot,
              urutan: srcUnit.urutan,
              is_active: srcUnit.is_active,
            },
          });
          unitIdMap.set(srcUnit.id, createdUnit.id);
          existingTargetUnits.push(createdUnit);
          clonedUnitCount += 1;
        }
      }
    }
  }

  // 3. Rollover GuruTimeOff
  if (includeTimeOff) {
    const [sourceTimeOffs, existingTargetTimeOffs] = await Promise.all([
      tx.guruTimeOff.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: sourceTpId,
          semester_id: sourceSemId,
        },
      }),
      tx.guruTimeOff.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: targetTpId,
          semester_id: targetSemId,
        },
        select: { guru_id: true, hari: true, slot_index: true },
      }),
    ]);

    const existingTimeOffKeys = new Set(
      existingTargetTimeOffs.map((t) => `${t.guru_id}::${t.hari}::${t.slot_index ?? 'ALL'}`)
    );
    const timeOffsToCreate = sourceTimeOffs
      .filter((t) => !existingTimeOffKeys.has(`${t.guru_id}::${t.hari}::${t.slot_index ?? 'ALL'}`))
      .map((t) => ({
        tenant_id: tenantId,
        guru_id: t.guru_id,
        tahun_pelajaran_id: targetTpId,
        semester_id: targetSemId,
        hari: t.hari,
        slot_index: t.slot_index,
        keterangan: t.keterangan,
      }));

    if (timeOffsToCreate.length > 0) {
      const createdTimeOffs = await tx.guruTimeOff.createMany({
        data: timeOffsToCreate,
        skipDuplicates: true,
      });
      clonedTimeOffCount = createdTimeOffs.count;
    }
  }

  return {
    clonedStrukturCount,
    clonedGuruMapelCount,
    clonedUnitCount,
    clonedTimeOffCount,
    unitIdMap,
  };
}
