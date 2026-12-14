const mockPrisma: any = {
  tahunPelajaran: { findFirst: jest.fn() },
  semester: { findFirst: jest.fn() },
  kelas: { findFirst: jest.fn() },
  organizationalAssignment: { findFirst: jest.fn() },
  raporSiswa: { findMany: jest.fn() },
  siswaAkademik: { findMany: jest.fn() },
  siswa: { findMany: jest.fn() },
  jadwalKBM: { findMany: jest.fn() },
  strukturKurikulum: { findMany: jest.fn() },
  nilaiSiswa: { findMany: jest.fn() },
};

jest.mock('@/utils/prisma', () => ({ prisma: mockPrisma }));
jest.mock('@/utils/cache.service', () => ({
  cacheService: {
    getOrSet: (_k: string, fetcher: () => Promise<any>) => fetcher(),
  },
}));
jest.mock('@/constants/cache-keys', () => ({
  CACHE_TTL: { DYNAMIC: 60 },
}));
jest.mock('@/utils/timezone.utils', () => ({
  getTenantTimezone: jest.fn().mockResolvedValue('Asia/Jakarta'),
  getTenantNowParts: jest.fn().mockReturnValue({ dateStr: '2026-12-09' }),
}));
jest.mock('@/utils/app-logger', () => ({
  appLogger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock('@/modules/attendance/helpers/kbm-operational-period.helper', () => ({
  resolveExcludedPklNonKbmKelas: jest.fn(),
  resolveEffectiveExcludedKelasSet: jest.fn(),
}));

import { NilaiMonitoringService } from '../nilai-monitoring.service';

describe('NilaiMonitoringService.getClassSubjectProgress — Mutlak Berbasis mapel_id', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.tahunPelajaran.findFirst.mockResolvedValue({ id: 'tp-2026', tahun: '2026/2027' });
    mockPrisma.semester.findFirst.mockResolvedValue({ id: 'sem-ganjil', nama_semester: 'Ganjil' });
    mockPrisma.kelas.findFirst.mockResolvedValue({
      id: 'kelas-x-to-2',
      nama_kelas: 'X TO 2',
      tingkat: 10,
      jurusan_id: 'jur-tkr',
      Jurusan: { id: 'jur-tkr', nama: 'Teknik Kendaraan Ringan', kode: 'TKR' },
    });
    mockPrisma.organizationalAssignment.findFirst.mockResolvedValue(null);
    mockPrisma.raporSiswa.findMany.mockResolvedValue([]);
    mockPrisma.siswaAkademik.findMany.mockResolvedValue([]);
    mockPrisma.siswa.findMany.mockResolvedValue([{ id: 'siswa-1' }, { id: 'siswa-2' }]);
  });

  test('kelas X TO 2 (TKR) tidak menjaring DDPK TAV (bahkan jika kelompok=UMUM/PRODUKTIF di StrukturKurikulum) saat kelas sudah punya JadwalKBM TKR', async () => {
    mockPrisma.jadwalKBM.findMany.mockResolvedValue([
      {
        mapel_id: 'mapel-ddpk-tkr',
        Mapel: { id: 'mapel-ddpk-tkr', nama_mapel: 'DDPK TKR', kode_mapel: 'DDPK-TKR' },
        Guru: { id: 'guru-tkr', nama_guru: 'Guru Otomotif', nip: '111', no_hp: '0812' },
      },
      {
        mapel_id: 'mapel-bind',
        Mapel: { id: 'mapel-bind', nama_mapel: 'Bahasa Indonesia', kode_mapel: 'BIND' },
        Guru: { id: 'guru-bind', nama_guru: 'Guru Bind', nip: '112', no_hp: '0813' },
      },
    ]);

    mockPrisma.strukturKurikulum.findMany.mockResolvedValue([
      // Baris nyasar dengan kelompok UMUM/PRODUKTIF untuk mapel TAV
      {
        id: 'sk-tav',
        mapel_id: 'mapel-ddpk-tav',
        jurusan_id: null,
        semester_id: null,
        kelompok: 'UMUM',
        is_active: true,
        Mapel: { id: 'mapel-ddpk-tav', nama_mapel: 'DDPK TAV', kode_mapel: 'DDPK-TAV', kelompok_mapel: 'UMUM' },
      },
      // Mapel umum yang memang dijadwalkan di kelas
      {
        id: 'sk-bind',
        mapel_id: 'mapel-bind',
        jurusan_id: null,
        semester_id: null,
        kelompok: 'UMUM',
        is_active: true,
        Mapel: { id: 'mapel-bind', nama_mapel: 'Bahasa Indonesia', kode_mapel: 'BIND', kelompok_mapel: 'UMUM' },
      },
    ]);

    // First findMany(distinct) for existingGradesMapels, subsequent calls for each subject's grades
    mockPrisma.nilaiSiswa.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValue([]);

    const result = await NilaiMonitoringService.getClassSubjectProgress('tenant-1', 'kelas-x-to-2', {});

    const mapelIds = result.subjects.map((s: any) => s.mapel_id);
    expect(mapelIds).toContain('mapel-ddpk-tkr');
    expect(mapelIds).toContain('mapel-bind');
    expect(mapelIds).not.toContain('mapel-ddpk-tav');

    const tkrSubject = result.subjects.find((s: any) => s.mapel_id === 'mapel-ddpk-tkr');
    expect(tkrSubject?.nama_guru).toBe('Guru Otomotif');
  });

  test('tidak mencampuradukkan dua mapel berbeda mapel_id walaupun namanya mirip/sama', async () => {
    mockPrisma.jadwalKBM.findMany.mockResolvedValue([
      {
        mapel_id: 'mapel-tkr-id',
        Mapel: { id: 'mapel-tkr-id', nama_mapel: 'Dasar Program Keahlian', kode_mapel: 'DPK-TKR' },
        Guru: { id: 'guru-1', nama_guru: 'Pak TKR', nip: null, no_hp: null },
      },
    ]);

    mockPrisma.strukturKurikulum.findMany.mockResolvedValue([
      {
        id: 'sk-1',
        mapel_id: 'mapel-tav-id',
        jurusan_id: 'jur-tkr',
        semester_id: null,
        kelompok: 'KEJURUAN',
        is_active: false, // Dinonaktifkan untuk TAV id, tidak boleh memblokir mapel-tkr-id!
        Mapel: { id: 'mapel-tav-id', nama_mapel: 'Dasar Program Keahlian', kode_mapel: 'DPK-TAV', kelompok_mapel: 'KEJURUAN' },
      },
    ]);

    mockPrisma.nilaiSiswa.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValue([]);

    const result = await NilaiMonitoringService.getClassSubjectProgress('tenant-1', 'kelas-x-to-2', {});
    expect(result.subjects.map((s: any) => s.mapel_id)).toEqual(['mapel-tkr-id']);
    expect(result.subjects[0].nama_guru).toBe('Pak TKR');
  });

  test('nilai pindahan siswa lintas jurusan (DDPK TOI) tanpa JadwalKBM/GuruMapel tidak bocor ke kelas jurusan lain', async () => {
    mockPrisma.jadwalKBM.findMany.mockResolvedValue([
      {
        mapel_id: 'mapel-ddpk-tkr',
        Mapel: { id: 'mapel-ddpk-tkr', nama_mapel: 'DDPK TKR', kode_mapel: 'DDPKTKR' },
        Guru: { id: 'guru-tkr', nama_guru: 'Guru Otomotif', nip: null, no_hp: null },
      },
    ]);

    mockPrisma.strukturKurikulum.findMany.mockResolvedValue([
      {
        id: 'sk-tkr',
        mapel_id: 'mapel-ddpk-tkr',
        jurusan_id: 'jur-tkr',
        semester_id: null,
        kelompok: 'Mata Pelajaran Kejuruan',
        Mapel: { id: 'mapel-ddpk-tkr', nama_mapel: 'DDPK TKR', kode_mapel: 'DDPKTKR', kelompok_mapel: 'UMUM' },
      },
      {
        id: 'sk-toi',
        mapel_id: 'mapel-ddpk-toi',
        jurusan_id: 'jur-toi',
        semester_id: null,
        kelompok: 'Mata Pelajaran Kejuruan',
        Mapel: { id: 'mapel-ddpk-toi', nama_mapel: 'DDPK TOI', kode_mapel: 'DDPKTOI', kelompok_mapel: 'UMUM' },
      },
    ]);

    mockPrisma.nilaiSiswa.findMany
      .mockResolvedValueOnce([
        {
          mapel_id: 'mapel-ddpk-toi',
          Mapel: { id: 'mapel-ddpk-toi', nama_mapel: 'DDPK TOI', kode_mapel: 'DDPKTOI' },
        },
      ])
      .mockResolvedValue([]);

    const result = await NilaiMonitoringService.getClassSubjectProgress('tenant-1', 'kelas-x-to-2', {});
    const mapelIds = result.subjects.map((s: any) => s.mapel_id);
    expect(mapelIds).toEqual(['mapel-ddpk-tkr']);
    expect(mapelIds).not.toContain('mapel-ddpk-toi');
  });
});
