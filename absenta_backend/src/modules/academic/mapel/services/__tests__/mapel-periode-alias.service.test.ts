jest.mock('@/utils/cache-invalidation.service', () => ({
  cacheInvalidationService: {
    invalidateRaporCache: jest.fn().mockResolvedValue(undefined),
    invalidateStrukturTree: jest.fn().mockResolvedValue(undefined),
    invalidateBebanGuruCache: jest.fn().mockResolvedValue(undefined),
  },
}));

import {
  applyMapelAliasesToQueryResult,
  invalidateMapelPeriodeAliasCache,
  pickBestMapelAlias,
  runWithoutMapelAlias,
  type MapelAliasRecord,
} from '../mapel-periode-alias.service';

describe('MapelPeriodeAliasService — Resolusi Nama Mapel Seragam per Periode', () => {
  const aliases: MapelAliasRecord[] = [
    {
      id: 'alias-tp26-all',
      tenant_id: 'tenant-1',
      mapel_id: 'mapel-pkk',
      tahun_pelajaran_id: 'tp-2026',
      semester_id: null,
      tingkat: null,
      nama_mapel: 'Kreativitas, Inovasi, dan Kewirausahaan (KIK)',
      kode_mapel: 'KIK',
      catatan: 'Perubahan kurikulum 2026/2027',
    },
    {
      id: 'alias-tp26-tingkat12',
      tenant_id: 'tenant-1',
      mapel_id: 'mapel-pkk',
      tahun_pelajaran_id: 'tp-2026',
      semester_id: null,
      tingkat: 12,
      nama_mapel: 'Produk Kreatif dan Kewirausahaan (PKK)',
      kode_mapel: 'PKK',
      catatan: 'Kelas XII masih transisi',
    },
  ];

  const mockPrisma: any = {
    mapelPeriodeAlias: {
      findMany: jest.fn().mockResolvedValue(aliases),
    },
    tahunPelajaran: {
      findFirst: jest.fn().mockResolvedValue({ id: 'tp-2026' }),
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    invalidateMapelPeriodeAliasCache();
  });

  test('pickBestMapelAlias memprioritaskan aturan tingkat spesifik dibanding aturan umum TP', () => {
    const forXI = pickBestMapelAlias(aliases, 'sem-1', 11);
    const forXII = pickBestMapelAlias(aliases, 'sem-1', 12);

    expect(forXI?.nama_mapel).toBe('Kreativitas, Inovasi, dan Kewirausahaan (KIK)');
    expect(forXII?.nama_mapel).toBe('Produk Kreatif dan Kewirausahaan (PKK)');
  });

  test('menampilkan nama baru di TP 2026/2027 namun tetap menjaga arsip TP 2025/2026 sebagai PKK', async () => {
    const rows = [
      {
        id: 'nilai-2026',
        tenant_id: 'tenant-1',
        tahun_pelajaran_id: 'tp-2026',
        mapel_id: 'mapel-pkk',
        Kelas: { tingkat: 11 },
        Mapel: { id: 'mapel-pkk', nama_mapel: 'PKK', kode_mapel: 'PKK' },
      },
      {
        id: 'nilai-2025',
        tenant_id: 'tenant-1',
        tahun_pelajaran_id: 'tp-2025',
        mapel_id: 'mapel-pkk',
        Kelas: { tingkat: 11 },
        Mapel: { id: 'mapel-pkk', nama_mapel: 'PKK', kode_mapel: 'PKK' },
      },
    ];

    await applyMapelAliasesToQueryResult(mockPrisma, 'NilaiSiswa', {}, rows);

    expect(rows[0].Mapel.nama_mapel).toBe('Kreativitas, Inovasi, dan Kewirausahaan (KIK)');
    expect((rows[0].Mapel as any).nama_mapel_master).toBe('PKK');
    expect(rows[0].Mapel.kode_mapel).toBe('KIK');

    // Arsip TP 2025/2026 tidak ikut berubah
    expect(rows[1].Mapel.nama_mapel).toBe('PKK');
  });

  test('query top-level Mapel menggunakan Tahun Pelajaran aktif dan dapat di-bypass dengan runWithoutMapelAlias', async () => {
    const masterRows = [
      { id: 'mapel-pkk', tenant_id: 'tenant-1', nama_mapel: 'PKK', kode_mapel: 'PKK' },
    ];
    await applyMapelAliasesToQueryResult(mockPrisma, 'Mapel', {}, masterRows);
    expect(masterRows[0].nama_mapel).toBe('Kreativitas, Inovasi, dan Kewirausahaan (KIK)');

    const rawRows = [
      { id: 'mapel-pkk', tenant_id: 'tenant-1', nama_mapel: 'PKK', kode_mapel: 'PKK' },
    ];
    await runWithoutMapelAlias(() =>
      applyMapelAliasesToQueryResult(mockPrisma, 'Mapel', {}, rawRows)
    );
    expect(rawRows[0].nama_mapel).toBe('PKK');
  });
});
