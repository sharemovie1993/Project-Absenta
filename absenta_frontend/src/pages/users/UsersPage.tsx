import React, { useState, useEffect, useMemo, lazy, Suspense, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Users, UserPlus, Shield, Building2, UserCheck, AlertTriangle, Trash2 } from 'lucide-react';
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
const UserReconciliationAuditModal = lazy(() =>
  import('../../components/management/UserReconciliationAuditModal').then((m) => ({
    default: m.UserReconciliationAuditModal,
  }))
);
import { getUsers, deleteUser, getUserReconciliationAudit, type User } from '../../api/user.api';
import { useAuthStore } from '../../store/authStore';
import { useAuth } from '../../hooks/useAuth';
import useConfirm from '../../hooks/useConfirm';
import { getTenantById } from '../../api/tenants.api';
import { isSystemSuperAdmin } from '../../utils/rbac';
import toast from 'react-hot-toast';
import axiosInstance from '../../lib/axiosInstance';

interface UserStats {
  total: number;
  active: number;
  inactive: number;
  guruCount: number;
  orphanCount: number;
  byRole: Record<string, number>;
}

type RoleItem = { id: string; name: string; description?: string | null };

const UserPage: React.FC = () => {
  const navigate = useNavigate();
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view'>('create');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [quickStatusFilter, setQuickStatusFilter] = useState<string>('');
  const [quickRoleFilter, setQuickRoleFilter] = useState<string>('');
  const [quickLinkageFilter, setQuickLinkageFilter] = useState<string>('');
  const [stats, setStats] = useState<UserStats>({
    total: 0,
    active: 0,
    inactive: 0,
    guruCount: 0,
    orphanCount: 0,
    byRole: {}
  });
  const [loadingStats, setLoadingStats] = useState(true);

  const { user, can, isAdmin, isLoading } = useAuth();
  const confirm = useConfirm();
  const [purgingOrphans, setPurgingOrphans] = useState(false);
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

  const { data: reconciliationPreview } = useQuery({
    queryKey: ['user-reconciliation-preview', statsTenantId, refreshTrigger],
    queryFn: getUserReconciliationAudit,
    enabled: !!user && !isSuperAdmin,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const missingAktifSiswaCount = reconciliationPreview?.data?.summary?.siswa_aktif_tanpa_user_count ?? 0;
  const totalMasterSiswaCount = reconciliationPreview?.data?.summary?.total_siswa_master ?? 0;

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

  const { data: reconciliationPreview } = useQuery({
    queryKey: ['user-reconciliation-preview', statsTenantId, refreshTrigger],
    queryFn: getUserReconciliationAudit,
    enabled: !!user && !isSuperAdmin,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const missingAktifSiswaCount = reconciliationPreview?.data?.summary?.siswa_aktif_tanpa_user_count ?? 0;
  const totalMasterSiswaCount = reconciliationPreview?.data?.summary?.total_siswa_master ?? 0;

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
      const [totalRes, activeRes, inactiveRes, guruRes, orphanRes] = await Promise.all([
        getUsers(1, 1, '', statsTenantId, statsOptions),
        getUsers(1, 1, '', statsTenantId, statsOptions, { status: 'ACTIVE' }),
        getUsers(1, 1, '', statsTenantId, statsOptions, { status: 'INACTIVE' }),
        getUsers(1, 1, '', statsTenantId, statsOptions, { role: 'GURU' }),
        getUsers(1, 1, '', statsTenantId, statsOptions, { linkage: 'ORPHAN' })
      ]);
      return {
        total: totalRes.success ? totalRes.pagination.total : 0,
        active: activeRes.success ? activeRes.pagination.total : 0,
        inactive: inactiveRes.success ? inactiveRes.pagination.total : 0,
        guruCount: guruRes.success ? guruRes.pagination.total : 0,
        orphanCount: orphanRes.success ? orphanRes.pagination.total : 0,
        byRole: {}
      };
    },
    enabled: !!user,
  });

  const { data: reconciliationPreview } = useQuery({
    queryKey: ['user-reconciliation-preview', statsTenantId, refreshTrigger],
    queryFn: getUserReconciliationAudit,
    enabled: !!user && !isSuperAdmin,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const missingAktifSiswaCount = reconciliationPreview?.data?.summary?.siswa_aktif_tanpa_user_count ?? 0;
  const totalMasterSiswaCount = reconciliationPreview?.data?.summary?.total_siswa_master ?? 0;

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

  const handlePurgeAllOrphans = useCallback(async () => {
    if (!canManage || stats.orphanCount <= 0 || purgingOrphans) return;
    const ok = await confirm({
      title: `Bersihkan ${stats.orphanCount.toLocaleString('id-ID')} Akun Yatim?`,
      description: `Seluruh ${stats.orphanCount.toLocaleString('id-ID')} akun yatim (tanpa profil Siswa/Guru & tanpa penugasan struktural) di seluruh database akan dihapus permanen. Akun Admin, TU, Guru, Siswa aktif, dan Alumni tetap aman terlindungi.`,
      confirmText: 'Ya, Bersihkan Semua',
      cancelText: 'Batal',
      style: 'danger',
      withProgress: true,
      progressLabel: 'Mengambil daftar seluruh akun yatim...',
    });
    if (!ok) return;

    try {
      setPurgingOrphans(true);
      confirm.setLoading(true, 5);

      // Ambil seluruh akun yatim lintas halaman (tidak terbatas 10 baris yang tampil di tabel)
      const allOrphans: User[] = [];
      let page = 1;
      const batchFetchLimit = 200;
      let totalPagesFetch = 1;

      do {
        const res = await getUsers(page, batchFetchLimit, '', statsTenantId, statsOptions, {
          linkage: 'ORPHAN',
        });
        const rows = Array.isArray(res?.data) ? res.data : [];
        allOrphans.push(...rows);
        totalPagesFetch = res?.pagination?.totalPages || 1;
        page++;
      } while (page <= totalPagesFetch && page <= 50);

      if (allOrphans.length === 0) {
        confirm.setLoading(false);
        toast.success('Tidak ada akun yatim yang tersisa.');
        setRefreshTrigger((prev) => prev + 1);
        return;
      }

      let succeeded = 0;
      let failed = 0;
      const chunkSize = 5;

      for (let i = 0; i < allOrphans.length; i += chunkSize) {
        const chunk = allOrphans.slice(i, i + chunkSize);
        const results = await Promise.allSettled(
          chunk.map(async (target) => {
            const targetTenant = isSuperAdmin ? target.tenant_id : user?.tenant_id;
            const res = await deleteUser(target.id, targetTenant);
            if (!res.success) throw new Error(res.message || 'Gagal menghapus');
            return target.id;
          })
        );
        for (const r of results) {
          if (r.status === 'fulfilled') succeeded++;
          else failed++;
        }
        const processed = Math.min(allOrphans.length, i + chunk.length);
        const pct = Math.min(99, Math.max(10, Math.round((processed / allOrphans.length) * 100)));
        confirm.setLoading(true, pct);
      }

      confirm.setLoading(true, 100);
      await new Promise((r) => setTimeout(r, 250));
      confirm.setLoading(false);

      if (failed > 0) {
        toast(`Pembersihan selesai: ${succeeded} berhasil dihapus, ${failed} gagal.`, { icon: '⚠️' });
      } else {
        toast.success(`Berhasil membersihkan seluruh ${succeeded.toLocaleString('id-ID')} akun yatim.`);
      }
      setQuickLinkageFilter('');
      setRefreshTrigger((prev) => prev + 1);
    } catch (err: unknown) {
      confirm.setLoading(false);
      const msg = err instanceof Error ? err.message : 'Gagal membersihkan akun yatim';
      toast.error(msg);
    } finally {
      setPurgingOrphans(false);
    }
  }, [canManage, stats.orphanCount, purgingOrphans, confirm, statsTenantId, statsOptions, isSuperAdmin, user?.tenant_id]);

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
        setQuickLinkageFilter('');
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
        setQuickLinkageFilter('');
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
        setQuickLinkageFilter('');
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
            setQuickLinkageFilter('');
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
      {!isSuperAdmin && (
        <div className="mb-3 px-4 py-2.5 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/25 border border-indigo-200/70 dark:border-indigo-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 flex-wrap">
            <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>
              <strong>Rekonsiliasi Akun vs Master Data:</strong>{' '}
              {totalMasterSiswaCount > 0 ? `${totalMasterSiswaCount.toLocaleString('id-ID')} master siswa lintas angkatan` : 'Audit keselarasan akun login'}
            </span>
            {missingAktifSiswaCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50">
                {missingAktifSiswaCount} Siswa Aktif Tanpa Akun
              </span>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setIsAuditModalOpen(true)}
            className="h-8 px-3 rounded-xl text-xs font-bold border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 dark:bg-slate-900 dark:border-indigo-800 dark:text-indigo-300 shrink-0"
          >
            Buka Audit Rekonsiliasi
          </Button>
        </div>
      )}

      {stats.orphanCount > 0 && (
        <div className="mb-3 px-4 py-2.5 rounded-2xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 text-xs text-rose-800 dark:text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>
              Terdeteksi <strong>{stats.orphanCount.toLocaleString('id-ID')} Akun Yatim (Tanpa Profil Siswa/Guru)</strong> dari seluruh{' '}
              <strong>{stats.total.toLocaleString('id-ID')}</strong> pengguna di database. Akun Admin, TU, dan alumni tetap terlindungi.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setQuickLinkageFilter(quickLinkageFilter === 'ORPHAN' ? '' : 'ORPHAN');
                setQuickRoleFilter('');
                setQuickStatusFilter('');
              }}
              className="h-8 px-3 rounded-xl text-xs font-bold border-rose-300 bg-white hover:bg-rose-100 text-rose-700 dark:bg-rose-950 dark:border-rose-800 dark:text-rose-200"
            >
              {quickLinkageFilter === 'ORPHAN'
                ? 'Tampilkan Semua'
                : `Tinjau (${stats.orphanCount.toLocaleString('id-ID')})`}
            </Button>
            {canManage && (
              <Button
                type="button"
                size="sm"
                disabled={purgingOrphans}
                onClick={handlePurgeAllOrphans}
                className="h-8 px-3 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-xs gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Bersihkan Semua ({stats.orphanCount.toLocaleString('id-ID')})
              </Button>
            )}
          </div>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          <UserList
            onEdit={handleEditUser}
            onView={handleViewUser}
            onAdd={handleAddUser}
            refreshTrigger={refreshTrigger}
            externalStatusFilter={quickStatusFilter}
            externalRoleFilter={quickRoleFilter}
            externalLinkageFilter={quickLinkageFilter}
            onDataMutated={() => setRefreshTrigger((prev) => prev + 1)}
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
      {/* Audit Rekonsiliasi Akun vs Master Data Modal */}
      {isAuditModalOpen && (
        <Suspense fallback={null}>
          <UserReconciliationAuditModal
            isOpen={isAuditModalOpen}
            onClose={() => setIsAuditModalOpen(false)}
            onFilterAlumniNonAktif={() => {
              setQuickLinkageFilter('SISWA_NON_AKTIF');
              setQuickStatusFilter('ACTIVE');
              setQuickRoleFilter('');
            }}
            onProvisionSuccess={() => setRefreshTrigger((prev) => prev + 1)}
          />
        </Suspense>
      )}
    </AcademicPageLayout>
  );
};

export default UserPage;
