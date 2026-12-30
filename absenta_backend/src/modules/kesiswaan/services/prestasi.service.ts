import { prisma } from '../../../utils/prisma';
import { Prisma } from '@prisma/client';
import { cacheInvalidationService } from '../../../utils/cache-invalidation.service';
import { clearDashboardActionHubCache } from '../../dashboard/services/sub/dashboard-action-hub.service';

export const DEFAULT_JENIS_PRESTASI = [
  { kategori: "Akademik", nama_prestasi: "Juara 1 Kelas / Umum", poin: 30 },
  { kategori: "Akademik", nama_prestasi: "Juara 2 Kelas / Umum", poin: 20 },
  { kategori: "Akademik", nama_prestasi: "Juara 3 Kelas / Umum", poin: 15 },
  { kategori: "Akademik", nama_prestasi: "Juara KSN/OSN Tingkat Kabupaten", poin: 50 },
  { kategori: "Akademik", nama_prestasi: "Juara KSN/OSN Tingkat Provinsi", poin: 75 },
  { kategori: "Akademik", nama_prestasi: "Juara KSN/OSN Tingkat Nasional", poin: 100 },
  
  { kategori: "Non-Akademik", nama_prestasi: "Juara Lomba Olahraga Tingkat Kabupaten", poin: 40 },
  { kategori: "Non-Akademik", nama_prestasi: "Juara Lomba Olahraga Tingkat Provinsi", poin: 60 },
  { kategori: "Non-Akademik", nama_prestasi: "Juara Lomba Olahraga Tingkat Nasional", poin: 80 },
  
  { kategori: "Non-Akademik", nama_prestasi: "Juara Lomba Seni/Kreativitas Tingkat Kabupaten", poin: 40 },
  { kategori: "Non-Akademik", nama_prestasi: "Juara Lomba Seni/Kreativitas Tingkat Provinsi", poin: 60 },
  { kategori: "Non-Akademik", nama_prestasi: "Juara Lomba Seni/Kreativitas Tingkat Nasional", poin: 80 },
  
  { kategori: "Keorganisasian", nama_prestasi: "Pengurus OSIS / MPK Aktif", poin: 20 },
  { kategori: "Keorganisasian", nama_prestasi: "Ketua OSIS / MPK", poin: 40 },
  { kategori: "Keorganisasian", nama_prestasi: "Paskibraka Kabupaten/Provinsi/Nasional", poin: 60 },
  
  { kategori: "Karakter & Keagamaan", nama_prestasi: "Hafizh Al-Qur'an Juz 30", poin: 30 },
  { kategori: "Karakter & Keagamaan", nama_prestasi: "Hafizh Al-Qur'an > 3 Juz", poin: 60 },
  { kategori: "Karakter & Keagamaan", nama_prestasi: "Siswa Terdisiplin / Teladan Bulanan", poin: 25 }
];

export class PrestasiService {
  // === Jenis Prestasi ===
  static async createJenisPrestasi(tenantId: string, data: {
    kategori: string;
    nama_prestasi: string;
    poin: number;
  }) {
    const created = await prisma.jenisPrestasi.create({
      data: {
        tenant_id: tenantId,
        kategori: data.kategori,
        nama_prestasi: data.nama_prestasi,
        poin: data.poin
      }
    });

    await cacheInvalidationService.invalidatePrestasiCache(tenantId);
    return created;
  }

  static async updateJenisPrestasi(tenantId: string, id: string, data: {
    kategori?: string;
    nama_prestasi?: string;
    poin?: number;
  }) {
    await this.verifyOwner('jenisPrestasi', id, tenantId);
    const updated = await prisma.jenisPrestasi.update({
      where: { id },
      data
    });

    await cacheInvalidationService.invalidatePrestasiCache(tenantId);
    clearDashboardActionHubCache(tenantId);
    return updated;
  }

  static async deleteJenisPrestasi(tenantId: string, id: string) {
    await this.verifyOwner('jenisPrestasi', id, tenantId);
    const deleted = await prisma.jenisPrestasi.delete({
      where: { id }
    });

    await cacheInvalidationService.invalidatePrestasiCache(tenantId);
    return deleted;
  }

