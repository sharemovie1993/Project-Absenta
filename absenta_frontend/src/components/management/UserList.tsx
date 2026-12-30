import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Edit, Trash2, Eye, Plus, Search, RefreshCw, KeyRound } from 'lucide-react';
import { SearchableSelect } from '../ui/SearchableSelect';
import { Table, Button, Input, Modal, Badge, Loader, Card, CardHeader, CardTitle, CardContent, Checkbox } from '../ui';
import { getStatusBadgeClass, getStatusLabel } from '../../utils/layoutUtils';
import UserFilter, { type UserFilterState } from './UserFilter';
import { getUsers, deleteUser, resetUserPassword, type User } from '../../api/user.api';
import toast from 'react-hot-toast';
import useConfirm from '../../hooks/useConfirm';
import { useAuth } from '../../hooks/useAuth';
import { useDebounce } from '../../hooks/useDebounce';
import { isSystemSuperAdmin } from '../../utils/rbac';
interface UserListProps {
  onEdit?: (user: User) => void;
  onView?: (user: User) => void;
  onAdd?: () => void;
  refreshTrigger?: number;
  externalStatusFilter?: string;
  externalRoleFilter?: string;
  externalLinkageFilter?: string;
  onDataMutated?: () => void;
}
const UserList: React.FC<UserListProps> = ({
  onEdit,
  onView,
  onAdd,
  refreshTrigger = 0,
  externalStatusFilter,
  externalRoleFilter,
  externalLinkageFilter,
  onDataMutated
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<UserFilterState>({
    search: '',
    role: '',
    status: '',
    tenant: '',
    linkage: ''
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [pageInput, setPageInput] = useState('1');
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkErrorDetails, setBulkErrorDetails] = useState<{
    id: string;
    name: string;
    message: string;
  }[]>([]);
  const [bulkErrorModalOpen, setBulkErrorModalOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const {
    user,
    can,
    isAdmin,
    isSuperAdmin,
    isLoading: isAuthLoading
  } = useAuth();
  const confirm = useConfirm();
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Check if user can perform CRUD operations
  const canManage = useMemo(() => {
    return isAdmin || can('core.users.create') || can('core.users.update') || can('core.users.delete');
  }, [isAdmin, can]);
  const canDelete = useMemo(() => {
    return isAdmin || can('core.users.delete');
  }, [isAdmin, can]);
  const debouncedFilters = useDebounce(filters, 500);
  const loadUsers = useCallback(async () => {
    try {
      setLoading(true);
      const tenantId = isSuper ? undefined : user?.tenant_id;
      const response = await getUsers(currentPage, itemsPerPage, debouncedFilters.search, tenantId, {
        skipTenantHeader: isSystemSuperAdmin(user?.role, user?.tenant_id)
      }, {
        role: debouncedFilters.role,
        status: debouncedFilters.status,
        tenant: debouncedFilters.tenant,
        linkage: debouncedFilters.linkage
      });
      const usersData = Array.isArray((response as any)?.data) ? (response as any).data : [];
      const pagination = (response as any)?.pagination;
      setUsers(usersData);
      setTotalPages(pagination?.totalPages ?? (usersData.length > 0 ? Math.ceil(usersData.length / itemsPerPage) : 1));
      setTotalItems(pagination?.total ?? usersData.length);
      if (pagination?.page) setCurrentPage(pagination.page);
    } catch (error) {
      console.error('Failed to load users:', error);
      toast.error('Gagal memuat daftar pengguna');
    } finally {
      setLoading(false);
    }
  }, [currentPage, itemsPerPage, debouncedFilters, user]);
  useEffect(() => {
    loadUsers();
  }, [loadUsers, currentPage, debouncedFilters, refreshTrigger, itemsPerPage]);

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedFilters]);

  // Sinkronisasi filter cepat dari klik kartu statistik / banner Yatim di UsersPage
  useEffect(() => {
    if (
      externalStatusFilter === undefined &&
      externalRoleFilter === undefined &&
      externalLinkageFilter === undefined
    ) return;
    setFilters((prev) => ({
      ...prev,
      status: externalStatusFilter ?? prev.status,
      role: externalRoleFilter ?? prev.role,
      linkage: externalLinkageFilter ?? prev.linkage,
    }));
    setCurrentPage(1);
  }, [externalStatusFilter, externalRoleFilter, externalLinkageFilter]);
  const allVisibleSelected = useMemo(() => {
    if (users.length === 0) return false;
    return users.every(u => selectedIds.has(u.id));
  }, [users, selectedIds]);
  const handleItemsPerPageChange = useCallback((value: string) => {
    const n = parseInt(value, 10) || 10;
    setItemsPerPage(n);
    setCurrentPage(1);
  }, []);
  const handlePageJump = useCallback(() => {
    let p = parseInt(pageInput, 10) || 1;
    if (p < 1) p = 1;
    if (p > totalPages) p = totalPages;
    setCurrentPage(p);
  }, [pageInput, totalPages]);
  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);
  if (isAuthLoading) {
    return <Loader size="lg" />;
  }
  const isSuper = isSuperAdmin();
  const handleFiltersChange = (newFilters: UserFilterState) => {
    setFilters(newFilters);
  };
  const handleResetFilters = () => {
    setFilters({
      search: '',
      role: '',
      status: '',
      tenant: '',
      linkage: ''
    });
  };
  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
  };
  const handleDeleteClick = (user: User) => {
    setSelectedUser(user);
    setDeleteModalOpen(true);
  };
  const handleDeleteConfirm = async () => {
    if (!selectedUser) return;
    try {
      setDeleting(true);

      // Determine tenant ID based on user role (SUPERADMIN global only)
      const role = user?.role?.name || user?.role;
      // Prevent SUPERADMIN from deleting their own account (UI safety)
      if (isSystemSuperAdmin(role, user?.tenant_id) && selectedUser.id === user?.id) {
        toast.error('SUPERADMIN tidak boleh menghapus akun sendiri');
        return;
      }
      const tenantId = isSystemSuperAdmin(role, user?.tenant_id) ? selectedUser.tenant_id : user?.tenant_id;
      const response = await deleteUser(selectedUser.id, tenantId);
      if (response.success) {
        toast.success('Pengguna berhasil dihapus');
        await loadUsers();
      } else {
        toast.error(response.message || 'Failed to delete user');
      }
    } catch (error: any) {
      console.error('Error deleting user:', error);
      toast.error(error.response?.data?.message || 'An error occurred while deleting user');
    } finally {
      setDeleting(false);
      setDeleteModalOpen(false);
      setSelectedUser(null);
    }
  };
  const canDeleteUser = (targetUser: User) => {
    const role = user?.role?.name || user?.role;
    const tenantId = user?.tenant_id;
    // SUPERADMIN cannot delete self
    if (isSystemSuperAdmin(role, tenantId)) {
      if (targetUser.id === user?.id) return false;
      return true;
    }
    if (role === 'ADMIN') {
      // ADMIN can only delete users in their tenant and cannot delete SUPERADMIN
      return targetUser.tenant_id === user?.tenant_id && targetUser.role?.name !== 'SUPERADMIN';
    }
    return false;
  };
  const canResetPassword = (targetUser: User) => {
    const role = user?.role?.name || user?.role;
    const tenantId = user?.tenant_id;
    if (isSystemSuperAdmin(role, tenantId)) return true;
    if (role === 'ADMIN') {
      return targetUser.tenant_id === user?.tenant_id && targetUser.role?.name !== 'SUPERADMIN';
    }
    return false;
  };
  const canEditUser = (targetUser: User) => {
    const role = user?.role?.name || user?.role;
    const tenantId = user?.tenant_id;
    if (isSystemSuperAdmin(role, tenantId)) return true;
    if (role === 'ADMIN') {
      // ADMIN can only edit users in their tenant and cannot edit SUPERADMIN
      return targetUser.tenant_id === user?.tenant_id && targetUser.role?.name !== 'SUPERADMIN';
    }
    return false;
  };
  const getStatusBadge = (status: string) => {
    const cls = getStatusBadgeClass(status, 'users');
    const label = getStatusLabel(status, 'users');
    return <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium border ${cls}`}>{label}</span>;
  };
  const getRoleBadge = (roleName: string) => {
    const key = String(roleName || '').toUpperCase();
    const roleColors: Record<string, string> = {
      SUPERADMIN: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/50',
      ADMIN: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/50',
      GURU: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/50',
      SISWA: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/50',
      ORANG_TUA: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50',
      TATA_USAHA: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/50',
      TU: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/50',
      STAFF: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/50',
      ANGGOTA_KOPERASI_EXTERNAL: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50',
    };
    return (
      <Badge
        variant="outline"
        className={`font-bold text-[10.5px] px-2 py-0.5 rounded-md border ${
          roleColors[key] || 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
        }`}
      >
        {roleName}
      </Badge>
    );
  };
  if (loading && users.length === 0) {
    return <Card className="p-6">
        <div className="flex items-center justify-center h-64">
          <Loader size="lg" />
        </div>
      </Card>;
  }
  return <div className="flex flex-col">
      {/* Toolbar Terpadu 1 Baris: Filter & Search (kiri) + Tombol Aksi Ber-Affordance (kanan) */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex-1 min-w-0">
          <UserFilter filters={filters} onFiltersChange={handleFiltersChange} onReset={handleResetFilters} />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 px-2 xl:px-0">
          {canManage && selectedIds.size > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkDeleting}
              onClick={async () => {
                const ok = await confirm({
                  title: 'Hapus Beberapa Pengguna',
                  description: `Anda akan menghapus ${selectedIds.size} pengguna secara permanen. Lanjutkan?`,
                  confirmText: 'Hapus',
                  cancelText: 'Batal',
                  style: 'danger',
                  withProgress: true,
                  progressLabel: `Menghapus ${selectedIds.size} pengguna terpilih...`,
                });
                if (!ok) return;
                const role = user?.role?.name || user?.role;
                try {
                  setBulkDeleting(true);
                  confirm.setLoading(true, 5);
                  const ids = Array.from(selectedIds);
                  const failed: { id: string; name: string; message: string; }[] = [];
                  const succeeded: string[] = [];
                  const chunkSize = 5;

                  for (let i = 0; i < ids.length; i += chunkSize) {
                    const chunk = ids.slice(i, i + chunkSize);
                    const results = await Promise.allSettled(chunk.map(async id => {
                      const target = users.find(u => u.id === id);
                      const tenantId = isSystemSuperAdmin(role, user?.tenant_id) ? target?.tenant_id : user?.tenant_id;
                      const res = await deleteUser(id, tenantId);
                      if (!res.success) throw new Error(res.message || 'Gagal menghapus');
                      return id;
                    }));
                    results.forEach((r, idx) => {
                      const id = chunk[idx];
                      if (r.status === 'fulfilled') {
                        succeeded.push(id);
                      } else {
                        const u = users.find(x => x.id === id);
                        failed.push({
                          id,
                          name: u?.full_name || u?.email || id,
                          message: (r as any).reason?.message || 'Gagal menghapus'
                        });
                      }
                    });
                    const processed = Math.min(ids.length, i + chunk.length);
                    const pct = Math.min(99, Math.max(10, Math.round((processed / ids.length) * 100)));
                    confirm.setLoading(true, pct);
                  }

                  confirm.setLoading(true, 100);
                  await new Promise((r) => setTimeout(r, 200));
                  confirm.setLoading(false);

                  if (failed.length > 0) {
                    setBulkErrorDetails(failed);
                    setBulkErrorModalOpen(true);
                    toast(`Berhasil: ${succeeded.length}, Gagal: ${failed.length}`, { icon: '⚠️' });
                  } else {
                    toast.success(`Berhasil menghapus ${succeeded.length} pengguna`);
                  }
                  const next = new Set<string>(selectedIds);
                  succeeded.forEach(id => next.delete(id));
                  setSelectedIds(next);
                  await loadUsers();
                  onDataMutated?.();
                } catch (err: any) {
                  confirm.setLoading(false);
                  toast.error(err?.message || 'Terjadi kesalahan saat bulk delete');
                } finally {
                  setBulkDeleting(false);
                }
              }}
              className="h-9 px-3 rounded-xl border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/30 dark:border-rose-900/50 dark:text-rose-300 text-xs font-bold gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus ({selectedIds.size})
            </Button>
          )}

          {canManage && onAdd && (
            <Button
              type="button"
              size="sm"
              onClick={onAdd}
              className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Pengguna
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadUsers()}
            aria-label="Refresh Data"
            disabled={loading}
            className="h-9 px-3 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </Button>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white dark:bg-slate-950 overflow-hidden">
        <Table compact={true} columns={[...(canManage ? [{
        key: '__select',
        label: <Checkbox checked={allVisibleSelected} onCheckedChange={checked => {
          if (checked) {
            const next = new Set<string>(selectedIds);
            users.forEach(u => next.add(u.id));
            setSelectedIds(next);
          } else {
            const next = new Set<string>(selectedIds);
            users.forEach(u => next.delete(u.id));
            setSelectedIds(next);
          }
        }} label="Semua" />,
        className: 'w-16',
        render: (_: any, row: User) => <Checkbox checked={selectedIds.has(row.id)} onCheckedChange={checked => {
          const next = new Set<string>(selectedIds);
          if (checked) next.add(row.id);else next.delete(row.id);
          setSelectedIds(next);
        }} />
      }] : []), {
        key: 'full_name',
        label: 'Nama & Email',
        render: (value, row) => (
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-slate-100 leading-tight">
              {value || '-'}
            </div>
            <div className="text-[11px] font-mono text-slate-400 dark:text-slate-500 mt-0.5 truncate max-w-[260px]">
              {row.email}
            </div>
          </div>
        )
      }, {
        key: 'role',
        label: 'Role',
        render: (value, row) => getRoleBadge(row.role?.name || 'Unknown')
      }, {
        key: 'kelas',
        label: 'Profil & Kelas',
        render: (_: unknown, row: User) => {
          if (row.is_orphan) {
            return (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50">
                Yatim (Tanpa Profil)
              </span>
            );
          }
          if (row.guru) {
            return (
              <div className="flex flex-col items-start gap-0.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/50">
                  Terikat Guru
                </span>
                {row.guru.nip && (
                  <span className="text-[10px] font-mono text-slate-400">NIP {row.guru.nip}</span>
                )}
              </div>
            );
          }
          if (row.member || String(row.role?.name || '').toUpperCase().includes('KOPERASI')) {
            return (
              <div className="flex flex-col items-start gap-0.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                  Anggota Koperasi
                </span>
                {row.member?.member_no && (
                  <span className="text-[10px] font-mono text-slate-400">No. {row.member.member_no}</span>
                )}
              </div>
            );
          }
          const isSiswa = row.role?.name === 'SISWA';
          const kelasNama = row.kelas || row.siswa?.kelas?.nama_kelas;
          const siswaStatus = row.siswa?.status;
          if (!isSiswa) {
            return (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Akun Sistem / Staf
              </span>
            );
          }
          return (
            <div className="flex flex-wrap items-center gap-1">
              {kelasNama ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/50">
                  {kelasNama}
                </span>
              ) : (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40">
                  Belum Diplot
                </span>
              )}
              {siswaStatus && siswaStatus !== 'AKTIF' && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {siswaStatus}
                </span>
              )}
            </div>
          );
        }
      }, ...(isSuper ? [{
        key: 'tenant',
        label: 'Tenant',
        render: (value: unknown, row: User) => <div className="text-gray-600 dark:text-gray-400">
                  {row.tenant?.name || row.tenant_id || 'Superadmin'}
                </div>
      }] : []), {
        key: 'status',
        label: 'Status',
        render: (value, row) => getStatusBadge(row.status)
      }, {
        key: 'actions',
        label: 'Aksi',
        render: (value, row) => <div className="flex items-center gap-2">
                  {onView && <Button variant="outline" size="sm" onClick={() => onView(row)} aria-label={`Lihat Detail ${row.full_name}`} className="flex items-center">
                      <Eye className="h-4 w-4" />
                    </Button>}
                  
                  {onEdit && canEditUser(row) && <Button variant="outline" size="sm" onClick={() => onEdit(row)} aria-label={`Edit Data ${row.full_name}`} className="flex items-center">
                      <Edit className="h-4 w-4" />
                    </Button>}
                  {canResetPassword(row) && <Button variant="outline" size="sm" onClick={() => {
            setSelectedUser(row);
            setNewPassword('');
            setConfirmPassword('');
            setResetModalOpen(true);
          }} aria-label={`Reset Password ${row.full_name}`} className="flex items-center">
                      <KeyRound className="h-4 w-4" />
                    </Button>}
                  
                  {canDeleteUser(row) && <Button variant="outline" size="sm" onClick={() => handleDeleteClick(row)} aria-label={`Hapus Pengguna ${row.full_name}`} className="flex items-center text-red-600 hover:text-red-700 hover:bg-red-50">
                      <Trash2 className="h-4 w-4" />
                    </Button>}
                </div>
      }]} data={users} loading={loading} emptyMessage={filters.search || filters.role || filters.status || filters.tenant ? 'Tidak ada pengguna yang sesuai dengan filter.' : 'Belum ada pengguna yang terdaftar.'} pagination={{
        currentPage,
        totalPages,
        totalItems,
        itemsPerPage,
        onPageChange: handlePageChange,
        onLimitChange: limit => handleItemsPerPageChange(String(limit))
      }} />
      </div>

      {/* Delete Confirmation Modal */}
      <Modal isOpen={deleteModalOpen} onClose={() => setDeleteModalOpen(false)} title="Konfirmasi Hapus Pengguna" size="sm">
        <div className="space-y-4">
          <p className="text-gray-600 dark:text-gray-400">
            Apakah Anda yakin ingin menghapus pengguna <strong>{selectedUser?.full_name}</strong>?
            Tindakan ini tidak dapat dibatalkan.
          </p>
          
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setDeleteModalOpen(false)} disabled={deleting}>
              Batal
            </Button>
            <Button variant="danger" onClick={handleDeleteConfirm} disabled={deleting} className="flex items-center">
              {deleting && <Loader size="sm" className="mr-2" />}
              Hapus
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={resetModalOpen} onClose={() => setResetModalOpen(false)} title="Reset Password Pengguna" size="sm">
        <div className="space-y-4">
          <div className="text-sm text-gray-600 dark:text-gray-400">
            Atur password baru untuk <strong>{selectedUser?.full_name || selectedUser?.email}</strong>.
          </div>
          <div className="space-y-3">
            <Input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Password baru" />
            <Input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Konfirmasi password" />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setResetModalOpen(false)} disabled={resetting}>Batal</Button>
            <Button onClick={async () => {
            if (!selectedUser) return;
            if (!newPassword || newPassword.length < 8) {
              toast.error('Password minimal 8 karakter');
              return;
            }
            if (newPassword !== confirmPassword) {
              toast.error('Konfirmasi password tidak cocok');
              return;
            }
            try {
              setResetting(true);
              const role = user?.role?.name || user?.role;
              const tenantId = isSystemSuperAdmin(role, user?.tenant_id) ? selectedUser.tenant_id : user?.tenant_id;
              const res = await resetUserPassword(selectedUser.id, newPassword, tenantId || undefined);
              if (res.success) {
                toast.success('Password berhasil direset');
                setResetModalOpen(false);
                setSelectedUser(null);
                await loadUsers();
              } else {
                toast.error(res.message || 'Gagal reset password');
              }
            } catch (err: any) {
              toast.error(err?.response?.data?.message || 'Terjadi kesalahan saat reset password');
            } finally {
              setResetting(false);
            }
          }} disabled={resetting}>
              {resetting && <Loader size="sm" className="mr-2" />}
              Reset Password
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={bulkErrorModalOpen} onClose={() => {
      setBulkErrorModalOpen(false);
      setBulkErrorDetails([]);
    }} title="Gagal Menghapus Beberapa Pengguna">
        <div className="space-y-3">
          <div className="text-sm">Ada {bulkErrorDetails.length} data gagal dihapus karena relasi atau batasan.</div>
          <div className="border rounded p-3 max-h-64 overflow-auto">
            {bulkErrorDetails.map(e => <div key={e.id} className="text-sm py-1 border-b last:border-b-0 border-slate-200 dark:border-slate-700">
                {e.name}: {e.message}
              </div>)}
          </div>
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setBulkErrorModalOpen(false)}>Tutup</Button>
          </div>
        </div>
      </Modal>
    </div>;
};
export default UserList;