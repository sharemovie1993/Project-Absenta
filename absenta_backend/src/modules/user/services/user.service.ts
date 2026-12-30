import bcrypt from 'bcrypt';
import { prisma } from '@/utils/prisma';
import { RoleName } from '../../../constants/enums';
import { isSystemSuperAdmin } from '@/utils/rbac';
import { exportPoliciesCommand, importPoliciesCommand, resetPoliciesCommand } from './commands/policy.command';
import { logAdminResetUserPasswordCommand, logAdminUpdateRolePermissionsCommand } from './commands/audit-log.command';
import { sidebarRenderingService } from '@/modules/menu/services/sidebar-rendering.service';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { cacheInvalidationService } from '../../../utils/cache-invalidation.service';

export interface CreateUserInput {
  email: string;
  password: string;
  full_name: string;
  role: string;
  tenant_id?: string;
}

export interface UpdateUserInput {
  email?: string;
  full_name?: string;
  role?: string;
  tenant_id?: string;
  status?: 'ACTIVE' | 'INACTIVE';
  password?: string;
}

export interface UserResponse {
  id: string;
  email: string;
  full_name: string;
  role: {
    id: string;
    name: string;
  };
  tenant_id: string | null;
  tenant?: {
    id: string;
    name: string;
  } | null;
  siswa?: {
    id: string;
    nis: string;
    status?: string | null;
    kelas?: {
      id: string;
      nama_kelas: string;
      tingkat?: number;
    } | null;
  } | null;
  guru?: {
    id: string;
    nip?: string | null;
    nama_guru: string;
  } | null;
  member?: {
    id: string;
    member_no?: string | null;
    status?: string | null;
  } | null;
  is_orphan?: boolean;
  kelas?: string | null;
  status: string;
  created_at: Date;
  updated_at: Date;
}

export interface PaginationParams {
  page: number;
  limit: number;
  search?: string;
  role?: string;
  status?: string;
  tenant?: string;
  linkage?: string;
}

// Hanya role yang wajib memiliki profil master Siswa/Guru yang boleh dianggap yatim
const PROFILE_REQUIRED_ROLES = ['SISWA', 'GURU'];

