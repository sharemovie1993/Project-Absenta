import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';

export interface PublicJurusanStudentSeat {
  id: string;
  nama: string;
  jenis_kelamin: string | null;
  foto: string | null;
}

export interface PublicJurusanRombel {
  id: string;
  nama_kelas: string;
  tingkat: number;
  wali_kelas: { nama: string; foto: string | null } | null;
  total_siswa: number;
  laki: number;
  perempuan: number;
  students: PublicJurusanStudentSeat[];
}

export interface PublicJurusanKurikulumItem {
  nama: string;
  kode: string | null;
  kelompok: string;
  jp_x: number;
  jp_xi: number;
  jp_xii: number;
  urutan: number;
}

export interface PublicJurusanDudiItem {
  id: string;
  nama: string;
  bidang: string | null;
  logo_url: string | null;
  alamat: string | null;
  siswa_aktif: number;
  siswa_selesai: number;
  kuota_pkl: number;
}

export interface PublicJurusanPrestasiItem {
  id: string;
  nama_prestasi: string;
  kategori: string;
  tanggal: string;
  nama_siswa: string;
  nama_kelas: string | null;
  keterangan: string | null;
  foto_url: string | null;
}

export interface PublicJurusanUkkSummary {
  total_peserta: number;
  kompeten_count: number;
  sangat_kompeten_count: number;
  kompeten_pct: number;
  mitra_penguji: string[];
}

export interface PublicJurusanTefaItem {
  id: string;
  nama_proyek: string;
  deskripsi: string | null;
  status_proyek: string;
  mitra_nama: string | null;
}

export interface PublicJurusanEskulItem {
  id: string;
  nama: string;
  slug: string;
  total_anggota: number;
}

export interface PublicJurusanAlumniItem {
  id: string;
  nama: string;
  foto: string | null;
  kelas_terakhir: string | null;
  tahun_lulus: number | null;
  status_bmw: 'BEKERJA' | 'KULIAH' | 'WIRAUSAHA' | 'MENCARI_KERJA' | 'ALUMNI';
  status_label: string;
  instansi: string | null;
  posisi_atau_prodi: string | null;
}

export interface PublicJurusanAlumniSection {
  total_alumni: number;
  total_tracer: number;
  bekerja_count: number;
  kuliah_count: number;
  wirausaha_count: number;
  mencari_kerja_count: number;
  bekerja_pct: number;
  kuliah_pct: number;
  wirausaha_pct: number;
  serapan_total_pct: number;
  tahun_lulus_options: number[];
  items: PublicJurusanAlumniItem[];
}

export interface PublicJurusanDetail {
  jurusan: {
    id: string;
    nama: string;
    kode: string | null;
    singkatan: string | null;
    warna: string | null;
    logo_url: string | null;
    brochure_url: string | null;
    durasi_jurusan: string | null;
    program_keahlian: string | null;
  };
  summary: {
    total_rombel: number;
    total_siswa: number;
    siswa_laki: number;
    siswa_perempuan: number;
    total_guru: number;
    total_fasilitas: number;
    total_alumni: number;
  };
  pengelola: Array<{
    nama: string;
    jabatan: string;
    kode_jabatan: string;
    foto: string | null;
  }>;
  guru_produktif: Array<{
    id: string;
    nama: string;
    foto: string | null;
    mapel: string[];
  }>;
  mapel_produktif: Array<{
    nama: string;
    kode: string | null;
    kelompok?: string | null;
  }>;
  struktur_kurikulum: PublicJurusanKurikulumItem[];
  rombel_list: PublicJurusanRombel[];
  fasilitas: Array<{
    id: string;
    nama: string;
    deskripsi: string | null;
    total_aset: number;
    sample_assets: string[];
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
  alumni: PublicJurusanAlumniSection;
  dudi_pkl: {
    total_mitra: number;
    total_siswa_pkl_aktif: number;
    total_siswa_pkl_selesai: number;
    mitra_list: PublicJurusanDudiItem[];
  };
  prestasi: PublicJurusanPrestasiItem[];
  ukk: PublicJurusanUkkSummary;
  tefa: {
    whatsapp: string | null;
    projects: PublicJurusanTefaItem[];
  };
  eskul_binaan: PublicJurusanEskulItem[];
}

export class PublicPortalJurusanService {
  public async getJurusanDetail(tenantId: string, jurusanKey: string): Promise<PublicJurusanDetail | null> {
    let decoded = String(jurusanKey || '');
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // Abaikan URI malformed agar tidak memicu URIError 500
    }
    const cleanKey = decoded.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (!cleanKey || cleanKey.length > 120) return null;

