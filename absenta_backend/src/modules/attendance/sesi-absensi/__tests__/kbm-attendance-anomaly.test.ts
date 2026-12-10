jest.mock('@/infra/jobEngine', () => ({
  PLATFORM_TIMEZONE: 'Asia/Jakarta',
}));

jest.mock('../services/sesi.service', () => ({
  sesiService: {},
}));

jest.mock('@/jobs/attendanceAutoSession.job', () => ({
  getTenantLocalTime: jest.fn(),
  generateSessionsForTenant: jest.fn(),
  generateSessionsForTenantDirect: jest.fn(),
}));

import { sesiAbsensiController } from '../controllers/sesi-absensi.controller';
import { KbmAttendanceAnomalyService } from '../services/kbm-attendance-anomaly.service';
import { prisma } from '@/utils/prisma';
import { systemConfigService } from '@/modules/system-config/services/system-config.service';

jest.mock('@/utils/prisma', () => ({
  prisma: {
    guru: { findFirst: jest.fn() },
    semester: { findFirst: jest.fn() },
    tahunPelajaran: { findFirst: jest.fn() },
    $queryRaw: jest.fn(),
  },
}));

jest.mock('@/modules/system-config/services/system-config.service', () => ({
  systemConfigService: {
    getActive: jest.fn().mockResolvedValue({ timezone: 'Asia/Jakarta' }),
  },
}));

function createMockReply() {
  return {
    statusCode: 200,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
  };
}

