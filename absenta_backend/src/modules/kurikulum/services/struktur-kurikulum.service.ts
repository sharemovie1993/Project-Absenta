import { prisma } from '../../../utils/prisma';
import { cacheService } from '../../../utils/cache.service';
import { cacheInvalidationService } from '../../../utils/cache-invalidation.service';
import { CACHE_KEYS } from '../../../constants/cache-keys';

export function calculatePositionEquivalency(code: string = '', name: string = ''): number {
  const upperCode = code.toUpperCase();
  const upperName = name.toUpperCase();

  if (upperCode.includes('WAKA') || upperName.includes('WAKA') || upperName.includes('WAKIL')) {
    return 12;
  }
  if (
    upperCode.includes('KAPROG') || 
    upperName.includes('KAPROG') || 
    upperName.includes('KEPALA PROGRAM') || 
    upperName.includes('KEPALA LAB') || 
    upperName.includes('KEPALA BENGKEL')
  ) {
    return 12;
  }
  if (upperCode.includes('WALI') || upperName.includes('WALI KELAS')) {
    return 2;
  }
  if (upperCode.includes('PIKET') || upperName.includes('PIKET') || upperName.includes('PEMBINA')) {
    return 2;
  }
  return 0;
}

export class StrukturKurikulumService {
  static async getAll(tenantId: string, filter: { tahun_pelajaran_id?: string; tingkat?: number; jurusan_id?: string }) {
    return prisma.strukturKurikulum.findMany({
      where: {
        tenant_id: tenantId,
        ...(filter.tahun_pelajaran_id ? { tahun_pelajaran_id: filter.tahun_pelajaran_id } : {}),
        ...(filter.tingkat ? { tingkat: Number(filter.tingkat) } : {}),
        ...(filter.jurusan_id ? {
          OR: [
            { jurusan_id: filter.jurusan_id },
            { jurusan_id: null }
          ]
        } : {}),
      },
      include: {
        Mapel: true,
        Jurusan: true,
        TahunPelajaran: true,
      },
      orderBy: [
        { tingkat: 'asc' },
        { urutan: 'asc' },
        { created_at: 'asc' },
      ],
    });
  }

  static async upsert(tenantId: string, data: {
    mapel_id: string;
    tahun_pelajaran_id: string;
    tingkat: number;
    jurusan_id?: string;
    jp_per_minggu: number;
    kelompok?: string;
  }) {
    // Check if exists to determine whether to update or create
    const existing = await prisma.strukturKurikulum.findFirst({
      where: {
        tenant_id: tenantId,
        mapel_id: data.mapel_id,
        tahun_pelajaran_id: data.tahun_pelajaran_id,
        tingkat: data.tingkat,
        jurusan_id: data.jurusan_id || null,
      }
    });

    let result;
    if (existing) {
      result = await prisma.strukturKurikulum.update({
        where: { id: existing.id },
        data: {
          jp_per_minggu: data.jp_per_minggu,
          kelompok: data.kelompok
        }
      });
    } else {
      result = await prisma.strukturKurikulum.create({
        data: {
          tenant_id: tenantId,
          ...data
        }
      });
    }

    await cacheInvalidationService.invalidateStrukturTree(tenantId);
    await cacheInvalidationService.invalidateBebanGuruCache(tenantId);
    await cacheInvalidationService.invalidateRaporCache(tenantId);
    return result;
  }

  static async delete(tenantId: string, id: string) {
    const res = await prisma.strukturKurikulum.deleteMany({
      where: { id, tenant_id: tenantId }
    });
    await cacheInvalidationService.invalidateStrukturTree(tenantId);
    await cacheInvalidationService.invalidateBebanGuruCache(tenantId);
    await cacheInvalidationService.invalidateRaporCache(tenantId);
    return res;
  }

  static async getByTingkatGrouped(tenantId: string, tahunPelajaranId: string) {
      const all = await this.getAll(tenantId, { tahun_pelajaran_id: tahunPelajaranId });
      
      const grouped: Record<number, any[]> = {};
      all.forEach(item => {
          if (!grouped[item.tingkat]) grouped[item.tingkat] = [];
          grouped[item.tingkat].push(item);
      });
      
      return grouped;
  }

