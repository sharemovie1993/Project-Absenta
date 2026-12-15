import { prisma } from '@/utils/prisma';
import { DataScope, UserPayload } from '../../../types/fastify';
import { seedDefaultJenisKegiatanForTenant } from '../../academic/jenis-kegiatan-master/services/jenis-kegiatan-master.service';
import { seedDefaultJenisPelanggaranForTenant } from '../../kesiswaan/services/jenis-pelanggaran.service';
import { auditLogService } from '../../audit/services/audit-log.service';
import { strukturOrganisasiService } from '../../academic/struktur-organisasi/services/struktur-organisasi.service';
import { tenantEntitlementService } from '../../billing/services/tenant-entitlement.service';
import { ensureTenantBaseRoles } from '../../../database/seeds/seed_policies';
import { checkSlugAvailability, syncTenantMetadataToLicenseServer, revokeTenantOnLicenseServer } from '@/services/licenseClient';
import { getDeployScenario } from '../../../utils/deployScenario';
import { getRedisConnection } from '@/queue/redis';
import crypto from 'crypto';

export interface TenantDeleteJobProgress {
  jobId: string;
  tenantId: string;
  status: 'running' | 'completed' | 'failed';
  percentage: number;
  message: string;
  error?: string;
  updatedAt: number;
}

const deleteJobs = new Map<string, TenantDeleteJobProgress>();
const DELETE_JOB_TTL_SEC = 900;

async function saveDeleteJob(job: TenantDeleteJobProgress): Promise<void> {
  deleteJobs.set(job.jobId, job);
  try {
    const redis = getRedisConnection();
    if (redis) {
      await redis.set(`tenant:delete:job:${job.jobId}`, JSON.stringify(job), 'EX', DELETE_JOB_TTL_SEC);
    }
  } catch {
    // Fallback to local Map
  }
}

async function loadDeleteJob(jobId: string): Promise<TenantDeleteJobProgress | null> {
  try {
    const redis = getRedisConnection();
    if (redis) {
      const raw = await redis.get(`tenant:delete:job:${jobId}`);
      if (raw) {
        return JSON.parse(raw) as TenantDeleteJobProgress;
      }
    }
  } catch {
    // Fallback to local Map
  }
  return deleteJobs.get(jobId) || null;
}

function cleanupOldDeleteJobs() {
  const cutoff = Date.now() - DELETE_JOB_TTL_SEC * 1000;
  for (const [k, v] of deleteJobs.entries()) {
    if (v.updatedAt < cutoff) deleteJobs.delete(k);
  }
}

const RESERVED_SUBDOMAINS = new Set([
  'www', 'api', 'admin', 'app', 'mail', 'ftp', 'cdn', 'static', 'assets',
  'auth', 'login', 'license', 'billing', 'support', 'help', 'docs', 'blog',
  'status', 'system'
]);

function normalizeSubdomainInput(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(clean) || clean.length < 3) {
    throw new Error('Format subdomain tidak valid (minimal 3 karakter huruf kecil, angka, atau strip "-").');
  }
  if (RESERVED_SUBDOMAINS.has(clean)) {
    throw new Error(`Subdomain "${clean}" dicadangkan oleh sistem dan tidak dapat digunakan.`);
  }
  return clean;
}

function normalizeCustomDomainInput(raw: string | null | undefined): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const trimmed = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!trimmed) return null;
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(trimmed)) {
    throw new Error('Format custom domain tidak valid (contoh: absensi.smkn1.sch.id).');
  }
  return trimmed;
}



// Removed hardcoded DEFAULT_STRUKTUR_ORGANISASI in favor of shared config


export interface CreateTenantInput {
  name: string;
  absensi_mode?: 'SIMPLE' | 'MULTI_SESI';
}

export interface UpdateTenantInput {
  name?: string;
  absensi_mode?: 'SIMPLE' | 'MULTI_SESI';
  subdomain?: string;
  domain?: string;
  custom_domain?: string | null;
  logo_url?: string;
  status?: string;
  gerbang_enabled?: boolean;
  jam_masuk_default?: string;
  jam_pulang_default?: string;
  toleransi_keterlambatan_menit?: number;
  jam_masuk_guru_default?: string;
  jam_pulang_guru_default?: string;
  toleransi_keterlambatan_guru_menit?: number;
  toleransi_kbm_siswa_menit?: number;
  toleransi_kbm_guru_inval_menit?: number;
  hari_sekolah?: any;
  print_header_lines?: string[];
  logo_daerah_url?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  nss?: string | null;
  kode_sekolah?: string | null;
  kelurahan?: string | null;
  kecamatan?: string | null;
  kota?: string | null;
  provinsi?: string | null;
  kode_pos?: string | null;
  kepala_sekolah?: string;
  nip_kepala?: string;
  allow_manual_hadir_gate?: boolean;
  allow_attendance_staging_backfill?: boolean;
  jenjang?: string | null;
  kurikulum?: string | null;
  durasi_smk?: string | null;
  kepala_sekolah_guru_id?: string | null;
  shift_jam_pelajaran?: any;
}

export interface TenantResponse {
  id: string;
  name: string;
  absensi_mode: 'SIMPLE' | 'MULTI_SESI';
  domain: string | null; // Mapped from subdomain for backward-compatibility
  subdomain: string | null;
  custom_domain: string | null;
  logo_url: string | null;
  status: string;
  created_at: Date;
  updated_at: Date;
  total_users: number;
  gerbang_enabled?: boolean;
  jam_masuk_default?: string;
  jam_pulang_default?: string;
  toleransi_keterlambatan_menit?: number;
  jam_masuk_guru_default?: string | null;
  jam_pulang_guru_default?: string | null;
  toleransi_keterlambatan_guru_menit?: number | null;
  toleransi_kbm_siswa_menit?: number | null;
  toleransi_kbm_guru_inval_menit?: number | null;
  hari_sekolah?: any;
  deletion_requested_at?: Date | null;
  nss?: string | null;
  kode_sekolah?: string | null;
  kelurahan?: string | null;
  kecamatan?: string | null;
  kota?: string | null;
  provinsi?: string | null;
  kode_pos?: string | null;
}

