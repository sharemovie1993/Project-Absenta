import { KbmGuruBackfillService } from '../kbm-guru-backfill.service';
import { AttendanceStagingService } from '../attendance-staging.service';
import { prisma } from '@/utils/prisma';
import { resolveKbmOperationalFilterRange } from '@/modules/attendance/helpers/kbm-operational-period.helper';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { cacheService } from '@/utils/cache.service';
import { activityLogService } from '@/modules/activity/services/activity-log.service';

jest.mock('@/utils/prisma', () => ({
  prisma: {
    tahunPelajaran: { findFirst: jest.fn() },
    semester: { findFirst: jest.fn() },
    jadwalKBM: { findMany: jest.fn() },
    sesiAbsensi: { findMany: jest.fn(), createMany: jest.fn(), update: jest.fn() },
    absenGuru: { findMany: jest.fn(), createMany: jest.fn(), update: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('@/modules/attendance/helpers/kbm-operational-period.helper', () => ({
  resolveKbmOperationalFilterRange: jest.fn().mockResolvedValue({
    checkScheduleOnDate: () => ({ suspended: false }),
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

jest.mock('@/modules/activity/services/activity-log.service', () => ({
  activityLogService: {
    logEvent: jest.fn(),
  },
}));

describe('KbmGuruBackfillService.commitGuruBackfill', () => {
  const tenantId = 'tenant-1';
  const kurikulumUser = { id: 'u-kur', role: 'KURIKULUM' };
  const regularTeacher = { id: 'u-guru', role: 'GURU' };

  beforeEach(() => {
    jest.clearAllMocks();
    (resolveKbmOperationalFilterRange as jest.Mock).mockResolvedValue({
      checkScheduleOnDate: () => ({ suspended: false }),
    });
    (prisma.sesiAbsensi.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.absenGuru.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.sesiAbsensi.update as jest.Mock).mockImplementation((args: any) => args);
    (prisma.absenGuru.update as jest.Mock).mockImplementation((args: any) => args);
    (prisma.$transaction as jest.Mock).mockImplementation(async (ops: any) =>
      Array.isArray(ops) ? ops : ops(prisma)
    );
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

  it('reconciles existing SesiAbsensi via bulk writes, records HADIR vs SAKIT exceptions, and invalidates caches', async () => {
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
    (prisma.sesiAbsensi.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'sesi-existing-1',
        kelas_id: 'kls-1',
        mapel_id: 'mpl-1',
        tanggal: new Date('2026-08-10T07:30:00+07:00'),
        slot_kbm: null,
        AbsenGuru: [],
      },
    ]);

    const res = await KbmGuruBackfillService.commitGuruBackfill(tenantId, kurikulumUser, {
      dates: ['2026-08-10'],
      exceptions: [{ tanggal: '2026-08-10', guru_id: 'guru-2', status: 'SAKIT', catatan: 'Surat dokter' }],
      skip_existing: true,
    });

    expect(res).toEqual({
      created_sessions: 1,
      reconciled_sessions: 1,
      created_absen_guru: 2,
      updated_absen_guru: 0,
      skipped_existing: 0,
      total_hadir: 1,
      total_exceptions: 1,
      total_jp_recorded: 2,
    });

    // Block 1 updated existing sesi's slot_kbm=2 & status=SELESAI
    expect(prisma.sesiAbsensi.update).toHaveBeenCalledWith({
      where: { id: 'sesi-existing-1' },
      data: { slot_kbm: 2, status: 'SELESAI' },
    });

    // Block 2 created SesiAbsensi with status BATAL via bulk createMany
    const sesiCreateArgs = (prisma.sesiAbsensi.createMany as jest.Mock).mock.calls[0][0];
    expect(sesiCreateArgs.skipDuplicates).toBe(true);
    expect(sesiCreateArgs.data).toHaveLength(1);
    expect(sesiCreateArgs.data[0].status).toBe('BATAL');

    // Both AbsenGuru rows created via bulk createMany (1 HADIR + 1 SAKIT)
    const agCreateArgs = (prisma.absenGuru.createMany as jest.Mock).mock.calls[0][0];
    expect(agCreateArgs.skipDuplicates).toBe(true);
    expect(agCreateArgs.data).toHaveLength(2);
    expect(agCreateArgs.data.map((r: any) => r.status)).toEqual(['HADIR', 'SAKIT']);

    expect(cacheInvalidationService.invalidateAttendanceCache).toHaveBeenCalledWith(tenantId);
    expect(cacheService.deletePattern).toHaveBeenCalledWith(`academic:${tenantId}:rekap_kbm_guru:*`);
    expect(activityLogService.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event_type: 'ATTENDANCE_KBM_GURU_BACKFILL',
        tenant_id: tenantId,
        user_id: 'u-kur',
      })
    );
  });

  it('supports in-place correction when date is listed in overwrite_dates', async () => {
    jest.spyOn(AttendanceStagingService, 'assertGuardEnabled').mockResolvedValueOnce(undefined);
    (prisma.tahunPelajaran.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'tp-1' });
    (prisma.semester.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'sem-1' });
    (prisma.jadwalKBM.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'jdw-1',
        hari: 'SENIN',
        guru_id: 'guru-1',
        guru_pelaksana_id: null,
        kelas_id: 'kls-1',
        mapel_id: 'mpl-1',
        jam_mulai: '07:30',
        jam_selesai: '09:00',
        Guru: { id: 'guru-1', nama_guru: 'Bu Ani', nip: '111' },
        GuruPelaksana: null,
      },
    ]);
    (prisma.sesiAbsensi.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'sesi-existing-1',
        kelas_id: 'kls-1',
        mapel_id: 'mpl-1',
        tanggal: new Date('2026-08-10T07:30:00+07:00'),
        slot_kbm: 1,
        AbsenGuru: [{ id: 'ag-1', guru_id: 'guru-1', status: 'HADIR' }],
      },
    ]);

    const res = await KbmGuruBackfillService.commitGuruBackfill(tenantId, kurikulumUser, {
      dates: ['2026-08-10'],
      overwrite_dates: ['2026-08-10'],
      exceptions: [{ tanggal: '2026-08-10', guru_id: 'guru-1', status: 'IZIN' }],
      skip_existing: true,
    });

    expect(res.updated_absen_guru).toBe(1);
    expect(res.skipped_existing).toBe(0);
    expect(prisma.absenGuru.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ag-1' },
        data: expect.objectContaining({ status: 'IZIN' }),
      })
    );
  });

  it('supports partial per-session exceptions on the same day (e.g. session 1 HADIR, session 2 IZIN)', async () => {
    jest.spyOn(AttendanceStagingService, 'assertGuardEnabled').mockResolvedValueOnce(undefined);
    (prisma.tahunPelajaran.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'tp-1' });
    (prisma.semester.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'sem-1' });
    (prisma.jadwalKBM.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'jdw-s1',
        hari: 'SENIN',
        guru_id: 'guru-1',
        guru_pelaksana_id: null,
        kelas_id: 'kls-1',
        mapel_id: 'mpl-1',
        jam_mulai: '07:15',
        jam_selesai: '08:45',
        Guru: { id: 'guru-1', nama_guru: 'Pak Budi', nip: '111' },
        GuruPelaksana: null,
      },
      {
        id: 'jdw-s2',
        hari: 'SENIN',
        guru_id: 'guru-1',
        guru_pelaksana_id: null,
        kelas_id: 'kls-2',
        mapel_id: 'mpl-1',
        jam_mulai: '09:00',
        jam_selesai: '10:30',
        Guru: { id: 'guru-1', nama_guru: 'Pak Budi', nip: '111' },
        GuruPelaksana: null,
      },
    ]);
    (prisma.sesiAbsensi.findMany as jest.Mock).mockResolvedValueOnce([]);

    const res = await KbmGuruBackfillService.commitGuruBackfill(tenantId, kurikulumUser, {
      dates: ['2026-08-10'],
      exceptions: [
        { tanggal: '2026-08-10', guru_id: 'guru-1', kelas_id: 'kls-2', mapel_id: 'mpl-1', status: 'IZIN' },
      ],
      skip_existing: true,
    });

    expect(res.total_hadir).toBe(1);
    expect(res.total_exceptions).toBe(1);
    const agRows = (prisma.absenGuru.createMany as jest.Mock).mock.calls[0][0].data;
    expect(agRows.map((r: any) => r.status)).toEqual(['HADIR', 'IZIN']);
  });
});
