import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';

export interface PublicEskulMember {
  id: string;
  nama: string;
  jenis_kelamin: string | null;
  foto: string | null;
  kelas: string | null;
  tingkat: number | null;
  jurusan: string | null;
}

export interface PublicEskulPengurus {
  jabatan: string;
  nama: string;
  kelas?: string | null;
  foto?: string | null;
}

export interface PublicEskulProker {
  id: string;
  judul: string;
  kategori: string;
  deskripsi: string | null;
  tanggal_mulai: string;
  tanggal_selesai: string | null;
  lokasi: string | null;
  penanggung_jawab: string | null;
  status: string;
  foto_url: string | null;
}

export interface PublicEskulJurnal {
  id: string;
  tanggal: string;
  materi: string;
  ringkasan: string | null;
  lokasi: string | null;
  jumlah_hadir: number;
  foto_urls: string[];
  pembina_nama: string | null;
}

export type PembiasaanRange = 'month' | 'semester' | 'year';

export interface PublicPembiasaanAnalytics {
  active_range: PembiasaanRange;
  active_month: string | null;
  period_label: string;
  available_months: Array<{ value: string; label: string }>;
  total_sesi: number;
  total_record: number;
  hadir_count: number;
  sakit_count: number;
  izin_count: number;
  alpa_count: number;
  kehadiran_pct: number;
  total_kelas_terlibat: number;
  trend_harian: Array<{
    tanggal: string;
    label: string;
    hadir: number;
    total: number;
    kehadiran_pct: number;
  }>;
  sebaran_tingkat: Array<{
    tingkat: number;
    label: string;
    hadir: number;
    total: number;
    kehadiran_pct: number;
  }>;
  top_kelas: Array<{
    nama_kelas: string;
    hadir: number;
    total: number;
    kehadiran_pct: number;
  }>;
  ketarunaan_pillars: {
    total_dinilai: number;
    avg_samapta: number;
    avg_pbb: number;
    avg_disiplin: number;
    avg_mental: number;
    avg_akhir: number;
    predikat_pct: { A: number; B: number; C: number; D: number };
  } | null;
  sibling_pembiasaan: Array<{
    id: string;
    nama: string;
    slug: string;
  }>;
}

export interface PublicEskulDetail {
  eskul: {
    id: string;
    nama: string;
    slug: string;
    tipe: string;
    logo_url: string | null;
    is_registration_locked: boolean;
    jurusan: { id: string; nama: string; kode: string | null; singkatan: string | null } | null;
  };
  jadwal: Array<{
    hari: string[];
    waktu_mulai: string;
    waktu_selesai: string | null;
  }>;
  summary: {
    total_anggota: number;
    anggota_laki: number;
    anggota_perempuan: number;
    total_pertemuan: number;
    avg_hadir: number | null;
    proker_total: number;
    proker_terlaksana: number;
    proker_berjalan: number;
    proker_rencana: number;
    total_prestasi: number;
  };
  sebaran_tingkat: Array<{
    tingkat: number;
    label: string;
    total: number;
    laki: number;
    perempuan: number;
  }>;
  sebaran_jurusan: Array<{
    nama: string;
    kode: string | null;
    total: number;
  }>;
  pembina: Array<{
    nama: string;
    jabatan: string;
    foto: string | null;
  }>;
  pengurus_siswa: PublicEskulPengurus[];
  members: PublicEskulMember[];
  proker_list: PublicEskulProker[];
  jurnal_list: PublicEskulJurnal[];
  pertemuan_trend: Array<{ tanggal: string; jumlah_hadir: number }>;
  predikat_pct: { A: number; B: number; C: number; D: number } | null;
  prestasi: Array<{
    id: string;
    nama_prestasi: string;
    kategori: string;
    tanggal: string;
    nama_siswa: string;
    nama_kelas: string | null;
    keterangan: string | null;
  }>;
  articles: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
    cover_image: string | null;
    excerpt: string | null;
    published_at: string;
  }>;
  pembiasaan_analytics?: PublicPembiasaanAnalytics | null;
}