  static async getStandardReferences(jenjang?: string) {
    return prisma.globalKurikulumStandard.findMany({
      where: jenjang ? {
        jenjang: {
          equals: jenjang,
          mode: 'insensitive'
        }
      } : {},
      orderBy: [
        { jenjang: 'asc' },
        { tingkat: 'asc' },
        { nama_mapel: 'asc' }
      ]
    });
  }

  static async createStandardReference(data: {
    jenjang: string;
    category?: string;
    nama_mapel: string;
    kode_mapel: string;
    tingkat: number;
    jp_per_minggu: number;
  }) {
    return prisma.globalKurikulumStandard.create({ data });
  }

  static async updateStandardReference(id: string, data: {
    jenjang?: string;
    category?: string;
    nama_mapel?: string;
    kode_mapel?: string;
    tingkat?: number;
    jp_per_minggu?: number;
  }) {
    return prisma.globalKurikulumStandard.update({
      where: { id },
      data
    });
  }

  static async deleteStandardReference(id: string) {
    return prisma.globalKurikulumStandard.delete({
      where: { id }
    });
  }

  static async checkBebanGuru(
    tenantId: string, 
    guruId: string, 
    addMapelId?: string, 
    addKelasId?: string,
    tahunPelajaranId?: string,
    semesterId?: string
  ) {
    const activeYear = await prisma.tahunPelajaran.findFirst({
      where: { tenant_id: tenantId, is_active: true }
    });
    const yearId = tahunPelajaranId || activeYear?.id;

    const activeSemester = await prisma.semester.findFirst({
      where: { tenant_id: tenantId, tahun_pelajaran_id: yearId, is_active: true }
    });
    const semId = semesterId || activeSemester?.id;

    const guru = await prisma.guru.findFirst({
      where: { id: guruId, tenant_id: tenantId },
      select: { 
        max_jp: true, 
        nama_guru: true,
        User: {
          select: {
            organizationalAssignments: {
              where: {
                is_active: true,
                ...(yearId ? {
                  OR: [
                    { tahun_pelajaran_id: yearId },
                    { tahun_pelajaran_id: null }
                  ]
                } : {})
              },
              select: {
                Position: {
                  select: {
                    id: true,
                    code: true,
                    name: true
                  }
                },
                Kelas: {
                  select: {
                    id: true,
                    nama_kelas: true
                  }
                }
              }
            }
          }
        }
      }
    });

    if (!guru) {
      throw new Error('Guru tidak ditemukan');
    }

    const maxJp = guru.max_jp ?? 24;

    if (!yearId || !semId) {
      return { current_jp: 0, max_jp: maxJp, is_exceeded: false, nama_guru: guru.nama_guru };
    }

    const positions = (guru.User?.organizationalAssignments || []).map((oa: any) => {
      const eqJp = calculatePositionEquivalency(oa.Position?.code, oa.Position?.name);
      const kelasLabel = oa.Kelas?.nama_kelas ? ` (${oa.Kelas.nama_kelas})` : '';
      return {
        id: oa.Position?.id,
        code: oa.Position?.code,
        name: `${oa.Position?.name || ''}${kelasLabel}`.trim(),
        ekuivalen_jp: eqJp
      };
    }).filter((p: any) => p.ekuivalen_jp > 0);

    const ekuivalenPositionJp = positions.reduce((acc: number, p: any) => acc + p.ekuivalen_jp, 0);

    // Count actual scheduled slots for this teacher in the visual grid
    const schedulesCount = await prisma.jadwalKBM.count({
      where: {
        tenant_id: tenantId,
        guru_id: guruId,
        tahun_pelajaran_id: yearId,
        semester_id: semId,
        mapel_id: { not: null },
      }
    });

    const totalJp = schedulesCount + 1 + ekuivalenPositionJp; // Count plus the one we are placing + structural equivalency

    // Class KBM subject allocation check
    let isAllocationExceeded = false;
    let maxAllocationJp = 0;
    let currentAllocationJp = 0;
    let mapelName = '';
    let kelasName = '';

    if (addMapelId && addKelasId) {
      const cls = await prisma.kelas.findFirst({
        where: { id: addKelasId, tenant_id: tenantId },
        select: { tingkat: true, nama_kelas: true }
      });
      const mapel = await prisma.mapel.findFirst({
        where: { id: addMapelId, tenant_id: tenantId },
        select: { nama_mapel: true }
      });

      if (cls && mapel) {
        kelasName = cls.nama_kelas;
        mapelName = mapel.nama_mapel;

        const struct = await prisma.strukturKurikulum.findFirst({
          where: {
            tenant_id: tenantId,
            mapel_id: addMapelId,
            tingkat: cls.tingkat,
            tahun_pelajaran_id: yearId
          },
          select: { jp_per_minggu: true }
        });

        maxAllocationJp = struct?.jp_per_minggu ?? 2; // Default 2 JP if not set in structure

        // Count current slots for this class and subject
        currentAllocationJp = await prisma.jadwalKBM.count({
          where: {
            tenant_id: tenantId,
            kelas_id: addKelasId,
            mapel_id: addMapelId,
            tahun_pelajaran_id: yearId,
            semester_id: semId,
          }
        });

        isAllocationExceeded = (currentAllocationJp + 1) > maxAllocationJp;
      }
    }

    return {
      current_jp: totalJp,
      max_jp: maxJp,
      is_exceeded: totalJp > maxJp,
      nama_guru: guru.nama_guru,
      is_allocation_exceeded: isAllocationExceeded,
      current_allocation_jp: currentAllocationJp + 1,
      max_allocation_jp: maxAllocationJp,
      mapel_name: mapelName,
      kelas_name: kelasName
    };
  }