export interface GetTenantsParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface PaginatedTenantsResponse {
  data: TenantResponse[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export class TenantService {
  async getAllTenants(
    scope: DataScope,
    params?: GetTenantsParams
  ): Promise<PaginatedTenantsResponse> {
    const page = params?.page || 1;
    const limit = params?.limit || 10;
    const search = params?.search;
    const skip = (page - 1) * limit;

    const whereClause: any = {};

    // Scope Enforcement
    if (scope.tenantId) {
      whereClause.id = scope.tenantId;
    }

    // Search Filter
    if (search) {
      const searchConditions = [
        { name: { contains: search, mode: 'insensitive' } },
        { subdomain: { contains: search, mode: 'insensitive' } },
        { custom_domain: { contains: search, mode: 'insensitive' } },
        { status: { contains: search, mode: 'insensitive' } }
      ];

      if (whereClause.OR) {
        whereClause.AND = [
          { OR: whereClause.OR },
          { OR: searchConditions }
        ];
        delete whereClause.OR;
      } else {
        whereClause.OR = searchConditions;
      }
    }

    const [total, tenants] = await Promise.all([
      prisma.tenant.count({ where: whereClause }),
      prisma.tenant.findMany({
        where: whereClause,
        orderBy: { created_at: 'desc' },
        skip,
        take: limit,
        include: {
          _count: {
            select: {
              users: true
            }
          }
        }
      })
    ]);

    const tenantsWithUserCount = tenants.map(tenant => ({
      id: tenant.id,
      name: tenant.name,
      absensi_mode: tenant.absensi_mode,
      domain: tenant.subdomain, // Backward compatibility
      subdomain: tenant.subdomain,
      custom_domain: tenant.custom_domain,
      logo_url: tenant.logo_url,
      status: tenant.status,
      created_at: tenant.created_at,
      updated_at: tenant.updated_at,
      total_users: tenant._count.users,
      gerbang_enabled: tenant.gerbang_enabled !== false,
      jam_masuk_default: tenant.jam_masuk_default,
      jam_pulang_default: tenant.jam_pulang_default,
      toleransi_keterlambatan_menit: tenant.toleransi_keterlambatan_menit,
      deletion_requested_at: tenant.deletion_requested_at,
    }));

    return {
      data: tenantsWithUserCount,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async getTenantById(scope: DataScope, id: string): Promise<TenantResponse> {
    // Scope Check
    if (scope.tenantId && scope.tenantId !== id) {
      throw new Error('Forbidden');
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            users: true
          }
        }
      }
    });

    if (!tenant) {
      throw new Error('Tenant not found');
    }

    // Query print configs from Config table!
    const configs = await prisma.config.findMany({
      where: {
        tenant_id: id,
        key: {
          in: [
            'print_header_lines',
            'logo_daerah_url',
            'address',
            'phone',
            'email',
            'website',
            'ALLOW_MANUAL_HADIR_GATE',
            'ALLOW_ATTENDANCE_STAGING_BACKFILL',
            'shift_jam_pelajaran',
          ]
        }
      }
    });

    const configMap = configs.reduce((acc, curr) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {} as Record<string, string>);

    let parsedLines: string[] = [];
    if (configMap['print_header_lines']) {
      try {
        parsedLines = JSON.parse(configMap['print_header_lines']);
      } catch (e) {
        parsedLines = [];
      }
    }

    let parsedShift: any = null;
    if (configMap['shift_jam_pelajaran']) {
      try {
        parsedShift = JSON.parse(configMap['shift_jam_pelajaran']);
      } catch (e) {
        parsedShift = null;
      }
    }

    // 1. Prioritas Utama: Cari dari Struktur Organisasi (Jabatan KEPALA_SEKOLAH)
    let kepalaSekolahNama = null;
    let kepalaSekolahNip = null;
    let kepalaSekolahGuruId = null;
    try {
      const activeKepsekAssignment = await prisma.organizationalAssignment.findFirst({
        where: {
          tenant_id: id,
          is_active: true,
          Position: {
            code: 'KEPALA_SEKOLAH'
          }
        },
        include: {
          User: {
            include: {
              Guru: true
            }
          }
        }
      }) as any;

      if (activeKepsekAssignment?.User?.Guru) {
        kepalaSekolahNama = activeKepsekAssignment.User.Guru.nama_guru;
        kepalaSekolahNip = activeKepsekAssignment.User.Guru.nip || '-';
        kepalaSekolahGuruId = activeKepsekAssignment.User.Guru.id || null;
      }
    } catch (e) {
      // safe fallback if position table is not fully initialized
    }

    // 2. Prioritas Kedua (Fallback): Cari dari data profile Sekolah
    let sekolahKota = null;
    let sekolahJenjang = null;
    let sekolahKurikulum = null;
    let sekolahDurasiSmk = null;
    let sekolahAlamat = null;
    let sekolahTelepon = null;
    let sekolahEmail = null;
    let sekolahWebsite = null;
    let sekolahLogo = null;
    let sekolahNss: string | null = null;
    let sekolahKode: string | null = null;
    let sekolahKelurahan: string | null = null;
    let sekolahKecamatan: string | null = null;
    let sekolahProvinsi: string | null = null;
    let sekolahKodePos: string | null = null;
    try {
      const sekolah = await prisma.sekolah.findFirst({
        where: { tenant_id: id }
      });
      if (sekolah) {
        sekolahKota = sekolah.kota;
        sekolahJenjang = sekolah.jenjang;
        sekolahKurikulum = sekolah.kurikulum;
        sekolahDurasiSmk = sekolah.durasi_smk;
        sekolahAlamat = sekolah.alamat;
        sekolahTelepon = sekolah.telepon;
        sekolahEmail = sekolah.email;
        sekolahWebsite = sekolah.website;
        sekolahLogo = sekolah.logo_url;
        sekolahNss = sekolah.nss;
        sekolahKode = sekolah.kode_sekolah;
        sekolahKelurahan = sekolah.kelurahan;
        sekolahKecamatan = sekolah.kecamatan;
        sekolahProvinsi = sekolah.provinsi;
        sekolahKodePos = sekolah.kode_pos;
      }

      // Smart Fallback jika data jenjang di profil sekolah masih kosong/null
      if (!sekolahJenjang || sekolahJenjang === 'null') {
        const isSmkSubdomain = tenant.subdomain?.toLowerCase().includes('smk');
        const isSmkName = tenant.name?.toLowerCase().includes('smk');
        sekolahJenjang = (isSmkSubdomain || isSmkName) ? 'SMK' : null;
      }
    } catch (e) {
      // safe fallback
    }

    const has4TahunJurusan = await prisma.jurusan.findFirst({
      where: { tenant_id: id, durasi_jurusan: '4_TAHUN' }
    });

    const resolvedFeatures = await tenantEntitlementService.resolveTenantFeatures(id);

    return {
      id: tenant.id,
      name: tenant.name,
      absensi_mode: tenant.absensi_mode,
      domain: tenant.subdomain, // Backward compatibility
      subdomain: tenant.subdomain,
      custom_domain: tenant.custom_domain,
      logo_url: tenant.logo_url || sekolahLogo || null,
      status: tenant.status,
      created_at: tenant.created_at,
      updated_at: tenant.updated_at,
      total_users: tenant._count.users,
      gerbang_enabled: tenant.gerbang_enabled !== false,
      jam_masuk_default: tenant.jam_masuk_default,
      jam_pulang_default: tenant.jam_pulang_default,
      toleransi_keterlambatan_menit: tenant.toleransi_keterlambatan_menit,
      jam_masuk_guru_default: tenant.jam_masuk_guru_default || '06:45',
      jam_pulang_guru_default: tenant.jam_pulang_guru_default || '15:30',
      toleransi_keterlambatan_guru_menit: tenant.toleransi_keterlambatan_guru_menit ?? 5,
      toleransi_kbm_siswa_menit: tenant.toleransi_kbm_siswa_menit ?? 10,
      toleransi_kbm_guru_inval_menit: tenant.toleransi_kbm_guru_inval_menit ?? 10,
      hari_sekolah: tenant.hari_sekolah,
      deletion_requested_at: tenant.deletion_requested_at,
      durasi_smk: sekolahDurasiSmk || tenant.durasi_smk || '3_TAHUN',
      has_4_tahun_jurusan: !!has4TahunJurusan,
      
      // Inject these custom configs!
      logo_daerah_url: configMap['logo_daerah_url'] || null,
      address: (configMap['address'] && configMap['address'].trim() !== '') ? configMap['address'] : (sekolahAlamat || null),
      phone: (configMap['phone'] && configMap['phone'].trim() !== '') ? configMap['phone'] : (sekolahTelepon || null),
      email: (configMap['email'] && configMap['email'].trim() !== '') ? configMap['email'] : (sekolahEmail || null),
      website: (configMap['website'] && configMap['website'].trim() !== '') ? configMap['website'] : (sekolahWebsite || null),
      print_header_lines: parsedLines,
      allow_manual_hadir_gate: configMap['ALLOW_MANUAL_HADIR_GATE'] === 'true',
      allow_attendance_staging_backfill: configMap['ALLOW_ATTENDANCE_STAGING_BACKFILL'] === 'true',
      shift_jam_pelajaran: parsedShift,

      // Hybrid Kepala Sekolah values
      kepala_sekolah: kepalaSekolahNama || null,
      nip_kepala: kepalaSekolahNip || null,
      kepala_sekolah_guru_id: kepalaSekolahGuruId || null,
      kota: sekolahKota || null,
      nss: sekolahNss || null,
      kode_sekolah: sekolahKode || null,
      kelurahan: sekolahKelurahan || null,
      kecamatan: sekolahKecamatan || null,
      provinsi: sekolahProvinsi || null,
      kode_pos: sekolahKodePos || null,
      jenjang: sekolahJenjang || null,
      kurikulum: sekolahKurikulum || 'MERDEKA',
      features: resolvedFeatures || [],
    } as any;
  }

