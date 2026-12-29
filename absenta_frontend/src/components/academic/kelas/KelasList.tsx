import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import useConfirm from '../../../hooks/useConfirm';
import { 
  Search, 
  RefreshCw, 
  Plus, 
  Edit, 
  Download, 
  Trash2, 
  School, 
  Eye, 
  FileSpreadsheet, 
  Upload, 
  Users,
  AlertCircle,
  LayoutGrid,
  List,
  X
} from 'lucide-react';
import { KelasTreeDiagram } from './KelasTreeDiagram';
import { cn } from '../../../lib/utils';
import { 
  Table, 
  Button, 
  Badge, 
  Input,
  Modal,
  Loader,
  type Column
} from '../../ui';
import { getKelasList, deleteKelas, updateKelas, kelasQueryKeys } from '../../../api/academic/kelas.api';
import { getJurusanList } from '../../../api/academic/jurusan.api';
import { useJurusanOptions } from '../../../hooks/useJurusanOptions';
import type { Kelas, Jurusan } from '../../../types/academic';
import { useAuthStore } from '../../../store/authStore';
import { useCapabilities } from '../../../hooks/useCapabilities';
import toast from 'react-hot-toast';
import { SearchableSelect } from '../../ui/SearchableSelect';
import { useDebounce } from '../../../hooks/useDebounce';
import { useJenjang } from '../../../hooks/useJenjang';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { MobileAcademicList } from '../shared/MobileAcademicList';

interface KelasListProps {
  onEdit?: (kelas: Kelas) => void;
  onView?: (kelas: Kelas) => void;
  onAdd?: (tingkat?: number) => void;
  onAddBulk?: () => void;
  onImport?: () => void;
  onExport?: () => void;
  onOpenRekap?: () => void;
  isExporting?: boolean;
  refreshTrigger?: number;
  guruId?: string;
  activeTahunPelajaran?: string;
  jurusanId?: string;
  isJurusanDisabled?: boolean;
  readOnly?: boolean;
}

