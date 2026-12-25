import { prisma } from '@/utils/prisma';
import { StrukturOrganisasiService } from '@/modules/academic/struktur-organisasi/services/struktur-organisasi.service';
import type { PublicPpidDocument, PublicWave4Ecosystem } from '../../types/public-portal.types';
import { getPublicCache, setPublicCache } from './public-portal-cache.helper';
import { maskPublicNip } from './public-portal-privacy.helper';

export class PublicPortalEcosystemService {
  /**
   * Pusat Unduhan Dokumen Publik & PPID Sekolah.
   */
  public async getPublicDocuments(tenantId: string): Promise<PublicPpidDocument[]> {
    const cacheKey = `pub:ppid_docs:${tenantId}`;
    const cached = await getPublicCache<PublicPpidDocument[]>(cacheKey);
    if (cached) return cached;

    const [ppidDocs, suratEdaran, docsRaw] = await Promise.all([
      prisma.ppidDocument
        .findMany({
          where: {
            tenant_id: tenantId,
            is_published: true,
            workflow_status: 'DISETUJUI',
            klasifikasi: { not: 'DIKECUALIKAN' },
          },
          orderBy: [{ tahun: 'desc' }, { created_at: 'desc' }],
          take: 24,
        })
        .catch(() => []),
      prisma.suratKeluar
        .findMany({
          where: {
            tenant_id: tenantId,
            kategori_surat: { in: ['Edaran', 'Pengumuman', 'Undangan', 'Pedoman', 'PPID'] },
          },
          orderBy: { tanggal_surat: 'desc' },
          take: 12,
        })
        .catch(() => []),
      prisma.document
        .findMany({
          where: {
            tenant_id: tenantId,
            is_active: true,
            category: { in: ['MANUAL', 'ADMINISTRATIVE'] as any },
          },
          orderBy: { created_at: 'desc' },
          take: 8,
        })
        .catch(() => []),
    ]);

    const combined: PublicPpidDocument[] = [
      ...ppidDocs.map((p) => ({
        id: p.id,
        nomor_dokumen: p.nomor_dokumen,
        judul: p.judul,
        kategori: `${p.klasifikasi} • ${p.kategori_bidang}`,
        ringkasan: p.ringkasan,
        tanggal_publikasi: p.created_at.toISOString().split('T')[0],
        file_url: p.file_url,
        ukuran_info: `PPID ${p.tahun} • ${p.download_count} Unduhan`,
      })),
      ...suratEdaran.map((s) => ({
        id: s.id,
        nomor_dokumen: s.nomor_surat,
        judul: s.judul,
        kategori: s.kategori_surat.toUpperCase(),
        ringkasan: s.isi_ringkas,
        tanggal_publikasi: s.tanggal_surat.toISOString().split('T')[0],
        file_url: s.dokumen_url,
        ukuran_info: 'PDF Resmi Terverifikasi',
      })),
      ...docsRaw.map((d) => ({
        id: d.id,
        nomor_dokumen: `PPID/${d.current_version}.0/${d.created_at.getFullYear()}`,
        judul: d.title,
        kategori: String(d.category),
        ringkasan: d.description,
        tanggal_publikasi: d.created_at.toISOString().split('T')[0],
        file_url: d.file_storage_path,
        ukuran_info: `${Math.max(120, Math.round((d.size_bytes || 245000) / 1024))} KB • PDF`,
      })),
    ];

    await setPublicCache(cacheKey, combined);
    return combined;
  }

