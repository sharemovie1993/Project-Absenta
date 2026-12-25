import { prisma } from '@/utils/prisma';
import type { PublicSchoolProfile, PublicLivePulse } from '../../types/public-portal.types';
import { getPublicCache, setPublicCache } from './public-portal-cache.helper';
import { maskPublicNip } from './public-portal-privacy.helper';

export class PublicPortalProfileService {
  /**
   * Resolves a tenant by slug (subdomain), custom_domain, or raw ID.
   */
  public async resolveTenant(
    identifier: string
  ): Promise<{ id: string; subdomain: string | null; custom_domain: string | null } | null> {
    const clean = identifier.trim().toLowerCase();
    const cacheKey = `pub:tenant_resolve:${clean}`;
    const cached = await getPublicCache<{
      id: string;
      subdomain: string | null;
      custom_domain: string | null;
    }>(cacheKey);
    if (cached) return cached;

    const orConditions: Array<Record<string, string>> = [
      { subdomain: clean },
      { custom_domain: clean },
      { custom_domain: `${clean}.absenta.id` },
      { id: clean },
    ];

    if (clean === 'demo') {
      orConditions.push({ custom_domain: 'demo.absenta.id' });
      orConditions.push({ subdomain: 'dev' });
    }

    if (clean === 'localhost' || clean === '127.0.0.1' || clean === 'portal' || clean === 'default') {
      orConditions.push({ subdomain: 'smkn1pld' });
    }

    const tenant = await prisma.tenant.findFirst({
      where: { OR: orConditions, status: 'ACTIVE' },
      select: { id: true, subdomain: true, custom_domain: true },
    });

    if (tenant) {
      await setPublicCache(cacheKey, tenant, 3600);
      return tenant;
    }

    const fallback = await prisma.tenant.findFirst({
      where: { subdomain: 'smkn1pld', status: 'ACTIVE' },
      select: { id: true, subdomain: true, custom_domain: true },
    });
    if (fallback) {
      await setPublicCache(cacheKey, fallback, 3600);
      return fallback;
    }

    return null;
  }