  static async getBebanGuruAll(tenantId: string, tahunPelajaranId?: string, semesterId?: string) {
    const activeYear = await prisma.tahunPelajaran.findFirst({
      where: { tenant_id: tenantId, is_active: true }
    });
    const yearId = tahunPelajaranId || activeYear?.id;

    const activeSemester = await prisma.semester.findFirst({
      where: { tenant_id: tenantId, tahun_pelajaran_id: yearId, is_active: true }
    });
    const semId = semesterId || activeSemester?.id;

    const cacheKey = CACHE_KEYS.ACADEMIC.BEBAN_GURU(tenantId, yearId, semId);
    const cachedData = await cacheService.get(cacheKey);
    if (cachedData) {
      return cachedData;
    }

    const teachers = await prisma.guru.findMany({
      where: {
        tenant_id: tenantId,
        jenis_ptk: 'PENDIDIK'
      },
      select: {
        id: true,
        nama_guru: true,
        nip: true,
        max_jp: true,
        user_id: true,
        User: {
          select: {
            organizationalAssignments: {
              where: {
                is_active: true,
                ...(yearId ? {
                  OR: [
                    { tahun_pelajaran_id: yearId },
                    { tahun_pelajaran_id: null }
                  ]
                } : {})
              },
              select: {
                Position: {
                  select: {
                    id: true,
                    code: true,
                    name: true
                  }
                },
                Kelas: {
                  select: {
                    id: true,
                    nama_kelas: true
                  }
                }
              }
            }
          }
        }
      },
      orderBy: {
        nama_guru: 'asc'
      }
    });

    const countMap = new Map<string, number>();

    if (yearId && semId) {
      const scheduledCounts = await prisma.jadwalKBM.groupBy({
        by: ['guru_id'],
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: yearId,
          semester_id: semId,
          guru_id: { not: null },
          mapel_id: { not: null }
        },
        _count: {
          _all: true
        }
      });

      scheduledCounts.forEach(c => {
        if (c.guru_id) {
          countMap.set(c.guru_id, c._count._all);
        }
      });
    }

