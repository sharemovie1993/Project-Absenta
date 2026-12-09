import { prisma } from '../../../../utils/prisma';
import { fetchCloudPtnKatalog } from '../../../../services/licenseClient';

export type PtnJenis = 'PTN' | 'POLITEKNIK' | 'PTKIN' | 'KEDINASAN' | 'PTS' | 'SEKOLAH_LANJUTAN';

interface PresetPtn {
  nama: string;
  singkatan: string;
  jenis: PtnJenis;
  kota: string;
  akreditasi: string;
  prodi: Array<{ nama: string; jenjang: string }>;
}

/**
 * Katalog Nasional Siap Pakai (PTN, Politeknik Negeri, PTKIN & Sekolah Kedinasan populer).
 * Di-seed otomatis secara idempoten (skipDuplicates) saat sekolah pertama kali membuka Direktori PTN.
 */
export const NATIONAL_PTN_CATALOG: PresetPtn[] = [
  {
    nama: 'Institut Teknologi Bandung',
    singkatan: 'ITB',
    jenis: 'PTN',
    kota: 'Bandung',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Sekolah Teknik Elektro dan Informatika (STEI-K)', jenjang: 'S1' },
      { nama: 'Fakultas Teknik Mesin dan Dirgantara (FTMD)', jenjang: 'S1' },
      { nama: 'Fakultas Teknologi Industri (FTI)', jenjang: 'S1' },
      { nama: 'Sekolah Bisnis dan Manajemen (SBM)', jenjang: 'S1' },
      { nama: 'Fakultas Seni Rupa dan Desain (FSRD)', jenjang: 'S1' },
    ],
  },
  {
    nama: 'Universitas Pendidikan Indonesia',
    singkatan: 'UPI',
    jenis: 'PTN',
    kota: 'Bandung',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Ilmu Komputer', jenjang: 'S1' },
      { nama: 'Pendidikan Teknik Elektro', jenjang: 'S1' },
      { nama: 'Pendidikan Teknik Mesin', jenjang: 'S1' },
      { nama: 'Pendidikan Tata Boga', jenjang: 'S1' },
      { nama: 'Akuntansi', jenjang: 'S1' },
      { nama: 'Manajemen Resort dan Leisure', jenjang: 'S1' },
      { nama: 'Bimbingan dan Konseling', jenjang: 'S1' },
    ],
  },
  {
    nama: 'Universitas Padjadjaran',
    singkatan: 'UNPAD',
    jenis: 'PTN',
    kota: 'Sumedang / Bandung',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Teknik Informatika', jenjang: 'S1' },
      { nama: 'Akuntansi', jenjang: 'S1' },
      { nama: 'Manajemen', jenjang: 'S1' },
      { nama: 'Ilmu Komunikasi', jenjang: 'S1' },
      { nama: 'Bisnis Digital', jenjang: 'S1' },
      { nama: 'Akuntansi Sektor Publik', jenjang: 'D4' },
    ],
  },
  {
    nama: 'Universitas Indonesia',
    singkatan: 'UI',
    jenis: 'PTN',
    kota: 'Depok',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Ilmu Komputer', jenjang: 'S1' },
      { nama: 'Sistem Informasi', jenjang: 'S1' },
      { nama: 'Teknik Elektro', jenjang: 'S1' },
      { nama: 'Akuntansi', jenjang: 'S1' },
      { nama: 'Administrasi Perkantoran', jenjang: 'D3' },
      { nama: 'Produksi Media', jenjang: 'D4' },
    ],
  },
  {
    nama: 'IPB University',
    singkatan: 'IPB',
    jenis: 'PTN',
    kota: 'Bogor',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Ilmu Komputer', jenjang: 'S1' },
      { nama: 'Teknologi Rekayasa Perangkat Lunak', jenjang: 'D4' },
      { nama: 'Teknologi Rekayasa Komputer', jenjang: 'D4' },
      { nama: 'Manajemen Industri Jasa Makanan dan Gizi', jenjang: 'D4' },
      { nama: 'Akuntansi', jenjang: 'D4' },
    ],
  },
  {
    nama: 'Universitas Gadjah Mada',
    singkatan: 'UGM',
    jenis: 'PTN',
    kota: 'Yogyakarta',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Ilmu Komputer', jenjang: 'S1' },
      { nama: 'Teknologi Rekayasa Perangkat Lunak', jenjang: 'D4' },
      { nama: 'Teknologi Rekayasa Elektro', jenjang: 'D4' },
      { nama: 'Teknologi Rekayasa Mesin', jenjang: 'D4' },
      { nama: 'Akuntansi Sektor Publik', jenjang: 'D4' },
    ],
  },
  {
    nama: 'Institut Teknologi Sepuluh Nopember',
    singkatan: 'ITS',
    jenis: 'PTN',
    kota: 'Surabaya',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Teknik Informatika', jenjang: 'S1' },
      { nama: 'Teknik Elektro', jenjang: 'S1' },
      { nama: 'Teknik Mesin', jenjang: 'S1' },
      { nama: 'Teknologi Rekayasa Otomasi', jenjang: 'D4' },
    ],
  },
  {
    nama: 'Universitas Singaperbangsa Karawang',
    singkatan: 'UNSIKA',
    jenis: 'PTN',
    kota: 'Karawang',
    akreditasi: 'BAIK_SEKALI',
    prodi: [
      { nama: 'Informatika', jenjang: 'S1' },
      { nama: 'Sistem Informasi', jenjang: 'S1' },
      { nama: 'Teknik Elektro', jenjang: 'S1' },
      { nama: 'Teknik Mesin', jenjang: 'S1' },
      { nama: 'Teknik Industri', jenjang: 'S1' },
      { nama: 'Akuntansi', jenjang: 'S1' },
      { nama: 'Manajemen', jenjang: 'S1' },
    ],
  },
  {
    nama: 'Universitas Siliwangi',
    singkatan: 'UNSIL',
    jenis: 'PTN',
    kota: 'Tasikmalaya',
    akreditasi: 'BAIK_SEKALI',
    prodi: [
      { nama: 'Informatika', jenjang: 'S1' },
      { nama: 'Teknik Elektro', jenjang: 'S1' },
      { nama: 'Akuntansi', jenjang: 'S1' },
      { nama: 'Manajemen', jenjang: 'S1' },
    ],
  },
  {
    nama: 'Universitas Diponegoro',
    singkatan: 'UNDIP',
    jenis: 'PTN',
    kota: 'Semarang',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Informatika', jenjang: 'S1' },
      { nama: 'Teknik Komputer', jenjang: 'S1' },
      { nama: 'Teknologi Rekayasa Otomasi', jenjang: 'D4' },
      { nama: 'Akuntansi Perpajakan', jenjang: 'D4' },
    ],
  },
  {
    nama: 'Universitas Brawijaya',
    singkatan: 'UB',
    jenis: 'PTN',
    kota: 'Malang',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Teknik Informatika', jenjang: 'S1' },
      { nama: 'Sistem Informasi', jenjang: 'S1' },
      { nama: 'Teknologi Informasi', jenjang: 'D3' },
      { nama: 'Manajemen Perhotelan', jenjang: 'D4' },
    ],
  },
  // === POLITEKNIK NEGERI (Vokasi Unggulan untuk SMK) ===
  {
    nama: 'Politeknik Negeri Bandung',
    singkatan: 'POLBAN',
    jenis: 'POLITEKNIK',
    kota: 'Bandung',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Teknik Informatika', jenjang: 'D4' },
      { nama: 'Teknik Informatika', jenjang: 'D3' },
      { nama: 'Teknik Otomasi Industri', jenjang: 'D4' },
      { nama: 'Teknik Elektronika', jenjang: 'D4' },
      { nama: 'Teknik Mesin', jenjang: 'D3' },
      { nama: 'Akuntansi Manajemen Pemerintahan', jenjang: 'D4' },
      { nama: 'Usaha Perjalanan Wisata', jenjang: 'D4' },
    ],
  },
  {
    nama: 'Politeknik Manufaktur Bandung',
    singkatan: 'POLMAN',
    jenis: 'POLITEKNIK',
    kota: 'Bandung',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Teknologi Rekayasa Manufaktur', jenjang: 'D4' },
      { nama: 'Teknologi Rekayasa Otomasi', jenjang: 'D4' },
      { nama: 'Teknologi Rekayasa Informatika Industri', jenjang: 'D4' },
      { nama: 'Teknik Pembuatan Perkakas Presisi', jenjang: 'D3' },
    ],
  },
  {
    nama: 'Politeknik Negeri Jakarta',
    singkatan: 'PNJ',
    jenis: 'POLITEKNIK',
    kota: 'Depok',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Teknik Informatika', jenjang: 'D4' },
      { nama: 'Teknik Multimedia dan Jaringan', jenjang: 'D4' },
      { nama: 'Teknik Otomasi Listrik Industri', jenjang: 'D4' },
      { nama: 'Teknik Mesin', jenjang: 'D3' },
      { nama: 'Akuntansi Keuangan', jenjang: 'D4' },
    ],
  },
  {
    nama: 'Politeknik Negeri Subang',
    singkatan: 'POLSUB',
    jenis: 'POLITEKNIK',
    kota: 'Subang',
    akreditasi: 'BAIK_SEKALI',
    prodi: [
      { nama: 'Sistem Informasi', jenjang: 'D3' },
      { nama: 'Teknologi Rekayasa Perangkat Lunak', jenjang: 'D4' },
      { nama: 'Pemeliharaan Mesin', jenjang: 'D3' },
      { nama: 'Agroindustri', jenjang: 'D3' },
    ],
  },
  {
    nama: 'Politeknik Negeri Indramayu',
    singkatan: 'POLINDRA',
    jenis: 'POLITEKNIK',
    kota: 'Indramayu',
    akreditasi: 'BAIK_SEKALI',
    prodi: [
      { nama: 'Rekayasa Perangkat Lunak', jenjang: 'D4' },
      { nama: 'Teknik Informatika', jenjang: 'D3' },
      { nama: 'Teknik Mesin', jenjang: 'D3' },
      { nama: 'Teknik Pendingin dan Tata Udara', jenjang: 'D3' },
    ],
  },
  {
    nama: 'Politeknik Elektronika Negeri Surabaya',
    singkatan: 'PENS',
    jenis: 'POLITEKNIK',
    kota: 'Surabaya',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Teknik Informatika', jenjang: 'D4' },
      { nama: 'Teknik Elektronika', jenjang: 'D4' },
      { nama: 'Teknik Mekatronika', jenjang: 'D4' },
      { nama: 'Teknik Telekomunikasi', jenjang: 'D4' },
    ],
  },
  {
    nama: 'Politeknik Pariwisata NHI Bandung',
    singkatan: 'POLTEKPAR NHI',
    jenis: 'POLITEKNIK',
    kota: 'Bandung',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Pengelolaan Perhotelan', jenjang: 'D4' },
      { nama: 'Seni Kuliner', jenjang: 'D3' },
      { nama: 'Seni Pengolahan Patiseri', jenjang: 'D3' },
      { nama: 'Tata Hidang', jenjang: 'D3' },
    ],
  },
  // === PTKIN ===
  {
    nama: 'UIN Sunan Gunung Djati Bandung',
    singkatan: 'UIN SGD',
    jenis: 'PTKIN',
    kota: 'Bandung',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Teknik Informatika', jenjang: 'S1' },
      { nama: 'Teknik Elektro', jenjang: 'S1' },
      { nama: 'Akuntansi Syariah', jenjang: 'S1' },
      { nama: 'Manajemen', jenjang: 'S1' },
      { nama: 'Psikologi', jenjang: 'S1' },
    ],
  },
  // === KEDINASAN ===
  {
    nama: 'Politeknik Keuangan Negara STAN',
    singkatan: 'PKN STAN',
    jenis: 'KEDINASAN',
    kota: 'Tangerang Selatan',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Akuntansi Sektor Publik', jenjang: 'D4' },
      { nama: 'Manajemen Keuangan Negara', jenjang: 'D4' },
      { nama: 'Manajemen Aset Publik', jenjang: 'D4' },
    ],
  },
  {
    nama: 'Politeknik Statistika STIS',
    singkatan: 'STIS',
    jenis: 'KEDINASAN',
    kota: 'Jakarta',
    akreditasi: 'UNGGUL',
    prodi: [
      { nama: 'Komputasi Statistik', jenjang: 'D4' },
      { nama: 'Statistika', jenjang: 'D4' },
    ],
  },
];