  /**
   * Mendapatkan profil lengkap sekolah untuk landing page publik.
   */
  public async getSchoolProfile(tenantId: string): Promise<PublicSchoolProfile | null> {
    const cacheKey = `pub:profile_v2:${tenantId}`;
    const cached = await getPublicCache<PublicSchoolProfile>(cacheKey);
    if (cached) return cached;

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { sekolah: true, config: true },
    });
    if (!tenant) return null;

    const sekolah = tenant.sekolah[0] || null;

    const [totalSiswa, totalGuru, totalJurusan, totalMitra, totalFasilitas, kepsekAssign] =
      await Promise.all([
        prisma.siswa.count({ where: { tenant_id: tenantId, status: 'AKTIF' } }).catch(() => 0),
        prisma.guru.count({ where: { tenant_id: tenantId } }).catch(() => 0),
        prisma.jurusan.count({ where: { tenant_id: tenantId } }).catch(() => 0),
        prisma.mitraIndustri
          .count({ where: { tenant_id: tenantId, mou_status: 'AKTIF' } })
          .catch(() => 0),
        prisma.sarprasLocation
          .count({ where: { tenant_id: tenantId, deleted_at: null } })
          .catch(() => 0),
        prisma.organizationalAssignment
          .findFirst({
            where: {
              tenant_id: tenantId,
              is_active: true,
              Position: { code: { in: ['KEPALA_SEKOLAH', 'KEPSEK'] } },
            },
            include: { User: { include: { Guru: true } } },
          })
          .catch(() => null),
      ]);

    let fallbackKepsekGuru: { nama_guru: string; nip: string | null; foto: string | null } | null = null;
    if (!kepsekAssign?.User?.Guru?.foto) {
      fallbackKepsekGuru = await prisma.guru
        .findFirst({
          where: {
            tenant_id: tenantId,
            foto: { not: null },
            NOT: { foto: '' },
            OR: [
              { jabatan: { contains: 'Kepala Sekolah', mode: 'insensitive' } },
              { jabatan: { contains: 'Kepsek', mode: 'insensitive' } },
              ...(sekolah?.kepala_sekolah
                ? [{ nama_guru: { equals: sekolah.kepala_sekolah.trim(), mode: 'insensitive' as const } }]
                : []),
              {
                User: {
                  Role: { name: { in: ['KEPSEK', 'KEPALA_SEKOLAH', 'Kepala Sekolah'] } },
                },
              },
            ],
          },
          select: { nama_guru: true, nip: true, foto: true },
          orderBy: { updated_at: 'desc' },
        })
        .catch(() => null);
    }

    const realKepsekName =
      kepsekAssign?.User?.Guru?.nama_guru ||
      kepsekAssign?.User?.full_name ||
      fallbackKepsekGuru?.nama_guru ||
      sekolah?.kepala_sekolah ||
      null;
    const realKepsekNip =
      kepsekAssign?.User?.Guru?.nip || fallbackKepsekGuru?.nip || sekolah?.nip_kepala || null;
    const realKepsekFoto =
      kepsekAssign?.User?.Guru?.foto || fallbackKepsekGuru?.foto || null;

    const configMap = new Map<string, string>();
    tenant.config.forEach((c) => configMap.set(c.key, c.value));

    let socialLinks: Record<string, string> = {};
    try {
      socialLinks = JSON.parse(configMap.get('web_social_links') || '{}');
    } catch {
      socialLinks = {};
    }

    let misiList: string[] = [];
    try {
      misiList = JSON.parse(configMap.get('web_misi') || '[]');
    } catch {
      misiList = configMap.get('web_misi') ? [configMap.get('web_misi')!] : [];
    }

    let heroImages: string[] = [];
    try {
      heroImages = JSON.parse(configMap.get('web_hero_images') || '[]');
    } catch {
      heroImages = [];
    }

    const gradActiveRaw = configMap.get('web_graduation_announce_active');
    const graduationAnnounceActive = gradActiveRaw === undefined ? true : gradActiveRaw === 'true';

    const profile: PublicSchoolProfile = {
      id: tenant.id,
      nama: sekolah?.nama || tenant.name,
      npsn: sekolah?.npsn || null,
      jenjang: sekolah?.jenjang || 'SMK',
      akreditasi: sekolah?.akreditasi || null,
      kurikulum: sekolah?.kurikulum || 'Kurikulum Merdeka',
      alamat: sekolah?.alamat || null,
      kelurahan: sekolah?.kelurahan || null,
      kecamatan: sekolah?.kecamatan || null,
      kota: sekolah?.kota || null,
      provinsi: sekolah?.provinsi || null,
      kode_pos: sekolah?.kode_pos || null,
      telepon: sekolah?.telepon || null,
      email: sekolah?.email || null,
      website: sekolah?.website || null,
      kepala_sekolah: realKepsekName,
      nip_kepala: maskPublicNip(realKepsekNip),
      logo_url: sekolah?.logo_url || tenant.logo_url || null,
      tahun_berdiri: sekolah?.tahun_berdiri || null,
      subdomain: tenant.subdomain,
      custom_domain: tenant.custom_domain,
      stats: {
        total_siswa: totalSiswa,
        total_guru: totalGuru,
        total_jurusan: totalJurusan,
        total_mitra_industri: totalMitra,
        total_fasilitas: totalFasilitas,
      },
      web_config: {
        theme_color: configMap.get('web_theme_color') || '#2563EB',
        hero_title:
          configMap.get('web_hero_title') || `Selamat Datang di ${sekolah?.nama || tenant.name}`,
        hero_subtitle:
          configMap.get('web_hero_subtitle') ||
          'Mewujudkan Generasi Unggul, Berkarakter, dan Berdaya Saing Global.',
        hero_images:
          heroImages.length > 0
            ? heroImages
            : [
                sekolah?.logo_url ||
                  'https://images.unsplash.com/photo-1580582932707-520aed937b7b?auto=format&fit=crop&w=1600&q=80',
              ],
        sambutan_kepsek: configMap.get('web_sambutan_kepsek') || null,
        foto_kepsek: realKepsekFoto || configMap.get('web_foto_kepsek')?.trim() || null,
        visi:
          configMap.get('web_visi') ||
          'Menjadi lembaga pendidikan terdepan dalam prestasi, inovasi teknologi, dan budi pekerti luhur.',
        misi:
          misiList.length > 0
            ? misiList
            : [
                'Menyelenggarakan proses pembelajaran berkualitas berbasis teknologi dan nilai karakter.',
                'Mengembangkan potensi peserta didik secara holistik dan berdaya saing.',
                'Membangun jejaring kolaborasi erat dengan dunia industri dan perguruan tinggi.',
              ],
        social_links: socialLinks,
        ppdb_active: configMap.get('web_ppdb_active') === 'true',
        ppdb_url: configMap.get('web_ppdb_url') || undefined,
        ppdb_announcement: configMap.get('web_ppdb_announcement') || undefined,
        graduation_announce_active: graduationAnnounceActive,
        graduation_announce_date: configMap.get('web_graduation_announce_date') || null,
        tefa_whatsapp: configMap.get('web_tefa_whatsapp') || sekolah?.telepon || '6281214002500',
      },
    };

    await setPublicCache(cacheKey, profile);
    return profile;
  }

  /**
   * Live Pulse (Indeks Kehadiran & Budaya Positif Real-Time Anonim — berbasis data aktual).
   */
  public async getLivePulse(tenantId: string): Promise<PublicLivePulse> {
    const cacheKey = `pub:live_pulse:${tenantId}`;
    const cached = await getPublicCache<PublicLivePulse>(cacheKey);
    if (cached) return cached;

    const today = new Date();
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    const [
      activeTp,
      activeSem,
      totalRombel,
      totalSiswaAktif,
      hadirSiswaToday,
      totalGuruAktif,
      hadirGuruToday,
      sesiKbmToday,
      sesiKbmSelesaiToday,
      pembiasaanMaster,
      todayAgenda,
    ] = await Promise.all([
      prisma.tahunPelajaran
        .findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { tahun: true } })
        .catch(() => null),
      prisma.semester
        .findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { nama_semester: true },
        })
        .catch(() => null),
      prisma.kelas.count({ where: { tenant_id: tenantId, is_active: true } }).catch(() => 0),
      prisma.siswa.count({ where: { tenant_id: tenantId, status: 'AKTIF' } }).catch(() => 0),
      prisma.absenGerbangSiswa
        .count({
          where: {
            tenant_id: tenantId,
            created_at: { gte: startOfDay },
            status: { in: ['HADIR', 'TERLAMBAT'] },
          },
        })
        .catch(() => 0),
      prisma.guru.count({ where: { tenant_id: tenantId } }).catch(() => 0),
      prisma.absenGuru
        .groupBy({
          by: ['guru_id'],
          where: {
            tenant_id: tenantId,
            created_at: { gte: startOfDay },
            status: { in: ['HADIR', 'TERLAMBAT'] },
          },
        })
        .then((rows) => rows.length)
        .catch(() => 0),
      prisma.sesiAbsensi
        .count({ where: { tenant_id: tenantId, tanggal: { gte: startOfDay }, jenis_kegiatan: 'KBM' } })
        .catch(() => 0),
      prisma.sesiAbsensi
        .count({
          where: {
            tenant_id: tenantId,
            tanggal: { gte: startOfDay },
            jenis_kegiatan: 'KBM',
            status: { in: ['BERLANGSUNG', 'SELESAI'] },
          },
        })
        .catch(() => 0),
      prisma.jadwalKegiatan
        .findFirst({
          where: { tenant_id: tenantId, aktif: true },
          select: { nama: true, waktu_mulai: true },
        })
        .catch(() => null),
      prisma.kalenderAkademik
        .findFirst({
          where: {
            tenant_id: tenantId,
            tanggal_mulai: { lte: today },
            tanggal_selesai: { gte: startOfDay },
          },
          select: { judul: true },
        })
        .catch(() => null),
    ]);

    // Hitung angka jujur dari data hari berjalan (tanpa fallback persentase fiktif)
    const indeksSiswa =
      totalSiswaAktif > 0 && hadirSiswaToday > 0
        ? Math.min(100, Number(((hadirSiswaToday / totalSiswaAktif) * 100).toFixed(1)))
        : 0;

    const indeksGuru =
      totalGuruAktif > 0 && hadirGuruToday > 0
        ? Math.min(100, Number(((hadirGuruToday / totalGuruAktif) * 100).toFixed(1)))
        : 0;

    const sesiKbmPct =
      sesiKbmToday > 0
        ? Math.min(100, Number(((sesiKbmSelesaiToday / sesiKbmToday) * 100).toFixed(1)))
        : 0;

    const pulse: PublicLivePulse = {
      tanggal: today.toISOString().split('T')[0],
      tahun_ajaran: activeTp?.tahun || '-',
      semester: activeSem?.nama_semester || '-',
      indeks_kehadiran_siswa: indeksSiswa,
      indeks_kehadiran_guru: indeksGuru,
      sesi_kbm_terlaksana_pct: sesiKbmPct,
      status_pembiasaan_pagi: pembiasaanMaster
        ? `${pembiasaanMaster.nama} (${pembiasaanMaster.waktu_mulai} WIB)`
        : 'Pembiasaan Pagi Sekolah',
      agenda_hari_ini: todayAgenda?.judul || 'Kegiatan Belajar Mengajar (KBM) Reguler',
      total_rombel_aktif: totalRombel,
    };

    await setPublicCache(cacheKey, pulse, 300);
    return pulse;
  }
}

export const publicPortalProfileService = new PublicPortalProfileService();
