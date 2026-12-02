const mockSubmitFinal = jest.fn();
const mockIsUserAuthorized = jest.fn();
const mockRedisDel = jest.fn();

jest.mock('@/utils/prisma', () => ({
  prisma: {
    cbtJadwalUjian: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    cbtPesertaUjian: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    siswa: {
      count: jest.fn(),
    },
    guru: {
      findFirst: jest.fn(),
    },
    cbtSoal: {
      findMany: jest.fn(),
    },
  },
}));

jest.mock('@/utils/timezone.utils', () => ({
  getTenantTimezone: jest.fn().mockResolvedValue('Asia/Jakarta'),
}));

jest.mock('@/infra/redis/redisClient', () => ({
  getRedisConnection: () => ({
    del: mockRedisDel,
    set: jest.fn().mockResolvedValue('OK'),
    keys: jest.fn().mockResolvedValue([]),
  }),
}));

jest.mock('@/modules/auth/services/authorization.service', () => ({
  authorizationService: {
    isUserAuthorized: (...args: any[]) => mockIsUserAuthorized(...args),
  },
}));

jest.mock('../cbt-test-engine.service', () => ({
  CbtTestEngineService: {
    submitFinal: (...args: any[]) => mockSubmitFinal(...args),
    getBufferedSessionAnswers: async (_t: string, _j: string, _s: string, dbFallback?: unknown) =>
      Array.isArray(dbFallback) ? dbFallback : [],
  },
}));

import { prisma } from '@/utils/prisma';
import { CbtJadwalService } from '../cbt-jadwal.service';

const mockPrisma = prisma as any;

const proctorUser = {
  id: 'user-guru-1',
  role: 'GURU',
  guru_profile: { id: 'guru-1' },
};

const panitiaUser = {
  id: 'user-admin-1',
  role: 'ADMIN',
};

const baseJadwal = {
  id: 'jadwal-1',
  tenant_id: 'tenant-1',
  bank_soal_id: 'bank-1',
  tahun_pelajaran_id: 'tp-1',
  semester_id: 'sem-1',
  nama_sesi: 'PSAS - Bahasa Inggris (X TO 1 - R.07)',
  token_ujian: 'ZBT29Y',
  status: 'ACTIVE',
  durasi_menit: 60,
  toleransi_terlambat_menit: 15,
  waktu_diaktifkan: new Date(Date.now() - 30 * 60 * 1000), // 30 menit lalu (toleransi 15 mnt sudah lewat)
  tanggal_mulai: new Date(Date.now() - 30 * 60 * 1000),
  tanggal_selesai: new Date(Date.now() + 30 * 60 * 1000),
  target_kelas_ids: ['kls-x-to-1'],
  setting_keamanan: { pengawas_1_id: 'guru-1' },
  BankSoal: { mapel_id: 'mapel-1', guru_id: 'guru-2' },
};

