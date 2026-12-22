import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { organizationalContextCache } from '../../auth/services/organizational-context-cache';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';

const ESKUL_PEMBINA_TTL = 180; // 3 menit

export async function invalidateEskulCache(tenantId: string): Promise<void> {
  try {
    await cacheService.deletePattern(`eskul:${tenantId}:*`);
  } catch {
    // Abaikan kegagalan invalidasi cache
  }
}

export const pembinaKegiatanEskulService = {

  /**
   * Ambil daftar pembina eskul berdasarkan jenis_kegiatan_id
   * Diambil langsung dari tabel OrganizationalAssignment dengan posisi PEMBINA_ESKUL
   */
  async getPembinas(tenantId: string, jenisKegiatanId: string, tahunPelajaranId?: string) {
    const cacheKey = `eskul:${tenantId}:pembinas:${jenisKegiatanId}:${tahunPelajaranId || 'ALL'}`;
    try {
      const cached = await cacheService.get<any>(cacheKey);
      if (cached) return cached;
    } catch {
      // Lanjutkan ke query database
    }

    const isAll = jenisKegiatanId === 'ALL';
    let tpFilter: any = {};
    if (tahunPelajaranId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      // Untuk TP aktif, sertakan juga assignment legacy yang tahun_pelajaran_id-nya null agar tidak hilang
      if (activeTp && activeTp.id === tahunPelajaranId) {
        tpFilter = { OR: [{ tahun_pelajaran_id: tahunPelajaranId }, { tahun_pelajaran_id: null }] };
      } else {
        tpFilter = { tahun_pelajaran_id: tahunPelajaranId };
      }
    }

    const assigns = await prisma.organizationalAssignment.findMany({
      where: {
        tenant_id: tenantId,
        ...(isAll ? {} : { jenis_kegiatan_id: jenisKegiatanId }),
        ...tpFilter,
        Position: {
          code: 'PEMBINA_ESKUL'
        },
        is_active: true
      },
      include: {
        User: {
          include: {
            Guru: {
              select: {
                id: true,
                nip: true,
                nama_guru: true
              }
            }
          }
        },
        JenisKegiatanMaster: {
          select: {
            id: true,
            nama: true,
          }
        }
      },
      orderBy: {
        User: {
          Guru: {
            nama_guru: 'asc'
          }
        }
      }
    });

    const result = assigns
      .filter((a: any) => a.User?.Guru)
      .map((a: any) => ({
        id: a.id, // ID assignment sebagai ID baris
        guru_id: a.User.Guru.id,
        nip: a.User.Guru.nip ?? '-',
        nama_guru: a.User.Guru.nama_guru,
        jenis_kegiatan_id: a.jenis_kegiatan_id,
        eskul_id: a.jenis_kegiatan_id,
        nama_kegiatan: a.JenisKegiatanMaster?.nama || '-',
        eskul_nama: a.JenisKegiatanMaster?.nama || '-',
        is_leader: Boolean(a.is_leader),
        assignment_flag: a.assignment_flag || null,
        custom_title: a.custom_title || null,
        joined_at: a.start_date || a.created_at || new Date(),
      }))
      .sort((a: any, b: any) => {
        if (a.is_leader && !b.is_leader) return -1;
        if (!a.is_leader && b.is_leader) return 1;
        return String(a.nama_guru || '').localeCompare(String(b.nama_guru || ''), 'id');
      });

    try {
      await cacheService.set(cacheKey, result, ESKUL_PEMBINA_TTL);
    } catch {
      // Abaikan kegagalan penulisan cache
    }
    return result;
  },

  /**
   * Tambah pembina ke eskul (bulk)
   * Menyimpan langsung ke tabel OrganizationalAssignment
   */
  async addPembinas(
    tenantId: string,
    jenisKegiatanId: string,
    guruIds: string[],
    tahunPelajaranId?: string,
    meta?: { assignment_flag?: string; custom_title?: string; is_leader?: boolean }
  ) {
    const position = await prisma.organizationalPosition.findFirst({
      where: { tenant_id: tenantId, code: 'PEMBINA_ESKUL' },
      select: { id: true }
    });

    if (!position) {
      throw new Error('Jabatan Pembina Eskul tidak ditemukan.');
    }

    let activeTpId = tahunPelajaranId || null;
    if (!activeTpId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true }
      });
      activeTpId = activeTp?.id || null;
    }

    const normalizedFlag = meta?.assignment_flag?.trim() || undefined;
    const normalizedTitle = meta?.custom_title?.trim() || undefined;
    const hasExplicitLeader = meta?.is_leader !== undefined || normalizedFlag === 'PEMBINA_UTAMA';
    const nextIsLeader = meta?.is_leader !== undefined ? Boolean(meta.is_leader) : normalizedFlag === 'PEMBINA_UTAMA';

    const affectedUserIds: string[] = [];

    const results = await Promise.allSettled(
      guruIds.map(async (guruId) => {
        const guru = await prisma.guru.findFirst({
          where: { id: guruId, tenant_id: tenantId },
          select: { user_id: true }
        });
        if (!guru?.user_id) {
          throw new Error('User Guru tidak ditemukan.');
        }

        if (nextIsLeader) {
          await prisma.organizationalAssignment.updateMany({
            where: {
              tenant_id: tenantId,
              position_id: position.id,
              jenis_kegiatan_id: jenisKegiatanId,
              ...(activeTpId ? { OR: [{ tahun_pelajaran_id: activeTpId }, { tahun_pelajaran_id: null }] } : {}),
              is_leader: true,
              NOT: { user_id: guru.user_id },
            },
            data: { is_leader: false, updated_at: new Date() },
          });
        }

        const res = await prisma.organizationalAssignment.upsert({
          where: {
            user_id_position_id_jenis_kegiatan_id: {
              user_id: guru.user_id,
              position_id: position.id,
              jenis_kegiatan_id: jenisKegiatanId
            }
          },
          create: {
            tenant_id: tenantId,
            position_id: position.id,
            user_id: guru.user_id,
            jenis_kegiatan_id: jenisKegiatanId,
            ...(activeTpId ? { tahun_pelajaran_id: activeTpId } : {}),
            ...(normalizedFlag ? { assignment_flag: normalizedFlag } : {}),
            ...(normalizedTitle ? { custom_title: normalizedTitle } : {}),
            ...(hasExplicitLeader ? { is_leader: nextIsLeader } : {}),
            is_active: true,
            start_date: new Date()
          },
          update: {
            is_active: true,
            end_date: null,
            ...(activeTpId ? { tahun_pelajaran_id: activeTpId } : {}),
            ...(meta?.assignment_flag !== undefined ? { assignment_flag: normalizedFlag || null } : {}),
            ...(meta?.custom_title !== undefined ? { custom_title: normalizedTitle || null } : {}),
            ...(hasExplicitLeader ? { is_leader: nextIsLeader } : {}),
            updated_at: new Date()
          }
        });

        affectedUserIds.push(String(guru.user_id));
        await organizationalContextCache.invalidateUser(String(guru.user_id));
        return res;
      })
    );

    if (affectedUserIds.length > 0) {
      await cacheInvalidationService.invalidateStrukturTree(tenantId, affectedUserIds);
    }
    await invalidateEskulCache(tenantId);

    const added = results.filter(r => r.status === 'fulfilled').length;
    return { added, total: guruIds.length };
  },

  /**
   * Hapus pembina dari eskul berdasarkan ID record (yaitu ID OrganizationalAssignment)
   */
  async removePembina(tenantId: string, pembinaId: string) {
    const existing = await prisma.organizationalAssignment.findFirst({
      where: { id: pembinaId, tenant_id: tenantId },
      select: { user_id: true }
    });
    if (!existing) {
      throw new Error('Data pembina tidak ditemukan.');
    }

    await prisma.organizationalAssignment.update({
      where: { id: pembinaId },
      data: {
        is_active: false,
        end_date: new Date(),
        updated_at: new Date()
      }
    });

    await organizationalContextCache.invalidateUser(String(existing.user_id));
    await cacheInvalidationService.invalidateStrukturTree(tenantId, [String(existing.user_id)]);
    await invalidateEskulCache(tenantId);
    return { success: true };
  },

  /**
   * Ambil list guru aktif untuk picker pembina
   */
  async getGuruList(tenantId: string, search?: string) {
    const rows = await prisma.guru.findMany({
      where: {
        tenant_id: tenantId,
        jenis_ptk: 'PENDIDIK',
        ...(search ? {
          nama_guru: { contains: search, mode: 'insensitive' }
        } : {})
      },
      select: {
        id: true,
        nip: true,
        nama_guru: true
      },
      orderBy: { nama_guru: 'asc' },
      take: 200
    });
    return rows;
  }
};
