const mockPrisma: any = {
  guru: { findFirst: jest.fn() },
  tahunPelajaran: { findFirst: jest.fn() },
  semester: { findFirst: jest.fn() },
  raporSetting: { findFirst: jest.fn() },
  config: { findFirst: jest.fn() },
  raporModuleFinalization: { findMany: jest.fn() },
  jenisKegiatanMaster: { findMany: jest.fn() },
  anggotaKegiatanEskul: { findMany: jest.fn() },
  nilaiEskul: { count: jest.fn() },
};

const mockGetTeacherProgress = jest.fn();
const mockResolveUserEskulAccess = jest.fn();

jest.mock('@/infra/jobEngine', () => ({
  PLATFORM_TIMEZONE: 'Asia/Jakarta',
}));

jest.mock('@/utils/prisma', () => ({ prisma: mockPrisma }));
jest.mock('@/modules/rapor/services/nilai.service', () => ({
  NilaiService: {
    getTeacherProgress: (...args: any[]) => mockGetTeacherProgress(...args),
  },
}));
jest.mock('@/modules/academic/jenis-kegiatan-master/utils/eskul-access.helper', () => ({
  resolveUserEskulAccess: (...args: any[]) => mockResolveUserEskulAccess(...args),
}));
jest.mock('@/modules/cbt/services/cbt-settings.service', () => ({ CbtSettingsService: {} }));
jest.mock('@/modules/cbt/services/cbt-jadwal.service', () => ({ CbtJadwalService: {} }));
jest.mock('@/modules/hubin/services/sub/hubin-penilaian.service', () => ({
  HubinPenilaianService: jest.fn().mockImplementation(() => ({})),
}));
jest.mock('@/modules/attendance/sesi-absensi/services/kbm-attendance-anomaly.service', () => ({
  KbmAttendanceAnomalyService: {},
}));
jest.mock('@/modules/attendance/petugas/services/petugas.service', () => ({
  classifyPetugasSlot: jest.fn(),
}));

import { DashboardActionHubService } from '../dashboard-action-hub.service';

describe('DashboardActionHubService - Ceklis Tuntas & Kunci Rapor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.tahunPelajaran.findFirst.mockResolvedValue({ id: 'tp-1', tahun: '2026/2027' });
    mockPrisma.semester.findFirst.mockResolvedValue({ id: 'sem-1', nama_semester: 'Ganjil' });
    mockPrisma.raporSetting.findFirst.mockResolvedValue({ require_module_lock_for_print: true });
    mockPrisma.config.findFirst.mockResolvedValue(null);
    mockResolveUserEskulAccess.mockResolvedValue({ allEskulIds: [] });
  });

  it('emits Ceklis Tuntas & Kunci Nilai Rapor item when completed mapel is not yet locked', async () => {
    mockGetTeacherProgress.mockResolvedValue({
      total_tasks: 2,
      completed_tasks: 2,
      partial_tasks: 0,
      empty_tasks: 0,
      percentage: 100,
      tasks: [
        { kelas_id: 'k-1', nama_kelas: 'X TO 1', mapel_id: 'm-1', nama_mapel: 'Matematika', status: 'completed' },
        { kelas_id: 'k-2', nama_kelas: 'X TO 2', mapel_id: 'm-1', nama_mapel: 'Matematika', status: 'completed' },
      ],
    });
    mockPrisma.raporModuleFinalization.findMany.mockResolvedValueOnce([
      { scope_key: 'k-1::m-1' }, // k-1 locked, k-2 NOT locked
    ]);

    const service = new DashboardActionHubService();
    const items = await (service as any).detectRaporTasks('tenant-1', 'user-1', 'guru-1');

    const lockTask = items.find((i: any) => i.id === 'rapor_task_lock_user-1');
    expect(lockTask).toBeDefined();
    expect(lockTask.urgency).toBe('CRITICAL');
    expect(lockTask.title).toContain('Ceklis Tuntas & Kunci');
    expect(lockTask.progress).toEqual(
      expect.objectContaining({ current: 1, total: 2, label: '1/2 Dikunci' })
    );
    expect(lockTask.action.target).toBe('/rapor/nilai?kelas_id=k-2&mapel_id=m-1');
  });

  it('does NOT emit lock reminder when all completed mapel are already locked or policy is disabled', async () => {
    mockGetTeacherProgress.mockResolvedValue({
      total_tasks: 1,
      completed_tasks: 1,
      partial_tasks: 0,
      empty_tasks: 0,
      percentage: 100,
      tasks: [
        { kelas_id: 'k-1', nama_kelas: 'X TO 1', mapel_id: 'm-1', nama_mapel: 'Matematika', status: 'completed' },
      ],
    });
    mockPrisma.raporModuleFinalization.findMany.mockResolvedValueOnce([{ scope_key: 'k-1::m-1' }]);

    const service = new DashboardActionHubService();
    const itemsAllLocked = await (service as any).detectRaporTasks('tenant-1', 'user-1', 'guru-1');
    expect(itemsAllLocked.some((i: any) => i.id.startsWith('rapor_task_lock_'))).toBe(false);

    mockPrisma.raporSetting.findFirst.mockResolvedValueOnce({ require_module_lock_for_print: false });
    const itemsPolicyOff = await (service as any).detectRaporTasks('tenant-1', 'user-1', 'guru-1');
    expect(itemsPolicyOff.some((i: any) => i.id.startsWith('rapor_task_lock_'))).toBe(false);
  });

  it('emits Ceklis Tuntas & Kunci Nilai Ekstrakurikuler when pembina graded all active members but forgot to lock', async () => {
    mockGetTeacherProgress.mockResolvedValue({ total_tasks: 0, tasks: [] });
    mockResolveUserEskulAccess.mockResolvedValue({ allEskulIds: ['esk-1'] });
    mockPrisma.jenisKegiatanMaster.findMany.mockResolvedValue([{ id: 'esk-1', nama: 'Pramuka' }]);
    mockPrisma.raporModuleFinalization.findMany.mockResolvedValueOnce([]);
    mockPrisma.anggotaKegiatanEskul.findMany.mockResolvedValue([
      { SiswaAkademik: { siswa_id: 's-1' } },
      { SiswaAkademik: { siswa_id: 's-2' } },
    ]);
    mockPrisma.nilaiEskul.count.mockResolvedValue(2);

    const service = new DashboardActionHubService();
    const items = await (service as any).detectRaporTasks('tenant-1', 'user-1', 'guru-1');
    const eskulLock = items.find((i: any) => i.id === 'rapor_task_eskul_lock_user-1');

    expect(eskulLock).toBeDefined();
    expect(eskulLock.action.target).toBe('/rapor/eskul');
  });
});
