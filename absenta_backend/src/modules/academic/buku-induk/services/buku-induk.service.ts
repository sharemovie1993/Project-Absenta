import { prisma } from '@/utils/prisma';

interface ListFilterParams {
  tahun_pelajaran_id?: string;
  kelas_id?: string;
  jurusan_id?: string;
  tingkat?: string;
  angkatan?: string;
  search?: string;
  status?: string;
  gender?: string;
  huruf?: string;
  page?: number;
  limit?: number;
}

interface OrgScopeLike {
  tenant_wide?: boolean;
  is_siswa?: boolean;
  is_unit_restricted?: boolean;
  unit_ids?: string[];
  kelas_ids?: string[];
  user_id?: string;
}

const computePredikatFromScore = (score: number, kkm = 75): string => {
  if (!Number.isFinite(score) || score <= 0) return '-';
  const interval = Math.max(1, (100 - kkm) / 3);
  if (score >= 100 - interval) return 'A';
  if (score >= 100 - 2 * interval) return 'B';
  if (score >= kkm) return 'C';
  return 'D';
};

const getSemesterOrderRank = (namaSemester?: string | null): number => {
  const s = (namaSemester || '').toLowerCase();
  if (s.includes('ganjil') || /\b1\b/.test(s)) return 1;
  if (s.includes('genap') || /\b2\b/.test(s)) return 2;
  return 3;
};

const dedupeById = <T extends { id?: string }>(items: T[]): T[] => {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item) continue;
    if (item.id) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
    }
    out.push(item);
  }
  return out;
};

