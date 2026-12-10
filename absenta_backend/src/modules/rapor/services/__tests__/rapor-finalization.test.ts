import { RaporFinalizationService } from '../rapor-finalization.service';
import { RaporService } from '../rapor.service';
import { NilaiMonitoringService } from '../sub/nilai-monitoring.service';
import { prisma } from '@/utils/prisma';
import { authorizationService } from '@/modules/auth/services/authorization.service';

jest.mock('@/utils/prisma', () => ({
  prisma: {
    kelas: { findFirst: jest.fn() },
    tahunPelajaran: { findFirst: jest.fn() },
    semester: { findFirst: jest.fn() },
    raporModuleFinalization: { findMany: jest.fn(), findUnique: jest.fn(), upsert: jest.fn() },
    ketarunaanNilaiSiswa: { findMany: jest.fn() },
    kaihRekapSemester: { findMany: jest.fn(), updateMany: jest.fn() },
    p5Projek: { count: jest.fn() },
    siswaAkademik: { findMany: jest.fn(), count: jest.fn() },
    siswa: { findMany: jest.fn(), count: jest.fn() },
    anggotaKegiatanEskul: { findMany: jest.fn() },
    raporSiswa: { count: jest.fn() },
    nilaiSiswa: { count: jest.fn() },
    nilaiEskul: { count: jest.fn() },
  },
}));

jest.mock('@/modules/auth/services/authorization.service', () => ({
  authorizationService: {
    resolveUserCapabilities: jest.fn(),
  },
}));