    const cacheKey = `public-portal:${tenantId}:jurusan:v4:${cleanKey.toLowerCase()}`;
    return cacheService.getOrSet(cacheKey, async () => {
      // 1. Cari jurusan berdasarkan ID, kode, singkatan, atau nama
      const allJurusan: any[] = await prisma.jurusan.findMany({
        where: { tenant_id: tenantId },
        include: { ProgramKeahlian: { select: { nama: true } } },
      });

      const lower = cleanKey.toLowerCase();
      const target = allJurusan.find(
        (j) =>
          j.id === cleanKey ||
          (j.kode && j.kode.toLowerCase() === lower) ||
          (j.singkatan && j.singkatan.toLowerCase() === lower) ||
          (j.nama && j.nama.toLowerCase() === lower)
      );

      if (!target) return null;

      // 2. Ambil seluruh data paralel milik jurusan ini (Zero N+1)
      const jurusanSiswaFilter = {
        OR: [{ jurusan_id: target.id }, { Kelas: { jurusan_id: target.id } }],
      };

      const [
        kelasRows,
        orgRows,
        guruMapelRows,
        locationRows,
        articleRows,
        alumniSiswaCount,
        alumniSiswaRows,
        tracerRows,
        activeTp,
        mitraRows,
        siswaPklRows,
        prestasiRows,
        ukkRows,
        tefaRows,
        eskulBinaanRows,
        tenantRow,
      ] = await Promise.all([
        prisma.kelas.findMany({
          where: {
            tenant_id: tenantId,
            jurusan_id: target.id,
            is_active: true,
          },
          include: {
            Siswa: {
              where: { status: 'AKTIF' },
              select: {
                id: true,
                nama_siswa: true,
                jenis_kelamin: true,
                foto: true,
              },
              orderBy: { nama_siswa: 'asc' },
            },
            OrganizationalAssignments: {
              where: { is_active: true },
              include: {
                Position: { select: { code: true, name: true } },
                User: {
                  select: {
                    full_name: true,
                    Guru: { select: { nama_guru: true, foto: true } },
                  },
                },
              },
            },
          },
          orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }],
        }) as Promise<any[]>,

        prisma.organizationalAssignment.findMany({
          where: {
            tenant_id: tenantId,
            unit_id: target.id,
            is_active: true,
          },
          include: {
            Position: { select: { code: true, name: true } },
            User: {
              select: {
                full_name: true,
                Guru: { select: { nama_guru: true, foto: true } },
              },
            },
          },
        }) as Promise<any[]>,

        prisma.guruMapel.findMany({
          where: {
            tenant_id: tenantId,
            jurusan_id: target.id,
          },
          include: {
            Guru: { select: { id: true, nama_guru: true, foto: true } },
            Mapel: { select: { nama_mapel: true, kode_mapel: true, kelompok_mapel: true } },
          },
          take: 150,
        }) as Promise<any[]>,

        prisma.sarprasLocation.findMany({
          where: {
            tenant_id: tenantId,
            unit_id: target.id,
            deleted_at: null,
          },
          include: {
            Assets: {
              where: { deleted_at: null },
              select: { nama: true, jumlah: true },
              take: 12,
            },
          },
          orderBy: { nama: 'asc' },
          take: 30,
        }) as Promise<any[]>,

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
              source_division: true,
              cover_image: true,
              excerpt: true,
              published_at: true,
            },
            orderBy: { published_at: 'desc' },
            take: 30,
          })
          .catch(() => []),