describe('sesiAbsensiController.getAttendanceAnomalies & KbmAttendanceAnomalyService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('does NOT misfilter Kurikulum/Kepsek (role GURU + organizationalScope.tenant_wide=true, no dataScope.level)', async () => {
    const spyDetect = jest.spyOn(KbmAttendanceAnomalyService, 'detectAnomalies').mockResolvedValue({
      summary: {
        total: 2,
        mass_alpa: 1,
        empty_student_log: 1,
        cross_check_conflict: 0,
        days_back: 180,
        scope: 'semester',
        period_label: 'Semester Ganjil 2026/2027',
      },
      items: [],
    });

    const request = {
      tenantId: 'tenant-1',
      user: { id: 'user-kurikulum', role: 'GURU', roleName: 'GURU' },
      organizationalScope: { tenant_wide: true, is_unit_restricted: false, kelas_ids: [] },
      dataScope: { tenantWide: true }, // note: no .level property (real determineDataScope behavior)
      query: { scope: 'semester' },
    };
    const reply = createMockReply();

    const resp = await sesiAbsensiController.getAttendanceAnomalies(request, reply);

    expect(reply.statusCode).toBe(200);
    expect(resp.success).toBe(true);
    expect(resp.data.summary.total).toBe(2);
    expect(prisma.guru.findFirst).not.toHaveBeenCalled();
    expect(spyDetect).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        guruId: undefined,
        allowedKelasIds: undefined,
        scope: 'semester',
      })
    );
  });

  it('scopes Kaprog/Walas (is_unit_restricted=true) to allowedKelasIds instead of personal guruId', async () => {
    const spyDetect = jest.spyOn(KbmAttendanceAnomalyService, 'detectAnomalies').mockResolvedValue({
      summary: {
        total: 1,
        mass_alpa: 0,
        empty_student_log: 0,
        cross_check_conflict: 1,
        days_back: 14,
        scope: '14d',
        period_label: '14 Hari Terakhir',
      },
      items: [],
    });

    const request = {
      tenantId: 'tenant-1',
      user: { id: 'user-kaprog', role: 'GURU', roleName: 'GURU' },
      organizationalScope: { tenant_wide: false, is_unit_restricted: true, kelas_ids: ['kelas-a', 'kelas-b'] },
      dataScope: { tenantWide: false, kelasIds: ['kelas-a', 'kelas-b'] },
      query: { scope: '14d' },
    };
    const reply = createMockReply();

    await sesiAbsensiController.getAttendanceAnomalies(request, reply);

    expect(prisma.guru.findFirst).not.toHaveBeenCalled();
    expect(spyDetect).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        guruId: undefined,
        allowedKelasIds: ['kelas-a', 'kelas-b'],
      })
    );
  });

  it('scopes plain teacher (no tenant_wide and not unit_restricted) to their own guruId', async () => {
    (prisma.guru.findFirst as jest.Mock).mockResolvedValue({ id: 'guru-plain-1' });
    const spyDetect = jest.spyOn(KbmAttendanceAnomalyService, 'detectAnomalies').mockResolvedValue({
      summary: {
        total: 0,
        mass_alpa: 0,
        empty_student_log: 0,
        cross_check_conflict: 0,
        days_back: 14,
        scope: '14d',
        period_label: '14 Hari Terakhir',
      },
      items: [],
    });

    const request = {
      tenantId: 'tenant-1',
      user: { id: 'user-guru', role: 'GURU', roleName: 'GURU' },
      organizationalScope: { tenant_wide: false, is_unit_restricted: false, kelas_ids: [] },
      dataScope: { tenantWide: false },
      query: {},
    };
    const reply = createMockReply();

    await sesiAbsensiController.getAttendanceAnomalies(request, reply);

    expect(prisma.guru.findFirst).toHaveBeenCalledWith({
      where: { user_id: 'user-guru', tenant_id: 'tenant-1' },
      select: { id: true },
    });
    expect(spyDetect).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        guruId: 'guru-plain-1',
        allowedKelasIds: undefined,
      })
    );
  });

  it('returns empty immediately when unit-restricted user has empty allowedKelasIds', async () => {
    const res = await KbmAttendanceAnomalyService.detectAnomalies('tenant-1', {
      allowedKelasIds: [],
      scope: 'semester',
    });

    expect(res.summary.total).toBe(0);
    expect(res.items).toEqual([]);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('classifies EMPTY_STUDENT_LOG, CROSS_CHECK_CONFLICT, and MASS_ALPA correctly', async () => {
    (prisma.$queryRaw as jest.Mock)
      .mockResolvedValueOnce([
        {
          sesi_id: 's-empty',
          tanggal: new Date('2026-10-01T00:00:00Z'),
          local_date: '2026-10-01',
          waktu_mulai: new Date('2026-10-01T01:00:00Z'),
          slot_kbm: 1,
          kelas_id: 'k1',
          kelas_nama: 'X TO 1',
          mapel_id: 'm1',
          nama_mapel: 'Matematika',
          nama_unit: null,
          guru_id: 'g1',
          guru_nama: 'Pak Budi',
          total_siswa: 0,
          hadir_siswa: 0,
          alpa_siswa: 0,
          izin_sakit_dispen_siswa: 0,
        },
        {
          sesi_id: 's-conflict',
          tanggal: new Date('2026-10-02T00:00:00Z'),
          local_date: '2026-10-02',
          waktu_mulai: new Date('2026-10-02T01:00:00Z'),
          slot_kbm: 2,
          kelas_id: 'k1',
          kelas_nama: 'X TO 1',
          mapel_id: 'm2',
          nama_mapel: 'Bahasa Indonesia',
          nama_unit: null,
          guru_id: 'g2',
          guru_nama: 'Bu Sari',
          total_siswa: 30,
          hadir_siswa: 0,
          alpa_siswa: 30,
          izin_sakit_dispen_siswa: 0,
        },
        {
          sesi_id: 's-mass-alpa',
          tanggal: new Date('2026-10-03T00:00:00Z'),
          local_date: '2026-10-03',
          waktu_mulai: new Date('2026-10-03T01:00:00Z'),
          slot_kbm: 3,
          kelas_id: 'k2',
          kelas_nama: 'X TE 1',
          mapel_id: 'm3',
          nama_mapel: 'Fisika',
          nama_unit: null,
          guru_id: 'g3',
          guru_nama: 'Pak Andi',
          total_siswa: 28,
          hadir_siswa: 0,
          alpa_siswa: 25,
          izin_sakit_dispen_siswa: 3,
        },
      ])
      .mockResolvedValueOnce([{ kelas_id: 'k1', local_date: '2026-10-02', hadir_count: 27 }])
      .mockResolvedValueOnce([]);

    const res = await KbmAttendanceAnomalyService.detectAnomalies('tenant-1', { daysBack: 14 });

    expect(res.summary.total).toBe(3);
    expect(res.summary.empty_student_log).toBe(1);
    expect(res.summary.cross_check_conflict).toBe(1);
    expect(res.summary.mass_alpa).toBe(1);
    expect(res.items.map((i) => i.anomaly_type)).toEqual([
      'EMPTY_STUDENT_LOG',
      'CROSS_CHECK_CONFLICT',
      'MASS_ALPA',
    ]);
    expect(systemConfigService.getActive).not.toHaveBeenCalled();
  });
});
