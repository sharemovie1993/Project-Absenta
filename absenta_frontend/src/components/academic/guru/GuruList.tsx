import React, { useState, useCallback, useMemo, Suspense, lazy } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import useConfirm from '../../../hooks/useConfirm';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../../store/authStore';
import { useCapabilities } from '../../../hooks/useCapabilities';
import { 
  Edit, 
  Trash2, 
  Eye, 
  Plus, 
  Search, 
  RefreshCw, 
  Download, 
  Upload,
  FileSpreadsheet,
  AlertCircle,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Check,
  Edit2,
  X,
  Zap,
  Camera,
  Wrench,
  LogIn,
  MessageSquare,
  Columns3,
  SlidersHorizontal
} from 'lucide-react';
import { 
  Button, 
  Input, 
  Modal, 
  Badge, 
  Loader,
  SectionCard,
  Checkbox,
  Skeleton
} from '../../ui';
import { UniversalTeacherIdentity } from '@/components/common/UniversalTeacherIdentity';
import { useAcademicFilter, AcademicFilterToolbar } from '@/components/common/academic-filter';

// Lazy load Table to improve mobile performance (TBT)
const Table = lazy(() => import('../../ui/Table').then(module => ({ default: module.Table })));
import { SearchableSelect } from '../../ui/SearchableSelect';
import { MobileAcademicList } from '../shared/MobileAcademicList';
import { QuickEditCell } from '../shared/QuickEditCell';
import { ExpressRfidPairingModal } from '../shared/ExpressRfidPairingModal';
import { ExpressPhotoStudioModal } from '../shared/ExpressPhotoStudioModal';
import { ToolsModal, type ToolKey } from '../../shared/ToolsModal';
import { WaNormalizationModal } from '../../shared/WaNormalizationModal';
import { GuruBulkPasswordModal } from './GuruBulkPasswordModal';
import { UniversalSendWaModal } from '@/components/ui/UniversalSendWaModal';
import { getGuruList, deleteGuru, updateGuru, guruQueryKeys, normalizeGuruWaPhones, getGuruPositions, getGuruAppTelemetryStats } from '../../../api/academic/guru.api';
import type { Guru } from '../../../types/academic';
import { useIsMobile } from '../../../hooks/useIsMobile';

interface GuruListProps {
  onEdit?: (guru: Guru) => void;
  onView?: (guru: Guru) => void;
  onAdd?: () => void;
  onImport?: () => void;
  onExport?: () => void;
  isExporting?: boolean;
  refreshTrigger?: number;
  onRefresh?: () => void;
}

