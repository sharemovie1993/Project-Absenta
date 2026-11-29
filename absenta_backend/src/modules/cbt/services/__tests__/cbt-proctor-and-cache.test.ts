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
    guru: { findFirst: jest.fn() },
    cbtJadwalUjian: { findFirst: jest.fn(), update: jest.fn() },
    cbtSoal: { findMany: jest.fn() },
  },
}));

import { prisma } from '@/utils/prisma';
import { getRedisConnection } from '@/infra/redis/redisClient';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { CbtJadwalService } from '../cbt-jadwal.service';

describe('CbtJadwalService — Proctor Authorization & Multi-Node Cache Invalidation', () => {
  let mockRedis: {
    set: jest.Mock;
    del: jest.Mock;
    publish: jest.Mock;
  };

  const baseJadwal = {
    id: 'jadwal-1',
    tenant_id: 'tenant-1',
    bank_soal_id: 'bank-1',
    nama_sesi: 'Matematika Ruang 1',
    durasi_menit: 90,
    token_ujian: 'ABC123',
    target_kelas_ids: ['kelas-1', 'kelas-2'],
    setting_keamanan: {
      pengawas_1_id: 'guru-proctor-1',
      ruang_ujian: 'R.01',
    },
    BankSoal: {
      guru_id: 'guru-pembuat',
      Mapel: { nama_mapel: 'Matematika', kode_mapel: 'MTK' },
      Guru: { nama_guru: 'Pembuat Soal', nip: '1980' },
      UnitPengajaran: null,
      Kontributor: [],
      Soal: [],
    },
    TahunPelajaran: { id: 'tp-1', tahun: '2026/2027', is_active: true },
    Semester: { id: 'sem-1', nama_semester: 'Ganjil', is_active: true },
    _count: { Peserta: 30 },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockRedis = {
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1),
      publish: jest.fn().mockResolvedValue(1),
    };
    (getRedisConnection as jest.Mock).mockReturnValue(mockRedis);
    (prisma.cbtJadwalUjian.findFirst as jest.Mock).mockResolvedValue(baseJadwal);
    (prisma.cbtSoal.findMany as jest.Mock).mockResolvedValue([
      { id: 's1', nomor_urut: 1, jenis_soal: 'PG', konten_pertanyaan: '1+1?', gambar_stimulus_url: null, bobot: 1, opsi_jawaban_json: [] },
    ]);
    (prisma.cbtJadwalUjian.update as jest.Mock).mockResolvedValue({
      ...baseJadwal,
      status: 'ACTIVE',
      waktu_diaktifkan: new Date(),
    });
  });

  it('allows plotted proctor teacher to activate session even without cbt.jadwal.manage role permission', async () => {
    (prisma.guru.findFirst as jest.Mock).mockResolvedValue({ id: 'guru-proctor-1' });
    (authorizationService.isUserAuthorized as jest.Mock).mockResolvedValue({ allowed: false });

    const result = await CbtJadwalService.activateJadwal('tenant-1', 'jadwal-1', {
      id: 'user-guru-1',
      roleName: 'GURU',
    });

    expect(result.status).toBe('ACTIVE');
    expect(prisma.guru.findFirst).toHaveBeenCalledWith({
      where: { user_id: 'user-guru-1', tenant_id: 'tenant-1' },
      select: { id: true },
    });
    expect(authorizationService.isUserAuthorized).not.toHaveBeenCalled();

    // Memastikan cache entry per-node & siswa ikut di-invalidate + event multi-node terpublikasi ke Redis
    expect(mockRedis.del).toHaveBeenCalledWith('cbt:tenant-1:jadwal-entry:jadwal-1');
    expect(mockRedis.del).toHaveBeenCalledWith('cbt:tenant-1:my-exams-meta:kelas-1');
    expect(mockRedis.del).toHaveBeenCalledWith('cbt:tenant-1:my-exams-meta:kelas-2');
    expect(mockRedis.publish).toHaveBeenCalledWith(
      'events:cbt_state_update',
      expect.stringContaining('"jadwal_ids":["jadwal-1"]')
    );
    expect(mockRedis.publish).toHaveBeenCalledWith(
      'events:cbt_state_update',
      expect.stringContaining('"status":"ACTIVE"')
    );
  });

  it('rejects unrelated teacher who is neither plotted as proctor nor authorized as panitia', async () => {
    (prisma.guru.findFirst as jest.Mock).mockResolvedValue({ id: 'guru-lain' });
    (authorizationService.isUserAuthorized as jest.Mock).mockResolvedValue({ allowed: false });

    await expect(
      CbtJadwalService.activateJadwal('tenant-1', 'jadwal-1', {
        id: 'user-guru-lain',
        roleName: 'GURU',
      })
    ).rejects.toThrow('Akses ditolak: Anda bukan pengawas atau proktor yang ditugaskan pada ruangan ini.');

    expect(authorizationService.isUserAuthorized).toHaveBeenCalledWith(
      'user-guru-lain',
      ['cbt.jadwal.manage'],
      expect.any(Object)
    );
    expect(prisma.cbtJadwalUjian.update).not.toHaveBeenCalled();
  });
});
