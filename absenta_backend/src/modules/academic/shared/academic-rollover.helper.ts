import type { Prisma } from '@prisma/client';

export type WaliKelasRolloverMode = 'SKIP' | 'CARRY_OVER' | 'FOLLOW_CLASS';

export interface RolloverOrganizationalParams {
  tenantId: string;
  sourceTpId: string;
  targetTpId: string;
  waliKelasMode: WaliKelasRolloverMode;
  includeOtherPositions?: boolean;
  classMapping?: Array<{ fromKelasId: string; toKelasId: string }>;
}

/**
 * Rollover seluruh penugasan Struktur Organisasi (OrganizationalAssignment) saat transisi Tapel:
 * - Posisi WALIKELAS mengikuti `waliKelasMode` (SKIP | CARRY_OVER | FOLLOW_CLASS)
 * - Seluruh posisi struktural lainnya (Waka, Kaprog, Pembina, Kepala Lab, dll.)
 *   dipertahankan ke Tapel baru bila `includeOtherPositions = true` (default)
 *   agar dapat langsung disesuaikan di Tapel baru tanpa input ulang dari nol.
 */
export async function rolloverOrganizationalAssignments(
  tx: Prisma.TransactionClient,
  params: RolloverOrganizationalParams
): Promise<number> {
  const {
    tenantId,
    sourceTpId,
    targetTpId,
    waliKelasMode,
    includeOtherPositions = true,
    classMapping = [],
  } = params;

  const [waliPos, sourceAssignments] = await Promise.all([
    tx.organizationalPosition.findFirst({
      where: { tenant_id: tenantId, code: 'WALIKELAS' },
      select: { id: true },
    }),
    tx.organizationalAssignment.findMany({
      where: {
        tenant_id: tenantId,
        is_active: true,
        OR: [{ tahun_pelajaran_id: sourceTpId }, { tahun_pelajaran_id: null }],
      },
      select: {
        id: true,
        position_id: true,
        user_id: true,
        kelas_id: true,
        unit_id: true,
        is_leader: true,
        assignment_flag: true,
        custom_title: true,
      },
    }),
  ]);

  // Nonaktifkan penugasan aktif milik Tapel lama agar tidak terbaca ganda di Tapel baru
  await tx.organizationalAssignment.updateMany({
    where: {
      tenant_id: tenantId,
      tahun_pelajaran_id: sourceTpId,
      is_active: true,
    },
    data: { is_active: false },
  });

  if (sourceAssignments.length === 0) return 0;

  const existingTarget = await tx.organizationalAssignment.findMany({
    where: {
      tenant_id: tenantId,
      tahun_pelajaran_id: targetTpId,
      is_active: true,
    },
    select: { position_id: true, user_id: true, kelas_id: true, unit_id: true },
  });

  const occupiedWaliKelasIds = new Set(
    existingTarget
      .filter((e) => waliPos && e.position_id === waliPos.id && e.kelas_id)
      .map((e) => e.kelas_id as string)
  );
  const existingOtherKeys = new Set(
    existingTarget.map(
      (e) => `${e.position_id}::${e.user_id}::${e.kelas_id || 'null'}::${e.unit_id || 'null'}`
    )
  );

  const classMap = new Map(classMapping.map((m) => [m.fromKelasId, m.toKelasId]));
  let createdCount = 0;

  for (const src of sourceAssignments) {
    const isWaliKelas = Boolean(waliPos && src.position_id === waliPos.id);

    if (isWaliKelas) {
      if (waliKelasMode === 'SKIP' || !src.kelas_id) continue;
      const targetKelasId =
        waliKelasMode === 'FOLLOW_CLASS' ? classMap.get(src.kelas_id) || null : src.kelas_id;
      if (!targetKelasId || targetKelasId === 'LULUS' || occupiedWaliKelasIds.has(targetKelasId)) {
        continue;
      }

      await tx.organizationalAssignment.create({
        data: {
          tenant_id: tenantId,
          position_id: src.position_id,
          user_id: src.user_id,
          kelas_id: targetKelasId,
          unit_id: src.unit_id,
          tahun_pelajaran_id: targetTpId,
          is_active: true,
          is_leader: src.is_leader,
          assignment_flag: src.assignment_flag,
          custom_title: src.custom_title,
        },
      });
      occupiedWaliKelasIds.add(targetKelasId);
      createdCount += 1;
      continue;
    }

    if (!includeOtherPositions) continue;
    const otherKey = `${src.position_id}::${src.user_id}::${src.kelas_id || 'null'}::${src.unit_id || 'null'}`;
    if (existingOtherKeys.has(otherKey)) continue;

    await tx.organizationalAssignment.create({
      data: {
        tenant_id: tenantId,
        position_id: src.position_id,
        user_id: src.user_id,
        kelas_id: src.kelas_id,
        unit_id: src.unit_id,
        tahun_pelajaran_id: targetTpId,
        is_active: true,
        is_leader: src.is_leader,
        assignment_flag: src.assignment_flag,
        custom_title: src.custom_title,
      },
    });
    existingOtherKeys.add(otherKey);
    createdCount += 1;
  }

  return createdCount;
}