function slugifyEskul(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const DAY_ORDER: Record<string, number> = {
  SENIN: 1,
  SELASA: 2,
  RABU: 3,
  KAMIS: 4,
  JUMAT: 5,
  SABTU: 6,
  MINGGU: 7,
};

function parseStrukturOrganisasi(raw: unknown, memberByName: Map<string, PublicEskulMember>): PublicEskulPengurus[] {
  if (!raw) return [];
  const result: PublicEskulPengurus[] = [];

  const pushEntry = (jabatan: string, nama: string, kelas?: string | null) => {
    const cleanNama = String(nama || '').trim();
    if (!cleanNama) return;
    const matched = memberByName.get(cleanNama.toLowerCase());
    result.push({
      jabatan: String(jabatan || 'Pengurus').trim(),
      nama: cleanNama,
      kelas: kelas || matched?.kelas || null,
      foto: matched?.foto || null,
    });
  };

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as any;
      const jab = obj.jabatan || obj.role || obj.posisi || obj.title || 'Pengurus';
      const nm = obj.nama || obj.nama_siswa || obj.name;
      if (nm) pushEntry(jab, nm, obj.kelas || null);
    }
    return result;
  }

  if (typeof raw === 'object') {
    const obj = raw as Record<string, any>;
    const labelMap: Record<string, string> = {
      ketua: 'Ketua',
      wakil_ketua: 'Wakil Ketua',
      wakil: 'Wakil Ketua',
      sekretaris: 'Sekretaris',
      sekretaris_1: 'Sekretaris 1',
      sekretaris_2: 'Sekretaris 2',
      bendahara: 'Bendahara',
      bendahara_1: 'Bendahara 1',
      bendahara_2: 'Bendahara 2',
      koordinator: 'Koordinator',
    };
    for (const [k, v] of Object.entries(obj)) {
      if (!v) continue;
      if (typeof v === 'string') {
        pushEntry(labelMap[k.toLowerCase()] || k.replace(/_/g, ' '), v);
      } else if (Array.isArray(v)) {
        for (const sub of v) {
          if (typeof sub === 'string') {
            pushEntry(labelMap[k.toLowerCase()] || k.replace(/_/g, ' '), sub);
          } else if (sub && typeof sub === 'object') {
            pushEntry(
              (sub as any).jabatan || (sub as any).seksi || labelMap[k.toLowerCase()] || k.replace(/_/g, ' '),
              (sub as any).nama || (sub as any).nama_siswa || (sub as any).name,
              (sub as any).kelas || null
            );
          }
        }
      } else if (typeof v === 'object') {
        pushEntry(
          (v as any).jabatan || labelMap[k.toLowerCase()] || k.replace(/_/g, ' '),
          (v as any).nama || (v as any).nama_siswa || (v as any).name,
          (v as any).kelas || null
        );
      }
    }
  }
  return result;
}

export class PublicPortalEskulService {
  public async getEskulDetail(
    tenantId: string,
    eskulKey: string,
    options?: { range?: string; month?: string }
  ): Promise<PublicEskulDetail | null> {
    let decoded = String(eskulKey || '');
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // Abaikan malformed URI agar tidak memicu URIError 500
    }
    const cleanKey = decoded.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (!cleanKey || cleanKey.length > 120) return null;

