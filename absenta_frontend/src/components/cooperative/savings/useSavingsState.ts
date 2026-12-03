import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../../lib/axiosInstance';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../../store/authStore';
import { useCapabilities } from '../../../hooks/useCapabilities';
import type { Saving, SavingCategory, ConfirmTxData, Transaction } from './types';
import type { Student } from '../../common/SmartStudentPicker';
import {
  printThermalSlip,
  exportTransactions,
  exportSingleSavingPdf,
  exportAllSavingsPdf
} from './savingsExportUtils';
import { useModuleAccess } from '../../../hooks/useModuleAccess';
import { useSocket } from '../../../hooks/useSocket';
import { invalidateSavingsCaches } from '../../../lib/coopQueryKeys';

interface SubscriptionWithFeatures {
  features?: string[];
  logo_url?: string;
  Plan?: {
    features_json?: string;
  };
  plan?: {
    features_json?: string;
  };
}

export const useSavingsState = () => {
  const queryClient = useQueryClient();
  const { user, subscription } = useAuthStore();
  const sub = subscription as SubscriptionWithFeatures | null | undefined;
  const { can, isKoperasiHead, isKoperasiFinance, isAdmin } = useCapabilities();
  const [searchParams, setSearchParams] = useSearchParams();

  const isOperator =
    isAdmin ||
    isKoperasiHead ||
    isKoperasiFinance ||
    can('cooperative.savings.view.list') ||
    can('cooperative.savings.deposit') ||
    can('cooperative.savings.manage');

  const isManageMode = window.location.pathname.endsWith('/manage');
  const isDashboardEmbedded = typeof window !== 'undefined' && window.location.pathname.startsWith('/dashboard');
  const tabParamKey = isDashboardEmbedded ? 'inner_tab' : 'tab';
  const tabParam = searchParams.get(tabParamKey);

  const activeTab: 'manage' | 'programs' | 'personal' = useMemo(() => {
    if (!isOperator) return 'personal';
    if (tabParam === 'personal') return 'personal';
    if (tabParam === 'programs') return 'programs';
    if (tabParam === 'manage' || isManageMode) return 'manage';
    return 'manage';
  }, [isOperator, tabParam, isManageMode]);

  const setActiveTab = useCallback((tab: 'manage' | 'programs' | 'personal') => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tab === 'personal') {
        next.set(tabParamKey, 'personal');
      } else if (tab === 'programs') {
        next.set(tabParamKey, 'programs');
      } else {
        next.delete(tabParamKey);
      }
      return next;
    }, { replace: true });
  }, [setSearchParams, tabParamKey]);

  const isPersonalMode = activeTab === 'personal' || !isOperator;
  const isStudent = isPersonalMode;

  // Gating Logic menggunakan useModuleAccess (Pilar Lisensi Hardening)
  const { isLocked } = useModuleAccess('KOPERASI');
  const [selectedSaving, setSelectedSaving] = useState<Saving | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  // Scanned member states
  const [scannedStudent, setScannedStudent] = useState<Student | null>(null);
  const [scannedMemberSavings, setScannedMemberSavings] = useState<Saving[]>([]);
  const [selectedScannedSavingId, setSelectedScannedSavingId] = useState<string>('');
  const [quickAmount, setQuickAmount] = useState<string>('');
  const [quickDescription, setQuickDescription] = useState<string>('');
  const [quickTxType, setQuickTxType] = useState<'DEPOSIT' | 'WITHDRAWAL'>('DEPOSIT');
  const [memberLoans, setMemberLoans] = useState<any[]>([]);
  const [loadingMemberLoans, setLoadingMemberLoans] = useState<boolean>(false);
  const [accountsExpanded, setAccountsExpanded] = useState(() => {
    return localStorage.getItem('saving_accounts_expanded') === 'true';
  });

  const toggleAccountsExpand = useCallback(() => {
    setAccountsExpanded((prev) => {
      const nextVal = !prev;
      localStorage.setItem('saving_accounts_expanded', String(nextVal));
      return nextVal;
    });
  }, []);

  const scannerInputRef = useRef<HTMLInputElement | null>(null);

  // Confirmation States
  const [showQuickTxConfirm, setShowQuickTxConfirm] = useState(false);
  const [confirmTxData, setConfirmTxData] = useState<ConfirmTxData | null>(null);

  // Export states
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportStartDate, setExportStartDate] = useState(
    new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );
  const [exportEndDate, setExportEndDate] = useState(
    new Date().toISOString().split('T')[0]
  );
  const [exportLoading, setExportLoading] = useState(false);

  // Search & Filter state
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  // Sorting state
  const [sortBy, setSortBy] = useState<string>('member');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Pagination state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const { subscribe, unsubscribe } = useSocket();

  // Realtime Live Sync: Dengarkan event transaksi simpanan via WebSocket (Pilar 4 Hardening: Observability & Resilience)
  useEffect(() => {
    const handleSavingsUpdate = () => {
      invalidateSavingsCaches(queryClient);
    };

    subscribe('coop_saving_update', handleSavingsUpdate);
    return () => {
      unsubscribe('coop_saving_update', handleSavingsUpdate);
    };
  }, [subscribe, unsubscribe, queryClient]);

  // Member Status query
  const memberStatusQuery = useQuery({
    queryKey: ['koperasi-member-status-me', user?.id],
    queryFn: async () => {
      try {
        const res = await api.get('/cooperative/members/me');
        const data = res?.data?.data;
        return (data && data.status === 'ACTIVE' ? 'member' : 'non-member') as 'member' | 'non-member';
      } catch {
        return 'non-member' as const;
      }
    },
    enabled: isPersonalMode && Boolean(user?.id),
    staleTime: 5 * 60 * 1000,
  });

  const memberStatus = !isPersonalMode ? 'member' : (memberStatusQuery.data || (memberStatusQuery.isLoading ? 'loading' : 'non-member'));

  // Savings query (runs immediately for user without blocking on external subscription check)
  const savingsQuery = useQuery({
    queryKey: ['koperasi-savings-list', isPersonalMode, user?.id],
    queryFn: async () => {
      const url = isPersonalMode ? '/cooperative/savings?personal=true' : '/cooperative/savings';
      const response = await api.get(url);
      const raw = Array.isArray(response.data)
        ? response.data
        : (Array.isArray(response.data?.data) ? response.data.data : []);
      return raw as Saving[];
    },
    enabled: Boolean(user?.id),
    staleTime: 2 * 60 * 1000,
  });
  const savings = savingsQuery.data || [];
  const loading = savingsQuery.isLoading || (isPersonalMode && memberStatusQuery.isLoading);
  const fetchSavings = useCallback(async () => {
    await savingsQuery.refetch();
  }, [savingsQuery]);

  // Categories query
  const categoriesQuery = useQuery({
    queryKey: ['koperasi-saving-categories'],
    queryFn: async () => {
      const response = await api.get('/cooperative/saving-categories');
      return (response.data?.success ? response.data.data : (Array.isArray(response.data) ? response.data : [])) as SavingCategory[];
    },
    enabled: Boolean(user?.id),
    staleTime: 5 * 60 * 1000,
  });
  const categories = categoriesQuery.data || [];
  const fetchCategories = useCallback(async () => {
    await categoriesQuery.refetch();
  }, [categoriesQuery]);

  const handleShowTransactions = useCallback(async (saving: Saving) => {
    if (isLocked) return;
    setSelectedSaving(saving);
    try {
      const response = await api.get(`/cooperative/savings/${saving.id}`);
      if (isMountedRef.current) {
        setTransactions(response.data.transactions || []);
      }
    } catch (err) {
      console.error(err);
      if (isMountedRef.current) {
        toast.error('Gagal mengambil riwayat transaksi');
      }
    }
  }, [isLocked]);

  const handlePrintThermalSlip = useCallback(async (txData: {
    id: string;
    amount: number;
    type: 'DEPOSIT' | 'WITHDRAWAL';
    date: string;
    description: string;
    savingType: string;
    memberName: string;
    memberNo: string;
    newBalance: number;
  }) => {
    await printThermalSlip(txData, user?.name || 'Teller');
  }, [user]);

  /** Generate memo otomatis berdasarkan kode kategori simpanan */
  const getAutoMemo = useCallback((saving: Saving | undefined, txType: 'DEPOSIT' | 'WITHDRAWAL'): string => {
    if (!saving) return txType === 'DEPOSIT' ? 'Setoran Tabungan' : 'Penarikan Tabungan';
    const code = (saving.category?.code || saving.type || '').toUpperCase();
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const bulan = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    const tahun = currentYear;

    if (code === 'POKOK') return 'Simpanan Pokok – Iuran Keanggotaan';
    if (code === 'WAJIB') {
      if (txType === 'DEPOSIT') {
        // Cek apakah di bulan berjalan sudah ada setoran DEPOSIT pada rekening ini
        const hasDepositedThisMonth = saving.transactions?.some(t => {
          if (t.type !== 'DEPOSIT') return false;
          const txDate = new Date(t.date);
          return txDate.getMonth() === currentMonth && txDate.getFullYear() === currentYear;
        });

        if (hasDepositedThisMonth) {
          // Jika sudah pernah setor bulan ini, sarankan periode bulan berikutnya (Advance/Di Muka)
          const nextDate = new Date(currentYear, currentMonth + 1, 1);
          const nextMonthStr = nextDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
          return `Iuran Wajib – Pembayaran di Muka (${nextMonthStr})`;
        }
        return `Iuran Wajib – ${bulan}`;
      }
      return `Penarikan Wajib – ${bulan}`;
    }
    if (code === 'SUKARELA') return txType === 'DEPOSIT' ? `Setoran Sukarela – ${bulan}` : `Penarikan Sukarela – ${bulan}`;
    if (code === 'HARIRAYA' || code === 'HARI_RAYA' || code.includes('RAYA')) return txType === 'DEPOSIT' ? `Simpanan Hari Raya – ${tahun}` : `Penarikan Simpanan Hari Raya – ${tahun}`;
    // fallback generic
    return txType === 'DEPOSIT' ? `Setoran ${saving.category?.name || code}` : `Penarikan ${saving.category?.name || code}`;
  }, []);

  /** Filter simpanan yang valid untuk tipe transaksi cepat (DEPOSIT atau WITHDRAWAL) */
  const getVisibleSavingsForTx = useCallback((savingsList: Saving[], txType: 'DEPOSIT' | 'WITHDRAWAL') => {
    return savingsList.filter(s => {
      const code = (s.category?.code || s.type || '').toUpperCase();
      if (code === 'POKOK') {
        // Simpanan Pokok hanya untuk DEPOSIT dan jika saldo saat ini adalah 0
        return txType === 'DEPOSIT' && (parseFloat(s.amount) || 0) === 0;
      }
      if (code === 'WAJIB') {
        // Simpanan Wajib hanya boleh didepositkan
        return txType === 'DEPOSIT';
      }
      return true;
    });
  }, []);

  const handleResetScanner = useCallback(() => {
    setScannedStudent(null);
    setScannedMemberSavings([]);
    setMemberLoans([]);
    setSelectedScannedSavingId('');
    setQuickAmount('');
    setQuickDescription('');
    setTimeout(() => scannerInputRef.current?.focus(), 150);
  }, []);

  const handleSelectStudent = useCallback((student: Student | null | undefined, memberNo?: string) => {
    // If resetting scanner / empty student passed, reset without showing error toast
    if (!student || (!student.id && !memberNo)) {
      handleResetScanner();
      return;
    }

    const effectiveMemberNo = memberNo || student.memberNo || undefined;
    const matchingSavings = savings.filter(s => {
      if (effectiveMemberNo && s.member?.memberNo === effectiveMemberNo) {
        return true;
      }
      if (student.id && s.memberId === student.id) {
        return true;
      }
      return Boolean(student.id && (s.member.siswaId === student.id || s.member.guruId === student.id));
    });

    const displayName = student.nama_siswa || student.nama_guru || student.full_name || 'Anggota';

    if (matchingSavings.length === 0) {
      toast.error(`${displayName} belum terdaftar sebagai anggota koperasi.`);
      setScannedStudent(null);
      setScannedMemberSavings([]);
      setMemberLoans([]);
      setSelectedScannedSavingId('');
      setTimeout(() => scannerInputRef.current?.focus(), 500);
      return;
    }

    toast.success(`Anggota ditemukan: ${displayName}`);
    setScannedStudent(student);
    setScannedMemberSavings(matchingSavings);

    // Fetch active loans for this member (Loket Terpadu)
    const memberId = matchingSavings[0]?.memberId || (matchingSavings[0]?.member as any)?.id;
    if (memberId) {
      setLoadingMemberLoans(true);
      api.get(`/cooperative/loans/manage?memberId=${memberId}`)
        .then((res) => {
          const raw = res.data?.data?.loans || res.data || [];
          setMemberLoans(Array.isArray(raw) ? raw : []);
        })
        .catch((err) => {
          console.warn('Failed to fetch member loans for unified teller:', err);
          setMemberLoans([]);
        })
        .finally(() => {
          setLoadingMemberLoans(false);
        });
    } else {
      setMemberLoans([]);
    }

    const visibleSavings = getVisibleSavingsForTx(matchingSavings, quickTxType);
    const sukarelaSaving = visibleSavings.find(s => s.category?.code === 'SUKARELA' || s.type === 'SUKARELA');
    const defaultSelect = sukarelaSaving || visibleSavings[0];
    setSelectedScannedSavingId(defaultSelect ? defaultSelect.id : '');

    if (defaultSelect && defaultSelect.category?.defaultAmount) {
      setQuickAmount(String(defaultSelect.category.defaultAmount));
    } else {
      setQuickAmount('');
    }

    setQuickDescription(getAutoMemo(defaultSelect, quickTxType));

    setTimeout(() => {
      const amtInput = document.getElementById('quick-amount-input');
      amtInput?.focus();
    }, 150);
  }, [savings, quickTxType, getAutoMemo, getVisibleSavingsForTx]);

  const quickTxMutation = useMutation({
    mutationFn: async (payload: any) => {
      // Idempotency Key Guard: Hindari double-deposit akibat lag tombol/retry
      const idempotencyKey = crypto.randomUUID();
      const response = await api.post('/cooperative/savings/transaction', payload, {
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
      });
      return response.data as { id: string; date: string };
    },
    onSuccess: async (txResult) => {
      if (!confirmTxData) return;
      const selectedAcc = scannedMemberSavings.find(s => s.id === confirmTxData.savingId);
      const prevBal = selectedAcc ? parseFloat(selectedAcc.amount) : 0;
      const newBalance = confirmTxData.type === 'DEPOSIT' ? prevBal + confirmTxData.amount : prevBal - confirmTxData.amount;

      toast.success('Transaksi berhasil diproses!');

      await printThermalSlip({
        id: txResult.id,
        amount: confirmTxData.amount,
        type: confirmTxData.type,
        date: txResult.date,
        description: confirmTxData.description,
        savingType: confirmTxData.savingType,
        memberName: confirmTxData.memberName,
        memberNo: confirmTxData.memberNo,
        newBalance: newBalance
      }, user?.name || 'Teller');

      setQuickAmount('');
      setQuickDescription('');
      setScannedStudent(null);
      setScannedMemberSavings([]);
      setSelectedScannedSavingId('');
      setShowQuickTxConfirm(false);
      setConfirmTxData(null);
      invalidateSavingsCaches(queryClient, confirmTxData?.savingId);
      setTimeout(() => scannerInputRef.current?.focus(), 500);
    },
    onError: (err) => {
      console.error(err);
      const errorLike = err as { response?: { data?: { message?: string } }; message?: string };
      const errMsg = errorLike.response?.data?.message || errorLike.message || 'Gagal memproses transaksi';
      toast.error(errMsg);
      setTimeout(() => scannerInputRef.current?.focus(), 500);
    }
  });

  const processingQuickTx = quickTxMutation.isPending;

  // Unified Payment Mutation (Simpanan & Angsuran Pinjaman)
  const unifiedTxMutation = useMutation({
    mutationFn: async (payload: any) => {
      const idempotencyKey = crypto.randomUUID();
      const res = await api.post('/cooperative/savings/unified-payment', payload, {
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
      });
      return res.data;
    },
    onSuccess: (data) => {
      toast.success('Pembayaran terpadu berhasil diproses!');
      invalidateSavingsCaches(queryClient);
      queryClient.invalidateQueries({ queryKey: ['cooperative-loans'] });
      return data;
    },
    onError: (err: unknown) => {
      const errorMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal memproses pembayaran terpadu';
      toast.error(errorMsg);
      throw err;
    }
  });

  const handleProcessUnifiedPayment = useCallback(async (payload: any) => {
    return await unifiedTxMutation.mutateAsync(payload);
  }, [unifiedTxMutation]);

  const executeQuickTransaction = useCallback(async () => {
    if (!confirmTxData || isLocked) return;

    try {
      await quickTxMutation.mutateAsync({
        savingId: confirmTxData.savingId,
        type: confirmTxData.type,
        amount: confirmTxData.amount,
        description: confirmTxData.description
      });
    } catch {
      // Error sudah ditangani secara elegan di onError quickTxMutation (menampilkan toast dan refokus)
    }
  }, [confirmTxData, isLocked, quickTxMutation]);

  const handleQuickTransactionSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedScannedSavingId || isLocked || !scannedStudent) return;

    const amountNum = parseFloat(quickAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error('Masukkan nominal transaksi yang valid.');
      return;
    }

    const selectedAcc = scannedMemberSavings.find(s => s.id === selectedScannedSavingId);
    if (!selectedAcc) return;

    if (quickTxType === 'WITHDRAWAL' && parseFloat(selectedAcc.amount) < amountNum) {
      toast.error(`Saldo tidak mencukupi. Saldo saat ini: Rp ${parseFloat(selectedAcc.amount).toLocaleString('id-ID')}`);
      return;
    }

    const isWajib = (selectedAcc.category?.code || selectedAcc.type || '').toUpperCase() === 'WAJIB';
    let isWajibPaidThisMonth = false;
    if (isWajib && quickTxType === 'DEPOSIT') {
      const now = new Date();
      const currentMonth = now.getMonth();
      const currentYear = now.getFullYear();
      isWajibPaidThisMonth = selectedAcc.transactions?.some(t => {
        if (t.type !== 'DEPOSIT') return false;
        const txDate = new Date(t.date);
        return txDate.getMonth() === currentMonth && txDate.getFullYear() === currentYear;
      }) ?? false;
    }

    setConfirmTxData({
      savingId: selectedScannedSavingId,
      savingType: selectedAcc.category?.name || selectedAcc.type || 'Simpanan',
      memberName: scannedStudent.nama_siswa || scannedStudent.nama_guru || 'Unknown',
      memberNo: selectedAcc.member.memberNo,
      amount: amountNum,
      type: quickTxType,
      description: quickDescription || (quickTxType === 'DEPOSIT' ? 'Setoran Tabungan' : 'Penarikan Tabungan'),
      isWajibPaidThisMonth
    });
    setShowQuickTxConfirm(true);
  }, [selectedScannedSavingId, quickAmount, quickTxType, quickDescription, scannedMemberSavings, scannedStudent, isLocked]);

  const handleQuickTxTypeChange = useCallback((type: 'DEPOSIT' | 'WITHDRAWAL') => {
    setQuickTxType(type);

    const visible = getVisibleSavingsForTx(scannedMemberSavings, type);
    const currentIsValid = visible.some(s => s.id === selectedScannedSavingId);

    if (!currentIsValid) {
      const sukarelaSaving = visible.find(s => s.category?.code === 'SUKARELA' || s.type === 'SUKARELA');
      const defaultSelect = sukarelaSaving || visible[0];
      setSelectedScannedSavingId(defaultSelect ? defaultSelect.id : '');

      if (defaultSelect && defaultSelect.category?.defaultAmount) {
        setQuickAmount(String(defaultSelect.category.defaultAmount));
      } else {
        setQuickAmount('');
      }
      setQuickDescription(getAutoMemo(defaultSelect, type));
    } else {
      const currentSaving = scannedMemberSavings.find(s => s.id === selectedScannedSavingId);
      setQuickDescription(getAutoMemo(currentSaving, type));
    }
  }, [scannedMemberSavings, selectedScannedSavingId, getVisibleSavingsForTx, getAutoMemo]);

  const handleExportTransactions = useCallback(async (formatType: 'EXCEL' | 'PDF') => {
    await exportTransactions(
      formatType,
      exportStartDate,
      exportEndDate,
      sub?.logo_url,
      () => setExportLoading(true),
      () => {
        setExportLoading(false);
        setIsExportModalOpen(false);
      }
    );
  }, [exportStartDate, exportEndDate, sub]);

  const handleExportSingleSavingPdf = useCallback(async (savingParam?: Saving) => {
    const targetSaving = savingParam || selectedSaving;
    if (!targetSaving) return;
    await exportSingleSavingPdf(targetSaving, sub?.logo_url);
  }, [selectedSaving, sub]);

  const handleExportAllSavingsPdf = useCallback(async (savingParam?: Saving) => {
    const targetSaving = savingParam || selectedSaving;
    if (!targetSaving) return;
    await exportAllSavingsPdf(targetSaving, savings, sub?.logo_url);
  }, [selectedSaving, savings, sub]);

  const handleSort = useCallback((key: string, order: 'asc' | 'desc') => {
    setSortBy(key);
    setSortOrder(order);
  }, []);

  return {
    user,
    subscription,
    activeTab,
    setActiveTab,
    isPersonalMode,
    isStudent,
    isOperator,
    isLocked,
    savings,
    categories,
    loading,
    selectedSaving,
    setSelectedSaving,
    transactions,
    memberStatus,
    scannedStudent,
    setScannedStudent,
    scannedMemberSavings,
    setScannedMemberSavings,
    selectedScannedSavingId,
    setSelectedScannedSavingId,
    quickAmount,
    setQuickAmount,
    quickDescription,
    setQuickDescription,
    quickTxType,
    setQuickTxType,
    processingQuickTx,
    accountsExpanded,
    toggleAccountsExpand,
    scannerInputRef,
    showQuickTxConfirm,
    setShowQuickTxConfirm,
    confirmTxData,
    setConfirmTxData,
    isExportModalOpen,
    setIsExportModalOpen,
    exportStartDate,
    setExportStartDate,
    exportEndDate,
    setExportEndDate,
    exportLoading,
    search,
    setSearch,
    typeFilter,
    setTypeFilter,
    sortBy,
    setSortBy,
    sortOrder,
    setSortOrder,
    page,
    setPage,
    limit,
    setLimit,
    fetchSavings,
    fetchCategories,
    handleShowTransactions,
    handlePrintThermalSlip,
    getAutoMemo,
    getVisibleSavingsForTx,
    handleSelectStudent,
    handleResetScanner,
    executeQuickTransaction,
    handleQuickTransactionSubmit,
    handleQuickTxTypeChange,
    handleExportTransactions,
    handleExportSingleSavingPdf,
    handleExportAllSavingsPdf,
    handleSort,
    memberLoans,
    loadingMemberLoans,
    handleProcessUnifiedPayment,
    isProcessingUnifiedPayment: unifiedTxMutation.isPending
  };
};
