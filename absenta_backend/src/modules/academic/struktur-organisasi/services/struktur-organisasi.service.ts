import { prisma } from '@/utils/prisma';
import { STRUKTUR_CAPABILITIES } from '@/config/position-capabilities';
import { DEFAULT_STRUKTUR_ORGANISASI } from '@/config/organization-structure';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { CacheService } from '@/utils/cache.service';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { CACHE_KEYS } from '@/constants/cache-keys';

// SSOT daftar jabatan yang mendukung multi-personel (1 Leader + banyak Staf/Operator)
const MULTI_STAFF_POSITION_CODES = new Set<string>([
  'KURIKULUM',
  'KESISWAAN',
  'HUBIN',
  'SARPRAS',
  'BKK',
  'BENDAHARA_BOS',
  'BENDAHARA_BOPD',
  'BPBK',
  'GERBANG',
  'PETUGAS_ABSENSI',
  'PEMBINA_ESKUL',
  'TU_PERSURATAN',
  'TU_KEUANGAN',
  'TU_KEPEGAWAIAN',
  'TU_SARPRAS',
  'TU_KESISWAAN',
  'TU_PERPUSTAKAAN',
  'TU_KURIKULUM',
  'TU_HUMAS',
  'TU_IT',
  'TU_LAYANAN_KHUSUS',
  'KETUA_PEMBINA_TARUNA',
  'PEMBINA_TARUNA',
]);

export interface CreateStrukturInput {
  kode: string;
  nama: string;
  deskripsi?: string;
  scope: string;
  kelas_id?: string | null;
}

export interface UpdateStrukturInput {
  kode?: string;
  nama?: string;
  deskripsi?: string;
  scope?: string;
  kelas_id?: string | null;
  is_active?: boolean;
}

export interface AssignGuruInput {
  guru_id: string;
  struktur_id: string;
  start_date?: Date;
  end_date?: Date;
  kelas_id?: string | null;
  unit_id?: string | null;
  jenis_kegiatan_id?: string | null;
  is_leader?: boolean;
  assignment_flag?: string | null;
  custom_title?: string | null;
  replace_assignment_id?: string | null;
  tahun_pelajaran_id?: string | null;
}

export interface AssignSiswaInput {
  siswa_id: string;
  struktur_id: string;
  kelas_id?: string;
  start_date?: Date;
  end_date?: Date;
  unit_id?: string | null;
  tahun_pelajaran_id?: string | null;
}

export class StrukturOrganisasiService {
  async isUserAuthorizedForPosition(userId: string, positionId: string, tenantId: string): Promise<boolean> {
    // 1. Check Global Admin Capability
    const isAdmin = await authorizationService.hasUserPermission(userId, 'academic.structures.update');
    if (isAdmin) return true;

    // 2. Check Contextual Ownership (Active Assignment)
    const assignment = await prisma.organizationalAssignment.findFirst({
      where: {
        position_id: positionId,
        user_id: userId,
        is_active: true,
        tenant_id: tenantId,
      },
    });

    return !!assignment;
  }

  private async invalidateUsersByPosition(tenantId: string, positionId: string) {
    const assigns = await prisma.organizationalAssignment.findMany({
      where: { position_id: positionId, is_active: true },
      select: { user_id: true },
    });
    const userIds = Array.from(new Set(assigns.map((a) => String(a.user_id)).filter(Boolean)));
    await cacheInvalidationService.invalidateStrukturTree(tenantId, userIds);
  }