    const result = teachers.map((t: any) => {
      const currentKbmJp = countMap.get(t.id) || 0;
      const maxJp = t.max_jp ?? 24;

      const seenPosKeys = new Set<string>();
      const positions = (t.User?.organizationalAssignments || [])
        .map((oa: any) => {
          const eqJp = calculatePositionEquivalency(oa.Position?.code, oa.Position?.name);
          const kelasLabel = oa.Kelas?.nama_kelas ? ` (${oa.Kelas.nama_kelas})` : '';
          const key = `${oa.Position?.code || ''}_${oa.Kelas?.id || oa.kelas_id || ''}_${oa.Unit?.id || oa.unit_id || ''}`;
          return {
            id: oa.Position?.id,
            code: oa.Position?.code,
            name: `${oa.Position?.name || ''}${kelasLabel}`.trim(),
            ekuivalen_jp: eqJp,
            dedupKey: key
          };
        })
        .filter((p: any) => {
          if (p.ekuivalen_jp <= 0) return false;
          if (seenPosKeys.has(p.dedupKey)) return false;
          seenPosKeys.add(p.dedupKey);
          return true;
        });

      const ekuivalenPositionJp = positions.reduce((acc: number, p: any) => acc + p.ekuivalen_jp, 0);
      const totalCalculatedJp = currentKbmJp + ekuivalenPositionJp;

      return {
        id: t.id,
        nama_guru: t.nama_guru,
        nip: t.nip,
        max_jp: maxJp,
        current_jp: currentKbmJp,
        ekuivalen_position_jp: ekuivalenPositionJp,
        total_calculated_jp: totalCalculatedJp,
        effective_max_kbm_jp: Math.max(0, maxJp - ekuivalenPositionJp),
        is_exceeded: totalCalculatedJp > maxJp,
        positions
      };
    });