const KelasList = React.memo<KelasListProps>(({ 
  onEdit, 
  onView, 
  onAdd,
  onAddBulk,
  onImport,
  onExport,
  onOpenRekap,
  isExporting = false,
  refreshTrigger = 0,
  guruId = '',
  activeTahunPelajaran,
  jurusanId: propJurusanId,
  isJurusanDisabled = false,
  readOnly = false,
}) => {
  const confirm = useConfirm();
  const { can } = useCapabilities();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const invalidateKelasCache = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['kelas-options-list'] });
    queryClient.invalidateQueries({ queryKey: ['kurikulum-struktur'] });
    queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
  }, [queryClient]);

  const [viewMode, setViewMode] = useState<'tree' | 'table'>(() => (typeof window !== 'undefined' && window.innerWidth < 768 ? 'table' : 'tree'));

  useEffect(() => {
    if (isMobile) {
      setViewMode(prev => (prev === 'tree' ? 'table' : prev));
    }
  }, [isMobile]);

  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebounce(searchTerm, 400);

  // Reset pagination saat search term berubah
  useEffect(() => {
    setCurrentPage(1);
    setPageInput('1');
  }, [debouncedSearchTerm]);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [pageInput, setPageInput] = useState('1');
  const [deleting, setDeleting] = useState(false);
  
  // Bulk delete states
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkErrorDetails, setBulkErrorDetails] = useState<{ id: string; name: string; message: string }[]>([]);
  const [bulkErrorModalOpen, setBulkErrorModalOpen] = useState(false);

  // Filter states
  const [filterTingkat, setFilterTingkat] = useState('');
  const [filterJurusan, setFilterJurusan] = useState(propJurusanId || '');
  const [filterStatus, setFilterStatus] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    if (propJurusanId !== undefined) {
      setFilterJurusan(propJurusanId);
    }
  }, [propJurusanId]);

  // Jurusan options hook
  const { rawList: jurusanList } = useJurusanOptions();

  const { user } = useAuthStore();
  const { tingkatList, jenjang } = useJenjang();
  const hasJurusan = ['SMA', 'MA', 'SMK', 'MAK'].includes(String(jenjang || '').toUpperCase());

  // Queries using React Query
  const { data: listRes, isLoading: loading, refetch } = useQuery({
    queryKey: kelasQueryKeys.list({
      page: currentPage,
      limit: viewMode === 'tree' ? 200 : itemsPerPage,
      search: debouncedSearchTerm,
      tingkat: filterTingkat,
      jurusan_id: filterJurusan,
      guru_id: guruId,
      is_active: filterStatus
    }),
    queryFn: () => getKelasList(
      currentPage,
      viewMode === 'tree' ? 200 : itemsPerPage,
      debouncedSearchTerm,
      filterTingkat,
      filterJurusan,
      guruId,
      filterStatus
    ),
    staleTime: 5 * 60 * 1000,
  });

  const kelasList = useMemo(() => listRes?.data || [], [listRes]);
  const totalPages = listRes?.pagination?.totalPages || 1;
  const totalItems = listRes?.pagination?.total || 0;
  
  // Check if user can perform CRUD operations
  const canManage = useMemo(() => {
    if (readOnly) return false;
    return can('academic.structures.update') || can('academic.structures.delete');
  }, [readOnly, can]);

  const isFiltered = useMemo(() => {
    return searchTerm !== '' || filterTingkat !== '' || (filterJurusan !== '' && filterJurusan !== propJurusanId) || filterStatus !== '' || guruId !== '';
  }, [searchTerm, filterTingkat, filterJurusan, propJurusanId, filterStatus, guruId]);

  const handleResetFilter = useCallback(() => {
    setSearchTerm('');
    setFilterTingkat('');
    setFilterJurusan(propJurusanId || '');
    setFilterStatus('');
    setCurrentPage(1);
    setSelectedIds(new Set());
  }, [propJurusanId]);

  const allVisibleSelected = useMemo(() => {
    if (kelasList.length === 0) return false;
    return kelasList.every(k => selectedIds.has(k.id));
  }, [kelasList, selectedIds]);

  const mappedKelasList = useMemo(() => {
    let list = kelasList;
    if (tingkatList && tingkatList.length > 0) {
      const validTingkats = new Set([...tingkatList, ...kelasList.map(k => Number(k.tingkat))]);
      list = kelasList.filter(k => validTingkats.has(Number(k.tingkat)));
    }
    return list.map(k => ({
      ...k,
      jumlah_siswa: k.gender_counts?.total ?? k._count?.Siswa ?? 0,
      jumlah_laki: k.gender_counts?.laki_laki ?? 0,
      jumlah_perempuan: k.gender_counts?.perempuan ?? 0,
    }));
  }, [kelasList, tingkatList]);

  const visibleGenderTotals = useMemo(() => {
    let laki = 0;
    let perempuan = 0;
    let total = 0;
    for (const k of mappedKelasList) {
      laki += k.jumlah_laki || 0;
      perempuan += k.jumlah_perempuan || 0;
      total += k.jumlah_siswa || 0;
    }
    return { laki, perempuan, total };
  }, [mappedKelasList]);

  // Toggle active status handler
  const handleToggleActive = async (kelas: Kelas) => {
    if (kelas.is_active && (kelas._count?.Siswa || 0) > 0) {
      toast.error(`Kelas ${kelas.nama_kelas} tidak dapat dinonaktifkan karena masih memiliki siswa terdaftar.`);
      return;
    }

    try {
      setTogglingId(kelas.id);
      const targetState = !kelas.is_active;
      const response = await updateKelas(kelas.id, { is_active: targetState });
      if (response.success) {
        toast.success(`Kelas ${kelas.nama_kelas} berhasil ${targetState ? 'diaktifkan' : 'dinonaktifkan'}.`);
        refetch();
        invalidateKelasCache();
      } else {
        toast.error(response.message || 'Gagal mengubah status kelas');
      }
    } catch (err: any) {
      const errMsg = err.response?.data?.message || err.message || 'Terjadi kesalahan saat mengubah status kelas';
      toast.error(errMsg);
    } finally {
      setTogglingId(null);
    }
  };

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  // Handle page change
  const handlePageChange = useCallback((page: number) => {
    setCurrentPage(page);
  }, []);

  const handleItemsPerPageChange = useCallback((value: string) => {
    const n = parseInt(value, 10) || 10;
    setItemsPerPage(n);
    setCurrentPage(1); // Reset to first page
  }, []);

  const handlePageJump = useCallback(() => {
    let p = parseInt(pageInput, 10) || 1;
    if (p < 1) p = 1;
    if (p > totalPages) p = totalPages;
    handlePageChange(p);
  }, [pageInput, totalPages, handlePageChange]);

  // Handle delete
  const handleDelete = useCallback(async (kelas: Kelas) => {
    try {
      const ok = await confirm({
        title: 'Konfirmasi Hapus Kelas',
        description: (
          <div className="space-y-4">
            <div className="p-4 bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl flex items-start gap-3">
              <div className="bg-rose-100 dark:bg-rose-900/50 p-2 rounded-xl text-rose-600 dark:text-rose-400">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-black text-rose-900 dark:text-rose-300 uppercase tracking-tight">Tindakan Tidak Dapat Dibatalkan</p>
                <p className="text-[11px] text-rose-700 dark:text-rose-400 leading-relaxed">
                  Menghapus kelas <strong>{kelas.nama_kelas}</strong> akan menghapus seluruh keterkaitan data siswa, jadwal, dan absensi di kelas tersebut.
                </p>
              </div>
            </div>
            
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Tingkat</p>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Kelas {kelas.tingkat}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Jurusan</p>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">{kelas.Jurusan?.nama || 'Umum'}</p>
              </div>
            </div>
          </div>
        ),
        confirmText: 'Ya, Hapus Kelas',
        cancelText: 'Batal',
        style: 'danger',
        withProgress: true,
        progressLabel: 'Menghapus kelas...',
      });

      if (!ok) return;

      setDeleting(true);
      const response = await deleteKelas(kelas.id);
      
      if (response.success) {
        toast.success(response.message || 'Kelas berhasil dihapus');
        invalidateKelasCache();
        queryClient.invalidateQueries({ queryKey: kelasQueryKeys.all });
        refetch();
      } else {
        toast.error(response.message || 'Gagal menghapus kelas');
      }
    } catch (error: any) {
      console.error('Error deleting kelas:', error);
      const errorMessage = error.response?.data?.message || error.message || 'Terjadi kesalahan saat menghapus kelas';
      toast.error(errorMessage);
    } finally {
      setDeleting(false);
      confirm.setLoading(false);
    }
  }, [confirm, invalidateKelasCache, queryClient, refetch]);

  const handleBulkDelete = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    const total = ids.length;
    try {
      setBulkDeleting(true);
      const succeeded: string[] = [];
      const failed: string[] = [];

      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        try {
          const res = await deleteKelas(id);
          if (!res.success) throw new Error(res.message || 'Gagal menghapus');
          succeeded.push(id);
        } catch {
          failed.push(id);
        }
        // Update progress in the confirm dialog
        const pct = Math.round(((i + 1) / total) * 100);
        confirm.setLoading(true, pct);
      }

      if (failed.length > 0) {
        toast(`Berhasil: ${succeeded.length}, Gagal: ${failed.length}`, { icon: '⚠️' });
      } else {
        toast.success(`Berhasil menghapus ${succeeded.length} kelas`);
      }
      
      const next = new Set<string>(selectedIds);
      succeeded.forEach(id => next.delete(id));
      setSelectedIds(next);
      invalidateKelasCache();
      queryClient.invalidateQueries({ queryKey: kelasQueryKeys.all });
      refetch();
    } catch (err: any) {
      const msg = err?.message || 'Terjadi kesalahan saat bulk delete';
      toast.error(msg);
    } finally {
      setBulkDeleting(false);
      confirm.setLoading(false);
    }
  }, [selectedIds, confirm, invalidateKelasCache, queryClient, refetch]);

  // Table columns configuration
  const columns = useMemo(() => {
    const cols: Column[] = [
      { 
        key: 'nama_kelas', 
        label: 'Nama Kelas',
        sortable: true,
        render: (value: string, kelas: Kelas) => (
          <div>
            <div className="font-semibold text-gray-900 dark:text-gray-100">{value}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400">Tingkat {kelas.tingkat}</div>
          </div>
        )
      }
    ];

    if (hasJurusan) {
      cols.push({ 
        key: 'Jurusan', 
        label: 'Jurusan',
        render: (jurusan: any) => (
          <Badge variant="info">
            {jurusan?.nama || 'Umum'}
          </Badge>
        )
      });
    }

    cols.push(

    { 
      key: 'WaliKelas', 
      label: 'Wali Kelas',
      render: (waliKelas: any) => (
        <div className="text-xs text-gray-700 dark:text-gray-300">
          {waliKelas?.[0]?.Guru?.nama_guru || (
            <span className="text-gray-400">Belum ditentukan</span>
          )}
        </div>
      )
    },
    { 
      key: 'jumlah_laki', 
      label: 'L',
      sortable: true,
      render: (val: number) => (
        <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md text-xs font-bold bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/50 tabular-nums">
          {val || 0}
        </span>
      )
    },
    { 
      key: 'jumlah_perempuan', 
      label: 'P',
      sortable: true,
      render: (val: number) => (
        <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-md text-xs font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/50 tabular-nums">
          {val || 0}
        </span>
      )
    },
    { 
      key: 'jumlah_siswa', 
      label: 'Jumlah Siswa',
      sortable: true,
      render: (jumlahSiswa: number) => {
        const count = jumlahSiswa || 0;
        return (
          <div className={cn(
            "flex items-center gap-1.5 px-2.5 py-1 rounded-lg w-fit transition-all",
            count === 0 
              ? "bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-extrabold animate-pulse"
              : "text-gray-700 dark:text-gray-300 font-semibold"
          )}>
            <Users className={cn("w-3.5 h-3.5", count === 0 ? "text-rose-500" : "text-gray-400")} />
            <span className="text-xs tabular-nums">{count} siswa</span>
          </div>
        );
      }
    },
    {
      key: 'is_active',
      label: 'Status',
      render: (isActive: boolean, kelas: Kelas) => {
        const isToggling = togglingId === kelas.id;
        return (
          <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <Badge variant={isActive ? 'success' : 'error'} className="text-[10px] py-0.5 px-2.5 rounded-full font-bold">
              {isActive ? 'Aktif' : 'Nonaktif'}
            </Badge>
            {canManage && (
              <button
                type="button"
                onClick={() => handleToggleActive(kelas)}
                disabled={isToggling}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isActive ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-slate-300 dark:bg-slate-750'} ${isToggling ? 'opacity-50 cursor-not-allowed' : ''}`}
                style={{ transition: 'background-color 0.2s' }}
                aria-label={`Toggle status ${kelas.nama_kelas}`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${isActive ? 'translate-x-4' : 'translate-x-0'}`}
                  style={{ transition: 'transform 0.2s' }}
                />
              </button>
            )}
          </div>
        );
      }
    },
    { 
      key: 'actions', 
      label: 'Aksi', 
      render: (_: any, kelas: Kelas) => (
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onView?.(kelas)}
            aria-label="Lihat Detail Kelas"
            className="h-8 w-8 p-0 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20"
          >
            <Eye className="w-4 h-4" />
          </Button>
          {canManage && (
            <>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 w-8 p-0 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20"
                onClick={() => onEdit?.(kelas)}
                aria-label="Edit Data Kelas"
              >
                <Edit className="w-4 h-4" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 w-8 p-0 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                onClick={() => handleDelete(kelas)}
                aria-label="Hapus Data Kelas"
                disabled={deleting}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </>
          )}
        </div>
      )
    });

    return cols.filter(Boolean) as any;
  }, [canManage, onEdit, onView, confirm, handleDelete, allVisibleSelected, selectedIds, kelasList, togglingId, hasJurusan]);

  const renderMobileCard = useCallback((kelas: Kelas) => {
    const count = kelas.jumlah_siswa || 0;
    const waliKelasNama = (kelas.WaliKelas as any)?.[0]?.Guru?.nama_guru;

    return (
      <div
        key={kelas.id}
        role="button"
        tabIndex={0}
        onClick={() => onView?.(kelas)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onView?.(kelas);
          }
        }}
        aria-label={`Lihat detail ${kelas.nama_kelas}`}
        className="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-between gap-3"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="font-extrabold text-slate-900 dark:text-slate-100 text-sm leading-snug">
              {kelas.nama_kelas}
            </h4>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-md">
              Tk. {kelas.tingkat}
            </span>
            {!kelas.is_active && (
              <span className="text-[10px] font-bold text-rose-500 bg-rose-50 dark:bg-rose-950/40 px-1.5 py-0.5 rounded-md">
                Nonaktif
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">
            {waliKelasNama ? `Walas: ${waliKelasNama}` : 'Walas: -'} • {count} Siswa (L: {kelas.gender_counts?.laki_laki ?? 0}, P: {kelas.gender_counts?.perempuan ?? 0})
          </p>
        </div>

        <Button
          size="xs"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            onView?.(kelas);
          }}
          aria-label={`Lihat detail ${kelas.nama_kelas}`}
          className="rounded-xl px-3.5 py-1.5 font-bold text-xs border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          Detail
        </Button>
      </div>
    );
  }, [onView]);

  return (
    <div className="flex flex-col">
      {/* Toolbar Baris Kedua - Filter & Search (Desktop Only) */}
      <div className="hidden md:flex flex-col md:flex-row gap-4 p-4 border-b border-gray-100 dark:border-gray-800 bg-slate-50/20 dark:bg-slate-900/10 items-center">
        <div className="flex-1 relative w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <Input
            placeholder="Cari kelas..."
            aria-label="Cari Kelas"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-10 text-[13px] rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 shadow-sm pl-9 pr-9"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              title="Hapus pencarian"
              aria-label="Hapus kata kunci pencarian"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="w-full md:w-52">
          <SearchableSelect 
            value={filterTingkat}
            onValueChange={setFilterTingkat}
            options={[
              { label: "Semua Tingkat", value: "" },
              ...tingkatList.map(t => ({ label: `Tingkat ${t}`, value: String(t) }))
            ]}
            placeholder="Pilih Tingkat"
            triggerClassName="h-10 text-[13px] w-full rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 shadow-sm"
          />
        </div>
        {hasJurusan && !isJurusanDisabled && (
          <div className="w-full md:w-52">
            <SearchableSelect 
              value={filterJurusan}
              onValueChange={setFilterJurusan}
              options={[
                { label: "Semua Jurusan", value: "" },
                ...(jurusanList || [])?.map(j => ({ label: j.nama, value: j.id }))
              ]}
              placeholder="Pilih Jurusan"
              triggerClassName="h-10 text-[13px] w-full rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 shadow-sm"
            />
          </div>
        )}
        <div className="w-full md:w-52">
          <SearchableSelect 
            value={filterStatus}
            onValueChange={setFilterStatus}
            options={[
              { label: "Semua Status", value: "" },
              { label: "Aktif", value: "true" },
              { label: "Nonaktif", value: "false" }
            ]}
            placeholder="Pilih Status"
            triggerClassName="h-10 text-[13px] w-full rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 shadow-sm"
          />
        </div>
      </div>
      
      {viewMode === 'tree' ? (
        <div className="flex flex-col">
          {/* Tree View Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 border-b border-gray-100 dark:border-gray-800 bg-white/50 dark:bg-slate-900/10">
            <div className="flex flex-wrap items-center gap-2">
               {/* View Switcher Segmented Control */}
               <div className="flex bg-slate-100 dark:bg-slate-800 rounded-xl p-0.5 border border-slate-200/40 dark:border-slate-700/30 gap-0.5 mr-2">
                 <button
                   type="button"
                   onClick={() => setViewMode('tree')}
                   className={cn(
                     "px-2.5 py-1.5 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-wider transition-all",
                     (viewMode as string) === 'tree'
                       ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm"
                       : "text-slate-500 hover:text-slate-755 dark:hover:text-slate-300"
                   )}
                   title="Model Pohon"
                 >
                   <LayoutGrid className="w-3.5 h-3.5" />
                   <span>Pohon</span>
                 </button>
                 <button
                   type="button"
                   onClick={() => setViewMode('table')}
                   className={cn(
                     "px-2.5 py-1.5 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-wider transition-all",
                     (viewMode as string) === 'table'
                       ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm"
                       : "text-slate-500 hover:text-slate-755 dark:hover:text-slate-300"
                   )}
                   title="Mode Tabel"
                 >
                   <List className="w-3.5 h-3.5" />
                   <span>Tabel</span>
                 </button>
               </div>

               {canManage && onAdd && (
                  <Button 
                    onClick={() => onAdd()}
                    variant="toolbarPrimary"
                    size="toolbar"
                  >
                    <Plus className="w-4 h-4 mr-1.5" />
                    Tambah Kelas
                  </Button>
               )}
  
               {canManage && onImport && (
                  <Button
                    variant="toolbarOutline"
                    size="toolbar"
                    onClick={onImport}
                    className="rounded-xl"
                  >
                    <Upload className="w-3.5 h-3.5 mr-1.5" />
                    Import
                  </Button>
               )}
               
               {onOpenRekap && (
                 <Button
                   variant="toolbarOutline"
                   size="toolbar"
                   onClick={onOpenRekap}
                   className="rounded-xl border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                 >
                   <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                   Rekap Kelas
                 </Button>
               )}

               <Button
                 variant="toolbarOutline"
                 size="toolbar"
                 onClick={onExport}
                 disabled={isExporting}
                 className="rounded-xl"
               >
                  {isExporting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Exporting...
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5 mr-1.5" />
                      Export
                    </>
                  )}
               </Button>
  
               <Button
                 variant="toolbarOutline"
                 size="toolbarIcon"
                 onClick={() => refetch()}
                 aria-label="Refresh Data"
                 className="rounded-xl"
                 disabled={loading}
               >
                 <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
               </Button>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-4">
              <Loader size="lg" />
              <p className="text-sm text-slate-500 font-bold tracking-wide animate-pulse">Memuat Diagram Pohon Kelas...</p>
            </div>
          ) : mappedKelasList.length === 0 ? (
            <div className="text-center py-20 bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm mx-6 my-6">
              <School className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-slate-500 font-bold text-sm">Tidak ada data kelas ditemukan.</p>
            </div>
          ) : (
            <div className="p-6">
              <KelasTreeDiagram
                data={mappedKelasList}
                tingkatList={tingkatList}
                onAdd={canManage && onAdd ? (tingkat) => onAdd(tingkat) : undefined}
                onEdit={canManage && onEdit ? onEdit : undefined}
                onDelete={canManage ? handleDelete : undefined}
                onToggleActive={canManage ? handleToggleActive : undefined}
                togglingId={togglingId}
                canManage={canManage}
                activeTahunPelajaran={activeTahunPelajaran}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="bg-transparent overflow-hidden">
          {isMobile ? (
            <div className="p-4 space-y-4">
              {/* Mobile Search & Filter Section */}
              <div className="space-y-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
                <div className="relative w-full">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <Input
                    type="text"
                    placeholder="Cari kelas (Nama, Tingkat, Jurusan)..."
                    aria-label="Cari kelas"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 pr-9 h-10 rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                      title="Hapus pencarian"
                      aria-label="Hapus kata kunci pencarian"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <SearchableSelect 
                    value={filterTingkat}
                    onValueChange={setFilterTingkat}
                    options={[
                      { label: "Semua Tingkat", value: "" },
                      ...tingkatList.map(t => ({ label: `Tingkat ${t}`, value: String(t) }))
                    ]}
                    placeholder="Tingkat"
                    searchPlaceholder="Cari Tingkat..."
                    triggerClassName="h-9 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  />

                  {hasJurusan && (
                    <SearchableSelect 
                      value={filterJurusan}
                      onValueChange={setFilterJurusan}
                      options={[
                        { label: "Semua Jurusan", value: "" },
                        ...(jurusanList || [])?.map(j => ({ label: j.nama, value: j.id }))
                      ]}
                      placeholder="Jurusan"
                      searchPlaceholder="Cari Jurusan..."
                      triggerClassName="h-9 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    />
                  )}

                  <SearchableSelect 
                    value={filterStatus}
                    onValueChange={setFilterStatus}
                    options={[
                      { label: "Semua Status", value: "" },
                      { label: "Aktif", value: "true" },
                      { label: "Nonaktif", value: "false" }
                    ]}
                    placeholder="Status"
                    searchPlaceholder="Cari Status..."
                    triggerClassName="h-9 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  />

                  <div className="flex bg-slate-100 dark:bg-slate-800 rounded-xl p-0.5 border border-slate-200/40 dark:border-slate-700/30 gap-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode('tree')}
                      className={cn(
                        "flex-1 py-1 rounded-lg flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider transition-all",
                        (viewMode as string) === 'tree'
                          ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs"
                          : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                      )}
                      title="Model Pohon"
                    >
                      <LayoutGrid className="w-3 h-3" />
                      <span>Pohon</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      className={cn(
                        "flex-1 py-1 rounded-lg flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider transition-all",
                        (viewMode as string) === 'table'
                          ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs"
                          : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                      )}
                      title="Mode Tabel"
                    >
                      <List className="w-3 h-3" />
                      <span>Tabel</span>
                    </button>
                  </div>
                </div>

                {/* Action Buttons on Mobile */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {canManage && onAdd && (
                    <Button 
                      onClick={() => onAdd()}
                      variant="toolbarPrimary"
                      size="toolbar"
                      className="flex-1"
                    >
                      <Plus className="w-4 h-4 mr-1.5" />
                      Tambah Kelas
                    </Button>
                  )}
                  {canManage && onImport && (
                    <Button
                      onClick={onImport}
                      variant="toolbarOutline"
                      size="toolbar"
                    >
                      <Upload className="w-4 h-4 mr-1.5" />
                      Import
                    </Button>
                  )}
                  {onOpenRekap && (
                    <Button
                      onClick={onOpenRekap}
                      variant="toolbarOutline"
                      size="toolbar"
                      className="border-emerald-200 text-emerald-700"
                    >
                      <FileSpreadsheet className="w-4 h-4 mr-1.5" />
                      Rekap
                    </Button>
                  )}
                  {onExport && (
                    <Button
                      onClick={onExport}
                      variant="toolbarOutline"
                      size="toolbar"
                      disabled={isExporting}
                    >
                      <Download className="w-4 h-4 mr-1.5" />
                      Export
                    </Button>
                  )}
                  <Button
                    onClick={() => refetch()}
                    variant="toolbarGhost"
                    size="toolbar"
                    className="p-2"
                    aria-label="Refresh data"
                  >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  </Button>
                </div>
              </div>

              <MobileAcademicList
                title="Daftar Rombongan Belajar (Kelas)"
                data={mappedKelasList}
                loading={loading}
                totalItems={totalItems}
                emptyMessage="Tidak ada data kelas ditemukan"
                pagination={{
                  currentPage,
                  totalPages,
                  totalItems,
                  itemsPerPage,
                  onPageChange: handlePageChange,
                  onLimitChange: (limit) => {
                    setItemsPerPage(limit);
                    setCurrentPage(1);
                  }
                }}
                renderCard={renderMobileCard}
              />
            </div>
          ) : (
            <Table
              columns={columns}
              data={mappedKelasList}
              loading={loading}
              emptyMessage="Tidak ada data kelas ditemukan"
              compact={true}
              pagination={{
                currentPage,
                totalPages,
                totalItems,
                itemsPerPage,
                onPageChange: handlePageChange,
                onLimitChange: (limit) => {
                  setItemsPerPage(limit);
                  setCurrentPage(1);
                }
              }}
              paginationExtra={
                mappedKelasList.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/50 font-semibold tabular-nums">
                      Laki-laki: <strong>{visibleGenderTotals.laki}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/50 font-semibold tabular-nums">
                      Perempuan: <strong>{visibleGenderTotals.perempuan}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold tabular-nums">
                      Total: <strong>{visibleGenderTotals.total}</strong>
                    </span>
                  </div>
                ) : null
              }
              selectedRowKeys={selectedIds}
              onSelectedRowKeysChange={setSelectedIds}
              toolbarLeft={
                <div className="flex flex-wrap items-center gap-2">
                   {/* View Switcher Segmented Control */}
                   <div className="flex bg-slate-100 dark:bg-slate-800 rounded-xl p-0.5 border border-slate-200/40 dark:border-slate-700/30 gap-0.5 mr-2">
                     <button
                       type="button"
                       onClick={() => setViewMode('tree')}
                       className={cn(
                         "px-2.5 py-1.5 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-wider transition-all",
                         (viewMode as string) === 'tree'
                           ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm"
                           : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                       )}
                       title="Model Pohon"
                     >
                       <LayoutGrid className="w-3.5 h-3.5" />
                       <span>Pohon</span>
                     </button>
                     <button
                       type="button"
                       onClick={() => setViewMode('table')}
                       className={cn(
                         "px-2.5 py-1.5 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-wider transition-all",
                         (viewMode as string) === 'table'
                           ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm"
                           : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                       )}
                       title="Mode Tabel"
                     >
                       <List className="w-3.5 h-3.5" />
                       <span>Tabel</span>
                     </button>
                   </div>

                   {canManage && onAdd && (
                      <Button 
                        onClick={() => onAdd()}
                        variant="toolbarPrimary"
                        size="toolbar"
                      >
                        <Plus className="w-4 h-4 mr-1.5" />
                        Tambah Kelas
                      </Button>
                   )}
      
                   {canManage && onImport && (
                      <Button
                        variant="toolbarOutline"
                        size="toolbar"
                        onClick={onImport}
                        className="rounded-xl"
                      >
                        <Upload className="w-3.5 h-3.5 mr-1.5" />
                        Import
                      </Button>
                   )}
                   
                   {onOpenRekap && (
                     <Button
                       variant="toolbarOutline"
                       size="toolbar"
                       onClick={onOpenRekap}
                       className="rounded-xl border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                     >
                       <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                       Rekap Kelas
                     </Button>
                   )}

                   <Button
                     variant="toolbarOutline"
                     size="toolbar"
                     onClick={onExport}
                     disabled={isExporting}
                     className="rounded-xl"
                   >
                      {isExporting ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          Exporting...
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5 mr-1.5" />
                          Export
                        </>
                      )}
                   </Button>
      
                   <Button
                     variant="toolbarOutline"
                     size="toolbarIcon"
                     onClick={() => refetch()}
                     aria-label="Refresh Data"
                     className="rounded-xl"
                     disabled={loading}
                   >
                     <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                   </Button>
                </div>
              }
              toolbarRight={
                   selectedIds.size > 0 && canManage && (
                   <Button
                     variant="toolbarDanger"
                     size="toolbar"
                     onClick={async () => {
                       const ok = await confirm({
                         title: 'Hapus Kelas Terpilih',
                         description: `Anda yakin ingin menghapus ${selectedIds.size} kelas terpilih?`,
                         confirmText: 'Hapus',
                         cancelText: 'Batal',
                         style: 'danger',
                         withProgress: true,
                         progressLabel: `Menghapus ${selectedIds.size} kelas...`,
                       });
                       if (ok) await handleBulkDelete();
                     }}
                   >
                     <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                     Hapus Terpilih ({selectedIds.size})
                   </Button>
                )
              }
            />
          )}
        </div>
      )}

      <Modal
        isOpen={bulkErrorModalOpen}
        onClose={() => { setBulkErrorModalOpen(false); setBulkErrorDetails([]); }}
        title="Gagal Menghapus Beberapa Kelas"
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30 rounded-xl">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <p className="text-sm text-amber-700 dark:text-amber-300">
              Ada {bulkErrorDetails.length} data gagal dihapus karena keterkaitan relasi database (misal: kelas sudah memiliki riwayat absensi atau nilai).
            </p>
          </div>
          <div className="border border-slate-100 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-50 dark:divide-slate-800">
              {bulkErrorDetails?.map((e) => (
                <div key={e.id} className="p-4 flex flex-col gap-1 hover:bg-slate-50/50 dark:hover:bg-slate-900/50 transition-colors">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{e.name}</span>
                  <span className="text-[10px] text-rose-500 font-medium">{e.message}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <Button variant="outline" className="rounded-xl px-6" onClick={() => setBulkErrorModalOpen(false)}>Tutup</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
});

KelasList.displayName = 'KelasList';

export default KelasList;
