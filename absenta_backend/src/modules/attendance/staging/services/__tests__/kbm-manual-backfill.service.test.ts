import { KbmManualBackfillService } from '../kbm-manual-backfill.service';
import { AttendanceStagingService } from '../attendance-staging.service';
import { prisma } from '@/utils/prisma';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';

jest.mock('@/utils/prisma', () => ({
  prisma: {
    tahunPelajaran: { findFirst: jest.fn() },
    semester: { findFirst: jest.fn() },
    kelas: { findFirst: jest.fn() },
    guru: { findFirst: jest.fn() },
    jadwalKBM: { findMany: jest.fn() },
    siswa: { findMany: jest.fn() },
    siswaAkademik: { findMany: jest.fn(), create: jest.fn() },
    sesiAbsensi: { findFirst: jest.fn(), findMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('@/utils/cache-invalidation.service', () => ({
  cacheInvalidationService: {
    invalidateAttendanceCache: jest.fn().mockResolvedValue(undefined),
  },
}));

describe('KbmManualBackfillService.commitManualBackfill', () => {
  const tenantId = 'tenant-1';
  const teacherUser = { id: 'u-1', role: 'GURU', guru_id: 'guru-1' };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects with STAGING_GUARD_LOCKED when Admin Guard is disabled', async () => {
    jest.spyOn(AttendanceStagingService, 'assertGuardEnabled').mockRejectedValueOnce(
      Object.assign(new Error('Fitur Staging / Backfill sedang dikunci oleh Admin.'), {
        code: 'STAGING_GUARD_LOCKED',
      })
    );

    await expect(
      KbmManualBackfillService.commitManualBackfill(tenantId, teacherUser, {
        kelas_id: 'kls-1',
        mapel_id: 'mpl-1',
        dates: ['2026-08-10'],
        exceptions: [],
      })
    ).rejects.toMatchObject({ code: 'STAGING_GUARD_LOCKED' });
  });

  it('rejects with 403 when a teacher is not assigned to the requested kelas & mapel', async () => {
    jest.spyOn(AttendanceStagingService, 'assertGuardEnabled').mockResolvedValueOnce(undefined);
    (prisma.tahunPelajaran.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'tp-1' });
    (prisma.semester.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'sem-1' });
    (prisma.kelas.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'kls-1',
      nama_kelas: 'XI TKJ 1',
      tingkat: 11,
    });
    (prisma.jadwalKBM.findMany as jest.Mock).mockResolvedValueOnce([]);

    await expect(
      KbmManualBackfillService.commitManualBackfill(tenantId, teacherUser, {
        kelas_id: 'kls-1',
        mapel_id: 'mpl-other',
        dates: ['2026-08-10'],
        exceptions: [],
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('creates SesiAbsensi + AbsenSiswa with HADIR default & S/A exceptions, and skips existing live sessions', async () => {
    jest.spyOn(AttendanceStagingService, 'assertGuardEnabled').mockResolvedValueOnce(undefined);
    (prisma.tahunPelajaran.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'tp-1' });
    (prisma.semester.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'sem-1' });
    (prisma.kelas.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'kls-1',
      nama_kelas: 'XI TKJ 1',
      tingkat: 11,
    });
    (prisma.jadwalKBM.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'jdw-1',
        hari: 'SENIN',
        jam_mulai: '07:30',
        jam_selesai: '09:00',
        guru_id: 'guru-1',
        guru_pelaksana_id: null,
      },
    ]);
    (prisma.siswa.findMany as jest.Mock).mockResolvedValueOnce([
      { id: 's-1', nama_siswa: 'Andi' },
      { id: 's-2', nama_siswa: 'Budi' },
      { id: 's-3', nama_siswa: 'Citra' },
    ]);
    (prisma.siswaAkademik.findMany as jest.Mock).mockResolvedValueOnce([
      { id: 'sa-1', siswa_id: 's-1' },
      { id: 'sa-2', siswa_id: 's-2' },
      { id: 'sa-3', siswa_id: 's-3' },
    ]);

    // First date already has live session, second date is empty
    (prisma.sesiAbsensi.findFirst as jest.Mock)
      .mockResolvedValueOnce({ id: 'sesi-existing' })
      .mockResolvedValueOnce(null);

    const txSesiCreate = jest.fn().mockResolvedValue({ id: 'sesi-new-1' });
    const txAbsenCreateMany = jest.fn().mockResolvedValue({ count: 3 });
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) =>
      cb({
        sesiAbsensi: { create: txSesiCreate },
        absenSiswa: { createMany: txAbsenCreateMany },
      })
    );

    const res = await KbmManualBackfillService.commitManualBackfill(tenantId, teacherUser, {
      kelas_id: 'kls-1',
      mapel_id: 'mpl-1',
      dates: ['2026-08-03', '2026-08-10'],
      exceptions: [
        { tanggal: '2026-08-10', siswa_id: 's-2', status: 'SAKIT', catatan: 'Demam' },
        { tanggal: '2026-08-10', siswa_id: 's-3', status: 'ALPA' },
      ],
      skip_existing: true,
    });

    expect(res).toEqual({
      created_sessions: 1,
      skipped_sessions: 1,
      total_absen_rows: 3,
      total_hadir: 1,
      total_exceptions: 2,
    });

    expect(txSesiCreate).toHaveBeenCalledTimes(1);
    expect(txAbsenCreateMany).toHaveBeenCalledTimes(1);
    const createdRows = txAbsenCreateMany.mock.calls[0][0].data;
    expect(createdRows.find((r: any) => r.siswa_id === 's-1').status).toBe('HADIR');
    expect(createdRows.find((r: any) => r.siswa_id === 's-2').status).toBe('SAKIT');
    expect(createdRows.find((r: any) => r.siswa_id === 's-3').status).toBe('ALPA');
    expect(cacheInvalidationService.invalidateAttendanceCache).toHaveBeenCalledWith(tenantId);
  });
});