    const rawRange = String(options?.range || 'semester').toLowerCase();
    const activeRange: PembiasaanRange =
      rawRange === 'month' || rawRange === 'year' || rawRange === 'semester' ? rawRange : 'semester';
    const rawMonth = String(options?.month || '').trim();
    const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth) ? rawMonth : null;

    const cacheKey = `public-portal:${tenantId}:eskul:v3:${cleanKey.toLowerCase()}:${activeRange}:${validMonth || 'auto'}`;
    return cacheService.getOrSet(cacheKey, async () => {
      // 1. Cari JenisKegiatanMaster berdasarkan ID, nama exact, atau slug
      const allEskul: any[] = await prisma.jenisKegiatanMaster.findMany({
        where: { tenant_id: tenantId, aktif: true },
        include: {
          Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
        },
      });

      const lower = cleanKey.toLowerCase();
      const targetSlug = slugifyEskul(cleanKey);
      const target = allEskul.find(
        (e) =>
          e.id === cleanKey ||
          String(e.nama || '').toLowerCase() === lower ||
          slugifyEskul(e.nama) === targetSlug
      );

      if (!target) return null;

      // 2. Ambil seluruh data paralel (Zero N+1)
      const [
        activeTp,
        pembinaRows,
        jadwalRows,
        prokerRows,
        jurnalRows,
        prestasiRows,
        nilaiRows,
        articleRows,
      ] = await Promise.all([
        prisma.tahunPelajaran
          .findFirst({
            where: { tenant_id: tenantId, is_active: true },
            select: {
              id: true,
              tahun: true,
              Semester: {
                where: { is_active: true },
                select: { id: true, nama_semester: true },
                take: 1,
              },
            },
          })
          .catch(() => null),

        (prisma.organizationalAssignment.findMany({
          where: {
            tenant_id: tenantId,
            unit_id: target.id,
            is_active: true,
          },
          include: {
            Position: { select: { name: true, code: true } },
            User: {
              select: {
                full_name: true,
                Guru: { select: { nama_guru: true, foto: true } },
              },
            },
          },
        }) as Promise<any[]>).catch(() => []),

        (prisma.jadwalKegiatan.findMany({
          where: {
            tenant_id: tenantId,
            aktif: true,
            OR: [
              { jenis_kegiatan: { equals: target.nama, mode: 'insensitive' } },
              { nama: { equals: target.nama, mode: 'insensitive' } },
            ],
          },
          select: { hari: true, waktu_mulai: true, waktu_selesai: true },
          take: 10,
        }) as Promise<any[]>).catch(() => []),

        (prisma.eskulProgramKerja.findMany({
          where: {
            tenant_id: tenantId,
            jenis_kegiatan_id: target.id,
            status: { not: 'DIBATALKAN' },
            tampil_di_siswa: true,
          },
          select: {
            id: true,
            judul: true,
            kategori: true,
            deskripsi: true,
            tanggal_mulai: true,
            tanggal_selesai: true,
            lokasi: true,
            penanggung_jawab: true,
            status: true,
            foto_url: true,
          },
          orderBy: { tanggal_mulai: 'asc' },
          take: 40,
        }) as Promise<any[]>).catch(() => []),

        (prisma.eskulJurnalKegiatan.findMany({
          where: {
            tenant_id: tenantId,
            jenis_kegiatan_id: target.id,
          },
          select: {
            id: true,
            tanggal: true,
            materi: true,
            ringkasan: true,
            lokasi: true,
            jumlah_hadir: true,
            foto_urls: true,
            created_by_nama: true,
          },
          orderBy: { tanggal: 'desc' },
          take: 24,
        }) as Promise<any[]>).catch(() => []),

        (prisma.prestasiSiswa.findMany({
          where: {
            tenant_id: tenantId,
            jenis_kegiatan_id: target.id,
          },
          select: {
            id: true,
            nama_prestasi: true,
            tanggal: true,
            keterangan: true,
            Siswa: { select: { nama_siswa: true } },
            Kelas: { select: { nama_kelas: true } },
            Jenis: { select: { nama_prestasi: true, kategori: true } },
          },
          orderBy: { tanggal: 'desc' },
          take: 12,
        }) as Promise<any[]>).catch(() => []),

        (prisma.nilaiEskul.findMany({
          where: {
            tenant_id: tenantId,
            jenis_kegiatan_id: target.id,
          },
          select: { predikat: true },
          take: 500,
        }) as Promise<any[]>).catch(() => []),

        (prisma as any).publicSchoolArticle
          .findMany({
            where: {
              tenant_id: tenantId,
              is_published: true,
              approval_status: 'APPROVED',
            },
            select: {
              id: true,
              slug: true,
              title: true,
              category: true,
              cover_image: true,
              excerpt: true,
              published_at: true,
            },
            orderBy: { published_at: 'desc' },
            take: 30,
          })
          .catch(() => []),
      ]);

      // 3. Ambil daftar anggota aktif (prioritaskan TP aktif; fallback semua jika belum ada di TP aktif)
      let anggotaRows: any[] = await (prisma.anggotaKegiatanEskul.findMany({
        where: {
          tenant_id: tenantId,
          jenis_kegiatan_id: target.id,
          ...(activeTp ? { SiswaAkademik: { tahun_pelajaran_id: activeTp.id } } : {}),
        },
        include: {
          SiswaAkademik: {
            select: {
              siswa: {
                select: {
                  id: true,
                  nama_siswa: true,
                  jenis_kelamin: true,
                  foto: true,
                },
              },
              kelas: {
                select: {
                  nama_kelas: true,
                  tingkat: true,
                  Jurusan: { select: { nama: true, kode: true, singkatan: true } },
                },
              },
            },
          },
        },
        take: 400,
      }) as Promise<any[]>).catch(() => []);

      if (anggotaRows.length === 0 && activeTp) {
        anggotaRows = await (prisma.anggotaKegiatanEskul.findMany({
          where: {
            tenant_id: tenantId,
            jenis_kegiatan_id: target.id,
          },
          include: {
            SiswaAkademik: {
              select: {
                siswa: {
                  select: {
                    id: true,
                    nama_siswa: true,
                    jenis_kelamin: true,
                    foto: true,
                  },
                },
                kelas: {
                  select: {
                    nama_kelas: true,
                    tingkat: true,
                    Jurusan: { select: { nama: true, kode: true, singkatan: true } },
                  },
                },
              },
            },
          },
          take: 400,
        }) as Promise<any[]>).catch(() => []);
      }

      // 4. Format Anggota & Analitik L/P, Tingkat, Jurusan
      const seenMemberIds = new Set<string>();
      const members: PublicEskulMember[] = [];
      const memberByName = new Map<string, PublicEskulMember>();
      let anggotaLaki = 0;
      let anggotaPerempuan = 0;

      const tingkatMap = new Map<number, { total: number; laki: number; perempuan: number }>();
      const jurusanMap = new Map<string, { nama: string; kode: string | null; total: number }>();

      for (const row of anggotaRows) {
        const s = row.SiswaAkademik?.siswa;
        const k = row.SiswaAkademik?.kelas;
        if (!s?.id || seenMemberIds.has(s.id)) continue;
        seenMemberIds.add(s.id);

        const jk = String(s.jenis_kelamin || '').trim().toUpperCase();
        const isLaki = jk === 'L' || jk.startsWith('LAKI');
        if (isLaki) anggotaLaki++;
        else anggotaPerempuan++;

        const tingkat = k?.tingkat ? Number(k.tingkat) : null;
        if (tingkat) {
          const cur = tingkatMap.get(tingkat) || { total: 0, laki: 0, perempuan: 0 };
          cur.total++;
          if (isLaki) cur.laki++;
          else cur.perempuan++;
          tingkatMap.set(tingkat, cur);
        }

        const jurNama = k?.Jurusan?.nama || null;
        const jurKode = k?.Jurusan?.kode || k?.Jurusan?.singkatan || null;
        if (jurNama) {
          const curJ = jurusanMap.get(jurNama) || { nama: jurNama, kode: jurKode, total: 0 };
          curJ.total++;
          jurusanMap.set(jurNama, curJ);
        }

        const member: PublicEskulMember = {
          id: s.id,
          nama: s.nama_siswa,
          jenis_kelamin: s.jenis_kelamin || null,
          foto: s.foto || null,
          kelas: k?.nama_kelas || null,
          tingkat,
          jurusan: jurKode || jurNama,
        };
        members.push(member);
        memberByName.set(member.nama.toLowerCase(), member);
      }
      members.sort((a, b) => (a.tingkat || 99) - (b.tingkat || 99) || a.nama.localeCompare(b.nama));

      const sebaranTingkat = Array.from(tingkatMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([t, v]) => ({
          tingkat: t,
          label: t === 10 ? 'Kelas X' : t === 11 ? 'Kelas XI' : t === 12 ? 'Kelas XII' : `Tingkat ${t}`,
          ...v,
        }));

      const sebaranJurusan = Array.from(jurusanMap.values())
        .sort((a, b) => b.total - a.total)
        .slice(0, 10);

      // 5. Pembina & Pengurus Siswa
      const pembinaMap = new Map<string, { nama: string; jabatan: string; foto: string | null }>();
      for (const p of pembinaRows) {
        const nama = p.User?.Guru?.nama_guru || p.User?.full_name;
        if (!nama) continue;
        if (!pembinaMap.has(nama)) {
          pembinaMap.set(nama, {
            nama,
            jabatan: p.custom_title || p.Position?.name || 'Pembina Ekstrakurikuler',
            foto: p.User?.Guru?.foto || null,
          });
        }
      }

      const pengurusSiswa = parseStrukturOrganisasi(target.struktur_organisasi_json, memberByName);

      // 6. Jadwal Latihan
      const jadwal = jadwalRows.map((j) => ({
        hari: Array.isArray(j.hari)
          ? [...j.hari].map(String).sort((a, b) => (DAY_ORDER[a.toUpperCase()] ?? 99) - (DAY_ORDER[b.toUpperCase()] ?? 99))
          : [],
        waktu_mulai: j.waktu_mulai || '',
        waktu_selesai: j.waktu_selesai || null,
      }));

      // 7. Program Kerja
      let prokerTerlaksana = 0;
      let prokerBerjalan = 0;
      let prokerRencana = 0;
      const prokerList: PublicEskulProker[] = prokerRows.map((p) => {
        const st = String(p.status || 'RENCANA').toUpperCase();
        if (st === 'TERLAKSANA') prokerTerlaksana++;
        else if (st === 'BERJALAN') prokerBerjalan++;
        else prokerRencana++;
        return {
          id: p.id,
          judul: p.judul,
          kategori: p.kategori || 'LATIHAN_RUTIN',
          deskripsi: p.deskripsi || null,
          tanggal_mulai: p.tanggal_mulai ? new Date(p.tanggal_mulai).toISOString().split('T')[0] : '',
          tanggal_selesai: p.tanggal_selesai ? new Date(p.tanggal_selesai).toISOString().split('T')[0] : null,
          lokasi: p.lokasi || null,
          penanggung_jawab: p.penanggung_jawab || null,
          status: st,
          foto_url: p.foto_url || null,
        };
      });

      // 8. Jurnal & Tren Kehadiran
      const jurnalList: PublicEskulJurnal[] = jurnalRows.map((j) => {
        const fotos = Array.isArray(j.foto_urls)
          ? j.foto_urls.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0).slice(0, 4)
          : [];
        return {
          id: j.id,
          tanggal: j.tanggal ? new Date(j.tanggal).toISOString().split('T')[0] : '',
          materi: j.materi,
          ringkasan: j.ringkasan || null,
          lokasi: j.lokasi || null,
          jumlah_hadir: Number(j.jumlah_hadir || 0),
          foto_urls: fotos,
          pembina_nama: j.created_by_nama || null,
        };
      });

      const validHadir = jurnalList.filter((j) => j.jumlah_hadir > 0);
      const avgHadir =
        validHadir.length > 0
          ? Math.round(validHadir.reduce((acc, j) => acc + j.jumlah_hadir, 0) / validHadir.length)
          : null;

      const pertemuanTrend = [...jurnalList]
        .slice(0, 12)
        .reverse()
        .map((j) => ({
          tanggal: j.tanggal
            ? new Date(j.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
            : '-',
          jumlah_hadir: j.jumlah_hadir,
        }));

      // 9. Predikat (Privacy-safe persentase)
      let predikatPct: { A: number; B: number; C: number; D: number } | null = null;
      if (nilaiRows.length > 0) {
        let a = 0,
          b = 0,
          c = 0,
          d = 0;
        for (const n of nilaiRows) {
          const p = String(n.predikat || '').trim().toUpperCase();
          if (p.startsWith('A') || p.includes('SANGAT')) a++;
          else if (p.startsWith('B') || p.includes('BAIK')) b++;
          else if (p.startsWith('C') || p.includes('CUKUP')) c++;
          else d++;
        }
        const tot = nilaiRows.length;
        predikatPct = {
          A: Math.round((a / tot) * 100),
          B: Math.round((b / tot) * 100),
          C: Math.round((c / tot) * 100),
          D: Math.round((d / tot) * 100),
        };
      }

      // 10. Prestasi & Berita Terkait
      const prestasi = prestasiRows.map((p: any) => ({
        id: p.id,
        nama_prestasi: p.nama_prestasi || p.Jenis?.nama_prestasi || 'Prestasi Ekskul',
        kategori: p.Jenis?.kategori || 'PRESTASI',
        tanggal: p.tanggal ? new Date(p.tanggal).toISOString().split('T')[0] : '',
        nama_siswa: p.Siswa?.nama_siswa || 'Siswa',
        nama_kelas: p.Kelas?.nama_kelas || null,
        keterangan: p.keterangan || null,
      }));

      const token = String(target.nama || '').toLowerCase().trim();
      const articles = (articleRows || [])
        .filter((art: any) => {
          const hay = `${art.title || ''} ${art.excerpt || ''}`.toLowerCase();
          return token.length >= 3 && hay.includes(token);
        })
        .slice(0, 6)
        .map((art: any) => ({
          id: art.id,
          slug: art.slug,
          title: art.title,
          category: art.category,
          cover_image: art.cover_image || null,
          excerpt: art.excerpt || null,
          published_at: art.published_at ? new Date(art.published_at).toISOString() : new Date().toISOString(),
        }));

      // 11. Khusus tipe PEMBIASAAN: hitung analitik spesifik per jenis kegiatan (SesiAbsensi + AbsenSiswa + 4 Pilar Ketarunaan)
      let pembiasaanAnalytics: PublicPembiasaanAnalytics | null = null;
      if (String(target.tipe || '').toUpperCase() === 'PEMBIASAAN') {
        const siblingPembiasaan = allEskul
          .filter((e) => String(e.tipe || '').toUpperCase() === 'PEMBIASAAN')
          .map((e) => ({
            id: e.id,
            nama: e.nama,
            slug: slugifyEskul(e.nama),
          }))
          .sort((a, b) => a.nama.localeCompare(b.nama));

        const isKetarunaan = /taruna|ketarunaan|samapta|pbb/i.test(target.nama || '');
        const activeSemester = (activeTp as any)?.Semester?.[0] || null;

        // Ambil seluruh sesi tahun pelajaran aktif agar available_months akurat & filter range tepat
        const [allYearSesiRows, ketarunaanRows] = await Promise.all([
          (prisma.sesiAbsensi.findMany({
            where: {
              tenant_id: tenantId,
              jenis_kegiatan: { equals: target.nama, mode: 'insensitive' },
              ...(activeTp ? { tahun_pelajaran_id: activeTp.id } : {}),
            },
            select: {
              id: true,
              tanggal: true,
              semester_id: true,
              kelas_id: true,
              Kelas: { select: { nama_kelas: true, tingkat: true } },
            },
            orderBy: { tanggal: 'desc' },
            take: 1200,
          }) as Promise<any[]>).catch(() => []),

          isKetarunaan
            ? (prisma.ketarunaanNilaiSiswa.findMany({
                where: {
                  tenant_id: tenantId,
                  ...(activeTp ? { tahun_pelajaran_id: activeTp.id } : {}),
                  ...(activeRange === 'semester' && activeSemester ? { semester_id: activeSemester.id } : {}),
                },
                select: {
                  nilai_samapta: true,
                  nilai_pbb: true,
                  nilai_disiplin: true,
                  nilai_mental: true,
                  nilai_akhir: true,
                  predikat: true,
                },
                take: 2500,
              }) as Promise<any[]>).catch(() => [])
            : Promise.resolve([]),
        ]);

        // Kumpulkan bulan-bulan yang tersedia (YYYY-MM) dari sesi di tahun pelajaran aktif
        const monthSet = new Set<string>();
        for (const s of allYearSesiRows) {
          if (!s.tanggal) continue;
          const ym = new Date(s.tanggal).toISOString().slice(0, 7);
          if (/^\d{4}-\d{2}$/.test(ym)) monthSet.add(ym);
        }
        const nowYm = new Date().toISOString().slice(0, 7);
        const sortedMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a)).slice(0, 12);
        const formatMonthLabel = (ym: string) => {
          const [y, m] = ym.split('-').map(Number);
          return new Date(y, (m || 1) - 1, 1).toLocaleDateString('id-ID', {
            month: 'long',
            year: 'numeric',
          });
        };
        const availableMonths = sortedMonths.map((ym) => ({ value: ym, label: formatMonthLabel(ym) }));

        // Tentukan bulan aktif untuk mode 'month' (pilihan user -> bulan berjalan jika ada -> bulan terbaru)
        const resolvedMonth =
          activeRange === 'month'
            ? validMonth || (monthSet.has(nowYm) ? nowYm : sortedMonths[0] || nowYm)
            : null;

        // Filter sesi sesuai range terpilih
        let sesiRows = allYearSesiRows;
        let periodLabel = activeTp?.tahun ? `Tahun Pelajaran ${activeTp.tahun}` : '1 Tahun Pelajaran';
        if (activeRange === 'month' && resolvedMonth) {
          sesiRows = allYearSesiRows.filter((s) => {
            if (!s.tanggal) return false;
            return new Date(s.tanggal).toISOString().slice(0, 7) === resolvedMonth;
          });
          periodLabel = `Bulan ${formatMonthLabel(resolvedMonth)}`;
        } else if (activeRange === 'semester') {
          if (activeSemester?.id) {
            sesiRows = allYearSesiRows.filter((s) => s.semester_id === activeSemester.id);
            periodLabel = `Semester ${activeSemester.nama_semester}${activeTp?.tahun ? ` • ${activeTp.tahun}` : ''}`;
          } else {
            const sixMonthsAgo = new Date();
            sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
            sesiRows = allYearSesiRows.filter((s) => s.tanggal && new Date(s.tanggal) >= sixMonthsAgo);
            periodLabel = '1 Semester Terakhir';
          }
        }

        const sesiIds = sesiRows.map((s) => s.id);
        const sesiMeta = new Map<string, { dateKey: string; kelasNama: string; tingkat: number | null }>();
        const kelasSet = new Set<string>();
        for (const s of sesiRows) {
          const dateKey = s.tanggal ? new Date(s.tanggal).toISOString().split('T')[0] : '';
          const kelasNama = s.Kelas?.nama_kelas || 'Kelas';
          const tingkat = s.Kelas?.tingkat ? Number(s.Kelas.tingkat) : null;
          sesiMeta.set(s.id, { dateKey, kelasNama, tingkat });
          if (s.kelas_id) kelasSet.add(s.kelas_id);
        }

        const absenGrouped: Array<{ sesi_id: string; status: string; _count: { _all: number } }> =
          sesiIds.length > 0
            ? await ((prisma.absenSiswa.groupBy as any)({
                by: ['sesi_id', 'status'],
                where: {
                  tenant_id: tenantId,
                  sesi_id: { in: sesiIds },
                },
                _count: { _all: true },
              }) as Promise<any[]>).catch(() => [])
            : [];

        let totalRecord = 0;
        let hadirCount = 0;
        let sakitCount = 0;
        let izinCount = 0;
        let alpaCount = 0;

        const trendMap = new Map<string, { hadir: number; total: number }>();
        const tingkatAgg = new Map<number, { hadir: number; total: number }>();
        const kelasAgg = new Map<string, { hadir: number; total: number }>();

        for (const row of absenGrouped) {
          const cnt = Number(row._count?._all || 0);
          const st = String(row.status || '').trim().toUpperCase();
          const isHadir = st === 'HADIR' || st === 'H' || st === 'TERLAMBAT' || st === 'DISPENSASI';
          totalRecord += cnt;
          if (isHadir) hadirCount += cnt;
          else if (st === 'SAKIT' || st === 'S') sakitCount += cnt;
          else if (st === 'IZIN' || st === 'I') izinCount += cnt;
          else alpaCount += cnt;

          const meta = sesiMeta.get(row.sesi_id);
          if (!meta) continue;
          if (meta.dateKey) {
            const curD = trendMap.get(meta.dateKey) || { hadir: 0, total: 0 };
            curD.total += cnt;
            if (isHadir) curD.hadir += cnt;
            trendMap.set(meta.dateKey, curD);
          }
          if (meta.tingkat) {
            const curT = tingkatAgg.get(meta.tingkat) || { hadir: 0, total: 0 };
            curT.total += cnt;
            if (isHadir) curT.hadir += cnt;
            tingkatAgg.set(meta.tingkat, curT);
          }
          if (meta.kelasNama) {
            const curK = kelasAgg.get(meta.kelasNama) || { hadir: 0, total: 0 };
            curK.total += cnt;
            if (isHadir) curK.hadir += cnt;
            kelasAgg.set(meta.kelasNama, curK);
          }
        }

        const trendHarian = Array.from(trendMap.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .slice(-14)
          .map(([tanggal, v]) => ({
            tanggal,
            label: new Date(tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
            hadir: v.hadir,
            total: v.total,
            kehadiran_pct: v.total > 0 ? Math.round((v.hadir / v.total) * 100) : 0,
          }));

        const pembiasaanTingkat = Array.from(tingkatAgg.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([t, v]) => ({
            tingkat: t,
            label: t === 10 ? 'Kelas X' : t === 11 ? 'Kelas XI' : t === 12 ? 'Kelas XII' : `Tingkat ${t}`,
            hadir: v.hadir,
            total: v.total,
            kehadiran_pct: v.total > 0 ? Math.round((v.hadir / v.total) * 100) : 0,
          }));

        const topKelas = Array.from(kelasAgg.entries())
          .map(([nama_kelas, v]) => ({
            nama_kelas,
            hadir: v.hadir,
            total: v.total,
            kehadiran_pct: v.total > 0 ? Math.round((v.hadir / v.total) * 100) : 0,
          }))
          .sort((a, b) => b.kehadiran_pct - a.kehadiran_pct || b.hadir - a.hadir)
          .slice(0, 8);

        let ketarunaanPillars: PublicPembiasaanAnalytics['ketarunaan_pillars'] = null;
        if (ketarunaanRows.length > 0) {
          const n = ketarunaanRows.length;
          let sumSamapta = 0,
            sumPbb = 0,
            sumDisiplin = 0,
            sumMental = 0,
            sumAkhir = 0;
          let pA = 0,
            pB = 0,
            pC = 0,
            pD = 0;
          for (const k of ketarunaanRows) {
            sumSamapta += Number(k.nilai_samapta || 0);
            sumPbb += Number(k.nilai_pbb || 0);
            sumDisiplin += Number(k.nilai_disiplin || 0);
            sumMental += Number(k.nilai_mental || 0);
            sumAkhir += Number(k.nilai_akhir || 0);
            const pr = String(k.predikat || 'B').trim().toUpperCase();
            if (pr.startsWith('A')) pA++;
            else if (pr.startsWith('B')) pB++;
            else if (pr.startsWith('C')) pC++;
            else pD++;
          }
          ketarunaanPillars = {
            total_dinilai: n,
            avg_samapta: Math.round((sumSamapta / n) * 10) / 10,
            avg_pbb: Math.round((sumPbb / n) * 10) / 10,
            avg_disiplin: Math.round((sumDisiplin / n) * 10) / 10,
            avg_mental: Math.round((sumMental / n) * 10) / 10,
            avg_akhir: Math.round((sumAkhir / n) * 10) / 10,
            predikat_pct: {
              A: Math.round((pA / n) * 100),
              B: Math.round((pB / n) * 100),
              C: Math.round((pC / n) * 100),
              D: Math.round((pD / n) * 100),
            },
          };
        }

        pembiasaanAnalytics = {
          active_range: activeRange,
          active_month: resolvedMonth,
          period_label: periodLabel,
          available_months: availableMonths,
          total_sesi: sesiRows.length,
          total_record: totalRecord,
          hadir_count: hadirCount,
          sakit_count: sakitCount,
          izin_count: izinCount,
          alpa_count: alpaCount,
          kehadiran_pct: totalRecord > 0 ? Math.round((hadirCount / totalRecord) * 100) : 0,
          total_kelas_terlibat: kelasSet.size,
          trend_harian: trendHarian,
          sebaran_tingkat: pembiasaanTingkat,
          top_kelas: topKelas,
          ketarunaan_pillars: ketarunaanPillars,
          sibling_pembiasaan: siblingPembiasaan,
        };
      }

      return {
        eskul: {
          id: target.id,
          nama: target.nama,
          slug: slugifyEskul(target.nama),
          tipe: String(target.tipe || 'EKSKUL'),
          logo_url: target.logo_url || null,
          is_registration_locked: Boolean(target.is_registration_locked),
          jurusan: target.Jurusan
            ? {
                id: target.Jurusan.id,
                nama: target.Jurusan.nama,
                kode: target.Jurusan.kode || null,
                singkatan: target.Jurusan.singkatan || null,
              }
            : null,
        },
        jadwal,
        summary: {
          total_anggota: members.length,
          anggota_laki: anggotaLaki,
          anggota_perempuan: anggotaPerempuan,
          total_pertemuan: jurnalList.length,
          avg_hadir: avgHadir,
          proker_total: prokerList.length,
          proker_terlaksana: prokerTerlaksana,
          proker_berjalan: prokerBerjalan,
          proker_rencana: prokerRencana,
          total_prestasi: prestasi.length,
        },
        sebaran_tingkat: sebaranTingkat,
        sebaran_jurusan: sebaranJurusan,
        pembina: Array.from(pembinaMap.values()),
        pengurus_siswa: pengurusSiswa,
        members,
        proker_list: prokerList,
        jurnal_list: jurnalList,
        pertemuan_trend: pertemuanTrend,
        predikat_pct: predikatPct,
        prestasi,
        articles,
        pembiasaan_analytics: pembiasaanAnalytics,
      };
    }, 180);
  }
}

export const publicPortalEskulService = new PublicPortalEskulService();