export class BpbkPtnService {
  /**
   * Sinkronisasi katalog nasional secara idempoten untuk tenant:
   * 1. Menarik master terbaru dari Server Lisensi (LICENSE_SERVER_URL/api/catalog/ptn).
   * 2. Jika Server Lisensi belum terjangkau / kosong, otomatis fallback ke NATIONAL_PTN_CATALOG lokal.
   */
  static async seedNationalCatalog(tenantId: string) {
    const cloudItems = await fetchCloudPtnKatalog();
    const useCloud = cloudItems.length > 0;
    const sourceList: Array<{
      nama: string;
      singkatan?: string | null;
      jenis?: string;
      kota?: string | null;
      akreditasi?: string | null;
      catatan?: string | null;
      prodi?: Array<{ nama: string; jenjang?: string; akreditasi?: string | null; dayaTampung?: number | null }>;
    }> = useCloud ? cloudItems : NATIONAL_PTN_CATALOG;

    const dedupMap = new Map<string, (typeof sourceList)[number]>();
    for (const preset of sourceList) {
      const nama = String(preset.nama || '').trim();
      if (!nama) continue;
      if (!dedupMap.has(nama)) {
        dedupMap.set(nama, { ...preset, nama });
      }
    }

    const ptnRows = Array.from(dedupMap.values()).map((preset) => ({
      tenant_id: tenantId,
      nama: preset.nama,
      singkatan: preset.singkatan ? String(preset.singkatan).trim() : null,
      jenis: preset.jenis || 'PTN',
      kota: preset.kota ? String(preset.kota).trim() : null,
      akreditasi: preset.akreditasi ? String(preset.akreditasi).trim() : null,
      catatan: preset.catatan ? String(preset.catatan).trim() : null,
      is_active: true,
    }));

    let createdPtn = 0;
    const CHUNK_PTN = 1000;
    for (let i = 0; i < ptnRows.length; i += CHUNK_PTN) {
      const res = await prisma.bkPerguruanTinggi.createMany({
        data: ptnRows.slice(i, i + CHUNK_PTN),
        skipDuplicates: true,
      });
      createdPtn += res.count;
    }

    const allTenantPtn = await prisma.bkPerguruanTinggi.findMany({
      where: { tenant_id: tenantId },
      select: { id: true, nama: true },
    });
    const idByNama = new Map(allTenantPtn.map((p) => [p.nama, p.id]));

    const prodiRows: Array<{
      tenant_id: string;
      ptn_id: string;
      nama: string;
      jenjang: string;
      akreditasi: string | null;
      daya_tampung: number | null;
    }> = [];

    for (const preset of dedupMap.values()) {
      const ptnId = idByNama.get(preset.nama);
      if (!ptnId || !Array.isArray(preset.prodi) || preset.prodi.length === 0) continue;
      for (const pr of preset.prodi) {
        const pNama = String(pr?.nama || '').trim();
        if (!pNama) continue;
        prodiRows.push({
          tenant_id: tenantId,
          ptn_id: ptnId,
          nama: pNama,
          jenjang: String(pr.jenjang || 'S1').trim().toUpperCase(),
          akreditasi: pr.akreditasi ? String(pr.akreditasi).trim() : null,
          daya_tampung: typeof pr.dayaTampung === 'number' ? pr.dayaTampung : null,
        });
      }
    }

    let createdProdi = 0;
    const CHUNK_PRODI = 2000;
    for (let i = 0; i < prodiRows.length; i += CHUNK_PRODI) {
      const res = await prisma.bkProdi.createMany({
        data: prodiRows.slice(i, i + CHUNK_PRODI),
        skipDuplicates: true,
      });
      createdProdi += res.count;
    }

    return {
      source: useCloud ? 'LICENSE_SERVER' : 'LOCAL_PRESET',
      created_ptn: createdPtn,
      created_prodi: createdProdi,
    };
  }