        prisma.siswa
          .count({
            where: {
              tenant_id: tenantId,
              status: { in: ['LULUS', 'ALUMNI'] },
              ...jurusanSiswaFilter,
            },
          })
          .catch(() => 0),

        (prisma.siswa.findMany({
          where: {
            tenant_id: tenantId,
            status: { in: ['LULUS', 'ALUMNI'] },
            ...jurusanSiswaFilter,
          },
          select: {
            id: true,
            nama_siswa: true,
            foto: true,
            tanggal_keluar: true,
            Kelas: { select: { nama_kelas: true } },
          },
          orderBy: [{ tanggal_keluar: 'desc' }, { nama_siswa: 'asc' }],
          take: 60,
        }) as Promise<any[]>).catch(() => []),

        (prisma.hubinTracerStudy.findMany({
          where: {
            tenant_id: tenantId,
            deleted_at: null,
            Siswa: jurusanSiswaFilter,
          },
          select: {
            id: true,
            siswa_id: true,
            tahun_lulus: true,
            status_alumni: true,
            perusahaan_nama: true,
            posisi: true,
            universitas_nama: true,
            program_studi: true,
            usaha_nama: true,
            usaha_bidang: true,
            Siswa: {
              select: {
                id: true,
                nama_siswa: true,
                foto: true,
                Kelas: { select: { nama_kelas: true } },
              },
            },
          },
          orderBy: [{ tahun_lulus: 'desc' }, { created_at: 'desc' }],
          take: 150,
        }) as Promise<any[]>).catch(() => []),

        prisma.tahunPelajaran
          .findFirst({
            where: { tenant_id: tenantId, is_active: true },
            select: { id: true },
          })
          .catch(() => null),

        (prisma.mitraIndustri.findMany({
          where: { tenant_id: tenantId, mou_status: 'AKTIF' },
          select: {
            id: true,
            nama: true,
            bidang: true,
            logo_url: true,
            alamat: true,
            kompetensi_keahlian: true,
            kuota_pkl: true,
          },
          orderBy: { nama: 'asc' },
          take: 200,
        }) as Promise<any[]>).catch(() => []),

        (prisma.siswaPkl.findMany({
          where: {
            tenant_id: tenantId,
            Siswa: jurusanSiswaFilter,
          },
          select: {
            id: true,
            mitra_id: true,
            status: true,
            Mitra: {
              select: {
                id: true,
                nama: true,
                bidang: true,
                logo_url: true,
                alamat: true,
                kuota_pkl: true,
              },
            },
          },
          take: 500,
        }) as Promise<any[]>).catch(() => []),

        (prisma.prestasiSiswa.findMany({
          where: {
            tenant_id: tenantId,
            Siswa: jurusanSiswaFilter,
          },
          select: {
            id: true,
            nama_prestasi: true,
            tanggal: true,
            keterangan: true,
            foto_url: true,
            Siswa: { select: { nama_siswa: true } },
            Kelas: { select: { nama_kelas: true } },
            Jenis: { select: { nama_prestasi: true, kategori: true } },
          },
          orderBy: { tanggal: 'desc' },
          take: 12,
        }) as Promise<any[]>).catch(() => []),

        (prisma.sertifikatUkk.findMany({
          where: {
            tenant_id: tenantId,
            Siswa: jurusanSiswaFilter,
          },
          select: {
            predikat: true,
            asesor_eksternal: true,
            MitraIndustri: { select: { nama: true } },
          },
          take: 500,
        }) as Promise<any[]>).catch(() => []),

        (prisma.hubinTefaOrder.findMany({
          where: { tenant_id: tenantId, deleted_at: null },
          select: {
            id: true,
            nama_proyek: true,
            deskripsi: true,
            status_proyek: true,
            Mitra: { select: { nama: true, kompetensi_keahlian: true } },
          },
          orderBy: { created_at: 'desc' },
          take: 40,
        }) as Promise<any[]>).catch(() => []),