  static async getAllJenisPrestasi(tenantId: string) {
    return prisma.jenisPrestasi.findMany({
      where: { tenant_id: tenantId },
      orderBy: { nama_prestasi: 'asc' }
    });
  }

  // === Prestasi Siswa ===
  static async createPrestasiSiswa(tenantId: string, data: {
    siswa_id?: string;
    siswa_ids?: string[];
    tanggal: Date;
    jenis_prestasi_id?: string;
    jenis_kegiatan_id?: string;
    nama_prestasi: string;
    poin: number;
    keterangan?: string;
    foto_url?: string;
  }) {
    const targetIds = Array.from(
      new Set([...(data.siswa_ids || []), ...(data.siswa_id ? [data.siswa_id] : [])].filter(Boolean))
    );
    if (targetIds.length === 0) {
      throw new Error('Minimal satu siswa wajib dipilih');
    }

    const siswaList = await prisma.siswa.findMany({
      where: { tenant_id: tenantId, id: { in: targetIds } },
      select: { id: true, kelas_id: true, tahun_pelajaran_id: true, semester_id: true }
    });
    const siswaById = new Map(siswaList.map((s) => [s.id, s]));

    const saList = await prisma.siswaAkademik.findMany({
      where: { siswa_id: { in: targetIds } },
      select: { id: true, siswa_id: true, kelas_id: true, tahun_pelajaran_id: true, semester_id: true }
    });

    const createdList = await prisma.$transaction(
      targetIds.map((sid) => {
        const siswa = siswaById.get(sid);
        const matchedSa = siswa && siswa.tahun_pelajaran_id && siswa.semester_id
          ? saList.find(
              (sa) =>
                sa.siswa_id === sid &&
                sa.kelas_id === (siswa.kelas_id || null) &&
                sa.tahun_pelajaran_id === siswa.tahun_pelajaran_id &&
                sa.semester_id === siswa.semester_id
            )
          : undefined;
        return prisma.prestasiSiswa.create({
          data: {
            tenant_id: tenantId,
            siswa_id: sid,
            siswa_akademik_id: matchedSa?.id,
            kelas_id: siswa?.kelas_id || undefined,
            tanggal: data.tanggal,
            jenis_prestasi_id: data.jenis_prestasi_id,
            jenis_kegiatan_id: data.jenis_kegiatan_id,
            nama_prestasi: data.nama_prestasi,
            poin: data.poin,
            keterangan: data.keterangan,
            foto_url: data.foto_url
          }
        });
      })
    );

    await Promise.all(
      targetIds.map((sid) => cacheInvalidationService.invalidatePrestasiCache(tenantId, sid))
    );
    clearDashboardActionHubCache(tenantId);
    return targetIds.length === 1 ? createdList[0] : { count: createdList.length, items: createdList };
  }

  static async updatePrestasiSiswa(tenantId: string, id: string, data: {
    tanggal?: Date;
    jenis_prestasi_id?: string;
    jenis_kegiatan_id?: string | null;
    nama_prestasi?: string;
    poin?: number;
    keterangan?: string;
    foto_url?: string | null;
  }) {
    await this.verifyOwner('prestasiSiswa', id, tenantId);
    const updated = await prisma.prestasiSiswa.update({
      where: { id },
      data
    });

    await cacheInvalidationService.invalidatePrestasiCache(tenantId);
    clearDashboardActionHubCache(tenantId);
    return updated;
  }

  static async deletePrestasiSiswa(tenantId: string, id: string) {
    await this.verifyOwner('prestasiSiswa', id, tenantId);
    const deleted = await prisma.prestasiSiswa.delete({
      where: { id }
    });

    await cacheInvalidationService.invalidatePelanggaranCache(tenantId);
    clearDashboardActionHubCache(tenantId);
    return deleted;
  }