jest.mock('@/utils/cache-invalidation.service', () => ({
  cacheInvalidationService: {
    invalidateRaporCache: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('../rapor.service', () => ({
  RaporService: {
    getSettings: jest.fn(),
  },
}));

jest.mock('../sub/nilai-monitoring.service', () => ({
  NilaiMonitoringService: {
    getClassSubjectProgress: jest.fn(),
  },
}));

describe('RaporFinalizationService (Tuntas & Kunci + Readiness Gate)', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  const setupBaseMocks = (opts: {
    tpActive: boolean;
    semActive: boolean;
    requireLock?: boolean;
    tampilkanKokurikuler?: boolean;
    perTingkat?: Record<string, string>;
    finalizations?: Array<{ module_key: string; scope_key: string; is_locked: boolean }>;
    eskulMembers?: any[];
    ketarunaanRows?: Array<{ is_locked: boolean }>;
  }) => {
    (prisma.kelas.findFirst as jest.Mock).mockResolvedValue({
      id: 'k-1',
      nama_kelas: 'X TO 1',
      tingkat: 10,
    });
    (prisma.tahunPelajaran.findFirst as jest.Mock).mockResolvedValue({
      id: 'tp-1',
      tahun: '2026/2027',
      is_active: opts.tpActive,
    });
    (prisma.semester.findFirst as jest.Mock).mockResolvedValue({
      id: 'sem-1',
      nama_semester: 'Ganjil',
      is_active: opts.semActive,
      tahun_pelajaran_id: 'tp-1',
    });
    (RaporService.getSettings as jest.Mock).mockResolvedValue({
      tempat_terbit: 'Purwakarta',
      tanggal_rapor: '2026-12-22',
      kepsek_nama: 'Kepala Sekolah S.Pd.',
      tampilkan_kokurikuler: opts.tampilkanKokurikuler ?? true,
      kokurikuler_per_tingkat: opts.perTingkat ?? { '10': 'KETARUNAAN' },
      require_module_lock_for_print: opts.requireLock ?? true,
    });
    (prisma.raporModuleFinalization.findMany as jest.Mock).mockResolvedValue(
      opts.finalizations ?? []
    );
    (NilaiMonitoringService.getClassSubjectProgress as jest.Mock).mockResolvedValue({
      total_siswa: 30,
      subjects: [
        { mapel_id: 'm-1', nama_mapel: 'Matematika', nama_guru: 'Pak Budi', filled_count: 30 },
      ],
    });
    (prisma.ketarunaanNilaiSiswa.findMany as jest.Mock).mockResolvedValue(
      opts.ketarunaanRows ?? [{ is_locked: false }]
    );
    (prisma.siswaAkademik.findMany as jest.Mock).mockResolvedValue([{ siswa_id: 's-1' }]);
    (prisma.anggotaKegiatanEskul.findMany as jest.Mock).mockResolvedValue(
      opts.eskulMembers ?? [
        {
          JenisKegiatanMaster: {
            id: 'esk-1',
            nama: 'Pramuka',
            organizationalAssigns: [{ User: { Guru: { nama_guru: 'Pembina A' } } }],
          },
        },
      ]
    );
    (prisma.raporSiswa.count as jest.Mock).mockResolvedValue(1);
  };

  it('bypasses print lock gate automatically for historical/backfill periods (is_active=false)', async () => {
    setupBaseMocks({ tpActive: false, semActive: false, finalizations: [] });

    const res = await RaporFinalizationService.getClassPrintReadiness('tenant-1', {
      kelas_id: 'k-1',
      tahun_pelajaran_id: 'tp-1',
      semester_id: 'sem-1',
    });

    expect(res.is_historical_archive).toBe(true);
    expect(res.gate_mode).toBe('HISTORICAL_BYPASS');
    expect(res.allow_preview).toBe(true);
    expect(res.allow_official_print).toBe(true);
    expect(res.blocking_reasons).toEqual([]);
  });

  it('allows official print when RaporSetting.require_module_lock_for_print is disabled', async () => {
    setupBaseMocks({ tpActive: true, semActive: true, requireLock: false, finalizations: [] });

    const res = await RaporFinalizationService.getClassPrintReadiness('tenant-1', {
      kelas_id: 'k-1',
      tahun_pelajaran_id: 'tp-1',
      semester_id: 'sem-1',
    });

    expect(res.gate_mode).toBe('POLICY_OPEN');
    expect(res.allow_official_print).toBe(true);
  });

  it('blocks official print (while keeping preview enabled) until Mapel, Kokurikuler, and Eskul are locked', async () => {
    setupBaseMocks({
      tpActive: true,
      semActive: true,
      requireLock: true,
      tampilkanKokurikuler: true,
      perTingkat: { '10': 'KETARUNAAN' },
      finalizations: [{ module_key: 'NILAI_MAPEL', scope_key: 'k-1::m-1', is_locked: true }],
      ketarunaanRows: [{ is_locked: false }],
    });

    const blocked = await RaporFinalizationService.getClassPrintReadiness('tenant-1', {
      kelas_id: 'k-1',
      tahun_pelajaran_id: 'tp-1',
      semester_id: 'sem-1',
    });

    expect(blocked.gate_mode).toBe('ENFORCED_BLOCKED');
    expect(blocked.allow_preview).toBe(true);
    expect(blocked.allow_official_print).toBe(false);
    expect(blocked.blocking_reasons.length).toBe(2); // Kokurikuler (Ketarunaan) + Eskul

    // Now lock Ketarunaan & Eskul
    setupBaseMocks({
      tpActive: true,
      semActive: true,
      requireLock: true,
      tampilkanKokurikuler: true,
      perTingkat: { '10': 'KETARUNAAN' },
      finalizations: [
        { module_key: 'NILAI_MAPEL', scope_key: 'k-1::m-1', is_locked: true },
        { module_key: 'KETARUNAAN', scope_key: 'k-1', is_locked: true },
        { module_key: 'ESKUL', scope_key: 'esk-1', is_locked: true },
      ],
    });

    const ready = await RaporFinalizationService.getClassPrintReadiness('tenant-1', {
      kelas_id: 'k-1',
      tahun_pelajaran_id: 'tp-1',
      semester_id: 'sem-1',
    });

    expect(ready.gate_mode).toBe('ENFORCED_READY');
    expect(ready.allow_official_print).toBe(true);
    expect(ready.blocking_reasons).toEqual([]);
  });

  it('marks Kokurikuler as NOT_APPLICABLE when disabled in RaporSetting', async () => {
    setupBaseMocks({
      tpActive: true,
      semActive: true,
      tampilkanKokurikuler: false,
      finalizations: [
        { module_key: 'NILAI_MAPEL', scope_key: 'k-1::m-1', is_locked: true },
        { module_key: 'ESKUL', scope_key: 'esk-1', is_locked: true },
      ],
    });

    const res = await RaporFinalizationService.getClassPrintReadiness('tenant-1', {
      kelas_id: 'k-1',
      tahun_pelajaran_id: 'tp-1',
      semester_id: 'sem-1',
    });

    const kokurikulerGate = res.gates.find((g) => g.key === 'KOKURIKULER');
    expect(kokurikulerGate?.status).toBe('NOT_APPLICABLE');
    expect(res.allow_official_print).toBe(true);
  });

  it('rejects unlocking by plain GURU and blocks writes when module is locked', async () => {
    (prisma.tahunPelajaran.findFirst as jest.Mock).mockResolvedValue({
      id: 'tp-1',
      tahun: '2026/2027',
      is_active: true,
    });
    (prisma.semester.findFirst as jest.Mock).mockResolvedValue({
      id: 'sem-1',
      nama_semester: 'Ganjil',
      is_active: true,
      tahun_pelajaran_id: 'tp-1',
    });
    (authorizationService.resolveUserCapabilities as jest.Mock).mockResolvedValue([
      'academic.teaching.view',
    ]);

    await expect(
      RaporFinalizationService.setModuleLockStatus(
        'tenant-1',
        {
          module_key: 'ESKUL',
          scope_key: 'esk-1',
          tahun_pelajaran_id: 'tp-1',
          semester_id: 'sem-1',
          is_locked: false,
        },
        { userId: 'u-guru', roleName: 'GURU' }
      )
    ).rejects.toThrow(/Waka Kurikulum atau Admin/i);

    (prisma.raporModuleFinalization.findUnique as jest.Mock).mockResolvedValue({
      is_locked: true,
      locked_by_name: 'Pembina Eskul',
    });

    await expect(
      RaporFinalizationService.assertModuleNotLockedForEdit('tenant-1', {
        module_key: 'ESKUL',
        scope_key: 'esk-1',
        tahun_pelajaran_id: 'tp-1',
        semester_id: 'sem-1',
      })
    ).rejects.toThrow(/Tuntas & Dikunci/i);
  });
});
