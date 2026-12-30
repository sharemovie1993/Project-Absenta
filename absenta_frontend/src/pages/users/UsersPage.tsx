import React, { useState, useEffect, useMemo, lazy, Suspense, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Users, UserPlus, Shield, Building2, UserCheck } from 'lucide-react';
import { AnalyticsCard } from '@/components/ui/AnalyticsCard';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Loader } from '../../components/ui/Loader';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import UserList from '../../components/management/UserList';
import { AcademicPageLayout } from '../../components/academic/AcademicPageLayout';
import { formatDate } from '../../utils/layoutUtils';

const Modal = lazy(() => import('../../components/ui/Modal').then(m => ({ default: m.Modal })));
const UserForm = lazy(() => import('../../components/management/UserForm'));
import { getUsers, type User } from '../../api/user.api';
import { useAuthStore } from '../../store/authStore';
import { useAuth } from '../../hooks/useAuth';
import { getTenantById } from '../../api/tenants.api';
import { isSystemSuperAdmin } from '../../utils/rbac';
import toast from 'react-hot-toast';
import axiosInstance from '../../lib/axiosInstance';

interface UserStats {
  total: number;
  active: number;
  inactive: number;
  guruCount: number;
  byRole: Record<string, number>;
}

type RoleItem = { id: string; name: string; description?: string | null };