export interface AcademicRolloverParams {
  tenantId: string;
  sourceTpId: string;
  sourceSemId: string;
  targetTpId: string;
  targetSemId: string;
  /** True untuk transisi lintas Tahun Pelajaran agar konfigurasi level Tapel (StrukturKurikulum, BK, Hubin, KOSP) ikut disalin. */
  includeTapelLevelStruktur?: boolean;
  includeGuruMapel?: boolean;
  includeTimeOff?: boolean;
}

export interface AcademicRolloverResult {
  clonedStrukturCount: number;
  clonedGuruMapelCount: number;
  clonedUnitCount: number;
  clonedTimeOffCount: number;
  clonedConfigCount: number;
  unitIdMap: Map<string, string>;
}

/**
 * SSOT helper untuk menyalin konfigurasi & penugasan akademik lintas modul
 * (StrukturKurikulum, GuruMapel + UnitPengajaran, GuruTimeOff, RaporSetting,
 * JadwalPiketGuru, JadwalKegiatan, MapelPeriodeAlias, KetarunaanSkemaConfig,
 * EkologiConfig, serta config level Tapel: BkPlotingKelas, BkSnbpConfig,
 * HubinSetting, SettingDeskripsiPkl, KospConfig) secara atomik dan idempoten.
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

  const unitIdMap = new Map<string, string>();

  const clonedStrukturCount = await rolloverStrukturKurikulum(tx, {
    tenantId,
    sourceTpId,
    sourceSemId,
    targetTpId,
    targetSemId,
    includeTapelLevel: includeTapelLevelStruktur,
  });

  const { clonedGuruMapelCount, clonedUnitCount } = includeGuruMapel
    ? await rolloverGuruMapelAndUnits(tx, {
        tenantId,
        sourceTpId,
        sourceSemId,
        targetTpId,
        targetSemId,
        unitIdMap,
      })
    : { clonedGuruMapelCount: 0, clonedUnitCount: 0 };

  const clonedTimeOffCount = includeTimeOff
    ? await rolloverGuruTimeOff(tx, {
        tenantId,
        sourceTpId,
        sourceSemId,
        targetTpId,
        targetSemId,
      })
    : 0;

  let clonedConfigCount = 0;
  clonedConfigCount += await rolloverRaporSetting(tx, params);
  clonedConfigCount += await rolloverJadwalPiketGuru(tx, params);
  clonedConfigCount += await rolloverJadwalKegiatan(tx, params, includeTapelLevelStruktur);
  clonedConfigCount += await rolloverMapelPeriodeAlias(tx, params, includeTapelLevelStruktur);
  clonedConfigCount += await rolloverKetarunaanSkemaConfig(tx, params, includeTapelLevelStruktur);
  clonedConfigCount += await rolloverEkologiConfig(tx, params);

  if (includeTapelLevelStruktur) {
    clonedConfigCount += await rolloverTapelLevelConfigs(tx, {
      tenantId,
      sourceTpId,
      targetTpId,
    });
  }

  return {
    clonedStrukturCount,
    clonedGuruMapelCount,
    clonedUnitCount,
    clonedTimeOffCount,
    clonedConfigCount,
    unitIdMap,
  };
}

async function rolloverStrukturKurikulum(
  tx: Prisma.TransactionClient,
  p: {
    tenantId: string;
    sourceTpId: string;
    sourceSemId: string;
    targetTpId: string;
    targetSemId: string;
    includeTapelLevel: boolean;
  }
): Promise<number> {
  const [sourceRows, existingRows] = await Promise.all([
    tx.strukturKurikulum.findMany({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.sourceTpId,
        is_active: true,
        ...(p.includeTapelLevel
          ? { OR: [{ semester_id: p.sourceSemId }, { semester_id: null }] }
          : { semester_id: p.sourceSemId }),
      },
    }),
    tx.strukturKurikulum.findMany({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.targetTpId },
      select: { mapel_id: true, tingkat: true, jurusan_id: true, semester_id: true },
    }),
  ]);

  const toKey = (s: {
    mapel_id: string;
    tingkat: number;
    jurusan_id: string | null;
    semester_id: string | null;
  }) => `${s.mapel_id}::${s.tingkat}::${s.jurusan_id || 'null'}::${s.semester_id || 'null'}`;

  const existingKeys = new Set(existingRows.map(toKey));
  const toCreate = sourceRows
    .map((s) => ({
      tenant_id: p.tenantId,
      mapel_id: s.mapel_id,
      tahun_pelajaran_id: p.targetTpId,
      semester_id: s.semester_id ? p.targetSemId : null,
      tingkat: s.tingkat,
      jurusan_id: s.jurusan_id,
      jp_per_minggu: s.jp_per_minggu,
      kelompok: s.kelompok,
      urutan: s.urutan,
      is_active: s.is_active,
    }))
    .filter((s) => {
      const k = toKey(s);
      if (existingKeys.has(k)) return false;
      existingKeys.add(k);
      return true;
    });

  if (toCreate.length === 0) return 0;
  const res = await tx.strukturKurikulum.createMany({ data: toCreate, skipDuplicates: true });
  return res.count;
}

async function rolloverGuruMapelAndUnits(
  tx: Prisma.TransactionClient,
  p: {
    tenantId: string;
    sourceTpId: string;
    sourceSemId: string;
    targetTpId: string;
    targetSemId: string;
    unitIdMap: Map<string, string>;
  }
): Promise<{ clonedGuruMapelCount: number; clonedUnitCount: number }> {
  const [sourceGuruMapels, existingTargetGuruMapels] = await Promise.all([
    tx.guruMapel.findMany({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.sourceTpId,
        semester_id: p.sourceSemId,
      },
      include: {
        UnitPengajaran: { orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }] },
      },
    }),
    tx.guruMapel.findMany({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.targetTpId,
        semester_id: p.targetSemId,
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
  let clonedGuruMapelCount = 0;
  let clonedUnitCount = 0;

  for (const srcGm of sourceGuruMapels) {
    let targetGm = targetGmByKey.get(gmKey(srcGm));

    if (!targetGm) {
      targetGm = await tx.guruMapel.create({
        data: {
          tenant_id: p.tenantId,
          guru_id: srcGm.guru_id,
          mapel_id: srcGm.mapel_id,
          kelas_id: srcGm.kelas_id,
          jurusan_id: srcGm.jurusan_id,
          tahun_pelajaran_id: p.targetTpId,
          semester_id: p.targetSemId,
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
        p.unitIdMap.set(srcUnit.id, matchedUnit.id);
      } else {
        const createdUnit = await tx.unitPengajaran.create({
          data: {
            tenant_id: p.tenantId,
            tahun_pelajaran_id: p.targetTpId,
            semester_id: p.targetSemId,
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
        p.unitIdMap.set(srcUnit.id, createdUnit.id);
        existingTargetUnits.push(createdUnit);
        clonedUnitCount += 1;
      }
    }
  }

  return { clonedGuruMapelCount, clonedUnitCount };
}

async function rolloverGuruTimeOff(
  tx: Prisma.TransactionClient,
  p: {
    tenantId: string;
    sourceTpId: string;
    sourceSemId: string;
    targetTpId: string;
    targetSemId: string;
  }
): Promise<number> {
  const [sourceRows, existingRows] = await Promise.all([
    tx.guruTimeOff.findMany({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.sourceTpId,
        semester_id: p.sourceSemId,
      },
    }),
    tx.guruTimeOff.findMany({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.targetTpId,
        semester_id: p.targetSemId,
      },
      select: { guru_id: true, hari: true, slot_index: true },
    }),
  ]);

  const existingKeys = new Set(
    existingRows.map((t) => `${t.guru_id}::${t.hari}::${t.slot_index ?? 'ALL'}`)
  );
  const toCreate = sourceRows
    .filter((t) => !existingKeys.has(`${t.guru_id}::${t.hari}::${t.slot_index ?? 'ALL'}`))
    .map((t) => ({
      tenant_id: p.tenantId,
      guru_id: t.guru_id,
      tahun_pelajaran_id: p.targetTpId,
      semester_id: p.targetSemId,
      hari: t.hari,
      slot_index: t.slot_index,
      keterangan: t.keterangan,
    }));

  if (toCreate.length === 0) return 0;
  const res = await tx.guruTimeOff.createMany({ data: toCreate, skipDuplicates: true });
  return res.count;
}

async function rolloverRaporSetting(
  tx: Prisma.TransactionClient,
  p: AcademicRolloverParams
): Promise<number> {
  const [sourceSetting, existingTarget] = await Promise.all([
    tx.raporSetting.findFirst({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.sourceTpId,
        semester_id: p.sourceSemId,
      },
    }),
    tx.raporSetting.findFirst({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.targetTpId,
        semester_id: p.targetSemId,
      },
      select: { id: true },
    }),
  ]);

  if (!sourceSetting || existingTarget) return 0;

  await tx.raporSetting.create({
    data: {
      tenant_id: p.tenantId,
      tahun_pelajaran_id: p.targetTpId,
      semester_id: p.targetSemId,
      tempat_terbit: sourceSetting.tempat_terbit,
      // Tanggal rapor/pleno dikosongkan agar admin mengisi tanggal periode baru
      tanggal_rapor: null,
      tanggal_rapor_p5: null,
      tanggal_rapor_pts: null,
      tanggal_pleno: null,
      tanggal_kelulusan: null,
      kepsek_status: sourceSetting.kepsek_status,
      kepsek_nama: sourceSetting.kepsek_nama,
      kepsek_nip: sourceSetting.kepsek_nip,
      ukuran_kertas: sourceSetting.ukuran_kertas,
      tampilkan_kop: sourceSetting.tampilkan_kop,
      tampilkan_qr: sourceSetting.tampilkan_qr,
      tampilkan_kokurikuler: sourceSetting.tampilkan_kokurikuler,
      kokurikuler_per_tingkat: sourceSetting.kokurikuler_per_tingkat ?? undefined,
      mode_cetak_rapor: sourceSetting.mode_cetak_rapor,
      sumber_nilai_rapor: sourceSetting.sumber_nilai_rapor,
      require_module_lock_for_print: sourceSetting.require_module_lock_for_print,
    },
  });
  return 1;
}

async function rolloverJadwalPiketGuru(
  tx: Prisma.TransactionClient,
  p: AcademicRolloverParams
): Promise<number> {
  const [sourceRows, existingRows] = await Promise.all([
    tx.jadwalPiketGuru.findMany({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.sourceTpId,
        semester_id: p.sourceSemId,
      },
    }),
    tx.jadwalPiketGuru.findMany({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.targetTpId,
        semester_id: p.targetSemId,
      },
      select: { guru_id: true, hari: true, pos_piket: true, slot_mulai: true },
    }),
  ]);

  const toKey = (r: {
    guru_id: string;
    hari: string;
    pos_piket: string | null;
    slot_mulai: number | null;
  }) => `${r.guru_id}::${r.hari}::${r.pos_piket || ''}::${r.slot_mulai ?? ''}`;

  const existingKeys = new Set(existingRows.map(toKey));
  const toCreate = sourceRows
    .filter((r) => !existingKeys.has(toKey(r)))
    .map((r) => ({
      tenant_id: p.tenantId,
      tahun_pelajaran_id: p.targetTpId,
      semester_id: p.targetSemId,
      guru_id: r.guru_id,
      hari: r.hari,
      pos_piket: r.pos_piket,
      slot_mulai: r.slot_mulai,
      slot_selesai: r.slot_selesai,
      jam_mulai: r.jam_mulai,
      jam_selesai: r.jam_selesai,
      catatan: r.catatan,
    }));

  if (toCreate.length === 0) return 0;
  const res = await tx.jadwalPiketGuru.createMany({ data: toCreate, skipDuplicates: true });
  return res.count;
}

async function rolloverJadwalKegiatan(
  tx: Prisma.TransactionClient,
  p: AcademicRolloverParams,
  includeTapelLevel: boolean
): Promise<number> {
  const [sourceRows, existingRows] = await Promise.all([
    tx.jadwalKegiatan.findMany({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.sourceTpId,
        aktif: true,
        ...(includeTapelLevel
          ? { OR: [{ semester_id: p.sourceSemId }, { semester_id: null }] }
          : { semester_id: p.sourceSemId }),
      },
    }),
    tx.jadwalKegiatan.findMany({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.targetTpId },
      select: { nama: true, jenis_kegiatan: true, waktu_mulai: true, semester_id: true },
    }),
  ]);

  const toKey = (r: {
    nama: string;
    jenis_kegiatan: string;
    waktu_mulai: string;
    semester_id: string | null;
  }) => `${r.nama}::${r.jenis_kegiatan}::${r.waktu_mulai}::${r.semester_id || 'null'}`;

  const existingKeys = new Set(existingRows.map(toKey));
  const toCreate = sourceRows
    .map((r) => ({
      tenant_id: p.tenantId,
      nama: r.nama,
      jenis_kegiatan: r.jenis_kegiatan,
      hari: r.hari,
      waktu_mulai: r.waktu_mulai,
      waktu_selesai: r.waktu_selesai,
      target_semua_kelas: r.target_semua_kelas,
      target_kelas_ids: r.target_kelas_ids,
      berlaku_mulai: r.berlaku_mulai,
      berlaku_sampai: r.berlaku_sampai,
      tahun_pelajaran_id: p.targetTpId,
      semester_id: r.semester_id ? p.targetSemId : null,
      aktif: r.aktif,
      dibuat_oleh: r.dibuat_oleh,
    }))
    .filter((r) => {
      const k = toKey(r);
      if (existingKeys.has(k)) return false;
      existingKeys.add(k);
      return true;
    });

  if (toCreate.length === 0) return 0;
  const res = await tx.jadwalKegiatan.createMany({ data: toCreate, skipDuplicates: true });
  return res.count;
}

async function rolloverMapelPeriodeAlias(
  tx: Prisma.TransactionClient,
  p: AcademicRolloverParams,
  includeTapelLevel: boolean
): Promise<number> {
  const [sourceRows, existingRows] = await Promise.all([
    tx.mapelPeriodeAlias.findMany({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.sourceTpId,
        ...(includeTapelLevel
          ? { OR: [{ semester_id: p.sourceSemId }, { semester_id: null }] }
          : { semester_id: p.sourceSemId }),
      },
    }),
    tx.mapelPeriodeAlias.findMany({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.targetTpId },
      select: { mapel_id: true, tingkat: true, semester_id: true },
    }),
  ]);

  const toKey = (r: { mapel_id: string; tingkat: number | null; semester_id: string | null }) =>
    `${r.mapel_id}::${r.tingkat ?? 'ALL'}::${r.semester_id || 'null'}`;

  const existingKeys = new Set(existingRows.map(toKey));
  const toCreate = sourceRows
    .map((r) => ({
      tenant_id: p.tenantId,
      mapel_id: r.mapel_id,
      tahun_pelajaran_id: p.targetTpId,
      semester_id: r.semester_id ? p.targetSemId : null,
      tingkat: r.tingkat,
      nama_mapel: r.nama_mapel,
      kode_mapel: r.kode_mapel,
      catatan: r.catatan,
    }))
    .filter((r) => {
      const k = toKey(r);
      if (existingKeys.has(k)) return false;
      existingKeys.add(k);
      return true;
    });

  if (toCreate.length === 0) return 0;
  const res = await tx.mapelPeriodeAlias.createMany({ data: toCreate, skipDuplicates: true });
  return res.count;
}

async function rolloverKetarunaanSkemaConfig(
  tx: Prisma.TransactionClient,
  p: AcademicRolloverParams,
  includeTapelLevel: boolean
): Promise<number> {
  const [sourceRows, existingRows] = await Promise.all([
    tx.ketarunaanSkemaConfig.findMany({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.sourceTpId,
        ...(includeTapelLevel
          ? { OR: [{ semester_id: p.sourceSemId }, { semester_id: null }] }
          : { semester_id: p.sourceSemId }),
      },
    }),
    tx.ketarunaanSkemaConfig.findMany({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.targetTpId },
      select: { jurusan_id: true, semester_id: true },
    }),
  ]);

  const toKey = (r: { jurusan_id: string | null; semester_id: string | null }) =>
    `${r.jurusan_id || 'null'}::${r.semester_id || 'null'}`;

  const existingKeys = new Set(existingRows.map(toKey));
  const toCreate = sourceRows
    .map((r) => ({
      tenant_id: p.tenantId,
      tahun_pelajaran_id: p.targetTpId,
      semester_id: r.semester_id ? p.targetSemId : null,
      jurusan_id: r.jurusan_id,
      mode_pelatihan: r.mode_pelatihan,
      bobot_samapta: r.bobot_samapta,
      bobot_pbb: r.bobot_pbb,
      bobot_disiplin: r.bobot_disiplin,
      bobot_mental: r.bobot_mental,
    }))
    .filter((r) => {
      const k = toKey(r);
      if (existingKeys.has(k)) return false;
      existingKeys.add(k);
      return true;
    });

  if (toCreate.length === 0) return 0;
  const res = await tx.ketarunaanSkemaConfig.createMany({ data: toCreate, skipDuplicates: true });
  return res.count;
}

async function rolloverEkologiConfig(
  tx: Prisma.TransactionClient,
  p: AcademicRolloverParams
): Promise<number> {
  const [sourceRow, existingTarget] = await Promise.all([
    tx.ekologiConfig.findFirst({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.sourceTpId,
        semester_id: p.sourceSemId,
      },
    }),
    tx.ekologiConfig.findFirst({
      where: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.targetTpId,
        semester_id: p.targetSemId,
      },
      select: { id: true },
    }),
  ]);

  if (!sourceRow || existingTarget) return 0;

  await tx.ekologiConfig.create({
    data: {
      tenant_id: p.tenantId,
      tahun_pelajaran_id: p.targetTpId,
      semester_id: p.targetSemId,
      is_enabled: sourceRow.is_enabled,
      bobot_aksi: sourceRow.bobot_aksi,
      bobot_zona: sourceRow.bobot_zona,
      bobot_sampah: sourceRow.bobot_sampah,
      bobot_tanaman: sourceRow.bobot_tanaman,
      target_aksi_sem: sourceRow.target_aksi_sem,
      target_sampah_kg: sourceRow.target_sampah_kg,
      sk_tim_nomor: sourceRow.sk_tim_nomor,
      koordinator_guru_id: sourceRow.koordinator_guru_id,
    },
  });
  return 1;
}

async function rolloverTapelLevelConfigs(
  tx: Prisma.TransactionClient,
  p: { tenantId: string; sourceTpId: string; targetTpId: string }
): Promise<number> {
  let count = 0;

  // 1. BkPlotingKelas
  const [sourceBk, existingBk] = await Promise.all([
    tx.bkPlotingKelas.findMany({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.sourceTpId },
    }),
    tx.bkPlotingKelas.findMany({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.targetTpId },
      select: { guru_id: true, kelas_id: true },
    }),
  ]);
  const bkKeys = new Set(existingBk.map((b) => `${b.guru_id}::${b.kelas_id}`));
  const bkToCreate = sourceBk
    .filter((b) => !bkKeys.has(`${b.guru_id}::${b.kelas_id}`))
    .map((b) => ({
      tenant_id: p.tenantId,
      tahun_pelajaran_id: p.targetTpId,
      guru_id: b.guru_id,
      kelas_id: b.kelas_id,
      catatan: b.catatan,
      created_by: b.created_by,
    }));
  if (bkToCreate.length > 0) {
    const res = await tx.bkPlotingKelas.createMany({ data: bkToCreate, skipDuplicates: true });
    count += res.count;
  }

  // 2. BkSnbpConfig
  const [sourceSnbp, existingSnbp] = await Promise.all([
    tx.bkSnbpConfig.findFirst({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.sourceTpId },
    }),
    tx.bkSnbpConfig.findFirst({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.targetTpId },
      select: { id: true },
    }),
  ]);
  if (sourceSnbp && !existingSnbp) {
    await tx.bkSnbpConfig.create({
      data: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.targetTpId,
        jenjang_mode: sourceSnbp.jenjang_mode,
        akreditasi: sourceSnbp.akreditasi,
        kuota_persen: sourceSnbp.kuota_persen,
        bonus_erapor_persen: sourceSnbp.bonus_erapor_persen,
        rentang_semester: sourceSnbp.rentang_semester,
        include_pkl: sourceSnbp.include_pkl,
        avg_method: sourceSnbp.avg_method,
        cadangan_buffer: sourceSnbp.cadangan_buffer,
        exclude_kasus_berat: sourceSnbp.exclude_kasus_berat,
        is_locked: false,
      },
    });
    count += 1;
  }

  // 3. HubinSetting
  const [sourceHubin, existingHubin] = await Promise.all([
    tx.hubinSetting.findFirst({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.sourceTpId },
    }),
    tx.hubinSetting.findFirst({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.targetTpId },
      select: { id: true },
    }),
  ]);
  if (sourceHubin && !existingHubin) {
    await tx.hubinSetting.create({
      data: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.targetTpId,
        assessment_mode: sourceHubin.assessment_mode,
        weight_dudi: sourceHubin.weight_dudi,
        weight_laporan: sourceHubin.weight_laporan,
        weight_sidang: sourceHubin.weight_sidang,
        nomor_surat_sertifikat: null,
        tanggal_terbit: null,
        durasi_jp: sourceHubin.durasi_jp,
        tempat_terbit: sourceHubin.tempat_terbit,
        penandatangan_nama: sourceHubin.penandatangan_nama,
        penandatangan_nip: sourceHubin.penandatangan_nip,
        visit_cycle_target: sourceHubin.visit_cycle_target,
      },
    });
    count += 1;
  }

  // 4. SettingDeskripsiPkl
  const [sourcePklDesc, existingPklDesc] = await Promise.all([
    tx.settingDeskripsiPkl.findMany({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.sourceTpId },
    }),
    tx.settingDeskripsiPkl.findMany({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.targetTpId },
      select: { mitra_id: true, jurusan_id: true },
    }),
  ]);
  const pklKeys = new Set(existingPklDesc.map((d) => `${d.mitra_id}::${d.jurusan_id || 'null'}`));
  const pklToCreate = sourcePklDesc
    .filter((d) => !pklKeys.has(`${d.mitra_id}::${d.jurusan_id || 'null'}`))
    .map((d) => ({
      tenant_id: p.tenantId,
      mitra_id: d.mitra_id,
      jurusan_id: d.jurusan_id,
      tahun_pelajaran_id: p.targetTpId,
      deskripsi_tp: d.deskripsi_tp,
    }));
  if (pklToCreate.length > 0) {
    const res = await tx.settingDeskripsiPkl.createMany({ data: pklToCreate, skipDuplicates: true });
    count += res.count;
  }

  // 5. KospConfig
  const [sourceKosp, existingKosp] = await Promise.all([
    tx.kospConfig.findFirst({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.sourceTpId },
    }),
    tx.kospConfig.findFirst({
      where: { tenant_id: p.tenantId, tahun_pelajaran_id: p.targetTpId },
      select: { id: true },
    }),
  ]);
  if (sourceKosp && !existingKosp) {
    await tx.kospConfig.create({
      data: {
        tenant_id: p.tenantId,
        tahun_pelajaran_id: p.targetTpId,
        visi: sourceKosp.visi,
        misi: sourceKosp.misi,
        karakteristik: sourceKosp.karakteristik,
        halaman_html: sourceKosp.halaman_html,
        config: sourceKosp.config,
      },
    });
    count += 1;
  }

  return count;
}
