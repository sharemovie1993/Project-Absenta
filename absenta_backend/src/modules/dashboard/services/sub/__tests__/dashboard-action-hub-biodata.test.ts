const mockPrisma: any = {
  user: { findFirst: jest.fn() },
  guru: { findFirst: jest.fn() },
  siswa: { findFirst: jest.fn(), findMany: jest.fn() },
  tahunPelajaran: { findFirst: jest.fn() },
  semester: { findFirst: jest.fn() },
  organizationalAssignment: { findFirst: jest.fn(), findMany: jest.fn() },
  ekologiConfig: { findFirst: jest.fn() },
  ekologiKader: { findMany: jest.fn() },
  jadwalPiketGuru: { findFirst: jest.fn() },
  sesiAbsensi: { findMany: jest.fn() },
  p5Projek: { findMany: jest.fn() },
  perangkatAjar: { findMany: jest.fn() },
  bankSoal: { findMany: jest.fn() },
  cbtUjian: { findMany: jest.fn() },
  sarprasLoan: { findMany: jest.fn() },
  raporSetting: { findFirst: jest.fn() },
  config: { findFirst: jest.fn() },
};

jest.mock('@/infra/jobEngine', () => ({
  PLATFORM_TIMEZONE: 'Asia/Jakarta',
}));
jest.mock('@/utils/prisma', () => ({ prisma: mockPrisma }));
jest.mock('@/modules/rapor/services/nilai.service', () => ({
  NilaiService: { getTeacherProgress: jest.fn().mockResolvedValue({ total_tasks: 0, tasks: [] }) },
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

import {
  evaluateSiswaBiodataCompleteness,
  summarizeStudentsBiodata,
  evaluateGuruBiodataCompleteness,
} from '@/modules/academic/siswa/services/siswa-biodata-completeness.helper';
import {
  DashboardActionHubService,
  clearDashboardActionHubCache,
} from '../dashboard-action-hub.service';

describe('Biodata Completeness Engine & Action Hub Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearDashboardActionHubCache();
  });

  it('evaluates Siswa 10-field biodata and Guru 7-field biodata accurately', () => {
    const partialSiswa = evaluateSiswaBiodataCompleteness({
      nik: '32140001',
      nisn: '001234',
      tempat_lahir: 'Purwakarta',
      tanggal_lahir: null,
      no_hp: '08123',
      alamat: '',
      tinggi_badan: 165,
      berat_badan: null,
      nama_ayah: 'Budi',
      nama_ibu: '',
    });
    expect(partialSiswa.filledCount).toBe(6);
    expect(partialSiswa.totalFields).toBe(10);
    expect(partialSiswa.percent).toBe(60);
    expect(partialSiswa.isComplete).toBe(false);
    expect(partialSiswa.missingFields).toEqual([
      'Tanggal Lahir',
      'Alamat Tempat Tinggal',
      'Berat Badan',
      'Nama Ibu Kandung',
    ]);

    const fullGuru = evaluateGuruBiodataCompleteness({
      nik: '3214',
      tempat_lahir: 'Bandung',
      tanggal_lahir: new Date('1990-01-01'),
      jenis_kelamin: 'L',
      no_hp: '0811',
      alamat: 'Jl. Merdeka',
      nama_ibu_kandung: 'Siti',
    });
    expect(fullGuru.isComplete).toBe(true);
    expect(fullGuru.percent).toBe(100);

    const summary = summarizeStudentsBiodata([
      {
        id: 's1',
        nama_siswa: 'Siswa Lengkap',
        nik: '1',
        nisn: '2',
        tempat_lahir: 'A',
        tanggal_lahir: new Date(),
        no_hp: '08',
        alamat: 'B',
        tinggi_badan: 160,
        berat_badan: 50,
        nama_ayah: 'X',
        nama_ibu: 'Y',
      },
      {
        id: 's2',
        nama_siswa: 'Siswa Kosong',
        nik: '',
      },
    ]);
    expect(summary.totalSiswa).toBe(2);
    expect(summary.completeCount).toBe(1);
    expect(summary.incompleteCount).toBe(1);
    expect(summary.percent).toBe(50);
  });

  it('emits siswa_biodata task in getMyActionHub ONLY for SISWA account with incomplete biodata', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({ Role: { name: 'SISWA' } });
    mockPrisma.guru.findFirst.mockResolvedValue(null);
    mockPrisma.siswa.findFirst.mockResolvedValue({
      id: 'siswa-1',
      nama_siswa: 'Ani',
      nik: '3214',
      nisn: '',
      tempat_lahir: '',
      tanggal_lahir: null,
      no_hp: '',
      alamat: '',
      tinggi_badan: null,
      berat_badan: null,
      nama_ayah: '',
      nama_ibu: '',
    });

    const service = new DashboardActionHubService();
    const res = await service.getMyActionHub('tenant-1', 'user-siswa-1');

    expect(res.summary.total).toBe(1);
    expect(res.actions[0]).toEqual(
      expect.objectContaining({
        id: 'siswa_biodata_siswa-1',
        urgency: 'CRITICAL',
        roleGroup: expect.objectContaining({ key: 'SISWA', label: 'Sebagai Siswa' }),
        action: expect.objectContaining({ target: '/dashboard?tab=profil' }),
      })
    );
  });

  it('emits kurikulum_biodata_siswa for ADMIN/KURIKULUM and walas_biodata_siswa for Wali Kelas', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({ Role: { name: 'ADMIN' } });
    mockPrisma.organizationalAssignment.findFirst.mockResolvedValue(null);
    mockPrisma.siswa.findMany.mockResolvedValue([
      { id: 's1', nama_siswa: 'Budi', nik: '' },
      {
        id: 's2',
        nama_siswa: 'Citra',
        nik: '1',
        nisn: '2',
        tempat_lahir: 'A',
        tanggal_lahir: new Date(),
        no_hp: '08',
        alamat: 'B',
        tinggi_badan: 160,
        berat_badan: 50,
        nama_ayah: 'X',
        nama_ibu: 'Y',
      },
    ]);

    const service = new DashboardActionHubService();
    const staffItems = await (service as any).detectStaffBiodataTasks('tenant-1', 'user-admin');
    expect(staffItems).toHaveLength(1);
    expect(staffItems[0]).toEqual(
      expect.objectContaining({
        id: 'kurikulum_biodata_siswa_tenant-1',
        badgeText: '1 Belum Lengkap',
        action: expect.objectContaining({ target: '/academic/siswa' }),
      })
    );

    mockPrisma.tahunPelajaran.findFirst.mockResolvedValue({ id: 'tp-1' });
    mockPrisma.organizationalAssignment.findMany
      .mockResolvedValueOnce([
        {
          Kelas: {
            id: 'kelas-10a',
            nama_kelas: 'X TO 1',
            jadwal_piket_json: [{ members: ['s1'] }, { members: ['s1'] }, { members: ['s1'] }, { members: ['s1'] }, { members: ['s1'] }],
          },
        },
      ])
      .mockResolvedValueOnce([{ Position: { name: 'Ketua Kelas' } }, { Position: { name: 'Wakil Ketua' } }, { Position: { name: 'Sekretaris' } }, { Position: { name: 'Bendahara' } }]);
    mockPrisma.ekologiConfig.findFirst.mockResolvedValue({ is_active: false });
    mockPrisma.ekologiKader.findMany.mockResolvedValue([]);

    const { classifyPetugasSlot } = require('@/modules/attendance/petugas/services/petugas.service');
    (classifyPetugasSlot as jest.Mock)
      .mockReturnValueOnce('km')
      .mockReturnValueOnce('wkm')
      .mockReturnValueOnce('sekretaris')
      .mockReturnValueOnce('bendahara');

    const walasItems = await (service as any).detectWalasStrukturAndPiketTasks('tenant-1', 'user-walas');
    const walasBio = walasItems.find((i: any) => i.id === 'walas_biodata_siswa_kelas-10a');
    expect(walasBio).toBeDefined();
    expect(walasBio.title).toContain('X TO 1');
    expect(walasBio.title).toContain('Belum Tuntas');
    expect(walasBio.urgency).toBe('TODAY');
    expect(walasBio.action.target).toBe('/dashboard?tab=binaan&subtab=siswa');
  });

  it('emits guru_biodata task when Guru profile is missing core personal fields', async () => {
    mockPrisma.guru.findFirst.mockResolvedValue({
      id: 'g-1',
      nama_guru: 'Pak Ahmad',
      nik: '3214',
      tempat_lahir: 'Purwakarta',
      tanggal_lahir: null,
      jenis_kelamin: 'L',
      no_hp: '',
      alamat: 'Jl. Raya',
      nama_ibu_kandung: '',
    });

    const service = new DashboardActionHubService();
    const items = await (service as any).detectGuruBiodataTasks('tenant-1', 'g-1');
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual(
      expect.objectContaining({
        id: 'guru_biodata_g-1',
        progress: expect.objectContaining({ current: 4, total: 7 }),
        action: expect.objectContaining({ target: '/dashboard?tab=profil' }),
      })
    );
  });
});
