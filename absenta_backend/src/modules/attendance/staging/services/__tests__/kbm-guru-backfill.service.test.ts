import { KbmGuruBackfillService } from '../kbm-guru-backfill.service';
import { AttendanceStagingService } from '../attendance-staging.service';
import { prisma } from '@/utils/prisma';
import { resolveKbmOperationalFilter } from '@/modules/attendance/helpers/kbm-operational-period.helper';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { cacheService } from '@/utils/cache.service';

jest.mock('@/utils/prisma', () => ({
  prisma: {
    tahunPelajaran: { findFirst: jest.fn() },
    semester: { findFirst: jest.fn() },
    jadwalKBM: { findMany: jest.fn() },
    sesiAbsensi: { findFirst: jest.fn() },
    absenGuru: { findUnique: jest.fn(), findMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('@/modules/attendance/helpers/kbm-operational-period.helper', () => ({
  resolveKbmOperationalFilter: jest.fn().mockResolvedValue({
    checkSchedule: () => ({ suspended: false }),
  }),
}));

jest.mock('@/utils/cache-invalidation.service', () => ({
  cacheInvalidationService: {
    invalidateAttendanceCache: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('@/utils/cache.service', () => ({
  cacheService: {
    deletePattern: jest.fn().mockResolvedValue(undefined),
  },
}));

describe('KbmGuruBackfillService.commitGuruBackfill', () => {
  const tenantId = 'tenant-1';
  const kurikulumUser = { id: 'u-kur', role: 'KURIKULUM' };
  const regularTeacher = { id: 'u-guru', role: 'GURU' };

  beforeEach(() => {
    jest.clearAllMocks();
    (resolveKbmOperationalFilter as jest.Mock).mockResolvedValue({
      checkSchedule: () => ({ suspended: false }),
    });
  });

  it('rejects with 403 when invoked by a regular GURU (non-Kurikulum/Admin)', async () => {
    await expect(
      KbmGuruBackfillService.commitGuruBackfill(tenantId, regularTeacher, {
        dates: ['2026-08-10'],
        exceptions: [],
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('rejects with STAGING_GUARD_LOCKED when Admin Guard is disabled', async () => {
    jest.spyOn(AttendanceStagingService, 'assertGuardEnabled').mockRejectedValueOnce(
      Object.assign(new Error('Fitur Staging / Backfill sedang dikunci oleh Admin.'), {
        code: 'STAGING_GUARD_LOCKED',
      })
    );

    await expect(
      KbmGuruBackfillService.commitGuruBackfill(tenantId, kurikulumUser, {
        dates: ['2026-08-10'],
        exceptions: [],
      })
    ).rejects.toMatchObject({ code: 'STAGING_GUARD_LOCKED' });
  });

  it('reconciles existing SesiAbsensi without duplication, records HADIR vs SAKIT exceptions, and invalidates caches', async () => {
    jest.spyOn(AttendanceStagingService, 'assertGuardEnabled').mockResolvedValueOnce(undefined);
    (prisma.tahunPelajaran.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'tp-1' });
    (prisma.semester.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'sem-1' });

    // Monday (2026-08-10): Guru 1 has 2 JP in XI TKJ 1, Guru 2 has 2 JP in XI TKJ 2
    (prisma.jadwalKBM.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'jdw-1a',
        hari: 'SENIN',
        guru_id: 'guru-1',
        guru_pelaksana_id: null,
        kelas_id: 'kls-1',
        mapel_id: 'mpl-1',
        jam_mulai: '07:30',
        jam_selesai: '08:15',
        Guru: { id: 'guru-1', nama_guru: 'Bu Ani', nip: '111' },
        GuruPelaksana: null,
      },
      {
        id: 'jdw-1b',
        hari: 'SENIN',
        guru_id: 'guru-1',
        guru_pelaksana_id: null,
        kelas_id: 'kls-1',
        mapel_id: 'mpl-1',
        jam_mulai: '08:15',
        jam_selesai: '09:00',
        Guru: { id: 'guru-1', nama_guru: 'Bu Ani', nip: '111' },
        GuruPelaksana: null,
      },
      {
        id: 'jdw-2a',
        hari: 'SENIN',
        guru_id: 'guru-2',
        guru_pelaksana_id: null,
        kelas_id: 'kls-2',
        mapel_id: 'mpl-2',
        jam_mulai: '07:30',
        jam_selesai: '09:00',
        Guru: { id: 'guru-2', nama_guru: 'Pak Budi', nip: '222' },
        GuruPelaksana: null,
      },
    ]);

    // Block 1 (guru-1): SesiAbsensi already exists (e.g. from student backfill) without AbsenGuru
    // Block 2 (guru-2): SesiAbsensi does not exist yet
    (prisma.sesiAbsensi.findFirst as jest.Mock)
      .mockResolvedValueOnce({ id: 'sesi-existing-1', slot_kbm: null })
      .mockResolvedValueOnce(null);
    (prisma.absenGuru.findUnique as jest.Mock).mockResolvedValueOnce(null);

    const txSesiCreate = jest.fn().mockResolvedValue({ id: 'sesi-new-2' });
    const txSesiUpdate = jest.fn().mockResolvedValue({});
    const txAgCreate = jest.fn().mockResolvedValue({});

    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) =>
      cb({
        sesiAbsensi: { create: txSesiCreate, update: txSesiUpdate },
        absenGuru: { create: txAgCreate, update: jest.fn() },
      })
    );

    const res = await KbmGuruBackfillService.commitGuruBackfill(tenantId, kurikulumUser, {
      dates: ['2026-08-10'],
      exceptions: [{ tanggal: '2026-08-10', guru_id: 'guru-2', status: 'SAKIT', catatan: 'Surat dokter' }],
      skip_existing: true,
    });

    expect(res).toEqual({
      created_sessions: 1,
      reconciled_sessions: 1,
      created_absen_guru: 2,
      skipped_existing: 0,
      total_hadir: 1,
      total_exceptions: 1,
      total_jp_recorded: 2,
    });

    // Block 1 updated existing sesi's slot_kbm=2 & status=SELESAI & attached AbsenGuru HADIR
    expect(txSesiUpdate).toHaveBeenCalledWith({
      where: { id: 'sesi-existing-1' },
      data: { slot_kbm: 2, status: 'SELESAI' },
    });
    expect(txAgCreate.mock.calls[0][0].data.status).toBe('HADIR');

    // Block 2 created SesiAbsensi with status BATAL (teacher was SAKIT) & AbsenGuru SAKIT
    expect(txSesiCreate.mock.calls[0][0].data.status).toBe('BATAL');
    expect(txAgCreate.mock.calls[1][0].data.status).toBe('SAKIT');

    expect(cacheInvalidationService.invalidateAttendanceCache).toHaveBeenCalledWith(tenantId);
    expect(cacheService.deletePattern).toHaveBeenCalledWith(`academic:${tenantId}:rekap_kbm_guru:*`);
  });
});