const UserPage: React.FC = () => {
  const navigate = useNavigate();
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view'>('create');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [quickStatusFilter, setQuickStatusFilter] = useState<string>('');
  const [quickRoleFilter, setQuickRoleFilter] = useState<string>('');
  const [stats, setStats] = useState<UserStats>({
    total: 0,
    active: 0,
    inactive: 0,
    guruCount: 0,
    byRole: {}
  });
  const [loadingStats, setLoadingStats] = useState(true);

  const { user, can, isAdmin, isLoading } = useAuth();
  const [tenantLabel, setTenantLabel] = useState<string>('Tenant Anda');


  

  // Check permissions
  const canManage = useMemo(() => {
    return isAdmin || can('core.users.view.list');
  }, [isAdmin, can]);

  const canManageRolePermissions = useMemo(() => {
    const role = user?.role?.name || user?.role;
    const tenantId = user?.tenant_id;
    return isSystemSuperAdmin(role, tenantId);
  }, [user]);

  const role = user?.role?.name || user?.role;
  const tenantId = user?.tenant_id;
  const isSuperAdmin = isSystemSuperAdmin(role, tenantId);

  // 1. Fetch Tenant Name via React Query
  const { data: tenantData } = useQuery({
    queryKey: ['tenant-info', tenantId],
    queryFn: () => getTenantById(tenantId as string),
    enabled: !isSuperAdmin && !!tenantId,
  });

  useEffect(() => {
    if (isSuperAdmin) {
      setTenantLabel('Semua Tenant');
    } else if (tenantData?.data?.name) {
      setTenantLabel(tenantData.data.name);
    } else if (tenantId) {
      setTenantLabel(tenantId);
    }
  }, [isSuperAdmin, tenantData, tenantId]);

  const [roleList, setRoleList] = useState<RoleItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [permissionsInput, setPermissionsInput] = useState<string>('');
  const [savingPerms, setSavingPerms] = useState(false);

  // 2. Fetch Roles via React Query
  const toRoleArray = useCallback((input: unknown): RoleItem[] => {
    const wrapper = input as { data?: unknown };
    const src = Array.isArray(wrapper.data)
      ? wrapper.data
      : Array.isArray(input)
        ? input
        : [];

    return (src as unknown[])
      ?.map((r) => {
        const obj = r as Record<string, unknown>;
        const id = obj.id;
        const name = obj.name;
        const description = obj.description;
        return {
          id: typeof id === 'string' ? id : String(id ?? ''),
          name: typeof name === 'string' ? name : String(name ?? ''),
          description: description === null || typeof description === 'string' ? (description as string | null) : undefined,
        };
      })
      .filter((x) => x.id !== '' && x.name !== '');
  }, []);

  const { data: rolesResponse } = useQuery({
    queryKey: ['user-roles'],
    queryFn: () => axiosInstance.get('/users/roles'),
  });

  useEffect(() => {
    if (rolesResponse?.data) {
      setRoleList(toRoleArray(rolesResponse.data));
    }
  }, [rolesResponse, toRoleArray]);

  // 3. Fetch User Statistics via React Query
  const statsTenantId = isSuperAdmin ? undefined : user?.tenant_id;
  const statsOptions = useMemo(() => ({ skipTenantHeader: isSuperAdmin }), [isSuperAdmin]);

  const { data: statsQueryData, isLoading: isStatsQueryLoading } = useQuery({
    queryKey: ['user-stats', statsTenantId, refreshTrigger],
    queryFn: async () => {
      const [totalRes, activeRes, inactiveRes, guruRes] = await Promise.all([
        getUsers(1, 1, '', statsTenantId, statsOptions),
        getUsers(1, 1, '', statsTenantId, statsOptions, { status: 'ACTIVE' }),
        getUsers(1, 1, '', statsTenantId, statsOptions, { status: 'INACTIVE' }),
        getUsers(1, 1, '', statsTenantId, statsOptions, { role: 'GURU' })
      ]);
      return {
        total: totalRes.success ? totalRes.pagination.total : 0,
        active: activeRes.success ? activeRes.pagination.total : 0,
        inactive: inactiveRes.success ? inactiveRes.pagination.total : 0,
        guruCount: guruRes.success ? guruRes.pagination.total : 0,
        byRole: {}
      };
    },
    enabled: !!user,
  });

  useEffect(() => {
    if (statsQueryData) {
      setStats(statsQueryData);
      setLoadingStats(false);
    }
  }, [statsQueryData]);

  const handleAddUser = useCallback(() => {
    if (!canManage) {
      toast.error('Anda tidak memiliki izin untuk menambah pengguna');
      return;
    }
    setSelectedUser(null);
    setModalMode('create');
    setIsModalOpen(true);
  }, [canManage]);

  const handleEditUser = useCallback((userData: User) => {
    if (!canManage) {
      toast.error('Anda tidak memiliki izin untuk mengedit pengguna');
      return;
    }
    setSelectedUser(userData);
    setModalMode('edit');
    setIsModalOpen(true);
  }, [canManage]);

  const handleViewUser = useCallback((userData: User) => {
    setSelectedUser(userData);
    setModalMode('view');
    setIsModalOpen(true);
  }, []);

  const handleModalClose = useCallback(() => {
    setIsModalOpen(false);
    setSelectedUser(null);
  }, []);

  const handleFormSuccess = useCallback(() => {
    setIsModalOpen(false);
    setSelectedUser(null);
    setRefreshTrigger(prev => prev + 1);
  }, []);

  const getModalTitle = () => {
    switch (modalMode) {
      case 'create':
        return 'Tambah Pengguna Baru';
      case 'edit':
        return 'Edit Pengguna';
      case 'view':
        return 'Detail Pengguna';
      default:
        return 'Pengguna';
    }
  };

  const getRoleColor = (roleName: string) => {
    const colors: Record<string, string> = {
      'SUPERADMIN': 'bg-purple-100 text-purple-800 border-purple-200',
      'ADMIN': 'bg-blue-100 text-blue-800 border-blue-200',
      'GURU': 'bg-green-100 text-green-800 border-green-200',
      'SISWA': 'bg-gray-100 text-gray-800 border-gray-200'
    };
    return colors[roleName] || 'bg-gray-100 text-gray-800 border-gray-200';
  };

  const userStats = useMemo(() => [
    {
      title: "Total Pengguna",
      value: stats.total.toLocaleString('id-ID'),
      subtitle: "Klik untuk tampilkan semua",
      icon: <Users size={14} />,
      gradient: "from-blue-500 to-indigo-600",
      onClick: () => {
        setQuickStatusFilter('');
        setQuickRoleFilter('');
      }
    },
    {
      title: "Akun Aktif",
      value: stats.active.toLocaleString('id-ID'),
      subtitle: "Klik untuk filter akun aktif",
      icon: <UserCheck size={14} />,
      gradient: "from-emerald-500 to-teal-600",
      onClick: () => {
        setQuickStatusFilter('ACTIVE');
        setQuickRoleFilter('');
      }
    },
    {
      title: "Tidak Aktif",
      value: stats.inactive.toLocaleString('id-ID'),
      subtitle: "Klik untuk filter nonaktif",
      icon: <Shield size={14} />,
      gradient: "from-red-500 to-pink-600",
      onClick: () => {
        setQuickStatusFilter('INACTIVE');
        setQuickRoleFilter('');
      }
    },
    {
      title: isSuperAdmin ? "Cakupan Data" : "Akun Guru",
      value: isSuperAdmin ? 'GLOBAL' : stats.guruCount.toLocaleString('id-ID'),
      subtitle: isSuperAdmin ? "Semua sekolah terdaftar" : "Klik untuk filter role Guru",
      icon: <Building2 size={14} />,
      gradient: "from-purple-500 to-indigo-600",
      onClick: isSuperAdmin
        ? undefined
        : () => {
            setQuickRoleFilter('GURU');
            setQuickStatusFilter('');
          }
    }
  ], [stats, isSuperAdmin]);

  const breadcrumbs = useMemo(() => [
    { label: 'Manajemen', path: '/users' },
    { label: 'Pengguna', path: '/users' }
  ], []);

  return (
    <AcademicPageLayout
      hardeningModuleKey="userspage"
      breadcrumbs={breadcrumbs}
      stats={userStats}
      isLoadingStats={loadingStats}
      instruction={{
        title: "Manajemen Pengguna",
        description: "Kelola akun pengguna, hak akses (role), dan status aktifasi dalam satu tempat terpusat.",
        items: [
          { text: "ADMIN sekolah hanya dapat melihat pengguna di lingkungan sekolahnya sendiri." },
          { text: "Gunakan 'Reset Password' jika pengguna lupa kredensial mereka." },
          { text: "Hapus pengguna akan memutuskan semua akses mereka ke sistem ini." }
        ]
      }}
      canView={canManage}
      isLoading={isLoading}
    >
      <Card>
        <CardContent className="p-0">
          <UserList
            onEdit={handleEditUser}
            onView={handleViewUser}
            onAdd={handleAddUser}
            refreshTrigger={refreshTrigger}
            externalStatusFilter={quickStatusFilter}
            externalRoleFilter={quickRoleFilter}
          />
        </CardContent>
      </Card>

      {/* User Form Modal */}
      <Suspense fallback={<Loader size="lg" />}>
        <Modal
          isOpen={isModalOpen}
          onClose={handleModalClose}
          title={getModalTitle()}
          size={modalMode === 'view' ? 'lg' : 'md'}
        >
          <UserForm
            user={selectedUser}
            mode={modalMode}
            onSuccess={handleFormSuccess}
            onCancel={handleModalClose}
          />
        </Modal>
      </Suspense>
    </AcademicPageLayout>
  );
};

export default UserPage;