  /**
   * Ekosistem Publik: Struktur Organisasi, Denah Spasial, E-Library Modul, & Katalog Koperasi.
   */
  public async getWave4Ecosystem(tenantId: string): Promise<PublicWave4Ecosystem> {
    const cacheKey = `pub:wave4_ecosystem_v6:${tenantId}`;
    const cached = await getPublicCache<PublicWave4Ecosystem>(cacheKey);
    if (cached) return cached;

    const strukturService = new StrukturOrganisasiService();

    const [
      sekolahRaw,
      orgAssignRaw,
      gurusWithJabatan,
      denahRaw,
      perangkatRaw,
      presetBahanRaw,
      coopCatRaw,
      coopProdRaw,
      orgTreeRaw,
      jurusansRaw,
    ] = await Promise.all([
      prisma.sekolah.findFirst({ where: { tenant_id: tenantId } }).catch(() => null),
      prisma.organizationalAssignment
        .findMany({
          where: {
            tenant_id: tenantId,
            is_active: true,
            Position: { order: { lte: 23 } },
          },
          include: {
            Position: true,
            User: { include: { Guru: true } },
            Unit: { select: { nama: true } },
            Kelas: { select: { nama_kelas: true } },
          },
          orderBy: [{ Position: { order: 'asc' } }, { is_leader: 'desc' }],
          take: 25,
        })
        .catch(() => []),
      prisma.guru
        .findMany({
          where: { tenant_id: tenantId, jabatan: { not: null } },
          orderBy: { nama_guru: 'asc' },
          take: 12,
        })
        .catch(() => []),
      prisma.denahSpasial
        .findMany({
          where: { tenant_id: tenantId, is_active: true },
          orderBy: [{ is_published: 'desc' }, { gedung: 'asc' }, { lantai: 'asc' }],
          take: 6,
        })
        .catch(() => []),
      prisma.perangkatAjar
        .findMany({
          where: { tenant_id: tenantId },
          include: {
            Guru: { select: { nama_guru: true } },
            Mapel: { select: { nama_mapel: true } },
          },
          orderBy: { created_at: 'desc' },
          take: 8,
        })
        .catch(() => []),
      prisma.bahanAjarPreset
        .findMany({
          where: { status: 'PUBLISHED' },
          orderBy: { created_at: 'desc' },
          take: 6,
        })
        .catch(() => []),
      prisma.productCategory
        .findMany({ where: { tenantId, isActive: true }, orderBy: { order: 'asc' } })
        .catch(() => []),
      prisma.product
        .findMany({
          where: { tenantId, showInTransaction: true },
          orderBy: { name: 'asc' },
          take: 12,
        })
        .catch(() => []),
      strukturService.getTree(tenantId).catch(() => ({})),
      prisma.jurusan
        .findMany({
          where: { tenant_id: tenantId },
          select: { id: true, nama: true, singkatan: true, kode: true },
        })
        .catch(() => []),
    ]);

    const organizationJurusans: Record<string, string> = {};
    for (const j of jurusansRaw) {
      organizationJurusans[j.id] = j.singkatan || j.kode || j.nama;
    }

    const orgList: PublicWave4Ecosystem['organization'] = [];
    const seenPejabatPos = new Set<string>();

    for (const oa of orgAssignRaw) {
      const namaPejabat = oa.User?.Guru?.nama_guru || oa.User?.full_name || 'Pejabat Struktural';
      const jabatanNama =
        oa.Position.code === 'KAPROG' && oa.Unit?.nama
          ? `Kaprog ${oa.Unit.nama}`
          : oa.custom_title || oa.Position.name;
      const dedupKey = `${oa.Position.code}:${namaPejabat}:${oa.Unit?.nama || ''}`;
      if (seenPejabatPos.has(dedupKey)) continue;
      seenPejabatPos.add(dedupKey);

      orgList.push({
        id: oa.id,
        jabatan_kode: oa.Position.code,
        jabatan_nama: jabatanNama,
        nama_pejabat: namaPejabat,
        nip: maskPublicNip(oa.User?.Guru?.nip),
        foto: oa.User?.Guru?.foto || null,
        unit_label:
          oa.Position.code === 'KEPALA_SEKOLAH'
            ? 'Pimpinan Tertinggi Satuan Pendidikan'
            : oa.Unit?.nama || oa.Kelas?.nama_kelas || 'Manajemen Struktural Sekolah',
        urutan: oa.Position.order || 10,
      });
    }

    if (!orgList.some((o) => o.jabatan_kode === 'KEPALA_SEKOLAH') && sekolahRaw?.kepala_sekolah) {
      orgList.unshift({
        id: 'kepsek-utama',
        jabatan_kode: 'KEPALA_SEKOLAH',
        jabatan_nama: 'Kepala Sekolah',
        nama_pejabat: sekolahRaw.kepala_sekolah,
        nip: maskPublicNip(sekolahRaw.nip_kepala),
        foto: null,
        unit_label: 'Pimpinan Tertinggi Satuan Pendidikan',
        urutan: 1,
      });
    }

    if (orgList.length < 2 && gurusWithJabatan.length > 0) {
      gurusWithJabatan.forEach((g, idx) => {
        if (!orgList.some((o) => o.nama_pejabat === g.nama_guru)) {
          orgList.push({
            id: g.id,
            jabatan_kode: 'STRUKTURAL',
            jabatan_nama: g.jabatan || 'Pejabat Struktural',
            nama_pejabat: g.nama_guru,
            nip: maskPublicNip(g.nip),
            foto: g.foto,
            unit_label:
              g.jenis_ptk === 'TENAGA_KEPENDIDIKAN'
                ? 'Tata Usaha & Administrasi'
                : 'Bidang Akademik & Kejuruan',
            urutan: 10 + idx,
          });
        }
      });
    }

    const spatialMaps: PublicWave4Ecosystem['spatial_maps'] = denahRaw.map((d) => {
      const rawElements = Array.isArray(d.elements) ? (d.elements as any[]) : [];
      return {
        id: d.id,
        nama_denah: d.nama_denah,
        tipe: d.tipe || 'MASTER_SARPRAS',
        gedung: d.gedung || 'Gedung Utama Akademik & Vokasi',
        lantai: d.lantai || 1,
        canvas_width: d.canvas_width || 2400,
        canvas_height: d.canvas_height || 1800,
        grid_size: d.grid_size || 20,
        is_active: d.is_active !== false,
        elements: rawElements.map((el: any, i: number) => {
          if (el?.id === '__MAP_GUIDE_CONFIG__') return el;
          const col = i % 4;
          const row = Math.floor(i / 4);
          return {
            ...el,
            id: el.id || `el-${i}`,
            x: typeof el.x === 'number' ? el.x : 160 + col * 220,
            y: typeof el.y === 'number' ? el.y : 140 + row * 140,
            width: typeof el.width === 'number' ? el.width : 180,
            height: typeof el.height === 'number' ? el.height : 95,
            rotation: typeof el.rotation === 'number' ? el.rotation : 0,
            label_utama: el.label_utama || el.label || el.name || `Ruang ${i + 1}`,
            label_sub: el.label_sub || el.zone || el.type || 'Zona Pembelajaran',
            kategori_ruang: el.kategori_ruang || el.kategori || 'RUANG_UJIAN',
            kategori: el.kategori || el.kategori_ruang || el.type || 'RUANGAN',
            kapasitas: el.kapasitas || el.capacity || 36,
          };
        }),
      };
    });

    const elibrary: PublicWave4Ecosystem['elibrary'] = [
      ...perangkatRaw.map((pa) => ({
        id: pa.id,
        judul: pa.judul,
        jenis: pa.jenis,
        nama_mapel: pa.Mapel?.nama_mapel || 'Produktif Kejuruan',
        nama_guru: pa.Guru?.nama_guru || 'Tim Pengembang Kurikulum',
        fase_tingkat: `Fase ${pa.fase || 'F'} • Kelas ${pa.tingkat || 11}`,
        total_jp: pa.total_alokasi_jp || 18,
        deskripsi:
          'Modul ajar digital tervalidasi Wakasek Kurikulum untuk panduan belajar mandiri peserta didik.',
        file_url: pa.file_url || '#e-library-modul',
      })),
      ...presetBahanRaw.map((bp) => ({
        id: bp.id,
        judul: bp.judul_modul,
        jenis: 'MODUL_AJAR_DEEP_LEARNING',
        nama_mapel: bp.nama_mapel_ref,
        nama_guru: bp.sumber || 'Pustaka Nasional Kurikulum Merdeka',
        fase_tingkat: `Fase ${bp.fase} • Kelas ${bp.tingkat || 10}`,
        total_jp: bp.total_alokasi_jp,
        deskripsi: bp.deskripsi || 'Bahan ajar terstruktur dilengkapi LKPD dan asesmen formatif.',
        file_url: bp.url_sumber || '#e-library-preset',
      })),
    ].slice(0, 8);

    const coopProducts: PublicWave4Ecosystem['koperasi']['products'] = coopProdRaw.map((p) => ({
      id: p.id,
      kode: p.code,
      nama: p.name,
      kategori: p.category || 'Atribut & Perlengkapan Siswa',
      harga: Number(p.price || 0),
      satuan: p.unit || 'Pcs / Paket',
      stok_status: p.stock > 0 ? `Tersedia (${p.stock} ${p.unit || 'Unit'})` : 'Pre-Order Koperasi',
      deskripsi:
        p.description ||
        'Tersedia resmi di Gerai Koperasi Sekolah (Melayani pembayaran tunai & saldo tabungan siswa).',
    }));

    const categories = Array.from(
      new Set([...coopCatRaw.map((c) => c.name), ...coopProducts.map((p) => p.kategori)])
    );

    const result: PublicWave4Ecosystem = {
      organization: orgList,
      organization_tree: orgTreeRaw,
      organization_jurusans: organizationJurusans,
      organization_jenjang: sekolahRaw?.jenjang || 'SMK',
      spatial_maps: spatialMaps,
      elibrary,
      koperasi: { categories, products: coopProducts },
    };

    await setPublicCache(cacheKey, result);
    return result;
  }
}

export const publicPortalEcosystemService = new PublicPortalEcosystemService();
