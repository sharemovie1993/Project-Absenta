import crypto from 'crypto';
import { prisma } from '@/utils/prisma';
import {
  SISWA_BIODATA_SELECT,
  evaluateSiswaBiodataCompleteness,
} from '@/modules/academic/siswa/services/siswa-biodata-completeness.helper';
import { cacheService } from '@/utils/cache.service';
import { CACHE_KEYS, CACHE_TTL } from '@/constants/cache-keys';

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
  all?: boolean;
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

const buildScopeSignature = (org?: OrgScopeLike): string => {
  if (!org) return 'no-org';
  if (org.is_siswa) return `siswa:${org.user_id || 'self'}`;
  if (org.tenant_wide === true) return 'tenant-wide';
  return [
    org.is_unit_restricted ? 'unit-r' : 'teach-r',
    Array.isArray(org.unit_ids) ? [...org.unit_ids].sort().join(',') : '',
    Array.isArray(org.kelas_ids) ? [...org.kelas_ids].sort().join(',') : '',
  ].join('|');
};

const hashQueryParams = (params: Record<string, any>): string =>
  crypto.createHash('md5').update(JSON.stringify(params)).digest('hex').slice(0, 16);

export class BukuIndukService {
  /**
   * Shared filter builder for Buku Induk & Buku Klapper
   * Menggabungkan filter SiswaAkademik.some agar query tetap ramping pada skala ribuan siswa.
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

    const normalizedStatus = status ? status.trim().toUpperCase() : '';
    const isArchiveStatus = [
      'LULUS',
      'ALUMNI',
      'PINDAH',
      'MUTASI',
      'MUTASI_KELUAR',
      'KELUAR',
      'DROP_OUT',
      'DO',
      'MENINGGAL',
      'TIDAK_AKTIF',
      'NONAKTIF',
    ].includes(normalizedStatus);

    if (normalizedStatus) {
      if (normalizedStatus === 'PINDAH' || normalizedStatus === 'MUTASI') {
        where.status = { in: ['PINDAH', 'MUTASI', 'MUTASI_KELUAR'] };
      } else if (normalizedStatus === 'LULUS' || normalizedStatus === 'ALUMNI') {
        where.status = { in: ['LULUS', 'ALUMNI'] };
      } else if (normalizedStatus === 'KELUAR' || normalizedStatus === 'DROP_OUT' || normalizedStatus === 'DO') {
        where.status = { in: ['KELUAR', 'DROP_OUT', 'DO', 'MENGUNDURKAN_DIRI'] };
      } else if (normalizedStatus === 'TIDAK_AKTIF' || normalizedStatus === 'NONAKTIF') {
        where.status = { in: ['TIDAK_AKTIF', 'NONAKTIF'] };
      } else {
        where.status = normalizedStatus;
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

    // Gabungkan filter periode/kelas/tingkat/jurusan ke satu relasi langsung atau SiswaAkademik.some yang menyatu.
    // Untuk status arsip (Lulus/Alumni/Mutasi/Keluar/Nonaktif), abaikan tahun_pelajaran_id otomatis agar
    // alumni/arsip lintas tahun tetap tampil di Buku Induk & Klapper (dapat disaring via Angkatan).
    const effectiveTpFilter = isArchiveStatus ? undefined : tahun_pelajaran_id;
    const tingkatNum = tingkat ? parseInt(tingkat, 10) : NaN;
    const hasTingkat = Number.isFinite(tingkatNum);

    if (effectiveTpFilter || kelas_id || jurusan_id || hasTingkat) {
      const directBranch: any = {};
      const saBranch: any = {};
      const directKelasCond: any = {};
      const saKelasCond: any = {};

      if (effectiveTpFilter) {
        directBranch.tahun_pelajaran_id = effectiveTpFilter;
        saBranch.tahun_pelajaran_id = effectiveTpFilter;
      }
      if (kelas_id) {
        directBranch.kelas_id = kelas_id;
        saBranch.kelas_id = kelas_id;
      }
      if (jurusan_id) {
        directKelasCond.jurusan_id = jurusan_id;
        saKelasCond.jurusan_id = jurusan_id;
      }
      if (hasTingkat) {
        directKelasCond.tingkat = tingkatNum;
        saKelasCond.tingkat = tingkatNum;
      }

      if (Object.keys(directKelasCond).length > 0) {
        if (jurusan_id && !hasTingkat && !kelas_id && !tahun_pelajaran_id) {
          directBranch.OR = [{ jurusan_id }, { Kelas: { jurusan_id } }];
        } else {
          directBranch.Kelas = directKelasCond;
        }
      }
      if (Object.keys(saKelasCond).length > 0) {
        saBranch.kelas = saKelasCond;
      }

      andConditions.push({
        OR: [
          directBranch,
          { SiswaAkademik: { some: saBranch } },
        ],
      });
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
   * Get paginated list of siswa for Buku Induk (cached)
   */
  async getBukuIndukList(
    tenantId: string,
    params: ListFilterParams,
    org?: OrgScopeLike
  ) {
    const page = params.page || 1;
    const limit = params.limit || 20;
    const skip = (page - 1) * limit;

    const scopeSig = buildScopeSignature(org);
    const cacheKey = CACHE_KEYS.ACADEMIC.BUKU_INDUK_LIST(
      tenantId,
      scopeSig,
      hashQueryParams({ ...params, page, limit })
    );

    return cacheService.getOrSet(
      cacheKey,
      async () => {
        const where = this.buildListWhere(tenantId, params, org);

        const [rawData, total] = await Promise.all([
          prisma.siswa.findMany({
            where,
            skip,
            take: limit,
            orderBy: { nama_siswa: 'asc' },
            select: {
              ...SISWA_BIODATA_SELECT,
              id: true,
              nis: true,
              nama_siswa: true,
              nisn: true,
              status: true,
              jenis_kelamin: true,
              tanggal_masuk: true,
              tanggal_keluar: true,
              alasan_keluar: true,
              alasan_pindah: true,
              catatan: true,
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
              SiswaAkademik: {
                take: 1,
                orderBy: [
                  { tahunPelajaran: { tahun: 'desc' } },
                  { created_at: 'desc' },
                ],
                select: {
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
                        },
                      },
                    },
                  },
                  tahunPelajaran: {
                    select: {
                      id: true,
                      tahun: true,
                    },
                  },
                },
              },
            },
          }),
          prisma.siswa.count({ where }),
        ]);

        const data = rawData.map((s) => {
          const latestSa = s.SiswaAkademik?.[0];
          const resolvedKelas = s.Kelas || latestSa?.kelas || null;
          const resolvedTp = s.TahunPelajaran || latestSa?.tahunPelajaran || null;
          const resolvedAlasan =
            [s.alasan_keluar, s.catatan, s.alasan_pindah]
              .map((v) => (v ? String(v).trim() : ''))
              .filter(Boolean)
              .filter((v, idx, arr) => arr.indexOf(v) === idx)
              .join(' • ') || null;
          return {
            id: s.id,
            nis: s.nis,
            nama_siswa: s.nama_siswa,
            nisn: s.nisn,
            status: s.status,
            jenis_kelamin: s.jenis_kelamin,
            gender: s.jenis_kelamin,
            tanggal_masuk: s.tanggal_masuk,
            tanggal_keluar: s.tanggal_keluar,
            alasan_keluar: resolvedAlasan,
            foto: s.foto,
            foto_url: s.foto || null,
            Kelas: resolvedKelas,
            TahunPelajaran: resolvedTp,
            Semester: s.Semester,
            biodataCompleteness: evaluateSiswaBiodataCompleteness(s),
          };
        });

        return {
          data,
          pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
          },
        };
      },
      CACHE_TTL.DYNAMIC
    );
  }

  /**
   * Get full 360° profile of a siswa for Buku Induk Detail & Cetak (SSOT + cached)
   */
  async getBukuIndukDetail(tenantId: string, siswaId: string, org?: OrgScopeLike) {
    const scopeSig = buildScopeSignature(org);
    const cacheKey = `${CACHE_KEYS.ACADEMIC.BUKU_INDUK_DETAIL(tenantId, siswaId)}:${scopeSig}`;

    return cacheService.getOrSet(
      cacheKey,
      async () => {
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

        const [
          siswa,
          kkmpRows,
          raporRows,
          strukturRows,
          sekolahRow,
          dailyAbsenRows,
        ] = await Promise.all([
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
          prisma.raporSiswa
            .findMany({
              where: { tenant_id: tenantId, siswa_id: siswaId },
              select: {
                tahun_pelajaran_id: true,
                semester_id: true,
                sakit: true,
                izin: true,
                alpa: true,
                catatan_wali: true,
                keputusan_transisi: true,
              },
            })
            .catch(() => []),
          prisma.strukturKurikulum
            .findMany({
              where: { tenant_id: tenantId },
              select: {
                tahun_pelajaran_id: true,
                semester_id: true,
                tingkat: true,
                jurusan_id: true,
                mapel_id: true,
                urutan: true,
                is_active: true,
              },
            })
            .catch(() => []),
          prisma.sekolah
            .findFirst({
              where: { tenant_id: tenantId },
              select: { jenjang: true, durasi_smk: true },
            })
            .catch(() => null),
          prisma.$queryRaw<Array<{ semester_id: string; tahun_pelajaran_id: string; status: string; day_count: number }>>`
            SELECT
              s.semester_id,
              s.tahun_pelajaran_id,
              a.status,
              COUNT(DISTINCT TO_CHAR(s.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD'))::int AS day_count
            FROM "AbsenSiswa" a
            INNER JOIN "SesiAbsensi" s
              ON s.id = a.sesi_id AND s.tenant_id = a.tenant_id
            WHERE a.tenant_id = ${tenantId}
              AND a.siswa_id = ${siswaId}
              AND a.status IN ('SAKIT', 'S', 'IZIN', 'I', 'ALPA', 'A')
            GROUP BY s.semester_id, s.tahun_pelajaran_id, a.status
          `.catch(() => []),
        ]);

        if (!siswa) {
          return null;
        }

        const kkmMap = new Map<string, number>();
        kkmpRows.forEach((k) => {
          kkmMap.set(`${k.mapel_id}:${k.tingkat}`, k.kkm_nilai);
        });

        const raporByPeriod = new Map<string, (typeof raporRows)[number]>();
        raporRows.forEach((r) => {
          raporByPeriod.set(`${r.tahun_pelajaran_id}:${r.semester_id}`, r);
        });

        const dailyByPeriod = new Map<string, { sakit: number; izin: number; alpa: number }>();
        dailyAbsenRows.forEach((row) => {
          const key = `${row.tahun_pelajaran_id}:${row.semester_id}`;
          const cur = dailyByPeriod.get(key) || { sakit: 0, izin: 0, alpa: 0 };
          const st = (row.status || '').toUpperCase();
          const cnt = Number(row.day_count || 0);
          if (st === 'SAKIT' || st === 'S') cur.sakit += cnt;
          else if (st === 'IZIN' || st === 'I') cur.izin += cnt;
          else if (st === 'ALPA' || st === 'A') cur.alpa += cnt;
          dailyByPeriod.set(key, cur);
        });

        const jenjang = (sekolahRow?.jenjang || (siswa.Kelas?.jurusan_id ? 'SMK' : 'SMA')).toUpperCase();
        const baseTingkat =
          jenjang === 'SD' || jenjang === 'MI' ? 1 : jenjang === 'SMP' || jenjang === 'MTS' ? 7 : 10;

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

        const usedSemNumbers = new Set<number>();

        const normalizedAkademik = sortedAkademik.map((ak: any, idx: number) => {
          const tingkat = ak?.kelas?.tingkat ?? siswa.Kelas?.tingkat ?? baseTingkat;
          const jurusanIdAk = ak?.kelas?.jurusan_id ?? siswa.Kelas?.jurusan_id ?? null;
          const semRank = getSemesterOrderRank(ak?.semester?.nama_semester);

          // Hitung nomor semester kanonik berdasar jenjang (mendukung siswa pindahan & SMK 4 tahun 8 semester)
          let candidateSemNo =
            tingkat >= baseTingkat && semRank <= 2
              ? (tingkat - baseTingkat) * 2 + semRank
              : idx + 1;
          while (usedSemNumbers.has(candidateSemNo)) {
            candidateSemNo++;
          }
          usedSemNumbers.add(candidateSemNo);

          // Peta urutan & status aktif StrukturKurikulum per mapel_id untuk periode ini
          const skUrutanMap = new Map<string, number>();
          const skForPeriod = strukturRows.filter(
            (s) =>
              s.tahun_pelajaran_id === ak.tahun_pelajaran_id &&
              s.tingkat === tingkat &&
              (s.semester_id === ak.semester_id || s.semester_id === null) &&
              (s.jurusan_id === jurusanIdAk || s.jurusan_id === null)
          );
          skForPeriod.forEach((s) => {
            if (!s.is_active) return;
            const prev = skUrutanMap.get(s.mapel_id);
            const curUrutan = s.urutan ?? 999;
            if (prev === undefined || curUrutan < prev) {
              skUrutanMap.set(s.mapel_id, curUrutan);
            }
          });

          // Agregasi NilaiSiswa per mapel_id menggunakan fallback lengkap (nilai_rapor_final -> nilai_akhir_sumatif -> rata_rata_sumatif -> nilai)
          const byMapel = new Map<string, { rows: any[] }>();
          (ak?.NilaiSiswa || []).forEach((n: any) => {
            const key = n.mapel_id || n.id;
            const entry = byMapel.get(key) || { rows: [] };
            entry.rows.push(n);
            byMapel.set(key, entry);
          });

          const normalizedNilai = Array.from(byMapel.values())
            .map(({ rows }) => {
              const first = rows[0];
              let nilaiAkhir: number | null = null;

              const directFinal = rows.find(
                (r) => r.nilai_rapor_final !== null && r.nilai_rapor_final !== undefined
              );
              if (directFinal) {
                nilaiAkhir = Math.round(Number(directFinal.nilai_rapor_final));
              } else {
                let totalWeighted = 0;
                let totalBobot = 0;
                rows.forEach((r) => {
                  const candidateVal =
                    r.nilai_akhir_sumatif ?? r.rata_rata_sumatif ?? r.nilai;
                  if (candidateVal !== null && candidateVal !== undefined) {
                    const bobot = Number(r.JenisNilai?.bobot || 1);
                    totalWeighted += Number(candidateVal) * bobot;
                    totalBobot += bobot;
                  }
                });
                if (totalBobot > 0) {
                  nilaiAkhir = Math.round(totalWeighted / totalBobot);
                }
              }

              const kkm = kkmMap.get(`${first.mapel_id}:${tingkat}`) ?? 75;
              const predikat = nilaiAkhir !== null ? computePredikatFromScore(nilaiAkhir, kkm) : '-';
              const urutan = skUrutanMap.get(first.mapel_id) ?? 999;

              return {
                ...first,
                nama_mapel: first.Mapel?.nama_mapel || '-',
                nilai_akhir: nilaiAkhir,
                predikat,
                urutan,
              };
            })
            .sort((a, b) => {
              if (a.urutan !== b.urutan) return a.urutan - b.urutan;
              return String(a.nama_mapel || '').localeCompare(String(b.nama_mapel || ''));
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

          const periodKey = `${ak.tahun_pelajaran_id}:${ak.semester_id}`;
          const raporRec = raporByPeriod.get(periodKey);
          const dailyRec = dailyByPeriod.get(periodKey) || { sakit: 0, izin: 0, alpa: 0 };
          const absensiRekap = raporRec
            ? {
                sakit: Number(raporRec.sakit || 0),
                izin: Number(raporRec.izin || 0),
                alpa: Number(raporRec.alpa || 0),
                sumber: 'RAPOR' as const,
              }
            : {
                ...dailyRec,
                sumber: 'HARIAN' as const,
              };

          return {
            ...ak,
            semester_no: candidateSemNo,
            TahunPelajaran: ak.tahunPelajaran,
            Semester: ak.semester,
            Kelas: ak.kelas,
            NilaiSiswa: normalizedNilai,
            P5NilaiSiswa: normalizedP5,
            NilaiEskul: normalizedEskul,
            absensi_rekap: absensiRekap,
            rapor_summary: raporRec || null,
          };
        });

        const normalizePrestasi = (p: any) => {
          const year = p.tanggal ? new Date(p.tanggal).getFullYear() : '-';
          return {
            ...p,
            nama_kegiatan: p.nama_prestasi || '-',
            tingkat: p.Jenis?.nama || p.keterangan || '-',
            peringkat: p.poin ? `${p.poin} Poin` : p.keterangan || '-',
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
            predikat_pkl:
              pkl.predikat_pkl || (typeof nilaiPkl === 'number' ? computePredikatFromScore(nilaiPkl, 75) : '-'),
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
          jenjang,
          SiswaAkademik: normalizedAkademik,
          PrestasiSiswa: allPrestasi,
          SiswaPkl: allPkl,
          SertifikatUkk: allUkk,
          KelulusanSiswa: allKelulusan,
          HubinTracerStudy: tracer,
        };
      },
      CACHE_TTL.DYNAMIC
    );
  }

  /**
   * Get paginated (or full export when all=true) alphabetical Klapper of siswa (cached)
   */
  async getKlapperList(
    tenantId: string,
    params: ListFilterParams,
    org?: OrgScopeLike
  ) {
    const isExportAll = Boolean(params.all);
    const page = isExportAll ? 1 : params.page || 1;
    const limit = isExportAll ? 0 : params.limit || 20;
    const skip = isExportAll ? 0 : (page - 1) * limit;

    const scopeSig = buildScopeSignature(org);
    const cacheKey = CACHE_KEYS.ACADEMIC.BUKU_INDUK_KLAPPER(
      tenantId,
      scopeSig,
      hashQueryParams({ ...params, isExportAll, page, limit })
    );

    return cacheService.getOrSet(
      cacheKey,
      async () => {
        const where = this.buildListWhere(tenantId, params, org);

        const baseSelect = {
          ...SISWA_BIODATA_SELECT,
          id: true,
          nis: true,
          nama_siswa: true,
          nisn: true,
          status: true,
          jenis_kelamin: true,
          tanggal_masuk: true,
          tanggal_keluar: true,
          alasan_keluar: true,
          alasan_pindah: true,
          catatan: true,
          foto: true,
          Kelas: {
            select: {
              id: true,
              nama_kelas: true,
              tingkat: true,
              jurusan_id: true,
            },
          },
          SiswaAkademik: {
            take: 1,
            orderBy: [
              { tahunPelajaran: { tahun: 'desc' as const } },
              { created_at: 'desc' as const },
            ],
            select: {
              kelas: {
                select: {
                  id: true,
                  nama_kelas: true,
                  tingkat: true,
                  jurusan_id: true,
                },
              },
            },
          },
        };

        const [rawData, total] = isExportAll
          ? await prisma.siswa
              .findMany({
                where,
                orderBy: { nama_siswa: 'asc' },
                select: baseSelect,
              })
              .then((rows) => [rows, rows.length] as const)
          : await Promise.all([
              prisma.siswa.findMany({
                where,
                skip,
                take: limit,
                orderBy: { nama_siswa: 'asc' },
                select: baseSelect,
              }),
              prisma.siswa.count({ where }),
            ]);

        const dataWithKlapperNo = rawData.map((siswa, index) => {
          const no = skip + index + 1;
          const resolvedKelas = siswa.Kelas || siswa.SiswaAkademik?.[0]?.kelas || null;
          const resolvedAlasan =
            [siswa.alasan_keluar, siswa.catatan, siswa.alasan_pindah]
              .map((v) => (v ? String(v).trim() : ''))
              .filter(Boolean)
              .filter((v, idx, arr) => arr.indexOf(v) === idx)
              .join(' • ') || null;
          return {
            id: siswa.id,
            nis: siswa.nis,
            nama_siswa: siswa.nama_siswa,
            nisn: siswa.nisn,
            status: siswa.status,
            jenis_kelamin: siswa.jenis_kelamin,
            gender: siswa.jenis_kelamin,
            tanggal_masuk: siswa.tanggal_masuk,
            tanggal_keluar: siswa.tanggal_keluar,
            alasan_keluar: resolvedAlasan,
            foto: siswa.foto,
            foto_url: siswa.foto || null,
            Kelas: resolvedKelas,
            biodataCompleteness: evaluateSiswaBiodataCompleteness(siswa),
            klapper_no: no,
            klapperNo: no,
          };
        });

        return {
          data: dataWithKlapperNo,
          pagination: {
            total,
            page,
            limit: isExportAll ? total || 1 : limit,
            totalPages: isExportAll ? 1 : Math.ceil(total / limit),
          },
        };
      },
      CACHE_TTL.DYNAMIC
    );
  }
}

export const bukuIndukService = new BukuIndukService();
