jest.mock('@/utils/timezone.utils', () => ({
  getTenantTimezone: jest.fn().mockResolvedValue('Asia/Jakarta'),
}));

jest.mock('@/infra/redis/redisClient', () => ({
  getRedisConnection: jest.fn(),
}));

jest.mock('@/utils/cache-invalidation.service', () => ({
  cacheInvalidationService: {
    invalidateRaporCache: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('@/modules/auth/services/authorization.service', () => ({
  authorizationService: {
    isUserAuthorized: jest.fn(),
    invalidateUserCapabilities: jest.fn(),
  },
}));

jest.mock('../cbt-test-engine.service', () => ({
  CbtTestEngineService: {
    invalidateClassExamsCache: jest.fn(),
  },
}));

jest.mock('@/modules/dashboard/services/sub/dashboard-action-hub.service', () => ({
  clearDashboardActionHubCache: jest.fn(),
}));

jest.mock('@/utils/prisma', () => ({
  prisma: {
    guruMapel: { findMany: jest.fn() },
    unitPengajaran: { findMany: jest.fn() },
    jadwalKBM: { findMany: jest.fn() },
    cbtBankSoal: { findFirst: jest.fn() },
    cbtJadwalUjian: {
      count: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    cbtPesertaUjian: { groupBy: jest.fn() },
    siswa: { groupBy: jest.fn() },
    cbtSoal: { findMany: jest.fn() },
    guru: { findFirst: jest.fn() },
  },
}));

import { prisma } from '@/utils/prisma';
import { getRedisConnection } from '@/infra/redis/redisClient';
import { CbtJadwalService } from '../cbt-jadwal.service';

describe('CbtJadwalService — Shared Bank Soal Visibility & Remedial Guard Isolation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getRedisConnection as jest.Mock).mockReturnValue(null);
    (prisma.cbtSoal.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.cbtPesertaUjian.groupBy as jest.Mock).mockResolvedValue([]);
    (prisma.siswa.groupBy as jest.Mock).mockResolvedValue([]);
  });

  it('menyertakan klausul BankSoal.Kontributor berpasangan dengan target_kelas_ids pada list(guru_id)', async () => {
    (prisma.guruMapel.findMany as jest.Mock).mockResolvedValue([
      { mapel_id: 'mapel-1', kelas_id: 'kelas-b1' },
    ]);
    (prisma.unitPengajaran.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.jadwalKBM.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.cbtJadwalUjian.count as jest.Mock).mockResolvedValue(0);
    (prisma.cbtJadwalUjian.findMany as jest.Mock).mockResolvedValue([]);

    await CbtJadwalService.list('tenant-1', { guru_id: 'guru-b', page: 1, limit: 100 });

    const countCall = (prisma.cbtJadwalUjian.count as jest.Mock).mock.calls[0][0];
    const orList = countCall.where.AND.find((c: any) => Array.isArray(c.OR))?.OR || [];

    expect(orList).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          BankSoal: {
            Kontributor: { some: { guru_id: 'guru-b', tenant_id: 'tenant-1' } },
          },
          target_kelas_ids: { array_contains: ['kelas-b1'] },
        }),
      ])
    );
  });

  it('mengizinkan Guru A dan Guru B pada Bank Soal shared membuat sesi Remedial Akbar aktif untuk kelas & siswa berbeda', async () => {
    (prisma.cbtBankSoal.findFirst as jest.Mock).mockResolvedValue({
      id: 'bank-shared-1',
      tenant_id: 'tenant-1',
      guru_id: 'guru-a',
      alokasi_menit: 60,
      acak_soal: true,
      acak_opsi: true,
      _count: { Soal: 20 },
    });

    // Sudah ada sesi remedial akbar aktif milik Guru A untuk kelas-a1 & siswa-a1
    (prisma.cbtJadwalUjian.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'rem-guru-a',
        nama_sesi: '[REMEDIAL AKBAR] Matematika (Kelas Guru A)',
        status: 'ACTIVE',
        target_kelas_ids: ['kelas-a1'],
        setting_keamanan: {
          is_remedial: true,
          created_by_guru_id: 'guru-a',
          target_siswa_ids: ['siswa-a1', 'siswa-a2'],
        },
      },
    ]);

    (prisma.cbtJadwalUjian.create as jest.Mock).mockResolvedValue({
      id: 'rem-guru-b',
      bank_soal_id: 'bank-shared-1',
      nama_sesi: '[REMEDIAL AKBAR] Matematika (Kelas Guru B)',
      status: 'ACTIVE',
      target_kelas_ids: ['kelas-b1'],
      BankSoal: { kode_bank: 'MTK-1', judul: 'Matematika X' },
    });

    const created = await CbtJadwalService.create(
      'tenant-1',
      {
        bank_soal_id: 'bank-shared-1',
        tahun_pelajaran_id: 'tp-1',
        semester_id: 'sem-1',
        nama_sesi: '[REMEDIAL AKBAR] Matematika (Kelas Guru B)',
        tanggal_mulai: '2026-12-08T08:00:00.000Z',
        tanggal_selesai: '2026-12-10T08:00:00.000Z',
        target_kelas_ids: ['kelas-b1'],
        status: 'ACTIVE',
        setting_keamanan: {
          is_remedial: true,
          created_by_guru_id: 'guru-b',
          target_siswa_ids: ['siswa-b1'],
        },
      },
      'GURU'
    );

    expect(created.id).toBe('rem-guru-b');
    expect(prisma.cbtJadwalUjian.create).toHaveBeenCalledTimes(1);
  });

  it('tetap memblokir duplikat sesi remedial aktif apabila siswa atau kelas sasaran bertabrakan', async () => {
    (prisma.cbtBankSoal.findFirst as jest.Mock).mockResolvedValue({
      id: 'bank-shared-1',
      tenant_id: 'tenant-1',
      guru_id: 'guru-a',
      alokasi_menit: 60,
      acak_soal: true,
      acak_opsi: true,
      _count: { Soal: 20 },
    });

    (prisma.cbtJadwalUjian.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'rem-guru-b-1',
        nama_sesi: '[REMEDIAL AKBAR] Sesi 1',
        status: 'ACTIVE',
        target_kelas_ids: ['kelas-b1'],
        setting_keamanan: {
          is_remedial: true,
          created_by_guru_id: 'guru-b',
          target_siswa_ids: ['siswa-b1', 'siswa-b2'],
        },
      },
    ]);

    await expect(
      CbtJadwalService.create(
        'tenant-1',
        {
          bank_soal_id: 'bank-shared-1',
          tahun_pelajaran_id: 'tp-1',
          semester_id: 'sem-1',
          nama_sesi: '[REMEDIAL AKBAR] Sesi Duplikat',
          tanggal_mulai: '2026-12-08T08:00:00.000Z',
          tanggal_selesai: '2026-12-10T08:00:00.000Z',
          target_kelas_ids: ['kelas-b1'],
          status: 'ACTIVE',
          setting_keamanan: {
            is_remedial: true,
            created_by_guru_id: 'guru-b',
            target_siswa_ids: ['siswa-b2'],
          },
        },
        'GURU'
      )
    ).rejects.toThrow('Sudah ada sesi remedial yang masih aktif');

    expect(prisma.cbtJadwalUjian.create).not.toHaveBeenCalled();
  });
});
