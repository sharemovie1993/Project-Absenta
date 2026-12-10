import { prisma } from '@/utils/prisma';
import { DataScope } from '../../../../types/fastify';
import { organizationalContextCache } from '@/modules/auth/services/organizational-context-cache';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { applyDataScope } from '@/utils/applyDataScope';
import { clearDashboardActionHubCache } from '@/modules/dashboard/services/sub/dashboard-action-hub.service';

export type PetugasSlotType = 'km' | 'wkm' | 'sekretaris' | 'bendahara';

export interface AssignPetugasInput {
  siswa_id: string;
  kelas_id: string;
  custom_title?: string;
  is_leader?: boolean;
  assignment_flag?: string;
}

export interface SyncPetugasSlotInput {
  kelas_id: string;
  slot: PetugasSlotType;
  siswa_ids: string[];
}

export function classifyPetugasSlot(record: {
  assignment_flag?: string | null;
  custom_title?: string | null;
  is_leader?: boolean | null;
}): PetugasSlotType | null {
  const flag = String(record.assignment_flag || '').trim().toUpperCase();
  if (flag === 'KM') return 'km';
  if (flag === 'WKM') return 'wkm';
  if (flag === 'SEKRETARIS' || flag === 'SEKRETARIS_1' || flag === 'SEKRETARIS_2') return 'sekretaris';
  if (flag === 'BENDAHARA' || flag === 'BENDAHARA_1' || flag === 'BENDAHARA_2') return 'bendahara';

  const title = String(record.custom_title || '').trim().toLowerCase();
  if (title.includes('wakil') && (title.includes('km') || title.includes('ketua'))) {
    return 'wkm';
  }
  if (title.includes('sekretaris')) {
    return 'sekretaris';
  }
  if (title.includes('bendahara')) {
    return 'bendahara';
  }
  if (
    record.is_leader ||
    title.includes('ketua murid') ||
    title.includes('ketua kelas') ||
    title === 'km' ||
    title.includes('(km)')
  ) {
    return 'km';
  }
  return null;
}

function buildSlotMetadata(slot: PetugasSlotType, index: number, totalCount: number): {
  custom_title: string;
  assignment_flag: string;
  is_leader: boolean;
} {
  if (slot === 'km') {
    return { custom_title: 'Ketua Murid (KM)', assignment_flag: 'KM', is_leader: true };
  }
  if (slot === 'wkm') {
    return { custom_title: 'Wakil Ketua Murid', assignment_flag: 'WKM', is_leader: false };
  }
  if (slot === 'sekretaris') {
    return {
      custom_title: index === 0 ? 'Sekretaris 1' : 'Sekretaris 2',
      assignment_flag: index === 0 ? 'SEKRETARIS_1' : 'SEKRETARIS_2',
      is_leader: false,
    };
  }
  return {
    custom_title: index === 0 ? (totalCount > 1 ? 'Bendahara 1' : 'Bendahara') : 'Bendahara 2',
    assignment_flag: index === 0 ? 'BENDAHARA_1' : 'BENDAHARA_2',
    is_leader: false,
  };
}

