import { prisma } from '@/utils/prisma';
import type { PublicHubinData, PublicFacility } from '../../types/public-portal.types';
import { getPublicCache, setPublicCache } from './public-portal-cache.helper';

export class PublicPortalHubinService {
  /**
   * Hubin & Vokasi (Mitra Industri, Lowongan BKK, Proyek TEFA, & Tracer Study BMW — angka riil tanpa fallback fiktif).
   */
  public async getHubinData(tenantId: string): Promise<PublicHubinData> {
    const cacheKey = `pub:hubin:${tenantId}`;
    const cached = await getPublicCache<PublicHubinData>(cacheKey);
    if (cached) return cached;

    const [mitraRaw, lowonganRaw, tefaRaw, tracerRaw, siswaPklRaw] = await Promise.all([
      prisma.mitraIndustri
        .findMany({
          where: { tenant_id: tenantId, mou_status: 'AKTIF' },
          select: {
            id: true,
            nama: true,
            bidang: true,
            logo_url: true,
            kompetensi_keahlian: true,
            alamat: true,
            kuota_pkl: true,
          },
          orderBy: { nama: 'asc' },
        })
        .catch(() => []),
      prisma.hubinLowongan
        .findMany({
          where: { tenant_id: tenantId, status: 'BUKA', deleted_at: null },
          select: {
            id: true,
            perusahaan_nama: true,
            judul_posisi: true,
            deskripsi: true,
            persyaratan: true,
            kuota: true,
            tanggal_tutup: true,
          },
          orderBy: { created_at: 'desc' },
        })
        .catch(() => []),
      prisma.hubinTefaOrder
        .findMany({
          where: { tenant_id: tenantId, deleted_at: null },
          include: { Mitra: { select: { nama: true } } },
          orderBy: { created_at: 'desc' },
          take: 8,
        })
        .catch(() => []),
      prisma.hubinTracerStudy
        .findMany({
          where: { tenant_id: tenantId, deleted_at: null },
          include: { Siswa: { select: { nama_siswa: true } } },
          orderBy: { tahun_lulus: 'desc' },
        })
        .catch(() => []),
      prisma.siswaPkl
        .findMany({
          where: { tenant_id: tenantId, status: 'AKTIF' },
          select: { id: true, mitra_id: true },
        })
        .catch(() => []),
    ]);

    let bekerjaCount = 0;
    let kuliahCount = 0;
    let wirausahaCount = 0;
    let mencariKerjaCount = 0;

    for (const tr of tracerRaw) {
      const st = (tr.status_alumni || '').toUpperCase();
      if (st.includes('KERJA') && !st.includes('MENCARI')) bekerjaCount++;
      else if (st.includes('KULIAH') || st.includes('STUDI') || st.includes('MELANJUTKAN')) kuliahCount++;
      else if (st.includes('USAHA') || st.includes('WIRAUSAHA')) wirausahaCount++;
      else mencariKerjaCount++;
    }

    const totalAlumni = tracerRaw.length;
    const bekerjaPct = totalAlumni > 0 ? Math.round((bekerjaCount / totalAlumni) * 100) : 0;
    const kuliahPct = totalAlumni > 0 ? Math.round((kuliahCount / totalAlumni) * 100) : 0;
    const wirausahaPct = totalAlumni > 0 ? Math.round((wirausahaCount / totalAlumni) * 100) : 0;
    const serapanTotalPct = totalAlumni > 0 ? Math.min(100, bekerjaPct + kuliahPct + wirausahaPct) : 0;

    const highlightDestinations = tracerRaw.slice(0, 8).map((tr) => {
      const st = (tr.status_alumni || 'BEKERJA').toUpperCase();
      const instansi = tr.perusahaan_nama || tr.universitas_nama || tr.usaha_nama || 'Mitra Industri';
      const posisiAtauProdi = tr.posisi || tr.program_studi || tr.usaha_bidang || 'Profesional Muda';
      return {
        nama_alumni: tr.Siswa?.nama_siswa || 'Alumni',
        tahun_lulus: tr.tahun_lulus,
        status: st,
        instansi,
        posisi_atau_prodi: posisiAtauProdi,
      };
    });

    const pklCountByMitra = new Map<string, number>();
    for (const sp of siswaPklRaw) {
      pklCountByMitra.set(sp.mitra_id, (pklCountByMitra.get(sp.mitra_id) || 0) + 1);
    }

    const pklPlacements = mitraRaw.map((m) => {
      const realCount = pklCountByMitra.get(m.id) || 0;
      return {
        mitra_id: m.id,
        nama_mitra: m.nama,
        bidang: m.bidang,
        alamat: m.alamat,
        kompetensi_keahlian: m.kompetensi_keahlian,
        jumlah_siswa: realCount,
        kuota_pkl: m.kuota_pkl && m.kuota_pkl > 0 ? m.kuota_pkl : 0,
      };
    });

    const totalSiswaPklAktif = pklPlacements.reduce((acc, p) => acc + p.jumlah_siswa, 0);

    const data: PublicHubinData = {
      mitra: mitraRaw,
      lowongan: lowonganRaw.map((l) => ({
        ...l,
        tanggal_tutup: l.tanggal_tutup.toISOString().split('T')[0],
      })),
      tefa_projects: tefaRaw.map((t) => ({
        id: t.id,
        nama_proyek: t.nama_proyek,
        deskripsi: t.deskripsi,
        status_proyek: t.status_proyek,
        nilai_kontrak: t.nilai_kontrak,
        mitra_nama: t.Mitra?.nama || null,
      })),
      tracer_study: {
        total_alumni: totalAlumni,
        bekerja_count: bekerjaCount,
        kuliah_count: kuliahCount,
        wirausaha_count: wirausahaCount,
        mencari_kerja_count: mencariKerjaCount,
        bekerja_pct: bekerjaPct,
        kuliah_pct: kuliahPct,
        wirausaha_pct: wirausahaPct,
        serapan_total_pct: serapanTotalPct,
        highlight_destinations: highlightDestinations,
      },
      pkl_distribution: {
        total_siswa_pkl_aktif: totalSiswaPklAktif,
        total_dudi_aktif: pklPlacements.length,
        placements: pklPlacements,
      },
    };

    await setPublicCache(cacheKey, data);
    return data;
  }

  /**
   * Fasilitas & Sarpras Publik (Laboratorium, Ruang Kelas, Workshop).
   */
  public async getFacilities(tenantId: string): Promise<PublicFacility[]> {
    const cacheKey = `pub:facilities:${tenantId}`;
    const cached = await getPublicCache<PublicFacility[]>(cacheKey);
    if (cached) return cached;

    const locations = await prisma.sarprasLocation.findMany({
      where: { tenant_id: tenantId, deleted_at: null },
      include: { Unit: { select: { nama: true } } },
      orderBy: { nama: 'asc' },
      take: 24,
    });

    const list: PublicFacility[] = locations.map((loc) => ({
      id: loc.id,
      nama: loc.nama,
      deskripsi: loc.deskripsi,
      unit_jurusan: loc.Unit?.nama || null,
      image_url: null,
    }));

    await setPublicCache(cacheKey, list);
    return list;
  }
}

export const publicPortalHubinService = new PublicPortalHubinService();
