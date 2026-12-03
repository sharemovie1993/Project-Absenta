import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  X, 
  Check, 
  Save,
  AlertTriangle, 
  ArrowRight, 
  ArrowLeft, 
  Building2, 
  Calendar, 
  FileText, 
  Upload, 
  Download, 
  RefreshCw, 
  CheckCircle2, 
  ShieldCheck, 
  Layers, 
  Scale, 
  Users, 
  Wallet, 
  Plus, 
  Trash2,
  Sparkles,
  HelpCircle,
  TrendingUp,
  Info,
  Folder,
  CornerDownRight,
  Lock,
  Unlock,
  UserPlus,
  ExternalLink
} from 'lucide-react';
import api from '../../../lib/axiosInstance';
import { MemberBulkAddModal } from '../members/MemberBulkAddModal';
import { 
  coopSetupApi, 
  type SetupMode, 
  type OpeningBalanceEntry, 
  type SubledgerMemberImport 
} from '../../../api/coopSetup.api';
import { coopAccountApi } from '../../../api/coopAccount.api';
import type { AccountNode } from '../accounting/types';
import toast from 'react-hot-toast';

interface CoopSetupWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CoopSetupWizardModal: React.FC<CoopSetupWizardModalProps> = ({ isOpen, onClose }) => {
  const queryClient = useQueryClient();
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Status Setup
  const { data: status, isLoading: loadingStatus, refetch: refetchStatus } = useQuery({
    queryKey: ['coop-setup-status'],
    queryFn: coopSetupApi.getStatus,
    enabled: isOpen,
  });

  // Draft Setup (Sistem Tunda Multi-Sesi)
  const draftHydratedRef = useRef(false);
  const { data: draftResponse, refetch: refetchDraft } = useQuery({
    queryKey: ['coop-setup-draft'],
    queryFn: coopSetupApi.getDraft,
    enabled: isOpen,
  });
  const savedDraft = draftResponse?.data || null;

