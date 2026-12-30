import React, { useState, useCallback, useMemo, useRef, Suspense, lazy, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import useConfirm from '../../../hooks/useConfirm';
import { Search, RefreshCw, Plus, Edit, Download, Trash2, Users, Eye, History, FileSpreadsheet, Upload, UserPlus, UserCheck, MoreHorizontal, Key, AlertTriangle, X, KeyRound, LogOut, LogIn, GraduationCap, CheckSquare, CheckCircle2, AlertCircle, Sparkles, Check, Edit2, Zap, Camera, Wrench, Copy, ExternalLink, MessageSquare, SlidersHorizontal, StickyNote, Columns3, Printer } from 'lucide-react';
import { 
  Button, 
  Input, 
  Modal, 
  Badge, 
  Loader,
  Card,
  CardContent,
  Checkbox,
  ModalFooter,
  SectionCard,
  Skeleton,
  Label,
  Textarea,
  Alert,
  AlertDescription
} from '../../ui';

import { SearchableSelect } from '../../ui/SearchableSelect';
import { useCapabilities } from '../../../hooks/useCapabilities';
import { MobileAcademicList } from '../shared/MobileAcademicList';
import { QuickEditCell } from '../shared/QuickEditCell';
import { ExpressRfidPairingModal } from '../shared/ExpressRfidPairingModal';
import { ExpressPhotoStudioModal } from '../shared/ExpressPhotoStudioModal';
import { ToolsModal, type ToolKey } from '../../shared/ToolsModal';
import { WaNormalizationModal } from '../../shared/WaNormalizationModal';
import { getStatusBadgeClass, getStatusLabel } from '../../../utils/layoutUtils';
import { 
  getSiswaList, 
  deleteSiswa, 
  deleteAllSiswa, 
  getSiswaDetail, 
  sendParentAccess, 
  bulkUpdateStatus, 
  generateNisMassal, 
  updateSiswa, 
  siswaQueryKeys, 
  normalizeSiswaWaPhones,
  getStudentAppTelemetryStats,
} from '../../../api/academic/siswa.api';
import { UniversalSendWaModal } from '@/components/ui/UniversalSendWaModal';
import { NisGenerateWizard } from './NisGenerateWizard';
import { getKelasList } from '../../../api/academic/kelas.api';
import { getTahunPelajaranForDropdown } from '../../../api/dropdown.api';
import { UniversalStudentIdentity } from '@/components/common/UniversalStudentIdentity';
import type { Siswa, Kelas } from '../../../types/academic';
import { resetUserPassword, updateUser } from '../../../api/user.api';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../../store/authStore';
import { useDebounce } from '../../../hooks/useDebounce';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { useJenjang } from '../../../hooks/useJenjang';

import { SiswaBulkPasswordModal } from './SiswaBulkPasswordModal';
import { SiswaDuplicateAuditModal } from './SiswaDuplicateAuditModal';
import { ExcelCompareKelasModal } from './ExcelCompareKelasModal';
import { ParentAccessModal, ParentAccessData } from './ParentAccessModal';

// Lazy load Table to improve mobile performance (TBT)
const Table = lazy(() => import('../../ui/Table').then(module => ({ default: module.Table })));
const SiswaDaftarHadirModal = lazy(() =>
  import('./SiswaDaftarHadirModal').then((module) => ({ default: module.SiswaDaftarHadirModal }))
);
const RegistrasiSiswaView = lazy(() =>
  import('../registrasi-siswa/RegistrasiSiswaView').then((module) => ({ default: module.RegistrasiSiswaView }))
);

interface SiswaListProps {
  onEdit?: (siswa: Siswa) => void;
  onView?: (siswa: Siswa) => void;
  onAdd?: () => void;
  onAddPindahan?: () => void;
  onImport?: () => void;
  onSync?: () => void;
  onExport?: () => void;
  isExporting?: boolean;
  refreshTrigger?: number;
  onRefresh?: () => void;
  onHistory?: (siswa: Siswa) => void;

  // Universal Role Scoping Props
  jurusanId?: string;
  jurusanNama?: string;
  initialKelasId?: string;
  isKelasDisabled?: boolean;
  initialStatus?: string;
  initialTingkat?: string | number;
  tahunPelajaranId?: string;
  semesterId?: string;
  readOnly?: boolean;
  hideAdd?: boolean;
  hideImport?: boolean;
  hideExport?: boolean;
}

const SiswaList: React.FC<SiswaListProps> = React.memo(({ 
  onEdit, 
  onView, 
  onAdd,
  onAddPindahan,
  onImport,
  onSync,
  onExport,
  isExporting = false,
  refreshTrigger = 0,
  onRefresh,
  onHistory,
  jurusanId,
  jurusanNama,
  initialKelasId,
  isKelasDisabled = false,
  initialStatus,
  initialTingkat,
  tahunPelajaranId,
  semesterId,
  readOnly = false,
  hideAdd = false,
  hideImport = false,
  hideExport = false
}) => {
  const isMobile = useIsMobile();
  const confirm = useConfirm();
  const [loading, setLoading] = useState(false); // Operasi aksi saja
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkErrorDetails, setBulkErrorDetails] = useState<{ id: string; name: string; message: string }[]>([]);

  // Reset Password states
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [selectedSiswaForReset, setSelectedSiswaForReset] = useState<Siswa | null>(null);
  const [emailForReset, setEmailForReset] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [bulkErrorModalOpen, setBulkErrorModalOpen] = useState(false);
  const [isRfidPairingOpen, setIsRfidPairingOpen] = useState(false);
  const [isPhotoStudioOpen, setIsPhotoStudioOpen] = useState(false);
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isWaNormalizeOpen, setIsWaNormalizeOpen] = useState(false);
  const [isBulkPasswordOpen, setIsBulkPasswordOpen] = useState(false);
  const [isExcelCompareOpen, setIsExcelCompareOpen] = useState(false);
  const [isDuplicateAuditOpen, setIsDuplicateAuditOpen] = useState(false);
  const [showDesktopFilters, setShowDesktopFilters] = useState(false);

  // Column visibility picker (persisted di localStorage agar Admin bebas atur kolom tampil)
  type OptionalSiswaColumnKey = 'nis' | 'nisn' | 'jenis_kelamin' | 'Kelas' | 'status' | 'catatan' | 'no_rfid' | 'app_telemetry';
  const SISWA_COLS_STORAGE_KEY = 'absenta:siswa-list:visible-cols:v1';
  const DEFAULT_SISWA_VISIBLE_COLS: Record<OptionalSiswaColumnKey, boolean> = {
    nis: false,
    nisn: false,
    jenis_kelamin: false,
    Kelas: true,
    status: true,
    catatan: false,
    no_rfid: false,
    app_telemetry: false,
  };
  const OPTIONAL_SISWA_COLUMN_DEFS: Array<{ key: OptionalSiswaColumnKey; label: string }> = [
    { key: 'nis', label: 'NIS (Kolom Terpisah)' },
    { key: 'nisn', label: 'NISN (Kolom Terpisah)' },
    { key: 'jenis_kelamin', label: 'Jenis Kelamin (JK)' },
    { key: 'Kelas', label: 'Kelas' },
    { key: 'status', label: 'Status Siswa' },
    { key: 'catatan', label: 'Catatan' },
    { key: 'no_rfid', label: 'No. RFID' },
    { key: 'app_telemetry', label: 'Aplikasi Mobile' },
  ];

  const [visibleCols, setVisibleCols] = useState<Record<OptionalSiswaColumnKey, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem(SISWA_COLS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return { ...DEFAULT_SISWA_VISIBLE_COLS, ...parsed };
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SISWA_VISIBLE_COLS;
  });
  const [isColumnMenuOpen, setIsColumnMenuOpen] = useState(false);

  const toggleColumnVisibility = useCallback((key: OptionalSiswaColumnKey) => {
    setVisibleCols((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(SISWA_COLS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const setAllColumnsPreset = useCallback((mode: 'compact' | 'all') => {
    const next: Record<OptionalSiswaColumnKey, boolean> =
      mode === 'all'
        ? { nis: true, nisn: true, jenis_kelamin: true, Kelas: true, status: true, catatan: true, no_rfid: true, app_telemetry: true }
        : { nis: false, nisn: false, jenis_kelamin: false, Kelas: true, status: true, catatan: false, no_rfid: false, app_telemetry: false };
    setVisibleCols(next);
    try {
      window.localStorage.setItem(SISWA_COLS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const activeOptionalColumnCount = useMemo(
    () => Object.values(visibleCols).filter(Boolean).length,
    [visibleCols]
  );

  // State Modal Copy-Paste Magic Token & Link Akses Ortu
  const [parentAccessModalData, setParentAccessModalData] = useState<{
    isOpen: boolean;
    siswaName: string;
    parentName: string;
    parentPhone: string;
    token: string;
    loginLink: string;
    rawMessage: string;
    waSent: boolean;
    waError: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleCopyText = (text: string, fieldLabel: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(fieldLabel);
    toast.success(`${fieldLabel} berhasil disalin!`);
    setTimeout(() => setCopiedField(null), 2000);
  };

  // Bulk Class Change States
  const [isBulkClassModalOpen, setIsBulkClassModalOpen] = useState(false);
  const [selectedBulkClassId, setSelectedBulkClassId] = useState('');
  const [bulkClassUpdating, setBulkClassUpdating] = useState(false);
  
  // States untuk Analitis & Validasi Data Siswa
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [isNisWizardOpen, setIsNisWizardOpen] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisStepText, setAnalysisStepText] = useState('');
  const [analysisResults, setAnalysisResults] = useState<{
    totalChecked: number;
    missingNis: Siswa[];
    missingNisn: Siswa[];
    duplicateNis: { nis: string; students: Siswa[] }[];
    duplicateNisn: { nisn: string; students: Siswa[] }[];
  }>({
    totalChecked: 0,
    missingNis: [],
    missingNisn: [],
    duplicateNis: [],
    duplicateNisn: [],
  });
  const [activeAnalysisTab, setActiveAnalysisTab] = useState<'missingNis' | 'missingNisn' | 'duplicateNis' | 'duplicateNisn'>('missingNis');

  // Handler Pengecekan Kualitas Data (NIS & NISN)
  const handleRunAnalysis = async () => {
    setIsAnalysing(true);
    setAnalysisProgress(0);
    setShowAnalysisModal(true);
    setAnalysisStepText('Menghubungkan ke server dan mengambil data siswa...');

    try {
      setAnalysisProgress(10);
      // Mengambil data maksimal hingga 5000 siswa aktif untuk analisis menyeluruh
      const res = await getSiswaList(1, 5000, '', '', 'AKTIF');
      setAnalysisProgress(35);
      
      const allStudents = res.data || [];
      const totalCount = allStudents.length;

      // 1. Cek NIS Kosong
      setAnalysisStepText('Memeriksa siswa yang belum memiliki NIS...');
      await new Promise(r => setTimeout(r, 200));
      setAnalysisProgress(50);
      const missingNis = allStudents.filter(s => !s.nis || s.nis.trim() === '' || s.nis === '-' || s.nis.startsWith('1111'));

      // 2. Cek NISN Kosong / Tidak Valid
      setAnalysisStepText('Memeriksa format NISN (wajib angka 10-digit)...');
      await new Promise(r => setTimeout(r, 200));
      setAnalysisProgress(65);
      const missingNisn = allStudents.filter(s => {
        const val = s.nisn;
        return !val || val.trim() === '' || val === '-' || !/^\d{10}$/.test(val) || val.startsWith('9999');
      });

      // 3. Cek NIS Ganda
      setAnalysisStepText('Mendeteksi duplikasi NIS di dalam sistem...');
      await new Promise(r => setTimeout(r, 200));
      setAnalysisProgress(80);
      const nisGroups: Record<string, Siswa[]> = {};
      allStudents.forEach(s => {
        const nis = s.nis ? s.nis.trim() : '';
        if (nis && nis !== '-') {
          if (!nisGroups[nis]) nisGroups[nis] = [];
          nisGroups[nis].push(s);
        }
      });
      const duplicateNis = Object.entries(nisGroups)
        .filter(([_, students]) => students.length > 1)
        .map(([nis, students]) => ({ nis, students }));

      // 4. Cek NISN Ganda
      setAnalysisStepText('Mendeteksi duplikasi NISN nasional...');
      await new Promise(r => setTimeout(r, 200));
      setAnalysisProgress(95);
      const nisnGroups: Record<string, Siswa[]> = {};
      allStudents.forEach(s => {
        const nisn = s.nisn ? s.nisn.trim() : '';
        if (nisn && nisn !== '-') {
          if (!nisnGroups[nisn]) nisnGroups[nisn] = [];
          nisnGroups[nisn].push(s);
        }
      });
      const duplicateNisn = Object.entries(nisnGroups)
        .filter(([_, students]) => students.length > 1)
        .map(([nisn, students]) => ({ nisn, students }));

      // Finalisasi progress
      setAnalysisStepText('Menyusun hasil laporan analitik data...');
      await new Promise(r => setTimeout(r, 150));
      setAnalysisProgress(100);

      setAnalysisResults({
        totalChecked: totalCount,
        missingNis,
        missingNisn,
        duplicateNis,
        duplicateNisn,
      });

      // Set tab aktif otomatis ke kategori yang memiliki masalah pertama kali
      if (missingNis.length > 0) setActiveAnalysisTab('missingNis');
      else if (missingNisn.length > 0) setActiveAnalysisTab('missingNisn');
      else if (duplicateNis.length > 0) setActiveAnalysisTab('duplicateNis');
      else if (duplicateNisn.length > 0) setActiveAnalysisTab('duplicateNisn');
      else setActiveAnalysisTab('missingNis');

      setIsAnalysing(false);
      toast.success('Pemeriksaan kualitas data selesai!');
    } catch (err) {
      console.error('Failed to run student data analysis:', err);
      toast.error('Gagal memvalidasi data siswa.');
      setIsAnalysing(false);
      setShowAnalysisModal(false);
    }
  };

  // Mutation & Graduation massal states
  const [isMutationModalOpen, setIsMutationModalOpen] = useState(false);
  const [isGraduationModalOpen, setIsGraduationModalOpen] = useState(false);
  const [mutationDate, setMutationDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [mutationReason, setMutationReason] = useState('');
  const [mutationStatus, setMutationStatus] = useState('PINDAH');
  const [executing, setExecuting] = useState(false);
  
  // Menu states
  const [isToolbarMenuOpen, setIsToolbarMenuOpen] = useState(false);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);

  // Close menus when clicking outside (simple backdrop implementation in render)
  const closeMenus = () => {
    setIsToolbarMenuOpen(false);
    setActiveRowId(null);
  };
  
  // Filter states
  const [filterTingkat, setFilterTingkat] = useState(initialTingkat ? String(initialTingkat) : '');
  const [filterKelas, setFilterKelas] = useState(initialKelasId || '');
  const [filterStatus, setFilterStatus] = useState(initialStatus ?? 'AKTIF');
  const [filterGender, setFilterGender] = useState('');
  const [filterTahunPelajaran, setFilterTahunPelajaran] = useState(tahunPelajaranId || '');
  const [filterAppInstalled, setFilterAppInstalled] = useState<string>('ALL'); // 'ALL' | 'INSTALLED' | 'NOT_INSTALLED'
  const [isDaftarHadirOpen, setIsDaftarHadirOpen] = useState(false);
  const [isRegistrasiSiswaOpen, setIsRegistrasiSiswaOpen] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [kelasList, setKelasList] = useState<Kelas[]>([]);

  const { data: tahunPelajaranList = [] } = useQuery({
    queryKey: ['tahun-pelajaran-dropdown-siswa'],
    queryFn: async () => {
      const res = await getTahunPelajaranForDropdown();
      return Array.isArray(res) ? res : [];
    },
    staleTime: 10 * 60 * 1000,
  });

  const activeTpFromList = useMemo(
    () =>
      tahunPelajaranList.find(
        (tp) => Boolean((tp as any)?.raw?.is_active) || /\(aktif\)/i.test(tp.label || '')
      )?.value || '',
    [tahunPelajaranList]
  );

  const tahunPelajaranOptions = useMemo(() => {
    return [
      { label: 'Semua Angkatan / TP', value: '' },
      ...tahunPelajaranList.map((tp) => ({
        label: tp.label,
        value: tp.value,
      })),
    ];
  }, [tahunPelajaranList]);

  const handleTahunPelajaranChange = useCallback(
    (nextTpId: string) => {
      setFilterTahunPelajaran(nextTpId);
      setCurrentPage(1);
      setPageInput('1');
      if (nextTpId && activeTpFromList && nextTpId !== activeTpFromList && filterStatus === 'AKTIF') {
        setFilterStatus('');
      }
    },
    [activeTpFromList, filterStatus]
  );

  const handleStatusChange = useCallback(
    (nextStatus: string) => {
      setFilterStatus(nextStatus);
      setCurrentPage(1);
      setPageInput('1');
      if (nextStatus === 'LULUS' && filterTahunPelajaran && filterTahunPelajaran === activeTpFromList) {
        setFilterTahunPelajaran('');
      }
    },
    [filterTahunPelajaran, activeTpFromList]
  );

  // Modal Colek WA Unduh APK
  const [catatanModalOpen, setCatatanModalOpen] = useState(false);
  const [catatanTargetSiswa, setCatatanTargetSiswa] = useState<Siswa | null>(null);
  const [catatanInput, setCatatanInput] = useState('');
  const [catatanDeactivate, setCatatanDeactivate] = useState(true);
  const [savingCatatan, setSavingCatatan] = useState(false);

  const handleOpenCatatanModal = useCallback((siswa: Siswa) => {
    setCatatanTargetSiswa(siswa);
    setCatatanInput(siswa.catatan || '');
    setCatatanDeactivate(siswa.status === 'AKTIF');
    setCatatanModalOpen(true);
  }, []);

  const [waModalConfig, setWaModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    subtitle: string;
    defaultMessage: string;
    defaultRecipientType: 'STUDENT' | 'PARENT' | 'MANUAL';
    defaultRecipientTarget?: string;
    defaultRecipientLabel?: string;
  }>({
    isOpen: false,
    title: 'Colek WhatsApp Unduh Aplikasi Absenta',
    subtitle: 'Kirim pesan pengingat instalasi aplikasi mobile',
    defaultMessage: '',
    defaultRecipientType: 'STUDENT',
  });

  const handleColekDownloadApk = useCallback((siswa: Siswa) => {
    const phone = siswa.no_hp || (siswa as any).no_hp_ortu || (siswa.OrangTua && siswa.OrangTua[0]?.no_hp) || '';
    const apkDownloadUrl = `${window.location.origin}/download-app`;

    const message = `Halo *${siswa.nama_siswa}*,

Mengingatkan untuk segera mengunduh dan memasang aplikasi resmi *Absenta Mobile* di smartphone Anda untuk kemudahan absensi kehadiran, KBM, dan pemantauan akademik:

📥 *Link Unduh Aplikasi*:
${apkDownloadUrl}

Pastikan login menggunakan akun siswa Anda setelah instalasi selesai.
Terima kasih.
— _Pihak Sekolah_`;

    setWaModalConfig({
      isOpen: true,
      title: `Colek Unduh APK: ${siswa.nama_siswa}`,
      subtitle: `Kirim pengingat instalasi aplikasi mobile ke ${siswa.nama_siswa}`,
      defaultMessage: message,
      defaultRecipientType: phone ? 'STUDENT' : 'MANUAL',
      defaultRecipientTarget: phone,
      defaultRecipientLabel: siswa.nama_siswa,
    });
  }, []);

  const activeMobileFilterCount = useMemo(() => {
    let count = 0;
    if (filterTingkat) count++;
    if (filterKelas && !isKelasDisabled) count++;
    if (filterStatus && filterStatus !== 'AKTIF') count++;
    if (filterGender) count++;
    if (filterAppInstalled !== 'ALL') count++;
    return count;
  }, [filterTingkat, filterKelas, isKelasDisabled, filterStatus, filterGender, filterAppInstalled]);

  useEffect(() => {
    if (initialKelasId !== undefined) {
      setFilterKelas(initialKelasId);
    }
  }, [initialKelasId]);

  useEffect(() => {
    if (initialStatus !== undefined) {
      setFilterStatus(initialStatus);
    }
  }, [initialStatus]);

  useEffect(() => {
    if (initialTingkat !== undefined) {
      setFilterTingkat(String(initialTingkat));
    }
  }, [initialTingkat]);

  useEffect(() => {
    if (tahunPelajaranId !== undefined) {
      setFilterTahunPelajaran(tahunPelajaranId);
    }
  }, [tahunPelajaranId]);

  // Filtered class list options based on selected tingkat
  const filteredKelasOptions = useMemo(() => {
    let list = kelasList;
    if (filterTingkat) {
      list = list.filter(k => String(k.tingkat) === filterTingkat);
    }
    return [{ label: 'Semua Kelas', value: '' }, ...list.map(k => ({ label: k.nama_kelas, value: k.id }))];
  }, [kelasList, filterTingkat]);

  const debouncedSearchTerm = useDebounce(searchTerm, 400);

  // Reset pagination saat kata kunci pencarian berubah
  useEffect(() => {
    setCurrentPage(1);
    setPageInput('1');
  }, [debouncedSearchTerm]);


  const { user, isImpersonating, impersonateSiswaAction } = useAuthStore();
  const { can, isAdmin, isKesiswaan, isKurikulum, isKepalaSekolah, isHubin } = useCapabilities();
  const { tingkatList } = useJenjang();
  const isSuperAdmin = user?.role?.name === 'SUPERADMIN' || user?.tenant_id === 'system';
  const canImpersonate = useMemo(() => (isAdmin || isSuperAdmin) && !isImpersonating, [isAdmin, isSuperAdmin, isImpersonating]);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);
  
  const [itemsPerPage, setItemsPerPage] = useState(25);

  // ── Wali Kelas Detection ──────────────────────────────────────────────────────
  // Deteksi apakah user yang login adalah Wali Kelas berdasarkan guru_profile
  const waliKelasData = useMemo(() => {
    const profile = (user as any)?.guru_profile;
    if (!profile) return null;
    const kelas = profile?.wali_kelas_di;
    if (!kelas?.id) return null;
    return { id: kelas.id, nama: kelas.nama_kelas || kelas.nama || 'Kelas Binaan' };
  }, [user]);

  // Deteksi role manajemen (tidak dibatasi kelas)
  const isManagementRole = useMemo(() => {
    return isAdmin || isKepalaSekolah || isKurikulum || isKesiswaan || isHubin;
  }, [isAdmin, isKepalaSekolah, isKurikulum, isKesiswaan, isHubin]);

  // Wali kelas tanpa role manajemen → filter dikunci ke kelas binaan
  const isWaliKelasLocked = false; // DISABLED: No longer locked to allow teaching scope access

  // Check if user can perform CRUD operations
  const canManage = useMemo(() => {
    if (readOnly) return false;
    return can('academic.students.update') || isAdmin || isKurikulum || isKesiswaan;
  }, [readOnly, can, isAdmin, isKurikulum, isKesiswaan]);

  // Check if user can view
  const canView = useMemo(() => {
    return can('academic.students.view.list');
  }, [can]);

  // Check if user can send parent access
  const canSendAccess = !readOnly && can('academic.students.send.access.token');

  // Fetch kelas list for filter (hanya kelas aktif)
  useEffect(() => {
    const fetchKelas = async () => {
      try {
        const res = await getKelasList(1, 1000, '', '', jurusanId || '', '', 'true');
        if (res.success) {
          setKelasList((res.data || []).filter((k: any) => k?.is_active !== false));
        }
      } catch (err) {
        console.error('Failed to fetch kelas list', err);
      }
    };
    fetchKelas();
  }, [jurusanId]);

  const queryClient = useQueryClient();
  const invalidateSiswaCache = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: siswaQueryKeys.all });
    queryClient.invalidateQueries({ queryKey: ['academic-identity-siswa'] });
    queryClient.invalidateQueries({ queryKey: ['siswa-options-list'] });
    queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
    queryClient.invalidateQueries({ queryKey: ['classmates-roster-list'] });
    queryClient.invalidateQueries({ queryKey: ['users'] });
    queryClient.invalidateQueries({ queryKey: ['admin-overview-stats'] });
  }, [queryClient]);
  const navigate = useNavigate();
  const location = useLocation();
  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const urlContext = searchParams.get('context') || searchParams.get('tab') || searchParams.get('mode');

  // Deteksi apakah user memegang Double Jabatan (Wali Kelas + Pimpinan/Struktur Sekolah)
  const isDualRoleUser = useMemo(() => {
    if (!waliKelasData?.id) return false;
    const isLeadershipOrStaff =
      can('academic.students.manage') ||
      can('academic.students.create') ||
      can('dashboard.view.kesiswaan') ||
      can('dashboard.view.kurikulum') ||
      can('dashboard.view.kepsek') ||
      can('dashboard.view.sarpras') ||
      can('dashboard.view.hubin') ||
      isAdmin;
    return isLeadershipOrStaff;
  }, [waliKelasData, can, isAdmin]);

  const isWaliKelasMode = useMemo(() => {
    if (urlContext === 'walikelas') return true;
    if (urlContext === 'sekolah' || urlContext === 'kesiswaan' || urlContext === 'kurikulum') return false;
    if (waliKelasData?.id && !isDualRoleUser) return true;
    return false;
  }, [urlContext, waliKelasData, isDualRoleUser]);

  const handleContextSwitch = useCallback((targetContext: 'walikelas' | 'sekolah') => {
    const params = new URLSearchParams(location.search);
    params.set('context', targetContext);
    navigate({ search: params.toString() }, { replace: true });
  }, [location.search, navigate]);

  // Auto-set filter kelas berdasarkan konteks navigasi (Wali Kelas vs Seluruh Sekolah)
  useEffect(() => {
    if (isWaliKelasMode && waliKelasData?.id) {
      setFilterKelas(waliKelasData.id);
    } else if (urlContext === 'sekolah' || urlContext === 'kesiswaan' || urlContext === 'kurikulum') {
      setFilterKelas('');
    }
  }, [isWaliKelasMode, waliKelasData?.id, urlContext]);

  // ── useQuery: Fetch siswa list ────────────────────────────────────────────
  const effectiveSemesterFilter =
    filterTahunPelajaran && tahunPelajaranId && filterTahunPelajaran === tahunPelajaranId
      ? (semesterId || '')
      : '';

  const { data: listRes, isLoading: isListLoading, isFetching: isListFetching, refetch } = useQuery({
    queryKey: siswaQueryKeys.list({ 
      page: currentPage, 
      limit: itemsPerPage, 
      search: debouncedSearchTerm, 
      kelas_id: filterKelas, 
      status: filterStatus, 
      gender: filterGender, 
      tingkat: filterTingkat,
      jurusan_id: jurusanId || '',
      tahun_pelajaran_id: filterTahunPelajaran || '',
      semester_id: effectiveSemesterFilter,
      is_app_installed: filterAppInstalled !== 'ALL' ? (filterAppInstalled === 'INSTALLED') : ''
    }),
    queryFn: () => getSiswaList(
      currentPage, 
      itemsPerPage, 
      debouncedSearchTerm, 
      filterKelas, 
      filterStatus, 
      filterGender, 
      '', 
      filterTingkat,
      jurusanId || '',
      filterTahunPelajaran || '',
      effectiveSemesterFilter,
      filterAppInstalled !== 'ALL' ? (filterAppInstalled === 'INSTALLED') : undefined
    ),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
  });

  // Query Telemetry Adopsi Aplikasi Mobile
  const { data: telemetryStatsRes } = useQuery({
    queryKey: ['siswa-telemetry-stats', { kelas_id: filterKelas, jurusan_id: jurusanId }],
    queryFn: () => getStudentAppTelemetryStats({ kelas_id: filterKelas || undefined, jurusan_id: jurusanId || undefined }),
    staleTime: 2 * 60 * 1000,
  });
  const telemetryStats = telemetryStatsRes?.data;

  const siswas = useMemo(() => listRes?.data || [], [listRes]);
  const totalPages = listRes?.pagination?.totalPages || 1;
  const totalItems = listRes?.pagination?.total || 0;
  const genderSummary = listRes?.pagination?.genderSummary;

  const genderCounterBadges = useMemo(() => {
    if (!genderSummary) return null;
    const { lakiLaki, perempuan, lainnya } = genderSummary;
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => {
            setFilterGender(filterGender === 'L' ? '' : 'L');
            setCurrentPage(1);
          }}
          title="Klik untuk memfilter siswa Laki-laki"
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-semibold transition-all cursor-pointer ${
            filterGender === 'L'
              ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
              : 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-800/60 hover:bg-sky-100 dark:hover:bg-sky-900/50'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${filterGender === 'L' ? 'bg-white' : 'bg-sky-500'}`} />
          <span>Laki-laki:</span>
          <strong className="font-bold tabular-nums">{lakiLaki.toLocaleString('id-ID')}</strong>
        </button>
        <button
          type="button"
          onClick={() => {
            setFilterGender(filterGender === 'P' ? '' : 'P');
            setCurrentPage(1);
          }}
          title="Klik untuk memfilter siswa Perempuan"
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-semibold transition-all cursor-pointer ${
            filterGender === 'P'
              ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/50'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${filterGender === 'P' ? 'bg-white' : 'bg-rose-500'}`} />
          <span>Perempuan:</span>
          <strong className="font-bold tabular-nums">{perempuan.toLocaleString('id-ID')}</strong>
        </button>
        {lainnya > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-medium">
            <span>Belum diisi:</span>
            <strong className="font-bold tabular-nums">{lainnya.toLocaleString('id-ID')}</strong>
          </span>
        )}
      </div>
    );
  }, [genderSummary, filterGender]);

  const allVisibleSelected = useMemo(() => {
    if (siswas.length === 0) return false;
    return siswas.every(s => selectedIds.has(s.id));
  }, [siswas, selectedIds]);

  // Bulk Class Change Handler
  const handleBulkClassUpdate = useCallback(async () => {
    if (!selectedBulkClassId) {
      toast.error('Pilih kelas tujuan terlebih dahulu');
      return;
    }
    const targetKelas = kelasList.find(k => k.id === selectedBulkClassId);
    const ok = await confirm({
      title: 'Konfirmasi Pindah Kelas Massal',
      description: `Apakah Anda yakin ingin memindahkan ${selectedIds.size} siswa terpilih ke kelas ${targetKelas?.nama_kelas || ''}?`,
      confirmText: 'Pindahkan Kelas',
      cancelText: 'Batal',
      style: 'warning',
    });
    if (!ok) return;

    setBulkClassUpdating(true);
    let successCount = 0;
    let failCount = 0;

    try {
      const ids = Array.from(selectedIds);
      for (const siswaId of ids) {
        try {
          await updateSiswa(siswaId, { kelas_id: selectedBulkClassId });
          successCount++;
        } catch (err) {
          failCount++;
        }
      }

      if (successCount > 0) {
        invalidateSiswaCache();
        toast.success(`${successCount} siswa berhasil dipindahkan ke kelas ${targetKelas?.nama_kelas || ''}!`);
      }
      if (failCount > 0) {
        toast.error(`${failCount} siswa gagal dipindahkan`);
      }

      setIsBulkClassModalOpen(false);
      setSelectedIds(new Set());
      queryClient.invalidateQueries({ queryKey: siswaQueryKeys.all });
      refetch();
    } catch (err: any) {
      toast.error(err?.message || 'Gagal memproses pemindahan kelas');
    } finally {
      setBulkClassUpdating(false);
    }
  }, [selectedBulkClassId, selectedIds, kelasList, confirm, queryClient, refetch, invalidateSiswaCache]);

  const handleDeleteAll = useCallback(async () => {
    const ok = await confirm({
      title: 'Hapus SEMUA Data Siswa?',
      description: (
        <div className="space-y-2">
          <p className="text-red-600 font-bold">PERINGATAN: Tindakan ini tidak dapat dibatalkan!</p>
          <p>Anda akan menghapus <strong>SELURUH ({totalItems})</strong> data siswa di sistem ini, termasuk:</p>
          <ul className="list-disc ml-5 text-sm text-gray-600 dark:text-gray-400">
            <li>Data Profil Siswa & Orang Tua</li>
            <li>Akun User Siswa</li>
            <li>Riwayat Akademik, Absensi, & Pelanggaran</li>
            <li>Template Wajah (Face ID)</li>
          </ul>
          <p>Gunakan fitur ini hanya jika Anda ingin mereset data siswa sepenuhnya.</p>
        </div>
      ),
      confirmText: 'Hapus Semua Data',
      cancelText: 'Batal',
      style: 'danger',
    });

    if (!ok) return;

    // Double confirm for safety
    const doubleOk = await confirm({
      title: 'Konfirmasi Terakhir',
      description: 'Apakah Anda benar-benar yakin? Data yang dihapus tidak dapat dikembalikan.',
      confirmText: 'YA, HAPUS SEMUANYA',
      cancelText: 'Batalkan',
      style: 'danger',
      withProgress: true,
      progressLabel: 'Menghapus seluruh data siswa...',
    });

    if (!doubleOk) return;

    try {
      setLoading(true);
      toast('Sedang menghapus seluruh data siswa...', { icon: 'ℹ️' });
      const res = await deleteAllSiswa();
      if (res.success) {
        toast.success(res.message);
        invalidateSiswaCache();
        // Reset pagination and selection
        setCurrentPage(1);
        setSelectedIds(new Set());
        queryClient.invalidateQueries({ queryKey: siswaQueryKeys.all });
        refetch();
        onRefresh?.();
      } else {
        toast.error(res.message || 'Gagal menghapus data');
      }
    } catch (error: any) {
      console.error('Delete all error:', error);
      toast.error(error?.message || 'Terjadi kesalahan saat menghapus data');
    } finally {
      setLoading(false);
      confirm.setLoading(false);
    }
  }, [confirm, totalItems, queryClient, refetch, invalidateSiswaCache, onRefresh]);

  const handleSendParentAccess = useCallback(async (siswa: Siswa) => {
    const toastId = toast.loading('Memproses token & link akses orang tua...');
    try {
      const res = await sendParentAccess(siswa.id);
      if (res.success && res.data) {
        setParentAccessModalData({
          isOpen: true,
          siswaName: siswa.nama_siswa,
          parentName: res.data.nama || siswa.OrangTua?.[0]?.nama || 'Orang Tua',
          parentPhone: res.data.phone || siswa.OrangTua?.[0]?.no_hp || '-',
          token: res.data.token || '',
          loginLink: res.data.loginLink || '',
          rawMessage: res.data.rawMessage || '',
          waSent: !!res.waSent,
          waError: res.waError || '',
        });
        if (res.waSent) {
          toast.success(`Akses berhasil terkirim via WhatsApp ke ${res.data.nama}!`, { id: toastId });
        } else {
          toast.success('Token & Link akses berhasil dibuat (siap disalin).', { id: toastId });
        }
      } else {
        toast.error(res.message || 'Gagal membuat token akses orang tua', { id: toastId });
      }
    } catch (error: any) {
      console.error('Error sending access:', error);
      const msg = error?.response?.data?.message || error?.message || 'Terjadi kesalahan';
      toast.error(msg, { id: toastId });
    }
  }, []);

  const handleResetPassword = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSiswaForReset?.user_id) return;

    const originalEmail = selectedSiswaForReset.User?.email || '';
    const isEmailChanged = emailForReset.trim().toLowerCase() !== originalEmail.toLowerCase();
    const isPasswordEntered = newPassword.length > 0;

    if (!isEmailChanged && !isPasswordEntered) {
      toast.error('Tidak ada data yang diubah');
      return;
    }

    if (isPasswordEntered) {
      if (newPassword.length < 6) {
        toast.error('Password baru minimal 6 karakter');
        return;
      }
      if (newPassword !== confirmPassword) {
        toast.error('Konfirmasi password tidak cocok');
        return;
      }
    }

    try {
      setResettingPassword(true);

      // 1. Update Email if changed
      if (isEmailChanged) {
        const emailRes = await updateUser(selectedSiswaForReset.user_id, {
          email: emailForReset.trim().toLowerCase()
        });
        if (!emailRes.success) {
          toast.error(emailRes.message || 'Gagal memperbarui email');
          setResettingPassword(false);
          return;
        }
      }

      // 2. Reset Password if entered
      if (isPasswordEntered) {
        const pwdRes = await resetUserPassword(selectedSiswaForReset.user_id, newPassword);
        if (!pwdRes.success) {
          toast.error(pwdRes.message || 'Gagal mereset password');
          setResettingPassword(false);
          return;
        }
      }

      toast.success(`Kredensial siswa ${selectedSiswaForReset.nama_siswa} berhasil diperbarui`);
      setResetModalOpen(false);
      setNewPassword('');
      setConfirmPassword('');
      invalidateSiswaCache();
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Terjadi kesalahan saat memperbarui kredensial');
    } finally {
      setResettingPassword(false);
    }
  }, [selectedSiswaForReset, emailForReset, newPassword, confirmPassword, invalidateSiswaCache, refetch]);

  // Reset selected class if it does not belong to the selected tingkat
  useEffect(() => {
    if (filterTingkat && filterKelas) {
      const selectedKelasObj = kelasList.find(k => k.id === filterKelas);
      if (selectedKelasObj && String(selectedKelasObj.tingkat) !== filterTingkat) {
        setFilterKelas('');
      }
    }
  }, [filterTingkat, filterKelas, kelasList]);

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

  // Handle delete
  const handleDelete = useCallback(async (siswa: Siswa) => {
    try {
      setLoading(true);
      const detail = await getSiswaDetail(siswa.id);
      const anyDetail: any = detail as any;
      const counts = {
        absenKelas: Number(anyDetail?._count?.AbsenSiswa || 0),
        absenGerbang: Number(anyDetail?._count?.AbsenGerbangSiswa || 0),
        akademik: Number(anyDetail?._count?.SiswaAkademik || 0),
        faceTpl: Number(anyDetail?._count?.SiswaFaceTemplate || 0),
        petugas: 0 
      };
      
      const hasRelated = counts.absenKelas > 0 || counts.absenGerbang > 0 || counts.akademik > 0 || counts.faceTpl > 0;

      const ok = await confirm({
        title: 'Konfirmasi Hapus Siswa',
        description: (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-slate-900/50">
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Absen Kelas</div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{counts.absenKelas}</div>
              </div>
              <div className="p-3 rounded-lg border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-slate-900/50">
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Absen Gerbang</div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{counts.absenGerbang}</div>
              </div>
              <div className="p-3 rounded-lg border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-slate-900/50">
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Akademik</div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{counts.akademik}</div>
              </div>
              <div className="p-3 rounded-lg border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-slate-900/50">
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Face ID</div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{counts.faceTpl}</div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800 rounded-xl">
               <p className="text-sm text-slate-600 dark:text-slate-400">
                 Apakah Anda yakin ingin menghapus siswa <strong>{siswa.nama_siswa}</strong>? 
                 {hasRelated && <span className="block mt-1 text-red-600 dark:text-red-400 font-bold text-xs uppercase tracking-tight">Peringatan: Siswa ini memiliki data terkait yang akan ikut terhapus.</span>}
               </p>
            </div>
            
            <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest">Tindakan ini tidak dapat dibatalkan.</p>
          </div>
        ),
        confirmText: 'Hapus Siswa',
        cancelText: 'Batal',
        style: 'danger',
        withProgress: true,
        progressLabel: 'Menghapus data siswa...',
      });

      if (!ok) return;

      setDeleting(true);
      const response = await deleteSiswa(siswa.id);
      
      if (response.success) {
        toast.success(response.message || 'Siswa berhasil dihapus');
        invalidateSiswaCache();
        queryClient.invalidateQueries({ queryKey: siswaQueryKeys.all });
        refetch();
        onRefresh?.();
      } else {
        toast.error(response.message || 'Gagal menghapus siswa');
      }
    } catch (error: any) {
      console.error('Error deleting siswa:', error);
      toast.error(error.response?.data?.message || 'Terjadi kesalahan saat menghapus siswa');
    } finally {
      setDeleting(false);
      setLoading(false);
      confirm.setLoading(false);
    }
  }, [confirm, invalidateSiswaCache, queryClient, refetch, onRefresh]);

  const handleExecuteBulk = useCallback(async (type: 'MUTATION' | 'GRADUATION') => {
    if (!mutationDate) { toast.error('Tanggal wajib diisi.'); return; }
    if (type === 'MUTATION' && !mutationReason) { toast.error('Alasan wajib diisi untuk mutasi.'); return; }
    setExecuting(true);
    try {
      const status = type === 'GRADUATION' ? 'LULUS' : mutationStatus;
      const reason = type === 'GRADUATION' ? 'Lulus Sekolah' : mutationReason;
      await bulkUpdateStatus({ 
        ids: Array.from(selectedIds), 
        status, 
        tanggal: new Date(mutationDate), 
        keterangan: reason 
      });
      toast.success(`Berhasil memproses ${selectedIds.size} siswa.`);
      setSelectedIds(new Set()); 
      setIsMutationModalOpen(false); 
      setIsGraduationModalOpen(false);
      invalidateSiswaCache();
      refetch();
      onRefresh?.();
    } catch (e: any) {
      console.error('Error executing bulk status update:', e);
      toast.error(e.response?.data?.message || e.message || 'Gagal memproses data.');
    } finally {
      setExecuting(false);
    }
  }, [mutationDate, mutationReason, mutationStatus, selectedIds, invalidateSiswaCache, refetch, onRefresh]);


  // Handle Impersonate (Login Sebagai Siswa - Khusus Admin)
  const handleImpersonate = useCallback(async (siswa: Siswa) => {
    try {
      const ok = await confirm({
        title: `Login Sebagai ${siswa.nama_siswa}?`,
        description: (
          <div className="space-y-3">
            <div className="p-3.5 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 rounded-2xl flex items-start gap-3">
              <div className="bg-indigo-600 text-white p-2 rounded-xl shrink-0 shadow-sm">
                <LogIn size={20} />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-black text-indigo-950 dark:text-indigo-200">
                  Mode Pengawasan Impersonasi Siswa
                </p>
                <p className="text-[11px] text-indigo-800 dark:text-indigo-300 leading-relaxed">
                  Anda akan masuk ke dalam sistem sebagai <strong>{siswa.nama_siswa}</strong> ({siswa.nis ? `NIS: ${siswa.nis}` : 'Siswa'}{siswa.Kelas?.nama_kelas ? ` • ${siswa.Kelas.nama_kelas}` : ''}). Anda dapat memeriksa dashboard siswa, jadwal KBM, kartu ujian, presensi, dan simulasi CBT dari sudut pandang siswa tersebut.
                </p>
              </div>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              💡 <strong>Tips:</strong> Anda dapat kembali ke akun Administrator kapan saja menggunakan tombol di banner oranye pada bagian atas layar.
            </div>
          </div>
        ),
        style: 'primary',
        confirmText: 'Ya, Login Sebagai Siswa',
        cancelText: 'Batal'
      });

      if (!ok) return;

      setImpersonatingId(siswa.id);
      await impersonateSiswaAction(siswa.id);
      toast.success(`Berhasil login sebagai ${siswa.nama_siswa}`);
      navigate('/dashboard');
    } catch (err: any) {
      toast.error(err.message || 'Gagal login sebagai siswa');
    } finally {
      setImpersonatingId(null);
    }
  }, [confirm, impersonateSiswaAction, navigate]);

  // Format status badge
  const getStatusBadge = (status: string) => {
    const cls = getStatusBadgeClass(status, 'academic');
    const label = getStatusLabel(status, 'academic');
    return <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium border ${cls}`}>{label}</span>;
  };

  // Table columns configuration
  const columns = useMemo(() => [
    { 
      key: 'nama_siswa', 
      label: 'Nama Siswa',
      sortable: true,
      render: (_value: string, siswa: Siswa) => (
        <UniversalStudentIdentity
          data={siswa}
          variant="chip"
          showPhoto
          nameSlot={
            <div className="flex items-center gap-1.5 flex-wrap">
              <QuickEditCell
                value={siswa.nama_siswa}
                placeholder="Nama Siswa Kosong"
                canEdit={canManage}
                isMonospace={false}
                inputClassName="w-56 font-bold text-xs"
                textClassName="font-bold text-xs text-slate-900 dark:text-slate-100"
                className="p-0 -ml-1 hover:bg-slate-100/70 dark:hover:bg-slate-800/50"
                onSave={async (newVal) => {
                  if (!newVal || newVal.trim() === '') {
                    toast.error('Nama siswa tidak boleh kosong');
                    throw new Error('Nama siswa tidak boleh kosong');
                  }
                  const res = await updateSiswa(siswa.id, { nama_siswa: newVal.trim() });
                  if (res.success) {
                    toast.success(`Nama siswa berhasil diperbarui menjadi ${newVal.trim()}`);
                    invalidateSiswaCache();
                    refetch();
                    onRefresh?.();
                  } else {
                    toast.error(res.message || 'Gagal memperbarui nama siswa');
                    throw new Error(res.message);
                  }
                }}
              />
              {(siswa as any).jabatan_kelas && (() => {
                const roleLabel = String((siswa as any).jabatan_kelas);
                const lower = roleLabel.toLowerCase();
                const styleCls =
                  lower === 'km'
                    ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700'
                    : lower.includes('wakil')
                    ? 'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-700'
                    : lower.includes('sekretaris 1')
                    ? 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-700'
                    : lower.includes('sekretaris')
                    ? 'bg-cyan-100 text-cyan-800 border-cyan-300 dark:bg-cyan-950/70 dark:text-cyan-300 dark:border-cyan-700'
                    : 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700';
                return (
                  <span
                    className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[9.5px] font-extrabold uppercase tracking-wide shrink-0 ${styleCls}`}
                    title={`Pengurus Struktur Organisasi Kelas: ${roleLabel}`}
                  >
                    {roleLabel}
                  </span>
                );
              })()}
            </div>
          }
          subtitleSlot={
            !visibleCols.nis && !visibleCols.nisn && (siswa.nis || siswa.nisn) ? (
              <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                {[siswa.nis ? `NIS ${siswa.nis}` : '', siswa.nisn ? `NISN ${siswa.nisn}` : ''].filter(Boolean).join(' • ')}
              </span>
            ) : (
              <QuickEditCell
                value={siswa.User?.email || ''}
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
                  const res = await updateSiswa(siswa.id, { email: cleanEmail || undefined });
                  if (res.success) {
                    toast.success(`Email ${siswa.nama_siswa} berhasil diperbarui`);
                    invalidateSiswaCache();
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
    visibleCols.nis && { 
      key: 'nis', 
      label: 'NIS',
      sortable: true,
      render: (value: string, siswa: Siswa) => (
        <QuickEditCell
          value={value}
          placeholder="Tanpa NIS"
          canEdit={canManage}
          tempBadgePrefix="1111"
          onSave={async (newVal) => {
            const res = await updateSiswa(siswa.id, { nis: newVal || null });
            if (res.success) {
              toast.success(`NIS ${siswa.nama_siswa} berhasil diperbarui`);
              invalidateSiswaCache();
              refetch();
              onRefresh?.();
            } else {
              toast.error(res.message || 'Gagal memperbarui NIS');
              throw new Error(res.message);
            }
          }}
        />
      )
    },
    visibleCols.nisn && { 
      key: 'nisn', 
      label: 'NISN',
      sortable: true,
      render: (value: string, siswa: Siswa) => (
        <QuickEditCell
          value={value}
          placeholder="Tanpa NISN"
          canEdit={canManage}
          tempBadgePrefix="9999"
          onSave={async (newVal) => {
            const res = await updateSiswa(siswa.id, { nisn: newVal || null });
            if (res.success) {
              toast.success(`NISN ${siswa.nama_siswa} berhasil diperbarui`);
              invalidateSiswaCache();
              refetch();
              onRefresh?.();
            } else {
              toast.error(res.message || 'Gagal memperbarui NISN');
              throw new Error(res.message);
            }
          }}
        />
      )
    },
    visibleCols.jenis_kelamin && { 
      key: 'jenis_kelamin', 
      label: 'JK',
      render: (value: 'L' | 'P') => value || '-'
    },
    visibleCols.Kelas && { 
      key: 'Kelas', 
      label: 'Kelas',
      sortable: true,
      render: (kelas: Kelas | null | undefined) => (
        <div>
          <div className="font-semibold text-gray-900 dark:text-gray-100">{kelas?.nama_kelas || '-'}</div>
          {kelas?.tingkat && (
            <div className="text-xs text-gray-600 dark:text-gray-400">Tingkat {kelas.tingkat}</div>
          )}
        </div>
      )
    },
    visibleCols.status && { 
      key: 'status', 
      label: 'Status',
      render: (value: string, siswa: Siswa) => {
        const isViewingPastTp = Boolean(
          filterTahunPelajaran && activeTpFromList && filterTahunPelajaran !== activeTpFromList
        );
        const periodStatus = (siswa as any)?.period_status as string | null | undefined;
        if (isViewingPastTp && periodStatus) {
          return (
            <div className="flex flex-col items-start gap-0.5">
              {getStatusBadge(periodStatus)}
              {periodStatus !== value && (
                <span className="text-[10px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
                  Saat ini: {getStatusLabel(value, 'academic')}
                </span>
              )}
            </div>
          );
        }
        return getStatusBadge(value);
      }
    },
    visibleCols.catatan && {
      key: 'catatan',
      label: 'Catatan',
      sortable: false,
      render: (value: string | null | undefined, siswa: Siswa) => (
        <div className="max-w-[200px]">
          <QuickEditCell
            value={value}
            placeholder="Tambah catatan..."
            canEdit={canManage}
            inputClassName="w-44 text-xs"
            onSave={async (newVal) => {
              const cleanCatatan = newVal ? newVal.trim() : null;
              const res = await updateSiswa(siswa.id, { catatan: cleanCatatan });
              if (res.success) {
                toast.success(`Catatan ${siswa.nama_siswa} berhasil disimpan`);
                invalidateSiswaCache();
                refetch();
                onRefresh?.();
              } else {
                toast.error(res.message || 'Gagal menyimpan catatan');
                throw new Error(res.message);
              }
            }}
          />
        </div>
      )
    },
    visibleCols.no_rfid && {
      key: 'no_rfid',
      label: 'No. RFID',
      sortable: true,
      render: (value: string | null | undefined, siswa: Siswa) => (
        <QuickEditCell
          value={value}
          placeholder="Tanpa RFID"
          canEdit={canManage}
          isMonospace={true}
          inputClassName="w-36 text-xs font-mono font-bold"
          onSave={async (newVal) => {
            const cleanRfid = newVal ? newVal.trim() : null;
            const res = await updateSiswa(siswa.id, { no_rfid: cleanRfid });
            if (res.success) {
              toast.success(`No. RFID ${siswa.nama_siswa} berhasil diperbarui`);
              invalidateSiswaCache();
              refetch();
              onRefresh?.();
            } else {
              toast.error(res.message || 'Gagal memperbarui No. RFID');
              throw new Error(res.message);
            }
          }}
        />
      )
    },
    visibleCols.app_telemetry && {
      key: 'app_telemetry',
      label: 'Aplikasi Mobile',
      sortable: false,
      render: (_: unknown, siswa: Siswa) => {
        const isInstalled = Boolean(siswa.is_app_installed);
        const appVer = siswa.app_version || '1.0.3';
        const otaVer = siswa.ota_version || '-';
        const model = siswa.device_model || 'Android Mobile';

        if (isInstalled) {
          return (
            <div className="flex flex-col gap-0.5">
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 shadow-2xs w-fit">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Terpasang (v{appVer} • OTA: {otaVer})</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate max-w-[170px]" title={`${model} (${siswa.device_os || 'Android'})`}>
                📱 {model}
              </div>
            </div>
          );
        }

        return (
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
              <span>Belum Pasang</span>
            </span>
            <button
              type="button"
              onClick={() => handleColekDownloadApk(siswa)}
              className="p-1 rounded-md text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors shadow-2xs cursor-pointer"
              title={`Colek WhatsApp ${siswa.nama_siswa} untuk unduh aplikasi mobile Absenta`}
            >
              <MessageSquare size={13} />
            </button>
          </div>
        );
      }
    },
    { 
      key: 'actions', 
      label: 'Aksi',
      className: 'sticky right-0 z-10 bg-white dark:bg-slate-900 shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.18)]',
      render: (_: unknown, siswa: Siswa) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {canImpersonate && (
            <button
              type="button"
              onClick={() => handleImpersonate(siswa)}
              aria-label={`Login sebagai ${siswa.nama_siswa}`}
              title={`Login sebagai ${siswa.nama_siswa} (Khusus Administrator)`}
              disabled={impersonatingId === siswa.id}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-600 dark:hover:text-white border border-indigo-200/80 dark:border-indigo-800 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {impersonatingId === siswa.id ? (
                <Loader size="sm" className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Login As</span>
            </button>
          )}
          {canView && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onView?.(siswa)}
              aria-label="Lihat & Kelola Siswa"
              title="Lihat & Kelola Profil Siswa"
              className="h-8 w-8 p-0 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/20"
            >
              <Eye className="w-4 h-4" />
            </Button>
          )}
          {canManage && (
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenCatatanModal(siswa);
              }}
              aria-label="Catatan Administrasi & Nonaktifkan"
              title={siswa.catatan ? `Catatan: ${siswa.catatan}` : 'Beri Catatan / Nonaktifkan Sementara'}
              className={`h-8 w-8 p-0 ${
                siswa.catatan
                  ? 'text-amber-600 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-400'
                  : 'text-slate-600 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20'
              }`}
            >
              <StickyNote className="w-4 h-4" />
            </Button>
          )}
          {canSendAccess && (
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                handleSendParentAccess(siswa);
              }}
              aria-label="Kirim Akses Orang Tua"
              className="h-8 w-8 p-0 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/20"
            >
              <Key className="w-4 h-4" />
            </Button>
          )}
          {canManage && siswa.user_id && (
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedSiswaForReset(siswa);
                setEmailForReset(siswa.User?.email || '');
                setNewPassword('');
                setConfirmPassword('');
                setResetModalOpen(true);
              }}
              aria-label="Reset Password Siswa"
              className="h-8 w-8 p-0 text-slate-600 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-900/20"
            >
              <KeyRound className="w-4 h-4" />
            </Button>
          )}
          {onHistory && (
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                onHistory(siswa);
              }}
              aria-label="Riwayat Akademik Siswa"
              className="h-8 w-8 p-0 text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20"
            >
              <History className="w-4 h-4" />
            </Button>
          )}
          {canManage && (
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                handleDelete(siswa);
              }}
              aria-label="Hapus Data Siswa"
              className="h-8 w-8 p-0 text-slate-600 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
        </div>
      )
    },
  ].filter(Boolean) as any, [
    visibleCols,
    canManage, 
    canView, 
    canImpersonate,
    handleImpersonate,
    impersonatingId,
    canSendAccess, 
    onEdit, 
    onView, 
    handleDelete, 
    handleSendParentAccess, 
    onHistory,
    invalidateSiswaCache,
    refetch,
    onRefresh,
    filterTahunPelajaran,
    activeTpFromList
  ]);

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
        const siswa = siswas.find(s => s.id === id);
        try {
          const res = await deleteSiswa(id);
          if (!res.success) throw new Error(res.message || 'Gagal menghapus');
          succeeded.push(id);
        } catch (e: any) {
          failed.push({ id, name: siswa?.nama_siswa || id, message: e?.message || 'Gagal menghapus' });
        }
        confirm.setLoading(true, Math.round(((i + 1) / total) * 100));
      }

      if (failed.length > 0) {
        setBulkErrorDetails(failed);
        setBulkErrorModalOpen(true);
        toast(`Berhasil: ${succeeded.length}, Gagal: ${failed.length}`, { icon: '⚠️' });
      } else {
        toast.success(`Berhasil menghapus ${succeeded.length} siswa`);
      }
      if (succeeded.length > 0) {
        invalidateSiswaCache();
      }
      const next = new Set<string>(selectedIds);
      (succeeded || []).forEach(id => next.delete(id));
      setSelectedIds(next);
      refetch();
    } catch (err: any) {
      const msg = err?.message || 'Terjadi kesalahan saat bulk delete';
      toast.error(msg);
    } finally {
      setBulkDeleting(false);
      confirm.setLoading(false);
    }
  }, [selectedIds, siswas, confirm, invalidateSiswaCache, refetch]);

  const renderSiswaMobileCard = useCallback((siswa: Siswa) => (
    <div 
      key={siswa.id}
      role="button"
      tabIndex={0}
      onClick={() => onView?.(siswa)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onView?.(siswa);
        }
      }}
      aria-label={`Lihat detail ${siswa.nama_siswa}`}
      className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-2xl p-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-between gap-3"
    >
      <div className="min-w-0 flex-1">
        <UniversalStudentIdentity
          data={siswa}
          variant="chip"
          showPhoto
          subtitle={
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              <span>{siswa.Kelas?.nama_kelas || 'Tanpa Kelas'} • NIS: {siswa.nis || '-'}</span>
              {siswa.is_app_installed ? (
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                  📱 Terpasang
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-medium bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  🌐 Web Only
                </span>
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
              handleImpersonate(siswa);
            }}
            disabled={impersonatingId === siswa.id}
            aria-label={`Login sebagai ${siswa.nama_siswa}`}
            title={`Login sebagai ${siswa.nama_siswa} (Khusus Administrator)`}
            className="rounded-xl px-2.5 py-1.5 font-bold text-xs border-indigo-200 text-indigo-700 bg-indigo-50/50 hover:bg-indigo-100 dark:border-indigo-800 dark:text-indigo-300 dark:bg-indigo-950/30 flex items-center gap-1"
          >
            {impersonatingId === siswa.id ? (
              <Loader size="sm" className="w-3 h-3 animate-spin" />
            ) : (
              <LogIn className="w-3 h-3" />
            )}
            <span>Login</span>
          </Button>
        )}
        <Button
          size="xs"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            onView?.(siswa);
          }}
          aria-label={`Lihat detail ${siswa.nama_siswa}`}
          className="rounded-xl px-3.5 py-1.5 font-bold text-xs border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          Detail
        </Button>
      </div>
    </div>
  ), [onView, canImpersonate, handleImpersonate, impersonatingId]);

  if (isListLoading && !listRes) {
    return (
      <div className="flex justify-center p-8">
        <Loader size="lg" />
      </div>
    );
  }

  // Don't render if user doesn't have permission to view
  if (!canView) {
    return (
      <SectionCard title="Akses Ditolak" icon={AlertTriangle}>
        <div className="text-center py-8">
          <p className="text-gray-500 font-medium">Anda tidak memiliki akses untuk melihat data siswa.</p>
        </div>
      </SectionCard>
    );
  }

  return (
    <div className="flex flex-col">
      {/* Backdrop for closing menus */}
      {(isToolbarMenuOpen || activeRowId) && (
        <div className="fixed inset-0 z-10 cursor-default" onClick={closeMenus} aria-hidden="true" />
      )}

      {/* Siswa List Content - Hybrid View */}
      <div className="bg-transparent overflow-hidden">
        {isMobile ? (
          <div className="p-4 space-y-4">
            {/* Context Switcher for Dual Role on Mobile */}
            {isDualRoleUser && (
              <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold shadow-xs w-full">
                <button
                  type="button"
                  onClick={() => handleContextSwitch('walikelas')}
                  className={`flex-1 py-1.5 rounded-lg transition-all text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 ${
                    isWaliKelasMode
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <span>🟢</span>
                  <span>Rombel {waliKelasData?.nama || 'Binaan'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleContextSwitch('sekolah')}
                  className={`flex-1 py-1.5 rounded-lg transition-all text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 ${
                    !isWaliKelasMode
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <span>🔵</span>
                  <span>Seluruh Sekolah</span>
                </button>
              </div>
            )}

            {/* Mobile Search & Filter Section (Academic Filter Toolbar Versi Mini) */}
            <div className="bg-white dark:bg-slate-900 p-2.5 sm:p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2">
              {/* Row 1: Search Bar Kompak + Tombol Filter & Refresh Cepat */}
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    type="text"
                    placeholder="Cari siswa (NIS, Nama, RFID)..."
                    aria-label="Cari siswa"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-9 pr-8 h-9 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200/80 dark:border-slate-800"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                      title="Hapus pencarian"
                      aria-label="Hapus kata kunci pencarian"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Tombol Filter Mini dengan Badge Counter */}
                <button
                  type="button"
                  onClick={() => setShowMobileFilters((prev) => !prev)}
                  className={`h-9 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${
                    showMobileFilters || activeMobileFilterCount > 0
                      ? 'bg-indigo-50 text-indigo-600 border-indigo-200 dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-400'
                      : 'bg-slate-50 text-slate-600 border-slate-200/80 dark:bg-slate-950 dark:border-slate-800 dark:text-slate-300'
                  }`}
                  aria-label="Toggle Filter"
                >
                  <SlidersHorizontal size={13} />
                  <span className="text-[11px]">Filter</span>
                  {activeMobileFilterCount > 0 && (
                    <span className="w-4 h-4 rounded-full bg-indigo-600 text-white text-[9.5px] font-bold flex items-center justify-center">
                      {activeMobileFilterCount}
                    </span>
                  )}
                </button>

                {/* Tombol Refresh Cepat */}
                <Button
                  variant="toolbarOutline"
                  size="toolbarIcon"
                  onClick={() => refetch()}
                  aria-label="Refresh Data"
                  className="h-9 w-9 rounded-xl shrink-0"
                  disabled={loading}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </Button>
              </div>

              {/* Collapsible Advanced Filters Drawer */}
              {showMobileFilters && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5 animate-in fade-in duration-150">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="col-span-2">
                      <SearchableSelect
                        value={filterTahunPelajaran}
                        onValueChange={handleTahunPelajaranChange}
                        options={tahunPelajaranOptions}
                        placeholder="Semua Angkatan / TP"
                        searchPlaceholder="Cari Tahun Pelajaran..."
                        triggerClassName="h-8.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                      />
                    </div>

                    <SearchableSelect
                      value={filterTingkat}
                      onValueChange={setFilterTingkat}
                      options={[
                        { label: 'Semua Tingkat', value: '' },
                        ...tingkatList.map(t => ({ label: `Tingkat ${t}`, value: String(t) }))
                      ]}
                      placeholder="Tingkat"
                      searchPlaceholder="Cari Tingkat..."
                      triggerClassName="h-8.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    />

                    <SearchableSelect
                      value={filterKelas}
                      onValueChange={setFilterKelas}
                      options={filteredKelasOptions}
                      placeholder="Kelas"
                      searchPlaceholder="Cari Kelas..."
                      disabled={isKelasDisabled}
                      triggerClassName="h-8.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    />

                    <SearchableSelect
                      value={filterStatus}
                      onValueChange={handleStatusChange}
                      options={[
                        { label: 'Semua Status', value: '' },
                        { label: 'Aktif', value: 'AKTIF' },
                        { label: 'Tidak Aktif', value: 'TIDAK_AKTIF' },
                        { label: 'Mutasi', value: 'MUTASI' },
                        { label: 'Keluar', value: 'KELUAR' },
                        { label: 'Lulus', value: 'LULUS' }
                      ]}
                      placeholder="Status"
                      searchPlaceholder="Cari Status..."
                      triggerClassName="h-8.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    />

                    <SearchableSelect
                      value={filterGender}
                      onValueChange={setFilterGender}
                      options={[
                        { label: 'Semua Gender', value: '' },
                        { label: 'Laki-laki', value: 'L' },
                        { label: 'Perempuan', value: 'P' }
                      ]}
                      placeholder="Gender"
                      searchPlaceholder="Cari Gender..."
                      triggerClassName="h-8.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    />
                  </div>

                  {/* Action Buttons on Mobile */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                    {activeMobileFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setFilterTingkat('');
                          if (!isKelasDisabled) setFilterKelas('');
                          setFilterStatus('AKTIF');
                          setFilterGender('');
                        }}
                        className="text-[11px] font-medium text-rose-500 hover:text-rose-600 px-2 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                      >
                        Reset Filter
                      </button>
                    )}
                    {canManage && onAdd && !hideAdd && (
                      <Button 
                        onClick={onAdd}
                        variant="toolbarPrimary"
                        size="toolbar"
                        className="flex-1 h-8 text-xs"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        Tambah
                      </Button>
                    )}
                    {canManage && onImport && !hideImport && (
                      <Button
                        variant="toolbarOutline"
                        size="toolbar"
                        onClick={onImport}
                        className="flex-1 h-8 text-xs"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 mr-1" />
                        Import
                      </Button>
                    )}
                    {onExport && !hideExport && (
                      <Button
                        variant="toolbarOutline"
                        size="toolbar"
                        onClick={onExport}
                        disabled={isExporting}
                        className="rounded-xl flex-1 h-8 text-xs"
                      >
                        <Download className="w-3.5 h-3.5 mr-1" />
                        Export
                      </Button>
                    )}
                    <Button
                      variant="toolbarOutline"
                      size="toolbar"
                      onClick={() => setIsDaftarHadirOpen(true)}
                      className="rounded-xl flex-1 h-8 text-xs border-sky-200 text-sky-700 dark:text-sky-400"
                    >
                      <Printer className="w-3.5 h-3.5 mr-1 text-sky-600" />
                      Daftar Hadir
                    </Button>
                    <Button
                      variant="toolbarOutline"
                      size="toolbar"
                      onClick={() => setIsRegistrasiSiswaOpen(true)}
                      className="rounded-xl flex-1 h-8 text-xs border-emerald-200 text-emerald-700 dark:text-emerald-400"
                    >
                      <UserCheck className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                      Siswa Akademik
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <MobileAcademicList
              title="Direktori Siswa"
              data={siswas}
              loading={isListLoading || isListFetching || loading}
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
              renderCard={renderSiswaMobileCard}
            />
            {genderCounterBadges && (
              <div className="flex items-center justify-center px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
                {genderCounterBadges}
              </div>
            )}
          </div>
        ) : (
          <div className="hidden md:block">
            <Suspense fallback={<div className="p-8 flex justify-center"><Loader /></div>}>
              <Table 
              columns={columns} 
              data={siswas} 
              loading={isListLoading || isListFetching || loading}
              emptyMessage="Tidak ada data siswa"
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
              paginationExtra={genderCounterBadges}
              selectedRowKeys={selectedIds}
              onSelectedRowKeysChange={setSelectedIds}
              toolbarLeft={
                <div className="flex flex-col w-full gap-4 p-4">
                  {/* Context Switcher Pill untuk Dual Role (Wali Kelas + Pimpinan) */}
                  {isDualRoleUser && (
                    <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold shadow-xs w-fit">
                      <button
                        type="button"
                        onClick={() => handleContextSwitch('walikelas')}
                        className={`px-3 py-1.5 rounded-lg transition-all text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                          isWaliKelasMode
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <span>🟢</span>
                        <span>Rombel {waliKelasData?.nama || 'Binaan'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleContextSwitch('sekolah')}
                        className={`px-3 py-1.5 rounded-lg transition-all text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                          !isWaliKelasMode
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <span>🔵</span>
                        <span>Seluruh Sekolah</span>
                      </button>
                    </div>
                  )}

                  {/* Ringkasan Adopsi Aplikasi Mobile Absenta */}
                  {telemetryStats && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 px-3.5 bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent border border-emerald-500/20 rounded-xl text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-base">📱</span>
                        <div>
                          <span className="font-bold text-slate-800 dark:text-slate-100">
                            Adopsi Aplikasi Mobile Absenta:
                          </span>
                          <span className="ml-1.5 font-extrabold text-emerald-600 dark:text-emerald-400">
                            {telemetryStats.total_installed} dari {telemetryStats.total_siswa} Siswa Terpasang ({telemetryStats.percentage}%)
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span>Belum pasang APK: <strong className="text-amber-600 font-bold">{telemetryStats.total_not_installed}</strong> siswa</span>
                      </div>
                    </div>
                  )}

                  {/* Row 1: Search Dominan + Filter Utama + Toggle Filter Sekunder */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap lg:flex-nowrap gap-2.5 items-center">
                      <div className="relative flex-1 min-w-[240px]">
                        <Input
                          type="text"
                          placeholder="Cari siswa (Nama, NIS, NISN, RFID)..."
                          aria-label="Cari siswa"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          leftIcon={<Search className="h-4 w-4 text-gray-400" />}
                          className="h-10 rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 shadow-sm pr-9"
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

                      <div className="w-44 shrink-0">
                        <SearchableSelect
                          value={filterTahunPelajaran}
                          onValueChange={handleTahunPelajaranChange}
                          options={tahunPelajaranOptions}
                          placeholder="Semua Angkatan / TP"
                          searchPlaceholder="Cari Tahun Pelajaran..."
                          className="w-full"
                          triggerClassName="h-10 rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                        />
                      </div>

                      <div className="w-44 shrink-0">
                        <SearchableSelect
                          value={filterKelas}
                          onValueChange={setFilterKelas}
                          options={filteredKelasOptions}
                          placeholder="Semua Kelas"
                          searchPlaceholder="Cari Kelas..."
                          disabled={isKelasDisabled}
                          className="w-full"
                          triggerClassName="h-10 rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                        />
                      </div>

                      {(() => {
                        const secondaryCount =
                          (filterTingkat ? 1 : 0) +
                          (filterStatus && filterStatus !== 'AKTIF' ? 1 : 0) +
                          (filterGender ? 1 : 0) +
                          (filterAppInstalled && filterAppInstalled !== 'ALL' ? 1 : 0);
                        return (
                          <button
                            type="button"
                            onClick={() => setShowDesktopFilters((v) => !v)}
                            className={`h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                              showDesktopFilters || secondaryCount > 0
                                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                                : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-indigo-300'
                            }`}
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>Filter</span>
                            {secondaryCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-black leading-none">
                                {secondaryCount}
                              </span>
                            )}
                          </button>
                        );
                      })()}
                    </div>

                    {showDesktopFilters && (
                      <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        <SearchableSelect
                          value={filterTingkat}
                          onValueChange={setFilterTingkat}
                          options={[
                            { label: 'Semua Tingkat', value: '' },
                            ...(tingkatList?.map((t) => ({ label: `Tingkat ${t}`, value: String(t) })) || [])
                          ]}
                          placeholder="Semua Tingkat"
                          searchPlaceholder="Cari Tingkat..."
                          className="w-full"
                          triggerClassName="h-9 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                        />
                        <SearchableSelect
                          value={filterStatus}
                          onValueChange={handleStatusChange}
                          options={[
                            { label: 'Semua Status', value: '' },
                            { label: 'Aktif', value: 'AKTIF' },
                            { label: 'Tidak Aktif', value: 'TIDAK_AKTIF' },
                            { label: 'Mutasi', value: 'MUTASI' },
                            { label: 'Keluar', value: 'KELUAR' },
                            { label: 'Lulus', value: 'LULUS' }
                          ]}
                          placeholder="Semua Status"
                          searchPlaceholder="Cari Status..."
                          className="w-full"
                          triggerClassName="h-9 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                        />
                        <SearchableSelect
                          value={filterGender}
                          onValueChange={setFilterGender}
                          options={[
                            { label: 'Semua Gender', value: '' },
                            { label: 'Laki-laki', value: 'L' },
                            { label: 'Perempuan', value: 'P' }
                          ]}
                          placeholder="Semua Gender"
                          searchPlaceholder="Cari Gender..."
                          className="w-full"
                          triggerClassName="h-9 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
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
                          className="w-full"
                          triggerClassName="h-9 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                        />
                      </div>
                    )}
                  </div>

                  {/* Row 2: Secondary Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-gray-100 dark:border-gray-800">
                    {canManage && onAdd && !hideAdd && (
                        <Button 
                          onClick={onAdd}
                          variant="toolbarPrimary"
                          size="toolbar"
                        >
                          <Plus className="w-4 h-4 mr-1.5" />
                          Tambah Siswa
                        </Button>
                    )}

                    {canManage && onAddPindahan && !hideAdd && (
                        <Button
                          onClick={onAddPindahan}
                          variant="toolbarOutline"
                          size="toolbar"
                          className="border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 bg-amber-50/70 hover:bg-amber-100 dark:bg-amber-950/30"
                          title="Tambah Siswa Pindahan / Mutasi Masuk"
                        >
                          <Plus className="w-4 h-4 mr-1.5" />
                          Siswa Pindahan
                        </Button>
                    )}
        
                    {canManage && onImport && !hideImport && (
                        <Button
                          variant="toolbarOutline"
                          size="toolbar"
                          onClick={onImport}
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                          Import
                        </Button>
                    )}

                    {!hideExport && (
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
                    )}

                    <Button
                      variant="toolbarOutline"
                      size="toolbar"
                      onClick={() => setIsDaftarHadirOpen(true)}
                      className="rounded-xl border-sky-200 hover:bg-sky-50 dark:border-sky-900/40 dark:hover:bg-sky-950/20 text-sky-700 dark:text-sky-400 font-bold"
                      title="Cetak & Export Excel Daftar Hadir Siswa per Kelas"
                    >
                      <Printer className="w-3.5 h-3.5 mr-1.5 text-sky-600" />
                      Daftar Hadir
                    </Button>

                    <Button
                      variant="toolbarOutline"
                      size="toolbar"
                      onClick={() => setIsRegistrasiSiswaOpen(true)}
                      className="rounded-xl border-emerald-200 hover:bg-emerald-50 dark:border-emerald-900/40 dark:hover:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400 font-bold"
                    >
                      <UserCheck className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                      Cek Siswa Akademik
                    </Button>
        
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
                        size="toolbarIcon"
                        onClick={() => refetch()}
                        aria-label="Refresh Data"
                        className="rounded-xl"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                      </Button>
        
                    {canManage && (
                        <Button
                          variant="toolbarOutline"
                          size="toolbar"
                          onClick={handleDeleteAll}
                          aria-label="Hapus Seluruh Data Siswa"
                          className="border-red-200 hover:bg-red-50 text-red-600 hover:text-red-700 dark:border-red-900/30 dark:hover:bg-red-900/10 dark:text-red-400 rounded-xl"
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                          Hapus Semua
                        </Button>
                    )}

                    {/* Bulk actions — tampil hanya saat ada siswa dipilih */}
                    {selectedIds.size > 0 && canManage && !readOnly && (
                      <>
                        <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-1" />
                        <Button
                          variant="toolbarDanger"
                          size="toolbar"
                          onClick={async () => {
                            const ok = await confirm({
                              title: 'Hapus Siswa Terpilih',
                              description: `Anda yakin ingin menghapus ${selectedIds.size} siswa terpilih?`,
                              confirmText: 'Hapus',
                              cancelText: 'Batal',
                              style: 'danger',
                              withProgress: true,
                              progressLabel: `Menghapus ${selectedIds.size} siswa...`,
                            });
                            if (ok) await handleBulkDelete();
                          }}
                        >
                          <Trash2 className="w-4 h-4 mr-2" />
                          Hapus ({selectedIds.size})
                        </Button>
                        <Button
                          variant="toolbarOutline"
                          size="toolbar"
                          onClick={() => {
                            setSelectedBulkClassId('');
                            setIsBulkClassModalOpen(true);
                          }}
                          className="text-blue-600 dark:text-blue-400 border-blue-100 dark:border-blue-900/30 bg-blue-50/30 rounded-xl"
                        >
                          <Users className="w-4 h-4 mr-2" />
                          Pindah Kelas ({selectedIds.size})
                        </Button>
                        <Button
                          variant="toolbarOutline"
                          size="toolbar"
                          onClick={() => {
                            setMutationDate(new Date().toISOString().split('T')[0]);
                            setMutationReason('');
                            setMutationStatus('PINDAH');
                            setIsMutationModalOpen(true);
                          }}
                          className="text-orange-600 dark:text-orange-400 border-orange-100 dark:border-orange-900/30 bg-orange-50/30 rounded-xl"
                        >
                          <LogOut className="w-4 h-4 mr-2" />
                          Mutasi ({selectedIds.size})
                        </Button>
                        <Button
                          variant="toolbarOutline"
                          size="toolbar"
                          onClick={() => {
                            setMutationDate(new Date().toISOString().split('T')[0]);
                            setIsGraduationModalOpen(true);
                          }}
                          className="text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/30 bg-emerald-50/30 rounded-xl"
                        >
                          <GraduationCap className="w-4 h-4 mr-2" />
                          Luluskan ({selectedIds.size})
                        </Button>
                      </>
                    )}

                    {/* Tombol Atur Kolom Tabel (Tersimpan di Browser) */}
                    <div className="relative ml-auto">
                      <Button
                        type="button"
                        variant="toolbarOutline"
                        size="toolbar"
                        onClick={() => setIsColumnMenuOpen((v) => !v)}
                        className={`rounded-xl ${
                          isColumnMenuOpen
                            ? 'border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                            : ''
                        }`}
                      >
                        <Columns3 className="w-3.5 h-3.5 mr-1.5" />
                        <span>Kolom ({activeOptionalColumnCount}/{OPTIONAL_SISWA_COLUMN_DEFS.length})</span>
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
                              {OPTIONAL_SISWA_COLUMN_DEFS?.map((col) => (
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
                              Nama Siswa &amp; Aksi (Login As) selalu tampil dan menempel di layar.
                            </p>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              }
              toolbarRight={null}
              />
            </Suspense>
          </div>
        )}
      </div>

      <Modal
        isOpen={bulkErrorModalOpen}
        onClose={() => { setBulkErrorModalOpen(false); setBulkErrorDetails([]); }}
        title="Ringkasan Kesalahan Hapus"
        description="Beberapa data tidak dapat dihapus karena pembatasan sistem."
      >
        <div className="space-y-6">
          <div className="bg-slate-50/50 dark:bg-slate-900/50 rounded-xl border border-slate-100 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="w-10 h-10 bg-rose-100 dark:bg-rose-900/30 rounded-xl flex items-center justify-center text-rose-600 dark:text-rose-400 shadow-sm">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-widest">Detail Kegagalan</h3>
                <p className="text-[10px] text-slate-600 dark:text-slate-500 font-bold uppercase tracking-tighter">{bulkErrorDetails.length} Item Bermasalah</p>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-950 max-h-64 overflow-y-auto">
              {bulkErrorDetails.map((e) => (
                <div key={e.id} className="p-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800 flex flex-col gap-1 hover:bg-slate-50/50 dark:hover:bg-slate-900/50 transition-colors">
                  <span className="text-[11px] font-black text-slate-900 dark:text-slate-100 uppercase tracking-tight">{e.name}</span>
                  <span className="text-[10px] font-medium text-rose-600 dark:text-rose-400 italic leading-tight">{e.message}</span>
                </div>
              ))}
            </div>
          </div>

          <ModalFooter className="pt-6 border-t border-slate-100 dark:border-slate-800">
            <Button variant="toolbarOutline" size="toolbar" onClick={() => setBulkErrorModalOpen(false)}>
              <X className="w-3.5 h-3.5 mr-2" />
              Tutup Ringkasan
            </Button>
          </ModalFooter>
        </div>
      </Modal>

      <Modal
        isOpen={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="Edit Kredensial Siswa"
        description={`Kelola email akses login dan reset password untuk siswa ${selectedSiswaForReset?.nama_siswa || ''}`}
      >
        <form onSubmit={handleResetPassword} className="space-y-6">
          <div className="bg-slate-50/50 dark:bg-slate-900/50 rounded-xl border border-slate-100 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="w-10 h-10 bg-sky-100 dark:bg-sky-900/30 rounded-xl flex items-center justify-center text-sky-600 dark:text-sky-400 shadow-sm">
                <KeyRound size={20} />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-widest">Kredensial Akun</h3>
                <p className="text-[10px] text-slate-600 dark:text-slate-500 font-bold uppercase tracking-tighter">Email: {selectedSiswaForReset?.User?.email || '-'}</p>
              </div>
            </div>

            <div className="space-y-4">
              <Input
                label="Email Pengguna (Akses Log In)"
                type="email"
                required
                value={emailForReset}
                onChange={(e) => setEmailForReset(e.target.value)}
                placeholder="nama@sekolah.sch.id"
                disabled={resettingPassword}
              />
              <Input
                label="Password Baru (Kosongkan jika tidak diubah)"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                disabled={resettingPassword}
              />
              <Input
                label="Konfirmasi Password Baru"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Masukkan ulang password baru"
                disabled={resettingPassword}
              />
            </div>
          </div>

          <ModalFooter className="pt-6 border-t border-slate-100 dark:border-slate-800">
            <Button
              variant="toolbarOutline"
              size="toolbar"
              type="button"
              onClick={() => setResetModalOpen(false)}
              disabled={resettingPassword}
            >
              <X className="w-3.5 h-3.5 mr-2" />
              Batal
            </Button>
            <Button
              variant="toolbarPrimary"
              size="toolbar"
              type="submit"
              disabled={resettingPassword}
            >
              {resettingPassword ? (
                <div className="flex items-center">
                  <Loader size="sm" className="mr-2 text-white" />
                  Mereset...
                </div>
              ) : (
                <div className="flex items-center">
                  <KeyRound className="w-3.5 h-3.5 mr-2" />
                  Reset Password
                </div>
              )}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      {/* Mutation Modal */}
      <Modal 
        isOpen={isMutationModalOpen} 
        onClose={() => setIsMutationModalOpen(false)} 
        title={
          <div className="flex items-center gap-3">
            <div className="p-3 bg-orange-50 dark:bg-orange-900/30 rounded-xl text-orange-600">
              <LogOut size={24} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight">Proses Mutasi Siswa</h2>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Update Student Academic Status</p>
            </div>
          </div>
        }
        size="lg"
      >
        <div className="space-y-6">
          <div className="bg-orange-50/50 dark:bg-orange-950/20 p-4 rounded-xl border border-orange-100 dark:border-orange-900/30 flex items-center gap-3">
            <div className="h-10 w-10 bg-white dark:bg-slate-900 rounded-xl flex items-center justify-center text-orange-600 shadow-sm font-black text-lg">
              {selectedIds.size}
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">Siswa Terpilih</p>
              <p className="text-[10px] text-slate-500 leading-relaxed uppercase tracking-widest font-black">Siap untuk diproses perubahan statusnya</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Jenis Mutasi / Keluar</Label>
              <SearchableSelect 
                triggerClassName="h-10 rounded-xl" 
                value={mutationStatus} 
                onValueChange={setMutationStatus} 
                options={[
                  { label: 'Non-Aktif Sementara (Menunggu Berkas)', value: 'TIDAK_AKTIF' },
                  { label: 'Pindah Sekolah', value: 'PINDAH' }, 
                  { label: 'Undur Diri (Keluar)', value: 'KELUAR' }, 
                  { label: 'Dikeluarkan (DO)', value: 'DO' }, 
                  { label: 'Meninggal Dunia', value: 'MENINGGAL' }
                ]} 
              />
            </div>
            <div className="space-y-2">
              <Label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Tanggal Efektif</Label>
              <Input type="date" value={mutationDate} onChange={e => setMutationDate(e.target.value)} className="h-10 rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800" />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Alasan / Keterangan <span className="text-red-500">*</span></Label>
            <Textarea 
              placeholder="Berikan alasan detail mutasi atau nomor surat pindah..." 
              value={mutationReason} 
              onChange={e => setMutationReason(e.target.value)} 
              rows={3} 
              className="text-xs rounded-xl border-slate-200 dark:border-slate-800 focus:ring-orange-500" 
            />
          </div>

          <ModalFooter className="pt-6 border-t border-slate-100 dark:border-slate-800">
            <Button variant="ghost" onClick={() => setIsMutationModalOpen(false)} className="rounded-xl font-bold uppercase tracking-widest text-[10px]">Batal</Button>
            <Button 
              variant="danger" 
              onClick={() => handleExecuteBulk('MUTATION')} 
              disabled={executing || !mutationReason}
              className="rounded-xl px-10 shadow-lg shadow-red-100 dark:shadow-none"
            >
              {executing ? <RefreshCw className="animate-spin mr-2" size={16} /> : <LogOut className="mr-2" size={16} />}
              Konfirmasi Mutasi
            </Button>
          </ModalFooter>
        </div>
      </Modal>

      {/* Modal Catatan Administrasi & Nonaktifkan Sementara */}
      <Modal
        isOpen={catatanModalOpen}
        onClose={() => !savingCatatan && setCatatanModalOpen(false)}
        title="Catatan Administrasi & Status Siswa"
        size="md"
      >
        <div className="space-y-4">
          {catatanTargetSiswa && (
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  {catatanTargetSiswa.nama_siswa}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  NIS: {catatanTargetSiswa.nis || '-'} • Kelas: {catatanTargetSiswa.Kelas?.nama_kelas || '-'}
                </p>
              </div>
              {getStatusBadge(catatanTargetSiswa.status)}
            </div>
          )}

          <div className="space-y-2">
            <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Catatan / Penanda Administrasi
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Sudah tidak di sekolah, surat belum dieksekusi',
                'Menunggu surat pindah dari orang tua',
                'Menunggu eksekusi administrasi TU',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCatatanInput(preset)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-amber-100 text-slate-700 hover:text-amber-900 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-amber-950/60 transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
                >
                  + {preset}
                </button>
              ))}
            </div>
            <Textarea
              value={catatanInput}
              onChange={(e) => setCatatanInput(e.target.value)}
              placeholder="Tulis catatan penanda siswa (mis. sudah tidak masuk, berkas mutasi belum diproses)..."
              rows={3}
              className="text-xs rounded-xl border-slate-200 dark:border-slate-800"
            />
          </div>

          {catatanTargetSiswa?.status === 'AKTIF' && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 cursor-pointer">
              <Checkbox
                checked={catatanDeactivate}
                onChange={(e: any) => setCatatanDeactivate(Boolean(e?.target ? e.target.checked : e))}
              />
              <div className="text-xs">
                <span className="font-bold text-slate-800 dark:text-slate-100 block">
                  Nonaktifkan Siswa Sekarang (TIDAK_AKTIF)
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Siswa dinonaktifkan sementara dari presensi harian sambil menunggu surat persuratan selesai.
                </span>
              </div>
            </label>
          )}

          <ModalFooter className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCatatanModalOpen(false)}
              disabled={savingCatatan}
            >
              Batal
            </Button>
            <Button
              type="button"
              disabled={savingCatatan}
              onClick={async () => {
                if (!catatanTargetSiswa) return;
                try {
                  setSavingCatatan(true);
                  const cleanCatatan = catatanInput.trim() || null;
                  const payload: Record<string, unknown> = { catatan: cleanCatatan };
                  if (catatanTargetSiswa.status === 'AKTIF' && catatanDeactivate) {
                    payload.status = 'TIDAK_AKTIF';
                  }
                  const res = await updateSiswa(catatanTargetSiswa.id, payload);
                  if (res.success) {
                    toast.success(
                      payload.status === 'TIDAK_AKTIF'
                        ? `${catatanTargetSiswa.nama_siswa} dinonaktifkan & catatan disimpan`
                        : `Catatan ${catatanTargetSiswa.nama_siswa} disimpan`
                    );
                    setCatatanModalOpen(false);
                    invalidateSiswaCache();
                    refetch();
                    onRefresh?.();
                  } else {
                    toast.error(res.message || 'Gagal menyimpan catatan');
                  }
                } catch (err: any) {
                  toast.error(err?.message || 'Gagal menyimpan catatan');
                } finally {
                  setSavingCatatan(false);
                }
              }}
              className="bg-amber-600 hover:bg-amber-500 text-white"
            >
              {savingCatatan ? 'Menyimpan...' : 'Simpan Catatan'}
            </Button>
          </ModalFooter>
        </div>
      </Modal>

      {/* dialog analitik data kualitas nis & nisn */}
      <Modal
        isOpen={showAnalysisModal}
        onClose={() => !isAnalysing && setShowAnalysisModal(false)}
        title={
          <div className="flex items-center gap-3">
            <div className="p-3 bg-indigo-55 dark:bg-indigo-950/40 rounded-2xl text-indigo-600 dark:text-indigo-400">
              <Sparkles size={24} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">Analitik Validitas Data</h2>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Integritas & Kualitas Data NIS / NISN</p>
            </div>
          </div>
        }
        size="lg"
      >
        <div className="space-y-6">
          {isAnalysing ? (
            /* tampilan loading progress bar */
            <div className="py-12 flex flex-col items-center justify-center space-y-6">
              <div className="relative flex items-center justify-center">
                <div className="h-16 w-16 rounded-full border-4 border-indigo-100 border-t-indigo-600 animate-spin" />
                <AlertTriangle className="absolute text-indigo-600 animate-pulse" size={24} />
              </div>
              <div className="text-center space-y-2 max-w-sm">
                <p className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-wide">Sedang Memeriksa Database...</p>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tight leading-relaxed animate-pulse">{analysisStepText}</p>
              </div>
              
              {/* Progress Bar Linear */}
              <div className="w-full max-w-md bg-slate-100 dark:bg-slate-800 rounded-full h-3 overflow-hidden shadow-inner relative">
                <div 
                  className="bg-gradient-to-r from-indigo-500 via-purple-500 to-indigo-600 h-full rounded-full transition-all duration-300 ease-out"
                  style={{ width: `${analysisProgress}%` }}
                />
              </div>
              <span className="text-xs font-black text-indigo-600 dark:text-indigo-400">{analysisProgress}% Selesai</span>
            </div>
          ) : (
            /* dashboard laporan analitik */
            <div className="space-y-6 animate-in fade-in zoom-in-95 duration-200">
              
              {/* Grid 4 Statistik Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <button 
                  onClick={() => setActiveAnalysisTab('missingNis')}
                  className={`p-3.5 rounded-2xl border text-left transition-all duration-200 ${
                    activeAnalysisTab === 'missingNis'
                      ? 'border-red-200 bg-red-50/40 dark:border-red-950/40 dark:bg-red-950/20 shadow-sm'
                      : 'border-slate-100 bg-slate-50/20 dark:border-slate-800/40 dark:bg-transparent hover:bg-slate-50/50'
                  }`}
                >
                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest block">NIS Kosong</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className={`text-2xl font-black ${analysisResults.missingNis.length > 0 ? 'text-red-650 dark:text-red-400' : 'text-slate-650'}`}>
                      {analysisResults.missingNis.length}
                    </span>
                    {analysisResults.missingNis.length > 0 && <span className="text-[10px] font-black text-red-500 uppercase tracking-tight">Siswa</span>}
                  </div>
                </button>

                <button 
                  onClick={() => setActiveAnalysisTab('missingNisn')}
                  className={`p-3.5 rounded-2xl border text-left transition-all duration-200 ${
                    activeAnalysisTab === 'missingNisn'
                      ? 'border-amber-200 bg-amber-50/40 dark:border-amber-950/40 dark:bg-amber-950/20 shadow-sm'
                      : 'border-slate-100 bg-slate-50/20 dark:border-slate-800/40 dark:bg-transparent hover:bg-slate-50/50'
                  }`}
                >
                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest block">NISN Invalid</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className={`text-2xl font-black ${analysisResults.missingNisn.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-650'}`}>
                      {analysisResults.missingNisn.length}
                    </span>
                    {analysisResults.missingNisn.length > 0 && <span className="text-[10px] font-black text-amber-500 uppercase tracking-tight">Siswa</span>}
                  </div>
                </button>

                <button 
                  onClick={() => setActiveAnalysisTab('duplicateNis')}
                  className={`p-3.5 rounded-2xl border text-left transition-all duration-200 ${
                    activeAnalysisTab === 'duplicateNis'
                      ? 'border-rose-200 bg-rose-50/40 dark:border-rose-950/40 dark:bg-rose-950/20 shadow-sm'
                      : 'border-slate-100 bg-slate-50/20 dark:border-slate-800/40 dark:bg-transparent hover:bg-slate-50/50'
                  }`}
                >
                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest block">NIS Ganda</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className={`text-2xl font-black ${analysisResults.duplicateNis.length > 0 ? 'text-rose-650 dark:text-rose-400' : 'text-slate-650'}`}>
                      {analysisResults.duplicateNis.length}
                    </span>
                    {analysisResults.duplicateNis.length > 0 && <span className="text-[10px] font-black text-rose-500 uppercase tracking-tight">Grup</span>}
                  </div>
                </button>

                <button 
                  onClick={() => setActiveAnalysisTab('duplicateNisn')}
                  className={`p-3.5 rounded-2xl border text-left transition-all duration-200 ${
                    activeAnalysisTab === 'duplicateNisn'
                      ? 'border-rose-200 bg-rose-50/40 dark:border-rose-950/40 dark:bg-rose-950/20 shadow-sm'
                      : 'border-slate-100 bg-slate-50/20 dark:border-slate-800/40 dark:bg-transparent hover:bg-slate-50/50'
                  }`}
                >
                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest block">NISN Ganda</span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className={`text-2xl font-black ${analysisResults.duplicateNisn.length > 0 ? 'text-rose-650 dark:text-rose-400' : 'text-slate-650'}`}>
                      {analysisResults.duplicateNisn.length}
                    </span>
                    {analysisResults.duplicateNisn.length > 0 && <span className="text-[10px] font-black text-rose-500 uppercase tracking-tight">Grup</span>}
                  </div>
                </button>
              </div>

              {/* Laporan Detail Berdasarkan Tab Terpilih */}
              <div className="bg-slate-50/50 dark:bg-slate-900/10 rounded-2xl border border-slate-100 dark:border-slate-800 p-4 space-y-4">
                
                {/* 1. Detail Tab: NIS Kosong */}
                {activeAnalysisTab === 'missingNis' && (
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <div>
                        <h3 className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-wide">Daftar Siswa Tanpa NIS</h3>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tight">Siswa yang tidak memiliki nomor induk sekolah atau masih menggunakan NIS sementara (1111xxxxxx)</p>
                      </div>
                      <span className="px-2 py-1 text-[9px] font-bold bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 uppercase tracking-widest">
                        {analysisResults.missingNis.length} Siswa
                      </span>
                    </div>

                    {analysisResults.missingNis.length === 0 ? (
                      <div className="py-8 flex flex-col items-center text-center space-y-2">
                        <CheckCircle2 size={36} className="text-emerald-500" />
                        <p className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-tight">Kualitas Data Sempurna!</p>
                        <p className="text-[9px] text-slate-400 uppercase tracking-tight font-bold">Semua siswa aktif sudah memiliki NIS.</p>
                      </div>
                    ) : isMobile ? (
                      <div className="max-h-[260px] overflow-y-auto space-y-2 scrollbar-thin">
                        {analysisResults.missingNis.map(siswa => (
                          <div key={siswa.id} className="p-3 bg-white dark:bg-slate-950 rounded-xl border border-slate-100/80 dark:border-slate-800 flex items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-xs text-slate-800 dark:text-slate-200 block">{siswa.nama_siswa}</span>
                              <span className="text-[9px] text-slate-400 font-semibold uppercase">{siswa.Kelas?.nama_kelas || '-'}</span>
                              <p className="text-[10px] text-rose-500 font-black mt-0.5">
                                {siswa.nis ? (siswa.nis.startsWith('1111') ? 'NIS SEMENTARA (1111)' : `"${siswa.nis}"`) : 'KOSONG'}
                              </p>
                            </div>
                            <Button 
                              variant="ghost" 
                              size="xs" 
                              className="h-7 px-2 text-[10px] font-bold rounded-lg text-indigo-600 dark:text-indigo-400 shrink-0"
                              onClick={() => {
                                setShowAnalysisModal(false);
                                if (onEdit) onEdit(siswa);
                              }}
                            >
                              <Edit size={11} className="mr-1" /> Edit
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="max-h-[260px] overflow-y-auto border border-slate-100/60 dark:border-slate-800/80 rounded-xl bg-white dark:bg-slate-950 scrollbar-thin">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-50 dark:bg-slate-900 text-[9px] font-black text-slate-450 uppercase tracking-widest border-b border-slate-100 dark:border-slate-800">
                            <tr>
                              <th className="px-4 py-2.5">Nama Siswa</th>
                              <th className="px-4 py-2.5">Kelas</th>
                              <th className="px-4 py-2.5">Nilai Saat Ini</th>
                              <th className="px-4 py-2.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100/60 dark:divide-slate-800/50">
                            {analysisResults.missingNis.map(siswa => (
                              <tr key={siswa.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-900/30">
                                <td className="px-4 py-3 font-bold text-slate-800 dark:text-slate-200">{siswa.nama_siswa}</td>
                                <td className="px-4 py-3 text-slate-500 font-semibold">{siswa.Kelas?.nama_kelas || '-'}</td>
                                <td className="px-4 py-3 text-red-500 dark:text-red-400 font-black tracking-wider">
                                  {siswa.nis ? (siswa.nis.startsWith('1111') ? 'NIS SEMENTARA (1111)' : `"${siswa.nis}"`) : 'KOSONG'}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <Button 
                                    variant="ghost" 
                                    size="xs" 
                                    className="h-7 text-[10px] font-bold rounded-lg text-indigo-600 dark:text-indigo-400"
                                    onClick={() => {
                                      setShowAnalysisModal(false);
                                      if (onEdit) onEdit(siswa);
                                    }}
                                  >
                                    <Edit size={11} className="mr-1" /> Edit
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. Detail Tab: NISN Kosong / Invalid */}
                {activeAnalysisTab === 'missingNisn' && (
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <div>
                        <h3 className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-wide">Daftar NISN Tidak Valid / Kosong</h3>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tight">NISN harus berupa angka dan tepat 10-digit (dan bukan berawalan 9999xxxxxx)</p>
                      </div>
                      <span className="px-2 py-1 text-[9px] font-bold bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 uppercase tracking-widest">
                        {analysisResults.missingNisn.length} Siswa
                      </span>
                    </div>

                    {analysisResults.missingNisn.length === 0 ? (
                      <div className="py-8 flex flex-col items-center text-center space-y-2">
                        <CheckCircle2 size={36} className="text-emerald-500" />
                        <p className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-tight">Format NISN Bersih!</p>
                        <p className="text-[9px] text-slate-400 uppercase tracking-tight font-bold">Semua siswa aktif sudah memiliki NISN 10-digit valid.</p>
                      </div>
                    ) : isMobile ? (
                      <div className="max-h-[260px] overflow-y-auto space-y-2 scrollbar-thin">
                        {analysisResults.missingNisn.map(siswa => (
                          <div key={siswa.id} className="p-3 bg-white dark:bg-slate-950 rounded-xl border border-slate-100/80 dark:border-slate-800 flex items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-xs text-slate-800 dark:text-slate-200 block">{siswa.nama_siswa}</span>
                              <span className="text-[9px] text-slate-400 font-semibold uppercase">{siswa.Kelas?.nama_kelas || '-'}</span>
                              <p className="text-[10px] text-rose-500 font-black mt-0.5">
                                {siswa.nisn ? (siswa.nisn.startsWith('9999') ? 'NISN SEMENTARA (9999)' : `"${siswa.nisn}" (Bukan 10 Digit)`) : 'KOSONG'}
                              </p>
                            </div>
                            <Button 
                              variant="ghost" 
                              size="xs" 
                              className="h-7 px-2 text-[10px] font-bold rounded-lg text-indigo-600 dark:text-indigo-400 shrink-0"
                              onClick={() => {
                                setShowAnalysisModal(false);
                                if (onEdit) onEdit(siswa);
                              }}
                            >
                              <Edit size={11} className="mr-1" /> Edit
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="max-h-[260px] overflow-y-auto border border-slate-100/60 dark:border-slate-800/80 rounded-xl bg-white dark:bg-slate-950 scrollbar-thin">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-50 dark:bg-slate-900 text-[9px] font-black text-slate-450 uppercase tracking-widest border-b border-slate-100 dark:border-slate-800">
                            <tr>
                              <th className="px-4 py-2.5">Nama Siswa</th>
                              <th className="px-4 py-2.5">Kelas</th>
                              <th className="px-4 py-2.5">Nilai Saat Ini</th>
                              <th className="px-4 py-2.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100/60 dark:divide-slate-800/50">
                            {analysisResults.missingNisn.map(siswa => (
                              <tr key={siswa.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-900/30">
                                <td className="px-4 py-3 font-bold text-slate-800 dark:text-slate-200">{siswa.nama_siswa}</td>
                                <td className="px-4 py-3 text-slate-500 font-semibold">{siswa.Kelas?.nama_kelas || '-'}</td>
                                <td className="px-4 py-3 text-red-500 dark:text-red-400 font-black tracking-wider">
                                  {siswa.nisn ? (siswa.nisn.startsWith('9999') ? 'NISN SEMENTARA (9999)' : `"${siswa.nisn}" (Bukan 10 Digit)`) : 'KOSONG'}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <Button 
                                    variant="ghost" 
                                    size="xs" 
                                    className="h-7 text-[10px] font-bold rounded-lg text-indigo-600 dark:text-indigo-400"
                                    onClick={() => {
                                      setShowAnalysisModal(false);
                                      if (onEdit) onEdit(siswa);
                                    }}
                                  >
                                    <Edit size={11} className="mr-1" /> Edit
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. Detail Tab: NIS Ganda */}
                {activeAnalysisTab === 'duplicateNis' && (
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <div>
                        <h3 className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-wide">Duplikasi NIS Terdeteksi</h3>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tight">Satu nomor induk sekolah tidak boleh dimiliki beberapa siswa</p>
                      </div>
                      <span className="px-2 py-1 text-[9px] font-bold bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 uppercase tracking-widest">
                        {analysisResults.duplicateNis.length} Grup Duplikat
                      </span>
                    </div>

                    {analysisResults.duplicateNis.length === 0 ? (
                      <div className="py-8 flex flex-col items-center text-center space-y-2">
                        <CheckCircle2 size={36} className="text-emerald-500" />
                        <p className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-tight">Tidak Ada NIS Ganda!</p>
                        <p className="text-[9px] text-slate-400 uppercase tracking-tight font-bold">Semua nomor induk sekolah terdistribusi unik.</p>
                      </div>
                    ) : (
                      <div className="max-h-[260px] overflow-y-auto space-y-3 scrollbar-thin">
                        {analysisResults.duplicateNis.map((group, index) => (
                          <div key={index} className="p-3 bg-white dark:bg-slate-950 rounded-xl border border-rose-100 dark:border-rose-950/40 space-y-2">
                            <span className="text-[10px] font-black text-rose-500 uppercase tracking-widest bg-rose-50 dark:bg-rose-950/20 px-2 py-0.5 rounded-md">
                              NIS Duplikat: {group.nis}
                            </span>
                            <div className="divide-y divide-slate-100/60 dark:divide-slate-800/40">
                              {group.students.map(siswa => (
                                <div key={siswa.id} className="py-2 flex justify-between items-center text-xs">
                                  <div>
                                    <span className="font-bold text-slate-850 dark:text-slate-200 block">{siswa.nama_siswa}</span>
                                    <span className="text-[9px] font-semibold text-slate-400 uppercase">{siswa.Kelas?.nama_kelas || '-'}</span>
                                  </div>
                                  <Button 
                                    variant="ghost" 
                                    size="xs" 
                                    className="h-6 text-[9px] font-bold rounded-lg text-indigo-650 dark:text-indigo-400"
                                    onClick={() => {
                                      setShowAnalysisModal(false);
                                      if (onEdit) onEdit(siswa);
                                    }}
                                  >
                                    Edit
                                  </Button>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 4. Detail Tab: NISN Ganda */}
                {activeAnalysisTab === 'duplicateNisn' && (
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <div>
                        <h3 className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-wide">Duplikasi NISN Nasional Terdeteksi</h3>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tight">Satu NISN unik nasional tidak boleh tertukar atau diduplikasi</p>
                      </div>
                      <span className="px-2 py-1 text-[9px] font-bold bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 uppercase tracking-widest">
                        {analysisResults.duplicateNisn.length} Grup Duplikat
                      </span>
                    </div>

                    {analysisResults.duplicateNisn.length === 0 ? (
                      <div className="py-8 flex flex-col items-center text-center space-y-2">
                        <CheckCircle2 size={36} className="text-emerald-500" />
                        <p className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-tight">Tidak Ada NISN Ganda!</p>
                        <p className="text-[9px] text-slate-400 uppercase tracking-tight font-bold">Integritas data NISN nasional bersih 100%.</p>
                      </div>
                    ) : (
                      <div className="max-h-[260px] overflow-y-auto space-y-3 scrollbar-thin">
                        {analysisResults.duplicateNisn.map((group, index) => (
                          <div key={index} className="p-3 bg-white dark:bg-slate-950 rounded-xl border border-rose-100 dark:border-rose-950/40 space-y-2">
                            <span className="text-[10px] font-black text-rose-500 uppercase tracking-widest bg-rose-50 dark:bg-rose-950/20 px-2 py-0.5 rounded-md">
                              NISN Duplikat: {group.nisn}
                            </span>
                            <div className="divide-y divide-slate-100/60 dark:divide-slate-800/40">
                              {group.students.map(siswa => (
                                <div key={siswa.id} className="py-2 flex justify-between items-center text-xs">
                                  <div>
                                    <span className="font-bold text-slate-850 dark:text-slate-200 block">{siswa.nama_siswa}</span>
                                    <span className="text-[9px] font-semibold text-slate-400 uppercase">{siswa.Kelas?.nama_kelas || '-'}</span>
                                  </div>
                                  <Button 
                                    variant="ghost" 
                                    size="xs" 
                                    className="h-6 text-[9px] font-bold rounded-lg text-indigo-650 dark:text-indigo-400"
                                    onClick={() => {
                                      setShowAnalysisModal(false);
                                      if (onEdit) onEdit(siswa);
                                    }}
                                  >
                                    Edit
                                  </Button>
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

              {/* Ringkasan Data yang Diperiksa */}
              <div className="flex justify-between items-center text-[10px] font-black text-slate-400 uppercase tracking-wider px-1">
                <span>Metode Scan: 10-Digit Constraint (NISN)</span>
                <span>Total Data Diperiksa: {analysisResults.totalChecked} Siswa</span>
              </div>

              <ModalFooter className="pt-4 border-t border-slate-100 dark:border-slate-800">
                {analysisResults.missingNis.length > 0 && (
                  <Button
                    onClick={() => {
                      setShowAnalysisModal(false);
                      setIsNisWizardOpen(true);
                    }}
                    className="rounded-xl px-6 bg-indigo-600 hover:bg-indigo-700 text-white font-bold uppercase tracking-widest text-[10px] flex items-center gap-2 shadow-md shadow-indigo-500/20"
                  >
                    <Sparkles size={12} /><span>Generate NIS Massal ({analysisResults.missingNis.length} Siswa)</span>
                  </Button>
                )}
                <Button 
                  onClick={() => setShowAnalysisModal(false)}
                  className="rounded-xl px-8 bg-slate-800 hover:bg-slate-900 text-white font-bold uppercase tracking-widest text-[10px]"
                >
                  Tutup Laporan
                </Button>
              </ModalFooter>

            </div>
          )}
        </div>
      </Modal>

      {/* Graduation Modal */}
      <Modal 
        isOpen={isGraduationModalOpen} 
        onClose={() => setIsGraduationModalOpen(false)} 
        title={
          <div className="flex items-center gap-3">
            <div className="p-3 bg-emerald-50 dark:bg-emerald-900/30 rounded-xl text-emerald-600">
              <GraduationCap size={24} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight">Proses Kelulusan Massal</h2>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">End of Academic Lifecycle</p>
            </div>
          </div>
        }
        size="md"
      >
        <div className="space-y-6">
          <div className="bg-emerald-50/50 dark:bg-emerald-950/20 p-4 rounded-xl border border-emerald-100 dark:border-emerald-900/30 flex items-center gap-4">
            <div className="h-12 w-12 bg-white dark:bg-slate-900 rounded-xl flex items-center justify-center text-emerald-600 shadow-sm font-black text-xl border-2 border-emerald-100">
              {selectedIds.size}
            </div>
            <div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Siswa akan Diluluskan</p>
              <p className="text-[10px] text-slate-500 leading-relaxed uppercase tracking-widest font-black">Data akan dipindahkan ke arsip alumni</p>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Tanggal Kelulusan (Ijazah/SKL)</Label>
            <Input type="date" value={mutationDate} onChange={e => setMutationDate(e.target.value)} className="h-11 rounded-xl font-bold bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800" />
          </div>

          <Alert className="bg-amber-50/50 border-amber-100 rounded-xl py-3">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <AlertDescription className="text-[10px] font-bold text-amber-700 leading-normal ml-1">
              Tindakan ini permanen. Siswa yang diluluskan tidak dapat lagi melakukan absensi harian dan statusnya akan berubah menjadi TIDAK AKTIF (LULUS).
            </AlertDescription>
          </Alert>

          <ModalFooter className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <Button variant="ghost" onClick={() => setIsGraduationModalOpen(false)} className="rounded-xl font-bold uppercase tracking-widest text-[10px]">Batal</Button>
            <Button 
              onClick={() => handleExecuteBulk('GRADUATION')} 
              disabled={executing}
              className="rounded-xl px-12 bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-100 dark:shadow-none"
            >
              {executing ? <RefreshCw className="animate-spin mr-2" size={16} /> : <CheckSquare className="mr-2" size={16} />}
              Luluskan Sekarang
            </Button>
          </ModalFooter>
        </div>
      </Modal>

      {/* Nis Generate Wizard Modal */}
      <NisGenerateWizard
        isOpen={isNisWizardOpen}
        onClose={() => setIsNisWizardOpen(false)}
        onSuccess={() => {
          invalidateSiswaCache();
          refetch();
        }}
      />

      {/* Express RFID Pairing Modal */}
      <ExpressRfidPairingModal
        isOpen={isRfidPairingOpen}
        defaultMode="SISWA"
        onClose={() => setIsRfidPairingOpen(false)}
        onSuccess={() => {
          invalidateSiswaCache();
          refetch();
        }}
      />

      {/* Express Photo Studio Modal */}
      <ExpressPhotoStudioModal
        isOpen={isPhotoStudioOpen}
        defaultMode="SISWA"
        onClose={() => setIsPhotoStudioOpen(false)}
        onSuccess={() => {
          invalidateSiswaCache();
          refetch();
        }}
      />

      {/* Modal Pindah Kelas Massal */}
      <Modal
        isOpen={isBulkClassModalOpen}
        onClose={() => setIsBulkClassModalOpen(false)}
        title={
          <div className="flex items-center gap-3">
            <div className="p-3 bg-blue-50 dark:bg-blue-900/30 rounded-xl text-blue-600">
              <Users size={24} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight">Pindah Kelas Massal</h2>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Pemindahan Roster Siswa Terpilih</p>
            </div>
          </div>
        }
        size="md"
      >
        <div className="space-y-6">
          <div className="bg-blue-50/50 dark:bg-blue-950/20 p-4 rounded-xl border border-blue-100 dark:border-blue-900/30 flex items-center gap-4">
            <div className="h-12 w-12 bg-white dark:bg-slate-900 rounded-xl flex items-center justify-center text-blue-600 shadow-sm font-black text-xl border-2 border-blue-100">
              {selectedIds.size}
            </div>
            <div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Siswa Terpilih</p>
              <p className="text-[10px] text-slate-500 leading-relaxed uppercase tracking-widest font-black">Akan dipindahkan ke kelas yang ditentukan</p>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Pilih Kelas Tujuan <span className="text-rose-500">*</span></Label>
            <SearchableSelect
              value={selectedBulkClassId}
              onValueChange={setSelectedBulkClassId}
              options={kelasList.map(k => ({
                label: `${k.nama_kelas} (Tingkat ${k.tingkat})`,
                value: k.id
              }))}
              placeholder="Pilih Kelas Tujuan..."
              searchPlaceholder="Cari Kelas..."
              triggerClassName="h-12 rounded-xl font-bold bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
            />
          </div>

          <ModalFooter className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <Button variant="ghost" onClick={() => setIsBulkClassModalOpen(false)} className="rounded-xl font-bold uppercase tracking-widest text-[10px]">Batal</Button>
            <Button
              onClick={handleBulkClassUpdate}
              disabled={bulkClassUpdating || !selectedBulkClassId}
              className="rounded-xl px-10 bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/20"
            >
              {bulkClassUpdating ? <Loader className="mr-2" size={16} /> : <Users className="mr-2" size={16} />}
              Pindahkan Sekarang
            </Button>
          </ModalFooter>
        </div>
      </Modal>

      <ToolsModal
        isOpen={isToolsOpen}
        onClose={() => setIsToolsOpen(false)}
        targetType="siswa"
        onSelectTool={(key: ToolKey) => {
          if (key === 'analysis') handleRunAnalysis();
          else if (key === 'duplicateAudit') setIsDuplicateAuditOpen(true);
          else if (key === 'generateCode') setIsNisWizardOpen(true);
          else if (key === 'rfidPairing') setIsRfidPairingOpen(true);
          else if (key === 'photoStudio') setIsPhotoStudioOpen(true);
          else if (key === 'waNormalize') setIsWaNormalizeOpen(true);
          else if (key === 'bulkPassword') setIsBulkPasswordOpen(true);
          else if (key === 'excelCompare') setIsExcelCompareOpen(true);
        }}
      />

      <SiswaDuplicateAuditModal
        isOpen={isDuplicateAuditOpen}
        onClose={() => setIsDuplicateAuditOpen(false)}
        onOpenEditSiswa={onEdit}
        onDataUpdated={() => {
          invalidateSiswaCache();
          refetch();
        }}
      />

      <ExcelCompareKelasModal
        isOpen={isExcelCompareOpen}
        onClose={() => setIsExcelCompareOpen(false)}
        kelasList={kelasList}
        initialKelasId={filterKelas}
        isKelasDisabled={isKelasDisabled}
        jurusanId={jurusanId}
        tahunPelajaranId={tahunPelajaranId}
        semesterId={semesterId}
        canEdit={canManage && !readOnly}
        onDataUpdated={() => {
          invalidateSiswaCache();
          refetch();
        }}
      />

      <WaNormalizationModal
        isOpen={isWaNormalizeOpen}
        onClose={() => setIsWaNormalizeOpen(false)}
        targetType="siswa"
        onRunNormalization={normalizeSiswaWaPhones}
        onSuccessRefresh={() => {
          invalidateSiswaCache();
          refetch();
        }}
      />

      <SiswaBulkPasswordModal
        isOpen={isBulkPasswordOpen}
        onClose={() => setIsBulkPasswordOpen(false)}
        selectedSiswaIds={Array.from(selectedIds)}
        selectedKelasId={filterKelas}
        kelasOptions={kelasList.map(k => ({ label: `${k.nama_kelas} (Tingkat ${k.tingkat})`, value: k.id }))}
        onSuccess={() => {
          invalidateSiswaCache();
          refetch();
        }}
      />

      {/* ── Modal Token & Link Magic Login Orang Tua ── */}
      <ParentAccessModal
        data={parentAccessModalData}
        onClose={() => setParentAccessModalData(null)}
      />

      {/* ── Modal Cetak & Export Excel Daftar Hadir Siswa (Universal Document Printing) ── */}
      {isDaftarHadirOpen && (
        <Suspense fallback={null}>
          <SiswaDaftarHadirModal
            isOpen={isDaftarHadirOpen}
            onClose={() => setIsDaftarHadirOpen(false)}
            kelasList={kelasList}
            initialKelasId={filterKelas}
            tahunPelajaranId={filterTahunPelajaran || tahunPelajaranId || ''}
            tahunPelajaranLabel={
              tahunPelajaranList.find((tp: any) => tp.id === (filterTahunPelajaran || tahunPelajaranId))?.tahun || ''
            }
            semesterId={semesterId || ''}
            jurusanId={jurusanId || ''}
            statusFilter={filterStatus || 'AKTIF'}
          />
        </Suspense>
      )}

      {/* ── Modal Inline View: Keberadaan Siswa di Siswa Akademik (Universal Role-Ready View) ── */}
      {isRegistrasiSiswaOpen && (
        <Modal
          isOpen={isRegistrasiSiswaOpen}
          onClose={() => {
            setIsRegistrasiSiswaOpen(false);
            invalidateSiswaCache();
            refetch();
          }}
          title={
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl text-emerald-600">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight">
                  Keberadaan Siswa di Siswa Akademik
                </h3>
                <p className="text-[11px] text-slate-500 font-medium">
                  Verifikasi & aktivasi registrasi siswa pada periode akademik tanpa meninggalkan dashboard
                </p>
              </div>
            </div>
          }
          size="full"
        >
          <Suspense fallback={<div className="flex justify-center py-16"><Loader size="lg" /></div>}>
            <RegistrasiSiswaView
              isModal={true}
              tahunPelajaranId={filterTahunPelajaran || tahunPelajaranId || undefined}
              semesterId={semesterId || undefined}
              kelasId={filterKelas || undefined}
              onClose={() => setIsRegistrasiSiswaOpen(false)}
            />
          </Suspense>
        </Modal>
      )}

      {/* ── Modal Colek WhatsApp Unduh APK ── */}
      {waModalConfig.isOpen && (
        <UniversalSendWaModal
          isOpen={waModalConfig.isOpen}
          onClose={() => setWaModalConfig((prev) => ({ ...prev, isOpen: false }))}
          title={waModalConfig.title}
          subtitle={waModalConfig.subtitle}
          defaultMessage={waModalConfig.defaultMessage}
          defaultRecipientType={waModalConfig.defaultRecipientType as any}
          defaultRecipientTarget={waModalConfig.defaultRecipientTarget}
          defaultRecipientLabel={waModalConfig.defaultRecipientLabel}
          onSuccess={(details) => {
            toast.success(`Pesan pengingat berhasil dikirim ke ${details.targetLabel}!`);
          }}
        />
      )}
    </div>
  );
});

export default SiswaList;