  async getTree(tenantId: string, tahunPelajaranId?: string) {
    let targetTpId = tahunPelajaranId || null;
    if (!targetTpId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      targetTpId = activeTp?.id || null;
    }

    const cacheKey = `${CACHE_KEYS.ACADEMIC.STRUKTUR_TREE(tenantId)}:${targetTpId || 'all'}`;
    const cached = await CacheService.getInstance().get<any>(cacheKey);
    if (cached && cached['BENDAHARA_BOS'] && cached['BENDAHARA_BOPD']) return cached;

    let list = await prisma.organizationalPosition.findMany({
      where: { tenant_id: tenantId, is_active: true },
      orderBy: { order: 'asc' },
      include: {
        organizationalAssigns: {
          where: {
            is_active: true,
            ...(targetTpId
              ? {
                  OR: [
                    { tahun_pelajaran_id: targetTpId },
                    { tahun_pelajaran_id: null },
                  ],
                }
              : {}),
          },
          orderBy: { updated_at: 'desc' },
          include: {
            User: {
              include: {
                Guru: { select: { id: true, nama_guru: true, nip: true, foto: true } },
                Siswa: { select: { id: true, nama_siswa: true, nis: true, foto: true } },
              },
            },
            Unit: { select: { id: true, nama: true, singkatan: true, kode: true } },
            Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
            TahunPelajaran: { select: { id: true, tahun: true } },
          },
        },
      },
    }) as any[];

    // Self-healing: pastikan posisi baru selalu ada di database tenant
    const selfHealingDefs = [
      { code: 'BENDAHARA_BOS', name: 'Bendahara BOS', scope_type: 'global', unit_type: 'admin', order: 13 },
      { code: 'BENDAHARA_BOPD', name: 'Bendahara BOPD', scope_type: 'global', unit_type: 'admin', order: 13 },
      { code: 'KETUA_PEMBINA_TARUNA', name: 'Ketua Pembina Taruna', scope_type: 'global', unit_type: 'student', order: 50 },
      { code: 'PEMBINA_TARUNA', name: 'Pembina Ketarunaan', scope_type: 'global', unit_type: 'student', order: 51 },
      { code: 'TU_KESISWAAN', name: 'Staf Adm. Kesiswaan', scope_type: 'global', unit_type: 'student', order: 19 },
      { code: 'TU_PERPUSTAKAAN', name: 'Staf Perpustakaan', scope_type: 'global', unit_type: 'facility', order: 19 },
      { code: 'TU_KURIKULUM', name: 'Staf Adm. Kurikulum', scope_type: 'global', unit_type: 'academic', order: 19 },
      { code: 'TU_HUMAS', name: 'Staf Humas & Front Office', scope_type: 'global', unit_type: 'admin', order: 19 },
      { code: 'TU_IT', name: 'Teknisi IT & Operator CBT', scope_type: 'global', unit_type: 'facility', order: 19 },
      { code: 'TU_LAYANAN_KHUSUS', name: 'Petugas Layanan Khusus', scope_type: 'global', unit_type: 'facility', order: 19 },
    ];
    for (const def of selfHealingDefs) {
      if (!list.some(p => p.code === def.code)) {
        try {
          const newPos = await prisma.organizationalPosition.create({
            data: {
              tenant_id: tenantId,
              code: def.code,
              name: def.name,
              scope_type: def.scope_type,
              unit_type: def.unit_type,
              order: def.order,
              is_active: true,
            },
            include: {
              organizationalAssigns: {
                where: {
                  is_active: true,
                  ...(targetTpId
                    ? {
                        OR: [
                          { tahun_pelajaran_id: targetTpId },
                          { tahun_pelajaran_id: null },
                        ],
                      }
                    : {}),
                },
                include: {
                  User: {
                    include: {
                      Guru: { select: { id: true, nama_guru: true, nip: true, foto: true } },
                      Siswa: { select: { id: true, nama_siswa: true, nis: true, foto: true } },
                    },
                  },
                  Unit: { select: { id: true, nama: true, singkatan: true, kode: true } },
                  Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
                  TahunPelajaran: { select: { id: true, tahun: true } },
                },
              },
            },
          });
          await this.seedCapabilitiesForPosition(newPos.id, newPos.code);
          list.push(newPos);
        } catch (err) {
          // Abaikan jika race condition terjadi
        }
      }
    }

    // Fetch master data for auto-filling required slots
    const allJurusans = await prisma.jurusan.findMany({ 
      where: { tenant_id: tenantId },
      select: { id: true, nama: true, singkatan: true, kode: true }
    });
    
    const allKelas = await prisma.kelas.findMany({
      where: { 
        tenant_id: tenantId,
        is_active: true
      },
      orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }],
      select: { id: true, nama_kelas: true, tingkat: true }
    });

    const allEskuls = await prisma.jenisKegiatanMaster.findMany({
      where: { tenant_id: tenantId, tipe: 'ESKUL', aktif: true },
      select: {
        id: true,
        nama: true,
        jurusan_id: true,
        Jurusan: { select: { id: true, kode: true, singkatan: true, nama: true } },
      }
    });
    allEskuls.sort((a, b) => {
      const isAOsis = a.nama.toUpperCase().includes('OSIS');
      const isBOsis = b.nama.toUpperCase().includes('OSIS');
      if (isAOsis && !isBOsis) return -1;
      if (!isAOsis && isBOsis) return 1;
      return a.nama.localeCompare(b.nama);
    });

    const grouped: Record<string, any[]> = {};
    for (const pos of list) {
      if (!grouped[pos.code]) grouped[pos.code] = [];
      
      const assignments = pos.organizationalAssigns;
      const members = assignments.map((a: any) => {
        let name = 'Unknown';
        let details = '';
        if (a.User?.Guru) {
          name = a.User.Guru.nama_guru;
          details = a.User.Guru.nip ? `NIP: ${a.User.Guru.nip}` : 'GURU';
        } else if (a.User?.Siswa) {
          name = a.User.Siswa.nama_siswa;
          details = a.User.Siswa.nis ? `NIS: ${a.User.Siswa.nis}` : 'SISWA';
        }

        return {
          id: a.id,
          userId: a.user_id,
          unit_id: a.unit_id,
          kelas_id: a.kelas_id,
          jenis_kegiatan_id: a.jenis_kegiatan_id,
          tahun_pelajaran_id: a.tahun_pelajaran_id,
          tahun_pelajaran_name: a.TahunPelajaran?.tahun || null,
          tingkat: a.Kelas?.tingkat || null,
          unit_kode: a.Unit?.singkatan || a.Unit?.kode || a.Kelas?.nama_kelas || null,
          type: a.User?.Guru ? 'GURU' : 'SISWA',
          name,
          details,
          foto: a.User?.Guru?.foto || a.User?.Siswa?.foto || null,
          is_leader: a.is_leader ?? false,
          assignment_flag: a.assignment_flag || null,
          custom_title: a.custom_title || null,
          updated_at: a.updated_at,
          structId: pos.id,
          structName: pos.name,
        };
      });

      // Prioritize assignments explicitly assigned to target academic year over unscoped (null) assignments,
      // and sort by newest updated_at first
      members.sort((a: any, b: any) => {
        if (targetTpId) {
          const aMatch = a.tahun_pelajaran_id === targetTpId ? 1 : 0;
          const bMatch = b.tahun_pelajaran_id === targetTpId ? 1 : 0;
          if (aMatch !== bMatch) return bMatch - aMatch;
        }
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      });

      // INTELLIGENT AUTO-FILLING LOGIC
      // If position requires context (KAPROG, KABENG, WALIKELAS, etc.), ensure ALL entities are represented
      if (['KAPROG', 'KABENG', 'TOOLMAN'].includes(pos.code)) {
        // Create a node for EACH Jurusan
        for (const jurusan of allJurusans) {
          const assignedMember = members.find((m: any) => m.unit_id === jurusan.id);
          grouped[pos.code].push({
            id: pos.id,
            kode: pos.code,
            nama: pos.name,
            deskripsi: null,
            parent_id: null,
            scope: pos.scope_type,
            unit_id: jurusan.id, // Direct binding to Jurusan
            unit_name: jurusan.nama,
            unit_kode: jurusan.singkatan || jurusan.kode,
            members: assignedMember ? [assignedMember] : [], // Empty array means "BELUM DI-SET"
          });
        }
      } else if (['WALIKELAS', 'PETUGAS_KELAS'].includes(pos.code)) {
        // Create a node for EACH Kelas with STRICT NO FALLBACK (SSOT with table view)
        for (const kelas of allKelas) {
          // Strictly find assignment matching kelas_id and targetTpId (no fallback to other years or null)
          const assignedMember = members.find((m: any) => {
            if (m.kelas_id !== kelas.id) return false;
            if (targetTpId && m.tahun_pelajaran_id !== targetTpId) return false;
            return true;
          });
          grouped[pos.code].push({
            id: pos.id,
            kode: pos.code,
            nama: pos.name,
            deskripsi: null,
            parent_id: null,
            scope: pos.scope_type,
            kelas_id: kelas.id,
            kelas_name: kelas.nama_kelas,
            tingkat: kelas.tingkat,
            members: assignedMember ? [assignedMember] : [],
          });
        }
      } else if (pos.code === 'PEMBINA_ESKUL') {
        // Create a node for EACH Eskul
        for (const eskul of allEskuls) {
          const assignedMembers = members.filter((m: any) => m.jenis_kegiatan_id === eskul.id);
          grouped[pos.code].push({
            id: pos.id,
            kode: pos.code,
            nama: pos.name,
            deskripsi: null,
            parent_id: null,
            scope: pos.scope_type,
            jenis_kegiatan_id: eskul.id,
            eskul_name: eskul.nama,
            jurusan_id: eskul.jurusan_id || null,
            jurusan_kode: eskul.Jurusan?.kode || eskul.Jurusan?.singkatan || null,
            members: assignedMembers,
          });
        }
      } else {
        // Regular positions (Kepsek, Waka, Bendahara, etc.)
        const isMultiStaffRole = MULTI_STAFF_POSITION_CODES.has(pos.code);
        let finalMembers = members;
        // For single-holder roles (like KEPALA_SEKOLAH), if there's an assignment for target TP, filter out legacy null assignments
        if (!isMultiStaffRole && targetTpId && members.some((m: any) => m.tahun_pelajaran_id === targetTpId)) {
          finalMembers = members.filter((m: any) => m.tahun_pelajaran_id === targetTpId);
        }
        grouped[pos.code].push({
          id: pos.id,
          kode: pos.code,
          nama: pos.name,
          deskripsi: null,
          parent_id: null,
          scope: pos.scope_type,
          members: finalMembers,
        });
      }
    }

    await CacheService.getInstance().set(cacheKey, grouped, 300);
    return grouped;
  }

  async findAll(tenantId: string, filters: { is_active?: boolean; search?: string }) {
    const where: any = { tenant_id: tenantId };
    if (filters.is_active !== undefined) where.is_active = filters.is_active;
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { code: { contains: filters.search, mode: 'insensitive' } },
        { scope_type: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    return prisma.organizationalPosition.findMany({
      where,
      orderBy: { order: 'asc' },
      include: {
        _count: { select: { organizationalAssigns: true, organizationalCaps: true } },
      },
    });
  }

  async findById(tenantId: string, id: string) {
    return prisma.organizationalPosition.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        organizationalCaps: { select: { permission_id: true, conditions: true } },
        organizationalAssigns: {
          where: { is_active: true },
          include: {
            User: {
              include: {
                Guru: true,
                Siswa: true
              }
            }
          }
        },
        _count: { select: { organizationalAssigns: true, organizationalCaps: true } },
      },
    });
  }

  async create(tenantId: string, input: CreateStrukturInput) {
    const code = String(input.kode || '').trim().toUpperCase();
    const name = String(input.nama || '').trim();
    const scope_type = String(input.scope || '').trim();
    const unit_type = input.kelas_id ? 'kelas' : null;
    if (!code || !name || !scope_type) throw new Error('kode, nama, scope are required');

    const created = await prisma.organizationalPosition.create({
      data: {
        tenant_id: tenantId,
        code,
        name,
        scope_type,
        unit_type,
        is_active: true,
        updated_at: new Date(),
      },
    });

    // Auto-seed capabilities if code matches a standard code
    if ((STRUKTUR_CAPABILITIES as any)[code]) {
      await this.seedCapabilitiesForPosition(created.id, code);
    }

    await cacheInvalidationService.invalidateStrukturTree(tenantId);
    return created;
  }

  async update(tenantId: string, id: string, input: UpdateStrukturInput) {
    const existing = await prisma.organizationalPosition.findFirst({
      where: { id, tenant_id: tenantId },
      select: { id: true },
    });
    if (!existing) throw new Error('Struktur not found');

    const updated = await prisma.organizationalPosition.update({
      where: { id },
      data: {
        code: input.kode !== undefined ? String(input.kode).trim().toUpperCase() : undefined,
        name: input.nama !== undefined ? String(input.nama).trim() : undefined,
        scope_type: input.scope !== undefined ? String(input.scope).trim() : undefined,
        unit_type: input.kelas_id !== undefined ? (input.kelas_id ? 'kelas' : null) : undefined,
        is_active: input.is_active !== undefined ? Boolean(input.is_active) : undefined,
        updated_at: new Date(),
      },
    });

    await this.invalidateUsersByPosition(tenantId, id);
    return updated;
  }

  async delete(tenantId: string, id: string) {
    const existing = await prisma.organizationalPosition.findFirst({
      where: { id, tenant_id: tenantId },
      select: { id: true },
    });
    if (!existing) throw new Error('Struktur not found');

    await this.invalidateUsersByPosition(tenantId, id);
    await prisma.organizationalPosition.delete({ where: { id } });
  }

  async getPermissions(tenantId: string, strukturId: string) {
    const position = await prisma.organizationalPosition.findFirst({
      where: { id: strukturId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!position) throw new Error('Struktur not found');

    const perms = await prisma.organizationalCapability.findMany({
      where: { position_id: strukturId },
      select: { permission_id: true },
    });
    return perms.map((p) => String(p.permission_id));
  }

  async updatePermissions(tenantId: string, strukturId: string, permissionIds: string[]) {
    const position = await prisma.organizationalPosition.findFirst({
      where: { id: strukturId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!position) throw new Error('Struktur not found');

    const caps = Array.from(new Set((permissionIds || []).map((x) => String(x)).filter(Boolean)));
    await prisma.$transaction(async (tx) => {
      await tx.organizationalCapability.deleteMany({
        where: {
          position_id: strukturId,
          ...(caps.length > 0 ? { permission_id: { notIn: caps } } : {}),
        },
      });

      if (caps.length > 0) {
        await tx.organizationalCapability.createMany({
          data: caps.map((permission_id) => ({ position_id: strukturId, permission_id })),
          skipDuplicates: true,
        });
      }

      await tx.organizationalPosition.update({
        where: { id: strukturId },
        data: { updated_at: new Date() },
      });
    });

    await this.invalidateUsersByPosition(tenantId, strukturId);
    return this.getPermissions(tenantId, strukturId);
  }

  async distributePermissions(tenantId: string, strukturId: string) {
    const source = await prisma.organizationalPosition.findFirst({
      where: { id: strukturId, tenant_id: tenantId },
      select: { id: true, scope_type: true },
    });
    if (!source) throw new Error('Struktur not found');

    const sourceCaps = await prisma.organizationalCapability.findMany({
      where: { position_id: strukturId },
      select: { permission_id: true },
    });
    const caps = Array.from(new Set(sourceCaps.map((c) => String(c.permission_id)).filter(Boolean)));

    const targets = await prisma.organizationalPosition.findMany({
      where: { tenant_id: tenantId, scope_type: source.scope_type },
      select: { id: true },
    });

    await prisma.$transaction(async (tx) => {
      for (const t of targets) {
        await tx.organizationalCapability.deleteMany({ where: { position_id: t.id } });
        if (caps.length > 0) {
          await tx.organizationalCapability.createMany({
            data: caps.map((permission_id) => ({ position_id: t.id, permission_id })),
            skipDuplicates: true,
          });
        }
        await tx.organizationalPosition.update({
          where: { id: t.id },
          data: { updated_at: new Date() },
        });
      }
    });

    await Promise.all(targets.map((t) => this.invalidateUsersByPosition(tenantId, t.id)));
    return { affected: targets.length };
  }

  async assignGuru(tenantId: string, input: AssignGuruInput) {
    const guru = await prisma.guru.findFirst({
      where: { id: input.guru_id, tenant_id: tenantId },
      select: { user_id: true },
    });
    if (!guru?.user_id) throw new Error('Guru not found');

    const position = await prisma.organizationalPosition.findFirst({
      where: { id: input.struktur_id, tenant_id: tenantId },
      select: { id: true, code: true },
    });
    if (!position) throw new Error('Struktur not found');

    // [LAPIS 1: Conflict of Interest prevention]
    // Mencegah user dengan role global ADMIN ditunjuk sebagai Bendahara Koperasi
    const userWithRole = await prisma.user.findUnique({
      where: { id: guru.user_id },
      include: { Role: true }
    });
    if (userWithRole?.Role?.name === 'ADMIN' && position.code === 'BENDAHARA_KOPERASI') {
      throw new Error('User dengan role ADMIN Sekolah tidak boleh ditunjuk sebagai Bendahara Koperasi untuk menghindari Conflict of Interest.');
    }

    // [PROFESSIONAL VALIDATION] Ensure unit_id or kelas_id or jenis_kegiatan_id is provided for specific roles
    const needsUnit = ['KAPROG', 'KABENG', 'TOOLMAN'].includes(position.code);
    const needsKelas = ['WALIKELAS'].includes(position.code);
    const needsEskul = ['PEMBINA_ESKUL'].includes(position.code);

    if (needsUnit && !input.unit_id) {
      throw new Error(`Jabatan ${position.code} wajib memilih Jurusan/Unit Kerja.`);
    }
    if (needsKelas && !input.kelas_id) {
      throw new Error(`Jabatan ${position.code} wajib memilih Kelas.`);
    }
    if (needsEskul && !input.jenis_kegiatan_id) {
      throw new Error(`Jabatan ${position.code} wajib memilih Ekstrakurikuler.`);
    }

    let tahunPelajaranId = input.tahun_pelajaran_id || null;
    if (!tahunPelajaranId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      tahunPelajaranId = activeTp?.id || null;
    }

    let targetExistingId: string | null = null;
    if (input.replace_assignment_id) {
      const oldAssignment = await prisma.organizationalAssignment.findFirst({
        where: {
          id: input.replace_assignment_id,
          tenant_id: tenantId,
          position_id: input.struktur_id,
          is_active: true,
        },
        select: { id: true, user_id: true },
      });

      if (oldAssignment) {
        if (oldAssignment.user_id !== guru.user_id) {
          await prisma.organizationalAssignment.update({
            where: { id: oldAssignment.id },
            data: { is_active: false, end_date: new Date(), updated_at: new Date() },
          });
          await cacheInvalidationService.invalidateStrukturTree(tenantId, String(oldAssignment.user_id));
        } else {
          targetExistingId = oldAssignment.id;
        }
      }
    }

    const existing = targetExistingId
      ? { id: targetExistingId }
      : await prisma.organizationalAssignment.findFirst({
          where: {
            tenant_id: tenantId,
            position_id: input.struktur_id,
            user_id: guru.user_id,
            kelas_id: input.kelas_id || null,
            unit_id: input.unit_id || null,
            jenis_kegiatan_id: input.jenis_kegiatan_id || null,
            ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
          },
          select: { id: true },
        });

    const isMultiStaffRole = MULTI_STAFF_POSITION_CODES.has(position.code);

    const kelasId = input.kelas_id ? String(input.kelas_id) : null;
    const unitId = input.unit_id ? String(input.unit_id) : null;

    // [IDEMPOTENSI & CONSTRAINT KAPROG / KABENG / TOOLMAN] 1 Jurusan = 1 Pejabat & 1 Guru = 1 Unit Kerja
    if (['KAPROG', 'KABENG', 'TOOLMAN'].includes(position.code) && unitId) {
      // 1. Menonaktifkan pejabat terdahulu pada unit/jurusan yang sama
      const previousAssignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          position_id: input.struktur_id,
          unit_id: unitId,
          user_id: { not: guru.user_id },
          ...(tahunPelajaranId ? { OR: [{ tahun_pelajaran_id: tahunPelajaranId }, { tahun_pelajaran_id: null }] } : {}),
          is_active: true,
        },
        select: { id: true, user_id: true }
      });

      if (previousAssignments.length > 0) {
        await prisma.organizationalAssignment.updateMany({
          where: { id: { in: previousAssignments.map(p => p.id) } },
          data: { is_active: false, end_date: new Date(), updated_at: new Date() }
        });
        const prevUserIds = previousAssignments.map(p => String(p.user_id)).filter(Boolean);
        await cacheInvalidationService.invalidateStrukturTree(tenantId, prevUserIds);
      }

      // 2. Menonaktifkan penugasan pejabat ini di jurusan/unit kerja LAIN untuk posisi yang sama
      const otherAssignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          position_id: input.struktur_id,
          user_id: guru.user_id,
          unit_id: { not: unitId },
          is_active: true,
        },
        select: { id: true }
      });

      if (otherAssignments.length > 0) {
        await prisma.organizationalAssignment.updateMany({
          where: { id: { in: otherAssignments.map(o => o.id) } },
          data: { is_active: false, end_date: new Date(), updated_at: new Date() }
        });
      }
    }

    // [IDEMPOTENSI & CONSTRAINT WALI KELAS] Seperti Petugas Kelas: 1 Kelas = 1 Wali Kelas & 1 Guru = 1 Kelas Wali
    if (position.code === 'WALIKELAS' && kelasId) {
      // 1. Menonaktifkan Wali Kelas terdahulu pada kelas yang sama
      const previousAssignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          position_id: input.struktur_id,
          kelas_id: kelasId,
          user_id: { not: guru.user_id },
          ...(tahunPelajaranId ? { OR: [{ tahun_pelajaran_id: tahunPelajaranId }, { tahun_pelajaran_id: null }] } : {}),
          is_active: true,
        },
        select: { id: true, user_id: true }
      });

      if (previousAssignments.length > 0) {
        await prisma.organizationalAssignment.updateMany({
          where: { id: { in: previousAssignments.map(p => p.id) } },
          data: { is_active: false, end_date: new Date(), updated_at: new Date() }
        });
        const prevUserIds = previousAssignments.map(p => String(p.user_id)).filter(Boolean);
        await cacheInvalidationService.invalidateStrukturTree(tenantId, prevUserIds);
      }

      // 2. Menonaktifkan penugasan WALIKELAS guru ini di kelas-kelas LAIN
      const otherAssignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          position_id: input.struktur_id,
          user_id: guru.user_id,
          kelas_id: { not: kelasId },
          is_active: true,
        },
        select: { id: true }
      });

      if (otherAssignments.length > 0) {
        await prisma.organizationalAssignment.updateMany({
          where: { id: { in: otherAssignments.map(o => o.id) } },
          data: { is_active: false, end_date: new Date(), updated_at: new Date() }
        });
      }
    }

    if (!isMultiStaffRole && position.code !== 'WALIKELAS') {
      await prisma.organizationalAssignment.updateMany({
        where: {
          tenant_id: tenantId,
          position_id: input.struktur_id,
          unit_id: input.unit_id || null,
          kelas_id: input.kelas_id || null,
          jenis_kegiatan_id: input.jenis_kegiatan_id || null,
          ...(tahunPelajaranId ? { OR: [{ tahun_pelajaran_id: tahunPelajaranId }, { tahun_pelajaran_id: null }] } : {}),
          is_active: true,
          NOT: { user_id: guru.user_id }
        },
        data: { is_active: false, end_date: new Date(), updated_at: new Date() }
      });
    }

    // [IDEMPOTENSI LEADER / KOORDINATOR] Jika guru ini diset sebagai is_leader: true, reset leader lain pada posisi & unit/eskul yang sama
    if (input.is_leader) {
      await prisma.organizationalAssignment.updateMany({
        where: {
          tenant_id: tenantId,
          position_id: input.struktur_id,
          unit_id: input.unit_id || null,
          kelas_id: input.kelas_id || null,
          jenis_kegiatan_id: input.jenis_kegiatan_id || null,
          ...(tahunPelajaranId ? { OR: [{ tahun_pelajaran_id: tahunPelajaranId }, { tahun_pelajaran_id: null }] } : {}),
          is_leader: true,
          NOT: { user_id: guru.user_id },
        },
        data: { is_leader: false, updated_at: new Date() },
      });
    }

    if (existing) {
      const updated = await prisma.organizationalAssignment.update({
        where: { id: existing.id },
        data: {
          is_active: true,
          is_leader: input.is_leader !== undefined ? Boolean(input.is_leader) : undefined,
          assignment_flag: input.assignment_flag !== undefined ? input.assignment_flag : undefined,
          custom_title: input.custom_title !== undefined ? input.custom_title : undefined,
          tahun_pelajaran_id: tahunPelajaranId,
          start_date: input.start_date || new Date(),
          end_date: input.end_date || null,
          kelas_id: input.kelas_id || null,
          unit_id: input.unit_id || null,
          jenis_kegiatan_id: input.jenis_kegiatan_id || null,
          updated_at: new Date(),
        },
      });

      await cacheInvalidationService.invalidateStrukturTree(tenantId, String(guru.user_id));
      return updated;
    }

    const created = await prisma.organizationalAssignment.create({
      data: {
        tenant_id: tenantId,
        position_id: input.struktur_id,
        user_id: guru.user_id,
        kelas_id: input.kelas_id || null,
        unit_id: input.unit_id || null,
        jenis_kegiatan_id: input.jenis_kegiatan_id || null,
        tahun_pelajaran_id: tahunPelajaranId,
        is_active: true,
        is_leader: Boolean(input.is_leader),
        assignment_flag: input.assignment_flag || null,
        custom_title: input.custom_title || null,
        start_date: input.start_date || new Date(),
        end_date: input.end_date || null,
        updated_at: new Date(),
      } as any,
    });

    await cacheInvalidationService.invalidateStrukturTree(tenantId, String(guru.user_id));
    if (position.code === 'BPBK') {
      const { BpbkPlotingService } = await import('@/modules/bpbk/services/sub/bpbk-ploting.service');
      await BpbkPlotingService.invalidateScopeCache(tenantId);
    }
    return created;
  }

  async removeGuru(tenantId: string, guruId: string, strukturId: string) {
    // [SMART REMOVAL] Check if guruId is actually an Assignment ID first
    const directAssignment = await prisma.organizationalAssignment.findFirst({
      where: { id: guruId, tenant_id: tenantId },
      include: {
        Position: {
          select: { code: true }
        }
      }
    });

    if (directAssignment) {
      await prisma.organizationalAssignment.update({
        where: { id: directAssignment.id },
        data: { is_active: false, end_date: new Date(), updated_at: new Date() }
      });

      await cacheInvalidationService.invalidateStrukturTree(tenantId, String(directAssignment.user_id));
      if (directAssignment.Position?.code === 'BPBK') {
        const { BpbkPlotingService } = await import('@/modules/bpbk/services/sub/bpbk-ploting.service');
        await BpbkPlotingService.invalidateScopeCache(tenantId);
      }
      return;
    }

    // Fallback to legacy behavior (By Guru ID)
    const guru = await prisma.guru.findFirst({
      where: { id: guruId, tenant_id: tenantId },
      select: { user_id: true },
    });
    if (!guru?.user_id) return;

    await prisma.organizationalAssignment.updateMany({
      where: {
        tenant_id: tenantId,
        position_id: strukturId,
        user_id: guru.user_id,
        is_active: true
      },
      data: { is_active: false, end_date: new Date(), updated_at: new Date() },
    });

    await cacheInvalidationService.invalidateStrukturTree(tenantId, String(guru.user_id));
  }

  async assignSiswa(tenantId: string, input: AssignSiswaInput) {
    const siswa = await prisma.siswa.findFirst({
      where: { id: input.siswa_id, tenant_id: tenantId },
      select: { user_id: true },
    });
    if (!siswa?.user_id) throw new Error('Siswa not found');

    const position = await prisma.organizationalPosition.findFirst({
      where: { id: input.struktur_id, tenant_id: tenantId },
      select: { id: true, code: true },
    });
    if (!position) throw new Error('Struktur not found');

    // [PROFESSIONAL VALIDATION] Ensure unit_id or kelas_id is provided for specific roles
    const needsUnit = ['KAPROG', 'KABENG', 'TOOLMAN'].includes(position.code);
    const needsKelas = ['WALIKELAS', 'PETUGAS_KELAS'].includes(position.code);

    if (needsUnit && !input.unit_id) {
      throw new Error(`Jabatan ${position.code} wajib memilih Jurusan/Unit Kerja.`);
    }
    if (needsKelas && !input.kelas_id) {
      throw new Error(`Jabatan ${position.code} wajib memilih Kelas.`);
    }

    const kelasId = input.kelas_id ? String(input.kelas_id) : null;

    let tahunPelajaranId = input.tahun_pelajaran_id || null;
    if (!tahunPelajaranId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      tahunPelajaranId = activeTp?.id || null;
    }

    // Otomatis menonaktifkan penugasan petugas terdahulu pada kelas yang sama & bersihkan cachenya
    if (position.code === 'PETUGAS_KELAS' && kelasId) {
      const previousAssignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          position_id: input.struktur_id,
          kelas_id: kelasId,
          user_id: { not: siswa.user_id },
          ...(tahunPelajaranId ? { OR: [{ tahun_pelajaran_id: tahunPelajaranId }, { tahun_pelajaran_id: null }] } : {}),
          is_active: true,
        },
        select: { id: true, user_id: true }
      });

      if (previousAssignments.length > 0) {
        await prisma.organizationalAssignment.updateMany({
          where: { id: { in: previousAssignments.map(p => p.id) } },
          data: { is_active: false, end_date: new Date(), updated_at: new Date() }
        });
        const prevUserIds = previousAssignments.map(p => String(p.user_id)).filter(Boolean);
        await cacheInvalidationService.invalidateStrukturTree(tenantId, prevUserIds);
      }

      // Otomatis menonaktifkan penugasan user ini di kelas-kelas LAIN untuk posisi yang sama
      await prisma.organizationalAssignment.updateMany({
        where: {
          tenant_id: tenantId,
          position_id: input.struktur_id,
          user_id: siswa.user_id,
          kelas_id: { not: kelasId },
          is_active: true,
        },
        data: { is_active: false, end_date: new Date(), updated_at: new Date() }
      });
    }

    const existing = await prisma.organizationalAssignment.findFirst({
      where: {
        tenant_id: tenantId,
        position_id: input.struktur_id,
        user_id: siswa.user_id,
        kelas_id: kelasId,
        ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
      },
      select: { id: true },
    });

    if (existing) {
      const updated = await prisma.organizationalAssignment.update({
        where: { id: existing.id },
        data: {
          is_active: true,
          start_date: input.start_date || new Date(),
          end_date: input.end_date || null,
          kelas_id: kelasId,
          unit_id: input.unit_id || null,
          tahun_pelajaran_id: tahunPelajaranId,
          updated_at: new Date(),
        },
      });
      await cacheInvalidationService.invalidateStrukturTree(tenantId, String(siswa.user_id));
      return updated;
    }

    const created = await prisma.organizationalAssignment.create({
      data: {
        tenant_id: tenantId,
        position_id: input.struktur_id,
        user_id: siswa.user_id,
        kelas_id: kelasId,
        unit_id: input.unit_id || null,
        tahun_pelajaran_id: tahunPelajaranId,
        is_active: true,
        start_date: input.start_date || new Date(),
        end_date: input.end_date || null,
        updated_at: new Date(),
      } as any,
    });

    await cacheInvalidationService.invalidateStrukturTree(tenantId, String(siswa.user_id));
    return created;
  }

  async removeSiswa(tenantId: string, siswaId: string, strukturId: string) {
    // [SMART REMOVAL] Check if siswaId is actually an Assignment ID first
    const directAssignment = await prisma.organizationalAssignment.findFirst({
      where: { id: siswaId, tenant_id: tenantId }
    });

    if (directAssignment) {
      await prisma.organizationalAssignment.update({
        where: { id: directAssignment.id },
        data: { is_active: false, end_date: new Date(), updated_at: new Date() }
      });
      await cacheInvalidationService.invalidateStrukturTree(tenantId, String(directAssignment.user_id));
      return;
    }

    // Fallback to legacy behavior (By Siswa ID)
    const siswa = await prisma.siswa.findFirst({
      where: { id: siswaId, tenant_id: tenantId },
      select: { user_id: true },
    });
    if (!siswa?.user_id) return;

    await prisma.organizationalAssignment.updateMany({
      where: {
        tenant_id: tenantId,
        position_id: strukturId,
        user_id: siswa.user_id,
      },
      data: { is_active: false, end_date: new Date(), updated_at: new Date() },
    });

    await cacheInvalidationService.invalidateStrukturTree(tenantId, String(siswa.user_id));
  }

  async initializeTenant(tenantId: string) {
    for (const def of DEFAULT_STRUKTUR_ORGANISASI) {
      const pos = await prisma.organizationalPosition.upsert({
        where: { tenant_id_code: { tenant_id: tenantId, code: def.kode } },
        update: {
          name: def.nama,
          scope_type: def.scope_type,
          unit_type: def.scope, // Map functional area to unit_type
          order: def.order,
          is_active: true,
        },
        create: {
          tenant_id: tenantId,
          code: def.kode,
          name: def.nama,
          scope_type: def.scope_type,
          unit_type: def.scope,
          order: def.order,
          is_active: true,
          updated_at: new Date(),
        },
      });

      await this.seedCapabilitiesForPosition(pos.id, pos.code);
    }
  }

  async seedAllCapabilities() {
    const tenants = await prisma.tenant.findMany({ select: { id: true } });
    for (const tenant of tenants) {
      await this.initializeTenant(tenant.id);
      await this.seedCapabilitiesForTenant(tenant.id);
    }
  }

  async seedCapabilitiesForTenant(tenantId: string) {
    const positions = await prisma.organizationalPosition.findMany({
      where: { tenant_id: tenantId, is_active: true },
    });

    for (const pos of positions) {
      await this.seedCapabilitiesForPosition(pos.id, pos.code);
    }
  }

  private async seedCapabilitiesForPosition(positionId: string, code: string) {
    const caps = (STRUKTUR_CAPABILITIES as any)[code] as string[] | undefined;
    if (!caps || caps.length === 0) return;

    // Filter only permissions that exist in our Permission table to avoid FK errors
    const validPermissions = await prisma.permission.findMany({
      where: { id: { in: caps } },
      select: { id: true }
    });
    const validIds = validPermissions.map(p => p.id);

    if (validIds.length === 0) return;

    // Idempotent sync: delete existing and createMany
    await prisma.organizationalCapability.deleteMany({
      where: { position_id: positionId }
    });

    await prisma.organizationalCapability.createMany({
      data: validIds.map(permission_id => ({
        position_id: positionId,
        permission_id
      })),
      skipDuplicates: true
    });

    // Clear cache - Invalidate all users in this tenant as a safe measure or skip
    // For now we don't have invalidateByPosition, and since this is init/seed, 
    // there are likely no users to invalidate yet.
  }

  async logDistributeStrukturPermissions(params: {
    tenantId: string;
    userId: string;
    strukturId: string;
    sourcePermissionIds: string[];
    affectedCount: number;
    ip?: string;
  }) {
    await prisma.activityLog.create({
      data: {
        tenant_id: params.tenantId,
        user_id: params.userId,
        action: 'ADMIN_DISTRIBUTE_STRUKTUR_PERMISSIONS',
        entity: 'STRUKTUR_ORGANISASI',
        entity_id: String(params.strukturId),
        metadata: JSON.stringify({
          struktur_id: String(params.strukturId),
          source_permission_ids: params.sourcePermissionIds,
          affected_count: params.affectedCount,
          ip: params.ip,
        }),
      },
    });
  }

  async logAdminUpdateStrukturPermissions(params: {
    tenantId: string;
    userId: string;
    strukturId: string;
    previousPermissionIds: string[];
    newPermissionIds: string[];
    ip?: string;
  }) {
    await prisma.activityLog.create({
      data: {
        tenant_id: params.tenantId,
        user_id: params.userId,
        action: 'ADMIN_UPDATE_STRUKTUR_PERMISSIONS',
        entity: 'STRUKTUR_ORGANISASI',
        entity_id: String(params.strukturId),
        metadata: JSON.stringify({
          struktur_id: String(params.strukturId),
          previous_permission_ids: params.previousPermissionIds,
          new_permission_ids: params.newPermissionIds,
          ip: params.ip,
        }),
      },
    });
  }
}

export const strukturOrganisasiService = new StrukturOrganisasiService();