  async createTenant(input: CreateTenantInput): Promise<TenantResponse> {
    const existingTenant = await prisma.tenant.findFirst({
      where: {
        name: input.name,
      },
    });

    if (existingTenant) {
      throw new Error('Tenant name already exists');
    }

    const tenant = await prisma.tenant.create({
      data: {
        name: input.name,
        absensi_mode: input.absensi_mode || 'MULTI_SESI',
      },
    });

    await strukturOrganisasiService.initializeTenant(tenant.id);

    await ensureTenantBaseRoles(tenant.id);
    await seedDefaultJenisKegiatanForTenant(tenant.id);
    await seedDefaultJenisPelanggaranForTenant(tenant.id);

    return {
      id: tenant.id,
      name: tenant.name,
      absensi_mode: tenant.absensi_mode,
      domain: tenant.subdomain, // Backward compatibility
      subdomain: tenant.subdomain,
      custom_domain: tenant.custom_domain,
      logo_url: tenant.logo_url,
      status: tenant.status,
      created_at: tenant.created_at,
      updated_at: tenant.updated_at,
      total_users: 0,
      gerbang_enabled: tenant.gerbang_enabled !== false,
      jam_masuk_default: tenant.jam_masuk_default,
      jam_pulang_default: tenant.jam_pulang_default,
      toleransi_keterlambatan_menit: tenant.toleransi_keterlambatan_menit,
      deletion_requested_at: tenant.deletion_requested_at,
    };
  }

