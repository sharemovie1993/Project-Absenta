import type { PaginatedSiswaResponse, PaginationParams, SiswaResponse } from '../siswa.types';
import { siswaDb } from '../repositories/siswa.db';
import { CacheService } from '@/utils/cache.service';
import { CACHE_KEYS } from '@/constants/cache-keys';

const cacheService = CacheService.getInstance();

export async function getAllSiswaQuery(
  scope: { tenantId: string; org: any },
  params: PaginationParams
): Promise<PaginatedSiswaResponse> {
  const { tenantId, org } = scope;
  const page = params?.page || 1;
  const limit = params?.limit || 10;
  const search = params?.search || '';
  const kelasId = params?.kelas_id || '';
  const status = params?.status || '';
  const gender = params?.gender || '';
  const tingkat = params?.tingkat !== undefined ? String(params.tingkat) : '';
  const jurusanId = params?.jurusan_id || '';
  const tahunPelajaranId = params?.tahun_pelajaran_id || '';
  const semesterId = params?.semester_id || '';
  const registrationStatus = params?.registration_status;
  const registrationYearId = typeof params?.registration_year_id === 'string' ? params.registration_year_id.trim() : '';
  const registrationSemesterId = typeof params?.registration_semester_id === 'string' ? params.registration_semester_id.trim() : '';

  const isElevatedContext = params?.context === 'elevated' && org?.is_elevated_context === true;
  const requestedUserId = typeof params?.user_id === 'string' && params.user_id.trim() !== '' ? params.user_id.trim() : undefined;

  // Scope fingerprint agar respons user/unit terbatas tidak meracuni cache user lain atau cross-jurusan
  const scopeSignature = !org
    ? 'no-org'
    : org.is_siswa === true
    ? `siswa:${requestedUserId || 'self'}`
    : isElevatedContext
    ? 'elevated'
    : org.tenant_wide === true
    ? 'tenant-wide'
    : [
        org.is_unit_restricted ? 'unit-r' : 'teach-r',
        Array.isArray(org.unit_ids) ? [...org.unit_ids].sort().join(',') : '',
        Array.isArray(org.kelas_ids) ? [...org.kelas_ids].sort().join(',') : '',
      ].join('|');

  const isSearchable = !!search || !!params?.user_id || !!tahunPelajaranId || !!semesterId || !!registrationStatus;
  const cacheKey = `${CACHE_KEYS.ACADEMIC.SISWA_LIST(
    tenantId,
    page,
    limit,
    search,
    kelasId,
    status,
    gender,
    tingkat,
    jurusanId,
    tahunPelajaranId,
    semesterId
  )}:sc:${scopeSignature}:v2`;

  if (!isSearchable) {
    const cached = await cacheService.get<PaginatedSiswaResponse>(cacheKey);
    if (cached) {
      return cached;
    }
  }

  let whereClause: any = { tenant_id: tenantId };

  if (params?.search) {
    const search = String(params.search || '').trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(search);
    const allSearchMappings: Record<string, any> = {
      ...(isUuid ? { id: { id: search } } : {}),
      nama_siswa: { nama_siswa: { contains: search, mode: 'insensitive' } },
      nis: { nis: { contains: search, mode: 'insensitive' } },
      nisn: { nisn: { contains: search, mode: 'insensitive' } },
      no_rfid: { no_rfid: { contains: search, mode: 'insensitive' } },
      email: { User: { email: { contains: search, mode: 'insensitive' } } },
      user_name: { User: { full_name: { contains: search, mode: 'insensitive' } } },
      nama_kelas: { Kelas: { nama_kelas: { contains: search, mode: 'insensitive' } } },
    };

    if (params.searchFields && params.searchFields.length > 0) {
      const whitelisted = params.searchFields.map((f) => f.toLowerCase());
      whereClause.OR = Object.entries(allSearchMappings)
        .filter(([key]) => whitelisted.includes(key))
        .map(([, value]) => value);
    } else {
      whereClause.OR = Object.values(allSearchMappings);
    }

    if (Array.isArray(whereClause.OR) && whereClause.OR.length === 0) {
      delete whereClause.OR;
      whereClause.id = '00000000-0000-4000-8000-000000000000';
    }
  }

  const safeUserId = typeof params?.user_id === 'string' && params.user_id.trim() !== '' ? params.user_id.trim() : undefined;
  if (safeUserId) {
    whereClause.user_id = safeUserId;
  }

  const safeKelasId = typeof params?.kelas_id === 'string' && params.kelas_id.trim() !== '' ? params.kelas_id.trim() : undefined;
  const safeStatus = typeof params?.status === 'string' && params.status.trim() !== '' ? params.status.trim() : undefined;
  if (safeStatus) {
    if (safeStatus === 'NON_AKTIF' || safeStatus === 'INAKTIF' || safeStatus === 'TIDAK_AKTIF') {
      whereClause.status = { in: ['TIDAK_AKTIF', 'NON_AKTIF'] };
    } else if (safeStatus === 'MUTASI' || safeStatus === 'PINDAH') {
      whereClause.status = { in: ['MUTASI', 'PINDAH'] };
    } else if (safeStatus === 'KELUAR') {
      whereClause.status = { in: ['KELUAR', 'DO'] };
    } else {
      whereClause.status = safeStatus;
    }
  }

  const safeGender = typeof params?.gender === 'string' && params.gender.trim() !== '' ? params.gender.trim() : undefined;
  if (safeGender) {
    whereClause.jenis_kelamin = safeGender;
  }

  const safeTingkat = params?.tingkat !== undefined && String(params.tingkat).trim() !== '' ? Number(params.tingkat) : undefined;
  const safeJurusanId = typeof params?.jurusan_id === 'string' && params.jurusan_id.trim() !== '' ? params.jurusan_id.trim() : undefined;
  const safeTahunPelajaranId = typeof params?.tahun_pelajaran_id === 'string' && params.tahun_pelajaran_id.trim() !== '' ? params.tahun_pelajaran_id.trim() : undefined;
  const safeSemesterId = typeof params?.semester_id === 'string' && params.semester_id.trim() !== '' ? params.semester_id.trim() : undefined;

  const rawAppInstalled = (params as any)?.is_app_installed;
  if (rawAppInstalled !== undefined && rawAppInstalled !== null && rawAppInstalled !== '') {
    whereClause.is_app_installed = String(rawAppInstalled) === 'true';
  }

  // Build kelas filter object
  const kelasFilter: any = {};
  if (safeTingkat !== undefined && !isNaN(safeTingkat)) {
    kelasFilter.tingkat = safeTingkat;
  }
  if (safeKelasId) {
    kelasFilter.id = safeKelasId;
  }

  // Apply Isolate/Scope filter from Organization Engine
  if (org && org.is_siswa === true) {
    // A student can ONLY query their own record
    whereClause.user_id = safeUserId;
  } else if (org && org.tenant_wide !== true && !isElevatedContext) {
    const allowedKelasIds = Array.isArray(org.kelas_ids) ? org.kelas_ids.map((x: any) => String(x)) : [];
    const isExplicitTeachingKelas = Boolean(safeKelasId && allowedKelasIds.includes(safeKelasId));

    if (safeStatus === 'CALON') {
      // CALON students don't have a class. Filter by direct jurusan_id if unit restricted.
      if (org.is_unit_restricted === true && Array.isArray(org.unit_ids) && org.unit_ids.length > 0) {
        whereClause.jurusan_id = { in: org.unit_ids };
      }
    } else if (isExplicitTeachingKelas) {
      // Guru/Kaprog/Kabeng yang secara sah mengajar/mengampu di kelas lintas jurusan (mis. X TE)
      // tetap wajib dapat mengakses daftar siswa kelas ajarnya tanpa terblokir filter unit_ids jurusan lain.
      if (safeJurusanId) {
        kelasFilter.jurusan_id = safeJurusanId;
      }
      if (!safeTahunPelajaranId) {
        whereClause.kelas_id = safeKelasId;
      }
    } else {
      let applyMixedTeachingUnitOr = false;
      if (org.is_unit_restricted === true && Array.isArray(org.unit_ids) && org.unit_ids.length > 0) {
        if (!safeKelasId && !safeJurusanId && allowedKelasIds.length > 0) {
          applyMixedTeachingUnitOr = true;
        } else {
          const allowedUnits = safeJurusanId
            ? (org.unit_ids.includes(safeJurusanId) ? [safeJurusanId] : [])
            : org.unit_ids;
          kelasFilter.jurusan_id = allowedUnits.length === 1 ? allowedUnits[0] : { in: allowedUnits };
        }
      } else if (safeJurusanId) {
        kelasFilter.jurusan_id = safeJurusanId;
      }

      if (applyMixedTeachingUnitOr) {
        if (!whereClause.AND) whereClause.AND = [];
        whereClause.AND.push({
          OR: [
            { Kelas: { jurusan_id: { in: org.unit_ids } } },
            ...(safeTahunPelajaranId
              ? [{ SiswaAkademik: { some: { tahun_pelajaran_id: safeTahunPelajaranId, ...(safeSemesterId ? { semester_id: safeSemesterId } : {}), kelas_id: { in: allowedKelasIds } } } }]
              : [{ kelas_id: { in: allowedKelasIds } }]),
          ],
        });
      } else if (!org.is_unit_restricted) {
        if (safeKelasId) {
          if (!safeTahunPelajaranId) {
            whereClause.kelas_id = safeKelasId;
          }
        } else {
          if (allowedKelasIds.length > 0) {
            if (!safeTahunPelajaranId) {
              whereClause.kelas_id = { in: allowedKelasIds };
            } else {
              kelasFilter.id = { in: allowedKelasIds };
            }
          }
        }
      }
    }
  } else {
    if (safeJurusanId) {
      kelasFilter.jurusan_id = safeJurusanId;
    }
    if (safeKelasId && !safeTahunPelajaranId) {
      whereClause.kelas_id = safeKelasId;
    }
  }

  // Handle academic year and class filtering
  if (safeTahunPelajaranId) {
    const currentPointerWhere: any = {
      tahun_pelajaran_id: safeTahunPelajaranId,
      ...(safeSemesterId ? { semester_id: safeSemesterId } : {}),
      ...(Object.keys(kelasFilter).length > 0 ? { Kelas: kelasFilter } : {}),
    };

    const historicalSaWhere: any = {
      tahun_pelajaran_id: safeTahunPelajaranId,
      ...(safeSemesterId ? { semester_id: safeSemesterId } : {}),
      ...(Object.keys(kelasFilter).length > 0 ? { kelas: kelasFilter } : {}),
    };

    if (!whereClause.AND) {
      whereClause.AND = [];
    }
    whereClause.AND.push({
      OR: [
        currentPointerWhere,
        { SiswaAkademik: { some: historicalSaWhere } },
      ],
    });
  } else {
    if (Object.keys(kelasFilter).length > 0) {
      whereClause.Kelas = {
        ...(whereClause.Kelas || {}),
        ...kelasFilter,
      };
    }
  }

  // Server-side registration audit filter (REGISTERED vs UNREGISTERED in SiswaAkademik)
  if (registrationStatus && registrationYearId && registrationSemesterId) {
    if (!whereClause.AND) {
      whereClause.AND = [];
    }
    if (registrationStatus === 'REGISTERED') {
      whereClause.AND.push({
        SiswaAkademik: {
          some: {
            tahun_pelajaran_id: registrationYearId,
            semester_id: registrationSemesterId,
            status: 'AKTIF',
          },
        },
      });
    } else if (registrationStatus === 'UNREGISTERED') {
      whereClause.AND.push({
        SiswaAkademik: {
          none: {
            tahun_pelajaran_id: registrationYearId,
            semester_id: registrationSemesterId,
            status: 'AKTIF',
          },
        },
      });
    }
  }

  const skip = (page - 1) * limit;

  const [total, genderGroups] = await Promise.all([
    siswaDb.siswa.count({ where: whereClause }),
    siswaDb.siswa.groupBy({
      by: ['jenis_kelamin'],
      where: whereClause,
      _count: { _all: true },
    }),
  ]);

  let lakiLaki = 0;
  let perempuan = 0;
  let lainnya = 0;
  for (const row of genderGroups) {
    const cnt = row._count._all || 0;
    const rawJk = String(row.jenis_kelamin || '').trim().toUpperCase();
    if (rawJk === 'L' || rawJk === 'LAKI-LAKI' || rawJk === 'LAKI LAKI' || rawJk === 'MALE') {
      lakiLaki += cnt;
    } else if (rawJk === 'P' || rawJk === 'PEREMPUAN' || rawJk === 'FEMALE') {
      perempuan += cnt;
    } else {
      lainnya += cnt;
    }
  }

  const siswa = await siswaDb.siswa.findMany({
    where: whereClause,
    include: {
      User: {
        select: {
          id: true,
          email: true,
          full_name: true,
          status: true,
          last_login: true,
        },
      },
      Jurusan: {
        select: {
          id: true,
          nama: true,
          warna: true,
        },
      },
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
        where: safeTahunPelajaranId
          ? {
              tahun_pelajaran_id: safeTahunPelajaranId,
              ...(safeSemesterId ? { semester_id: safeSemesterId } : {}),
            }
          : undefined,
        take: safeTahunPelajaranId ? 2 : 1,
        select: {
          status: true,
          semester_id: true,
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
          tahunPelajaran: {
            select: {
              id: true,
              tahun: true,
            },
          },
        },
      },
      OrangTuaSiswa: {
        select: {
          OrangTua: {
            select: {
              id: true,
              nama: true,
              hubungan: true,
              no_hp: true,
              email: true,
            },
          },
        },
      },
      PelanggaranSiswa: { select: { poin: true } },
      PrestasiSiswa: { select: { poin: true } },
    },
    orderBy: [
      { Kelas: { tingkat: 'asc' } },
      { Kelas: { nama_kelas: 'asc' } },
      { nama_siswa: 'asc' },
    ],
    skip,
    take: limit,
  });

  const totalPages = Math.ceil(total / limit);

  // Batch fetch jabatan struktur organisasi kelas (KM, Wakil KM, Sekretaris 1/2, Bendahara) — Zero N+1
  const userIds = siswa.map((s: any) => s.user_id).filter((id: any): id is string => Boolean(id));
  const jabatanByUserId = new Map<string, string>();
  if (userIds.length > 0) {
    try {
      const orgAssignments = await (siswaDb as any).organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          user_id: { in: userIds },
          is_active: true,
          kelas_id: { not: null },
        },
        select: {
          user_id: true,
          custom_title: true,
          is_leader: true,
          Position: { select: { code: true, name: true } },
        },
      });

      const resolveClassRoleLabel = (a: any): string | null => {
        const raw = String(a.custom_title || a.Position?.name || a.Position?.code || '').trim();
        const lower = raw.toLowerCase();
        if (lower.includes('wakil') && (lower.includes('km') || lower.includes('ketua'))) return 'Wakil KM';
        if (a.is_leader || lower.includes('ketua murid') || lower.includes('ketua kelas') || lower === 'km' || lower.includes('(km)')) return 'KM';
        if (lower.includes('sekretaris 1') || lower.includes('sekretaris i')) return 'Sekretaris 1';
        if (lower.includes('sekretaris 2') || lower.includes('sekretaris ii')) return 'Sekretaris 2';
        if (lower.includes('sekretaris')) return 'Sekretaris 1';
        if (lower.includes('bendahara 1') || lower.includes('bendahara i')) return 'Bendahara 1';
        if (lower.includes('bendahara 2') || lower.includes('bendahara ii')) return 'Bendahara 2';
        if (lower.includes('bendahara')) return 'Bendahara';
        return null;
      };

      const rolePriority: Record<string, number> = {
        KM: 1,
        'Wakil KM': 2,
        'Sekretaris 1': 3,
        'Sekretaris 2': 4,
        'Bendahara 1': 5,
        'Bendahara 2': 6,
        Bendahara: 7,
      };

      for (const a of orgAssignments) {
        const label = resolveClassRoleLabel(a);
        if (!label) continue;
        const prev = jabatanByUserId.get(a.user_id);
        if (!prev || (rolePriority[label] ?? 99) < (rolePriority[prev] ?? 99)) {
          jabatanByUserId.set(a.user_id, label);
        }
      }
    } catch {
      // Non-blocking fallback
    }
  }

  const formattedSiswa = siswa.map((s: any) => {
    const periodRecords = Array.isArray(s.SiswaAkademik) ? s.SiswaAkademik : [];
    const historicalAcademic =
      periodRecords.find((r: any) => r?.status && r.status !== 'AKTIF') || periodRecords[0];
    const resolvedKelas = safeTahunPelajaranId && historicalAcademic?.kelas
      ? historicalAcademic.kelas
      : s.Kelas;
    const resolvedTahunPelajaran = safeTahunPelajaranId && historicalAcademic?.tahunPelajaran
      ? historicalAcademic.tahunPelajaran
      : s.TahunPelajaran;

    return {
      ...s,
      Kelas: resolvedKelas,
      TahunPelajaran: resolvedTahunPelajaran,
      period_status: safeTahunPelajaranId ? (historicalAcademic?.status || null) : null,
      jabatan_kelas: s.user_id ? jabatanByUserId.get(s.user_id) || null : null,
      OrangTua: (s.OrangTuaSiswa || []).map((ots: any) => ots.OrangTua),
      OrangTuaSiswa: undefined,
      poin_pelanggaran: (s.PelanggaranSiswa || []).reduce((acc: number, curr: any) => acc + curr.poin, 0),
      poin_prestasi: (s.PrestasiSiswa || []).reduce((acc: number, curr: any) => acc + curr.poin, 0),
    };
  });

  const result: PaginatedSiswaResponse = {
    data: formattedSiswa as SiswaResponse[],
    pagination: {
      page,
      limit,
      total,
      totalPages,
      genderSummary: {
        lakiLaki,
        perempuan,
        lainnya,
      },
    },
  };

  if (!isSearchable) {
    await cacheService.set(cacheKey, result, 300);
  }

  return result;
}