  // Step 1 State: Mode & Cutoff
  const [selectedMode, setSelectedMode] = useState<SetupMode>('NEW_COOP');
  const [cutoffDate, setCutoffDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [showCutoffHelp, setShowCutoffHelp] = useState<boolean>(false);

  // Perhitungan Tanggal Cerdas & Anti-Human Error
  const smartDates = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const todayStr = now.toISOString().split('T')[0];
    const startOfYearStr = `${currentYear}-01-01`;
    const midYearSemester1Str = `${currentYear}-06-30`;

    const pad2 = (n: number) => String(n).padStart(2, '0');
    const toLocalIsoDate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

    // Hari terakhir bulan lalu (End of previous month, zona waktu lokal agar tidak bergeser H-1 oleh UTC)
    const lastDayPrevMonth = new Date(currentYear, now.getMonth(), 0);
    const lastMonthEndStr = toLocalIsoDate(lastDayPrevMonth);

    return {
      todayStr,
      startOfYearStr,
      midYearSemester1Str,
      lastMonthEndStr,
      currentYear,
    };
  }, []);

  // Helper cerdas mendeteksi apakah tanggal jatuh pada akhir bulan (best practice SAK ETAP)
  const isDateEndOfMonth = (dateStr: string) => {
    if (!dateStr) return false;
    const parts = dateStr.split('-');
    if (parts.length !== 3) return false;
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    const lastDay = new Date(y, m, 0).getDate();
    return d === lastDay;
  };

  // Handler pemilihan mode cerdas (mengunci tanggal default terbaik tanpa salah ketik)
  const handleSelectMode = (mode: SetupMode) => {
    setSelectedMode(mode);
    if (mode === 'NEW_COOP') {
      setCutoffDate(smartDates.todayStr);
    } else if (mode === 'MIGRATION_START_YEAR') {
      setCutoffDate(smartDates.startOfYearStr);
    } else if (mode === 'MIGRATION_MID_YEAR') {
      setCutoffDate(smartDates.lastMonthEndStr);
    }
  };

  // Reset Simulation State
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetOptions, setResetOptions] = useState({
    purgeTransactions: true,
    purgeOpeningBalances: true,
    purgeMembers: false,
    purgeProducts: false,
    resetSetupStatus: true,
  });
  const [confirmText, setConfirmText] = useState('');

  // Step 2 State: Accounts list
  const { data: accountsData, isLoading: loadingAccounts, refetch: refetchAccounts } = useQuery({
    queryKey: ['cooperative-accounts-flat'],
    queryFn: () => coopAccountApi.getAccounts({ tree: false }),
    enabled: isOpen && currentStep >= 2,
  });

  // Step 3 State: Opening Balance Journal
  const [journalEntries, setJournalEntries] = useState<OpeningBalanceEntry[]>([]);
  const [journalNotes, setJournalNotes] = useState<string>('');

  // Step 4 State: Subledger Members
  const [subledgerMembers, setSubledgerMembers] = useState<SubledgerMemberImport[]>([
    {
      nik: '',
      nama: '',
      phone: '',
      simpanan_pokok: 0,
      simpanan_wajib: 0,
      simpanan_sukarela: 0,
      pinjaman_pokok_berjalan: 0,
      pinjaman_sisa_bunga: 0,
      pinjaman_sisa_tenor_bulan: 0,
    }
  ]);

  const [isBulkAddMemberOpen, setIsBulkAddMemberOpen] = useState<boolean>(false);

  // Step 3: Ambil master anggota & kategori simpanan aktif di tenant ini
  const { data: savingCategoriesData } = useQuery({
    queryKey: ['koperasi-saving-categories'],
    queryFn: async () => {
      const res = await api.get('/cooperative/saving-categories');
      const list = res.data?.data || res.data || [];
      return Array.isArray(list) ? list : [];
    },
    enabled: isOpen && currentStep >= 3,
  });

  const activeSavingCategories = useMemo(() => {
    const list = Array.isArray(savingCategoriesData) ? savingCategoriesData : [];
    if (list.length > 0) {
      return list.map((c: any) => ({
        id: String(c.id || c.code),
        code: String(c.code || '').toUpperCase(),
        name: String(c.name || c.code || 'Simpanan'),
        accountCode: String(c.accountCode || '').trim(),
      }));
    }
    return [
      { id: 'POKOK', code: 'POKOK', name: 'Simpanan Pokok', accountCode: '2011' },
      { id: 'WAJIB', code: 'WAJIB', name: 'Simpanan Wajib', accountCode: '2012' },
      { id: 'SUKARELA', code: 'SUKARELA', name: 'Simpanan Sukarela', accountCode: '2013' },
    ];
  }, [savingCategoriesData]);

  const { data: existingMembersData, isLoading: loadingExistingMembers } = useQuery({
    queryKey: ['cooperative-members-for-wizard-setup'],
    queryFn: async () => {
      const res = await api.get('/cooperative/members');
      const list = res.data?.data || res.data || [];
      return Array.isArray(list) ? list : [];
    },
    enabled: isOpen && currentStep >= 3,
  });

  const existingMemberList = useMemo(() => {
    if (!existingMembersData || !Array.isArray(existingMembersData)) return [];
    return existingMembersData
      .filter((m: any) => String(m.status || 'ACTIVE').toUpperCase() === 'ACTIVE')
      .map((m: any) => ({
        id: m.id,
        memberNo: m.memberNo || '',
        identityNo: m.identityNo || m.Siswa?.nis || m.Guru?.nip || m.memberNo || '',
        name: m.name || m.Siswa?.nama_siswa || m.Guru?.nama_guru || 'Anggota',
        phone: (m.phone && m.phone !== '-') ? m.phone : (m.Siswa?.no_hp || m.Guru?.no_hp || ''),
        type: m.type || 'GENERAL',
      }));
  }, [existingMembersData]);

  // Normalisasi daftar akun dari flat/nodes agar tahan format respon API
  const accountList: AccountNode[] = useMemo(() => {
    if (!accountsData) return [];
    if (Array.isArray(accountsData.flat)) return accountsData.flat;
    if (Array.isArray((accountsData as any).nodes)) return (accountsData as any).nodes;
    if (Array.isArray(accountsData)) return accountsData;
    return [];
  }, [accountsData]);

  // Step 3: Penguncian kolom cerdas otomatis untuk non-akuntan (Anti-Salah Input)
  const [strictSideLock, setStrictSideLock] = useState<boolean>(true);

  const getAccountNormalSide = (acc: AccountNode): 'DEBIT' | 'CREDIT' => {
    // Akun kontra aset (seperti Akumulasi Penyusutan) normalnya berada di Kredit
    if (acc.code === '1520' || acc.name.toLowerCase().includes('akumulasi penyusutan')) {
      return 'CREDIT';
    }
    if (acc.type === 'ASSET' || acc.type === 'EXPENSE') {
      return 'DEBIT';
    }
    return 'CREDIT';
  };

  const handleToggleStrictLock = () => {
    setStrictSideLock(prev => {
      const nextVal = !prev;
      if (nextVal) {
        // Jika kembali dikunci, reset nilai yang tidak sengaja terisi di kolom terlarang
        setJournalEntries(entries => entries.map(entry => {
          const acc = accountList.find(a => a.id === entry.account_id);
          if (!acc) return entry;
          const normalSide = getAccountNormalSide(acc);
          return {
            ...entry,
            debit: normalSide === 'CREDIT' ? 0 : entry.debit,
            credit: normalSide === 'DEBIT' ? 0 : entry.credit,
          };
        }));
      }
      return nextVal;
    });
  };

  // Guard agar refetch status di background TIDAK otomatis melompati step yang sedang aktif
  const hasInitializedStepRef = React.useRef(false);

  useEffect(() => {
    if (!isOpen) {
      hasInitializedStepRef.current = false;
    }
  }, [isOpen]);

  // Sinkronkan status data ke local state saat pertama dibuka
  useEffect(() => {
    if (status) {
      if (status.setupMode) {
        setSelectedMode(status.setupMode);
      }
      if (status.cutoffDate) {
        setCutoffDate(status.cutoffDate);
      }
      // Tentukan step rekomendasi HANYA 1 kali saat modal baru pertama kali terbuka
      if (!hasInitializedStepRef.current) {
        hasInitializedStepRef.current = true;
        if (!status.coaInitialized) {
          setCurrentStep(1);
        } else if (!status.hasOpeningJournal && status.setupMode !== 'NEW_COOP') {
          // Tetap mulai dari Step 1 agar pengurus bisa mereview skenario & tanggal
          setCurrentStep(1);
        } else if (status.memberCount === 0) {
          setCurrentStep(1);
        }
      }
    }
  }, [status]);

  // Inisialisasi daftar entri saldo awal dari akun detail (posting) yang tersedia
  useEffect(() => {
    if (accountList.length > 0 && journalEntries.length === 0) {
      const detailAccounts = accountList.filter(a => !(a.isHeader ?? (a as any).is_header));
      const initialEntries: OpeningBalanceEntry[] = detailAccounts.map(a => ({
        account_id: a.id,
        debit: 0,
        credit: 0,
        notes: `Saldo Awal ${a.code} - ${a.name}`
      }));
      setJournalEntries(initialEntries);
    }
  }, [accountList, journalEntries.length]);

  // Mutations
  const setModeMutation = useMutation({
    mutationFn: coopSetupApi.setMode,
    onSuccess: () => {
      toast.success('Skenario dan mode onboarding berhasil disimpan!');
      refetchStatus();
      setCurrentStep(2);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan mode onboarding');
    }
  });

  const initCoaMutation = useMutation({
    mutationFn: coopSetupApi.initializeCoa,
    onSuccess: (data) => {
      toast.success(`Berhasil menginisialisasi ${data.count} akun standar SAK ETAP!`);
      refetchStatus();
      refetchAccounts();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal inisialisasi COA');
    }
  });

  const getRowSavingVal = (row: SubledgerMemberImport, catCode: string): number => {
    const upper = catCode.toUpperCase();
    if (row.savingsByCategory && row.savingsByCategory[upper] !== undefined) {
      return Number(row.savingsByCategory[upper]) || 0;
    }
    if (upper === 'POKOK') return Number(row.simpanan_pokok) || 0;
    if (upper === 'WAJIB') return Number(row.simpanan_wajib) || 0;
    if (upper === 'SUKARELA') return Number(row.simpanan_sukarela) || 0;
    return 0;
  };

  const syncSubledgerTotalsToNeraca = (summary: { totalsByCategory: Record<string, number>; totPinjaman: number }) => {
    setJournalEntries((prev) =>
      prev.map((entry) => {
        const acc = accountList.find((a) => a.id === entry.account_id);
        const code = String(acc?.code || '').trim();
        if (code === '1020' && summary.totPinjaman > 0) {
          return { ...entry, debit: summary.totPinjaman, credit: 0 };
        }
        const matchedCat = activeSavingCategories.find((c) => {
          if (c.accountCode && c.accountCode === code) return true;
          if (!c.accountCode) {
            if (c.code === 'POKOK' && code === '2011') return true;
            if (c.code === 'WAJIB' && code === '2012') return true;
            if (c.code === 'SUKARELA' && (code === '2013' || code === '2010')) return true;
          }
          return false;
        });
        if (matchedCat) {
          const catTotal = summary.totalsByCategory[matchedCat.code] || 0;
          if (catTotal > 0) {
            return { ...entry, credit: catTotal, debit: 0 };
          }
        }
        return entry;
      })
    );
  };

  const postBalanceMutation = useMutation({
    mutationFn: coopSetupApi.postOpeningBalance,
    onSuccess: () => {
      toast.success('Jurnal saldo awal neraca berhasil diposting dan seimbang!');
      refetchStatus();
      setCurrentStep(5);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal memposting saldo awal');
    }
  });

  const saveDraftMutation = useMutation({
    mutationFn: coopSetupApi.saveDraft,
    onSuccess: (res) => {
      toast.success(res.message || 'Draft berhasil disimpan! Anda dapat melanjutkan input nanti.');
      refetchDraft();
      refetchStatus();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan draft setup');
    },
  });

  const buildDraftPayload = (stepOverride?: number) => ({
    currentStep: stepOverride ?? currentStep,
    selectedMode,
    cutoffDate,
    subledgerMembers,
    journalEntries,
    journalNotes,
  });

  useEffect(() => {
    if (!isOpen) {
      draftHydratedRef.current = false;
      return;
    }
    if (savedDraft && !draftHydratedRef.current) {
      draftHydratedRef.current = true;
      if (savedDraft.selectedMode) setSelectedMode(savedDraft.selectedMode);
      if (savedDraft.cutoffDate) setCutoffDate(savedDraft.cutoffDate);
      if (Array.isArray(savedDraft.subledgerMembers) && savedDraft.subledgerMembers.length > 0) {
        setSubledgerMembers(savedDraft.subledgerMembers);
      }
      if (Array.isArray(savedDraft.journalEntries) && savedDraft.journalEntries.length > 0) {
        setJournalEntries(savedDraft.journalEntries);
      }
      if (savedDraft.journalNotes) setJournalNotes(savedDraft.journalNotes);
      if (savedDraft.currentStep >= 1 && savedDraft.currentStep <= 4) {
        setCurrentStep(savedDraft.currentStep);
      }
    }
  }, [isOpen, savedDraft]);

  const importSubledgerMutation = useMutation({
    mutationFn: coopSetupApi.importSubledger,
    onSuccess: (res) => {
      const successCount = res.data?.successCount ?? res.data?.total_members_imported ?? 0;
      const failCount = res.data?.failCount ?? 0;
      if (failCount > 0) {
        const firstErr = res.data?.errors?.[0]?.error || 'Beberapa anggota gagal diproses';
        toast.error(`Perhatian: ${failCount} baris gagal. ${firstErr}`);
      } else {
        toast.success(`Berhasil menyimpan ${successCount} saldo anggota & mengisi otomatis akun Neraca terkait!`);
        coopSetupApi.saveDraft(buildDraftPayload(4)).catch(() => {});
      }
      queryClient.invalidateQueries({ queryKey: ['koperasi-savings-list'] });
      queryClient.invalidateQueries({ queryKey: ['koperasi-members'] });
      queryClient.invalidateQueries({ queryKey: ['cooperative-members-for-wizard-setup'] });
      syncSubledgerTotalsToNeraca(subledgerSummary);
      refetchStatus();
      setCurrentStep(4);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal mengimpor sub-ledger anggota');
    }
  });

  const completeMutation = useMutation({
    mutationFn: coopSetupApi.completeSetup,
    onSuccess: () => {
      toast.success('Selamat! Setup Koperasi dinyatakan Selesai & Operasional Aktif 100%!');
      queryClient.invalidateQueries({ queryKey: ['coop-setup-status'] });
      queryClient.invalidateQueries({ queryKey: ['cooperative-dashboard'] });
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyelesaikan setup');
    }
  });

  const resetSimulationMutation = useMutation({
    mutationFn: coopSetupApi.resetSimulationData,
    onSuccess: (res) => {
      toast.success(res.message || 'Data simulasi berhasil dibersihkan!');
      setIsResetModalOpen(false);
      setConfirmText('');
      refetchStatus();
      queryClient.invalidateQueries({ queryKey: ['coop-setup-status'] });
      queryClient.invalidateQueries({ queryKey: ['cooperative-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['cooperative-accounts-flat'] });
      setCurrentStep(1);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal membersihkan data simulasi');
    }
  });

  // Perhitungan Debit / Credit Saldo Awal
  const { totalDebit, totalCredit, diff, isBalanced } = useMemo(() => {
    let d = 0;
    let c = 0;
    journalEntries.forEach(entry => {
      d += Number(entry.debit) || 0;
      c += Number(entry.credit) || 0;
    });
    const difference = Math.abs(d - c);
    return {
      totalDebit: d,
      totalCredit: c,
      diff: difference,
      isBalanced: difference === 0 && (d > 0 || selectedMode === 'NEW_COOP')
    };
  }, [journalEntries, selectedMode]);

  // Perhitungan Subledger Anggota (Dinamis sesuai Saving Category aktif)
  const subledgerSummary = useMemo(() => {
    const totalsByCategory: Record<string, number> = {};
    activeSavingCategories.forEach((c) => {
      totalsByCategory[c.code] = 0;
    });
    let totPinjaman = 0;
    subledgerMembers.forEach((m) => {
      activeSavingCategories.forEach((c) => {
        totalsByCategory[c.code] = (totalsByCategory[c.code] || 0) + getRowSavingVal(m, c.code);
      });
      totPinjaman += Number(m.pinjaman_pokok_berjalan) || 0;
    });
    return {
      totalsByCategory,
      totPinjaman,
      count: subledgerMembers.filter((m) => m.nama.trim().length > 0).length,
    };
  }, [subledgerMembers, activeSavingCategories]);

  if (!isOpen) return null;

  const steps = [
    { number: 1, title: 'Mode Operasional' },
    { number: 2, title: 'Bagan Akun (COA)' },
    { number: 3, title: 'Anggota & Saldo' },
    { number: 4, title: 'Saldo Awal Neraca' },
    { number: 5, title: 'Aktivasi' },
  ];

  const isStepAccessible = (stepNumber: number) => {
    if (stepNumber === 1) return true;
    if (stepNumber === 2) return true; // Skenario mode selalu bisa lanjut ke COA
    if (stepNumber === 3) return accountList.length > 0 || Boolean(status?.coaInitialized);
    if (stepNumber === 4) return accountList.length > 0 || Boolean(status?.coaInitialized);
    if (stepNumber === 5) return Boolean(status?.hasOpeningJournal) || selectedMode === 'NEW_COOP';
    return false;
  };

  const handleStepClick = (stepNumber: number) => {
    if (stepNumber === currentStep) return;
    if (!isStepAccessible(stepNumber)) {
      if (stepNumber >= 3 && accountList.length === 0) {
        toast.error('Bagan Akun (COA) belum diinisialisasi. Silakan inisialisasi pada Langkah 2 terlebih dahulu.');
        return;
      }
      toast.error('Harap selesaikan langkah sebelumnya terlebih dahulu.');
      return;
    }
    setCurrentStep(stepNumber);
  };

  const handleEntryChange = (accountId: string, field: 'debit' | 'credit', val: number) => {
    const opposite = field === 'debit' ? 'credit' : 'debit';
    const positiveVal = Math.max(0, val);
    setJournalEntries(prev => prev.map(entry => {
      if (entry.account_id === accountId) {
        return {
          ...entry,
          [field]: positiveVal,
          // Saat salah satu kolom diisi > 0, otomatis kosongkan kolom seberangnya agar pengguna non-akuntan tidak salah input 2 sisi
          [opposite]: positiveVal > 0 ? 0 : entry[opposite]
        };
      }
      return entry;
    }));
  };

  const handleSubledgerSavingChange = (index: number, catCode: string, val: number) => {
    const upper = catCode.toUpperCase();
    const numVal = Math.max(0, Number(val) || 0);
    setSubledgerMembers((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const nextSavings = { ...(row.savingsByCategory || {}), [upper]: numVal };
        return {
          ...row,
          savingsByCategory: nextSavings,
          ...(upper === 'POKOK' ? { simpanan_pokok: numVal } : {}),
          ...(upper === 'WAJIB' ? { simpanan_wajib: numVal } : {}),
          ...(upper === 'SUKARELA' ? { simpanan_sukarela: numVal } : {}),
        };
      })
    );
  };

  const handleSubledgerRowChange = (index: number, field: keyof SubledgerMemberImport, val: any) => {
    setSubledgerMembers(prev => {
      const normalizedVal = String(val || '').trim().toLowerCase();

      // Guard anti-duplikat saat memilih/mengetik anggota dari master pada baris lain
      if ((field === 'nama' || field === 'nik') && normalizedVal && normalizedVal !== '-') {
        const matched = field === 'nama'
          ? existingMemberList.find(m => m.name.toLowerCase() === normalizedVal)
          : existingMemberList.find(m =>
              (m.identityNo && m.identityNo.toLowerCase() === normalizedVal) ||
              (m.memberNo && m.memberNo.toLowerCase() === normalizedVal)
            );

        if (matched) {
          const matchedName = matched.name.trim().toLowerCase();
          const matchedId = String(matched.identityNo || matched.memberNo || '').trim().toLowerCase();
          const dupIdx = prev.findIndex((r, rIdx) => {
            if (rIdx === index) return false;
            const rName = String(r.nama || '').trim().toLowerCase();
            const rNik = String(r.nik || '').trim().toLowerCase();
            return (
              (matchedName && rName === matchedName) ||
              (matchedId && matchedId !== '-' && rNik === matchedId)
            );
          });
          if (dupIdx !== -1) {
            toast.error(`Anggota "${matched.name}" sudah ada di baris #${dupIdx + 1}`);
            return prev;
          }
        }
      }

      return prev.map((row, idx) => {
        if (idx === index) {
          // Otomatis lengkapi NIK dan No HP jika nama cocok dengan anggota terdaftar
          if (field === 'nama') {
            const matched = existingMemberList.find(m => m.name.toLowerCase() === normalizedVal);
            if (matched) {
              return {
                ...row,
                nama: matched.name,
                nik: matched.identityNo || matched.memberNo || row.nik,
                phone: (matched.phone && matched.phone !== '-') ? matched.phone : row.phone,
              };
            }
          } else if (field === 'nik') {
            const matched = existingMemberList.find(m => 
              (m.identityNo && m.identityNo.toLowerCase() === normalizedVal) ||
              (m.memberNo && m.memberNo.toLowerCase() === normalizedVal)
            );
            if (matched) {
              return {
                ...row,
                nik: matched.identityNo || matched.memberNo,
                nama: matched.name || row.nama,
                phone: (matched.phone && matched.phone !== '-') ? matched.phone : row.phone,
              };
            }
          }
          return { ...row, [field]: val };
        }
        return row;
      });
    });
  };

  const handlePullAllExistingMembers = () => {
    if (existingMemberList.length === 0) {
      toast.error('Belum ada data anggota terdaftar di sistem koperasi.');
      return;
    }
    const mapped: SubledgerMemberImport[] = existingMemberList.map(m => ({
      nik: m.identityNo || m.memberNo,
      nama: m.name,
      phone: (m.phone && m.phone !== '-') ? m.phone : '',
      simpanan_pokok: 0,
      simpanan_wajib: 0,
      simpanan_sukarela: 0,
      pinjaman_pokok_berjalan: 0,
      pinjaman_sisa_bunga: 0,
      pinjaman_sisa_tenor_bulan: 0,
    }));
    setSubledgerMembers(mapped);
    toast.success(`Berhasil menarik ${mapped.length} anggota terdaftar ke tabel!`);
  };

  const handleAddMemberFromMaster = (member: { id: string; name: string; memberNo: string; identityNo: string; phone: string }) => {
    const exists = subledgerMembers.some(r => 
      (r.nik && r.nik === (member.identityNo || member.memberNo)) || 
      (r.nama && r.nama.toLowerCase() === member.name.toLowerCase())
    );
    if (exists) {
      toast.error(`${member.name} sudah ada di dalam tabel sub-ledger.`);
      return;
    }
    
    // Jika baris pertama masih kosong belum diketik apa-apa, pakai baris pertama
    if (subledgerMembers.length === 1 && !subledgerMembers[0].nik && !subledgerMembers[0].nama) {
      setSubledgerMembers([{
        nik: member.identityNo || member.memberNo,
        nama: member.name,
        phone: (member.phone && member.phone !== '-') ? member.phone : '',
        simpanan_pokok: 0,
        simpanan_wajib: 0,
        simpanan_sukarela: 0,
        pinjaman_pokok_berjalan: 0,
        pinjaman_sisa_bunga: 0,
        pinjaman_sisa_tenor_bulan: 0,
      }]);
    } else {
      setSubledgerMembers(prev => [
        ...prev,
        {
          nik: member.identityNo || member.memberNo,
          nama: member.name,
          phone: (member.phone && member.phone !== '-') ? member.phone : '',
          simpanan_pokok: 0,
          simpanan_wajib: 0,
          simpanan_sukarela: 0,
          pinjaman_pokok_berjalan: 0,
          pinjaman_sisa_bunga: 0,
          pinjaman_sisa_tenor_bulan: 0,
        }
      ]);
    }
    toast.success(`${member.name} berhasil ditambahkan ke tabel.`);
  };

  const addSubledgerRow = () => {
    setSubledgerMembers(prev => [
      ...prev,
      {
        nik: '',
        nama: '',
        phone: '',
        simpanan_pokok: 0,
        simpanan_wajib: 0,
        simpanan_sukarela: 0,
        pinjaman_pokok_berjalan: 0,
        pinjaman_sisa_bunga: 0,
        pinjaman_sisa_tenor_bulan: 0,
      }
    ]);
  };

  const removeSubledgerRow = (index: number) => {
    if (subledgerMembers.length <= 1) return;
    setSubledgerMembers(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleDownloadCsvTemplate = () => {
    const headers = ['nik', 'nama', 'phone', 'simpanan_pokok', 'simpanan_wajib', 'simpanan_sukarela', 'pinjaman_pokok_berjalan', 'pinjaman_sisa_bunga', 'pinjaman_sisa_tenor_bulan'];
    const sampleRows = [
      ['32010001', 'Budi Santoso', '08123456789', '100000', '50000', '250000', '5000000', '250000', '10'],
      ['32010002', 'Siti Aminah', '08129876543', '100000', '50000', '500000', '0', '0', '0'],
    ];
    const csvContent = [headers.join(','), ...sampleRows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `template_migrasi_subledger_${selectedMode}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Template CSV sub-ledger berhasil diunduh');
  };

  return (
    <div className="fixed inset-0 z-[10000] bg-white dark:bg-slate-900 flex flex-col animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 w-full h-full flex flex-col overflow-hidden">
        
        {/* Header - Compact di HP */}
        <div className="px-3.5 sm:px-6 py-2.5 sm:py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/40 shrink-0">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/20 shrink-0">
              <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <div>
              <h2 className="text-xs sm:text-base font-bold text-slate-900 dark:text-white line-clamp-1">
                Panduan Setup Koperasi
              </h2>
              <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                Atur pembukuan awal, saldo neraca, serta saldo simpanan &amp; pinjaman anggota
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Wizard Stepper Navigation - Horizontal Swipeable di HP */}
        <div className="px-3 sm:px-6 py-2 border-b border-slate-100 dark:border-slate-800/60 bg-white dark:bg-slate-900 overflow-x-auto scrollbar-none touch-pan-x shrink-0">
          <div className="flex items-center justify-between min-w-[480px] sm:min-w-[550px] gap-1.5 sm:gap-2">
            {steps.map((s, idx) => {
              const isPast = s.number < currentStep;
              const isCurrent = s.number === currentStep;
              const isAccessible = isStepAccessible(s.number);

              return (
                <React.Fragment key={s.number}>
                  <button
                    type="button"
                    onClick={() => handleStepClick(s.number)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                      isCurrent
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : isPast
                        ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100'
                        : isAccessible
                        ? 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        : 'text-slate-400 dark:text-slate-600 opacity-40 cursor-not-allowed hover:bg-transparent'
                    }`}
                    title={!isAccessible ? 'Selesaikan langkah sebelumnya terlebih dahulu' : undefined}
                  >
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${
                      isCurrent
                        ? 'bg-white text-indigo-600 font-bold'
                        : isPast
                        ? 'bg-emerald-600 text-white'
                        : isAccessible
                        ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600'
                    }`}>
                      {isPast ? <Check className="w-3 h-3" /> : s.number}
                    </div>
                    <span>{s.title}</span>
                  </button>
                  {idx < steps.length - 1 && (
                    <div className="flex-1 h-0.5 bg-slate-200 dark:bg-slate-800 mx-1" />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Modal Body: Content per Step */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-2.5 sm:py-4 space-y-3 sm:space-y-4">

          {/* ================= STEP 1: PILIH SKENARIO & MODE ================= */}
          {currentStep === 1 && (
            <div className="space-y-3.5 animate-in fade-in">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Langkah 1: Pilih Skenario Awal Koperasi Anda
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Pilihlah skenario yang sesuai agar sistem menyesuaikan struktur saldo awal dan tutup buku tahunan secara akurat.
                </p>
              </div>

              {/* Banner Notifikasi Data Simulasi / Transaksi Demo - Compact & Tenang */}
              {status?.simulationStats?.hasSimulationData && (
                <div className="rounded-xl px-3.5 py-2.5 border border-amber-200 dark:border-amber-800/60 bg-gradient-to-r from-amber-50/70 via-white to-amber-50/40 dark:from-amber-950/20 dark:via-slate-900 dark:to-amber-950/10 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          Terdeteksi Data Simulasi Uji Coba
                        </span>
                        <span className="px-2 py-0.2 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                          {[
                            status.simulationStats.totalJournals > 0 ? `${status.simulationStats.totalJournals} Jurnal` : null,
                            status.simulationStats.totalSales > 0 ? `${status.simulationStats.totalSales} Penjualan` : null,
                            status.simulationStats.totalLoans > 0 ? `${status.simulationStats.totalLoans} Pinjaman` : null,
                            status.simulationStats.totalSavingsTransactions > 0 ? `${status.simulationStats.totalSavingsTransactions} Simpanan` : null,
                          ].filter(Boolean).join(' • ') || 'Data Demo'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Bersihkan data demo ini sebelum go-live jika Anda ingin memulai pembukuan dari angka nol yang bersih.
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 flex items-center self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => setIsResetModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-950/50 border border-rose-200 dark:border-rose-900/50 transition-colors shadow-2xs"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Bersihkan Data Demo</span>
                    </button>
                  </div>
                </div>
              )}

              {/* 3 Interactive Cards - Bersih & Bebas Noise */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* Mode 1: Baru Berdiri */}
                <button
                  type="button"
                  onClick={() => handleSelectMode('NEW_COOP')}
                  className={`text-left cursor-pointer rounded-xl p-3.5 border-2 transition-all flex flex-col justify-between gap-2 ${
                    selectedMode === 'NEW_COOP'
                      ? 'border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/20 shadow-xs ring-1 ring-indigo-600/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <CheckCircle2 className={`w-4 h-4 ${selectedMode === 'NEW_COOP' ? 'text-indigo-600' : 'text-slate-300 dark:text-slate-700'}`} />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      1. Koperasi Baru Berdiri
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Mulai pembukuan dari nol tanpa saldo simpanan atau pinjaman anggota sebelumnya.
                    </p>
                  </div>
                </button>

                {/* Mode 2: Migrasi Awal Tahun */}
                <button
                  type="button"
                  onClick={() => handleSelectMode('MIGRATION_START_YEAR')}
                  className={`text-left cursor-pointer rounded-xl p-3.5 border-2 transition-all flex flex-col justify-between gap-2 ${
                    selectedMode === 'MIGRATION_START_YEAR'
                      ? 'border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/20 shadow-xs ring-1 ring-indigo-600/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <CheckCircle2 className={`w-4 h-4 ${selectedMode === 'MIGRATION_START_YEAR' ? 'text-indigo-600' : 'text-slate-300 dark:text-slate-700'}`} />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      2. Koperasi Berjalan (Awal Tahun)
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Pindahkan saldo neraca, simpanan, dan pinjaman anggota per awal tahun (1 Januari).
                    </p>
                  </div>
                </button>

                {/* Mode 3: Migrasi Tengah Tahun */}
                <button
                  type="button"
                  onClick={() => handleSelectMode('MIGRATION_MID_YEAR')}
                  className={`text-left cursor-pointer rounded-xl p-3.5 border-2 transition-all flex flex-col justify-between gap-2 ${
                    selectedMode === 'MIGRATION_MID_YEAR'
                      ? 'border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/20 shadow-xs ring-1 ring-indigo-600/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                    <CheckCircle2 className={`w-4 h-4 ${selectedMode === 'MIGRATION_MID_YEAR' ? 'text-indigo-600' : 'text-slate-300 dark:text-slate-700'}`} />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      3. Koperasi Berjalan (Tengah Tahun)
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Pindahkan saldo neraca, simpanan, dan pinjaman anggota per akhir bulan terakhir.
                    </p>
                  </div>
                </button>
              </div>

              {/* Pertanyaan Sederhana: Kapan Saldo Awal Mulai Dihitung? */}
              <div className="bg-slate-50 dark:bg-slate-800/40 rounded-xl p-3.5 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                      Kapan saldo awal ini mulai dihitung?
                    </label>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Transaksi setelah tanggal terpilih akan dicatat harian di aplikasi.
                    </p>
                  </div>
                  <div className="text-[11px] font-mono font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/60 px-2.5 py-1 rounded-lg self-start sm:self-center">
                    Tanggal: {cutoffDate}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { label: 'Mulai Hari Ini', sub: 'Koperasi baru', value: smartDates.todayStr },
                    { label: 'Awal Tahun', sub: `1 Jan ${smartDates.currentYear}`, value: smartDates.startOfYearStr },
                    { label: 'Akhir Bulan Lalu', sub: smartDates.lastMonthEndStr, value: smartDates.lastMonthEndStr },
                  ].map((opt) => {
                    const active = cutoffDate === opt.value && !showCutoffHelp;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          setShowCutoffHelp(false);
                          setCutoffDate(opt.value);
                        }}
                        className={`text-left px-3 py-2 rounded-xl border text-xs transition-all ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                        }`}
                      >
                        <div className="font-bold truncate">{opt.label}</div>
                        <div className={`text-[10px] truncate ${active ? 'text-indigo-100' : 'text-slate-400'}`}>
                          {opt.sub}
                        </div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setShowCutoffHelp((prev) => !prev)}
                    className={`text-left px-3 py-2 rounded-xl border text-xs transition-all ${
                      showCutoffHelp ||
                      ![smartDates.todayStr, smartDates.startOfYearStr, smartDates.lastMonthEndStr].includes(cutoffDate)
                        ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-400 font-semibold'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                    }`}
                  >
                    <div className="font-bold truncate">Pilih Tanggal Lain</div>
                    <div className="text-[10px] text-slate-400 truncate">Atur manual</div>
                  </button>
                </div>

                {(showCutoffHelp ||
                  ![smartDates.todayStr, smartDates.startOfYearStr, smartDates.lastMonthEndStr].includes(cutoffDate)) && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Pilih tanggal:</span>
                    <input
                      type="date"
                      value={cutoffDate}
                      onChange={(e) => setCutoffDate(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 shadow-2xs"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= STEP 2: BAGAN AKUN (COA SAK ETAP) ================= */}
          {currentStep === 2 && (
            <div className="space-y-3 sm:space-y-4 animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Langkah 2: Bagan Akun Standar (COA SAK ETAP)
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1 sm:line-clamp-none">
                    Struktur akun terstandarisasi untuk Neraca, SHU, Simpanan, dan Pinjaman.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 self-start sm:self-center shrink-0">
                  {accountList.length > 0 ? (
                    <>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-2xs">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>{accountList.length} Akun Siap</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => initCoaMutation.mutate()}
                        disabled={initCoaMutation.isPending}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 transition-colors shadow-2xs"
                        title="Inisialisasi ulang jika terdapat kode akun yang terhapus"
                      >
                        <RefreshCw className={`w-3 h-3 ${initCoaMutation.isPending ? 'animate-spin text-indigo-600' : 'text-slate-400'}`} />
                        <span>Inisialisasi Ulang</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => initCoaMutation.mutate()}
                      disabled={initCoaMutation.isPending}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-all"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      <span>{initCoaMutation.isPending ? 'Menginisialisasi...' : 'Inisialisasi 31 Akun SAK ETAP'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Status Box - Khusus Layar Tablet/Desktop agar Layar HP Lega & Tidak Sesak */}
              <div className="hidden sm:flex bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/40 rounded-xl p-3 items-start gap-2.5">
                <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Hierarki Bagan Akun Berstandar SAK ETAP Koperasi ({accountList.length || status?.coaCount || 0} Akun Terdaftar)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                    Akun anak tersusun secara berjenjang (menjorok ke dalam) di bawah akun induk masing-masing:
                    <strong className="text-sky-700 dark:text-sky-400"> 1000 Aktiva</strong>, 
                    <strong className="text-amber-700 dark:text-amber-400"> 2000 Kewajiban</strong>, 
                    <strong className="text-purple-700 dark:text-purple-400"> 3000 Ekuitas</strong>, 
                    <strong className="text-emerald-700 dark:text-emerald-400"> 4000 Pendapatan</strong>, dan 
                    <strong className="text-rose-700 dark:text-rose-400"> 5000 Beban</strong>.
                  </p>
                </div>
              </div>

              {/* Preview Tabel Akun Hierarki - Nyaman & Ringan di HP */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-h-[calc(100vh-300px)] overflow-y-auto touch-pan-x shadow-2xs">
                <table className="w-full text-left text-xs min-w-full sm:min-w-[480px]">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0 border-b border-slate-200 dark:border-slate-700/80 z-10">
                    <tr>
                      <th className="px-2.5 sm:px-4 py-2 font-bold text-slate-700 dark:text-slate-300 w-16 sm:w-28">Kode</th>
                      <th className="px-2 sm:px-4 py-2 font-bold text-slate-700 dark:text-slate-300">Nama Akun (Hierarki)</th>
                      <th className="px-2 sm:px-4 py-2 font-bold text-slate-700 dark:text-slate-300 w-20 sm:w-28 text-center sm:text-left">Klasifikasi</th>
                      <th className="hidden sm:table-cell px-4 py-2 font-bold text-slate-700 dark:text-slate-300 w-32">Tipe Akun</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {loadingAccounts ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-slate-500">Memuat bagan akun...</td>
                      </tr>
                    ) : accountList.length > 0 ? (
                      accountList.map(acc => {
                        const isHeader = Boolean(acc.isHeader ?? (acc as any).is_header);
                        const level = acc.level || (acc.parentId ? 2 : 1);
                        const indentPx = Math.min((level - 1) * 18, 54);

                        const typeBadgeColor: Record<string, string> = {
                          ASSET: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300 border-sky-200 dark:border-sky-800',
                          LIABILITY: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800',
                          EQUITY: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 border-purple-200 dark:border-purple-800',
                          REVENUE: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
                          EXPENSE: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800',
                        };

                        const typeLabel: Record<string, string> = {
                          ASSET: 'Aktiva',
                          LIABILITY: 'Kewajiban',
                          EQUITY: 'Ekuitas',
                          REVENUE: 'Pendapatan',
                          EXPENSE: 'Beban',
                        };

                        return (
                          <tr 
                            key={acc.id} 
                            className={`transition-colors ${
                              isHeader && level === 1
                                ? 'bg-indigo-50/60 dark:bg-indigo-950/30 font-bold border-t border-slate-200 dark:border-slate-700'
                                : isHeader
                                ? 'bg-slate-50/70 dark:bg-slate-800/40 font-semibold'
                                : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/20'
                            }`}
                          >
                            <td className="px-2.5 sm:px-4 py-1.5 sm:py-2 font-mono font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap text-[11px] sm:text-xs">
                              {acc.code}
                            </td>
                            <td className="px-2 sm:px-4 py-1.5 sm:py-2">
                              <div 
                                className="flex items-center gap-1 sm:gap-1.5"
                                style={{ paddingLeft: `${indentPx}px` }}
                              >
                                {isHeader ? (
                                  <Folder className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                ) : (
                                  <CornerDownRight className="w-3 h-3 text-slate-400 shrink-0" />
                                )}
                                <span className={`text-[11px] sm:text-xs line-clamp-1 sm:line-clamp-none ${isHeader ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300'}`}>
                                  {acc.name}
                                </span>
                              </div>
                            </td>
                            <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-center sm:text-left">
                              <span className={`px-1.5 sm:px-2 py-0.5 rounded text-[9px] sm:text-[10px] font-medium border whitespace-nowrap ${typeBadgeColor[acc.type] || 'bg-slate-100 text-slate-700'}`}>
                                {typeLabel[acc.type] || acc.type}
                              </span>
                            </td>
                            <td className="hidden sm:table-cell px-4 py-1.5 sm:py-2">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                isHeader 
                                  ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' 
                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                              }`}>
                                {isHeader ? 'Induk (Header)' : 'Detail (Posting)'}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                          <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                            <Layers className="w-8 h-8 text-indigo-400/60 mb-0.5" />
                            <p className="font-bold text-slate-800 dark:text-slate-100 text-xs">
                              Bagan Akun Belum Diinisialisasi (0 Akun)
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                              Klik tombol di bawah untuk membentuk 31 akun standar SAK ETAP Koperasi secara instan.
                            </p>
                            <button
                              type="button"
                              onClick={() => initCoaMutation.mutate()}
                              disabled={initCoaMutation.isPending}
                              className="mt-1.5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-md shadow-indigo-600/20 transition-all active:scale-98"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                              <span>{initCoaMutation.isPending ? 'Menginisialisasi...' : 'Inisialisasi 31 Akun SAK ETAP'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= STEP 4: SALDO AWAL NERACA (DOUBLE ENTRY) ================= */}
          {currentStep === 4 && (
            <div className="space-y-2.5 sm:space-y-4 animate-in fade-in">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Langkah 4: Input Saldo Awal Neraca
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                    Cut-off: <span className="font-semibold text-slate-700 dark:text-slate-300">{cutoffDate}</span> • Akun simpanan &amp; pinjaman anggota terisi otomatis dari Langkah 3
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleStrictLock}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] sm:text-[10.5px] font-semibold transition-all border shrink-0 ${
                    strictSideLock
                      ? 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                      : 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300'
                  }`}
                  title="Klik untuk mengubah mode penguncian kolom"
                >
                  {strictSideLock ? (
                    <>
                      <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      <span>Kunci: Aktif</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>Mode Bebas</span>
                    </>
                  )}
                </button>
              </div>

              {/* Status Bar Ramping & Informatif */}
              <div className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 shadow-2xs ${
                totalDebit === 0 && totalCredit === 0
                  ? 'bg-slate-50 border-slate-200 text-slate-800 dark:bg-slate-800/40 dark:border-slate-700 dark:text-slate-200'
                  : isBalanced
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/20 dark:border-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/20 dark:border-rose-800 dark:text-rose-300'
              }`}>
                <div className="flex items-center gap-2 min-w-0">
                  <div className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                    totalDebit === 0 && totalCredit === 0
                      ? 'bg-indigo-600 text-white'
                      : isBalanced 
                      ? 'bg-emerald-500 text-white' 
                      : 'bg-rose-500 text-white'
                  }`}>
                    {totalDebit === 0 && totalCredit === 0 ? (
                      <Scale className="w-3.5 h-3.5" />
                    ) : isBalanced ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <span className="text-[11px] sm:text-xs font-bold truncate">
                    {totalDebit === 0 && totalCredit === 0
                      ? 'Menunggu Pengisian Saldo'
                      : isBalanced 
                      ? 'Saldo Seimbang (Balanced)' 
                      : `Selisih Rp ${diff.toLocaleString('id-ID')}`}
                  </span>
                </div>

                <div className="flex items-center gap-2 sm:gap-3 text-xs font-mono font-bold shrink-0">
                  <div className="text-right">
                    <span className="text-[9px] text-slate-400 block font-sans">Debit</span>
                    <span className="text-slate-900 dark:text-white text-[11px] sm:text-xs">Rp {totalDebit.toLocaleString('id-ID')}</span>
                  </div>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <div className="text-right">
                    <span className="text-[9px] text-slate-400 block font-sans">Kredit</span>
                    <span className="text-slate-900 dark:text-white text-[11px] sm:text-xs">Rp {totalCredit.toLocaleString('id-ID')}</span>
                  </div>
                </div>
              </div>

              {/* Table Input Jurnal Saldo Awal - Bersih, Luas & Fokus Fungsi */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-h-[calc(100vh-310px)] overflow-y-auto touch-pan-x shadow-2xs">
                <table className="w-full text-left text-xs min-w-full sm:min-w-[480px]">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0 border-b border-slate-200 dark:border-slate-700/80 z-10">
                    <tr>
                      <th className="px-2 sm:px-3 py-2 font-bold text-slate-700 dark:text-slate-300 w-14 sm:w-20">Kode</th>
                      <th className="px-2 sm:px-3 py-2 font-bold text-slate-700 dark:text-slate-300">Nama Akun</th>
                      <th className="px-1.5 sm:px-3 py-2 font-bold text-slate-700 dark:text-slate-300 w-24 sm:w-36 text-right">Debit (Rp)</th>
                      <th className="px-1.5 sm:px-3 py-2 font-bold text-slate-700 dark:text-slate-300 w-24 sm:w-36 text-right">Kredit (Rp)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {journalEntries.map(entry => {
                      const acc = accountList.find(a => a.id === entry.account_id);
                      if (!acc) return null;
                      const normalSide = getAccountNormalSide(acc);
                      const isDebitLocked = strictSideLock && normalSide === 'CREDIT';
                      const isCreditLocked = strictSideLock && normalSide === 'DEBIT';

                      return (
                        <tr key={entry.account_id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                          <td className="px-2 sm:px-3 py-1.5 font-mono text-indigo-600 dark:text-indigo-400 font-semibold text-[11px] sm:text-xs whitespace-nowrap">
                            {acc.code}
                          </td>
                          <td className="px-2 sm:px-3 py-1.5">
                            <span className="font-medium text-slate-800 dark:text-slate-200 text-[11px] sm:text-xs line-clamp-1">{acc.name}</span>
                            <span className="text-[9px] text-slate-400 block">{acc.type}</span>
                          </td>
                          <td className="px-1.5 sm:px-3 py-1.5">
                            {isDebitLocked ? (
                              <div
                                title="Kolom Debit dikunci otomatis"
                                className="w-full px-2 py-1 rounded-lg border border-slate-200/70 dark:border-slate-800/80 bg-slate-100/60 dark:bg-slate-900/40 text-center font-mono text-slate-400 select-none text-[11px] sm:text-xs flex items-center justify-center gap-1 cursor-not-allowed"
                              >
                                <Lock className="w-2.5 h-2.5 opacity-40 shrink-0" />
                                <span>—</span>
                              </div>
                            ) : (
                              <input
                                type="number"
                                min="0"
                                value={entry.debit === 0 ? '' : entry.debit}
                                placeholder="0"
                                onChange={(e) => handleEntryChange(entry.account_id, 'debit', Number(e.target.value))}
                                className="w-full px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-right font-mono font-semibold text-slate-900 dark:text-white focus:ring-1 focus:ring-indigo-500 text-[11px] sm:text-xs"
                              />
                            )}
                          </td>
                          <td className="px-1.5 sm:px-3 py-1.5">
                            {isCreditLocked ? (
                              <div
                                title="Kolom Kredit dikunci otomatis"
                                className="w-full px-2 py-1 rounded-lg border border-slate-200/70 dark:border-slate-800/80 bg-slate-100/60 dark:bg-slate-900/40 text-center font-mono text-slate-400 select-none text-[11px] sm:text-xs flex items-center justify-center gap-1 cursor-not-allowed"
                              >
                                <Lock className="w-2.5 h-2.5 opacity-40 shrink-0" />
                                <span>—</span>
                              </div>
                            ) : (
                              <input
                                type="number"
                                min="0"
                                value={entry.credit === 0 ? '' : entry.credit}
                                placeholder="0"
                                onChange={(e) => handleEntryChange(entry.account_id, 'credit', Number(e.target.value))}
                                className="w-full px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-right font-mono font-semibold text-slate-900 dark:text-white focus:ring-1 focus:ring-indigo-500 text-[11px] sm:text-xs"
                              />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= STEP 3: ANGGOTA & SALDO SUB-LEDGER ================= */}
          {currentStep === 3 && (
            <div className="space-y-6 animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Langkah 3: Input Anggota &amp; Saldo Awal (Simpanan &amp; Pinjaman)
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Masukkan saldo simpanan &amp; pinjaman per anggota. Totalnya akan otomatis mengisi akun Piutang &amp; Simpanan pada Neraca di Langkah 4.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadCsvTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 transition-colors shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Template CSV
                </button>
              </div>

              {/* Banner Kondisi 1: Belum Ada Anggota Terdaftar */}
              {existingMemberList.length === 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 shadow-2xs">
                  <div className="flex items-start sm:items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs shadow-amber-500/30">
                      <UserPlus className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          Belum Ada Anggota Koperasi Terdaftar
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                          Data Masih Kosong
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 max-w-xl">
                        Untuk migrasi saldo simpanan & pinjaman berjalan, Anda dapat mendaftarkan siswa atau guru secara massal langsung di sini tanpa menutup wizard, atau membuka halaman anggota.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsBulkAddMemberOpen(true)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-all active:scale-98"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>+ Daftarkan Masal (Siswa / Guru)</span>
                    </button>
                    <a
                      href="/cooperative/members"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-2xs"
                    >
                      <span>Halaman Anggota</span>
                      <ExternalLink className="w-3 h-3 text-slate-400" />
                    </a>
                  </div>
                </div>
              )}

              {/* Banner Kondisi 2: Sudah Ada Anggota Terdaftar */}
              {existingMemberList.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/20 border border-indigo-200/80 dark:border-indigo-800/50 shadow-2xs">
                  <div className="flex items-start sm:items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs shadow-indigo-600/30">
                      <Users className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          Integrasi Data Master Anggota
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                          {existingMemberList.length} Anggota Terdaftar
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Tarik anggota koperasi yang sudah ada di sistem agar NIK, Nama, dan No HP langsung terisi otomatis.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsBulkAddMemberOpen(true)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-all shadow-2xs"
                      title="Tambah siswa atau guru lain ke keanggotaan koperasi"
                    >
                      <UserPlus className="w-3.5 h-3.5 text-indigo-600" />
                      <span>+ Tambah Masal</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePullAllExistingMembers}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-all active:scale-98"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      <span>Tarik Semua ({existingMemberList.length})</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Datalists for autocomplete (Hanya menampilkan anggota yang belum masuk ke tabel) */}
              {(() => {
                const usedNiks = new Set(
                  subledgerMembers
                    .map((r) => String(r.nik || '').trim().toLowerCase())
                    .filter((v) => v && v !== '-')
                );
                const usedNames = new Set(
                  subledgerMembers
                    .map((r) => String(r.nama || '').trim().toLowerCase())
                    .filter(Boolean)
                );
                const availableOptions = existingMemberList.filter((m) => {
                  const idNo = String(m.identityNo || '').trim().toLowerCase();
                  const memNo = String(m.memberNo || '').trim().toLowerCase();
                  const mName = String(m.name || '').trim().toLowerCase();
                  if (idNo && idNo !== '-' && usedNiks.has(idNo)) return false;
                  if (memNo && memNo !== '-' && usedNiks.has(memNo)) return false;
                  if (mName && usedNames.has(mName)) return false;
                  return true;
                });
                return (
                  <>
                    <datalist id="subledger-member-options">
                      {availableOptions.map((m) => (
                        <option key={m.id} value={m.name}>
                          {m.identityNo ? `[${m.identityNo}] ` : ''}({m.type === 'STUDENT' ? 'Siswa' : m.type === 'TEACHER' ? 'Guru' : 'Umum'}) - {m.phone || 'No HP -'}
                        </option>
                      ))}
                    </datalist>
                    <datalist id="subledger-nik-options">
                      {availableOptions.map((m) => (
                        <option key={m.id} value={m.identityNo || m.memberNo}>
                          {m.name} ({m.type === 'STUDENT' ? 'Siswa' : m.type === 'TEACHER' ? 'Guru' : 'Umum'})
                        </option>
                      ))}
                    </datalist>
                  </>
                );
              })()}

              {/* Subledger Totals Summary Box (Dinamis sesuai Saving Category aktif) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {activeSavingCategories.map((cat) => (
                  <div key={cat.code} className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-slate-500 font-semibold block uppercase truncate" title={cat.name}>{cat.name}</span>
                    <span className="text-xs font-mono font-bold text-slate-900 dark:text-white">
                      Rp {(subledgerSummary.totalsByCategory[cat.code] || 0).toLocaleString('id-ID')}
                    </span>
                  </div>
                ))}
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 font-semibold block uppercase">Pinjaman Berjalan</span>
                  <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    Rp {subledgerSummary.totPinjaman.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              {/* Subledger Rows Input Table - Excel-Style Zebra & Colored Saving Columns */}
              <div className="border border-slate-300 dark:border-slate-700 rounded-xl overflow-x-auto max-h-[calc(100vh-370px)] overflow-y-auto touch-pan-x shadow-2xs">
                <table className="w-full text-left text-xs min-w-[760px] border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 sticky top-0 z-10 border-b-2 border-slate-300 dark:border-slate-700">
                    <tr>
                      <th className="px-2 py-2.5 font-bold text-slate-600 dark:text-slate-300 w-10 text-center border-r border-slate-200 dark:border-slate-700">#</th>
                      <th className="px-2.5 py-2.5 font-bold text-slate-700 dark:text-slate-200 w-28 border-r border-slate-200 dark:border-slate-700">NIK / ID</th>
                      <th className="px-2.5 py-2.5 font-bold text-slate-700 dark:text-slate-200 min-w-[170px] border-r border-slate-200 dark:border-slate-700">Nama Anggota</th>
                      <th className="px-2.5 py-2.5 font-bold text-slate-700 dark:text-slate-200 w-28 border-r border-slate-200 dark:border-slate-700">No HP</th>
                      {activeSavingCategories.map((cat, cIdx) => {
                        const code = cat.code.toUpperCase();
                        const headerTint =
                          code === 'POKOK'
                            ? 'bg-emerald-100/90 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                            : code === 'WAJIB'
                            ? 'bg-sky-100/90 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200'
                            : code === 'SUKARELA'
                            ? 'bg-amber-100/90 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                            : cIdx % 2 === 0
                            ? 'bg-violet-100/90 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200'
                            : 'bg-teal-100/90 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200';
                        return (
                          <th
                            key={cat.code}
                            className={`px-2.5 py-2.5 font-bold w-28 truncate border-r border-slate-200 dark:border-slate-700 ${headerTint}`}
                            title={cat.name}
                          >
                            {cat.name}
                          </th>
                        );
                      })}
                      <th className="px-2.5 py-2.5 font-bold w-28 bg-rose-100/90 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200 border-r border-slate-200 dark:border-slate-700">
                        Sisa Pinjaman
                      </th>
                      <th
                        className="px-2 py-2.5 font-bold w-20 text-center bg-rose-100/70 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200 border-r border-slate-200 dark:border-slate-700"
                        title="Sisa berapa bulan angsuran mulai bulan setelah cut-off"
                      >
                        Sisa Tenor
                      </th>
                      <th
                        className="px-2 py-2.5 font-bold w-28 text-center bg-rose-100/70 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200 border-r border-slate-200 dark:border-slate-700"
                        title="Nominal jasa/bunga pinjaman per bulan dalam Rupiah (Rp)"
                      >
                        Jasa / Bln (Rp)
                      </th>
                      <th
                        className="px-2.5 py-2.5 font-bold w-32 text-right bg-amber-100/80 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200 border-r border-slate-200 dark:border-slate-700"
                        title="Proyeksi otomatis total cicilan pinjaman per bulan berikutnya (Pokok + Jasa)"
                      >
                        Tagihan / Bln
                      </th>
                      <th className="px-2 py-2.5 font-bold text-slate-700 dark:text-slate-300 w-12 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subledgerMembers.map((row, idx) => (
                      <tr
                        key={idx}
                        className={`border-b border-slate-200 dark:border-slate-700/80 transition-colors hover:bg-indigo-50/75 dark:hover:bg-indigo-950/35 ${
                          idx % 2 === 0
                            ? 'bg-white dark:bg-slate-900'
                            : 'bg-slate-100/90 dark:bg-slate-800/70'
                        }`}
                      >
                        <td className="px-2 py-0 h-9 text-center font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-700 select-none">
                          {idx + 1}
                        </td>
                        <td className="p-0 border-r border-slate-200 dark:border-slate-700">
                          <input
                            type="text"
                            placeholder="3201..."
                            value={row.nik}
                            list="subledger-nik-options"
                            onChange={(e) => handleSubledgerRowChange(idx, 'nik', e.target.value)}
                            className="w-full h-9 px-2.5 bg-transparent border-0 rounded-none text-xs font-mono text-slate-800 dark:text-slate-200 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-inset focus:ring-indigo-500 outline-none"
                          />
                        </td>
                        <td className="p-0 border-r border-slate-200 dark:border-slate-700">
                          <input
                            type="text"
                            placeholder="Nama Lengkap"
                            value={row.nama}
                            list="subledger-member-options"
                            onChange={(e) => handleSubledgerRowChange(idx, 'nama', e.target.value)}
                            className="w-full h-9 px-2.5 bg-transparent border-0 rounded-none text-xs font-medium text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-inset focus:ring-indigo-500 outline-none"
                          />
                        </td>
                        <td className="p-0 border-r border-slate-200 dark:border-slate-700">
                          <input
                            type="text"
                            placeholder="0812..."
                            value={row.phone || ''}
                            onChange={(e) => handleSubledgerRowChange(idx, 'phone', e.target.value)}
                            className="w-full h-9 px-2.5 bg-transparent border-0 rounded-none text-xs text-slate-700 dark:text-slate-300 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-inset focus:ring-indigo-500 outline-none"
                          />
                        </td>
                        {activeSavingCategories.map((cat) => {
                          const catVal = getRowSavingVal(row, cat.code);
                          return (
                            <td key={cat.code} className="p-0 border-r border-slate-200 dark:border-slate-700">
                              <input
                                type="text"
                                inputMode="numeric"
                                placeholder="0"
                                value={catVal > 0 ? catVal.toLocaleString('id-ID') : ''}
                                onChange={(e) => {
                                  const digits = e.target.value.replace(/[^0-9]/g, '');
                                  handleSubledgerSavingChange(idx, cat.code, digits ? Number(digits) : 0);
                                }}
                                className="w-full h-9 px-2.5 bg-transparent border-0 rounded-none text-xs text-right font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400/80 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-inset focus:ring-indigo-500 outline-none"
                              />
                            </td>
                          );
                        })}
                        <td className="p-0 border-r border-slate-200 dark:border-slate-700">
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="0"
                            value={(row.pinjaman_pokok_berjalan || 0) > 0 ? Number(row.pinjaman_pokok_berjalan).toLocaleString('id-ID') : ''}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/[^0-9]/g, '');
                              const numVal = digits ? Number(digits) : 0;
                              handleSubledgerRowChange(idx, 'pinjaman_pokok_berjalan', numVal);
                              if (numVal > 0 && !(row.pinjaman_sisa_tenor_bulan && row.pinjaman_sisa_tenor_bulan > 0)) {
                                handleSubledgerRowChange(idx, 'pinjaman_sisa_tenor_bulan', 1);
                              } else if (numVal === 0) {
                                handleSubledgerRowChange(idx, 'pinjaman_sisa_tenor_bulan', 0);
                                handleSubledgerRowChange(idx, 'pinjaman_sisa_bunga', 0);
                              }
                            }}
                            className="w-full h-9 px-2.5 bg-transparent border-0 rounded-none text-xs text-right font-mono text-rose-700 dark:text-rose-300 font-semibold placeholder:text-rose-300 dark:placeholder:text-rose-800 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-inset focus:ring-rose-500 outline-none"
                          />
                        </td>
                        <td className="p-0 border-r border-slate-200 dark:border-slate-700">
                          <input
                            type="number"
                            min={1}
                            max={120}
                            disabled={!(row.pinjaman_pokok_berjalan && row.pinjaman_pokok_berjalan > 0)}
                            placeholder="-"
                            value={row.pinjaman_pokok_berjalan && row.pinjaman_pokok_berjalan > 0 ? (row.pinjaman_sisa_tenor_bulan || '') : ''}
                            onChange={(e) => {
                              const v = Math.max(1, Number(e.target.value) || 1);
                              handleSubledgerRowChange(idx, 'pinjaman_sisa_tenor_bulan', v);
                            }}
                            className="w-full h-9 px-2 bg-transparent border-0 rounded-none disabled:text-slate-400/70 disabled:cursor-not-allowed text-xs text-center font-mono text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-inset focus:ring-rose-500 outline-none"
                          />
                        </td>
                        <td className="p-0 border-r border-slate-200 dark:border-slate-700">
                          <input
                            type="text"
                            inputMode="numeric"
                            disabled={!(row.pinjaman_pokok_berjalan && row.pinjaman_pokok_berjalan > 0)}
                            placeholder="0"
                            value={
                              row.pinjaman_pokok_berjalan && row.pinjaman_pokok_berjalan > 0 && Number(row.pinjaman_sisa_bunga || 0) > 0
                                ? Number(row.pinjaman_sisa_bunga).toLocaleString('id-ID')
                                : ''
                            }
                            onChange={(e) => {
                              const digits = e.target.value.replace(/[^0-9]/g, '');
                              handleSubledgerRowChange(idx, 'pinjaman_sisa_bunga', digits ? Number(digits) : 0);
                            }}
                            className="w-full h-9 px-2.5 bg-transparent border-0 rounded-none disabled:text-slate-400/70 disabled:cursor-not-allowed text-xs text-right font-mono text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-inset focus:ring-rose-500 outline-none"
                          />
                        </td>
                        <td
                          className="px-2.5 py-0 h-9 border-r border-slate-200 dark:border-slate-700 text-right font-mono text-xs select-none"
                          title={(() => {
                            const rem = Number(row.pinjaman_pokok_berjalan) || 0;
                            if (rem <= 0) return 'Tidak ada pinjaman berjalan';
                            const tenor = Math.max(1, Number(row.pinjaman_sisa_tenor_bulan) || 1);
                            const pokokBln = Math.round(rem / tenor);
                            const jasaBln = Math.max(0, Math.round(Number(row.pinjaman_sisa_bunga) || 0));
                            return `Pokok Rp ${pokokBln.toLocaleString('id-ID')} + Jasa Rp ${jasaBln.toLocaleString('id-ID')}`;
                          })()}
                        >
                          {(() => {
                            const rem = Number(row.pinjaman_pokok_berjalan) || 0;
                            if (rem <= 0) {
                              return <span className="text-slate-400/70">-</span>;
                            }
                            const tenor = Math.max(1, Number(row.pinjaman_sisa_tenor_bulan) || 1);
                            const pokokBln = Math.round(rem / tenor);
                            const jasaBln = Math.max(0, Math.round(Number(row.pinjaman_sisa_bunga) || 0));
                            const totalBln = pokokBln + jasaBln;
                            return (
                              <span className="font-bold text-amber-700 dark:text-amber-300">
                                {totalBln.toLocaleString('id-ID')}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="p-0 text-center">
                          <button
                            type="button"
                            onClick={() => removeSubledgerRow(idx)}
                            className="w-full h-9 inline-flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50/70 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                            title="Hapus baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addSubledgerRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Baris Kosong
                </button>

                {(() => {
                  const existingNiks = new Set(
                    subledgerMembers
                      .map((r) => String(r.nik || '').trim().toLowerCase())
                      .filter((v) => v && v !== '-')
                  );
                  const existingNames = new Set(
                    subledgerMembers
                      .map((r) => String(r.nama || '').trim().toLowerCase())
                      .filter(Boolean)
                  );
                  const remainingMembers = existingMemberList.filter((m) => {
                    const idNo = String(m.identityNo || '').trim().toLowerCase();
                    const memNo = String(m.memberNo || '').trim().toLowerCase();
                    const mName = String(m.name || '').trim().toLowerCase();
                    if (idNo && idNo !== '-' && existingNiks.has(idNo)) return false;
                    if (memNo && memNo !== '-' && existingNiks.has(memNo)) return false;
                    if (mName && existingNames.has(mName)) return false;
                    return true;
                  });
                  if (remainingMembers.length === 0) return null;
                  return (
                    <div className="relative inline-flex items-center">
                      <select
                        onChange={(e) => {
                          const selectedId = e.target.value;
                          if (!selectedId) return;
                          const member = remainingMembers.find(m => m.id === selectedId);
                          if (member) {
                            handleAddMemberFromMaster(member);
                          }
                          e.target.value = '';
                        }}
                        defaultValue=""
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 border border-indigo-200/60 dark:border-indigo-800/60 transition-colors cursor-pointer outline-hidden"
                      >
                        <option value="" disabled>+ Pilih Anggota Terdaftar ({remainingMembers.length})...</option>
                        {remainingMembers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.type === 'STUDENT' ? 'Siswa' : m.type === 'TEACHER' ? 'Guru' : 'Umum'}) - {m.identityNo || m.memberNo}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* ================= STEP 5: AKTIVASI & KONSOLIDASI ================= */}
          {currentStep === 5 && (
            <div className="space-y-6 animate-in fade-in">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Langkah 5: Verifikasi Konsolidasi 360&deg; & Aktivasi Operasional
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Seluruh fondasi akuntansi telah diverifikasi. Tinjau checklist kesiapan sebelum mengaktifkan operasional penuh.
                </p>
              </div>

              {/* Checklist 360 Card */}
              <div className="bg-slate-50 dark:bg-slate-800/40 rounded-xl p-5 border border-slate-200 dark:border-slate-700 space-y-3">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  Checklist Kesiapan Standar SAK ETAP
                </h4>
                <div className="space-y-2">
                  {status?.checklist?.map(item => (
                    <div key={item.key} className="flex items-center justify-between text-xs py-1 border-b border-slate-200/60 dark:border-slate-700/60 last:border-none">
                      <div className="flex items-center gap-2">
                        {item.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-amber-500" />
                        )}
                        <span className={item.passed ? 'text-slate-800 dark:text-slate-200 font-medium' : 'text-slate-500'}>
                          {item.label}
                        </span>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        item.passed 
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' 
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}>
                        {item.passed ? 'Terpenuhi' : item.required ? 'Wajib' : 'Opsional'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Congratulatory Card */}
              <div className="bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/20 dark:to-teal-950/20 border border-emerald-200 dark:border-emerald-800/50 rounded-xl p-5 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-300">
                    Koperasi Anda Siap Melakukan Transaksi Harian
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto mt-1">
                    Seluruh modul Simpan Pinjam, Kasir POS Minimarket, Penagihan Payroll, dan Laporan Keuangan Neraca/SHU telah terkonsolidasi 100%.
                  </p>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Footer Navigation Buttons - Responsive Mobile & Desktop */}
        <div className="px-3 sm:px-6 py-2 sm:py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between gap-2 sm:gap-3 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button
            type="button"
            onClick={() => setCurrentStep(prev => Math.max(1, prev - 1))}
            disabled={currentStep === 1}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold border transition-all shrink-0 ${
              currentStep === 1
                ? 'opacity-40 cursor-not-allowed border-slate-200 text-slate-400'
                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Sebelumnya</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
            {currentStep >= 1 && currentStep <= 4 && (
              <button
                type="button"
                disabled={saveDraftMutation.isPending}
                onClick={() => saveDraftMutation.mutate(buildDraftPayload())}
                title={savedDraft?.updatedAt ? `Draft terakhir: ${new Date(savedDraft.updatedAt).toLocaleString('id-ID')}` : 'Simpan sementara agar dapat dilanjutkan besok'}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/60 border border-amber-300/80 dark:border-amber-800/70 transition-all disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saveDraftMutation.isPending ? 'Menyimpan Draft...' : 'Simpan Draft & Tunda'}</span>
              </button>
            )}
            {currentStep === 1 && (
              <button
                type="button"
                onClick={() => setModeMutation.mutate({ mode: selectedMode, cutoff_date: cutoffDate })}
                disabled={setModeMutation.isPending}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-all"
              >
                <span>{setModeMutation.isPending ? 'Menyimpan...' : 'Simpan & Lanjut ke Bagan Akun'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            {currentStep === 2 && (
              accountList.length === 0 ? (
                <button
                  type="button"
                  onClick={() => initCoaMutation.mutate()}
                  disabled={initCoaMutation.isPending}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-md shadow-indigo-600/20 transition-all active:scale-98 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>{initCoaMutation.isPending ? 'Menginisialisasi...' : 'Inisialisasi 31 Akun SAK ETAP'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCurrentStep(3)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-all"
                >
                  <span>Lanjut ke Saldo Awal Neraca</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )
            )}

            {currentStep === 3 && (
              <button
                type="button"
                disabled={importSubledgerMutation.isPending}
                onClick={() => {
                  const validMembers = subledgerMembers.filter(m => m.nama.trim().length > 0);
                  if (validMembers.length === 0) {
                    syncSubledgerTotalsToNeraca(subledgerSummary);
                    setCurrentStep(4);
                    return;
                  }
                  importSubledgerMutation.mutate({ members: validMembers });
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-all"
              >
                <span>{importSubledgerMutation.isPending ? 'Menyimpan...' : 'Simpan Saldo & Lanjut Neraca'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            {currentStep === 4 && (
              <button
                type="button"
                disabled={!isBalanced || postBalanceMutation.isPending}
                onClick={() => {
                  const filteredEntries = journalEntries
                    .filter(e => e.debit > 0 || e.credit > 0)
                    .map(e => {
                      const acc = accountList.find(a => a.id === e.account_id);
                      return {
                        ...e,
                        accountCode: acc?.code || '',
                      };
                    });
                  postBalanceMutation.mutate({
                    mode: selectedMode,
                    cutoff_date: cutoffDate,
                    entries: filteredEntries,
                    notes: `Jurnal saldo awal setup wizard mode ${selectedMode}`
                  });
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-5 py-2 rounded-xl text-xs font-bold text-white transition-all shadow-sm ${
                  !isBalanced || postBalanceMutation.isPending
                    ? 'bg-slate-400 cursor-not-allowed'
                    : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20'
                }`}
              >
                <span>{postBalanceMutation.isPending ? 'Memposting...' : 'Posting Neraca & Lanjut Aktivasi'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            {currentStep === 5 && (
              <button
                type="button"
                onClick={() => completeMutation.mutate()}
                disabled={completeMutation.isPending}
                className="inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-lg shadow-emerald-600/20 transition-all active:scale-98"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{completeMutation.isPending ? 'Mengaktifkan...' : 'Konfirmasi & Aktifkan Operasional Penuh'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Modal Konfirmasi Reset Data Simulasi - 100% Mobile & Keyboard-Friendly Bottom-Sheet */}
        {isResetModalOpen && (
          <div className="fixed inset-0 z-60 bg-slate-900/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
            <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full max-h-[92vh] sm:max-h-[88vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-6 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-200">
              
              {/* Header Modal */}
              <div className="px-4 py-3 sm:px-6 sm:py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-rose-50/50 dark:bg-rose-950/20 shrink-0">
                <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                  <div className="w-7 h-7 rounded-lg bg-rose-500/10 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                    Reset & Pembersihan Data Simulasi
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsResetModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body Modal - Scrollable & Keyboard Safe */}
              <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1 text-slate-700 dark:text-slate-300">
                {/* Warning Callout Box */}
                <div className="p-3 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-900/40 text-[11px] sm:text-xs text-rose-900 dark:text-rose-200 leading-relaxed flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <p>
                    <strong>Tindakan Permanen:</strong> Seluruh transaksi demo/simulasi (penjualan kasir, pinjaman uji coba, mutasi simpanan, dan jurnal lampau) akan dibersihkan agar pembukuan kembali ke titik nol yang bersih.
                  </p>
                </div>

                {/* Checkbox Options dengan Accent Rose Senada */}
                <div className="space-y-2 pt-1">
                  <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-xs select-none">
                    <input
                      type="checkbox"
                      checked={resetOptions.purgeTransactions}
                      disabled
                      className="mt-0.5 rounded accent-rose-600 w-4 h-4 text-rose-600 focus:ring-rose-500 cursor-not-allowed"
                    />
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 block text-xs">
                        Hapus Seluruh Transaksi & Jurnal Operasional (Wajib)
                      </span>
                      <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Membersihkan penjualan POS, stock opname, pinjaman, mutasi kas, dan jurnal umum.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-xs select-none transition-colors">
                    <input
                      type="checkbox"
                      checked={resetOptions.purgeOpeningBalances}
                      onChange={(e) => setResetOptions(prev => ({ ...prev, purgeOpeningBalances: e.target.checked }))}
                      className="mt-0.5 rounded accent-rose-600 w-4 h-4 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 block text-xs">
                        Hapus Jurnal Saldo Awal Neraca (SETUP-OPENING)
                      </span>
                      <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Menghapus jurnal saldo awal neraca agar dapat diinput ulang secara presisi.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-xs select-none transition-colors">
                    <input
                      type="checkbox"
                      checked={resetOptions.purgeMembers}
                      onChange={(e) => setResetOptions(prev => ({ ...prev, purgeMembers: e.target.checked }))}
                      className="mt-0.5 rounded accent-rose-600 w-4 h-4 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 block text-xs">
                        Kosongkan Anggota Koperasi Terdaftar
                      </span>
                      <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Hanya menghapus nomor anggota koperasi. <strong className="text-slate-700 dark:text-slate-300">Data Siswa, Guru, dan User sekolah tidak akan terhapus.</strong>
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-xs select-none transition-colors">
                    <input
                      type="checkbox"
                      checked={resetOptions.purgeProducts}
                      onChange={(e) => setResetOptions(prev => ({ ...prev, purgeProducts: e.target.checked }))}
                      className="mt-0.5 rounded accent-rose-600 w-4 h-4 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 block text-xs">
                        Kosongkan Katalog Produk Toko
                      </span>
                      <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Jika tidak dicentang, daftar barang tetap ada namun stoknya direset kembali ke 0.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-xs select-none transition-colors">
                    <input
                      type="checkbox"
                      checked={resetOptions.resetSetupStatus}
                      onChange={(e) => setResetOptions(prev => ({ ...prev, resetSetupStatus: e.target.checked }))}
                      className="mt-0.5 rounded accent-rose-600 w-4 h-4 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 block text-xs">
                        Kembalikan Status Wizard ke NOT_STARTED
                      </span>
                      <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Mengizinkan pengurus memilih ulang skenario awal dan tanggal cut-off dari awal.
                      </p>
                    </div>
                  </label>
                </div>

                {/* Input Konfirmasi Text */}
                <div className="pt-1.5 pb-1">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Ketik <span className="font-mono text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-950/40 px-1 py-0.5 rounded">RESET SIMULASI</span> untuk konfirmasi:
                  </label>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="RESET SIMULASI"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500 uppercase tracking-wider"
                  />
                </div>
              </div>

              {/* Footer Tombol - Stacked Full-Width di HP, Inline di Desktop */}
              <div className="px-4 py-3 sm:px-6 sm:py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 sm:gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsResetModalOpen(false);
                    setConfirmText('');
                  }}
                  disabled={resetSimulationMutation.isPending}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-center"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => resetSimulationMutation.mutate(resetOptions)}
                  disabled={confirmText.trim() !== 'RESET SIMULASI' || resetSimulationMutation.isPending}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 sm:py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-md shadow-rose-600/20 transition-all active:scale-98"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{resetSimulationMutation.isPending ? 'Membersihkan...' : 'Hapus Data Simulasi Sekarang'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Sub-modal: Pendaftaran Anggota Massal Langsung di Wizard */}
        <MemberBulkAddModal
          isOpen={isBulkAddMemberOpen}
          onClose={() => setIsBulkAddMemberOpen(false)}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ['cooperative-members-for-wizard-setup'] });
            queryClient.invalidateQueries({ queryKey: ['koperasi-members'] });
            refetchStatus();
            setIsBulkAddMemberOpen(false);
            toast.success('Anggota berhasil didaftarkan! Data master langsung diperbarui.');
          }}
          zIndex="z-[10050]"
        />

      </div>
    </div>
  );
};
