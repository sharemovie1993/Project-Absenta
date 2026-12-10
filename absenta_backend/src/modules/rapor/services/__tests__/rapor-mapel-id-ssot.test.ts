const mockPrisma: any = {
  absenSiswa: { groupBy: jest.fn().mockResolvedValue([]), findMany: jest.fn().mockResolvedValue([]) },
  anggotaKegiatanEskul: { findMany: jest.fn().mockResolvedValue([]) },
  config: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  ekologiRekapSemester: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  hubinSetting: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null) },
  jadwalKBM: { findMany: jest.fn().mockResolvedValue([]) },
  kaihRekapSemester: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  kelas: { findFirst: jest.fn(), findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
  kelulusanSiswa: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  ketarunaanNilaiSiswa: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  kkmp: { findMany: jest.fn().mockResolvedValue([]) },
  nilaiEskul: { findMany: jest.fn().mockResolvedValue([]) },
  nilaiSiswa: { findMany: jest.fn().mockResolvedValue([]), groupBy: jest.fn().mockResolvedValue([]) },
  organizationalAssignment: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
  p5NilaiSiswa: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  raporSetting: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  raporSiswa: {
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    groupBy: jest.fn().mockResolvedValue([]),
  },
  sekolah: { findFirst: jest.fn().mockResolvedValue({ jenjang: 'SMK', durasi_smk: '3_TAHUN' }) },
  semester: { findFirst: jest.fn(), findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
  sertifikatUkk: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  siswa: { findFirst: jest.fn(), findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
  siswaAkademik: {
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    groupBy: jest.fn().mockResolvedValue([]),
  },
  siswaPkl: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  strukturKurikulum: { findMany: jest.fn().mockResolvedValue([]) },
  tahunPelajaran: { findFirst: jest.fn(), findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
};

jest.mock('@/utils/prisma', () => ({ prisma: mockPrisma }));
jest.mock('@/utils/cache.service', () => ({
  cacheService: {
    getOrSet: (_k: string, fetcher: () => Promise<any>) => fetcher(),
  },
}));
jest.mock('@/utils/cache-invalidation.service', () => ({
  cacheInvalidationService: {},
}));
jest.mock('@/modules/activity/services/activity-log.service', () => ({
  activityLogService: { log: jest.fn() },
}));
jest.mock('@/constants/cache-keys', () => ({
  CACHE_KEYS: {
    ACADEMIC: {
      LEGER: (t: string, k: string, tp: string, s: string) => `academic:${t}:leger:v2:${k}:${tp}:${s}`,
      TRANSKRIP: (t: string, s: string) => `academic:${t}:transkrip:${s}`,
    },
  },
  CACHE_TTL: { DYNAMIC: 60 },
}));
jest.mock('../sub/nilai-matrix.service', () => ({
  nilaiMatrixService: { getStudentMultiSemesterMatrix: jest.fn() },
}));
jest.mock('../../../hubin/utils/sertifikat-pkl-eligibility', () => ({
  evaluateSertifikatPklEligibility: jest.fn().mockReturnValue({ eligible: false, reasons: [] }),
  selectBestPklRecord: jest.fn().mockReturnValue(null),
}));

import { RaporService } from '../rapor.service';

describe('RaporService — Mutlak Berbasis mapel_id & Bebas Kebocoran Lintas Jurusan', () => {
  const tenantId = 'tenant-1';
  const tpId = 'tp-2026';
  const semId = 'sem-ganjil';
  const kelasId = 'kelas-x-to-1';
  const siswaId = 'siswa-adilla';

  const setupBaseClassAndStudent = () => {
    const kelasObj = {
      id: kelasId,
      tenant_id: tenantId,
      nama_kelas: 'X TO 1',
      tingkat: 10,
      jurusan_id: 'jur-tkr',
      Jurusan: { id: 'jur-tkr', nama_jurusan: 'Teknik Otomotif', kode_jurusan: 'TO' },
    };
    const tpObj = { id: tpId, tenant_id: tenantId, tahun: '2026/2027', is_active: true };
    const semObj = { id: semId, tenant_id: tenantId, tahun_pelajaran_id: tpId, nama_semester: 'Ganjil' };
    const siswaObj = {
      id: siswaId,
      tenant_id: tenantId,
      nama_siswa: 'ADILLA ALFIANI',
      nis: '2627100111',
      nisn: '0099887766',
      kelas_id: kelasId,
      status: 'AKTIF',
      Kelas: kelasObj,
    };

    mockPrisma.kelas.findFirst.mockResolvedValue(kelasObj);
    mockPrisma.kelas.findUnique.mockResolvedValue(kelasObj);
    mockPrisma.tahunPelajaran.findFirst.mockResolvedValue(tpObj);
    mockPrisma.tahunPelajaran.findUnique.mockResolvedValue(tpObj);
    mockPrisma.tahunPelajaran.findMany.mockResolvedValue([tpObj]);
    mockPrisma.semester.findFirst.mockResolvedValue(semObj);
    mockPrisma.semester.findUnique.mockResolvedValue(semObj);
    mockPrisma.semester.findMany.mockResolvedValue([semObj]);
    mockPrisma.siswa.findFirst.mockResolvedValue(siswaObj);
    mockPrisma.siswa.findUnique.mockResolvedValue(siswaObj);
    mockPrisma.siswa.findMany.mockResolvedValue([siswaObj]);
    mockPrisma.siswaAkademik.findFirst.mockResolvedValue({
      id: 'sa-1',
      siswa_id: siswaId,
      kelas_id: kelasId,
      tahun_pelajaran_id: tpId,
      semester_id: semId,
      status: 'AKTIF',
      Kelas: kelasObj,
      siswa: siswaObj,
    });
    mockPrisma.siswaAkademik.findMany.mockResolvedValue([
      {
        id: 'sa-1',
        siswa_id: siswaId,
        kelas_id: kelasId,
        tahun_pelajaran_id: tpId,
        semester_id: semId,
        status: 'AKTIF',
        Kelas: kelasObj,
        siswa: siswaObj,
      },
    ]);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    setupBaseClassAndStudent();
  });

  test('getRaporDetail tidak membocorkan DDPK TAV (jurusan_id=null) ke X TO 1 yang memiliki JadwalKBM TKR', async () => {
    mockPrisma.jadwalKBM.findMany.mockResolvedValue([
      {
        mapel_id: 'mapel-ddpk-tkr',
        Mapel: { id: 'mapel-ddpk-tkr', nama_mapel: 'DDPK TKR', kode_mapel: 'DDPK-TKR', kelompok_mapel: 'KEJURUAN' },
      },
      {
        mapel_id: 'mapel-bind',
        Mapel: { id: 'mapel-bind', nama_mapel: 'Bahasa Indonesia', kode_mapel: 'BIND', kelompok_mapel: 'UMUM' },
      },
    ]);

    mockPrisma.strukturKurikulum.findMany.mockResolvedValue([
      {
        id: 'sk-tav',
        mapel_id: 'mapel-ddpk-tav',
        jurusan_id: null,
        semester_id: null,
        kelompok: 'Mata Pelajaran Kejuruan',
        is_active: true,
        urutan: 10,
        Mapel: { id: 'mapel-ddpk-tav', nama_mapel: 'DDPK TAV', kode_mapel: 'DDPK-TAV', kelompok_mapel: 'KEJURUAN' },
      },
      {
        id: 'sk-tkr',
        mapel_id: 'mapel-ddpk-tkr',
        jurusan_id: 'jur-tkr',
        semester_id: null,
        kelompok: 'Mata Pelajaran Kejuruan',
        is_active: true,
        urutan: 11,
        Mapel: { id: 'mapel-ddpk-tkr', nama_mapel: 'DDPK TKR', kode_mapel: 'DDPK-TKR', kelompok_mapel: 'KEJURUAN' },
      },
      {
        id: 'sk-bind',
        mapel_id: 'mapel-bind',
        jurusan_id: null,
        semester_id: null,
        kelompok: 'Mata Pelajaran Umum',
        is_active: true,
        urutan: 1,
        Mapel: { id: 'mapel-bind', nama_mapel: 'Bahasa Indonesia', kode_mapel: 'BIND', kelompok_mapel: 'UMUM' },
      },
    ]);

    mockPrisma.nilaiSiswa.findMany.mockResolvedValue([
      {
        id: 'n-tkr',
        siswa_id: siswaId,
        mapel_id: 'mapel-ddpk-tkr',
        nilai: 90,
        nilai_rapor_final: 90,
        Mapel: { id: 'mapel-ddpk-tkr', nama_mapel: 'DDPK TKR', kode_mapel: 'DDPK-TKR', kelompok_mapel: 'KEJURUAN' },
        JenisNilai: { nama: 'Sumatif', bobot: 1 },
      },
    ]);

    const rapor = await RaporService.getRaporDetail(tenantId, {
      siswa_id: siswaId,
      tahun_pelajaran_id: tpId,
      semester_id: semId,
    });

    const mapelIds = (rapor.nilai_akademik || []).map((m: any) => m.mapel_id);
    expect(mapelIds).toContain('mapel-ddpk-tkr');
    expect(mapelIds).toContain('mapel-bind');
    expect(mapelIds).not.toContain('mapel-ddpk-tav');
  });

  test('getRaporDetail & getLegerData menjaga dua mapel berbeda mapel_id tetap terpisah meski nama mirip (tanpa parsing normKey)', async () => {
    mockPrisma.jadwalKBM.findMany.mockResolvedValue([
      {
        mapel_id: 'mapel-dpk-tkr',
        Mapel: { id: 'mapel-dpk-tkr', nama_mapel: 'Dasar Program Keahlian', kode_mapel: 'DPK-TKR', kelompok_mapel: 'KEJURUAN' },
      },
    ]);

    mockPrisma.strukturKurikulum.findMany.mockResolvedValue([
      {
        id: 'sk-tav-deact',
        mapel_id: 'mapel-dpk-tav',
        jurusan_id: 'jur-tkr',
        semester_id: null,
        kelompok: 'Mata Pelajaran Kejuruan',
        is_active: false, // nonaktif pada mapel_id TAV, tidak boleh memblokir mapel-dpk-tkr meski namanya sama!
        urutan: 10,
        Mapel: { id: 'mapel-dpk-tav', nama_mapel: 'Dasar Program Keahlian', kode_mapel: 'DPK-TAV', kelompok_mapel: 'KEJURUAN' },
      },
    ]);

    mockPrisma.nilaiSiswa.findMany.mockResolvedValue([
      {
        id: 'n-dpk-tkr',
        siswa_id: siswaId,
        mapel_id: 'mapel-dpk-tkr',
        nilai: 88,
        nilai_rapor_final: 88,
        Mapel: { id: 'mapel-dpk-tkr', nama_mapel: 'Dasar Program Keahlian', kode_mapel: 'DPK-TKR', kelompok_mapel: 'KEJURUAN' },
        JenisNilai: { nama: 'Sumatif', bobot: 1 },
      },
    ]);

    const rapor = await RaporService.getRaporDetail(tenantId, {
      siswa_id: siswaId,
      tahun_pelajaran_id: tpId,
      semester_id: semId,
    });
    expect((rapor.nilai_akademik || []).map((m: any) => m.mapel_id)).toEqual(['mapel-dpk-tkr']);

    const leger = await RaporService.getLegerData(tenantId, {
      kelas_id: kelasId,
      tahun_pelajaran_id: tpId,
      semester_id: semId,
    });
    expect((leger.mapel_list || []).map((m: any) => m.id)).toEqual(['mapel-dpk-tkr']);
  });

  test('fallback saat JadwalKBM dan NilaiSiswa kosong tetap memblokir DDPK TAV global dan mempertahankan Matematika Kejuruan + DDPK TKR', async () => {
    mockPrisma.jadwalKBM.findMany.mockResolvedValue([]);
    mockPrisma.nilaiSiswa.findMany.mockResolvedValue([]);
    mockPrisma.strukturKurikulum.findMany.mockResolvedValue([
      {
        id: 'sk-mtk',
        mapel_id: 'mapel-mtk',
        jurusan_id: null,
        semester_id: null,
        kelompok: 'Mata Pelajaran Kejuruan',
        is_active: true,
        urutan: 1,
        Mapel: { id: 'mapel-mtk', nama_mapel: 'Matematika', kode_mapel: 'MTK', kelompok_mapel: 'KEJURUAN' },
      },
      {
        id: 'sk-tav-global',
        mapel_id: 'mapel-ddpk-tav',
        jurusan_id: null,
        semester_id: null,
        kelompok: 'Mata Pelajaran Kejuruan',
        is_active: true,
        urutan: 2,
        Mapel: { id: 'mapel-ddpk-tav', nama_mapel: 'DDPK TAV', kode_mapel: 'DDPK-TAV', kelompok_mapel: 'KEJURUAN' },
      },
      {
        id: 'sk-tkr-jur',
        mapel_id: 'mapel-ddpk-tkr',
        jurusan_id: 'jur-tkr',
        semester_id: null,
        kelompok: 'Mata Pelajaran Kejuruan',
        is_active: true,
        urutan: 3,
        Mapel: { id: 'mapel-ddpk-tkr', nama_mapel: 'DDPK TKR', kode_mapel: 'DDPK-TKR', kelompok_mapel: 'KEJURUAN' },
      },
    ]);

    const rapor = await RaporService.getRaporDetail(tenantId, {
      siswa_id: siswaId,
      tahun_pelajaran_id: tpId,
      semester_id: semId,
    });
    const raporIds = (rapor.nilai_akademik || []).map((m: any) => m.mapel_id);
    expect(raporIds).toContain('mapel-mtk');
    expect(raporIds).toContain('mapel-ddpk-tkr');
    expect(raporIds).not.toContain('mapel-ddpk-tav');

    const leger = await RaporService.getLegerData(tenantId, {
      kelas_id: kelasId,
      tahun_pelajaran_id: tpId,
      semester_id: semId,
    });
    const legerIds = (leger.mapel_list || []).map((m: any) => m.id);
    expect(legerIds).toContain('mapel-mtk');
    expect(legerIds).toContain('mapel-ddpk-tkr');
    expect(legerIds).not.toContain('mapel-ddpk-tav');
  });

  test('rapor terdahulu hasil backfill (JadwalKBM kosong & StrukturKurikulum TP tersebut belum ada) tetap merender seluruh nilai backfill utuh tanpa tertimpa mapel baru TP lain', async () => {
    mockPrisma.jadwalKBM.findMany.mockResolvedValue([]);

    // Query pertama (TP terdahulu) kosong, query kedua (fallback TP lain) mengembalikan kurikulum terbaru
    // di mana mapel legacy dinonaktifkan dan ada mapel baru tanpa nilai backfill
    mockPrisma.strukturKurikulum.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'sk-legacy-off',
          mapel_id: 'mapel-simdig-legacy',
          jurusan_id: 'jur-tkr',
          semester_id: null,
          kelompok: 'Mata Pelajaran Kejuruan',
          is_active: false, // nonaktif di TP terbaru, tapi punya nilai di TP terdahulu
          urutan: 5,
          Mapel: { id: 'mapel-simdig-legacy', nama_mapel: 'Simulasi Digital', kode_mapel: 'SIMDIG', kelompok_mapel: 'KEJURUAN' },
        },
        {
          id: 'sk-baru',
          mapel_id: 'mapel-koding-baru',
          jurusan_id: null,
          semester_id: null,
          kelompok: 'Mata Pelajaran Pilihan',
          is_active: true,
          urutan: 12,
          Mapel: { id: 'mapel-koding-baru', nama_mapel: 'MP-KODING AI', kode_mapel: 'MPP-AI', kelompok_mapel: 'PILIHAN' },
        },
      ])
      .mockResolvedValue([]);

    // Simulasikan nilai backfill hanya ada pada mapel legacy + Bahasa Indonesia
    mockPrisma.nilaiSiswa.findMany.mockResolvedValue([
      {
        id: 'n-backfill-1',
        siswa_id: siswaId,
        mapel_id: 'mapel-simdig-legacy',
        nilai: 85,
        nilai_rapor_final: 85,
        Mapel: { id: 'mapel-simdig-legacy', nama_mapel: 'Simulasi Digital', kode_mapel: 'SIMDIG', kelompok_mapel: 'KEJURUAN' },
        JenisNilai: { nama: 'Sumatif', bobot: 1 },
      },
      {
        id: 'n-backfill-2',
        siswa_id: siswaId,
        mapel_id: 'mapel-bind',
        nilai: 88,
        nilai_rapor_final: 88,
        Mapel: { id: 'mapel-bind', nama_mapel: 'Bahasa Indonesia', kode_mapel: 'BIND', kelompok_mapel: 'UMUM' },
        JenisNilai: { nama: 'Sumatif', bobot: 1 },
      },
    ]);

    const rapor = await RaporService.getRaporDetail(tenantId, {
      siswa_id: siswaId,
      tahun_pelajaran_id: tpId,
      semester_id: semId,
    });
    const raporIds = (rapor.nilai_akademik || []).map((m: any) => m.mapel_id);
    expect(raporIds).toContain('mapel-simdig-legacy');
    expect(raporIds).toContain('mapel-bind');
    expect(raporIds).not.toContain('mapel-koding-baru');
  });
});