export class PetugasService {
  async getAll(scope: DataScope, params?: { page?: number; limit?: number; search?: string; kelas_id?: string }) {
    const tenantId = scope.tenantId;
    if (!tenantId) throw new Error('Tenant ID required');

    const page = params?.page || 1;
    const limit = params?.limit || 10;
    const skip = (page - 1) * limit;

    let where: any = {
      tenant_id: tenantId,
      is_active: true,
      AND: [
        { OR: [{ start_date: null }, { start_date: { lte: new Date() } }] },
        { OR: [{ end_date: null }, { end_date: { gte: new Date() } }] },
        { OR: [{ tahun_pelajaran_id: null }, { TahunPelajaran: { is_active: true } }] },
      ],
      Position: { code: 'PETUGAS_KELAS' },
    };

    // Apply Scoping
    where = applyDataScope(where, scope);

    if (params?.kelas_id) {
      where.kelas_id = params.kelas_id;
    }

    if (params?.search) {
      where.User = {
        Siswa: {
          nama_siswa: { contains: params.search, mode: 'insensitive' },
        },
      };
    }

    const [total, results] = await Promise.all([
      prisma.organizationalAssignment.count({ where }),
      prisma.organizationalAssignment.findMany({
        where,
        include: {
          User: {
            select: {
              id: true,
              email: true,
              full_name: true,
              Siswa: {
                select: {
                  id: true,
                  nama_siswa: true,
                  nis: true,
                  nisn: true,
                  user_id: true,
                  kelas_id: true,
                  Kelas: { select: { id: true, nama_kelas: true } },
                },
              },
            },
          },
          Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
          Position: { select: { id: true, code: true, name: true } },
        },
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
      }),
    ]);

    // Transform data to lift Siswa to root level for Frontend compatibility
    const data = results.map((item: any) => {
      const { User, ...assignment } = item;
      return {
        ...assignment,
        Siswa: User?.Siswa || null,
        user_email: User?.email,
        user_full_name: User?.full_name
      };
    });

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async assign(input: AssignPetugasInput, scope: DataScope) {
    const tenantId = scope.tenantId;
    if (!tenantId) throw new Error('Tenant ID required');

    const result = await prisma.$transaction(async (tx) => {
      const siswa = await tx.siswa.findFirst({
        where: { id: input.siswa_id, tenant_id: tenantId },
        select: { id: true, user_id: true, kelas_id: true },
      });
      if (!siswa?.user_id) throw new Error('Siswa not found');
      if (String(siswa.kelas_id || '') !== String(input.kelas_id)) {
        throw new Error('Siswa tidak terdaftar pada kelas tersebut');
      }

      // Check Scoping for assignment
      if (
        Array.isArray(scope.kelasIds) && 
        scope.kelasIds.length > 0 && 
        !scope.tenantWide && 
        !scope.kelasIds.map(String).includes(String(input.kelas_id))
      ) {
        throw new Error('Anda tidak memiliki otoritas untuk menambah petugas di kelas ini');
      }

      const position = await tx.organizationalPosition.upsert({
        where: { tenant_id_code: { tenant_id: tenantId, code: 'PETUGAS_KELAS' } },
        create: {
          tenant_id: tenantId,
          code: 'PETUGAS_KELAS',
          name: 'Petugas Kelas',
          scope_type: 'attendance',
          unit_type: 'kelas',
          is_active: true,
          updated_at: new Date(),
        },
        update: { updated_at: new Date(), is_active: true },
      });

      const activeTp = await tx.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });

      // Bersihkan penugasan PETUGAS_KELAS siswa ini di kelas lain agar tidak tertinggal
      await tx.organizationalAssignment.deleteMany({
        where: {
          tenant_id: tenantId,
          user_id: siswa.user_id,
          position_id: position.id,
          kelas_id: { not: input.kelas_id },
        },
      });

      const activeExists = await tx.organizationalAssignment.findFirst({
        where: {
          tenant_id: tenantId,
          user_id: siswa.user_id,
          position_id: position.id,
          kelas_id: input.kelas_id,
          is_active: true,
        },
        select: { id: true, custom_title: true, is_leader: true, assignment_flag: true, user_id: true },
      });

      if (activeExists) {
        if (input.custom_title !== undefined || input.is_leader !== undefined || input.assignment_flag !== undefined) {
          return tx.organizationalAssignment.update({
            where: { id: activeExists.id },
            data: {
              custom_title: input.custom_title !== undefined ? input.custom_title : activeExists.custom_title,
              is_leader: input.is_leader !== undefined ? input.is_leader : activeExists.is_leader,
              assignment_flag: input.assignment_flag !== undefined ? input.assignment_flag : activeExists.assignment_flag,
              updated_at: new Date(),
            },
          });
        }
        return activeExists;
      }

      const inactive = await tx.organizationalAssignment.findFirst({
        where: {
          tenant_id: tenantId,
          user_id: siswa.user_id,
          position_id: position.id,
          kelas_id: input.kelas_id,
          is_active: false,
        },
        select: { id: true, custom_title: true, is_leader: true, assignment_flag: true },
      });

      if (inactive) {
        return tx.organizationalAssignment.update({
          where: { id: inactive.id },
          data: {
            is_active: true,
            start_date: new Date(),
            end_date: null,
            custom_title: input.custom_title !== undefined ? input.custom_title : inactive.custom_title,
            is_leader: input.is_leader !== undefined ? input.is_leader : inactive.is_leader,
            assignment_flag: input.assignment_flag !== undefined ? input.assignment_flag : inactive.assignment_flag,
            tahun_pelajaran_id: activeTp?.id || null,
            updated_at: new Date()
          },
        });
      }

      return tx.organizationalAssignment.create({
        data: {
          tenant_id: tenantId,
          position_id: position.id,
          user_id: siswa.user_id,
          kelas_id: input.kelas_id,
          unit_id: null,
          tahun_pelajaran_id: activeTp?.id || null,
          custom_title: input.custom_title || null,
          assignment_flag: input.assignment_flag || null,
          is_leader: input.is_leader ?? false,
          start_date: new Date(),
          end_date: null,
          is_active: true,
          updated_at: new Date(),
        } as any,
      });
    });

