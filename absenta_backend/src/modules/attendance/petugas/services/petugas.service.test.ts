import { classifyPetugasSlot, PetugasService } from './petugas.service';
import { prisma } from '@/utils/prisma';
import { organizationalContextCache } from '@/modules/auth/services/organizational-context-cache';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';

jest.mock('@/utils/prisma', () => ({
  prisma: {
    $transaction: jest.fn(),
    organizationalAssignment: {
      count: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    organizationalPosition: {
      upsert: jest.fn(),
    },
    tahunPelajaran: {
      findFirst: jest.fn(),
    },
    siswa: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
  },
}));

jest.mock('@/modules/auth/services/organizational-context-cache', () => ({
  organizationalContextCache: {
    invalidateUser: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('@/utils/cache-invalidation.service', () => ({
  cacheInvalidationService: {
    invalidateStrukturTree: jest.fn().mockResolvedValue(undefined),
  },
}));

describe('classifyPetugasSlot', () => {
  it('tidak boleh menganggap Wakil KM sebagai KM', () => {
    expect(classifyPetugasSlot({ custom_title: 'Wakil KM', is_leader: false })).toBe('wkm');
    expect(classifyPetugasSlot({ custom_title: 'Wakil Ketua Murid', is_leader: false })).toBe('wkm');
    expect(classifyPetugasSlot({ assignment_flag: 'WKM', custom_title: 'Wakil KM', is_leader: false })).toBe('wkm');
  });

  it('mengklasifikasikan KM, Sekretaris, dan Bendahara secara tegas', () => {
    expect(classifyPetugasSlot({ custom_title: 'Ketua Murid (KM)', is_leader: true })).toBe('km');
    expect(classifyPetugasSlot({ assignment_flag: 'KM', custom_title: 'KM', is_leader: true })).toBe('km');
    expect(classifyPetugasSlot({ custom_title: 'Sekretaris 1', is_leader: false })).toBe('sekretaris');
    expect(classifyPetugasSlot({ assignment_flag: 'SEKRETARIS_2', custom_title: 'Sekretaris 2', is_leader: false })).toBe('sekretaris');
    expect(classifyPetugasSlot({ assignment_flag: 'BENDAHARA_1', custom_title: 'Bendahara 1', is_leader: false })).toBe('bendahara');
  });
});

describe('PetugasService atomic CRUD (syncSlot, clearClass, unassign)', () => {
  const service = new PetugasService();
  const scope = { tenantId: 'tenant-1', tenantWide: true, kelasIds: ['kelas-1'] } as any;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('syncSlot wkm tidak menghapus atau mengubah KM yang sudah ada', async () => {
    const mockTx = {
      organizationalPosition: {
        upsert: jest.fn().mockResolvedValue({ id: 'pos-petugas', code: 'PETUGAS_KELAS' }),
      },
      tahunPelajaran: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tp-1' }),
      },
      siswa: {
        findMany: jest.fn().mockResolvedValue([{ id: 'siswa-wkm', user_id: 'user-wkm', kelas_id: 'kelas-1' }]),
      },
      organizationalAssignment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'assign-km',
            user_id: 'user-km',
            custom_title: 'Ketua Murid (KM)',
            assignment_flag: 'KM',
            is_leader: true,
            is_active: true,
            tahun_pelajaran_id: 'tp-1',
          },
        ]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'assign-wkm', user_id: 'user-wkm' }),
        update: jest.fn(),
      },
    };

    (prisma.$transaction as jest.Mock).mockImplementation(async (cb) => cb(mockTx));
    (prisma.organizationalAssignment.count as jest.Mock).mockResolvedValue(2);
    (prisma.organizationalAssignment.findMany as jest.Mock).mockResolvedValue([]);

    await service.syncSlot({ kelas_id: 'kelas-1', slot: 'wkm', siswa_ids: ['siswa-wkm'] }, scope);

    // KM assignment MUST NOT be deleted
    const deleteCalls = mockTx.organizationalAssignment.deleteMany.mock.calls;
    for (const [arg] of deleteCalls) {
      expect(arg?.where?.id?.in || []).not.toContain('assign-km');
    }

    // WKM created with explicit assignment_flag 'WKM' and is_leader: false
    expect(mockTx.organizationalAssignment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          user_id: 'user-wkm',
          kelas_id: 'kelas-1',
          custom_title: 'Wakil Ketua Murid',
          assignment_flag: 'WKM',
          is_leader: false,
          is_active: true,
        }),
      })
    );
    expect(organizationalContextCache.invalidateUser).toHaveBeenCalledWith('user-wkm');
  });

  it('syncSlot menghapus (hard-delete) siswa lama saat diganti atau dikosongkan agar tidak ada siswa tertinggal', async () => {
    const mockTx = {
      organizationalPosition: {
        upsert: jest.fn().mockResolvedValue({ id: 'pos-petugas', code: 'PETUGAS_KELAS' }),
      },
      tahunPelajaran: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tp-1' }),
      },
      siswa: {
        findMany: jest.fn().mockResolvedValue([{ id: 'siswa-sec-baru', user_id: 'user-sec-baru', kelas_id: 'kelas-1' }]),
      },
      organizationalAssignment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'assign-sec-lama-1',
            user_id: 'user-sec-lama-1',
            custom_title: 'Sekretaris 1',
            assignment_flag: 'SEKRETARIS_1',
            is_leader: false,
            is_active: true,
            tahun_pelajaran_id: 'tp-1',
          },
          {
            id: 'assign-sec-lama-2',
            user_id: 'user-sec-lama-2',
            custom_title: 'Sekretaris 2',
            assignment_flag: 'SEKRETARIS_2',
            is_leader: false,
            is_active: true,
            tahun_pelajaran_id: 'tp-1',
          },
        ]),
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'assign-sec-baru', user_id: 'user-sec-baru' }),
        update: jest.fn(),
      },
    };

    (prisma.$transaction as jest.Mock).mockImplementation(async (cb) => cb(mockTx));
    (prisma.organizationalAssignment.count as jest.Mock).mockResolvedValue(1);
    (prisma.organizationalAssignment.findMany as jest.Mock).mockResolvedValue([]);

    await service.syncSlot(
      { kelas_id: 'kelas-1', slot: 'sekretaris', siswa_ids: ['siswa-sec-baru'] },
      scope
    );

    expect(mockTx.organizationalAssignment.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['assign-sec-lama-1', 'assign-sec-lama-2'] } },
    });
    expect(organizationalContextCache.invalidateUser).toHaveBeenCalledWith('user-sec-lama-1');
    expect(organizationalContextCache.invalidateUser).toHaveBeenCalledWith('user-sec-lama-2');
    expect(organizationalContextCache.invalidateUser).toHaveBeenCalledWith('user-sec-baru');
    expect(cacheInvalidationService.invalidateStrukturTree).toHaveBeenCalled();
  });

  it('syncSlot dengan siswa_ids kosong menghapus total slot tersebut', async () => {
    const mockTx = {
      organizationalPosition: {
        upsert: jest.fn().mockResolvedValue({ id: 'pos-petugas', code: 'PETUGAS_KELAS' }),
      },
      tahunPelajaran: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tp-1' }),
      },
      siswa: { findMany: jest.fn() },
      organizationalAssignment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'assign-wkm-lama',
            user_id: 'user-wkm-lama',
            custom_title: 'Wakil Ketua Murid',
            assignment_flag: 'WKM',
            is_leader: false,
            is_active: true,
            tahun_pelajaran_id: 'tp-1',
          },
        ]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };

    (prisma.$transaction as jest.Mock).mockImplementation(async (cb) => cb(mockTx));
    (prisma.organizationalAssignment.count as jest.Mock).mockResolvedValue(0);
    (prisma.organizationalAssignment.findMany as jest.Mock).mockResolvedValue([]);

    await service.syncSlot({ kelas_id: 'kelas-1', slot: 'wkm', siswa_ids: [] }, scope);

    expect(mockTx.organizationalAssignment.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['assign-wkm-lama'] } },
    });
    expect(mockTx.organizationalAssignment.create).not.toHaveBeenCalled();
    expect(organizationalContextCache.invalidateUser).toHaveBeenCalledWith('user-wkm-lama');
  });

  it('unassign melakukan hard-delete pada OrganizationalAssignment dan menginvalidasi cache', async () => {
    (prisma.organizationalAssignment.findFirst as jest.Mock).mockResolvedValue({
      id: 'assign-1',
      user_id: 'user-1',
      kelas_id: 'kelas-1',
    });
    (prisma.organizationalAssignment.delete as jest.Mock).mockResolvedValue({ id: 'assign-1' });

    await service.unassign('assign-1', scope);

    expect(prisma.organizationalAssignment.delete).toHaveBeenCalledWith({ where: { id: 'assign-1' } });
    expect(organizationalContextCache.invalidateUser).toHaveBeenCalledWith('user-1');
    expect(cacheInvalidationService.invalidateStrukturTree).toHaveBeenCalledWith('tenant-1', ['user-1']);
  });
});