    await cacheService.set(cacheKey, result, 300);
    return result;
  }

  static async clone(tenantId: string, payload: { from_tahun_pelajaran_id: string; to_tahun_pelajaran_id: string; overwrite?: boolean }) {
    const { from_tahun_pelajaran_id, to_tahun_pelajaran_id, overwrite = false } = payload;
    if (!from_tahun_pelajaran_id || !to_tahun_pelajaran_id) {
      throw new Error('Tahun pelajaran asal dan tujuan wajib dipilih');
    }
    if (from_tahun_pelajaran_id === to_tahun_pelajaran_id) {
      throw new Error('Tahun pelajaran asal dan tujuan tidak boleh sama');
    }

    const sourceRecords = await prisma.strukturKurikulum.findMany({
      where: { tenant_id: tenantId, tahun_pelajaran_id: from_tahun_pelajaran_id }
    });

    if (!sourceRecords || sourceRecords.length === 0) {
      throw new Error('Tidak ada data struktur kurikulum pada tahun pelajaran asal untuk disalin');
    }

    if (overwrite) {
      await prisma.strukturKurikulum.deleteMany({
        where: { tenant_id: tenantId, tahun_pelajaran_id: to_tahun_pelajaran_id }
      });
    }

    const existingTarget = await prisma.strukturKurikulum.findMany({
      where: { tenant_id: tenantId, tahun_pelajaran_id: to_tahun_pelajaran_id },
      select: { mapel_id: true, tingkat: true, jurusan_id: true }
    });

    const existingSet = new Set(
      existingTarget.map(t => `${t.mapel_id}_${t.tingkat}_${t.jurusan_id || 'null'}`)
    );

    const recordsToCreate = sourceRecords
      .filter(rec => {
        const key = `${rec.mapel_id}_${rec.tingkat}_${rec.jurusan_id || 'null'}`;
        return overwrite || !existingSet.has(key);
      })
      .map(rec => ({
        tenant_id: tenantId,
        mapel_id: rec.mapel_id,
        tahun_pelajaran_id: to_tahun_pelajaran_id,
        tingkat: rec.tingkat,
        jurusan_id: rec.jurusan_id || null,
        jp_per_minggu: rec.jp_per_minggu,
        kelompok: rec.kelompok,
        urutan: (rec as any).urutan ?? 100,
        is_active: (rec as any).is_active ?? true,
      }));

    if (recordsToCreate.length === 0) {
      return { cloned_count: 0, message: 'Seluruh struktur kurikulum sudah ada pada tahun pelajaran tujuan' };
    }

    await prisma.strukturKurikulum.createMany({
      data: recordsToCreate
    });

    await cacheInvalidationService.invalidateStrukturTree(tenantId);
    await cacheInvalidationService.invalidateRaporCache(tenantId);

    return { cloned_count: recordsToCreate.length };
  }

  static async updateOrdering(
    tenantId: string,
    items: Array<{ id: string; urutan: number; kelompok?: string; is_active?: boolean; jurusan_id?: string | null }>
  ) {
    if (!items || items.length === 0) {
      return { count: 0 };
    }

    await prisma.$transaction(async (tx) => {
      for (const item of items) {
        await tx.strukturKurikulum.updateMany({
          where: { id: item.id, tenant_id: tenantId },
          data: {
            urutan: item.urutan,
            ...(item.kelompok !== undefined ? { kelompok: item.kelompok } : {}),
            ...(item.is_active !== undefined ? { is_active: item.is_active } : {}),
            ...(item.jurusan_id !== undefined ? { jurusan_id: item.jurusan_id } : {}),
          }
        });

        // Jika mapel diubah menjadi GLOBAL (jurusan_id = null), hapus duplikat per-jurusan yang redundan
        if (item.jurusan_id === null) {
          const updatedRow = await tx.strukturKurikulum.findFirst({
            where: { id: item.id, tenant_id: tenantId },
            select: { id: true, tahun_pelajaran_id: true, tingkat: true, mapel_id: true },
          });
          if (updatedRow) {
            await tx.strukturKurikulum.deleteMany({
              where: {
                tenant_id: tenantId,
                tahun_pelajaran_id: updatedRow.tahun_pelajaran_id,
                tingkat: updatedRow.tingkat,
                mapel_id: updatedRow.mapel_id,
                id: { not: updatedRow.id },
                jurusan_id: { not: null },
              },
            });
          }
        }
      }
    });

    await cacheInvalidationService.invalidateStrukturTree(tenantId);
    await cacheInvalidationService.invalidateRaporCache(tenantId);
    return { success: true, count: items.length };
  }

  static async applyKemendikbudStandard(
    tenantId: string,
    payload: { tahun_pelajaran_id: string; tingkat?: number; preset?: 'modern' | 'legacy' }
  ) {
    const { tahun_pelajaran_id, tingkat, preset } = payload;
    if (!tahun_pelajaran_id) {
      throw new Error('tahun_pelajaran_id wajib diisi');
    }

    const tp = await prisma.tahunPelajaran.findFirst({
      where: { id: tahun_pelajaran_id, tenant_id: tenantId },
    });
    const matchYear = String(tp?.tahun || '').match(/^(\d{4})/);
    const startYear = matchYear ? parseInt(matchYear[1], 10) : 2025;
    const isLegacy = preset === 'legacy' || (preset !== 'modern' && startYear < 2025);

    let records = await prisma.strukturKurikulum.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id,
        ...(tingkat ? { tingkat: Number(tingkat) } : {}),
      },
      include: { Mapel: true },
    });

    // Jika belum ada struktur di periode ini, otomatis generate dari TP lain yang paling lengkap
    // (mempertahankan seluruh jurusan_id agar mapel bersama seperti PKK & PKL tidak terpangkas menjadi 1 jurusan saja)
    if (records.length === 0) {
      const tpCounts = await prisma.strukturKurikulum.groupBy({
        by: ['tahun_pelajaran_id'],
        where: {
          tenant_id: tenantId,
          ...(tingkat ? { tingkat: Number(tingkat) } : {}),
        },
        _count: { id: true },
      });

      let sourceFromOtherYears: typeof records = [];
      if (tpCounts.length > 0) {
        tpCounts.sort((a, b) => (b._count?.id || 0) - (a._count?.id || 0));
        const bestSourceTpId = tpCounts[0].tahun_pelajaran_id;
        const rawSource = await prisma.strukturKurikulum.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: bestSourceTpId,
            ...(tingkat ? { tingkat: Number(tingkat) } : {}),
          },
          include: { Mapel: true },
        });
        const seenKeys = new Set<string>();
        sourceFromOtherYears = rawSource.filter((src) => {
          const key = `${src.mapel_id}_${src.tingkat}_${src.jurusan_id || 'null'}`;
          if (seenKeys.has(key)) return false;
          seenKeys.add(key);
          return true;
        });
      }

      if (sourceFromOtherYears.length > 0) {
        await prisma.strukturKurikulum.createMany({
          data: sourceFromOtherYears.map(src => ({
            tenant_id: tenantId,
            mapel_id: src.mapel_id,
            tahun_pelajaran_id,
            tingkat: src.tingkat,
            jurusan_id: src.jurusan_id,
            jp_per_minggu: src.jp_per_minggu || 2,
            kelompok: src.kelompok || (isLegacy ? 'Kelompok Umum' : 'Mata Pelajaran Umum'),
            urutan: (src as any).urutan ?? 100,
            is_active: true,
          })),
        });
      } else {
        const allMapels = await prisma.mapel.findMany({
          where: { tenant_id: tenantId },
        });

        if (allMapels.length === 0) {
          return { count: 0, message: 'Belum ada mata pelajaran terdaftar di sekolah ini' };
        }

        const targetTingkat = tingkat ? Number(tingkat) : 10;
        await prisma.strukturKurikulum.createMany({
          data: allMapels.map(m => ({
            tenant_id: tenantId,
            mapel_id: m.id,
            tahun_pelajaran_id,
            tingkat: targetTingkat,
            jp_per_minggu: 2,
            kelompok: m.kelompok_mapel || (isLegacy ? 'Kelompok Umum' : 'Mata Pelajaran Umum'),
            urutan: 100,
            is_active: true,
          })),
        });
      }

      records = await prisma.strukturKurikulum.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id,
          ...(tingkat ? { tingkat: Number(tingkat) } : {}),
        },
        include: { Mapel: true },
      });
    }

    const hasWord = (text: string, word: string) => new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(text);
    const hasJurusanSuffix = (text: string) =>
      /\b(akl|ak|kul|pht|htl|tav|tkj|tjkt|tkr|toi|tp|tm|tsm|te|to|pplg|rpl)\b/i.test(text);
    const isGenericSharedCrossJurusan = (namaMapel: string, kodeMapel: string) => {
      const n = (namaMapel || '').toLowerCase().trim();
      const k = (kodeMapel || '').toLowerCase().trim();
      const isPkkGeneric =
        hasWord(n, 'pkk') ||
        hasWord(k, 'pkk') ||
        /^pkk(?![a-z])/.test(k) ||
        /^pkk\d/.test(k) ||
        n.includes('kewirausahaan') ||
        n.includes('kreatif');
      const isPklGeneric =
        hasWord(n, 'pkl') ||
        hasWord(k, 'pkl') ||
        /^pkl(?![a-z])/.test(k) ||
        n.includes('praktik kerja');
      return (isPkkGeneric || isPklGeneric) && !hasJurusanSuffix(`${n} ${k}`);
    };

    // Konsolidasi mapel lintas-jurusan generik (PKK / PKL tanpa sufiks jurusan) menjadi 1 baris GLOBAL (jurusan_id = null)
    const sharedGroups = new Map<string, typeof records>();
    records.forEach((rec) => {
      const nama = rec.Mapel?.nama_mapel || '';
      const kode = rec.Mapel?.kode_mapel || '';
      if (isGenericSharedCrossJurusan(nama, kode)) {
        const key = `${rec.tingkat}_${rec.mapel_id}`;
        if (!sharedGroups.has(key)) sharedGroups.set(key, []);
        sharedGroups.get(key)!.push(rec);
      }
    });

    const consolidateToGlobalIds = new Set<string>();
    const duplicateIdsToDelete = new Set<string>();
    sharedGroups.forEach((group) => {
      const canonical =
        group.find((r) => r.jurusan_id === null) ||
        group.find((r) => r.is_active !== false) ||
        group[0];
      if (!canonical) return;
      if (canonical.jurusan_id !== null) {
        consolidateToGlobalIds.add(canonical.id);
      }
      group.forEach((r) => {
        if (r.id !== canonical.id) {
          duplicateIdsToDelete.add(r.id);
        }
      });
    });

    const updatePayloads = records
      .filter((rec) => !duplicateIdsToDelete.has(rec.id))
      .map(rec => {
      const mapelName = rec.Mapel?.nama_mapel || '';
      const n = mapelName.toLowerCase().trim();
      const kode = (rec.Mapel?.kode_mapel || '').toLowerCase().trim();
      const g = (rec.kelompok || rec.Mapel?.kelompok_mapel || '').toLowerCase().trim();

      const isPkk =
        hasWord(n, 'pkk') ||
        hasWord(kode, 'pkk') ||
        /^pkk(?![a-z])/.test(kode) ||
        /^pkk\d/.test(kode) ||
        n.includes('kewirausahaan') ||
        n.includes('kreatif');
      const isPkl =
        hasWord(n, 'pkl') ||
        hasWord(kode, 'pkl') ||
        /^pkl(?![a-z])/.test(kode) ||
        n.includes('praktik kerja');
      const isDdpk = n.includes('dasar') || hasWord(n, 'ddpk') || kode.startsWith('ddpk');
      const isKk =
        !isPkk &&
        !isDdpk &&
        (n.includes('konsentrasi') || hasWord(n, 'kk') || /^kk[a-z0-9]/.test(kode));
      const isPilihan =
        n.includes('pilihan') ||
        hasWord(n, 'mpp') ||
        kode.startsWith('mpp') ||
        n.includes('koding') ||
        n.includes('kecerdasan artifisial') ||
        n.includes('kecerdasan buatan') ||
        n.includes('robotika') ||
        hasWord(n, 'ai');

      let targetKelompok = isLegacy ? 'Kelompok Umum' : 'Mata Pelajaran Umum';
      let priority = 90;

      if (isLegacy) {
        // --- ERA 2024/2025 KE BELAKANG: 2 KELOMPOK (KELOMPOK UMUM & KELOMPOK KEJURUAN) ---
        const isKejuruanLegacy =
          g.includes('kejuruan') ||
          g.includes('pilihan') ||
          n.includes('matematika') ||
          n.includes('inggris') ||
          n.includes('informatika') ||
          n.includes('ipas') ||
          (n.includes('alam') && n.includes('sosial')) ||
          isDdpk ||
          isKk ||
          isPkk ||
          isPkl ||
          isPilihan;

        if (isKejuruanLegacy) {
          targetKelompok = 'Kelompok Kejuruan';
          if (n.includes('matematika')) priority = 110;
          else if (n.includes('inggris')) priority = 120;
          else if (n.includes('informatika')) priority = 130;
          else if (n.includes('ipas') || (n.includes('alam') && n.includes('sosial'))) priority = 140;
          else if (isDdpk) priority = 150;
          else if (isKk) priority = 160;
          else if (isPkk) priority = 170;
          else if (isPkl) priority = 180;
          else if (isPilihan) priority = 200;
          else priority = 190;
        } else {
          targetKelompok = 'Kelompok Umum';
          if (n.includes('agama') || n.includes('budi pekerti') || n.includes('pai') || n.includes('pak')) priority = 10;
          else if (n.includes('pancasila') || n.includes('ppkn') || n.includes('kewarganegaraan')) priority = 20;
          else if (n.includes('bahasa indonesia') || n === 'indonesia') priority = 30;
          else if (n.includes('jasmani') || n.includes('olahraga') || n.includes('pjok') || n.includes('penjas')) priority = 40;
          else if (n.includes('sejarah')) priority = 50;
          else if (n.includes('seni') || n.includes('budaya') || n.includes('prakarya')) priority = 60;
          else if (n.includes('bimbingan konseling') || n.includes('bk')) priority = 70;
          else if (n.includes('sunda') || n.includes('jawa') || n.includes('daerah')) priority = 80;
          else priority = 90;
        }
      } else {
        // --- ERA 2025/2026 KE ATAS: 4 KELOMPOK (UMUM, KEJURUAN, PILIHAN, MUATAN LOKAL) ---
        if (g.includes('muatan') || g.includes('lokal') || n.includes('sunda') || n.includes('jawa') || n.includes('daerah')) {
          targetKelompok = 'Muatan Lokal';
          priority = 300;
        } else if (n.includes('agama') || n.includes('budi pekerti') || n.includes('pai') || n.includes('pak')) {
          priority = 10;
        } else if (n.includes('pancasila') || n.includes('ppkn') || n.includes('kewarganegaraan')) {
          priority = 20;
        } else if (n.includes('bahasa indonesia') || n === 'indonesia') {
          priority = 30;
        } else if (n.includes('jasmani') || n.includes('olahraga') || n.includes('pjok') || n.includes('penjas')) {
          priority = 40;
        } else if (n.includes('sejarah')) {
          priority = 50;
        } else if (n.includes('seni') || n.includes('budaya') || n.includes('prakarya')) {
          priority = 60;
        } else if (n.includes('bimbingan konseling') || n.includes('bk')) {
          priority = 70;
        } else if (isPilihan) {
          targetKelompok = 'Mata Pelajaran Pilihan';
          priority = 200;
        } else if (
          isPkk ||
          isPkl ||
          isKk ||
          isDdpk ||
          n.includes('matematika') ||
          n.includes('inggris') ||
          n.includes('informatika') ||
          n.includes('ipas') ||
          (n.includes('alam') && n.includes('sosial'))
        ) {
          targetKelompok = 'Mata Pelajaran Kejuruan';
          if (n.includes('matematika')) priority = 110;
          else if (n.includes('inggris')) priority = 120;
          else if (n.includes('informatika')) priority = 130;
          else if (n.includes('ipas') || (n.includes('alam') && n.includes('sosial'))) priority = 140;
          else if (isDdpk) priority = 150;
          else if (isKk) priority = 160;
          else if (isPkk) priority = 170;
          else if (isPkl) priority = 180;
          else priority = 190;
        } else if (g.includes('pilihan')) {
          targetKelompok = 'Mata Pelajaran Pilihan';
          priority = 200;
        } else if (g.includes('kejuruan')) {
          targetKelompok = 'Mata Pelajaran Kejuruan';
          priority = 190;
        }
      }

      return {
        id: rec.id,
        urutan: priority,
        kelompok: targetKelompok,
        ...(consolidateToGlobalIds.has(rec.id) ? { jurusan_id: null } : {}),
      };
    });

    await prisma.$transaction(async (tx) => {
      if (duplicateIdsToDelete.size > 0) {
        await tx.strukturKurikulum.deleteMany({
          where: { tenant_id: tenantId, id: { in: Array.from(duplicateIdsToDelete) } },
        });
      }
      for (const u of updatePayloads) {
        await tx.strukturKurikulum.update({
          where: { id: u.id },
          data: {
            urutan: u.urutan,
            kelompok: u.kelompok,
            ...(u.jurusan_id !== undefined ? { jurusan_id: u.jurusan_id } : {}),
          },
        });
      }
    });

    await cacheInvalidationService.invalidateStrukturTree(tenantId);
    await cacheInvalidationService.invalidateRaporCache(tenantId);
    const eraLabel = isLegacy ? 'Preset 2 Kelompok (2024/2025 ke belakang)' : 'Preset 4 Kelompok (2025/2026 ke atas)';
    const globalNote = consolidateToGlobalIds.size > 0
      ? ` (${consolidateToGlobalIds.size} mapel lintas-jurusan dikonsolidasikan ke GLOBAL)`
      : '';
    return {
      success: true,
      count: updatePayloads.length,
      message: `Berhasil menerapkan urutan standar ${eraLabel} untuk ${updatePayloads.length} mapel${globalNote}`,
    };
  }
}