    const affectedUid = String((result as any).user_id);
    await organizationalContextCache.invalidateUser(affectedUid);
    await cacheInvalidationService.invalidateStrukturTree(tenantId, [affectedUid]).catch(() => null);
    clearDashboardActionHubCache(tenantId);
    return result;
  }

  /**
   * Sinkronisasi atomik 1 slot struktur organisasi kelas (KM, Wakil KM, Sekretaris, Bendahara)
   * ke tabel OrganizationalAssignment:
   * - Menghapus (hard-delete) seluruh siswa lama pada slot tersebut yang tidak lagi dipilih
   *   sehingga tidak ada record tertinggal di database.
   * - Meng-upsert siswa baru secara atomik dengan assignment_flag & custom_title yang tegas.
   * - Mendukung penghapusan slot total saat siswa_ids = [].
   */
  async syncSlot(input: SyncPetugasSlotInput, scope: DataScope) {
    const tenantId = scope.tenantId;
    if (!tenantId) throw new Error('Tenant ID required');

    if (
      Array.isArray(scope.kelasIds) &&
      scope.kelasIds.length > 0 &&
      !scope.tenantWide &&
      !scope.kelasIds.map(String).includes(String(input.kelas_id))
    ) {
      throw new Error('Anda tidak memiliki otoritas untuk mengelola struktur kelas ini');
    }

    const maxAllowed = input.slot === 'km' || input.slot === 'wkm' ? 1 : 2;
    const uniqueSiswaIds = Array.from(
      new Set((input.siswa_ids || []).map((id) => String(id).trim()).filter(Boolean))
    ).slice(0, maxAllowed);

    const affectedUserIds = new Set<string>();

    await prisma.$transaction(async (tx) => {
      const position = await tx.organizationalPosition.upsert({
        where: { tenant_id_code: { tenant_id: tenantId, code: 'PETUGAS_KELAS' } },
        create: {
          tenant_id: tenantId,
          code: 'PETUGAS_KELAS',
          name: 'Petugas Kelas',
          scope_type: 'attendance',
          unit_type: 'kelas',
          is_active: true,
          updated_at: new Date(),
        },
        update: { updated_at: new Date(), is_active: true },
      });

      const activeTp = await tx.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      const activeTpId = activeTp?.id || null;

      // Validasi semua siswa target milik kelas ini & punya user_id
      const orderedTargetSiswa: Array<{ id: string; user_id: string }> = [];
      if (uniqueSiswaIds.length > 0) {
        const siswaRows = await tx.siswa.findMany({
          where: { id: { in: uniqueSiswaIds }, tenant_id: tenantId },
          select: { id: true, user_id: true, kelas_id: true },
        });
        const siswaById = new Map(siswaRows.map((s) => [String(s.id), s]));

        for (const sid of uniqueSiswaIds) {
          const found = siswaById.get(sid);
          if (!found?.user_id) {
            throw new Error('Siswa tidak ditemukan atau belum memiliki akun pengguna');
          }
          if (String(found.kelas_id || '') !== String(input.kelas_id)) {
            throw new Error('Siswa tidak terdaftar pada kelas tersebut');
          }
          orderedTargetSiswa.push({ id: found.id, user_id: found.user_id });
        }
      }

      const targetUserIdSet = new Set(orderedTargetSiswa.map((s) => String(s.user_id)));

      // Ambil seluruh assignment PETUGAS_KELAS (aktif maupun non-aktif) pada kelas ini
      const existingClassAssignments = await tx.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          position_id: position.id,
          kelas_id: input.kelas_id,
        },
        select: {
          id: true,
          user_id: true,
          custom_title: true,
          assignment_flag: true,
          is_leader: true,
          is_active: true,
          tahun_pelajaran_id: true,
        },
      });

      // Hapus seluruh baris pada slot ini yang user-nya sudah tidak terpilih (atau duplikat TP lama / non-aktif)
      const idsToDelete: string[] = [];
      for (const row of existingClassAssignments) {
        const rowSlot = classifyPetugasSlot(row);
        if (rowSlot === input.slot) {
          const isStillTarget = targetUserIdSet.has(String(row.user_id));
          const isMatchingTp = (row.tahun_pelajaran_id || null) === activeTpId;
          if (!isStillTarget || !isMatchingTp) {
            idsToDelete.push(row.id);
            affectedUserIds.add(String(row.user_id));
          }
        }
      }

      if (idsToDelete.length > 0) {
        await tx.organizationalAssignment.deleteMany({
          where: { id: { in: idsToDelete } },
        });
      }

      // Upsert setiap siswa target pada slot ini secara presisi
      for (let idx = 0; idx < orderedTargetSiswa.length; idx++) {
        const target = orderedTargetSiswa[idx];
        const meta = buildSlotMetadata(input.slot, idx, orderedTargetSiswa.length);
        affectedUserIds.add(String(target.user_id));

        // Bersihkan assignment PETUGAS_KELAS user ini di kelas LAIN atau TP lama agar tidak ada record tertinggal
        await tx.organizationalAssignment.deleteMany({
          where: {
            tenant_id: tenantId,
            position_id: position.id,
            user_id: target.user_id,
            OR: [
              { kelas_id: { not: input.kelas_id } },
              {
                kelas_id: input.kelas_id,
                NOT: { tahun_pelajaran_id: activeTpId },
              },
            ],
          },
        });

        const existingForUser = await tx.organizationalAssignment.findFirst({
          where: {
            tenant_id: tenantId,
            position_id: position.id,
            user_id: target.user_id,
            kelas_id: input.kelas_id,
            tahun_pelajaran_id: activeTpId,
          },
          select: { id: true },
        });

        if (existingForUser) {
          await tx.organizationalAssignment.update({
            where: { id: existingForUser.id },
            data: {
              is_active: true,
              start_date: new Date(),
              end_date: null,
              custom_title: meta.custom_title,
              assignment_flag: meta.assignment_flag,
              is_leader: meta.is_leader,
              updated_at: new Date(),
            },
          });
        } else {
          await tx.organizationalAssignment.create({
            data: {
              tenant_id: tenantId,
              position_id: position.id,
              user_id: target.user_id,
              kelas_id: input.kelas_id,
              unit_id: null,
              tahun_pelajaran_id: activeTpId,
              custom_title: meta.custom_title,
              assignment_flag: meta.assignment_flag,
              is_leader: meta.is_leader,
              start_date: new Date(),
              end_date: null,
              is_active: true,
              updated_at: new Date(),
            } as any,
          });
        }
      }
    });

    const userIdList = Array.from(affectedUserIds);
    await Promise.all(userIdList.map((uid) => organizationalContextCache.invalidateUser(uid)));
    await cacheInvalidationService.invalidateStrukturTree(tenantId, userIdList).catch(() => null);
    clearDashboardActionHubCache(tenantId);

    return this.getAll(scope, { page: 1, limit: 50, kelas_id: input.kelas_id });
  }

  /**
   * Menghapus seluruh penugasan PETUGAS_KELAS pada suatu kelas (Reset Struktur Kelas)
   * secara permanen dari OrganizationalAssignment agar tidak ada siswa tertinggal.
   */
  async clearClass(kelasId: string, scope: DataScope) {
    const tenantId = scope.tenantId;
    if (!tenantId) throw new Error('Tenant ID required');

    if (
      Array.isArray(scope.kelasIds) &&
      scope.kelasIds.length > 0 &&
      !scope.tenantWide &&
      !scope.kelasIds.map(String).includes(String(kelasId))
    ) {
      throw new Error('Anda tidak memiliki otoritas untuk mereset petugas di kelas ini');
    }

    const existing = await prisma.organizationalAssignment.findMany({
      where: {
        tenant_id: tenantId,
        kelas_id: kelasId,
        Position: { code: 'PETUGAS_KELAS' },
      },
      select: { id: true, user_id: true },
    });

    if (existing.length > 0) {
      await prisma.organizationalAssignment.deleteMany({
        where: { id: { in: existing.map((e) => e.id) } },
      });
      const userIds = Array.from(new Set(existing.map((e) => String(e.user_id)).filter(Boolean)));
      await Promise.all(userIds.map((uid) => organizationalContextCache.invalidateUser(uid)));
      await cacheInvalidationService.invalidateStrukturTree(tenantId, userIds).catch(() => null);
      clearDashboardActionHubCache(tenantId);
    }

    return { deletedCount: existing.length };
  }

  async unassign(id: string, scope: DataScope) {
    const tenantId = scope.tenantId;
    if (!tenantId) throw new Error('Tenant ID required');

    const existing = await prisma.organizationalAssignment.findFirst({
      where: { id, tenant_id: tenantId, Position: { code: 'PETUGAS_KELAS' } },
      select: { id: true, user_id: true, kelas_id: true },
    });
    if (!existing) throw new Error('Assignment not found');

    if (
      Array.isArray(scope.kelasIds) &&
      scope.kelasIds.length > 0 &&
      !scope.tenantWide &&
      existing.kelas_id &&
      !scope.kelasIds.map(String).includes(String(existing.kelas_id))
    ) {
      throw new Error('Anda tidak memiliki otoritas untuk menghapus petugas di kelas ini');
    }

    await prisma.organizationalAssignment.delete({
      where: { id },
    });
    const uid = String(existing.user_id);
    await organizationalContextCache.invalidateUser(uid);
    await cacheInvalidationService.invalidateStrukturTree(tenantId, [uid]).catch(() => null);
    clearDashboardActionHubCache(tenantId);
  }
}

export const petugasService = new PetugasService();
