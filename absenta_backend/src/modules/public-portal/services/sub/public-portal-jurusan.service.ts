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
  }>;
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
}

export class PublicPortalJurusanService {
  public async getJurusanDetail(tenantId: string, jurusanKey: string): Promise<PublicJurusanDetail | null> {
    const cleanKey = decodeURIComponent(String(jurusanKey || '')).trim();
    if (!cleanKey) return null;

    const cacheKey = `public-portal:${tenantId}:jurusan:${cleanKey.toLowerCase()}`;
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

      // 2. Ambil seluruh data paralel milik jurusan ini
      const [kelasRows, orgRows, guruMapelRows, locationRows, articleRows] = await Promise.all([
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
            Mapel: { select: { nama_mapel: true, kode_mapel: true } },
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
      ]);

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
      const mapelMap = new Map<string, { nama: string; kode: string | null }>();
      for (const gm of guruMapelRows) {
        const mNama = gm.Mapel?.nama_mapel;
        if (mNama && !mapelMap.has(mNama)) {
          mapelMap.set(mNama, { nama: mNama, kode: gm.Mapel?.kode_mapel || null });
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

      // Format Fasilitas Lab/Bengkel
      const fasilitas = locationRows.map((loc) => {
        const assets: any[] = loc.Assets || [];
        const totalAset = assets.reduce((acc, a) => acc + Math.max(1, Number(a.jumlah || 1)), 0);
        return {
          id: loc.id,
          nama: loc.nama,
          deskripsi: loc.deskripsi || null,
          total_aset: totalAset,
          sample_assets: assets.slice(0, 6).map((a) => a.nama),
        };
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
        },
        pengelola: Array.from(pengelolaMap.values()),
        guru_produktif: guruProduktif,
        mapel_produktif: Array.from(mapelMap.values()),
        rombel_list: rombelList,
        fasilitas,
        articles: relatedArticles,
      };
    }, 180);
  }
}

export const publicPortalJurusanService = new PublicPortalJurusanService();