const GuruList: React.FC<GuruListProps> = React.memo(({ 
  onEdit, 
  onView, 
  onAdd,
  onImport,
  onExport,
  isExporting = false,
  refreshTrigger = 0,
  onRefresh
}) => {
  const isMobile = useIsMobile();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { can, isAdmin } = useCapabilities();
  const { user, isImpersonating, impersonateGuruAction } = useAuthStore();
  const isSuperAdmin = user?.role?.name === 'SUPERADMIN' || user?.tenant_id === 'system';
  const canImpersonate = useMemo(() => (isAdmin || isSuperAdmin) && !isImpersonating, [isAdmin, isSuperAdmin, isImpersonating]);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false); // hanya untuk operasi delete/toggle
  const queryClient = useQueryClient();

  // Unified Academic Filter Engine (SSOT untuk Tahun Pelajaran & Search)
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: false,
    enableTingkat: false,
    enableKelas: false,
    enableSearch: true,
    searchDebounceMs: 400,
    searchPlaceholder: 'Cari guru (NIP, Nama, RFID)...',
  });

  const [filterPosition, setFilterPosition] = useState<string>('ALL');
  const [filterGender, setFilterGender] = useState<string>('ALL');
  const [filterJenisPtk, setFilterJenisPtk] = useState<string>('ALL');
  const [filterAppInstalled, setFilterAppInstalled] = useState<string>('ALL'); // 'ALL' | 'INSTALLED' | 'NOT_INSTALLED'
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // Column visibility picker (persisted di localStorage agar Admin bebas atur kolom tampil)
  type OptionalGuruColumnKey = 'nip' | 'active_positions' | 'no_hp' | 'jenis_ptk' | 'status' | 'app_telemetry';
  const GURU_COLS_STORAGE_KEY = 'absenta:guru-list:visible-cols:v1';
  const DEFAULT_VISIBLE_COLS: Record<OptionalGuruColumnKey, boolean> = {
    nip: false,
    active_positions: true,
    no_hp: false,
    jenis_ptk: false,
    status: true,
    app_telemetry: false,
  };
  const OPTIONAL_COLUMN_DEFS: Array<{ key: OptionalGuruColumnKey; label: string }> = [
    { key: 'nip', label: 'NIP (Kolom Terpisah)' },
    { key: 'active_positions', label: 'Jabatan / Penugasan' },
    { key: 'no_hp', label: 'No. HP / WhatsApp' },
    { key: 'jenis_ptk', label: 'Jenis PTK (Guru / TU)' },
    { key: 'status', label: 'Status Aktif' },
    { key: 'app_telemetry', label: 'Aplikasi Mobile' },
  ];

  const [visibleCols, setVisibleCols] = useState<Record<OptionalGuruColumnKey, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem(GURU_COLS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return { ...DEFAULT_VISIBLE_COLS, ...parsed };
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_VISIBLE_COLS;
  });
  const [isColumnMenuOpen, setIsColumnMenuOpen] = useState(false);

  const toggleColumnVisibility = useCallback((key: OptionalGuruColumnKey) => {
    setVisibleCols((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(GURU_COLS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const setAllColumnsPreset = useCallback((mode: 'compact' | 'all') => {
    const next: Record<OptionalGuruColumnKey, boolean> =
      mode === 'all'
        ? { nip: true, active_positions: true, no_hp: true, jenis_ptk: true, status: true, app_telemetry: true }
        : { nip: false, active_positions: true, no_hp: false, jenis_ptk: false, status: true, app_telemetry: false };
    setVisibleCols(next);
    try {
      window.localStorage.setItem(GURU_COLS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const activeSecondaryFilterCount = useMemo(() => {
    let count = 0;
    if (filterPosition !== 'ALL') count += 1;
    if (filterJenisPtk !== 'ALL') count += 1;
    if (filterGender !== 'ALL') count += 1;
    if (filterAppInstalled !== 'ALL') count += 1;
    return count;
  }, [filterPosition, filterJenisPtk, filterGender, filterAppInstalled]);

  const activeOptionalColumnCount = useMemo(
    () => Object.values(visibleCols).filter(Boolean).length,
    [visibleCols]
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Modal Colek WA Unduh APK
  const [waModalConfig, setWaModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    subtitle: string;
    defaultMessage: string;
    defaultRecipientType: 'TEACHER' | 'MANUAL';
    defaultRecipientTarget?: string;
    defaultRecipientLabel?: string;
  }>({
    isOpen: false,
    title: 'Colek WhatsApp Unduh Aplikasi Absenta',
    subtitle: 'Kirim pesan pengingat instalasi aplikasi mobile',
    defaultMessage: '',
    defaultRecipientType: 'TEACHER',
  });

  const handleColekDownloadApk = useCallback((guru: Guru) => {
    const phone = guru.no_hp || (guru.User as any)?.no_hp || '';
    const apkDownloadUrl = `${window.location.origin}/download/absenta.apk`;
    const message = `Yth. Bapak/Ibu *${guru.nama_guru}*,

Mengingatkan untuk mengunduh dan memasang Aplikasi Mobile Absenta pada perangkat Android Bapak/Ibu:
📱 *Link Unduh APK*: ${apkDownloadUrl}

Fitur pada aplikasi mobile:
• Presensi kehadiran harian & tap gerbang
• Notifikasi real-time jadwal & aktivitas akademik
• Penilaian bimbingan PKL & sidang (khusus pembimbing & penguji)
• Pengisian jurnal & pantauan kelas binaan

Terima kasih atas kerja samanya.
— _Admin Absenta_`;

    setWaModalConfig({
      isOpen: true,
      title: `Colek Unduh APK: ${guru.nama_guru}`,
      subtitle: `Kirim pengingat instalasi aplikasi mobile ke ${guru.nama_guru}`,
      defaultMessage: message,
      defaultRecipientType: phone ? 'TEACHER' : 'MANUAL',
      defaultRecipientTarget: phone,
      defaultRecipientLabel: guru.nama_guru,
    });
  }, []);

  // Ambil daftar jabatan organisasi aktif untuk filter
  const { data: positionsData } = useQuery({
    queryKey: ['guru-positions-list'],
    queryFn: getGuruPositions,
    staleTime: 10 * 60 * 1000,
  });

  const positionOptions = useMemo(() => [
    { label: 'Semua Jabatan Organisasi', value: 'ALL' },
    { label: '⭐ Memiliki Jabatan Organisasi', value: 'HAS_ANY_POSITION' },
    { label: '👤 Guru Tanpa Tugas Tambahan', value: 'NO_POSITION' },
    ...(positionsData || []).map((p) => ({
      label: `${p.name} (${p.code})`,
      value: p.code,
    })),
  ], [positionsData]);
  
  const [selectedGuru, setSelectedGuru] = useState<Guru | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkErrorDetails, setBulkErrorDetails] = useState<{ id: string; name: string; message: string }[]>([]);
  const [bulkErrorModalOpen, setBulkErrorModalOpen] = useState(false);
  const [isRfidPairingOpen, setIsRfidPairingOpen] = useState(false);
  const [isPhotoStudioOpen, setIsPhotoStudioOpen] = useState(false);
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isWaNormalizeOpen, setIsWaNormalizeOpen] = useState(false);
  const [isBulkPasswordOpen, setIsBulkPasswordOpen] = useState(false);
  
  // States untuk Analitis & Validasi Data NIP Guru
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisStepText, setAnalysisStepText] = useState('');
  const [activeAnalysisTab, setActiveAnalysisTab] = useState<'missingNip' | 'duplicateNip'>('missingNip');
  const [analysisResults, setAnalysisResults] = useState<{
    totalChecked: number;
    missingNip: Guru[];
    duplicateNip: { nip: string; gurus: Guru[] }[];
  }>({
    totalChecked: 0,
    missingNip: [],
    duplicateNip: [],
  });

  const handleRunAnalysis = async () => {
    setIsAnalysing(true);
    setAnalysisProgress(0);
    setShowAnalysisModal(true);
    setAnalysisStepText('Menghubungkan ke server dan mengambil data guru...');

    try {
      setAnalysisProgress(20);
      const res = await getGuruList(1, 5000);
      setAnalysisProgress(50);
      const allGurus = res.data || [];
      const totalCount = allGurus.length;

      // 1. Cek NIP Kosong / NIP Sementara (999xxxxxxx)
      setAnalysisStepText('Memeriksa guru yang belum memiliki NIP atau NIP sementara (999)...');
      await new Promise(r => setTimeout(r, 200));
      setAnalysisProgress(75);
      const missingNip = allGurus.filter(g => !g.nip || g.nip.trim() === '' || g.nip === '-' || g.nip.startsWith('999'));

      // 2. Cek NIP Duplikat
      setAnalysisStepText('Mendeteksi duplikasi NIP di dalam sistem...');
      await new Promise(r => setTimeout(r, 200));
      setAnalysisProgress(90);
      const nipGroups: Record<string, Guru[]> = {};
      allGurus.forEach(g => {
        const nip = g.nip ? g.nip.trim() : '';
        if (nip && nip !== '-' && !nip.startsWith('999')) {
          if (!nipGroups[nip]) nipGroups[nip] = [];
          nipGroups[nip].push(g);
        }
      });
      const duplicateNip = Object.entries(nipGroups)
        .filter(([_, gurus]) => gurus.length > 1)
        .map(([nip, gurus]) => ({ nip, gurus }));

      setAnalysisStepText('Menyusun hasil laporan kualitas data guru...');
      await new Promise(r => setTimeout(r, 150));
      setAnalysisProgress(100);

      setAnalysisResults({
        totalChecked: totalCount,
        missingNip,
        duplicateNip,
      });

      if (missingNip.length > 0) setActiveAnalysisTab('missingNip');
      else if (duplicateNip.length > 0) setActiveAnalysisTab('duplicateNip');
      else setActiveAnalysisTab('missingNip');

      setIsAnalysing(false);
      toast.success('Pemeriksaan kualitas NIP guru selesai!');
    } catch (err) {
      console.error('Failed to run guru data analysis:', err);
      toast.error('Gagal memvalidasi data guru.');
      setIsAnalysing(false);
      setShowAnalysisModal(false);
    }
  };
  
  const isFiltered = useMemo(() => {
    return (
      Boolean(academicFilter.values.searchQuery) ||
      filterPosition !== 'ALL' ||
      filterGender !== 'ALL' ||
      filterJenisPtk !== 'ALL' ||
      filterAppInstalled !== 'ALL'
    );
  }, [academicFilter.values.searchQuery, filterPosition, filterGender, filterJenisPtk, filterAppInstalled]);

  const handleResetFilter = useCallback(() => {
    academicFilter.setSearchQuery('');
    setFilterPosition('ALL');
    setFilterGender('ALL');
    setFilterJenisPtk('ALL');
    setFilterAppInstalled('ALL');
    setCurrentPage(1);
    setPageInput('1');
  }, [academicFilter]);

  // Reset pagination ke halaman 1 setiap kali filter berubah
  React.useEffect(() => {
    setCurrentPage(1);
    setPageInput('1');
  }, [
    academicFilter.debouncedSearchQuery,
    academicFilter.values.tahunPelajaranId,
    filterPosition,
    filterGender,
    filterJenisPtk,
    filterAppInstalled
  ]);
  
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // ── useQuery: Fetch guru list ────────────────────────────────────────────
  const { data: listRes, isLoading: isListLoading, refetch } = useQuery({
    queryKey: guruQueryKeys.list({ 
      page: currentPage, 
      limit: itemsPerPage, 
      search: academicFilter.debouncedSearchQuery, 
      status: 'ALL', 
      gender: filterGender, 
      jenis_ptk: filterJenisPtk,
      tahun_pelajaran_id: academicFilter.values.tahunPelajaranId,
      position_code: filterPosition,
      is_app_installed: filterAppInstalled !== 'ALL' ? (filterAppInstalled === 'INSTALLED') : ''
    }),
    queryFn: () => getGuruList(
      currentPage, 
      itemsPerPage, 
      academicFilter.debouncedSearchQuery, 
      'ALL', 
      filterGender, 
      filterJenisPtk,
      academicFilter.values.tahunPelajaranId,
      filterPosition,
      filterAppInstalled !== 'ALL' ? (filterAppInstalled === 'INSTALLED') : ''
    ),
    staleTime: 5 * 60 * 1000,
  });

  // Query Telemetry Adopsi Aplikasi Mobile Guru
  const { data: telemetryStatsRes } = useQuery({
    queryKey: ['guru-telemetry-stats'],
    queryFn: () => getGuruAppTelemetryStats(),
    staleTime: 2 * 60 * 1000,
  });
  const telemetryStats = telemetryStatsRes?.data;

  const gurus = useMemo(() => listRes?.data || [], [listRes]);
  const totalPages = listRes?.pagination?.totalPages || 1;
  const totalItems = listRes?.pagination?.total || 0;
  
  // Check if user can perform CRUD operations
  const canManage = useMemo(() => {
    return can('academic.teachers.update') || can('academic.teachers.delete');
  }, [can]);

  const allVisibleSelected = useMemo(() => {
    if (gurus.length === 0) return false;
    return gurus.every(g => selectedIds.has(g.id));
  }, [gurus, selectedIds]);



  // Reset page input saat currentPage berubah
  const handlePageChange = useCallback((page: number) => {
    setCurrentPage(page);
    setPageInput(String(page));
  }, []);

  const handleItemsPerPageChange = useCallback((value: string) => {
    const n = parseInt(value, 10) || 10;
    setItemsPerPage(n);
    setCurrentPage(1);
  }, []);

  const handlePageJump = useCallback(() => {
    let p = parseInt(pageInput, 10) || 1;
    if (p < 1) p = 1;
    if (p > totalPages) p = totalPages;
    handlePageChange(p);
  }, [pageInput, totalPages, handlePageChange]);

  const invalidateGuruCache = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: guruQueryKeys.all });
    queryClient.invalidateQueries({ queryKey: ['academic-identity-guru'] });
    queryClient.invalidateQueries({ queryKey: ['guru-options-list'] });
    queryClient.invalidateQueries({ queryKey: ['wali-kelas-options-list'] });
    queryClient.invalidateQueries({ queryKey: ['teacher-discipline-leaderboard-modal'] });
    queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
    queryClient.invalidateQueries({ queryKey: ['users'] });
    queryClient.invalidateQueries({ queryKey: ['admin-overview-stats'] });
  }, [queryClient]);

  // Handle delete
  const handleDelete = useCallback(async (guru: Guru) => {
    try {
      const ok = await confirm({
        title: 'Konfirmasi Hapus Guru',
        description: (
          <div className="space-y-4">
            <div className="p-4 bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl flex items-start gap-3">
              <div className="bg-rose-100 dark:bg-rose-900/50 p-2 rounded-xl text-rose-600 dark:text-rose-400">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-black text-rose-900 dark:text-rose-300 uppercase tracking-tight">Tindakan Tidak Dapat Dibatalkan</p>
                <p className="text-[11px] text-rose-700 dark:text-rose-400 leading-relaxed">
                  Menghapus guru <strong>{guru.nama_guru}</strong> akan berdampak pada jadwal mengajar, absensi, dan data akademik lainnya yang terkait.
                </p>
              </div>
            </div>
            
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">NIP / NUPTK</p>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{guru.nip || '-'}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Email Akun</p>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">{guru.User?.email || '-'}</p>
              </div>
            </div>
          </div>
        ),
        confirmText: 'Ya, Hapus Data',
        cancelText: 'Batal',
        style: 'danger',
        withProgress: true,
        progressLabel: 'Menghapus data guru...',
      });

      if (!ok) return;

      setDeleting(true);
      const response = await deleteGuru(guru.id);
      
      if (response.success) {
        toast.success(response.message || 'Guru berhasil dihapus');
        invalidateGuruCache();
        queryClient.invalidateQueries({ queryKey: guruQueryKeys.all });
        refetch();
        onRefresh?.();
      } else {
        toast.error(response.message || 'Gagal menghapus guru');
      }
    } catch (error: any) {
      console.error('Error deleting guru:', error);
      const errorMessage = error.response?.data?.message || 'Terjadi kesalahan saat menghapus guru';
      toast.error(errorMessage);
    } finally {
      setDeleting(false);
      confirm.setLoading(false);
    }
  }, [confirm, invalidateGuruCache, queryClient, refetch, onRefresh]);

  // Handle Impersonate (Login Sebagai Guru)
  const handleImpersonate = useCallback(async (guru: Guru) => {
    try {
      const ok = await confirm({
        title: `Login Sebagai ${guru.nama_guru}?`,
        description: (
          <div className="space-y-3">
            <div className="p-3.5 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 rounded-2xl flex items-start gap-3">
              <div className="bg-indigo-600 text-white p-2 rounded-xl shrink-0 shadow-sm">
                <LogIn size={20} />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-black text-indigo-950 dark:text-indigo-200">
                  Mode Pengawasan Impersonasi
                </p>
                <p className="text-[11px] text-indigo-800 dark:text-indigo-300 leading-relaxed">
                  Anda akan masuk ke dalam sistem sebagai <strong>{guru.nama_guru}</strong> ({guru.nip ? `NIP: ${guru.nip}` : guru.status_kepegawaian || 'Guru'}). Anda dapat memeriksa dashboard, jadwal mengajar, dan bank soal dari sudut pandang guru tersebut.
                </p>
              </div>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              💡 <strong>Tips:</strong> Anda dapat kembali ke akun Administrator kapan saja menggunakan tombol di banner oranye pada bagian atas layar.
            </div>
          </div>
        ),
        style: 'primary',
        confirmText: 'Ya, Login Sebagai Guru',
        cancelText: 'Batal'
      });

      if (!ok) return;

      setImpersonatingId(guru.id);
      await impersonateGuruAction(guru.id);
      toast.success(`Berhasil login sebagai ${guru.nama_guru}`);
      navigate('/dashboard');
    } catch (err: any) {
      toast.error(err.message || 'Gagal login sebagai guru');
    } finally {
      setImpersonatingId(null);
    }
  }, [confirm, impersonateGuruAction, navigate]);

  const [togglingJenisPtkId, setTogglingJenisPtkId] = useState<string | null>(null);


  const handleToggleActive = useCallback(async (guru: Guru) => {
    try {
      setTogglingId(guru.id);
      const currentStatus = guru.User?.status || 'ACTIVE';
      const targetState = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      const response = await updateGuru(guru.id, { status: targetState });
      if (response.success) {
        toast.success(`Status ${guru.nama_guru} berhasil diubah.`);
        invalidateGuruCache();
        queryClient.invalidateQueries({ queryKey: guruQueryKeys.all });
        refetch();
        onRefresh?.();
      } else {
        toast.error(response.message || 'Gagal mengubah status');
      }
    } catch (error: any) {
      console.error('Error toggling guru status:', error);
      const errorMessage = error.response?.data?.message || error.message || 'Terjadi kesalahan saat mengubah status';
      toast.error(errorMessage);
    } finally {
      setTogglingId(null);
    }
  }, [onRefresh, invalidateGuruCache, queryClient, refetch]);

  const handleToggleJenisPtk = useCallback(async (guru: Guru) => {
    try {
      setTogglingJenisPtkId(guru.id);
      const currentJenis = guru.jenis_ptk || 'PENDIDIK';
      const targetState = currentJenis === 'PENDIDIK' ? 'TENAGA_KEPENDIDIKAN' : 'PENDIDIK';
      const response = await updateGuru(guru.id, { jenis_ptk: targetState });
      if (response.success) {
        toast.success(`Fungsi kerja ${guru.nama_guru} berhasil diubah.`);
        invalidateGuruCache();
        queryClient.invalidateQueries({ queryKey: guruQueryKeys.all });
        refetch();
        onRefresh?.();
      } else {
        toast.error(response.message || 'Gagal mengubah jenis PTK');
      }
    } catch (error: any) {
      console.error('Error toggling jenis PTK:', error);
      const errorMessage = error.response?.data?.message || error.message || 'Terjadi kesalahan saat mengubah jenis PTK';
      toast.error(errorMessage);
    } finally {
      setTogglingJenisPtkId(null);
    }
  }, [onRefresh, invalidateGuruCache, queryClient, refetch]);

  // Table columns configuration
  const columns = useMemo(() => [
    { 
      key: 'nama_guru', 
      label: 'Nama Guru',
      sortable: true,
      render: (_value: string, guru: Guru) => (
        <UniversalTeacherIdentity
          data={guru}
          variant="chip"
          showPhoto
          nameSlot={
            <QuickEditCell
              value={guru.nama_guru}
              placeholder="Nama Guru Kosong"
              canEdit={canManage}
              isMonospace={false}
              inputClassName="w-56 font-bold text-xs"
              textClassName="font-bold text-xs text-slate-900 dark:text-slate-100"
              className="p-0 -ml-1 hover:bg-slate-100/70 dark:hover:bg-slate-800/50"
              onSave={async (newVal) => {
                if (!newVal || newVal.trim() === '') {
                  toast.error('Nama guru tidak boleh kosong');
                  throw new Error('Nama guru tidak boleh kosong');
                }
                const res = await updateGuru(guru.id, { nama_guru: newVal.trim() });
                if (res.success) {
                  toast.success(`Nama guru berhasil diperbarui menjadi ${newVal.trim()}`);
                  invalidateGuruCache();
                  queryClient.invalidateQueries({ queryKey: guruQueryKeys.all });
                  refetch();
                  onRefresh?.();
                } else {
                  toast.error(res.message || 'Gagal memperbarui nama guru');
                  throw new Error(res.message);
                }
              }}
            />
          }
          subtitleSlot={
            !visibleCols.nip && guru.nip ? (
              <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                NIP: {guru.nip}
              </span>
            ) : (
              <QuickEditCell
                value={guru.User?.email || ''}
                placeholder="Tambah Email"
                type="email"
                canEdit={canManage}
                isMonospace={false}
                inputClassName="w-56 text-[11px]"
                textClassName="text-[10px] text-slate-500 dark:text-slate-400"
                className="p-0 -ml-1 hover:bg-slate-100/70 dark:hover:bg-slate-800/50"
                onSave={async (newVal) => {
                  const cleanEmail = newVal ? newVal.trim().toLowerCase() : '';
                  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
                    toast.error('Format email tidak valid (harus sesuai format nama@domain.com)');
                    throw new Error('Format email tidak valid');
                  }
                  const res = await updateGuru(guru.id, { email: cleanEmail || undefined });
                  if (res.success) {
                    toast.success(`Email ${guru.nama_guru} berhasil diperbarui`);
                    invalidateGuruCache();
                    queryClient.invalidateQueries({ queryKey: guruQueryKeys.all });
                    refetch();
                    onRefresh?.();
                  } else {
                    toast.error(res.message || 'Gagal memperbarui email');
                    throw new Error(res.message);
                  }
                }}
              />
            )
          }
          className="bg-transparent border-0 shadow-none p-0"
        />
      )
    },
    visibleCols.nip && { 
      key: 'nip', 
      label: 'NIP',
      sortable: true,
      render: (value: string | null, guru: Guru) => (
        <QuickEditCell
          value={value}
          placeholder="Tanpa NIP"
          canEdit={canManage}
          tempBadgePrefix="999"
          onSave={async (newVal) => {
            const res = await updateGuru(guru.id, { nip: newVal || null });
            if (res.success) {
              toast.success(`NIP ${guru.nama_guru} berhasil diperbarui`);
              invalidateGuruCache();
              refetch();
              onRefresh?.();
            } else {
              toast.error(res.message || 'Gagal memperbarui NIP');
              throw new Error(res.message);
            }
          }}
        />
      )
    },
    visibleCols.active_positions && { 
      key: 'active_positions', 
      label: 'Jabatan / Penugasan',
      render: (_: any, guru: Guru) => {
        const positions = guru.active_positions || [];
        if (positions.length === 0) {
          return (
            <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">
              -
            </span>
          );
        }
        return (
          <div className="flex flex-wrap gap-1 max-w-[240px]">
            {positions.map((pos, idx) => (
              <span
                key={idx}
                className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 shadow-2xs"
              >
                {pos}
              </span>
            ))}
          </div>
        );
      }
    },
    visibleCols.no_hp && { 
      key: 'no_hp', 
      label: 'No. HP',
      render: (value: string | null, guru: Guru) => (
        <QuickEditCell
          value={value}
          placeholder="Tanpa No. HP"
          canEdit={canManage}
          type="tel"
          isMonospace={false}
          onSave={async (newVal) => {
            const res = await updateGuru(guru.id, { no_hp: newVal || null });
            if (res.success) {
              toast.success(`No. HP ${guru.nama_guru} berhasil diperbarui`);
              invalidateGuruCache();
              refetch();
              onRefresh?.();
            } else {
              toast.error(res.message || 'Gagal memperbarui No. HP');
              throw new Error(res.message);
            }
          }}
        />
      )
    },
    visibleCols.jenis_ptk && {
      key: 'jenis_ptk',
      label: 'Jenis PTK',
      render: (value: string | null, guru: Guru) => {
        const isPendidik = (value || 'PENDIDIK') === 'PENDIDIK';
        const isToggling = togglingJenisPtkId === guru.id;
        
        return (
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200/50 dark:border-slate-700/50 items-center select-none" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              disabled={isToggling || (isPendidik && !canManage)}
              onClick={() => canManage && !isPendidik && handleToggleJenisPtk(guru)}
              className={cn(
                "px-3 py-1 text-[10px] font-black tracking-wider uppercase rounded-lg transition-all duration-200",
                isPendidik 
                  ? "bg-blue-600 text-white shadow-sm font-black" 
                  : cn(
                      "text-slate-400 dark:text-slate-500 font-bold",
                      canManage ? "hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer" : "cursor-default"
                    )
              )}
            >
              Guru
            </button>
            <button
              type="button"
              disabled={isToggling || (!isPendidik && !canManage)}
              onClick={() => canManage && isPendidik && handleToggleJenisPtk(guru)}
              className={cn(
                "px-3 py-1 text-[10px] font-black tracking-wider uppercase rounded-lg transition-all duration-200",
                !isPendidik 
                  ? "bg-amber-600 text-white shadow-sm font-black" 
                  : cn(
                      "text-slate-400 dark:text-slate-500 font-bold",
                      canManage ? "hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer" : "cursor-default"
                    )
              )}
            >
              Staf/TU
            </button>
            {isToggling && (
              <Loader className="w-3.5 h-3.5 ml-1 animate-spin text-slate-400" />
            )}
          </div>
        );
      }
    },
    visibleCols.status && {
      key: 'status',
      label: 'Status',
      render: (_: any, guru: Guru) => {
        const isActive = (guru.User?.status || 'ACTIVE') === 'ACTIVE';
        const isToggling = togglingId === guru.id;
        return (
          <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <Badge variant={isActive ? 'success' : 'error'} className="text-[10px] py-0.5 px-2.5 rounded-full font-bold">
              {isActive ? 'Aktif' : 'Nonaktif'}
            </Badge>
            {canManage && (
              <button
                type="button"
                onClick={() => handleToggleActive(guru)}
                disabled={isToggling}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isActive ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-slate-300 dark:bg-slate-750'} ${isToggling ? 'opacity-50 cursor-not-allowed' : ''}`}
                style={{ transition: 'background-color 0.2s' }}
                aria-label={`Toggle status ${guru.nama_guru}`}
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
    visibleCols.app_telemetry && {
      key: 'app_telemetry',
      label: 'Aplikasi Mobile',
      sortable: false,
      render: (_: unknown, guru: Guru) => {
        const isInstalled = Boolean(guru.is_app_installed);
        const appVer = guru.app_version || '1.0.3';
        const otaVer = guru.ota_version || '-';
        const model = guru.device_model || 'Android Mobile';
        const os = guru.device_os || 'Android';

        if (isInstalled) {
          return (
            <div className="flex flex-col gap-0.5" title={`Model: ${model} (${os})\nAPK: v${appVer} • OTA: v${otaVer}`}>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Terpasang</span>
                </span>
                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                  v{appVer}
                </span>
              </div>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                {model}
              </span>
            </div>
          );
        }

        return (
          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
              <span>Belum Pasang</span>
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleColekDownloadApk(guru);
              }}
              className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/50 border border-emerald-300 dark:border-emerald-800 flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
              title={`Colek ${guru.nama_guru} via WhatsApp untuk unduh APK`}
            >
              <MessageSquare size={11} className="text-emerald-600 dark:text-emerald-400" />
              <span>Colek WA</span>
            </button>
          </div>
        );
      }
    },
    { 
      key: 'actions', 
      label: 'Aksi',
      className: 'sticky right-0 z-10 bg-white dark:bg-slate-900 shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.18)]',
      render: (_: any, guru: Guru) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {canImpersonate && (
            <button
              type="button"
              onClick={() => handleImpersonate(guru)}
              aria-label={`Login sebagai ${guru.nama_guru}`}
              title={`Login sebagai ${guru.nama_guru}`}
              disabled={impersonatingId === guru.id}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-600 dark:hover:text-white border border-indigo-200/80 dark:border-indigo-800 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {impersonatingId === guru.id ? (
                <Loader size="sm" className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Login As</span>
            </button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onView?.(guru)}
            aria-label="Lihat & Kelola Guru"
            title="Lihat & Kelola Profil Guru"
            className="h-8 w-8 p-0 text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20"
          >
            <Eye className="w-4 h-4" aria-hidden="true" />
          </Button>
          {canManage && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 w-8 p-0 text-slate-600 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
              onClick={() => handleDelete(guru)}
              aria-label="Hapus Data Guru"
              disabled={deleting}
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      )
    },
  ].filter(Boolean) as any, [visibleCols, canManage, canImpersonate, handleImpersonate, impersonatingId, onEdit, onView, selectedIds, gurus, allVisibleSelected, confirm, handleDelete, handleToggleJenisPtk, togglingJenisPtkId, invalidateGuruCache, queryClient, refetch, onRefresh, handleColekDownloadApk]);

  const handleBulkDelete = useCallback(async () => {
    if (selectedIds.size === 0) return;
    try {
      setBulkDeleting(true);
      const ids = Array.from(selectedIds);
      const total = ids.length;
      const succeeded: string[] = [];
      const failed: { id: string; name: string; message: string }[] = [];

      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const guru = gurus.find(g => g.id === id);
        try {
          const res = await deleteGuru(id);
          if (!res.success) throw new Error(res.message || 'Gagal menghapus');
          succeeded.push(id);
        } catch (e: any) {
          failed.push({ id, name: guru?.nama_guru || id, message: e?.message || 'Gagal menghapus' });
        }
        confirm.setLoading(true, Math.round(((i + 1) / total) * 100));
      }

      if (failed.length > 0) {
        setBulkErrorDetails(failed);
        setBulkErrorModalOpen(true);
        toast(`Berhasil: ${succeeded.length}, Gagal: ${failed.length}`, { icon: '⚠️' });
      } else {
        toast.success(`Berhasil menghapus ${succeeded.length} guru`);
      }
      const next = new Set<string>(selectedIds);
      succeeded.forEach(id => next.delete(id));
      setSelectedIds(next);
      invalidateGuruCache();
      refetch();
      onRefresh?.();
    } catch (err: any) {
      const msg = err?.message || 'Terjadi kesalahan saat bulk delete';
      toast.error(msg);
    } finally {
      setBulkDeleting(false);
      confirm.setLoading(false);
    }
  }, [selectedIds, gurus, invalidateGuruCache, queryClient, refetch, confirm, onRefresh]);

  const renderMobileCard = useCallback((guru: Guru) => (
    <div 
      key={guru.id}
      role="button"
      tabIndex={0}
      onClick={() => onView?.(guru)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onView?.(guru);
        }
      }}
      aria-label={`Lihat detail ${guru.nama_guru}`}
      className="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-between gap-3"
    >
      <div className="min-w-0 flex-1">
        <UniversalTeacherIdentity
          data={guru}
          variant="chip"
          showPhoto
          subtitle={
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span>{guru.nip ? `NIP: ${guru.nip}` : (guru.status_kepegawaian || 'Guru')}</span>
                {guru.is_app_installed ? (
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                    📱 Terpasang
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-medium bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    🌐 Web Only
                  </span>
                )}
              </div>
              {guru.active_positions && guru.active_positions.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {guru.active_positions.map((pos: string, idx: number) => (
                    <span
                      key={idx}
                      className="inline-flex items-center text-[9px] font-semibold px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60"
                    >
                      {pos}
                    </span>
                  ))}
                </div>
              )}
            </div>
          }
          className="bg-transparent border-0 shadow-none p-0"
        />
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {canImpersonate && (
          <Button
            size="xs"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              handleImpersonate(guru);
            }}
            disabled={impersonatingId === guru.id}
            aria-label={`Login sebagai ${guru.nama_guru}`}
            title={`Login sebagai ${guru.nama_guru}`}
            className="rounded-xl px-2.5 py-1.5 font-bold text-xs border-indigo-200 text-indigo-700 bg-indigo-50/50 hover:bg-indigo-100 dark:border-indigo-800 dark:text-indigo-300 dark:bg-indigo-950/30 flex items-center gap-1"
          >
            {impersonatingId === guru.id ? (
              <Loader size="sm" className="w-3 h-3 animate-spin" />
            ) : (
              <LogIn className="w-3 h-3" />
            )}
            <span>Masuk</span>
          </Button>
        )}
        <Button
          size="xs"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            onView?.(guru);
          }}
          aria-label={`Detail ${guru.nama_guru}`}
          className="rounded-xl px-3.5 py-1.5 font-bold text-xs border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          Detail
        </Button>
      </div>
    </div>
  ), [onView, canImpersonate, handleImpersonate, impersonatingId]);

  return (
    <div className="flex flex-col">
      {/* Unified Academic Filter Toolbar (Tahun Pelajaran SSOT, Search, Jabatan Organisasi, Status, Jenis PTK, Gender) */}
      <div className="p-3 sm:p-4 border-b border-gray-100 dark:border-gray-800 bg-slate-50/20 dark:bg-slate-900/10">
        {telemetryStats && (
          <div className="mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-gradient-to-r from-emerald-50/80 via-teal-50/50 to-indigo-50/40 dark:from-emerald-950/30 dark:via-teal-950/20 dark:to-indigo-950/20 border border-emerald-200/80 dark:border-emerald-800/60 rounded-2xl text-xs text-slate-700 dark:text-slate-300 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  Adopsi Aplikasi Mobile Guru:
                </span>
                <span className="ml-1.5 font-extrabold text-emerald-600 dark:text-emerald-400">
                  {telemetryStats.total_installed} dari {telemetryStats.total_guru} Guru Terpasang ({telemetryStats.percentage}%)
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span>Belum pasang APK: <strong className="text-amber-600 font-bold">{telemetryStats.total_not_installed}</strong> guru</span>
            </div>
          </div>
        )}

        <AcademicFilterToolbar
          {...academicFilter.toolbarProps}
          variant="card"
          searchPlaceholder="Cari guru (Nama, NIP, RFID)..."
          onReset={isFiltered ? handleResetFilter : undefined}
        >
          <button
            type="button"
            onClick={() => setShowAdvancedFilters((v) => !v)}
            className={cn(
              'h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0',
              showAdvancedFilters || activeSecondaryFilterCount > 0
                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-indigo-300'
            )}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filter</span>
            {activeSecondaryFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-black leading-none">
                {activeSecondaryFilterCount}
              </span>
            )}
          </button>
        </AcademicFilterToolbar>

        {showAdvancedFilters && (
          <div className="mt-2.5 p-3 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <SearchableSelect
              value={filterPosition}
              onValueChange={setFilterPosition}
              options={positionOptions}
              placeholder="Filter Jabatan Organisasi"
              searchPlaceholder="Cari jabatan..."
              triggerClassName="h-9 text-xs w-full rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
            />
            <SearchableSelect
              value={filterJenisPtk}
              onValueChange={setFilterJenisPtk}
              options={[
                { label: 'Semua Jenis PTK', value: 'ALL' },
                { label: 'Pendidik (Guru)', value: 'PENDIDIK' },
                { label: 'Tenaga Kependidikan', value: 'TENAGA_KEPENDIDIKAN' }
              ]}
              placeholder="Filter Jenis PTK"
              triggerClassName="h-9 text-xs w-full rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
            />
            <SearchableSelect
              value={filterGender}
              onValueChange={setFilterGender}
              options={[
                { label: 'Semua Gender', value: 'ALL' },
                { label: 'Laki-laki', value: 'L' },
                { label: 'Perempuan', value: 'P' }
              ]}
              placeholder="Filter Gender"
              triggerClassName="h-9 text-xs w-full rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
            />
            <SearchableSelect
              value={filterAppInstalled}
              onValueChange={setFilterAppInstalled}
              options={[
                { label: 'Semua Aplikasi', value: 'ALL' },
                { label: '📱 Terpasang APK', value: 'INSTALLED' },
                { label: '🌐 Belum Pasang (Web)', value: 'NOT_INSTALLED' }
              ]}
              placeholder="Aplikasi Mobile"
              searchPlaceholder="Filter Aplikasi..."
              triggerClassName="h-9 text-xs w-full rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
            />
          </div>
        )}
      </div>
      
      {/* Guru List Content - Hybrid View */}
      <div className="bg-transparent overflow-hidden">
        {isMobile ? (
          <div className="p-4 space-y-4">
            {/* Mobile Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 p-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
              {canManage && onAdd && (
                <Button 
                  onClick={onAdd}
                  variant="toolbarPrimary"
                  size="toolbar"
                  className="flex-1"
                >
                  <Plus className="w-4 h-4 mr-1.5" />
                  Tambah Guru
                </Button>
              )}
              {onImport && (
                <Button
                  onClick={onImport}
                  variant="toolbarOutline"
                  size="toolbar"
                >
                  <Upload className="w-4 h-4 mr-1.5" />
                  Import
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
                variant="toolbarOutline"
                size="toolbar"
                onClick={() => setIsToolsOpen(true)}
                className="rounded-xl border-indigo-200 hover:bg-indigo-50 dark:border-indigo-900/40 dark:hover:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 font-bold"
              >
                <Wrench className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
                Tools
              </Button>
              <Button
                onClick={() => {
                  refetch();
                  onRefresh?.();
                }}
                variant="toolbarGhost"
                size="toolbar"
                className="p-2"
                aria-label="Refresh data"
              >
                <RefreshCw className="w-4 h-4" />
              </Button>
            </div>

            <MobileAcademicList
              title="Direktori Guru"
              data={gurus}
              loading={isListLoading || loading}
              totalItems={totalItems}
              onRefresh={() => refetch()}
              onAdd={onAdd}
              canManage={canManage}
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
          <div className="hidden md:block">
            <Suspense fallback={<div className="p-8 flex justify-center"><Loader /></div>}>
              <Table
            columns={columns}
            data={gurus}
            loading={isListLoading || loading}
            emptyMessage="Tidak ada data guru ditemukan"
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
            selectedRowKeys={selectedIds}
            onSelectedRowKeysChange={setSelectedIds}
            toolbarLeft={
              <div className="flex flex-wrap items-center gap-2">
                 {canManage && onAdd && (
                    <Button 
                      onClick={onAdd}
                      variant="toolbarPrimary"
                      size="toolbar"
                    >
                      <Plus className="w-4 h-4 mr-1.5" />
                      Tambah Guru
                    </Button>
                 )}
    
                 {canManage && onImport && (
                    <Button
                      variant="toolbarOutline"
                      size="toolbar"
                      onClick={onImport}
                      className="rounded-xl"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                      Import
                    </Button>
                 )}
                 
                 <Button
                    variant="toolbarOutline"
                    size="toolbar"
                    onClick={() => setIsToolsOpen(true)}
                    className="rounded-xl border-indigo-200 hover:bg-indigo-50 dark:border-indigo-900/40 dark:hover:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 font-bold"
                  >
                    <Wrench className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
                    Tools
                  </Button>
                 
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
                   size="toolbar"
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
              <div className="flex items-center gap-2 relative">
                {selectedIds.size > 0 && canManage && (
                  <Button
                    variant="toolbarDanger"
                    size="toolbar"
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'Hapus Guru Terpilih',
                        description: `Anda yakin ingin menghapus ${selectedIds.size} guru terpilih?`,
                        confirmText: 'Hapus',
                        cancelText: 'Batal',
                        style: 'danger',
                        withProgress: true,
                        progressLabel: `Menghapus ${selectedIds.size} guru...`,
                      });
                      if (ok) await handleBulkDelete();
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                    Hapus Terpilih ({selectedIds.size})
                  </Button>
                )}

                <div className="relative">
                  <Button
                    type="button"
                    variant="toolbarOutline"
                    size="toolbar"
                    onClick={() => setIsColumnMenuOpen((v) => !v)}
                    className={cn(
                      'rounded-xl',
                      isColumnMenuOpen && 'border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                    )}
                  >
                    <Columns3 className="w-3.5 h-3.5 mr-1.5" />
                    <span>Kolom ({activeOptionalColumnCount}/{OPTIONAL_COLUMN_DEFS.length})</span>
                  </Button>

                  {isColumnMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-30"
                        onClick={() => setIsColumnMenuOpen(false)}
                      />
                      <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-40 p-3 space-y-2.5">
                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                            Atur Kolom Tabel
                          </span>
                          <div className="flex items-center gap-1.5 text-[10px] font-bold">
                            <button
                              type="button"
                              onClick={() => setAllColumnsPreset('compact')}
                              className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            >
                              Ringkas
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              onClick={() => setAllColumnsPreset('all')}
                              className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:underline cursor-pointer"
                            >
                              Semua
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          {OPTIONAL_COLUMN_DEFS?.map((col) => (
                            <label
                              key={col.key}
                              className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer text-xs text-slate-700 dark:text-slate-200"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(visibleCols[col.key])}
                                onChange={() => toggleColumnVisibility(col.key)}
                                className="w-3.5 h-3.5 rounded text-indigo-600 cursor-pointer"
                              />
                              <span className="font-medium">{col.label}</span>
                            </label>
                          ))}
                        </div>

                        <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                          Nama Guru &amp; Aksi (Login As) selalu tampil dan menempel di layar.
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            }
              />
            </Suspense>
          </div>
        )}
      </div>

      <Modal
        isOpen={bulkErrorModalOpen}
        onClose={() => { setBulkErrorModalOpen(false); setBulkErrorDetails([]); }}
        title="Gagal Menghapus Beberapa Guru"
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30 rounded-xl">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <p className="text-sm text-amber-700 dark:text-amber-300">
              Ada {bulkErrorDetails.length} data gagal dihapus karena keterkaitan relasi database (misal: sudah memiliki riwayat absensi).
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

      {/* Modal Analisis Kualitas Data NIP Guru */}
      <Modal
        isOpen={showAnalysisModal}
        onClose={() => !isAnalysing && setShowAnalysisModal(false)}
        title="Laporan Validasi & Kualitas Data NIP Guru"
        size="3xl"
      >
        <div className="p-6 space-y-6">
          {isAnalysing ? (
            <div className="py-12 flex flex-col items-center justify-center space-y-4">
              <div className="relative">
                <div className="w-16 h-16 rounded-full border-4 border-indigo-100 dark:border-indigo-950 border-t-indigo-600 animate-spin" />
                <Sparkles size={20} className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-indigo-600 dark:text-indigo-400 animate-pulse" />
              </div>
              <div className="text-center space-y-1">
                <h4 className="text-sm font-black text-slate-800 dark:text-slate-100">Memeriksa Data Guru...</h4>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tight leading-relaxed animate-pulse">{analysisStepText}</p>
              </div>
              <div className="w-full max-w-md bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                <div 
                  className="bg-gradient-to-r from-indigo-500 to-purple-600 h-full transition-all duration-300 rounded-full"
                  style={{ width: `${analysisProgress}%` }}
                />
              </div>
              <span className="text-xs font-black text-indigo-600 dark:text-indigo-400">{analysisProgress}% Selesai</span>
            </div>
          ) : (
            <>
              {/* Summary Cards */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveAnalysisTab('missingNip')}
                  className={`p-4 rounded-2xl border text-left transition-all relative overflow-hidden ${
                    activeAnalysisTab === 'missingNip'
                      ? 'border-red-500 bg-red-50/50 dark:bg-red-950/20 ring-2 ring-red-500/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">NIP Kosong / Sementara (999)</span>
                    <AlertCircle size={16} className={analysisResults.missingNip.length > 0 ? 'text-red-500' : 'text-slate-400'} />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className={`text-2xl font-black ${analysisResults.missingNip.length > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-600'}`}>
                      {analysisResults.missingNip.length}
                    </span>
                    {analysisResults.missingNip.length > 0 && <span className="text-[10px] font-black text-red-500 uppercase tracking-tight">Guru</span>}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveAnalysisTab('duplicateNip')}
                  className={`p-4 rounded-2xl border text-left transition-all relative overflow-hidden ${
                    activeAnalysisTab === 'duplicateNip'
                      ? 'border-rose-500 bg-rose-50/50 dark:bg-rose-950/20 ring-2 ring-rose-500/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Duplikasi NIP</span>
                    <AlertTriangle size={16} className={analysisResults.duplicateNip.length > 0 ? 'text-rose-500' : 'text-slate-400'} />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className={`text-2xl font-black ${analysisResults.duplicateNip.length > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600'}`}>
                      {analysisResults.duplicateNip.length}
                    </span>
                    {analysisResults.duplicateNip.length > 0 && <span className="text-[10px] font-black text-rose-500 uppercase tracking-tight">Grup Duplikat</span>}
                  </div>
                </button>
              </div>

              {/* Tab Content */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-slate-50/50 dark:bg-slate-950/50 min-h-[260px] max-h-[360px] overflow-y-auto">
                {activeAnalysisTab === 'missingNip' && (
                  <div className="space-y-3">
                    <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-800">
                      <div>
                        <h4 className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider">Daftar Guru Tanpa NIP / NIP Sementara (999)</h4>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tight">Guru yang tidak memiliki NIP resmi atau berawalan 999xxxxxxx</p>
                      </div>
                      <Badge variant={analysisResults.missingNip.length > 0 ? 'error' : 'success'}>
                        {analysisResults.missingNip.length} Guru
                      </Badge>
                    </div>

                    {analysisResults.missingNip.length === 0 ? (
                      <div className="py-8 flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
                        <CheckCircle2 size={32} className="text-emerald-500" />
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Semua Guru Sudah Punya NIP Resmi!</p>
                        <p className="text-[10px] text-slate-400">Tidak ada guru dengan NIP kosong atau NIP sementara 999.</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {analysisResults.missingNip.map(guru => (
                          <div key={guru.id} className="flex justify-between items-center p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/60 dark:border-slate-800 shadow-xs">
                            <div>
                              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{guru.nama_guru}</p>
                              <p className="text-[10px] text-slate-400">
                                NIP Saat ini: <span className="font-mono font-bold text-red-500">{guru.nip ? (guru.nip.startsWith('999') ? 'NIP SEMENTARA (999)' : `"${guru.nip}"`) : 'KOSONG'}</span>
                                {guru.status_kepegawaian ? ` • ${guru.status_kepegawaian}` : ''}
                              </p>
                            </div>
                            {onEdit && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[10px] rounded-lg border-indigo-200 text-indigo-600 hover:bg-indigo-50"
                                onClick={() => {
                                  setShowAnalysisModal(false);
                                  onEdit(guru);
                                }}
                              >
                                Edit NIP
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeAnalysisTab === 'duplicateNip' && (
                  <div className="space-y-3">
                    <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-800">
                      <div>
                        <h4 className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider">Deteksi Duplikasi NIP Guru</h4>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tight">Daftar NIP yang digunakan oleh lebih dari 1 guru</p>
                      </div>
                      <Badge variant={analysisResults.duplicateNip.length > 0 ? 'error' : 'success'}>
                        {analysisResults.duplicateNip.length} Grup Duplikat
                      </Badge>
                    </div>

                    {analysisResults.duplicateNip.length === 0 ? (
                      <div className="py-8 flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
                        <CheckCircle2 size={32} className="text-emerald-500" />
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Tidak Ada NIP Duplikat!</p>
                        <p className="text-[10px] text-slate-400">Seluruh NIP guru bersifat unik di dalam sistem sekolah Anda.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {analysisResults.duplicateNip.map((group, index) => (
                          <div key={index} className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-rose-200 dark:border-rose-900/50 space-y-2">
                            <div className="flex justify-between items-center">
                              <span className="text-[11px] font-black font-mono text-rose-600 dark:text-rose-400">NIP: {group.nip}</span>
                              <span className="text-[9px] font-black text-rose-500 bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded-full">{group.gurus.length} Guru Memakai NIP Ini</span>
                            </div>
                            <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                              {group.gurus.map(guru => (
                                <div key={guru.id} className="flex justify-between items-center text-[11px] text-slate-700 dark:text-slate-300">
                                  <span>{guru.nama_guru} ({guru.status_kepegawaian || 'Guru'})</span>
                                  {onEdit && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowAnalysisModal(false);
                                        onEdit(guru);
                                      }}
                                      className="text-[10px] font-bold text-indigo-600 hover:underline"
                                    >
                                      Edit
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer info & Actions */}
              <div className="flex justify-between items-center text-[10px] font-bold text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>Total Data Diperiksa: {analysisResults.totalChecked} Guru</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAnalysisModal(false)}
                >
                  Tutup
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>
      {/* Modal Express RFID Pairing */}
      <ExpressRfidPairingModal
        isOpen={isRfidPairingOpen}
        defaultMode="GURU"
        onClose={() => setIsRfidPairingOpen(false)}
        onSuccess={() => {
          invalidateGuruCache();
          refetch();
        }}
      />

      {/* Modal Express Photo Studio */}
      <ExpressPhotoStudioModal
        isOpen={isPhotoStudioOpen}
        defaultMode="GURU"
        onClose={() => setIsPhotoStudioOpen(false)}
        onSuccess={() => {
          invalidateGuruCache();
          refetch();
        }}
      />

      <ToolsModal
        isOpen={isToolsOpen}
        onClose={() => setIsToolsOpen(false)}
        targetType="guru"
        onSelectTool={(key: ToolKey) => {
          if (key === 'analysis') handleRunAnalysis();
          else if (key === 'generateCode') handleRunAnalysis();
          else if (key === 'rfidPairing') setIsRfidPairingOpen(true);
          else if (key === 'photoStudio') setIsPhotoStudioOpen(true);
          else if (key === 'waNormalize') setIsWaNormalizeOpen(true);
          else if (key === 'bulkPassword') setIsBulkPasswordOpen(true);
        }}
      />

      <WaNormalizationModal
        isOpen={isWaNormalizeOpen}
        onClose={() => setIsWaNormalizeOpen(false)}
        targetType="guru"
        onRunNormalization={normalizeGuruWaPhones}
        onSuccessRefresh={() => {
          invalidateGuruCache();
          refetch();
        }}
      />

      <GuruBulkPasswordModal
        isOpen={isBulkPasswordOpen}
        onClose={() => setIsBulkPasswordOpen(false)}
        selectedGuruIds={Array.from(selectedIds)}
        onSuccess={() => {
          invalidateGuruCache();
          refetch();
        }}
      />

      {/* Modal Colek WhatsApp Unduh APK */}
      {waModalConfig.isOpen && (
        <UniversalSendWaModal
          isOpen={waModalConfig.isOpen}
          onClose={() => setWaModalConfig(prev => ({ ...prev, isOpen: false }))}
          title={waModalConfig.title}
          subtitle={waModalConfig.subtitle}
          defaultMessage={waModalConfig.defaultMessage}
          defaultRecipientType={waModalConfig.defaultRecipientType as any}
          defaultRecipientTarget={waModalConfig.defaultRecipientTarget}
          defaultRecipientLabel={waModalConfig.defaultRecipientLabel}
          onSuccess={() => {
            toast.success('Pesan pengingat instalasi berhasil dikirim!');
          }}
        />
      )}
    </div>
  );
});

GuruList.displayName = 'GuruList';

export default GuruList;