  static async getAllPrestasiSiswa(tenantId: string, query: {
    page?: number;
    limit?: number;
    siswa_id?: string;
    jenis_kegiatan_id?: string;
    ekskul_only?: boolean | string;
    search?: string;
  }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const offset = (page - 1) * limit;

    const where: Prisma.PrestasiSiswaWhereInput = {
      tenant_id: tenantId
    };

    if (query.siswa_id) {
      where.siswa_id = query.siswa_id;
    }
    if (query.jenis_kegiatan_id) {
      where.jenis_kegiatan_id = query.jenis_kegiatan_id;
    } else if (query.ekskul_only === true || query.ekskul_only === 'true') {
      where.jenis_kegiatan_id = { not: null };
    }

    const andConditions: Prisma.PrestasiSiswaWhereInput[] = [];

    if ((query as any).kelas_id) {
      andConditions.push({
        OR: [
          { kelas_id: (query as any).kelas_id },
          { Siswa: { kelas_id: (query as any).kelas_id } }
        ]
      });
    }

    if ((query as any).jurusan_id) {
      andConditions.push({
        OR: [
          { Kelas: { jurusan_id: (query as any).jurusan_id } },
          { Siswa: { Kelas: { jurusan_id: (query as any).jurusan_id } } },
          { Siswa: { jurusan_id: (query as any).jurusan_id } }
        ]
      });
    }

    if (query.search) {
      andConditions.push({
        OR: [
          { nama_prestasi: { contains: query.search, mode: 'insensitive' } },
          { keterangan: { contains: query.search, mode: 'insensitive' } },
          { Siswa: { nama_siswa: { contains: query.search, mode: 'insensitive' } } }
        ]
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const [total, list] = await Promise.all([
      prisma.prestasiSiswa.count({ where }),
      prisma.prestasiSiswa.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { tanggal: 'desc' },
        include: {
          Siswa: {
            select: {
              id: true,
              nama_siswa: true,
              nis: true,
              Kelas: { select: { nama_kelas: true } }
            }
          },
          Jenis: true,
          JenisKegiatan: { select: { id: true, nama: true } }
        }
      })
    ]);

    return {
      list,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  // === Helper Owner Verification ===
  private static async verifyOwner(modelName: string, id: string, tenantId: string) {
    const dbModel = (prisma as any)[modelName];
    if (!dbModel) {
      throw new Error(`Model ${modelName} not found in Prisma client`);
    }
    const record = await dbModel.findFirst({
      where: { id, tenant_id: tenantId }
    });
    if (!record) {
      throw new Error(`Data not found or unauthorized access to model ${modelName}`);
    }
  }

  static async countJenisPrestasi(tenantId: string) {
    return prisma.jenisPrestasi.count({ where: { tenant_id: tenantId } });
  }

  static async seedDefaultJenisPrestasiForTenant(tenantId: string) {
    try {
      const count = await prisma.jenisPrestasi.count({ where: { tenant_id: tenantId } });
      if (count > 0) return;

      await prisma.jenisPrestasi.createMany({
        data: DEFAULT_JENIS_PRESTASI.map(d => ({
          ...d,
          tenant_id: tenantId
        }))
      });
      console.info(`[SEED] Jenis Prestasi seeded for tenant ${tenantId}`);
    } catch (error) {
      console.error(`[SEED] Failed to seed Jenis Prestasi for tenant ${tenantId}:`, error);
    }
  }

  static async getLeaderboard(tenantId: string, limit: number = 10) {
    const students = await prisma.prestasiSiswa.groupBy({
      by: ['siswa_id', 'kelas_id'],
      where: { tenant_id: tenantId },
      _sum: { poin: true },
      orderBy: { _sum: { poin: 'desc' } },
      take: limit,
    });

    const result = await Promise.all(
      students.map(async (item) => {
        const student = await prisma.siswa.findUnique({
          where: { id: item.siswa_id },
          select: { nama_siswa: true, nis: true },
        });
        const kelas = item.kelas_id
          ? await prisma.kelas.findUnique({
              where: { id: item.kelas_id },
              select: { nama_kelas: true },
            })
          : null;

        return {
          siswa_id: item.siswa_id,
          nama_siswa: student?.nama_siswa || 'Siswa Tidak Ditemukan',
          nis: student?.nis || '',
          nama_kelas: kelas?.nama_kelas || 'Umum',
          total_poin: item._sum.poin || 0,
        };
      })
    );

    return result;
  }
}