describe('CbtJadwalService — Strict Complete Guard, Auto-Finalisasi & Reaktivasi', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsUserAuthorized.mockResolvedValue({ allowed: false });
    mockRedisDel.mockResolvedValue(1);
    mockSubmitFinal.mockResolvedValue({ success: true, status: 'FINISHED' });
    jest.spyOn(CbtJadwalService, 'getById').mockResolvedValue(baseJadwal as any);
    jest.spyOn(CbtJadwalService as any, 'invalidateScheduleCaches').mockResolvedValue(undefined);
    mockPrisma.cbtJadwalUjian.update.mockResolvedValue({ ...baseJadwal, status: 'COMPLETED' });
    mockPrisma.siswa.count.mockResolvedValue(35);
    mockPrisma.cbtPesertaUjian.count.mockResolvedValue(34);
  });

  it('MEMBLOKIR Pengawas saat masih ada siswa IN_PROGRESS dengan hak waktu tersisa > 0', async () => {
    mockPrisma.cbtPesertaUjian.findMany.mockResolvedValue([
      {
        id: 'p-1',
        siswa_id: 's-1',
        status: 'IN_PROGRESS',
        waktu_mulai: new Date(Date.now() - 10 * 60 * 1000),
        sisa_waktu_detik: 2400,
        updated_at: new Date(),
        jawaban_json: [{ soal_id: 'q1', jawaban_siswa: 'A' }],
        Siswa: { nama_siswa: 'MUHAMAD ANWAR' },
      },
    ]);

    await expect(
      CbtJadwalService.completeJadwal('tenant-1', 'jadwal-1', proctorUser)
    ).rejects.toThrow(/masih ada 1 siswa sedang mengerjakan dengan hak waktu ujian aktif/);

    expect(mockPrisma.cbtJadwalUjian.update).not.toHaveBeenCalled();
  });

  it('MEMBLOKIR Pengawas saat masa toleransi keterlambatan masih berlaku & masih ada siswa belum selesai', async () => {
    jest.spyOn(CbtJadwalService, 'getById').mockResolvedValue({
      ...baseJadwal,
      waktu_diaktifkan: new Date(Date.now() - 5 * 60 * 1000), // baru 5 menit (toleransi 15 menit)
      toleransi_terlambat_menit: 15,
    } as any);
    mockPrisma.cbtPesertaUjian.findMany.mockResolvedValue([]);

    await expect(
      CbtJadwalService.completeJadwal('tenant-1', 'jadwal-1', proctorUser)
    ).rejects.toThrow(/masa toleransi keterlambatan siswa masih berlaku/);

    expect(mockPrisma.cbtJadwalUjian.update).not.toHaveBeenCalled();
  });

  it('OTOMATIS memfinalisasi peserta STANDBY yang sudah punya jawaban tersimpan saat Pengawas menyelesaikan sesi', async () => {
    mockPrisma.cbtPesertaUjian.findMany.mockResolvedValue([
      {
        id: 'p-anwar',
        siswa_id: 's-anwar',
        status: 'STANDBY',
        waktu_mulai: new Date(Date.now() - 65 * 60 * 1000),
        sisa_waktu_detik: 0,
        updated_at: new Date(Date.now() - 5 * 60 * 1000),
        jawaban_json: [{ soal_id: 'q1', jawaban_siswa: 'B' }],
        Siswa: { nama_siswa: 'MUHAMAD ANWAR' },
      },
      {
        id: 'p-alfa',
        siswa_id: 's-alfa',
        status: 'STANDBY',
        waktu_mulai: null,
        sisa_waktu_detik: 3600,
        updated_at: new Date(),
        jawaban_json: [],
        Siswa: { nama_siswa: 'SISWA TIDAK HADIR' },
      },
    ]);

    const res: any = await CbtJadwalService.completeJadwal('tenant-1', 'jadwal-1', proctorUser);

    expect(mockSubmitFinal).toHaveBeenCalledTimes(1);
    expect(mockSubmitFinal).toHaveBeenCalledWith('tenant-1', 'jadwal-1', 's-anwar', {
      jawaban_final: [{ soal_id: 'q1', jawaban_siswa: 'B' }],
    });
    expect(res.auto_finalized_count).toBe(1);
    expect(mockPrisma.cbtJadwalUjian.update).toHaveBeenCalledWith({
      where: { id: 'jadwal-1' },
      data: { status: 'COMPLETED' },
    });
  });

  it('MEMBLOKIR Pengawas mereaktivasi sesi COMPLETED, tetapi MENGIZINKAN Panitia/Admin', async () => {
    jest.spyOn(CbtJadwalService, 'getById').mockResolvedValue({
      ...baseJadwal,
      status: 'COMPLETED',
    } as any);
    mockPrisma.cbtSoal.findMany.mockResolvedValue([]);
    mockPrisma.cbtJadwalUjian.update.mockResolvedValue({ ...baseJadwal, status: 'ACTIVE' });

    await expect(
      CbtJadwalService.activateJadwal('tenant-1', 'jadwal-1', proctorUser)
    ).rejects.toThrow(/hanya dapat direaktivasi oleh Panitia CBT atau Admin/);

    const reactivated = await CbtJadwalService.activateJadwal('tenant-1', 'jadwal-1', panitiaUser);
    expect(reactivated.status).toBe('ACTIVE');
  });
});
