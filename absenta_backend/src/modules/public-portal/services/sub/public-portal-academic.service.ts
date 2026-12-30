import { prisma } from '@/utils/prisma';
import { maskPublicNip, maskPublicNipOrDash } from './public-portal-privacy.helper';
import type {
  PublicCalendarAndEkskul,
  PublicStaffMember,
  PublicProgram,
  PublicAchievement,
  PublicCurriculumAndP5,
  PublicScheduleOverview,
} from '../../types/public-portal.types';
import { getPublicCache, setPublicCache } from './public-portal-cache.helper';

export class PublicPortalAcademicService {
  /**
   * Kalender Akademik & Katalog Ekstrakurikuler Publik (jumlah anggota riil dari DB).
   */
  public async getCalendarAndEkskul(tenantId: string): Promise<PublicCalendarAndEkskul> {
    const cacheKey = `pub:calendar_ekskul:v2:${tenantId}`;
    const cached = await getPublicCache<PublicCalendarAndEkskul>(cacheKey);
    if (cached) return cached;

    const [activeTp, calEvents, ekskulMastersRaw, jadwalKegiatans] = await Promise.all([
      prisma.tahunPelajaran
        .findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true, tahun: true } })
        .catch(() => null),
      prisma.kalenderAkademik
        .findMany({ where: { tenant_id: tenantId }, orderBy: { tanggal_mulai: 'asc' }, take: 24 })
        .catch(() => []),
      prisma.jenisKegiatanMaster
        .findMany({
          where: { tenant_id: tenantId, aktif: true },
          include: { _count: { select: { AnggotaKegiatanEskul: true } } },
          orderBy: [{ urutan: 'asc' }, { nama: 'asc' }],
        })
        .catch(() => []),
      prisma.jadwalKegiatan.findMany({ where: { tenant_id: tenantId, aktif: true } }).catch(() => []),
    ]);

    // Kecualikan kegiatan KBM reguler (KBM, KBM 1, KBM 2, dst.) agar tidak masuk daftar Ekstrakurikuler web sekolah
    const ekskulMasters = ekskulMastersRaw.filter((ek) => {
      const tipeUpper = String(ek.tipe || '').trim().toUpperCase();
      const namaTrim = String(ek.nama || '').trim();
      if (tipeUpper === 'KBM' || tipeUpper.startsWith('KBM')) return false;
      if (/^kbm(\b|\s|\d|[-_]|$)/i.test(namaTrim)) return false;
      return true;
    });

    const jadwalByJenis = new Map<string, (typeof jadwalKegiatans)[number]>();
    for (const jk of jadwalKegiatans) {
      jadwalByJenis.set(jk.jenis_kegiatan.toLowerCase(), jk);
      jadwalByJenis.set(jk.nama.toLowerCase(), jk);
    }

    const result: PublicCalendarAndEkskul = {
      tahun_ajaran: activeTp?.tahun || '-',
      calendar: calEvents.map((ev) => ({
        id: ev.id,
        judul: ev.judul,
        jenis: ev.jenis,
        tanggal_mulai: ev.tanggal_mulai.toISOString().split('T')[0],
        tanggal_selesai: ev.tanggal_selesai.toISOString().split('T')[0],
        keterangan: ev.keterangan,
      })),
      ekskul: ekskulMasters.map((ek) => {
        const matchedJadwal = jadwalByJenis.get(ek.nama.toLowerCase());
        return {
          id: ek.id,
          nama: ek.nama,
          tipe: String(ek.tipe),
          logo_url: ek.logo_url || null,
          jadwal_hari: matchedJadwal?.hari?.map((h) => String(h)) || [],
          waktu_mulai: matchedJadwal?.waktu_mulai || '-',
          waktu_selesai: matchedJadwal?.waktu_selesai || '-',
          jumlah_anggota: ek._count?.AnggotaKegiatanEskul || 0,
        };
      }),
    };

    await setPublicCache(cacheKey, result);
    return result;
  }

  /**
   * Direktori Guru & Tendik (Publik - informasi kontak pribadi di-strip).
   * Menyelaraskan jabatan struktural secara SSOT dari OrganizationalAssignment, Role User,
   * profil sekolah (kepala_sekolah), serta kolom guru.jabatan, dan mengurutkan pimpinan
   * (Kepala Sekolah -> Wakasek -> Kepala TU / Kaprog -> Guru/Tendik) di urutan teratas.
   */
  public async getStaffDirectory(
    tenantId: string,
    query?: { jenis_ptk?: string; search?: string }
  ): Promise<PublicStaffMember[]> {
    const cacheKey = `pub:staff_v2:${tenantId}:${query?.jenis_ptk || 'ALL'}:${query?.search || ''}`;
    const cached = await getPublicCache<PublicStaffMember[]>(cacheKey);
    if (cached) return cached;

    const where: Record<string, unknown> = { tenant_id: tenantId };
    if (query?.jenis_ptk) where.jenis_ptk = query.jenis_ptk;
    if (query?.search) where.nama_guru = { contains: query.search, mode: 'insensitive' };

    const [gurus, activeAssignments, sekolah] = await Promise.all([
      prisma.guru.findMany({
        where,
        select: {
          id: true,
          user_id: true,
          nama_guru: true,
          nip: true,
          foto: true,
          jenis_kelamin: true,
          jabatan: true,
          pendidikan_terakhir: true,
          jenis_ptk: true,
          User: { select: { Role: { select: { name: true } } } },
          GuruMapel: { select: { Mapel: { select: { nama_mapel: true } } } },
        },
        orderBy: [{ jenis_ptk: 'asc' }, { nama_guru: 'asc' }],
      }),
      prisma.organizationalAssignment
        .findMany({
          where: { tenant_id: tenantId, is_active: true },
          select: {
            user_id: true,
            custom_title: true,
            Position: { select: { code: true, name: true, order: true } },
          },
        })
        .catch(() => []),
      prisma.sekolah
        .findFirst({
          where: { tenant_id: tenantId },
          select: { kepala_sekolah: true },
        })
        .catch(() => null),
    ]);

    const normalizePersonName = (raw?: string | null): string =>
      String(raw || '')
        .toLowerCase()
        .replace(/,.*$/g, '') // buang gelar belakang setelah koma (mis. ", S.Pd.", ", M.Pd.")
        .replace(/\b(drs?|dr|prof|ir|h|hj|kh|ust|ny)\.?(\s+|$)/gi, ' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const kepsekCoreName = normalizePersonName(sekolah?.kepala_sekolah);

    const getPositionRank = (code?: string | null, title?: string | null): number => {
      const c = String(code || '').toUpperCase();
      const t = String(title || '').toLowerCase();
      if (c === 'KEPALA_SEKOLAH' || c === 'KEPSEK' || t.includes('kepala sekolah')) return 0;
      if (c.startsWith('WAKA') || c.includes('WAKASEK') || t.includes('wakil kepala') || t.includes('wakasek')) return 1;
      if (c === 'TU_KEPALA' || c === 'KEPALA_TU' || c.includes('KAPROG') || c.includes('KAJUR') || t.includes('kepala program') || t.includes('kepala tata usaha') || t.includes('kepala kompetensi')) return 2;
      if (c && c !== 'GURU' && c !== 'WALAS' && c !== 'WALI_KELAS') return 3;
      return 4;
    };

    // Peta jabatan struktural tertinggi per user_id
    const bestAssignmentByUser = new Map<string, { title: string; rank: number }>();
    for (const a of activeAssignments) {
      if (!a.user_id || !a.Position) continue;
      const code = a.Position.code;
      const title = (a.custom_title || a.Position.name || '').trim();
      if (!title) continue;
      // Lewati posisi non-struktural umum seperti wali kelas agar tidak menimpa jabatan guru jika bukan struktural
      const upperCode = code.toUpperCase();
      if (upperCode === 'WALAS' || upperCode === 'WALI_KELAS' || upperCode === 'GURU') continue;

      const rank = getPositionRank(code, title);
      const existing = bestAssignmentByUser.get(a.user_id);
      if (!existing || rank < existing.rank) {
        bestAssignmentByUser.set(a.user_id, { title, rank });
      }
    }

    const enriched = gurus.map((g) => {
      const roleName = String(g.User?.Role?.name || '').trim().toUpperCase();
      const assign = g.user_id ? bestAssignmentByUser.get(g.user_id) : undefined;
      const guruCoreName = normalizePersonName(g.nama_guru);

      const isKepsekByName =
        Boolean(kepsekCoreName && guruCoreName) &&
        (guruCoreName === kepsekCoreName ||
          (kepsekCoreName.length >= 6 && (guruCoreName.includes(kepsekCoreName) || kepsekCoreName.includes(guruCoreName))));

      const isKepsek =
        assign?.rank === 0 ||
        roleName === 'KEPSEK' ||
        roleName === 'KEPALA_SEKOLAH' ||
        roleName === 'KEPALA SEKOLAH' ||
        Boolean(g.jabatan && /kepala\s+sekolah/i.test(g.jabatan)) ||
        isKepsekByName;

      let resolvedJabatan: string | null = g.jabatan ? g.jabatan.trim() : null;
      let sortRank = g.jenis_ptk === 'TENAGA_KEPENDIDIKAN' ? 6 : 5;

      if (isKepsek) {
        resolvedJabatan = 'Kepala Sekolah';
        sortRank = 0;
      } else if (assign) {
        resolvedJabatan = assign.title;
        sortRank = assign.rank;
      } else if (resolvedJabatan) {
        sortRank = Math.min(4, getPositionRank(null, resolvedJabatan));
      }

      return {
        sortRank,
        member: {
          id: g.id,
          nama_guru: g.nama_guru,
          nip: maskPublicNip(g.nip),
          foto: g.foto,
          jenis_kelamin: g.jenis_kelamin,
          jabatan: resolvedJabatan,
          pendidikan_terakhir: g.pendidikan_terakhir,
          jenis_ptk: g.jenis_ptk || 'PENDIDIK',
          mata_pelajaran: Array.from(
            new Set(g.GuruMapel.map((gm) => gm.Mapel?.nama_mapel).filter((m): m is string => Boolean(m)))
          ),
        } as PublicStaffMember,
      };
    });

    enriched.sort((a, b) => {
      if (a.sortRank !== b.sortRank) return a.sortRank - b.sortRank;
      if (a.member.jenis_ptk !== b.member.jenis_ptk) {
        return a.member.jenis_ptk.localeCompare(b.member.jenis_ptk);
      }
      return a.member.nama_guru.localeCompare(b.member.nama_guru);
    });

    const staff = enriched.map((e) => e.member);
    await setPublicCache(cacheKey, staff);
    return staff;
  }

  /**
   * Program & Jurusan (Adaptif Jenjang SMK / SMA).
   */
  public async getPrograms(tenantId: string): Promise<PublicProgram[]> {
    const cacheKey = `pub:programs:${tenantId}`;
    const cached = await getPublicCache<PublicProgram[]>(cacheKey);
    if (cached) return cached;

    const jurusans = await prisma.jurusan.findMany({
      where: { tenant_id: tenantId },
      include: {
        ProgramKeahlian: { select: { nama: true } },
        Kelas: { where: { is_active: true }, select: { id: true } },
      },
      orderBy: { nama: 'asc' },
    });

    const programs: PublicProgram[] = jurusans.map((j) => ({
      id: j.id,
      nama: j.nama,
      kode: j.kode,
      singkatan: j.singkatan,
      warna: j.warna,
      logo_url: j.logo_url,
      program_keahlian: j.ProgramKeahlian?.nama || null,
      durasi_jurusan: j.durasi_jurusan || 'DEFAULT_SEKOLAH',
      jumlah_kelas: j.Kelas.length,
    }));

    await setPublicCache(cacheKey, programs);
    return programs;
  }

  /**
   * Prestasi Siswa Terkurasi.
   */
  public async getAchievements(tenantId: string, limit = 12): Promise<PublicAchievement[]> {
    const cacheKey = `pub:achievements:${tenantId}:${limit}`;
    const cached = await getPublicCache<PublicAchievement[]>(cacheKey);
    if (cached) return cached;

    const raw = await prisma.prestasiSiswa.findMany({
      where: { tenant_id: tenantId },
      include: {
        Jenis: { select: { nama_prestasi: true, kategori: true } },
        Siswa: { select: { nama_siswa: true } },
        Kelas: { select: { nama_kelas: true } },
      },
      orderBy: { tanggal: 'desc' },
      take: limit,
    });

    const list: PublicAchievement[] = raw.map((r) => ({
      id: r.id,
      nama_prestasi: r.nama_prestasi || r.Jenis?.nama_prestasi || 'Prestasi Siswa',
      kategori: r.Jenis?.kategori || 'Akademik',
      tanggal: r.tanggal.toISOString().split('T')[0],
      keterangan: r.keterangan,
      nama_siswa: r.Siswa?.nama_siswa || 'Siswa',
      nama_kelas: r.Kelas?.nama_kelas || null,
    }));

    await setPublicCache(cacheKey, list);
    return list;
  }

  /**
   * Transparansi Struktur Kurikulum, KOSP & Etalase Projek P5.
   */
  public async getCurriculumAndP5(tenantId: string): Promise<PublicCurriculumAndP5> {
    const cacheKey = `pub:curriculum_p5_v2:${tenantId}`;
    const cached = await getPublicCache<PublicCurriculumAndP5>(cacheKey);
    if (cached) return cached;

    const [tenant, activeTp, kospCfg, jurusansRaw, kepsekAssign, wakaAssign, p5Raw] =
      await Promise.all([
        prisma.tenant
          .findUnique({ where: { id: tenantId }, include: { sekolah: true, config: true } })
          .catch(() => null),
        prisma.tahunPelajaran
          .findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true, tahun: true } })
          .catch(() => null),
        prisma.kospConfig
          .findFirst({
            where: { tenant_id: tenantId },
            orderBy: { created_at: 'desc' },
            select: { karakteristik: true },
          })
          .catch(() => null),
        prisma.jurusan
          .findMany({
            where: { tenant_id: tenantId },
            include: { ProgramKeahlian: { select: { nama: true, bidang_keahlian: true } } },
            orderBy: { nama: 'asc' },
          })
          .catch(() => []),
        prisma.organizationalAssignment
          .findFirst({
            where: { tenant_id: tenantId, is_active: true, Position: { code: 'KEPALA_SEKOLAH' } },
            include: { User: { include: { Guru: true } } },
          })
          .catch(() => null),
        prisma.organizationalAssignment
          .findFirst({
            where: {
              tenant_id: tenantId,
              is_active: true,
              Position: { code: { in: ['KURIKULUM', 'WAKA_KURIKULUM'] } },
            },
            include: { User: { include: { Guru: true } } },
          })
          .catch(() => null),
        prisma.p5Projek
          .findMany({
            where: { tenant_id: tenantId },
            include: {
              TahunPelajaran: { select: { tahun: true } },
              Semester: { select: { nama_semester: true } },
              _count: { select: { Fasilitator: true } },
            },
            orderBy: { created_at: 'desc' },
            take: 12,
          })
          .catch(() => []),
      ]);

    let strukturRaw = await prisma.strukturKurikulum
      .findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          ...(activeTp?.id ? { tahun_pelajaran_id: activeTp.id } : {}),
        },
        include: {
          Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true, kelompok_mapel: true } },
          Jurusan: { select: { id: true, nama: true } },
        },
        orderBy: [{ tingkat: 'asc' }, { urutan: 'asc' }, { created_at: 'asc' }],
        take: 1000,
      })
      .catch(() => []);

    if (strukturRaw.length === 0 && activeTp?.id) {
      strukturRaw = await prisma.strukturKurikulum
        .findMany({
          where: { tenant_id: tenantId, is_active: true },
          include: {
            Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true, kelompok_mapel: true } },
            Jurusan: { select: { id: true, nama: true } },
          },
          orderBy: [{ tingkat: 'asc' }, { urutan: 'asc' }, { created_at: 'asc' }],
          take: 1000,
        })
        .catch(() => []);
    }

    const sekolah = tenant?.sekolah?.[0] || null;
    const configMap = new Map<string, string>();
    tenant?.config?.forEach((c) => configMap.set(c.key, c.value));

    const schoolName = sekolah?.nama || tenant?.name || 'Sekolah';
    const dinasAtas = configMap.get('nama_dinas_atas') || 'PEMERINTAH DAERAH PROVINSI JAWA BARAT';
    const dinasBawah = configMap.get('nama_dinas_bawah') || 'DINAS PENDIDIKAN';
    const cabangDinas = configMap.get('nama_cabang_dinas') || 'CABANG DINAS PENDIDIKAN WILAYAH IV';
    let parsedHeaderLines: string[] = [dinasAtas, dinasBawah, cabangDinas, schoolName];
    if (configMap.get('print_header_lines')) {
      try {
        parsedHeaderLines = JSON.parse(configMap.get('print_header_lines')!);
      } catch {
        // fallback ke array default
      }
    }

    const kepsekNama =
      kepsekAssign?.User?.Guru?.nama_guru ||
      kepsekAssign?.User?.full_name ||
      sekolah?.kepala_sekolah ||
      'Kepala Sekolah';
    const kepsekNip = kepsekAssign?.User?.Guru?.nip || sekolah?.nip_kepala || '-';
    const wakaNama =
      wakaAssign?.User?.Guru?.nama_guru ||
      wakaAssign?.User?.full_name ||
      'Wakasek Bidang Kurikulum';
    const wakaNip = wakaAssign?.User?.Guru?.nip || '-';

    const defaultDimensions = [
      ['Beriman, Bertakwa & Berakhlak Mulia', 'Bergotong Royong', 'Kreatif'],
      ['Bernalar Kritis', 'Mandiri', 'Kreatif'],
      ['Kebinekaan Global', 'Bergotong Royong', 'Bernalar Kritis'],
      ['Mandiri', 'Kreatif', 'Beriman & Berakhlak Mulia'],
    ];

    const result: PublicCurriculumAndP5 = {
      tahun_ajaran: activeTp?.tahun || '-',
      jenjang: sekolah?.jenjang || 'SMK',
      karakteristik_kosp:
        kospCfg?.karakteristik ||
        'Kurikulum Operasional Satuan Pendidikan (KOSP) dirancang berbasis penyelarasan Dunia Usaha & Dunia Industri, pembelajaran berbasis proyek nyata, dan penguatan karakter Profil Pelajar Pancasila.',
      subjects: strukturRaw.map((s) => ({
        id: s.id,
        mapel_id: s.mapel_id,
        nama_mapel: s.Mapel?.nama_mapel || 'Mata Pelajaran',
        kode_mapel: s.Mapel?.kode_mapel || null,
        tingkat: s.tingkat,
        kelompok: s.kelompok || s.Mapel?.kelompok_mapel || 'UMUM',
        jp_per_minggu: s.jp_per_minggu,
        jurusan_id: s.jurusan_id,
        nama_jurusan: s.Jurusan?.nama || 'Semua Program Keahlian (Umum)',
        urutan: s.urutan ?? 0,
      })),
      jurusans: jurusansRaw.map((j) => ({
        id: j.id,
        nama: j.nama,
        kode: j.kode || null,
        singkatan: j.singkatan || null,
        program_keahlian: j.ProgramKeahlian?.nama || null,
        bidang_keahlian: j.ProgramKeahlian?.bidang_keahlian || null,
      })),
      header_info: {
        name: schoolName,
        logo_url: sekolah?.logo_url || tenant?.logo_url || null,
        logo_daerah_url: configMap.get('logo_daerah_url') || null,
        address: sekolah?.alamat || configMap.get('address') || '',
        phone: sekolah?.telepon || configMap.get('phone') || '',
        email: sekolah?.email || configMap.get('email') || '',
        website: sekolah?.website || configMap.get('website') || '',
        nama_dinas_atas: dinasAtas,
        nama_dinas_bawah: dinasBawah,
        nama_cabang_dinas: cabangDinas,
        print_header_lines: parsedHeaderLines,
      },
      signers: {
        kepsek_nama: kepsekNama,
        kepsek_nip: maskPublicNipOrDash(kepsekNip),
        waka_kurikulum_nama: wakaNama,
        waka_kurikulum_nip: maskPublicNipOrDash(wakaNip),
        kota: sekolah?.kota || 'Purwakarta',
      },
      p5_projects: p5Raw.map((p, idx) => ({
        id: p.id,
        judul: p.judul,
        deskripsi: p.deskripsi,
        tahun_ajaran: p.TahunPelajaran?.tahun || activeTp?.tahun || '-',
        semester: p.Semester?.nama_semester || '-',
        jumlah_fasilitator: p._count?.Fasilitator || 0,
        dimensi_fokus: defaultDimensions[idx % defaultDimensions.length],
      })),
    };

    await setPublicCache(cacheKey, result);
    return result;
  }

  /**
   * Portal Cek Jadwal Pelajaran Kelas & Denah Ruangan Publik.
   */
  public async getPublicClassSchedule(
    tenantId: string,
    kelasId?: string
  ): Promise<PublicScheduleOverview> {
    const cacheKey = `pub:class_schedule:${tenantId}:${kelasId || 'DEFAULT'}`;
    const cached = await getPublicCache<PublicScheduleOverview>(cacheKey);
    if (cached) return cached;

    const [activeTp, activeSem, classesRaw, roomsRaw] = await Promise.all([
      prisma.tahunPelajaran
        .findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true, tahun: true } })
        .catch(() => null),
      prisma.semester
        .findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true, nama_semester: true },
        })
        .catch(() => null),
      prisma.kelas
        .findMany({
          where: { tenant_id: tenantId, is_active: true },
          include: { Jurusan: { select: { nama: true } } },
          orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }],
          take: 40,
        })
        .catch(() => []),
      prisma.masterRuangan
        .findMany({ where: { tenant_id: tenantId }, orderBy: { nama_ruangan: 'asc' }, take: 30 })
        .catch(() => []),
    ]);

    const targetClassId = kelasId || classesRaw[0]?.id || null;

    let scheduleRaw: Array<{
      id: string;
      hari: unknown;
      slot_index: number;
      jam_mulai: string;
      jam_selesai: string;
      jenis_kegiatan: string | null;
      Mapel?: { nama_mapel: string } | null;
      Guru?: { nama_guru: string } | null;
      MasterRuangan?: { nama_ruangan: string } | null;
    }> = [];

    if (targetClassId) {
      scheduleRaw = await prisma.jadwalKBM
        .findMany({
          where: { tenant_id: tenantId, kelas_id: targetClassId },
          include: {
            Mapel: { select: { nama_mapel: true } },
            Guru: { select: { nama_guru: true } },
            MasterRuangan: { select: { nama_ruangan: true } },
          },
          orderBy: [{ hari: 'asc' }, { slot_index: 'asc' }],
        })
        .catch(() => []);
    }

    const result: PublicScheduleOverview = {
      tahun_ajaran: activeTp?.tahun || '-',
      semester: activeSem?.nama_semester || '-',
      classes: classesRaw.map((c) => ({
        id: c.id,
        nama_kelas: c.nama_kelas,
        tingkat: c.tingkat,
        nama_jurusan: c.Jurusan?.nama || null,
      })),
      rooms: roomsRaw.map((r) => ({
        id: r.id,
        nama_ruangan: r.nama_ruangan,
        kode_ruangan: r.kode_ruangan,
        jenis_ruangan: r.jenis_ruangan,
        kapasitas: r.kapasitas || 36,
      })),
      selected_class_id: targetClassId,
      schedules: scheduleRaw.map((sch) => ({
        id: sch.id,
        hari: String(sch.hari),
        slot_index: sch.slot_index,
        jam_mulai: sch.jam_mulai,
        jam_selesai: sch.jam_selesai,
        nama_mapel: sch.Mapel?.nama_mapel || sch.jenis_kegiatan || 'Pembelajaran Terjadwal',
        nama_guru: sch.Guru?.nama_guru || 'Tim Pengajar',
        nama_ruangan: sch.MasterRuangan?.nama_ruangan || 'Ruang Kelas / Lab Praktik',
        jenis_kegiatan: sch.jenis_kegiatan || 'KBM',
      })),
    };

    await setPublicCache(cacheKey, result);
    return result;
  }
}

export const publicPortalAcademicService = new PublicPortalAcademicService();