export interface PaginatedUserResponse {
  data: UserResponse[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export class UserService {
  async getAllUsers(
    requestingUserRole: RoleName,
    requestingUserTenantId?: string,
    params?: PaginationParams
  ): Promise<PaginatedUserResponse> {
    const andConditions: any[] = [];

    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId)) {
      andConditions.push({ tenant_id: requestingUserTenantId });
    } else if (params?.tenant) {
      andConditions.push({ tenant_id: params.tenant });
    }

    if (params?.search) {
      andConditions.push({
        OR: [
          { email: { contains: params.search, mode: 'insensitive' } },
          { full_name: { contains: params.search, mode: 'insensitive' } },
          { Siswa: { Kelas: { nama_kelas: { contains: params.search, mode: 'insensitive' } } } },
          { Guru: { nip: { contains: params.search, mode: 'insensitive' } } },
        ],
      });
    }

    if (params?.role) {
      andConditions.push({ Role: { is: { name: params.role } } });
    }

    if (params?.status) {
      andConditions.push({ status: params.status });
    }

    const linkage = String(params?.linkage || '').toUpperCase();
    if (linkage === 'ORPHAN') {
      // Aturan ketat anti salah-hapus:
      // Hanya akun ber-role SISWA/GURU yang kehilangan profil master Siswa & Guru,
      // BUKAN anggota Koperasi (Member == null), dan tidak punya penugasan organisasi.
      andConditions.push({
        Siswa: { is: null },
        Guru: { is: null },
        Member: { is: null },
        organizationalAssignments: { none: {} },
        Role: { is: { name: { in: PROFILE_REQUIRED_ROLES } } },
      });
    } else if (linkage === 'LINKED') {
      andConditions.push({
        OR: [
          { Siswa: { isNot: null } },
          { Guru: { isNot: null } },
          { Member: { isNot: null } },
          { Role: { is: { name: { notIn: PROFILE_REQUIRED_ROLES } } } },
        ],
      });
    } else if (linkage === 'SISWA_UNPLOTTED') {
      andConditions.push({
        Siswa: { is: { kelas_id: null } },
      });
    } else if (linkage === 'SISWA_NON_AKTIF') {
      andConditions.push({
        Siswa: {
          is: {
            status: { in: ['LULUS', 'PINDAH', 'KELUAR', 'TIDAK_AKTIF', 'DO', 'MENINGGAL'] },
          },
        },
      });
    }

    const whereClause: any = andConditions.length > 0 ? { AND: andConditions } : {};

    const page = params?.page || 1;
    const limit = params?.limit || 10;
    const skip = (page - 1) * limit;

    const total = await prisma.user.count({ where: whereClause });

    const users = await prisma.user.findMany({
      where: whereClause,
      include: {
        Role: true,
        Tenant: true,
        Guru: {
          select: {
            id: true,
            nip: true,
            nama_guru: true,
          },
        },
        Member: {
          select: {
            id: true,
            memberNo: true,
            status: true,
          },
        },
        Siswa: {
          select: {
            id: true,
            nis: true,
            status: true,
            Kelas: {
              select: {
                id: true,
                nama_kelas: true,
                tingkat: true,
              },
            },
          },
        },
        _count: {
          select: {
            organizationalAssignments: true,
          },
        },
      },
      orderBy: {
        created_at: 'desc',
      },
      skip,
      take: limit,
    }) as any[];

    const data = users.map(user => {
      const roleName = String(user.Role?.name || '').toUpperCase();
      const orgCount = user._count?.organizationalAssignments ?? 0;
      const isOrphan =
        !user.Siswa &&
        !user.Guru &&
        !user.Member &&
        orgCount === 0 &&
        PROFILE_REQUIRED_ROLES.includes(roleName);

      return {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: {
          id: user.Role.id,
          name: user.Role.name,
        },
        tenant_id: user.tenant_id,
        tenant: user.Tenant ? {
          id: user.Tenant.id,
          name: user.Tenant.name,
        } : null,
        siswa: user.Siswa ? {
          id: user.Siswa.id,
          nis: user.Siswa.nis,
          status: user.Siswa.status || null,
          kelas: user.Siswa.Kelas ? {
            id: user.Siswa.Kelas.id,
            nama_kelas: user.Siswa.Kelas.nama_kelas,
            tingkat: user.Siswa.Kelas.tingkat,
          } : null,
        } : null,
        guru: user.Guru ? {
          id: user.Guru.id,
          nip: user.Guru.nip || null,
          nama_guru: user.Guru.nama_guru,
        } : null,
        member: user.Member ? {
          id: user.Member.id,
          member_no: user.Member.memberNo || null,
          status: user.Member.status || null,
        } : null,
        is_orphan: isOrphan,
        kelas: user.Siswa?.Kelas?.nama_kelas || null,
        status: user.status,
        created_at: user.created_at,
        updated_at: user.updated_at,
      };
    });

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async completeOnboarding(userId: string): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { has_completed_onboarding: true },
    });
  }

  /**
   * Audit Rekonsiliasi Akun User vs Master Data (Siswa lintas angkatan, Guru, Member Koperasi, Akun Yatim)
   */
  async getReconciliationAudit(tenantId: string) {
    const nonActiveStatuses = ['LULUS', 'PINDAH', 'KELUAR', 'TIDAK_AKTIF', 'DO', 'MENINGGAL'];

    const [
      totalUsers,
      totalGuruMaster,
      totalMemberExternal,
      orphanUsersCount,
      alumniActiveLoginCount,
      allSiswaSummary,
      missingSiswaAktifRows,
      missingSiswaNonAktifRows,
    ] = await Promise.all([
      prisma.user.count({ where: { tenant_id: tenantId } }),
      prisma.guru.count({ where: { tenant_id: tenantId } }),
      prisma.user.count({
        where: {
          tenant_id: tenantId,
          Siswa: { is: null },
          Guru: { is: null },
          Member: { isNot: null },
        },
      }),
      prisma.user.count({
        where: {
          tenant_id: tenantId,
          Siswa: { is: null },
          Guru: { is: null },
          Member: { is: null },
          organizationalAssignments: { none: {} },
          Role: { is: { name: { in: PROFILE_REQUIRED_ROLES } } },
        },
      }),
      prisma.user.count({
        where: {
          tenant_id: tenantId,
          status: 'ACTIVE',
          Siswa: { is: { status: { in: nonActiveStatuses } } },
        },
      }),
      prisma.siswa.findMany({
        where: { tenant_id: tenantId },
        select: { status: true, user_id: true },
      }),
      prisma.siswa.findMany({
        where: { tenant_id: tenantId, status: 'AKTIF', user_id: null },
        select: {
          id: true,
          nis: true,
          nisn: true,
          nama_siswa: true,
          status: true,
          Kelas: { select: { nama_kelas: true } },
        },
        orderBy: { nama_siswa: 'asc' },
        take: 250,
      }),
      prisma.siswa.findMany({
        where: { tenant_id: tenantId, status: { not: 'AKTIF' }, user_id: null },
        select: {
          id: true,
          nis: true,
          nisn: true,
          nama_siswa: true,
          status: true,
          Kelas: { select: { nama_kelas: true } },
        },
        orderBy: { nama_siswa: 'asc' },
        take: 250,
      }),
    ]);

    const statusMap = new Map<string, { status: string; with_user: number; without_user: number; total: number }>();
    for (const s of allSiswaSummary) {
      const st = s.status || 'TIDAK_DIKETAHUI';
      const entry = statusMap.get(st) || { status: st, with_user: 0, without_user: 0, total: 0 };
      if (s.user_id) entry.with_user++;
      else entry.without_user++;
      entry.total++;
      statusMap.set(st, entry);
    }

    const siswaByStatus = Array.from(statusMap.values()).sort((a, b) => b.total - a.total);

    return {
      summary: {
        total_users: totalUsers,
        total_siswa_master: allSiswaSummary.length,
        total_guru_master: totalGuruMaster,
        total_member_eksternal: totalMemberExternal,
        orphan_users_count: orphanUsersCount,
        siswa_aktif_tanpa_user_count: missingSiswaAktifRows.length,
        siswa_nonaktif_tanpa_user_count: missingSiswaNonAktifRows.length,
        alumni_masih_aktif_login_count: alumniActiveLoginCount,
      },
      siswa_by_status: siswaByStatus,
      missing_user_siswa_aktif: missingSiswaAktifRows.map((s) => ({
        id: s.id,
        nis: s.nis,
        nisn: s.nisn || null,
        nama_siswa: s.nama_siswa,
        status: s.status,
        kelas: s.Kelas?.nama_kelas || null,
      })),
      missing_user_siswa_nonaktif: missingSiswaNonAktifRows.map((s) => ({
        id: s.id,
        nis: s.nis,
        nisn: s.nisn || null,
        nama_siswa: s.nama_siswa,
        status: s.status,
        kelas: s.Kelas?.nama_kelas || null,
      })),
    };
  }

  /**
   * Membuat akun login User otomatis (email NISN/NIS@absenta.id, password default NISN/NIS)
   * untuk Siswa berstatus AKTIF yang belum memiliki user_id.
   */
  async provisionMissingSiswaAccounts(tenantId: string, siswaIds?: string[]) {
    const siswaRole = await prisma.role.findFirst({
      where: { name: 'SISWA' },
      select: { id: true },
    });
    if (!siswaRole) {
      throw new Error('Role SISWA tidak ditemukan di sistem.');
    }

    const targets = await prisma.siswa.findMany({
      where: {
        tenant_id: tenantId,
        status: 'AKTIF',
        user_id: null,
        ...(siswaIds && siswaIds.length > 0 ? { id: { in: siswaIds } } : {}),
      },
      select: {
        id: true,
        nis: true,
        nisn: true,
        nama_siswa: true,
      },
      orderBy: { nama_siswa: 'asc' },
      take: 250,
    });

    const items: Array<{
      siswa_id: string;
      nama_siswa: string;
      email: string;
      status: 'CREATED' | 'FAILED';
      error?: string;
    }> = [];

    let createdCount = 0;
    let failedCount = 0;

    for (const siswa of targets) {
      try {
        const cleanNisn = (siswa.nisn || '').replace(/\s+/g, '').trim();
        const cleanNis = (siswa.nis || '').replace(/\s+/g, '').trim();
        const baseLocal = cleanNisn || cleanNis || `siswa.${siswa.id.slice(0, 8)}`;
        let candidateEmail = `${baseLocal}@absenta.id`.toLowerCase();

        const existing = await prisma.user.findFirst({
          where: { email: candidateEmail, tenant_id: tenantId },
          select: { id: true },
        });
        if (existing) {
          candidateEmail = `siswa.${cleanNis || siswa.id.slice(0, 8)}.${siswa.id.slice(0, 4)}@absenta.id`.toLowerCase();
        }

        const rawPassword = cleanNisn || cleanNis || '123456';
        const hashedPassword = await bcrypt.hash(rawPassword, 10);

        await prisma.$transaction(async (tx) => {
          const createdUser = await tx.user.create({
            data: {
              tenant_id: tenantId,
              email: candidateEmail,
              password: hashedPassword,
              full_name: siswa.nama_siswa,
              role_id: siswaRole.id,
              status: 'ACTIVE',
            },
            select: { id: true },
          });

          await tx.siswa.update({
            where: { id: siswa.id },
            data: { user_id: createdUser.id },
          });
        });

        createdCount++;
        items.push({
          siswa_id: siswa.id,
          nama_siswa: siswa.nama_siswa,
          email: candidateEmail,
          status: 'CREATED',
        });
      } catch (err: any) {
        failedCount++;
        items.push({
          siswa_id: siswa.id,
          nama_siswa: siswa.nama_siswa,
          email: '-',
          status: 'FAILED',
          error: err?.message || 'Gagal membuat akun',
        });
      }
    }

    return {
      created_count: createdCount,
      failed_count: failedCount,
      total_processed: targets.length,
      items,
    };
  }

  async createUser(input: CreateUserInput): Promise<UserResponse> {
    const { email, password, full_name, role, tenant_id } = input;

    // Check if user already exists in the same tenant
    const whereClause: any = { email };
    if (tenant_id) {
      whereClause.tenant_id = tenant_id;
    }
    
    const existingUser = await prisma.user.findFirst({
      where: whereClause,
    });

    if (existingUser) {
      throw new Error('User already exists in this tenant');
    }

    // Get role record (Prioritize tenant-scoped role)
    let roleRecord = await prisma.role.findFirst({
      where: { tenant_id: tenant_id || null, name: role },
    });

    if (!roleRecord) {
      roleRecord = await prisma.role.findFirst({
        where: { name: role },
      });
    }

    if (!roleRecord) {
      throw new Error('Invalid role');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const userData: any = {
      email,
      password: hashedPassword,
      full_name,
      role_id: roleRecord.id,
    };
    
    if (role === 'SUPERADMIN') {
      userData.tenant_id = null;
    } else if (tenant_id) {
      userData.tenant_id = tenant_id;
    }
    
    const user = await prisma.user.create({
      data: userData,
      include: {
        Role: true,
        Tenant: true,
      },
    }) as any;

    if (user.tenant_id) {
      await cacheInvalidationService.invalidateUserCache(user.tenant_id, user.id);
    }

    return {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: {
        id: user.Role.id,
        name: user.Role.name,
      },
      tenant_id: user.tenant_id,
      tenant: user.Tenant ? {
        id: user.Tenant.id,
        name: user.Tenant.name,
      } : null,
      status: user.status,
      created_at: user.created_at,
      updated_at: user.updated_at,
    };
  }

  async updateUser(userId: string, input: UpdateUserInput, requestingUserRole: RoleName, requestingUserTenantId?: string): Promise<UserResponse> {
    // First, get the user to check permissions
    const existingUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { Role: true },
    });

    if (!existingUser) {
      throw new Error('User not found');
    }

    // Only system SUPERADMIN can update across tenants; others must match tenant
    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId) && existingUser.tenant_id !== requestingUserTenantId) {
      throw new Error('Insufficient permissions');
    }

    // Prepare update data
    const updateData: any = {};
    
    if (input.email) updateData.email = input.email;
    if (input.full_name) updateData.full_name = input.full_name;
    
    if (input.role) {
      // ADMIN cannot elevate or set role to SUPERADMIN
      if (requestingUserRole === RoleName.ADMIN && input.role === 'SUPERADMIN') {
        throw new Error('Insufficient permissions');
      }
      const roleRecord = await prisma.role.findFirst({
        where: { name: input.role },
      });
      if (!roleRecord) {
        throw new Error('Invalid role');
      }
      updateData.role_id = roleRecord.id;
    }

    if (input.tenant_id !== undefined) {
      // ADMIN cannot move users to a different tenant
      if (requestingUserRole === RoleName.ADMIN && requestingUserTenantId && input.tenant_id !== requestingUserTenantId) {
        throw new Error('Insufficient permissions');
      }
      updateData.tenant_id = input.tenant_id;
    }

    if (input.status) {
      const normalized = input.status.toUpperCase();
      if (normalized !== 'ACTIVE' && normalized !== 'INACTIVE') {
        throw new Error('Invalid status');
      }
      updateData.status = normalized;
    }

    if (input.password && input.password.length >= 8) {
      updateData.password = await bcrypt.hash(input.password, 10);
    }

    // Update user
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      include: {
        Role: true,
        Tenant: true,
      },
    }) as any;

    await sidebarRenderingService.invalidateUser(updatedUser.id);

    return {
      id: updatedUser.id,
      email: updatedUser.email,
      full_name: updatedUser.full_name,
      role: {
        id: updatedUser.Role.id,
        name: updatedUser.Role.name,
      },
      tenant_id: updatedUser.tenant_id,
      tenant: updatedUser.Tenant ? {
        id: updatedUser.Tenant.id,
        name: updatedUser.Tenant.name,
      } : null,
      status: updatedUser.status,
      created_at: updatedUser.created_at,
      updated_at: updatedUser.updated_at,
    };
  }

  /**
   * Allow authenticated user to change their own email.
   * - Validates email format
   * - Verifies current password
   * - Ensures uniqueness within the same tenant
   */
  async updateMyEmail(userId: string, newEmail: string, currentPassword: string): Promise<UserResponse> {
    // Get user with password for verification
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { Role: true, Tenant: true },
    }) as any;

    if (!user) {
      throw new Error('User not found');
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(newEmail)) {
      throw new Error('Invalid email format');
    }

    // Verify current password
    const isPasswordValid = await bcrypt.compare(currentPassword, user.password);
    if (!isPasswordValid) {
      throw new Error('Invalid current password');
    }

    // Ensure uniqueness within tenant (or globally for system users)
    const whereClause: any = { email: newEmail };
    if (user.tenant_id) {
      whereClause.tenant_id = user.tenant_id;
    }

    const conflict = await prisma.user.findFirst({
      where: {
        ...whereClause,
        id: { not: userId },
      },
    });

    if (conflict) {
      throw new Error('Email already exists in this tenant');
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { email: newEmail },
      include: { Role: true, Tenant: true },
    }) as any;

    return {
      id: updated.id,
      email: updated.email,
      full_name: updated.full_name,
      role: {
        id: updated.Role.id,
        name: updated.Role.name,
      },
      tenant_id: updated.tenant_id,
      tenant: updated.Tenant ? {
        id: updated.Tenant.id,
        name: updated.Tenant.name,
      } : null,
      status: updated.status,
      created_at: updated.created_at,
      updated_at: updated.updated_at,
    };
  }
  async deleteUser(userId: string, requestingUserRole: RoleName, requestingUserTenantId?: string): Promise<void> {
    // First, get the user to check permissions
    const existingUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { Role: true },
    });

    if (!existingUser) {
      throw new Error('User not found');
    }

    // Only system SUPERADMIN can delete across tenants; others must match tenant
    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId) && existingUser.tenant_id !== requestingUserTenantId) {
      throw new Error('Insufficient permissions');
    }

    // ADMIN cannot delete SUPERADMIN
    if (requestingUserRole === RoleName.ADMIN && existingUser.Role?.name === 'SUPERADMIN') {
      throw new Error('Insufficient permissions');
    }

    // Delete user
    // Note: Siswa or Guru records associated with this user are NOT automatically deleted.
    // They will remain with user_id = null (if optional) or fail if foreign key constraints are restricted.
    // In our schema, Siswa.user_id is optional (String?), so the Siswa record will remain but become "orphaned" from a login account.
    await prisma.user.delete({
      where: { id: userId },
    });
  }

  async getUserById(userId: string): Promise<UserResponse | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        Role: true,
        Tenant: true,
      },
    }) as any;

    if (!user) {
      throw new Error('User not found');
    }

    return {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: {
        id: user.Role.id,
        name: user.Role.name,
      },
      tenant_id: user.tenant_id,
      tenant: user.Tenant ? {
        id: user.Tenant.id,
        name: user.Tenant.name,
      } : null,
      status: user.status,
      created_at: user.created_at,
      updated_at: user.updated_at,
    };
  }

  async getAllRoles(): Promise<{ id: string; name: string; description?: string | null; permission_count: number; permissions: string[] }[]> {
    const roles = await prisma.role.findMany({
      select: {
        id: true,
        name: true,
        description: true,
        rolePermissions: {
          select: {
            Permission: {
              select: {
                id: true
              }
            }
          }
        },
        _count: {
          select: { rolePermissions: true }
        }
      },
      orderBy: {
        name: 'asc',
      },
    });

    // Remove duplicates by role name, keeping the first occurrence
    const uniqueRoles = roles.filter((role, index, self) => 
      index === self.findIndex(r => r.name === role.name)
    );

    return uniqueRoles.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description,
      permission_count: r._count.rolePermissions,
      permissions: r.rolePermissions.map(rp => rp.Permission.id)
    }));
  }

  async getAllPermissions(): Promise<{ id: string; description?: string | null; group?: string | null; module?: string | null; scope_template?: unknown }[]> {
    const permissions = await prisma.permission.findMany({
      select: {
        id: true,
        description: true,
        group: true,
        module: true,
        scope_template: true
      },
      orderBy: {
        id: 'asc'
      }
    });
    return permissions;
  }

  async getUserEffectiveCapabilities(userId: string): Promise<string[]> {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) return [];
    return authorizationService.resolveUserCapabilities(userId);
  }

  async updateRolePermissions(id: string, permissions: string | null): Promise<{ id: string; name: string; description?: string | null; permissions?: string[] }> {
    const role = await prisma.role.findUnique({
      where: { id }
    });
    if (!role) {
      throw new Error('Role not found');
    }
    // if (role.is_system) {
    //   throw new Error('System role permissions cannot be modified via UI');
    // }

    let permArray: string[] = [];
    if (permissions) {
      try {
        permArray = JSON.parse(permissions);
      } catch (e) {
        permArray = [permissions];
      }
    }

    // Transaction to update permissions
    const updated = await prisma.$transaction(async (tx) => {
      // 1. Delete existing
      await tx.rolePermission.deleteMany({ where: { role_id: id } });
      
      // 2. Insert new
      if (permArray.length > 0) {
        // Ensure permissions exist in Permission table first?
        // For now, assume they exist or ignore errors? 
        // Better: Find existing permissions first
        const validPerms = await tx.permission.findMany({
          where: { id: { in: permArray } },
          select: { id: true }
        });
        
        if (validPerms.length > 0) {
            await tx.rolePermission.createMany({
            data: validPerms.map(p => ({
                role_id: id,
                permission_id: p.id
            }))
            });
        }
      }

      return await tx.role.findUnique({
        where: { id },
        include: {
            rolePermissions: {
                include: { Permission: true }
            }
        }
      });
    });

    if (!updated) throw new Error('Role not found');

    await sidebarRenderingService.invalidateAll();

    return {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        permissions: updated.rolePermissions.map(rp => rp.Permission.id)
    };
  }

  async getRoleById(id: string): Promise<{ id: string; name: string; description?: string | null; permissions?: string[] }> {
    const role = await prisma.role.findUnique({
      where: { id },
      include: {
        rolePermissions: {
            include: { Permission: true }
        }
      }
    });
    if (!role) {
      throw new Error('Role not found');
    }
    
    return {
        id: role.id,
        name: role.name,
        description: role.description,
        permissions: role.rolePermissions.map(rp => rp.Permission.id)
    };
  }

  async createRole(name: string, description?: string | null, permissions?: string | null): Promise<{ id: string; name: string; description?: string | null; permissions?: string[] }> {
    const existing = await prisma.role.findFirst({ where: { name } });
    if (existing) {
      throw new Error('Role name already exists');
    }

    let permArray: string[] = [];
    if (permissions) {
        try {
            permArray = JSON.parse(permissions);
        } catch (e) {
            permArray = [permissions];
        }
    }

    const created = await prisma.$transaction(async (tx) => {
        const role = await tx.role.create({
            data: { name, description: description ?? null }
        });

        if (permArray.length > 0) {
            const validPerms = await tx.permission.findMany({
                where: { id: { in: permArray } },
                select: { id: true }
            });

            if (validPerms.length > 0) {
                await tx.rolePermission.createMany({
                    data: validPerms.map(p => ({
                        role_id: role.id,
                        permission_id: p.id
                    }))
                });
            }
        }
        
        return await tx.role.findUnique({
            where: { id: role.id },
            include: { rolePermissions: { include: { Permission: true } } }
        });
    });

    if (!created) throw new Error('Failed to create role');

    return {
        id: created.id,
        name: created.name,
        description: created.description,
        permissions: created.rolePermissions.map(rp => rp.Permission.id)
    };
  }

  async updateRole(id: string, payload: { name?: string; description?: string | null; permissions?: string | null }): Promise<{ id: string; name: string; description?: string | null; permissions?: string[] }> {
    if (payload.name) {
      const dup = await prisma.role.findFirst({ where: { name: payload.name, id: { not: id } } });
      if (dup) {
        throw new Error('Role name already exists');
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
        await tx.role.update({
            where: { id },
            data: {
                name: payload.name ?? undefined,
                description: payload.description ?? undefined,
            }
        });

        if (payload.permissions !== undefined) {
            // Delete old
            await tx.rolePermission.deleteMany({ where: { role_id: id } });

            // Parse new
            let permArray: string[] = [];
            if (payload.permissions) {
                try {
                    permArray = JSON.parse(payload.permissions);
                } catch (e) {
                    permArray = [payload.permissions];
                }
            }

            // Insert new
            if (permArray.length > 0) {
                 const validPerms = await tx.permission.findMany({
                    where: { id: { in: permArray } },
                    select: { id: true }
                });

                if (validPerms.length > 0) {
                    await tx.rolePermission.createMany({
                        data: validPerms.map(p => ({
                            role_id: id,
                            permission_id: p.id
                        }))
                    });
                }
            }
        }

        return await tx.role.findUnique({
            where: { id },
            include: { rolePermissions: { include: { Permission: true } } }
        });
    });

    if (!updated) throw new Error('Role not found');

    await sidebarRenderingService.invalidateAll();

    return {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        permissions: updated.rolePermissions.map(rp => rp.Permission.id)
    };
  }

  async deleteRole(id: string): Promise<void> {
    const role = await prisma.role.findUnique({ where: { id } });
    if (!role) {
      throw new Error('Role not found');
    }
    const core = ['SUPERADMIN', 'ADMIN', 'GURU', 'SISWA', 'PLATFORM_FINANCE', 'PLATFORM_SUPPORT', 'PLATFORM_INFRASTRUCTURE'];
    if (core.includes(role.name)) {
      throw new Error('Cannot delete core role');
    }
    const usage = await prisma.user.count({ where: { role_id: id } });
    if (usage > 0) {
      throw new Error('Role is in use');
    }
    await prisma.role.delete({ where: { id } });
  }

  async resetPassword(userId: string, newPassword: string, requestingUserRole: RoleName, requestingUserTenantId?: string): Promise<UserResponse> {
    const existingUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { Role: true, Tenant: true },
    }) as any;

    if (!existingUser) {
      throw new Error('User not found');
    }

    if (!isSystemSuperAdmin(requestingUserRole, requestingUserTenantId) && existingUser.tenant_id !== requestingUserTenantId) {
      throw new Error('Insufficient permissions');
    }

    if (requestingUserRole === RoleName.ADMIN && existingUser.Role?.name === 'SUPERADMIN') {
      throw new Error('Insufficient permissions');
    }

    const hashed = await bcrypt.hash(newPassword, 10);

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { password: hashed },
      include: { Role: true, Tenant: true },
    }) as any;

    return {
      id: updated.id,
      email: updated.email,
      full_name: updated.full_name,
      role: { id: updated.Role.id, name: updated.Role.name },
      tenant_id: updated.tenant_id,
      tenant: updated.Tenant ? { id: updated.Tenant.id, name: updated.Tenant.name } : null,
      status: updated.status,
      created_at: updated.created_at,
      updated_at: updated.updated_at,
    };
  }

  async exportPolicies(generatedBy: string | null) {
    return exportPoliciesCommand(generatedBy);
  }

  async importPolicies(input: { roles?: any[]; structures?: any[] }) {
    return importPoliciesCommand(input);
  }

  async resetPolicies(type: string | undefined, actor: { tenantId: string; userId: string; roleName: string; ip?: string }) {
    return resetPoliciesCommand(type, actor);
  }

  async logAdminResetUserPassword(params: { tenantId: string; userId: string; targetUserId: string; adminRole: string; ip?: string }) {
    await logAdminResetUserPasswordCommand(params);
  }

  async logAdminUpdateRolePermissions(params: {
    tenantId: string;
    userId: string;
    roleId: string;
    roleName: string;
    previousPermissions: any[];
    newPermissions: any[];
    actorRole: string;
    actorTenantId?: string | null;
    ip?: string;
  }) {
    await logAdminUpdateRolePermissionsCommand(params);
  }
}

export const userService = new UserService();