export class BukuIndukService {
  /**
   * Shared filter builder for Buku Induk & Buku Klapper (SSOT: search, huruf, status, gender, angkatan, TP, kelas, jurusan, tingkat, org scope)
   */
  private buildListWhere(tenantId: string, params: ListFilterParams, org?: OrgScopeLike) {
    const {
      tahun_pelajaran_id,
      kelas_id,
      jurusan_id,
      tingkat,
      angkatan,
      search,
      status,
      gender,
      huruf,
    } = params;

    const andConditions: any[] = [];
    const where: any = {
      tenant_id: tenantId,
    };

    if (search) {
      andConditions.push({
        OR: [
          { nama_siswa: { contains: search, mode: 'insensitive' } },
          { nis: { contains: search, mode: 'insensitive' } },
          { nisn: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    if (huruf) {
      andConditions.push({
        nama_siswa: { startsWith: huruf, mode: 'insensitive' },
      });
    }

    if (status) {
      if (status === 'PINDAH' || status === 'MUTASI') {
        where.status = { in: ['PINDAH', 'MUTASI'] };
      } else if (status === 'TIDAK_AKTIF') {
        where.status = { in: ['TIDAK_AKTIF', 'NONAKTIF'] };
      } else {
        where.status = status;
      }
    }

    if (gender) {
      const gPrefix = gender.toUpperCase().startsWith('L') ? 'L' : 'P';
      where.jenis_kelamin = { startsWith: gPrefix, mode: 'insensitive' };
    }

    if (angkatan) {
      const startOfYear = new Date(`${angkatan}-01-01T00:00:00.000Z`);
      const endOfYear = new Date(`${angkatan}-12-31T23:59:59.999Z`);
      andConditions.push({
        OR: [
          { tanggal_masuk: { gte: startOfYear, lte: endOfYear } },
          { nis: { startsWith: angkatan } },
        ],
      });
    }

    if (tahun_pelajaran_id || kelas_id) {
      const directFilter: any = {};
      if (tahun_pelajaran_id) directFilter.tahun_pelajaran_id = tahun_pelajaran_id;
      if (kelas_id) directFilter.kelas_id = kelas_id;

      const saFilter: any = {};
      if (tahun_pelajaran_id) saFilter.tahun_pelajaran_id = tahun_pelajaran_id;
      if (kelas_id) saFilter.kelas_id = kelas_id;

      andConditions.push({
        OR: [
          directFilter,
          { SiswaAkademik: { some: saFilter } },
        ],
      });
    }

    if (jurusan_id) {
      andConditions.push({
        OR: [
          { jurusan_id },
          { Kelas: { jurusan_id } },
          { SiswaAkademik: { some: { kelas: { jurusan_id } } } },
        ],
      });
    }

    if (tingkat) {
      const tingkatNum = parseInt(tingkat, 10);
      if (Number.isFinite(tingkatNum)) {
        andConditions.push({
          OR: [
            { Kelas: { tingkat: tingkatNum } },
            { SiswaAkademik: { some: { kelas: { tingkat: tingkatNum } } } },
          ],
        });
      }
    }

    // Organizational Scope Isolation (Kaprog / Walas / Siswa)
    if (org && org.tenant_wide !== true) {
      if (org.is_siswa && org.user_id) {
        where.user_id = org.user_id;
      } else {
        const unitIds = Array.isArray(org.unit_ids) ? org.unit_ids.filter(Boolean) : [];
        const kelasIds = Array.isArray(org.kelas_ids) ? org.kelas_ids.filter(Boolean) : [];
        const scopeOr: any[] = [];

        if (org.is_unit_restricted && unitIds.length > 0) {
          scopeOr.push({ jurusan_id: { in: unitIds } });
          scopeOr.push({ Kelas: { jurusan_id: { in: unitIds } } });
          scopeOr.push({ SiswaAkademik: { some: { kelas: { jurusan_id: { in: unitIds } } } } });
        }
        if (kelasIds.length > 0) {
          scopeOr.push({ kelas_id: { in: kelasIds } });
          scopeOr.push({ SiswaAkademik: { some: { kelas_id: { in: kelasIds } } } });
        }

        if (scopeOr.length > 0) {
          andConditions.push({ OR: scopeOr });
        } else {
          // Tidak punya akses kelas/unit apa pun
          where.id = '__no_access__';
        }
      }
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    return where;
  }

  /**
   * Get paginated list of siswa for Buku Induk
   */
  async getBukuIndukList(
    tenantId: string,
    params: ListFilterParams,
    org?: OrgScopeLike
  ) {
    const page = params.page || 1;
    const limit = params.limit || 20;
    const skip = (page - 1) * limit;

    const where = this.buildListWhere(tenantId, params, org);

    const [rawData, total] = await Promise.all([
      prisma.siswa.findMany({
        where,
        skip,
        take: limit,
        orderBy: { nama_siswa: 'asc' },
        select: {
          id: true,
          nis: true,
          nama_siswa: true,
          nisn: true,
          status: true,
          jenis_kelamin: true,
          tanggal_masuk: true,
          foto: true,
          Kelas: {
            select: {
              id: true,
              nama_kelas: true,
              tingkat: true,
              jurusan_id: true,
              Jurusan: {
                select: {
                  id: true,
                  nama: true,
                  kode: true,
                  singkatan: true,
                },
              },
            },
          },
          TahunPelajaran: {
            select: {
              id: true,
              tahun: true,
            },
          },
          Semester: {
            select: {
              id: true,
              nama_semester: true,
            },
          },
        },
      }),
      prisma.siswa.count({ where }),
    ]);

    const data = rawData.map((s) => ({
      ...s,
      gender: s.jenis_kelamin,
      foto_url: s.foto || null,
    }));

    return {
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get full 360° profile of a siswa for Buku Induk Detail & Cetak
   */
  async getBukuIndukDetail(tenantId: string, siswaId: string, org?: OrgScopeLike) {
    const where: any = {
      id: siswaId,
      tenant_id: tenantId,
    };

    if (org && org.tenant_wide !== true) {
      if (org.is_siswa && org.user_id) {
        where.user_id = org.user_id;
      } else {
        const unitIds = Array.isArray(org.unit_ids) ? org.unit_ids.filter(Boolean) : [];
        const kelasIds = Array.isArray(org.kelas_ids) ? org.kelas_ids.filter(Boolean) : [];
        const scopeOr: any[] = [];
        if (org.is_unit_restricted && unitIds.length > 0) {
          scopeOr.push({ jurusan_id: { in: unitIds } });
          scopeOr.push({ Kelas: { jurusan_id: { in: unitIds } } });
          scopeOr.push({ SiswaAkademik: { some: { kelas: { jurusan_id: { in: unitIds } } } } });
        }
        if (kelasIds.length > 0) {
          scopeOr.push({ kelas_id: { in: kelasIds } });
          scopeOr.push({ SiswaAkademik: { some: { kelas_id: { in: kelasIds } } } });
        }
        if (scopeOr.length > 0) {
          where.AND = [{ OR: scopeOr }];
        } else {
          return null;
        }
      }
    }

    const [siswa, kkmpRows] = await Promise.all([
      prisma.siswa.findFirst({
        where,
        include: {
          Kelas: {
            select: {
              id: true,
              nama_kelas: true,
              tingkat: true,
              jurusan_id: true,
              Jurusan: {
                select: {
                  id: true,
                  nama: true,
                  kode: true,
                  singkatan: true,
                  ProgramKeahlian: {
                    select: {
                      id: true,
                      nama: true,
                      kode: true,
                      singkatan: true,
                    },
                  },
                },
              },
            },
          },
          TahunPelajaran: {
            select: { id: true, tahun: true },
          },
          Semester: {
            select: { id: true, nama_semester: true },
          },
          OrangTuaSiswa: {
            include: {
              OrangTua: true,
            },
          },
          SiswaDocument: true,
          HubinTracerStudy: true,
          PrestasiSiswa: {
            include: {
              Jenis: true,
            },
            orderBy: { tanggal: 'desc' },
          },
          SiswaPkl: {
            where: { status: { not: 'BATAL' } },
            include: {
              Mitra: {
                select: {
                  id: true,
                  nama: true,
                  bidang: true,
                  alamat: true,
                },
              },
            },
            orderBy: { tanggal_mulai: 'desc' },
          },
          SertifikatUkk: {
            include: {
              MitraIndustri: {
                select: { id: true, nama: true },
              },
            },
            orderBy: { tanggal_terbit: 'desc' },
          },
          KelulusanSiswa: {
            orderBy: { tanggal_lulus: 'desc' },
          },
          SiswaAkademik: {
            include: {
              tahunPelajaran: {
                select: { id: true, tahun: true },
              },
              semester: {
                select: { id: true, nama_semester: true },
              },
              kelas: {
                select: {
                  id: true,
                  nama_kelas: true,
                  tingkat: true,
                  jurusan_id: true,
                  Jurusan: {
                    select: {
                      id: true,
                      nama: true,
                      kode: true,
                      singkatan: true,
                      ProgramKeahlian: {
                        select: {
                          id: true,
                          nama: true,
                          kode: true,
                          singkatan: true,
                        },
                      },
                    },
                  },
                },
              },
              NilaiSiswa: {
                include: {
                  Mapel: {
                    select: {
                      id: true,
                      nama_mapel: true,
                      kode_mapel: true,
                      kelompok_mapel: true,
                    },
                  },
                  JenisNilai: {
                    select: { id: true, nama: true, bobot: true },
                  },
                },
              },
              P5NilaiSiswa: {
                include: {
                  Projek: {
                    select: { id: true, judul: true, deskripsi: true },
                  },
                },
              },
              NilaiEskul: {
                include: {
                  JenisKegiatanMaster: {
                    select: { id: true, nama: true },
                  },
                },
              },
              AbsenSiswa: {
                select: { id: true, status: true },
              },
              PrestasiSiswa: {
                include: { Jenis: true },
              },
              KelulusanSiswa: true,
              SertifikatUkk: {
                include: {
                  MitraIndustri: { select: { id: true, nama: true } },
                },
              },
              SiswaPkl: {
                where: { status: { not: 'BATAL' } },
                include: {
                  Mitra: {
                    select: { id: true, nama: true, bidang: true },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.kkmp
        .findMany({
          where: { tenant_id: tenantId },
          select: { mapel_id: true, tingkat: true, kkm_nilai: true },
        })
        .catch(() => []),
    ]);

    if (!siswa) {
      return null;
    }

    const kkmMap = new Map<string, number>();
    kkmpRows.forEach((k) => {
      kkmMap.set(`${k.mapel_id}:${k.tingkat}`, k.kkm_nilai);
    });

    // Sort SiswaAkademik kronologis (Tahun Pelajaran ASC -> Semester Ganjil sebelum Genap)
    const sortedAkademik = [...(siswa.SiswaAkademik || [])].sort((a: any, b: any) => {
      const tpA = a?.tahunPelajaran?.tahun || '';
      const tpB = b?.tahunPelajaran?.tahun || '';
      const cmpTp = tpA.localeCompare(tpB);
      if (cmpTp !== 0) return cmpTp;

      const semCmp =
        getSemesterOrderRank(a?.semester?.nama_semester) -
        getSemesterOrderRank(b?.semester?.nama_semester);
      if (semCmp !== 0) return semCmp;

      return new Date(a?.created_at || 0).getTime() - new Date(b?.created_at || 0).getTime();
    });

    const normalizedAkademik = sortedAkademik.map((ak: any) => {
      const tingkat = ak?.kelas?.tingkat ?? siswa.Kelas?.tingkat ?? 10;

      // Agregasi NilaiSiswa per mapel_id agar setiap mapel punya satu nilai akhir & predikat kanonik
      const byMapel = new Map<string, { rows: any[] }>();
      (ak?.NilaiSiswa || []).forEach((n: any) => {
        const key = n.mapel_id || n.id;
        const entry = byMapel.get(key) || { rows: [] };
        entry.rows.push(n);
        byMapel.set(key, entry);
      });

      const normalizedNilai = Array.from(byMapel.values()).map(({ rows }) => {
        const first = rows[0];
        let nilaiAkhir: number | null = null;

        const directFinal = rows.find((r) => r.nilai_rapor_final !== null && r.nilai_rapor_final !== undefined);
        if (directFinal) {
          nilaiAkhir = Math.round(Number(directFinal.nilai_rapor_final));
        } else {
          let totalWeighted = 0;
          let totalBobot = 0;
          rows.forEach((r) => {
            const val = Number(r.nilai_akhir_sumatif ?? r.nilai ?? 0);
            const bobot = Number(r.JenisNilai?.bobot || 1);
            if (val > 0 || r.nilai !== undefined) {
              totalWeighted += val * bobot;
              totalBobot += bobot;
            }
          });
          if (totalBobot > 0) {
            nilaiAkhir = Math.round(totalWeighted / totalBobot);
          }
        }

        const kkm = kkmMap.get(`${first.mapel_id}:${tingkat}`) ?? 75;
        const predikat = nilaiAkhir !== null ? computePredikatFromScore(nilaiAkhir, kkm) : '-';

        return {
          ...first,
          nama_mapel: first.Mapel?.nama_mapel || '-',
          nilai_akhir: nilaiAkhir,
          predikat,
        };
      });

      const normalizedP5 = (ak?.P5NilaiSiswa || []).map((p: any) => ({
        ...p,
        tema_p5: p.Projek?.judul || p.dimensi || '-',
        tema: p.Projek?.judul || p.dimensi || '-',
        predikat: p.kualifikasi || '-',
      }));

      const normalizedEskul = (ak?.NilaiEskul || []).map((e: any) => ({
        ...e,
        nama_eskul: e.JenisKegiatanMaster?.nama || '-',
        TahunPelajaran: ak.tahunPelajaran,
      }));

      const absensiRekap = { sakit: 0, izin: 0, alpa: 0 };
      (ak?.AbsenSiswa || []).forEach((ab: any) => {
        const st = (ab.status || '').toUpperCase();
        if (st === 'SAKIT' || st === 'S') absensiRekap.sakit++;
        else if (st === 'IZIN' || st === 'I') absensiRekap.izin++;
        else if (st === 'ALPA' || st === 'A') absensiRekap.alpa++;
      });

      return {
        ...ak,
        // Dual casing aliases agar komponen frontend legacy & modern konsisten
        TahunPelajaran: ak.tahunPelajaran,
        Semester: ak.semester,
        Kelas: ak.kelas,
        NilaiSiswa: normalizedNilai,
        P5NilaiSiswa: normalizedP5,
        NilaiEskul: normalizedEskul,
        absensi_rekap: absensiRekap,
      };
    });

    const normalizePrestasi = (p: any) => {
      const year = p.tanggal ? new Date(p.tanggal).getFullYear() : '-';
      return {
        ...p,
        nama_kegiatan: p.nama_prestasi || '-',
        tingkat: p.Jenis?.nama || p.keterangan || '-',
        peringkat: p.poin ? `${p.poin} Poin` : (p.keterangan || '-'),
        tahun: year,
      };
    };

    const allPrestasi = dedupeById([
      ...(siswa.PrestasiSiswa || []),
      ...normalizedAkademik.flatMap((ak: any) => ak.PrestasiSiswa || []),
    ]).map(normalizePrestasi);

    const normalizePkl = (pkl: any) => {
      const numericParts = [
        pkl.hard_kompetensi_teknis,
        pkl.hard_sop_k3lh,
        pkl.hard_alur_bisnis,
        pkl.soft_kedisiplinan,
        pkl.soft_kerajinan_inisiatif,
        pkl.soft_kerjasama,
        pkl.soft_kejujuran,
        pkl.soft_tanggung_jawab,
      ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

      const computedAvg =
        numericParts.length > 0
          ? Number((numericParts.reduce((a, b) => a + b, 0) / numericParts.length).toFixed(1))
          : null;
      const nilaiPkl = pkl.nilai_akhir_pkl ?? computedAvg;

      return {
        ...pkl,
        nama_mitra: pkl.Mitra?.nama || pkl.alamat_dudi || '-',
        nama_dudi: pkl.Mitra?.nama || '-',
        bidang_keahlian:
          pkl.Mitra?.bidang ||
          siswa.Kelas?.Jurusan?.nama ||
          siswa.Kelas?.Jurusan?.ProgramKeahlian?.nama ||
          '-',
        nilai_pkl: nilaiPkl,
        predikat_pkl: pkl.predikat_pkl || (typeof nilaiPkl === 'number' ? computePredikatFromScore(nilaiPkl, 75) : '-'),
      };
    };

    const allPkl = dedupeById([
      ...(siswa.SiswaPkl || []),
      ...normalizedAkademik.flatMap((ak: any) => ak.SiswaPkl || []),
    ]).map(normalizePkl);

    const normalizeUkk = (u: any) => {
      const nilaiUkk =
        typeof u.nilai_teori === 'number'
          ? Math.round((u.nilai_praktik * 0.7 + u.nilai_teori * 0.3) * 10) / 10
          : u.nilai_praktik;
      const tahunUkk = u.tanggal_terbit ? new Date(u.tanggal_terbit).getFullYear() : '-';
      const isKompeten = (u.predikat || '').toLowerCase().includes('kompeten') || Number(nilaiUkk) >= 70;
      return {
        ...u,
        no_sertifikat: u.nomor_sertifikat,
        tahun_ukk: tahunUkk,
        nilai_ukk: nilaiUkk,
        status_kelulusan_ukk: isKompeten ? 'Kompeten' : 'Belum Kompeten',
      };
    };

    const allUkk = dedupeById([
      ...(siswa.SertifikatUkk || []),
      ...normalizedAkademik.flatMap((ak: any) => ak.SertifikatUkk || []),
    ]).map(normalizeUkk);

    const allKelulusan = dedupeById([
      ...(siswa.KelulusanSiswa || []),
      ...normalizedAkademik.flatMap((ak: any) => ak.KelulusanSiswa || []),
    ]).map((k: any) => ({
      ...k,
      keterangan_kelulusan: k.catatan || null,
    }));

    const tracer = siswa.HubinTracerStudy
      ? {
          ...siswa.HubinTracerStudy,
          nama_instansi:
            siswa.HubinTracerStudy.perusahaan_nama ||
            siswa.HubinTracerStudy.universitas_nama ||
            siswa.HubinTracerStudy.usaha_nama ||
            '-',
          jurusan:
            siswa.HubinTracerStudy.posisi ||
            siswa.HubinTracerStudy.program_studi ||
            siswa.HubinTracerStudy.usaha_bidang ||
            '-',
          divisi: siswa.HubinTracerStudy.posisi || siswa.HubinTracerStudy.usaha_bidang || '-',
          tahun_masuk: siswa.HubinTracerStudy.tahun_lulus,
        }
      : null;

    return {
      ...siswa,
      gender: siswa.jenis_kelamin,
      foto_url: siswa.foto || null,
      alamat_jalan: siswa.alamat || null,
      kota: siswa.kabupaten || null,
      SiswaAkademik: normalizedAkademik,
      PrestasiSiswa: allPrestasi,
      SiswaPkl: allPkl,
      SertifikatUkk: allUkk,
      KelulusanSiswa: allKelulusan,
      HubinTracerStudy: tracer,
    };
  }

  /**
   * Get paginated Klapper (alphabetical index) of siswa
   */
  async getKlapperList(
    tenantId: string,
    params: ListFilterParams,
    org?: OrgScopeLike
  ) {
    const page = params.page || 1;
    const limit = params.limit || 20;
    const skip = (page - 1) * limit;

    const where = this.buildListWhere(tenantId, params, org);

    const [data, total] = await Promise.all([
      prisma.siswa.findMany({
        where,
        skip,
        take: limit,
        orderBy: { nama_siswa: 'asc' },
        select: {
          id: true,
          nis: true,
          nama_siswa: true,
          nisn: true,
          status: true,
          jenis_kelamin: true,
          tanggal_masuk: true,
          foto: true,
          Kelas: {
            select: {
              id: true,
              nama_kelas: true,
              tingkat: true,
              jurusan_id: true,
            },
          },
        },
      }),
      prisma.siswa.count({ where }),
    ]);

    const dataWithKlapperNo = data.map((siswa, index) => {
      const no = skip + index + 1;
      return {
        ...siswa,
        gender: siswa.jenis_kelamin,
        foto_url: siswa.foto || null,
        klapper_no: no,
        klapperNo: no,
      };
    });

    return {
      data: dataWithKlapperNo,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}

export const bukuIndukService = new BukuIndukService();