  /**
   * Daftar seluruh Perguruan Tinggi + Prodi milik tenant.
   * Auto-seed katalog nasional sekali jika direktori masih kosong (Zero-Config).
   */
  static async listCatalog(
    tenantId: string,
    query: { search?: string; jenis?: string; limit?: string | number } = {}
  ) {
    const existingCount = await prisma.bkPerguruanTinggi.count({
      where: { tenant_id: tenantId },
    });

    if (existingCount === 0) {
      await this.seedNationalCatalog(tenantId);
    }

    const where: Record<string, unknown> = {
      tenant_id: tenantId,
      is_active: true,
    };

    if (query.jenis && query.jenis !== 'ALL') {
      where.jenis = query.jenis;
    }

    const q = String(query.search || '').trim();
    if (q.length > 0) {
      where.OR = [
        { nama: { contains: q, mode: 'insensitive' } },
        { singkatan: { contains: q, mode: 'insensitive' } },
        { kota: { contains: q, mode: 'insensitive' } },
        {
          Prodi: {
            some: {
              nama: { contains: q, mode: 'insensitive' },
              is_active: true,
            },
          },
        },
      ];
    }

    const parsedLimit =
      query.limit !== undefined && query.limit !== null && String(query.limit).trim() !== ''
        ? Math.min(Math.max(Number(query.limit) || 30, 1), 500)
        : undefined;

    return prisma.bkPerguruanTinggi.findMany({
      where,
      orderBy: [{ jenis: 'asc' }, { nama: 'asc' }],
      ...(parsedLimit ? { take: parsedLimit } : {}),
      include: {
        Prodi: {
          where: { is_active: true },
          orderBy: [{ jenjang: 'asc' }, { nama: 'asc' }],
        },
      },
    });
  }

