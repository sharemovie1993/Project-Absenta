const mockResolveExcludedPklNonKbmKelas = jest.fn();
const mockResolveEffectiveExcludedKelasSet = jest.fn();
const mockResolveKbmOperationalFilterRange = jest.fn();
const mockCacheGetOrSet = jest.fn((_key: string, fetcher: () => Promise<any>) => fetcher());

const mockPrisma: any = {
  tahunPelajaran: { findFirst: jest.fn() },
  semester: { findFirst: jest.fn() },
  guru: { findFirst: jest.fn() },
  jadwalKBM: { findMany: jest.fn() },
  siswa: { findMany: jest.fn() },
  nilaiSiswa: { findMany: jest.fn() },
  kkmp: { findMany: jest.fn() },
  config: { findFirst: jest.fn() },
  sesiAbsensi: { findMany: jest.fn() },
  kalenderAkademik: { findMany: jest.fn() },
};

jest.mock('@/utils/prisma', () => ({ prisma: mockPrisma }));
jest.mock('@/utils/cache.service', () => ({
  cacheService: { getOrSet: mockCacheGetOrSet },
}));
jest.mock('@/constants/cache-keys', () => ({
  CACHE_TTL: { DYNAMIC: 60 },
}));
jest.mock('@/utils/timezone.utils', () => ({
  getTenantTimezone: jest.fn().mockResolvedValue('Asia/Jakarta'),
  getTenantNowParts: jest.fn().mockReturnValue({ dateStr: '2026-12-09' }),
  formatDateInTenantTimezone: jest.fn().mockReturnValue('2026-12-09'),
}));
jest.mock('@/utils/app-logger', () => ({
  appLogger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock('@/modules/attendance/helpers/kbm-operational-period.helper', () => ({
  resolveExcludedPklNonKbmKelas: (...args: any[]) => mockResolveExcludedPklNonKbmKelas(...args),
  resolveEffectiveExcludedKelasSet: (...args: any[]) => mockResolveEffectiveExcludedKelasSet(...args),
  resolveKbmOperationalFilterRange: (...args: any[]) => mockResolveKbmOperationalFilterRange(...args),
}));

import { NilaiCrudService } from '@/modules/rapor/services/sub/nilai-crud.service';
import { KbmManualBackfillService } from '@/modules/attendance/staging/services/kbm-manual-backfill.service';

describe('Eksklusi Kelas Non-KBM / PKL pada Tagihan Guru (Action Hub)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.tahunPelajaran.findFirst.mockResolvedValue({ id: 'tp-1', tahun: '2026/2027' });
    mockPrisma.semester.findFirst.mockResolvedValue({ id: 'sem-1', nama_semester: 'Ganjil' });
    mockPrisma.guru.findFirst.mockResolvedValue({ id: 'guru-1' });
  });

  test('NilaiCrudService.getTeacherProgress dengan exclude_non_kbm=true mengecualikan kelas PKL walaupun 100% jadwal guru adalah kelas PKL', async () => {
    mockPrisma.jadwalKBM.findMany.mockResolvedValue([
      {
        kelas_id: 'kelas-xii-pkl',
        mapel_id: 'mapel-1',
        Kelas: { id: 'kelas-xii-pkl', nama_kelas: 'XII RPL 1', tingkat: 12 },
        Mapel: { id: 'mapel-1', nama_mapel: 'Pemrograman Web', kode_mapel: 'PW' },
      },
    ]);
    mockResolveExcludedPklNonKbmKelas.mockResolvedValue({
      excludeAll: false,
      excludedKelasIds: new Set(['kelas-xii-pkl']),
      pklOnlyKelasIds: new Set(['kelas-xii-pkl']),
      activePeriodNames: ['PKL Gelombang 1 (PKL)'],
    });

    const result = await NilaiCrudService.getTeacherProgress(
      'tenant-1',
      { id: 'user-1', roleName: 'GURU' },
      { exclude_non_kbm: true }
    );

    expect(result.total_tasks).toBe(0);
    expect(result.tasks).toHaveLength(0);
    expect(mockResolveExcludedPklNonKbmKelas).toHaveBeenCalledWith('tenant-1', '2026-12-09');
  });

  test('NilaiCrudService.getTeacherProgress tetap menampilkan kelas KBM reguler dan hanya membuang kelas PKL', async () => {
    mockPrisma.jadwalKBM.findMany.mockResolvedValue([
      {
        kelas_id: 'kelas-xii-pkl',
        mapel_id: 'mapel-1',
        Kelas: { id: 'kelas-xii-pkl', nama_kelas: 'XII RPL 1', tingkat: 12 },
        Mapel: { id: 'mapel-1', nama_mapel: 'Pemrograman Web', kode_mapel: 'PW' },
      },
      {
        kelas_id: 'kelas-xi-kbm',
        mapel_id: 'mapel-1',
        Kelas: { id: 'kelas-xi-kbm', nama_kelas: 'XI RPL 1', tingkat: 11 },
        Mapel: { id: 'mapel-1', nama_mapel: 'Pemrograman Web', kode_mapel: 'PW' },
      },
    ]);
    mockResolveExcludedPklNonKbmKelas.mockResolvedValue({
      excludeAll: false,
      excludedKelasIds: new Set(['kelas-xii-pkl']),
      pklOnlyKelasIds: new Set(['kelas-xii-pkl']),
      activePeriodNames: ['PKL Gelombang 1 (PKL)'],
    });
    mockPrisma.siswa.findMany.mockResolvedValue([{ id: 's-1', kelas_id: 'kelas-xi-kbm' }]);
    mockPrisma.nilaiSiswa.findMany.mockResolvedValue([]);
    mockPrisma.kkmp.findMany.mockResolvedValue([]);
    mockPrisma.config.findFirst.mockResolvedValue({ value: '75' });

    const result = await NilaiCrudService.getTeacherProgress(
      'tenant-1',
      { id: 'user-1', roleName: 'GURU' },
      { exclude_non_kbm: true }
    );

    expect(result.total_tasks).toBe(1);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0].kelas_id).toBe('kelas-xi-kbm');
  });

  test('KbmManualBackfillService.getBackfillProgress dengan mine_only=true & exclude_non_kbm=true mengecualikan kelas PKL', async () => {
    mockPrisma.jadwalKBM.findMany.mockResolvedValue([
      {
        kelas_id: 'kelas-xii-pkl',
        mapel_id: 'mapel-1',
        guru_id: 'guru-1',
        guru_pelaksana_id: null,
        hari: 'SENIN',
        Kelas: { id: 'kelas-xii-pkl', nama_kelas: 'XII RPL 1', tingkat: 12 },
        Mapel: { id: 'mapel-1', nama_mapel: 'Pemrograman Web' },
        Guru: { id: 'guru-1', nama_guru: 'Pak Budi', nip: '123', foto: null },
      },
    ]);
    mockPrisma.sesiAbsensi.findMany.mockResolvedValue([]);
    mockPrisma.kalenderAkademik.findMany.mockResolvedValue([]);
    mockResolveKbmOperationalFilterRange.mockResolvedValue({
      checkScheduleOnDate: () => ({ suspended: false }),
    });
    mockResolveExcludedPklNonKbmKelas.mockResolvedValue({
      excludeAll: false,
      excludedKelasIds: new Set(['kelas-xii-pkl']),
      pklOnlyKelasIds: new Set(['kelas-xii-pkl']),
      activePeriodNames: ['PKL Gelombang 1 (PKL)'],
    });

    const result = await KbmManualBackfillService.getBackfillProgress(
      'tenant-1',
      { id: 'user-1', guru_id: 'guru-1', role: 'GURU' },
      { start_date: '2026-12-01', end_date: '2026-12-09', mine_only: true, exclude_non_kbm: true }
    );

    expect(result.teachers).toHaveLength(0);
    expect(result.summary.total_assignments).toBe(0);
    expect(mockResolveExcludedPklNonKbmKelas).toHaveBeenCalledWith('tenant-1', '2026-12-09');
  });
});