  async updateTenant(
    scope: DataScope,
    tenantId: string,
    input: UpdateTenantInput
  ): Promise<TenantResponse> {
    // Scope Check
    if (scope.tenantId && scope.tenantId !== tenantId) {
      throw new Error('Forbidden');
    }

    // Check if tenant exists
    const existingTenant = await prisma.tenant.findUnique({
      where: {
        id: tenantId,
      },
    });

    if (!existingTenant) {
      throw new Error('Tenant not found');
    }

    // Check name uniqueness if changing name
    if (input.name && input.name !== existingTenant.name) {
      const nameExists = await prisma.tenant.findFirst({
        where: {
          name: input.name,
          id: { not: tenantId }
        }
      });
      if (nameExists) {
        throw new Error('Tenant name already exists');
      }
    }

    // Extract print settings and legacy fields
    const {
      domain,
      print_header_lines,
      logo_daerah_url,
      address,
      phone,
      email,
      website,
      nss,
      kode_sekolah,
      kelurahan,
      kecamatan,
      kota,
      provinsi,
      kode_pos,
      kepala_sekolah,
      nip_kepala,
      allow_manual_hadir_gate,
      allow_attendance_staging_backfill,
      jenjang,
      kurikulum,
      durasi_smk,
      kepala_sekolah_guru_id,
      shift_jam_pelajaran,
      ...coreInput
    } = input;

    if (domain && !coreInput.subdomain) {
      (coreInput as any).subdomain = domain;
    }

    if ((coreInput as any).status && typeof (coreInput as any).status === 'string') {
      (coreInput as any).status = (coreInput as any).status.trim().toUpperCase();
    }

    // Normalisasi & validasi subdomain jika dikirim/diubah
    if (coreInput.subdomain !== undefined) {
      const normalizedSub = coreInput.subdomain.trim()
        ? (tenantId === 'system'
            ? coreInput.subdomain.trim().toLowerCase()
            : normalizeSubdomainInput(coreInput.subdomain))
        : null;
      (coreInput as any).subdomain = normalizedSub;

      if (normalizedSub && normalizedSub !== existingTenant.subdomain) {
        const subExists = await prisma.tenant.findFirst({
          where: {
            subdomain: normalizedSub,
            id: { not: tenantId }
          }
        });
        if (subExists) {
          throw new Error(`Subdomain '${normalizedSub}' sudah digunakan oleh tenant lain.`);
        }

        // Verifikasi ketersediaan global ke Server Lisensi pusat (jika tidak memakai LICENSE_KEY scoped sync)
        if (!process.env.LICENSE_KEY) {
          try {
            const globCheck = await checkSlugAvailability(normalizedSub);
            if (!globCheck.available) {
              throw new Error(`Subdomain '${normalizedSub}' sudah terdaftar/digunakan di Server Lisensi pusat.`);
            }
          } catch (err: any) {
            if (err.message?.includes('Server Lisensi pusat')) throw err;
            console.warn(`[TenantService.updateTenant] Gagal cek global slug '${normalizedSub}':`, err.message);
          }
        }
      }
    }

    // Normalisasi & validasi custom_domain jika dikirim/diubah
    if (coreInput.custom_domain !== undefined) {
      const normalizedCustom = normalizeCustomDomainInput(coreInput.custom_domain);
      (coreInput as any).custom_domain = normalizedCustom;

      if (normalizedCustom && normalizedCustom !== existingTenant.custom_domain) {
        const customExists = await prisma.tenant.findFirst({
          where: {
            custom_domain: normalizedCustom,
            id: { not: tenantId }
          }
        });
        if (customExists) {
          throw new Error(`Custom domain '${normalizedCustom}' sudah digunakan oleh tenant lain.`);
        }
      }
    }

    // Helper to upsert settings into general Config table
    const upsertConfig = async (key: string, value: string) => {
      const existing = await prisma.config.findFirst({
        where: { tenant_id: tenantId, key }
      });
      if (existing) {
        await prisma.config.update({
          where: { id: existing.id },
          data: { value }
        });
      } else {
        await prisma.config.create({
          data: { tenant_id: tenantId, key, value }
        });
      }
    };

    if (print_header_lines !== undefined) {
      await upsertConfig('print_header_lines', JSON.stringify(print_header_lines));
    }
    if (logo_daerah_url !== undefined) {
      await upsertConfig('logo_daerah_url', logo_daerah_url || '');
    }
    if (address !== undefined) {
      await upsertConfig('address', address || '');
    }
    if (phone !== undefined) {
      await upsertConfig('phone', phone || '');
    }
    if (email !== undefined) {
      await upsertConfig('email', email || '');
    }
    if (website !== undefined) {
      await upsertConfig('website', website || '');
    }
    if (allow_manual_hadir_gate !== undefined) {
      await upsertConfig('ALLOW_MANUAL_HADIR_GATE', allow_manual_hadir_gate ? 'true' : 'false');
    }
    if (allow_attendance_staging_backfill !== undefined) {
      await upsertConfig('ALLOW_ATTENDANCE_STAGING_BACKFILL', allow_attendance_staging_backfill ? 'true' : 'false');
    }
    if (shift_jam_pelajaran !== undefined) {
      await upsertConfig('shift_jam_pelajaran', JSON.stringify(shift_jam_pelajaran));
      await syncJadwalKBMTimes(tenantId, prisma);
    }

    // Save tenant profile and official school identity fields in Sekolah.
    if (
      kepala_sekolah !== undefined ||
      nip_kepala !== undefined ||
      jenjang !== undefined ||
      kurikulum !== undefined ||
      durasi_smk !== undefined ||
      address !== undefined ||
      phone !== undefined ||
      email !== undefined ||
      website !== undefined ||
      nss !== undefined ||
      kode_sekolah !== undefined ||
      kelurahan !== undefined ||
      kecamatan !== undefined ||
      kota !== undefined ||
      provinsi !== undefined ||
      kode_pos !== undefined
    ) {
      const sekolah = await prisma.sekolah.findFirst({
        where: { tenant_id: tenantId }
      });
      if (sekolah) {
        await prisma.sekolah.update({
          where: { id: sekolah.id },
          data: {
            kepala_sekolah: kepala_sekolah !== undefined ? kepala_sekolah : undefined,
            nip_kepala: nip_kepala !== undefined ? nip_kepala : undefined,
            jenjang: jenjang !== undefined ? jenjang : undefined,
            kurikulum: kurikulum !== undefined ? kurikulum : undefined,
            durasi_smk: durasi_smk !== undefined ? durasi_smk : undefined,
            alamat: address !== undefined ? address : undefined,
            telepon: phone !== undefined ? phone : undefined,
            email: email !== undefined ? email : undefined,
            website: website !== undefined ? website : undefined,
            nss: nss !== undefined ? nss : undefined,
            kode_sekolah: kode_sekolah !== undefined ? kode_sekolah : undefined,
            kelurahan: kelurahan !== undefined ? kelurahan : undefined,
            kecamatan: kecamatan !== undefined ? kecamatan : undefined,
            kota: kota !== undefined ? kota : undefined,
            provinsi: provinsi !== undefined ? provinsi : undefined,
            kode_pos: kode_pos !== undefined ? kode_pos : undefined,
          }
        });
      } else {
        await prisma.sekolah.create({
          data: {
            tenant_id: tenantId,
            nama: existingTenant.name,
            kepala_sekolah: kepala_sekolah || '',
            nip_kepala: nip_kepala || '',
            jenjang: jenjang || null,
            kurikulum: kurikulum || 'MERDEKA',
            durasi_smk: durasi_smk || '3_TAHUN',
            alamat: address || null,
            telepon: phone || null,
            email: email || null,
            website: website || null,
            nss: nss || null,
            kode_sekolah: kode_sekolah || null,
            kelurahan: kelurahan || null,
            kecamatan: kecamatan || null,
            kota: kota || null,
            provinsi: provinsi || null,
            kode_pos: kode_pos || null,
          }
        });
      }
    }

    // Sync Kepala Sekolah to Struktur Organisasi & Sekolah table dynamically
    if (kepala_sekolah_guru_id !== undefined) {
      if (kepala_sekolah_guru_id) {
        const guru = await prisma.guru.findUnique({
          where: { id: kepala_sekolah_guru_id }
        });
        if (guru && guru.user_id) {
          // 1. Dapatkan atau buat posisi KEPALA_SEKOLAH
          let position = await prisma.organizationalPosition.findFirst({
            where: { tenant_id: tenantId, code: 'KEPALA_SEKOLAH' }
          });
          if (!position) {
            position = await prisma.organizationalPosition.create({
              data: {
                tenant_id: tenantId,
                name: 'Kepala Sekolah',
                code: 'KEPALA_SEKOLAH',
                scope_type: 'global',
                order: 5
              }
            });
          }

          // 2. Nonaktifkan penugasan Kepala Sekolah lama
          await prisma.organizationalAssignment.updateMany({
            where: {
              tenant_id: tenantId,
              position_id: position.id,
              is_active: true
            },
            data: { is_active: false }
          });

          // 3. Buat penugasan Kepala Sekolah baru
          await prisma.organizationalAssignment.create({
            data: {
              tenant_id: tenantId,
              position_id: position.id,
              user_id: guru.user_id,
              is_active: true
            }
          });

          // 4. Update data di table Sekolah agar sinkron
          const sekolah = await prisma.sekolah.findFirst({
            where: { tenant_id: tenantId }
          });
          if (sekolah) {
            await prisma.sekolah.update({
              where: { id: sekolah.id },
              data: {
                kepala_sekolah: guru.nama_guru,
                nip_kepala: guru.nip || '-'
              }
            });
          } else {
            await prisma.sekolah.create({
              data: {
                tenant_id: tenantId,
                nama: existingTenant.name,
                kepala_sekolah: guru.nama_guru,
                nip_kepala: guru.nip || '-'
              }
            });
          }
        }
      } else {
        // Jika diset ke kosong/null, nonaktifkan assignment kepsek aktif
        const position = await prisma.organizationalPosition.findFirst({
          where: { tenant_id: tenantId, code: 'KEPALA_SEKOLAH' }
        });
        if (position) {
          await prisma.organizationalAssignment.updateMany({
            where: {
              tenant_id: tenantId,
              position_id: position.id,
              is_active: true
            },
            data: { is_active: false }
          });
        }
        const sekolah = await prisma.sekolah.findFirst({
          where: { tenant_id: tenantId }
        });
        if (sekolah) {
          await prisma.sekolah.update({
            where: { id: sekolah.id },
            data: {
              kepala_sekolah: null,
              nip_kepala: null
            }
          });
        }
      }
    }

    const tenant = await prisma.tenant.update({
      where: { id: tenantId },
      data: coreInput,
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    // Invalidate AuthService tenant metadata cache agar login/refresh langsung mendapat gerbang_enabled & absensi_mode terbaru
    try {
      const { AuthService } = await import('../../auth/services/auth.service');
      AuthService.invalidateTenantMetaCache(tenantId);
    } catch {}

    if (input.name && input.name !== existingTenant.name) {
      await prisma.sekolah.updateMany({
        where: { tenant_id: tenantId },
        data: { nama: input.name }
      }).catch(() => {});
    }

    // Sinkronkan perubahan identitas/routing tenant ke Server Lisensi & Caddy
    let licenseSyncInfo: { synced: boolean; caddy_synced: boolean; message?: string } | undefined;
    const nameChanged = tenant.name !== existingTenant.name;
    const subdomainChanged = tenant.subdomain !== existingTenant.subdomain;
    const customDomainChanged = tenant.custom_domain !== existingTenant.custom_domain;
    const statusChanged = tenant.status !== existingTenant.status;

    if ((nameChanged || subdomainChanged || customDomainChanged || statusChanged) && process.env.LICENSE_KEY) {
      const sekolahRow = await prisma.sekolah.findFirst({
        where: { tenant_id: tenantId },
        select: { npsn: true }
      }).catch(() => null);

      const syncResult = await syncTenantMetadataToLicenseServer({
        server_license_key: process.env.LICENSE_KEY.trim(),
        deploy_scenario: getDeployScenario(),
        old_name: existingTenant.name,
        new_name: tenant.name,
        old_subdomain: existingTenant.subdomain,
        new_subdomain: tenant.subdomain,
        old_custom_domain: existingTenant.custom_domain,
        custom_domain: coreInput.custom_domain !== undefined ? tenant.custom_domain : undefined,
        status: tenant.status,
        npsn: sekolahRow?.npsn || null
      });

      if (syncResult.conflict) {
        // Rollback perubahan lokal agar tetap konsisten dengan Server Lisensi
        await prisma.tenant.update({
          where: { id: tenantId },
          data: {
            name: existingTenant.name,
            subdomain: existingTenant.subdomain,
            custom_domain: existingTenant.custom_domain,
            status: existingTenant.status
          }
        }).catch(() => {});
        if (nameChanged) {
          await prisma.sekolah.updateMany({
            where: { tenant_id: tenantId },
            data: { nama: existingTenant.name }
          }).catch(() => {});
        }
        throw new Error(syncResult.message || 'Subdomain atau custom domain sudah digunakan di Server Lisensi.');
      }

      licenseSyncInfo = {
        synced: syncResult.synced,
        caddy_synced: syncResult.caddy_synced,
        message: syncResult.message
      };
    }

    // Query configs to return freshly updated values
    const configs = await prisma.config.findMany({
      where: {
        tenant_id: tenantId,
        key: {
          in: [
            'print_header_lines',
            'logo_daerah_url',
            'address',
            'phone',
            'email',
            'website',
            'ALLOW_MANUAL_HADIR_GATE',
            'ALLOW_ATTENDANCE_STAGING_BACKFILL',
            'shift_jam_pelajaran',
          ]
        }
      }
    });

    const configMap = configs.reduce((acc, curr) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {} as Record<string, string>);

    let parsedLines: string[] = [];
    if (configMap['print_header_lines']) {
      try {
        parsedLines = JSON.parse(configMap['print_header_lines']);
      } catch (e) {
        parsedLines = [];
      }
    }

    let parsedShift: any = null;
    if (configMap['shift_jam_pelajaran']) {
      try {
        parsedShift = JSON.parse(configMap['shift_jam_pelajaran']);
      } catch (e) {
        parsedShift = null;
      }
    }

    // Resolve current hybrid kepala sekolah
    let currentKepsekNama = kepala_sekolah || null;
    let currentKepsekNip = nip_kepala || null;

    if (!currentKepsekNama) {
      try {
        const activeKepsekAssignment = await prisma.organizationalAssignment.findFirst({
          where: {
            tenant_id: tenantId,
            is_active: true,
            Position: {
              code: 'KEPALA_SEKOLAH'
            }
          },
          include: {
            User: {
              include: {
                Guru: true
              }
            }
          }
        }) as any;

        if (activeKepsekAssignment?.User?.Guru) {
          currentKepsekNama = activeKepsekAssignment.User.Guru.nama_guru;
          currentKepsekNip = activeKepsekAssignment.User.Guru.nip || '-';
        }
      } catch (e) {
        // safe ignore
      }
    }

    let sekolahAlamat = null;
    let sekolahTelepon = null;
    let sekolahEmail = null;
    let sekolahWebsite = null;
    let sekolahLogo = null;
    try {
      const sekolah = await prisma.sekolah.findFirst({
        where: { tenant_id: tenantId }
      });
      if (sekolah) {
        if (!currentKepsekNama) {
          currentKepsekNama = sekolah.kepala_sekolah;
          currentKepsekNip = sekolah.nip_kepala;
        }
        sekolahAlamat = sekolah.alamat;
        sekolahTelepon = sekolah.telepon;
        sekolahEmail = sekolah.email;
        sekolahWebsite = sekolah.website;
        sekolahLogo = sekolah.logo_url;
      }
    } catch (e) {
      // safe ignore
    }

    return {
      id: tenant.id,
      name: tenant.name,
      absensi_mode: tenant.absensi_mode,
      domain: tenant.subdomain, // Backward compatibility
      subdomain: tenant.subdomain,
      custom_domain: tenant.custom_domain,
      logo_url: tenant.logo_url || sekolahLogo || null,
      status: tenant.status,
      created_at: tenant.created_at,
      updated_at: tenant.updated_at,
      total_users: tenant._count.users,
      gerbang_enabled: tenant.gerbang_enabled !== false,
      jam_masuk_default: tenant.jam_masuk_default,
      jam_pulang_default: tenant.jam_pulang_default,
      toleransi_keterlambatan_menit: tenant.toleransi_keterlambatan_menit,
      deletion_requested_at: tenant.deletion_requested_at,
      
      // Inject these custom configs!
      logo_daerah_url: configMap['logo_daerah_url'] || null,
      address: (configMap['address'] && configMap['address'].trim() !== '') ? configMap['address'] : (sekolahAlamat || null),
      phone: (configMap['phone'] && configMap['phone'].trim() !== '') ? configMap['phone'] : (sekolahTelepon || null),
      email: (configMap['email'] && configMap['email'].trim() !== '') ? configMap['email'] : (sekolahEmail || null),
      website: (configMap['website'] && configMap['website'].trim() !== '') ? configMap['website'] : (sekolahWebsite || null),
      print_header_lines: parsedLines,
      allow_manual_hadir_gate: configMap['ALLOW_MANUAL_HADIR_GATE'] === 'true',
      allow_attendance_staging_backfill: configMap['ALLOW_ATTENDANCE_STAGING_BACKFILL'] === 'true',
      shift_jam_pelajaran: parsedShift,

      // Hybrid Kepala Sekolah values
      kepala_sekolah: currentKepsekNama || null,
      nip_kepala: currentKepsekNip || null,
      license_sync: licenseSyncInfo,
    } as any;
  }

  async deleteTenant(
    id: string,
    currentUser: UserPayload,
    confirmationName: string,
    force: boolean = false,
    onProgress?: (percentage: number, message: string) => void
  ): Promise<void> {
    if (currentUser.roleName !== 'SUPERADMIN' && currentUser.tenantId !== 'system') {
      throw new Error('Forbidden');
    }

    onProgress?.(10, 'Memvalidasi data & konfirmasi nama tenant...');
    const existingTenant = await prisma.tenant.findUnique({
      where: { id },
    });

    if (!existingTenant) {
      throw new Error('Tenant not found');
    }

    if (existingTenant.name !== confirmationName) {
      throw new Error('Invalid confirmation');
    }

    if (existingTenant.status === 'ACTIVE' && !force) {
      throw new Error('Cannot delete active tenant without force flag');
    }

    onProgress?.(20, 'Mencatat jejak audit penghapusan tenant...');
    auditLogService.logEvent({
      event_type: 'TENANT_DELETED_MANUAL',
      severity: 'CRITICAL',
      entity_type: 'TENANT',
      entity_id: id,
      tenant_id: id,
      user_id: currentUser.id,
      correlation_id: null,
      metadata: {
        tenant_name: existingTenant.name,
        status: existingTenant.status,
      },
    });

    const stages: Array<{ pct: number; label: string; models: string[] }> = [
      {
        pct: 35,
        label: 'Menghapus log presensi & aktivitas...',
        models: ['absenSiswa', 'absenGuru', 'sesiAbsensi', 'notificationLog', 'auditTrail'],
      },
      {
        pct: 55,
        label: 'Menghapus data nilai, rapor & jadwal KBM...',
        models: ['nilaiChangeLog', 'nilaiSiswa', 'raporSiswa', 'jadwalKBM', 'guruMapel', 'unitPengajaran'],
      },
      {
        pct: 72,
        label: 'Menghapus data siswa, guru, kelas & akun pengguna...',
        models: ['siswaAkademik', 'siswa', 'guru', 'kelas', 'user'],
      },
    ];

    await prisma.$transaction(
      async (tx) => {
        for (const stage of stages) {
          onProgress?.(stage.pct, stage.label);
          for (const modelKey of stage.models) {
            const delegate = (tx as any)[modelKey];
            if (delegate && typeof delegate.deleteMany === 'function') {
              await delegate.deleteMany({ where: { tenant_id: id } }).catch(() => {});
            }
          }
        }
        onProgress?.(85, 'Menghapus entitas utama tenant & relasi tersisa...');
        await tx.tenant.delete({
          where: { id },
        });
      },
      { timeout: 120000 }
    );

    if (existingTenant.subdomain) {
      onProgress?.(93, 'Mencabut domain & menyinkronkan Caddy di Server Lisensi...');
      const revokeRes = await revokeTenantOnLicenseServer(existingTenant.subdomain);
      if (!revokeRes.success) {
        console.warn(
          `[TenantService.deleteTenant] Tenant "${existingTenant.subdomain}" terhapus di DB lokal, namun gagal cabut domain di Server Lisensi: ${revokeRes.message}`
        );
      }
    }

    onProgress?.(100, 'Tenant berhasil dihapus permanen.');
  }

  async startDeleteTenantJob(
    id: string,
    currentUser: UserPayload,
    confirmationName: string,
    force: boolean = false
  ): Promise<{ jobId: string }> {
    if (currentUser.roleName !== 'SUPERADMIN' && currentUser.tenantId !== 'system') {
      throw new Error('Forbidden');
    }
    const existingTenant = await prisma.tenant.findUnique({ where: { id } });
    if (!existingTenant) throw new Error('Tenant not found');
    if (existingTenant.name !== confirmationName) throw new Error('Invalid confirmation');
    if (existingTenant.status === 'ACTIVE' && !force) {
      throw new Error('Cannot delete active tenant without force flag');
    }

    cleanupOldDeleteJobs();
    const jobId = crypto.randomUUID();
    const initialJob: TenantDeleteJobProgress = {
      jobId,
      tenantId: id,
      status: 'running',
      percentage: 5,
      message: 'Memulai penghapusan tenant...',
      updatedAt: Date.now(),
    };
    await saveDeleteJob(initialJob);

    void (async () => {
      try {
        await this.deleteTenant(id, currentUser, confirmationName, force, (pct, msg) => {
          void saveDeleteJob({
            jobId,
            tenantId: id,
            status: 'running',
            percentage: pct,
            message: msg,
            updatedAt: Date.now(),
          });
        });
        await saveDeleteJob({
          jobId,
          tenantId: id,
          status: 'completed',
          percentage: 100,
          message: 'Tenant berhasil dihapus permanen.',
          updatedAt: Date.now(),
        });
      } catch (err: any) {
        const errMsg = err?.message || 'Gagal menghapus tenant';
        await saveDeleteJob({
          jobId,
          tenantId: id,
          status: 'failed',
          percentage: 100,
          message: errMsg,
          error: errMsg,
          updatedAt: Date.now(),
        });
      }
    })();

    return { jobId };
  }

  async getDeleteTenantJobStatus(jobId: string): Promise<TenantDeleteJobProgress | null> {
    return loadDeleteJob(jobId);
  }

  async requestDeletion(tenantId: string, currentUser: UserPayload): Promise<TenantResponse> {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new Error('Tenant not found');

    if (currentUser.roleName === 'SUPERADMIN' || currentUser.tenantId === 'system') {
      // SUPERADMIN or Platform Staff can delete any tenant
    } else if (currentUser.roleName === 'ADMIN') {
      // ADMIN can only delete their own tenant
      if (currentUser.tenantId !== tenantId) {
        throw new Error('Forbidden');
      }
    } else {
      // USER and other roles cannot delete tenants
      throw new Error('Forbidden');
    }

    const updated = await prisma.tenant.update({
      where: { id: tenantId },
      data: {
        status: 'PENDING_DELETION',
        deletion_requested_at: new Date()
      },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      id: updated.id,
      name: updated.name,
      absensi_mode: updated.absensi_mode,
      domain: updated.subdomain, // Backward compatibility
      subdomain: updated.subdomain,
      custom_domain: updated.custom_domain,
      logo_url: updated.logo_url,
      status: updated.status,
      created_at: updated.created_at,
      updated_at: updated.updated_at,
      total_users: updated._count.users,
      gerbang_enabled: updated.gerbang_enabled !== false,
      jam_masuk_default: updated.jam_masuk_default,
      jam_pulang_default: updated.jam_pulang_default,
      toleransi_keterlambatan_menit: updated.toleransi_keterlambatan_menit,
      deletion_requested_at: updated.deletion_requested_at,
    };
  }

  async cancelDeletion(tenantId: string, currentUser: UserPayload): Promise<TenantResponse> {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new Error('Tenant not found');

    if (currentUser.roleName === 'SUPERADMIN' || currentUser.tenantId === 'system') {
      // SUPERADMIN or Platform Staff can cancel deletion for any tenant
    } else if (currentUser.roleName === 'ADMIN') {
      // ADMIN can only cancel deletion for their own tenant
      if (currentUser.tenantId !== tenantId) {
        throw new Error('Forbidden');
      }
    } else {
      // USER and other roles cannot cancel deletion
      throw new Error('Forbidden');
    }

    if (tenant.status !== 'PENDING_DELETION') {
      throw new Error('Tenant is not pending deletion');
    }

    const updated = await prisma.tenant.update({
      where: { id: tenantId },
      data: {
        status: 'ACTIVE',
        deletion_requested_at: null
      },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      id: updated.id,
      name: updated.name,
      absensi_mode: updated.absensi_mode,
      domain: updated.subdomain, // Backward compatibility
      subdomain: updated.subdomain,
      custom_domain: updated.custom_domain,
      logo_url: updated.logo_url,
      status: updated.status,
      created_at: updated.created_at,
      updated_at: updated.updated_at,
      total_users: updated._count.users,
      gerbang_enabled: updated.gerbang_enabled !== false,
      jam_masuk_default: updated.jam_masuk_default,
      jam_pulang_default: updated.jam_pulang_default,
      toleransi_keterlambatan_menit: updated.toleransi_keterlambatan_menit,
      deletion_requested_at: updated.deletion_requested_at,
    };
  }
}

export const tenantService = new TenantService();

export async function syncJadwalKBMTimes(tenantId: string, tx: any) {
  const config = await tx.config.findFirst({
    where: { tenant_id: tenantId, key: 'shift_jam_pelajaran' }
  });
  if (!config?.value) return;
  try {
    const shiftConfig = JSON.parse(config.value);
    const templates = await tx.jadwalKBM.findMany({
      where: { tenant_id: tenantId }
    });

    const SLOT_TIME: Record<number, { start: string; end: string }> = {
      1: { start: "07:00", end: "07:45" },
      2: { start: "07:45", end: "08:30" },
      3: { start: "08:30", end: "09:15" },
      4: { start: "09:35", end: "10:20" },
      5: { start: "10:20", end: "11:05" },
      6: { start: "11:05", end: "11:50" },
      7: { start: "12:30", end: "13:15" },
      8: { start: "13:15", end: "14:00" },
      9: { start: "14:00", end: "14:45" },
      10: { start: "14:45", end: "15:30" },
    };

    for (const temp of templates) {
      const assignedShiftId = shiftConfig.class_assignments?.[temp.kelas_id] || 'pagi';
      const shift = shiftConfig.shifts?.find((s: any) => s.id === assignedShiftId) || shiftConfig.shifts?.[0];
      let start = temp.jam_mulai;
      let end = temp.jam_selesai;
      if (shift) {
        const slot = shift.slots?.find((sl: any) => sl.slot === temp.slot_index);
        if (slot) {
          start = slot.start;
          end = slot.end;
        }
      } else {
        const fallback = SLOT_TIME[temp.slot_index];
        if (fallback) {
          start = fallback.start;
          end = fallback.end;
        }
      }

      if (start !== temp.jam_mulai || end !== temp.jam_selesai) {
        await tx.jadwalKBM.update({
          where: { id: temp.id },
          data: { jam_mulai: start, jam_selesai: end }
        });
      }
    }
  } catch (e) {
    console.error('Failed to sync jadwal template times during shift update', e);
  }
}