  static async createPtn(
    tenantId: string,
    data: {
      nama: string;
      singkatan?: string | null;
      jenis?: string;
      kota?: string | null;
      akreditasi?: string | null;
      catatan?: string | null;
    }
  ) {
    return prisma.bkPerguruanTinggi.create({
      data: {
        tenant_id: tenantId,
        nama: data.nama.trim(),
        singkatan: data.singkatan?.trim() || null,
        jenis: data.jenis || 'PTN',
        kota: data.kota?.trim() || null,
        akreditasi: data.akreditasi?.trim() || null,
        catatan: data.catatan?.trim() || null,
      },
      include: { Prodi: true },
    });
  }

  static async updatePtn(
    tenantId: string,
    id: string,
    data: {
      nama?: string;
      singkatan?: string | null;
      jenis?: string;
      kota?: string | null;
      akreditasi?: string | null;
      catatan?: string | null;
    }
  ) {
    const existing = await prisma.bkPerguruanTinggi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) throw new Error('Perguruan Tinggi tidak ditemukan.');

    return prisma.bkPerguruanTinggi.update({
      where: { id },
      data: {
        ...(data.nama !== undefined ? { nama: data.nama.trim() } : {}),
        ...(data.singkatan !== undefined ? { singkatan: data.singkatan?.trim() || null } : {}),
        ...(data.jenis !== undefined ? { jenis: data.jenis } : {}),
        ...(data.kota !== undefined ? { kota: data.kota?.trim() || null } : {}),
        ...(data.akreditasi !== undefined ? { akreditasi: data.akreditasi?.trim() || null } : {}),
        ...(data.catatan !== undefined ? { catatan: data.catatan?.trim() || null } : {}),
      },
      include: { Prodi: { where: { is_active: true }, orderBy: [{ jenjang: 'asc' }, { nama: 'asc' }] } },
    });
  }

  static async deletePtn(tenantId: string, id: string) {
    const existing = await prisma.bkPerguruanTinggi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) throw new Error('Perguruan Tinggi tidak ditemukan.');
    await prisma.bkPerguruanTinggi.delete({ where: { id } });
    return { deleted: true };
  }

  static async createProdi(
    tenantId: string,
    ptnId: string,
    data: {
      nama: string;
      jenjang?: string;
      akreditasi?: string | null;
      daya_tampung?: number | null;
      alumni_diterima?: number;
    }
  ) {
    const ptn = await prisma.bkPerguruanTinggi.findFirst({
      where: { id: ptnId, tenant_id: tenantId },
    });
    if (!ptn) throw new Error('Perguruan Tinggi tidak ditemukan.');

    return prisma.bkProdi.create({
      data: {
        tenant_id: tenantId,
        ptn_id: ptnId,
        nama: data.nama.trim(),
        jenjang: data.jenjang || 'S1',
        akreditasi: data.akreditasi?.trim() || null,
        daya_tampung: data.daya_tampung ?? null,
        alumni_diterima: data.alumni_diterima ?? 0,
      },
    });
  }

  static async updateProdi(
    tenantId: string,
    id: string,
    data: {
      nama?: string;
      jenjang?: string;
      akreditasi?: string | null;
      daya_tampung?: number | null;
      alumni_diterima?: number;
    }
  ) {
    const existing = await prisma.bkProdi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) throw new Error('Program Studi tidak ditemukan.');

    return prisma.bkProdi.update({
      where: { id },
      data: {
        ...(data.nama !== undefined ? { nama: data.nama.trim() } : {}),
        ...(data.jenjang !== undefined ? { jenjang: data.jenjang } : {}),
        ...(data.akreditasi !== undefined ? { akreditasi: data.akreditasi?.trim() || null } : {}),
        ...(data.daya_tampung !== undefined ? { daya_tampung: data.daya_tampung } : {}),
        ...(data.alumni_diterima !== undefined ? { alumni_diterima: data.alumni_diterima } : {}),
      },
    });
  }

  static async deleteProdi(tenantId: string, id: string) {
    const existing = await prisma.bkProdi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) throw new Error('Program Studi tidak ditemukan.');
    await prisma.bkProdi.delete({ where: { id } });
    return { deleted: true };
  }
}