        (prisma.jenisKegiatanMaster.findMany({
          where: {
            tenant_id: tenantId,
            jurusan_id: target.id,
            aktif: true,
          },
          select: {
            id: true,
            nama: true,
            _count: { select: { AnggotaKegiatanEskul: true } },
          },
          orderBy: { nama: 'asc' },
          take: 20,
        }) as Promise<any[]>).catch(() => []),

        (prisma.tenant.findUnique({
          where: { id: tenantId },
          select: {
            config: { where: { key: 'web_tefa_whatsapp' }, select: { value: true } },
            sekolah: { select: { telepon: true }, take: 1 },
          },
        }) as Promise<any>).catch(() => null),
      ]);

      // Ambil Struktur Kurikulum resmi (JP per tingkat X/XI/XII) untuk jurusan ini
      const strukturRows: any[] = activeTp
        ? await (prisma.strukturKurikulum.findMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: activeTp.id,
              is_active: true,
              OR: [{ jurusan_id: target.id }, { jurusan_id: null }],
            },
            include: {
              Mapel: { select: { nama_mapel: true, kode_mapel: true, kelompok_mapel: true } },
            },
            orderBy: [{ urutan: 'asc' }, { tingkat: 'asc' }],
            take: 300,
          }) as Promise<any[]>).catch(() => [])
        : [];

      // Format Rombel & Siswa (Privacy-safe: hanya Nama, Gender, Foto)
      let totalSiswa = 0;
      let siswaLaki = 0;
      let siswaPerempuan = 0;

      const rombelList: PublicJurusanRombel[] = kelasRows.map((k) => {
        const walasAssign = (k.OrganizationalAssignments || []).find((a: any) =>
          String(a.Position?.code || '').toUpperCase().includes('WALI')
        );
        const walasName = walasAssign?.User?.Guru?.nama_guru || walasAssign?.User?.full_name || null;
        const walasFoto = walasAssign?.User?.Guru?.foto || null;

        const students: PublicJurusanStudentSeat[] = (k.Siswa || []).map((s: any) => {
          const jk = String(s.jenis_kelamin || '').trim().toUpperCase();
          if (jk === 'L' || jk.startsWith('LAKI')) siswaLaki++;
          else if (jk === 'P' || jk.startsWith('PEREMPUAN')) siswaPerempuan++;
          totalSiswa++;
          return {
            id: s.id,
            nama: s.nama_siswa,
            jenis_kelamin: s.jenis_kelamin || null,
            foto: s.foto || null,
          };
        });

        const laki = students.filter((s) => {
          const jk = String(s.jenis_kelamin || '').trim().toUpperCase();
          return jk === 'L' || jk.startsWith('LAKI');
        }).length;
        const perempuan = students.length - laki;

        return {
          id: k.id,
          nama_kelas: k.nama_kelas,
          tingkat: Number(k.tingkat || 10),
          wali_kelas: walasName ? { nama: walasName, foto: walasFoto } : null,
          total_siswa: students.length,
          laki,
          perempuan,
          students,
        };
      });

      // Format Pengelola Jurusan (Kaprog, Kabeng, Toolman)
      const pengelolaMap = new Map<string, { nama: string; jabatan: string; kode_jabatan: string; foto: string | null }>();
      for (const a of orgRows) {
        const nama = a.User?.Guru?.nama_guru || a.User?.full_name;
        if (!nama) continue;
        const kode = String(a.Position?.code || 'PENGELOLA');
        const key = `${nama}::${kode}`;
        if (!pengelolaMap.has(key)) {
          pengelolaMap.set(key, {
            nama,
            jabatan: a.Position?.name || kode,
            kode_jabatan: kode,
            foto: a.User?.Guru?.foto || null,
          });
        }
      }

      // Format Guru Produktif & Mapel Produktif
      const guruMap = new Map<string, { id: string; nama: string; foto: string | null; mapelSet: Set<string> }>();
      const mapelMap = new Map<string, { nama: string; kode: string | null; kelompok: string | null }>();
      for (const gm of guruMapelRows) {
        const mNama = gm.Mapel?.nama_mapel;
        if (mNama && !mapelMap.has(mNama)) {
          mapelMap.set(mNama, {
            nama: mNama,
            kode: gm.Mapel?.kode_mapel || null,
            kelompok: gm.Mapel?.kelompok_mapel || null,
          });
        }
        if (gm.Guru?.id && gm.Guru?.nama_guru) {
          const existing = guruMap.get(gm.Guru.id);
          if (existing) {
            if (mNama) existing.mapelSet.add(mNama);
          } else {
            const set = new Set<string>();
            if (mNama) set.add(mNama);
            guruMap.set(gm.Guru.id, {
              id: gm.Guru.id,
              nama: gm.Guru.nama_guru,
              foto: gm.Guru.foto || null,
              mapelSet: set,
            });
          }
        }
      }

      const guruProduktif = Array.from(guruMap.values())
        .map((g) => ({
          id: g.id,
          nama: g.nama,
          foto: g.foto,
          mapel: Array.from(g.mapelSet),
        }))
        .sort((a, b) => a.nama.localeCompare(b.nama));

      // Format Struktur Kurikulum (agregasi JP per tingkat X / XI / XII)
      const kurikulumMap = new Map<string, PublicJurusanKurikulumItem>();
      const normalizeKelompok = (raw?: string | null): string => {
        const s = String(raw || '').trim().toUpperCase();
        if (s.includes('KEJURUAN') || s.includes('PRODUKTIF') || s.includes('VOKASI') || s === 'B') {
          return 'Kelompok Mata Pelajaran Kejuruan';
        }
        if (s.includes('PILIHAN') || s.includes('MUATAN') || s.includes('MULOK') || s === 'C') {
          return 'Mata Pelajaran Pilihan & Muatan Lokal';
        }
        return 'Kelompok Mata Pelajaran Umum';
      };

      for (const row of strukturRows) {
        const mNama = row.Mapel?.nama_mapel;
        if (!mNama) continue;
        const key = mNama.toLowerCase();
        const existing = kurikulumMap.get(key) || {
          nama: mNama,
          kode: row.Mapel?.kode_mapel || null,
          kelompok: normalizeKelompok(row.kelompok || row.Mapel?.kelompok_mapel),
          jp_x: 0,
          jp_xi: 0,
          jp_xii: 0,
          urutan: Number(row.urutan ?? 100),
        };
        const t = Number(row.tingkat);
        const jp = Number(row.jp_per_minggu || 0);
        // Prioritaskan entri spesifik jurusan_id jika ada duplikat dengan jurusan_id null
        if (t === 10 && (row.jurusan_id === target.id || existing.jp_x === 0)) existing.jp_x = jp;
        if (t === 11 && (row.jurusan_id === target.id || existing.jp_xi === 0)) existing.jp_xi = jp;
        if (t === 12 && (row.jurusan_id === target.id || existing.jp_xii === 0)) existing.jp_xii = jp;
        if (row.jurusan_id === target.id && row.kelompok) {
          existing.kelompok = normalizeKelompok(row.kelompok);
        }
        kurikulumMap.set(key, existing);
      }

      const strukturKurikulum = Array.from(kurikulumMap.values()).sort(
        (a, b) => a.urutan - b.urutan || a.nama.localeCompare(b.nama)
      );

      // Format Fasilitas Lab/Bengkel (prioritaskan Lab/Bengkel/Workshop di atas Ruang Kelas biasa)
      const fasilitas = locationRows
        .map((loc) => {
          const assets: any[] = loc.Assets || [];
          const totalAset = assets.reduce((acc, a) => acc + Math.max(1, Number(a.jumlah || 1)), 0);
          return {
            id: loc.id,
            nama: loc.nama,
            deskripsi: loc.deskripsi || null,
            total_aset: totalAset,
            sample_assets: assets.slice(0, 6).map((a) => a.nama),
          };
        })
        .sort((a, b) => {
          const isPractice = (name: string) => /lab|bengkel|workshop|praktik|studio|dapur|kitchen|hotel|kantor/i.test(name);
          const pa = isPractice(a.nama) ? 0 : 1;
          const pb = isPractice(b.nama) ? 0 : 1;
          if (pa !== pb) return pa - pb;
          if (b.total_aset !== a.total_aset) return b.total_aset - a.total_aset;
          return a.nama.localeCompare(b.nama);
        });

      // Filter Berita yang relevan dengan Jurusan (kode/singkatan/nama)
      const tokens = [target.kode, target.singkatan, target.nama]
        .filter(Boolean)
        .map((t: string) => t.toLowerCase());
      const relatedArticles = (articleRows || [])
        .filter((art: any) => {
          const hay = `${art.title || ''} ${art.excerpt || ''} ${art.source_division || ''}`.toLowerCase();
          return tokens.some((tok) => tok.length >= 2 && hay.includes(tok));
        })
        .slice(0, 6)
        .map((art: any) => ({
          id: art.id,
          slug: art.slug,
          title: art.title,
          category: art.category,
          cover_image: art.cover_image || null,
          excerpt: art.excerpt || null,
          published_at: art.published_at instanceof Date ? art.published_at.toISOString() : String(art.published_at || ''),
        }));

      // Format Alumni & Tracer Study BMW per Jurusan (Privacy-safe: tanpa gaji, HP, NIK, alamat)
      let bekerjaCount = 0;
      let kuliahCount = 0;
      let wirausahaCount = 0;
      let mencariKerjaCount = 0;

      const tahunSet = new Set<number>();
      const seenSiswaIds = new Set<string>();
      const alumniItems: PublicJurusanAlumniItem[] = [];

      for (const tr of tracerRows) {
        const st = String(tr.status_alumni || '').trim().toUpperCase();
        let statusBmw: PublicJurusanAlumniItem['status_bmw'] = 'ALUMNI';
        let statusLabel = 'Alumni';
        if (st.includes('KERJA') && !st.includes('MENCARI')) {
          bekerjaCount++;
          statusBmw = 'BEKERJA';
          statusLabel = 'Bekerja';
        } else if (st.includes('KULIAH') || st.includes('STUDI') || st.includes('MELANJUTKAN')) {
          kuliahCount++;
          statusBmw = 'KULIAH';
          statusLabel = 'Melanjutkan Kuliah';
        } else if (st.includes('USAHA') || st.includes('WIRAUSAHA')) {
          wirausahaCount++;
          statusBmw = 'WIRAUSAHA';
          statusLabel = 'Wirausaha';
        } else {
          mencariKerjaCount++;
          statusBmw = 'MENCARI_KERJA';
          statusLabel = 'Mencari Kerja';
        }

        const tahun = Number(tr.tahun_lulus) || null;
        if (tahun && tahun >= 1990 && tahun <= 2100) tahunSet.add(tahun);

        if (tr.siswa_id) seenSiswaIds.add(tr.siswa_id);

        if (alumniItems.length < 80) {
          alumniItems.push({
            id: tr.id,
            nama: tr.Siswa?.nama_siswa || 'Alumni',
            foto: tr.Siswa?.foto || null,
            kelas_terakhir: tr.Siswa?.Kelas?.nama_kelas || null,
            tahun_lulus: tahun,
            status_bmw: statusBmw,
            status_label: statusLabel,
            instansi: tr.perusahaan_nama || tr.universitas_nama || tr.usaha_nama || null,
            posisi_atau_prodi: tr.posisi || tr.program_studi || tr.usaha_bidang || null,
          });
        }
      }

      // Lengkapi dengan lulusan dari tabel Siswa yang belum tercatat di tracer (maks total 80 item)
      for (const s of alumniSiswaRows) {
        if (seenSiswaIds.has(s.id)) continue;
        const tahun = s.tanggal_keluar ? new Date(s.tanggal_keluar).getFullYear() : null;
        if (tahun && tahun >= 1990 && tahun <= 2100) tahunSet.add(tahun);
        if (alumniItems.length < 80) {
          alumniItems.push({
            id: s.id,
            nama: s.nama_siswa,
            foto: s.foto || null,
            kelas_terakhir: s.Kelas?.nama_kelas || null,
            tahun_lulus: tahun,
            status_bmw: 'ALUMNI',
            status_label: 'Lulusan',
            instansi: null,
            posisi_atau_prodi: null,
          });
        }
      }

      const totalTracer = tracerRows.length;
      const totalAlumni = Math.max(alumniSiswaCount, totalTracer);
      const bekerjaPct = totalTracer > 0 ? Math.round((bekerjaCount / totalTracer) * 100) : 0;
      const kuliahPct = totalTracer > 0 ? Math.round((kuliahCount / totalTracer) * 100) : 0;
      const wirausahaPct = totalTracer > 0 ? Math.round((wirausahaCount / totalTracer) * 100) : 0;
      const serapanTotalPct = totalTracer > 0 ? Math.min(100, bekerjaPct + kuliahPct + wirausahaPct) : 0;

      // 3. Mitra Industri (DUDI) & Sebaran PKL Jurusan
      const dudiMap = new Map<string, PublicJurusanDudiItem>();
      let totalPklAktif = 0;
      let totalPklSelesai = 0;

      for (const pkl of siswaPklRows) {
        const st = String(pkl.status || '').toUpperCase();
        if (st === 'BATAL') continue;
        const isAktif = st === 'AKTIF';
        if (isAktif) totalPklAktif++;
        else totalPklSelesai++;

        const m = pkl.Mitra;
        if (!m?.id) continue;
        const existing = dudiMap.get(m.id) || {
          id: m.id,
          nama: m.nama,
          bidang: m.bidang || null,
          logo_url: m.logo_url || null,
          alamat: m.alamat || null,
          siswa_aktif: 0,
          siswa_selesai: 0,
          kuota_pkl: Number(m.kuota_pkl || 0),
        };
        if (isAktif) existing.siswa_aktif++;
        else existing.siswa_selesai++;
        dudiMap.set(m.id, existing);
      }

      // Lengkapi dengan MitraIndustri MoU aktif yang kompetensi_keahlian-nya cocok dengan jurusan ini
      for (const m of mitraRows) {
        if (dudiMap.has(m.id)) continue;
        const kk = String(m.kompetensi_keahlian || '').toLowerCase();
        if (!kk) continue;
        if (tokens.some((tok) => tok.length >= 2 && kk.includes(tok))) {
          dudiMap.set(m.id, {
            id: m.id,
            nama: m.nama,
            bidang: m.bidang || null,
            logo_url: m.logo_url || null,
            alamat: m.alamat || null,
            siswa_aktif: 0,
            siswa_selesai: 0,
            kuota_pkl: Number(m.kuota_pkl || 0),
          });
        }
      }

      const dudiList = Array.from(dudiMap.values())
        .sort((a, b) => (b.siswa_aktif + b.siswa_selesai) - (a.siswa_aktif + a.siswa_selesai) || a.nama.localeCompare(b.nama))
        .slice(0, 24);

      // 4. Prestasi Siswa Jurusan
      const prestasiList: PublicJurusanPrestasiItem[] = prestasiRows.map((p: any) => ({
        id: p.id,
        nama_prestasi: p.nama_prestasi || p.Jenis?.nama_prestasi || 'Prestasi Siswa',
        kategori: p.Jenis?.kategori || 'PRESTASI',
        tanggal: p.tanggal ? new Date(p.tanggal).toISOString().split('T')[0] : '',
        nama_siswa: p.Siswa?.nama_siswa || 'Siswa',
        nama_kelas: p.Kelas?.nama_kelas || null,
        keterangan: p.keterangan || null,
        foto_url: p.foto_url || null,
      }));

      // 5. Sertifikasi Kompetensi & Ringkasan UKK (Privacy-safe agregat)
      let ukkKompeten = 0;
      let ukkSangatKompeten = 0;
      const pengujiSet = new Set<string>();
      for (const u of ukkRows) {
        const pred = String(u.predikat || '').toUpperCase();
        if (pred.includes('SANGAT')) {
          ukkSangatKompeten++;
          ukkKompeten++;
        } else if (pred.includes('KOMPETEN') && !pred.includes('BELUM') && !pred.includes('TIDAK')) {
          ukkKompeten++;
        }
        const penguji = u.MitraIndustri?.nama || u.asesor_eksternal;
        if (penguji && String(penguji).trim()) pengujiSet.add(String(penguji).trim());
      }
      const ukkTotal = ukkRows.length;
      const ukkSummary: PublicJurusanUkkSummary = {
        total_peserta: ukkTotal,
        kompeten_count: ukkKompeten,
        sangat_kompeten_count: ukkSangatKompeten,
        kompeten_pct: ukkTotal > 0 ? Math.round((ukkKompeten / ukkTotal) * 100) : 0,
        mitra_penguji: Array.from(pengujiSet).slice(0, 8),
      };

      // 6. Proyek Teaching Factory (TEFA) yang relevan dengan jurusan
      const tefaWhatsapp: string | null =
        tenantRow?.config?.[0]?.value || tenantRow?.sekolah?.[0]?.telepon || null;
      const tefaProjects: PublicJurusanTefaItem[] = tefaRows
        .filter((t: any) => {
          const hay = `${t.nama_proyek || ''} ${t.deskripsi || ''} ${t.Mitra?.kompetensi_keahlian || ''} ${t.Mitra?.nama || ''}`.toLowerCase();
          return tokens.some((tok) => tok.length >= 2 && hay.includes(tok));
        })
        .slice(0, 6)
        .map((t: any) => ({
          id: t.id,
          nama_proyek: t.nama_proyek,
          deskripsi: t.deskripsi || null,
          status_proyek: t.status_proyek,
          mitra_nama: t.Mitra?.nama || null,
        }));

      // 7. Ekstrakurikuler Binaan Jurusan
      const slugify = (text: string) =>
        text
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
      const eskulBinaan: PublicJurusanEskulItem[] = eskulBinaanRows.map((e: any) => ({
        id: e.id,
        nama: e.nama,
        slug: slugify(e.nama),
        total_anggota: Number(e._count?.AnggotaKegiatanEskul || 0),
      }));

      return {
        jurusan: {
          id: target.id,
          nama: target.nama,
          kode: target.kode || null,
          singkatan: target.singkatan || null,
          warna: target.warna || null,
          logo_url: target.logo_url || null,
          brochure_url: target.brochure_url || null,
          durasi_jurusan: target.durasi_jurusan || null,
          program_keahlian: target.ProgramKeahlian?.nama || null,
        },
        summary: {
          total_rombel: rombelList.length,
          total_siswa: totalSiswa,
          siswa_laki: siswaLaki,
          siswa_perempuan: siswaPerempuan,
          total_guru: guruProduktif.length,
          total_fasilitas: fasilitas.length,
          total_alumni: totalAlumni,
        },
        pengelola: Array.from(pengelolaMap.values()),
        guru_produktif: guruProduktif,
        mapel_produktif: Array.from(mapelMap.values()),
        struktur_kurikulum: strukturKurikulum,
        rombel_list: rombelList,
        fasilitas,
        articles: relatedArticles,
        alumni: {
          total_alumni: totalAlumni,
          total_tracer: totalTracer,
          bekerja_count: bekerjaCount,
          kuliah_count: kuliahCount,
          wirausaha_count: wirausahaCount,
          mencari_kerja_count: mencariKerjaCount,
          bekerja_pct: bekerjaPct,
          kuliah_pct: kuliahPct,
          wirausaha_pct: wirausahaPct,
          serapan_total_pct: serapanTotalPct,
          tahun_lulus_options: Array.from(tahunSet).sort((a, b) => b - a),
          items: alumniItems,
        },
        dudi_pkl: {
          total_mitra: dudiMap.size,
          total_siswa_pkl_aktif: totalPklAktif,
          total_siswa_pkl_selesai: totalPklSelesai,
          mitra_list: dudiList,
        },
        prestasi: prestasiList,
        ukk: ukkSummary,
        tefa: {
          whatsapp: tefaWhatsapp,
          projects: tefaProjects,
        },
        eskul_binaan: eskulBinaan,
      };
    }, 180);
  }
}

export const publicPortalJurusanService = new PublicPortalJurusanService();
