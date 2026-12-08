import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Card,
  Button,
  Badge,
  Table,
} from '@/components/ui';
import type { Column } from '@/components/ui/Table';
import {
  Plus,
  Calendar,
  Clock,
  Play,
  Pause,
  CheckCircle,
  RotateCw,
  Printer,
  Activity,
  Copy,
  Edit2,
  Trash2,
  ShieldCheck,
  Check,
  ArrowRightLeft,
  Lock,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  CornerDownRight,
  Sparkles,
  Users,
  GitBranch,
  GitMerge,
  History,
  BookOpen,
} from 'lucide-react';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { useTahunPelajaranOptions, useSemesterOptions } from '@/components/common';
import { useIsMobile } from '@/hooks/useIsMobile';
import { MobileAcademicList } from '@/components/academic/shared/MobileAcademicList';
import { cbtApi, cbtQueryKeys } from '@/api/cbt.api';
import type { CbtJadwalUjian } from '@/types/cbt.types';
import { useCbtOperationMode } from '../cbtModeHelper';
import { CbtJadwalFormModal } from './CbtJadwalFormModal';
import { CbtBeritaAcaraPrintModal } from './CbtBeritaAcaraPrintModal';
import { CbtTransferNilaiModal } from './CbtTransferNilaiModal';
import { CbtMergeRemedialModal } from './CbtMergeRemedialModal';
import { CbtRemedialHistoryModal } from './CbtRemedialHistoryModal';
import { CbtRemedialModal } from './CbtRemedialModal';
import { CbtEditRemedialModal } from './CbtEditRemedialModal';
import { CbtProctorMonitoringView } from '../sesi/CbtProctorMonitoringView';
import { CbtPanitiaOrchestratorView } from './CbtPanitiaOrchestratorView';
import useConfirm from '@/hooks/useConfirm';
import toast from 'react-hot-toast';
import { formatLocalTimeFromISO, getTimezone, getTimezoneLabel } from '@/utils/attendance/time';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';

export interface UniversalCbtJadwalViewProps {
  guruId?: string;
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  onNavigateMonitor?: (jadwalId: string) => void;
  onClose?: () => void;
}

export const CbtJadwalView: React.FC<UniversalCbtJadwalViewProps> = React.memo(({
  guruId,
  readOnly = false,
  onNavigateMonitor,
}) => {
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const confirm = useConfirm();
  const { user } = useAuthStore();
  const roleName = String(user?.role?.name || '').toUpperCase();
  const authGuruId = (user as any)?.guru_profile?.id || (user as any)?.guru_id;
  const currentGuruId = guruId || authGuruId;
  const currentUserId = user?.id;

  const isPrivilegedPanitia = [
    'ADMIN',
    'SUPERADMIN',
    'KEPALA_SEKOLAH',
    'WAKIL_KURIKULUM',
    'KURIKULUM',
    'PANITIA_CBT',
    'ADMIN_CBT',
  ].includes(roleName);

  const { isOrkestrasi, isMandiri, eventName, lockTeacherScheduling } = useCbtOperationMode();
  const isTeacherLocked = Boolean(currentGuruId) && isOrkestrasi && lockTeacherScheduling;

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(() => (guruId ? 50 : 10));
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Set<string>>(new Set());

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isRemedialModalOpen, setIsRemedialModalOpen] = useState(false);
  const [selectedJadwal, setSelectedJadwal] = useState<CbtJadwalUjian | null>(null);
  const [remedialJadwal, setRemedialJadwal] = useState<CbtJadwalUjian | null>(null);
  const [editRemedialJadwal, setEditRemedialJadwal] = useState<CbtJadwalUjian | null>(null);
  const [internalMonitorJadwalId, setInternalMonitorJadwalId] = useState<string | null>(null);
  const [isOrchestratorOpen, setIsOrchestratorOpen] = useState(false);

  const handleOpenMonitor = (jadwalId: string) => {
    if (onNavigateMonitor) {
      onNavigateMonitor(jadwalId);
    } else {
      setInternalMonitorJadwalId(jadwalId);
    }
  };

  // 1. Unified Filter Hook
  const filter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
    enableSearch: true,
    searchDebounceMs: 400,
    onFilterChange: () => setPage(1),
  });

  const { activeEvent } = useCbtOperationMode();
  const { activeYear: activeTp } = useTahunPelajaranOptions();
  const { activeSemester, rawList: semRawList = [] } = useSemesterOptions();
  const effectiveTpId = activeTp?.id || activeEvent?.tahun_pelajaran_id;
  const effectiveSemId = useMemo(() => {
    if (activeSemester?.id) return activeSemester.id;
    if (activeEvent?.semester && semRawList.length > 0) {
      const target = String(activeEvent.semester).toUpperCase().trim();
      const matched = semRawList.find((s: any) =>
        String(s.nama_semester || s.nama || '').toUpperCase().includes(target)
      );
      if (matched?.id) return matched.id;
    }
    return undefined;
  }, [activeSemester?.id, activeEvent?.semester, semRawList]);

  // 2. Fetch Jadwal Data (Terikat Konteks TP & Semester Aktif)
  const { data, isLoading } = useQuery({
    queryKey: cbtQueryKeys.jadwal({
      page,
      limit,
      search: filter.debouncedSearchQuery,
      guru_id: guruId,
      tahun_pelajaran_id: effectiveTpId,
      semester_id: effectiveSemId,
    }),
    queryFn: () =>
      cbtApi.getJadwalList({
        page,
        limit,
        search: filter.debouncedSearchQuery,
        guru_id: guruId,
        ...(effectiveTpId ? { tahun_pelajaran_id: effectiveTpId } : {}),
        ...(effectiveSemId ? { semester_id: effectiveSemId } : {}),
      }),
  });

  const items = data?.items || [];
  const pagination = data?.pagination;

  const [sessionFilter, setSessionFilter] = useState<'all' | 'main' | 'remedial'>('all');
  const [collapsedParents, setCollapsedParents] = useState<Set<string>>(() => new Set());
  const [collapsedMapels, setCollapsedMapels] = useState<Set<string>>(new Set());

  const toggleMapelGroup = (mapelName: string) => {
    setCollapsedMapels((prev) => {
      const next = new Set(prev);
      if (next.has(mapelName)) next.delete(mapelName);
      else next.add(mapelName);
      return next;
    });
  };

  const toggleExpandParent = (parentId: string) => {
    setCollapsedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  };

  const [mergeSessions, setMergeSessions] = useState<CbtJadwalUjian[] | null>(null);
  const [historyRemedialId, setHistoryRemedialId] = useState<string | null>(null);

  // SSOT Struktur Hirarki Tree (Sesi Utama -> Anak Sesi Remedial)
  const { flattenedData, totalMainCount, totalRemedialCount, remedialChildrenMap } = useMemo(() => {
    const childrenMap = new Map<string, CbtJadwalUjian[]>();
    const childIds = new Set<string>();
    let remedialCount = 0;

    // 1. Petakan sesi remedial ke sesi induknya
    items.forEach((item) => {
      const upperName = String(item.nama_sesi || '').toUpperCase();
      const isRemedial = Boolean(
        (item.setting_keamanan as any)?.is_remedial ||
          (item.setting_keamanan as any)?.parent_jadwal_id ||
          upperName.startsWith('[REMEDIAL') ||
          upperName.startsWith('[SUSULAN')
      );
      if (isRemedial) {
        remedialCount++;
        const parentId = (item.setting_keamanan as any)?.parent_jadwal_id;
        if (parentId && items.some((p) => p.id === parentId)) {
          if (!childrenMap.has(parentId)) childrenMap.set(parentId, []);
          childrenMap.get(parentId)!.push(item);
          childIds.add(item.id);
          return;
        }

        // Fallback matching: Cocokkan via bank_soal_id dan nama bersih
        const cleanName = String(item.nama_sesi || '').replace(/^\[(REMEDIAL|SUSULAN)\]\s*/i, '').trim();
        const matchedParent = items.find(
          (p) =>
            !childIds.has(p.id) &&
            p.id !== item.id &&
            !String(p.nama_sesi || '').toUpperCase().startsWith('[REMEDIAL') &&
            !String(p.nama_sesi || '').toUpperCase().startsWith('[SUSULAN') &&
            !(p.setting_keamanan as any)?.is_remedial &&
            (p.nama_sesi === cleanName || p.bank_soal_id === item.bank_soal_id)
        );
        if (matchedParent) {
          if (!childrenMap.has(matchedParent.id)) childrenMap.set(matchedParent.id, []);
          childrenMap.get(matchedParent.id)!.push(item);
          childIds.add(item.id);
          return;
        }
      }
    });

    // 2. Bangun urutan baris bertingkat (Sesi Utama langsung diikuti anak remedialnya)
    const getMapelName = (item: any) =>
      item?.BankSoal?.Mapel?.nama_mapel || item?.BankSoal?.judul || 'Mata Pelajaran Lainnya';

    const getKelasSortKey = (item: any) => {
      const cfg = (item?.setting_keamanan as any) || {};
      if (cfg.rombel_nama) return String(cfg.rombel_nama);
      if (cfg.kelas_nama) return String(cfg.kelas_nama);
      const match = String(item?.nama_sesi || '').match(/\(([^)-]+?)(?:\s*-\s*[^)]*)?\)/);
      if (match?.[1]) return match[1].trim();
      return String(item?.nama_sesi || '');
    };

    const parentItems = items.filter((item) => !childIds.has(item.id));
    if (guruId) {
      parentItems.sort((a, b) => {
        const mCmp = getMapelName(a).localeCompare(getMapelName(b), 'id', { sensitivity: 'base' });
        if (mCmp !== 0) return mCmp;
        return getKelasSortKey(a).localeCompare(getKelasSortKey(b), 'id', { numeric: true, sensitivity: 'base' });
      });
    }

    const result: any[] = [];
    let mainCount = 0;

    parentItems.forEach((item) => {
      const children = childrenMap.get(item.id) || [];
      if (guruId && children.length > 1) {
        children.sort((a, b) =>
          getKelasSortKey(a).localeCompare(getKelasSortKey(b), 'id', { numeric: true, sensitivity: 'base' })
        );
      }
      const hasChildren = children.length > 0;
      const isExpanded = sessionFilter === 'remedial' || !collapsedParents.has(item.id);
      mainCount++;

      result.push({
        ...item,
        _isParent: hasChildren,
        _childCount: children.length,
        _isExpanded: isExpanded,
        _mapelGroup: getMapelName(item),
      });

      if (hasChildren && isExpanded) {
        children.forEach((child, childIdx) => {
          result.push({
            ...child,
            _isChildRow: true,
            _parentId: item.id,
            _parentName: item.nama_sesi,
            _isLastChild: childIdx === children.length - 1,
            _mapelGroup: getMapelName(item),
          });
        });
      }
    });

    return {
      flattenedData: result,
      totalMainCount: mainCount,
      totalRemedialCount: remedialCount,
      remedialChildrenMap: childrenMap,
    };
  }, [items, collapsedParents, sessionFilter, guruId]);

  const displayData = useMemo(() => {
    if (sessionFilter === 'main') {
      return flattenedData.filter(
        (d: any) =>
          !d._isChildRow &&
          !(d.setting_keamanan as any)?.is_remedial &&
          !String(d.nama_sesi || '').toUpperCase().startsWith('[REMEDIAL')
      );
    }
    if (sessionFilter === 'remedial') {
      return flattenedData.filter(
        (d: any) =>
          d._isChildRow ||
          (d.setting_keamanan as any)?.is_remedial ||
          Boolean((d.setting_keamanan as any)?.parent_jadwal_id) ||
          String(d.nama_sesi || '').toUpperCase().startsWith('[REMEDIAL') ||
          String(d.nama_sesi || '').toUpperCase().startsWith('[SUSULAN')
      );
    }
    return flattenedData;
  }, [flattenedData, sessionFilter]);

  const groupedDisplayData = useMemo(() => {
    if (!guruId) return [];
    const groups = new Map<string, any[]>();
    displayData.forEach((row: any) => {
      const key = row._mapelGroup || row?.BankSoal?.Mapel?.nama_mapel || 'Mata Pelajaran Lainnya';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    });
    return Array.from(groups.entries()).map(([mapelName, rows]) => {
      const remedialCount = rows.filter(
        (r: any) =>
          r._isChildRow ||
          Boolean((r.setting_keamanan as any)?.is_remedial) ||
          String(r.nama_sesi || '').toUpperCase().startsWith('[REMEDIAL')
      ).length;
      return {
        mapelName,
        rows,
        remedialCount,
      };
    });
  }, [displayData, guruId]);

  // Copy token helper
  const handleCopyToken = (token: string) => {
    navigator.clipboard.writeText(token);
    setCopiedToken(token);
    toast.success(`Token ujian "${token}" disalin ke clipboard`);
    setTimeout(() => setCopiedToken(null), 2500);
  };

  // Mutations
  const activateMutation = useMutation({
    mutationFn: (id: string) => cbtApi.activateJadwal(id),
    onSuccess: async () => {
      toast.success('Sesi ujian aktif & bundle soal berhasil di-cache ke Redis!');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
      ]);
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Gagal mengaktifkan ujian'),
  });

  const pauseMutation = useMutation({
    mutationFn: (id: string) => cbtApi.pauseJadwal(id),
    onSuccess: async () => {
      toast.success('Sesi ujian dijeda');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
      ]);
    },
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) => cbtApi.completeJadwal(id),
    onSuccess: async () => {
      toast.success('Sesi ujian diselesaikan');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
      ]);
    },
  });

  const regenerateTokenMutation = useMutation({
    mutationFn: (id: string) => cbtApi.regenerateToken(id),
    onSuccess: async (res) => {
      toast.success(`Token baru berhasil dirilis: ${res.token_ujian}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
      ]);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, remedialOnly }: { id: string; remedialOnly?: boolean }) =>
      cbtApi.deleteJadwal(id, { remedialOnly }),
    onSuccess: async (res: { message?: string }) => {
      toast.success(res?.message || 'Jadwal ujian berhasil dihapus');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
      ]);
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Gagal menghapus jadwal'),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) =>
      cbtApi.bulkDeleteJadwal({
        ids,
        event_id: activeEvent?.id,
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemId,
        force: true,
      }),
    onSuccess: async (res) => {
      toast.success(res.message || `${selectedRowKeys.size} sesi ujian berhasil dihapus.`);
      setSelectedRowKeys(new Set());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
      ]);
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Gagal menghapus jadwal ujian massal'),
  });

  const handleBulkDeleteSelected = async () => {
    if (selectedRowKeys.size === 0) return;
    const isConfirmed = await confirm({
      title: `Hapus ${selectedRowKeys.size} Sesi Ujian Massal?`,
      message: `PERINGATAN: ${selectedRowKeys.size} sesi ujian yang dipilih beserta seluruh rekaman peserta dan jawaban di dalamnya akan dihapus secara PERMANEN. Tindakan ini tidak dapat dibatalkan. Lanjutkan?`,
      confirmText: `Ya, Hapus ${selectedRowKeys.size} Sesi Massal`,
      cancelText: 'Batal',
      style: 'danger',
    });
    if (isConfirmed) {
      bulkDeleteMutation.mutate(Array.from(selectedRowKeys));
    }
  };

  const handleDeleteJadwal = async (jdw: CbtJadwalUjian, options?: { remedialOnly?: boolean }) => {
    const sec = (jdw.setting_keamanan as Record<string, unknown>) || {};
    const upperName = String(jdw.nama_sesi || '').toUpperCase();
    const isRemedial = Boolean(
      options?.remedialOnly ||
      sec.is_remedial ||
      sec.parent_jadwal_id ||
      upperName.includes('REMEDIAL') ||
      upperName.includes('SUSULAN')
    );

    const isConfirmed = await confirm({
      title: isRemedial ? 'Hapus Sesi Remedial / Susulan?' : 'Hapus Sesi Ujian Utama (Induk)?',
      message: isRemedial
        ? `Hanya sesi remedial "${jdw.nama_sesi}" beserta data peserta remedialnya yang akan dihapus. Sesi induk dan nilai ujian utama TIDAK akan terhapus. Lanjutkan?`
        : `PERINGATAN: Anda akan menghapus SESI UTAMA (INDUK) "${jdw.nama_sesi}" beserta seluruh data peserta & nilai ujian utamanya secara permanen. Lanjutkan?`,
      confirmText: isRemedial ? 'Ya, Hapus Sesi Remedial' : 'Ya, Hapus Sesi Induk',
      cancelText: 'Batal',
      style: 'danger',
    });
    if (isConfirmed) {
      deleteMutation.mutate({ id: jdw.id, remedialOnly: Boolean(options?.remedialOnly) });
    }
  };

  const handleActivate = async (jdw: CbtJadwalUjian) => {
    const isConfirmed = await confirm({
      title: 'Aktifkan Sesi Ujian?',
      message: `Sesi "${jdw.nama_sesi}" akan dibuka untuk siswa dengan token ${jdw.token_ujian}. Bundle soal akan dimuat ke Redis in-memory cache.`,
      confirmText: 'Aktifkan Sekarang',
      cancelText: 'Batal',
      style: 'primary',
    });
    if (isConfirmed) activateMutation.mutate(jdw.id);
  };

  const handleComplete = async (jdw: CbtJadwalUjian) => {
    const isConfirmed = await confirm({
      title: 'Selesaikan Sesi Ujian?',
      message: `Sesi "${jdw.nama_sesi}" akan ditutup permanen. Siswa yang belum mengumpulkan jawaban tidak dapat melanjutkan ujian lagi.`,
      confirmText: 'Ya, Selesaikan Sesi',
      cancelText: 'Batal',
      style: 'warning',
    });
    if (isConfirmed) completeMutation.mutate(jdw.id);
  };

  // Table Columns
  const columns: Column[] = useMemo(
    () => [
      {
        key: 'sesi',
        title: 'Sesi Ujian',
        label: 'Sesi Ujian',
        className: guruId ? 'w-[26%]' : 'min-w-[200px]',
        render: (_val: unknown, row: CbtJadwalUjian) => {
          const autoRapor = row.setting_keamanan?.auto_transfer_rapor;
          const targetSlot = row.setting_keamanan?.target_rapor_slot;
          const slotLabel =
            targetSlot === 'sumatif_1'
              ? 'SUM 1'
              : targetSlot === 'sumatif_2'
              ? 'SUM 2'
              : targetSlot === 'sumatif_3'
              ? 'SUM 3'
              : targetSlot === 'sumatif_4'
              ? 'SUM 4'
              : targetSlot === 'sumatif_akhir'
              ? 'SUM AKHIR'
              : null;

          const effectiveOwnerCheckId = guruId || currentGuruId;
          const isOwner =
            !guruId ||
            row.BankSoal?.guru_id === effectiveOwnerCheckId ||
            row.BankSoal?.UnitPengajaran?.guru_id === effectiveOwnerCheckId ||
            Boolean(row.BankSoal?.Kontributor?.some((c) => c.guru_id === effectiveOwnerCheckId)) ||
            row.setting_keamanan?.created_by_guru_id === effectiveOwnerCheckId ||
            (row.setting_keamanan as any)?.guru_mapel_id === effectiveOwnerCheckId;
          const isProktorDuty =
            Boolean(guruId) &&
            !isOwner &&
            (row.setting_keamanan?.proktor_id === guruId ||
              row.setting_keamanan?.pengawas_2_id === guruId);
          const isPengawasDuty =
            Boolean(guruId) &&
            !isOwner &&
            !isProktorDuty &&
            row.setting_keamanan?.pengawas_1_id === guruId;
          const ruangUjian = row.setting_keamanan?.ruang_ujian;
          const pengawas1Nama = row.setting_keamanan?.pengawas_1_nama;
          const proktorNama = row.setting_keamanan?.proktor_nama || row.setting_keamanan?.pengawas_2_nama;

          if (row._isChildRow) {
            const isSusulanChild = (row.nama_sesi || '').toLowerCase().includes('susulan');
            const targetCount = row.setting_keamanan?.target_siswa_ids?.length || (row as any)._count?.Peserta || 0;
            const policyText = row.setting_keamanan?.remedial_policy
              ? String(row.setting_keamanan.remedial_policy).replace('_', ' ')
              : 'Max KKTP';

            const upperNama = (row.nama_sesi || '').toUpperCase();
            const isPureSusulan = upperNama.includes('SUSULAN') && !upperNama.includes('REMEDIAL');
            return (
              <div className="flex items-start gap-2.5 pl-3 sm:pl-6 py-0.5">
                <div className="flex items-center text-amber-500 dark:text-amber-400 select-none shrink-0 pt-0.5">
                  <CornerDownRight size={13} className={isPureSusulan ? 'text-sky-500' : 'text-amber-500'} />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-bold border',
                        isPureSusulan
                          ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border-sky-300/80 dark:border-sky-800/80'
                          : 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300/80 dark:border-amber-800/80'
                      )}
                    >
                      <Sparkles size={9} />
                      <span>
                        {isPureSusulan ? 'Ujian Susulan' : isSusulanChild ? 'Remedial & Susulan' : 'Sesi Remedial'}
                      </span>
                    </span>
                    <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 whitespace-normal break-words leading-snug">
                      {row.nama_sesi}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 flex-wrap">
                    <span>{targetCount} Siswa Terdaftar</span>
                    <span>•</span>
                    <span className="capitalize">Kebijakan: {policyText}</span>
                    {row.setting_keamanan?.ruang_ujian && (
                      <>
                        <span>•</span>
                        <span>{row.setting_keamanan.ruang_ujian}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-bold text-xs text-slate-900 dark:text-slate-100 whitespace-normal break-words leading-snug">
                  {row.nama_sesi}
                </span>

                {/* Indikator & Toggle Buka/Tutup Anak Sesi Remedial / Susulan */}
                {row._isParent && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleExpandParent(row.id);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition-all shadow-2xs",
                      row._isExpanded
                        ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700"
                    )}
                    title={row._isExpanded ? "Sembunyikan Sesi Remedial" : "Tampilkan Sesi Remedial / Susulan"}
                  >
                    <GitBranch size={10} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>{row._childCount} Sesi Remedial</span>
                    <ChevronDown
                      size={11}
                      className={cn("transition-transform duration-200 text-amber-600/70 dark:text-amber-400/70", row._isExpanded && "rotate-180")}
                    />
                  </button>
                )}

                {row._isParent && (row._childCount || 0) >= 2 && !readOnly && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const siblings = remedialChildrenMap.get(row.id) || [];
                      if (siblings.length >= 2) {
                        setMergeSessions(siblings);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-300 cursor-pointer transition-all shadow-2xs"
                    title="Gabungkan 2 sesi remedial duplikat menjadi 1 sesi (ambil nilai tertinggi)"
                  >
                    <GitMerge size={10} className="shrink-0" />
                    <span>Gabungkan</span>
                  </button>
                )}

                {isProktorDuty && (
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                    title="Anda ditugaskan sebagai Proktor Teknis pada sesi ujian ini"
                  >
                    <ShieldCheck size={9} />
                    <span>Tugas Proktor</span>
                  </span>
                )}
                {isPengawasDuty && (
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                    title="Anda ditugaskan sebagai Pengawas Ruang pada sesi ujian ini"
                  >
                    <ShieldCheck size={9} />
                    <span>Tugas Pengawas</span>
                  </span>
                )}
                {isOwner && autoRapor && slotLabel && (
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60"
                    title={`Nilai otomatis ditransfer ke kolom ${slotLabel} di e-Rapor`}
                  >
                    <ArrowRightLeft size={9} />
                    <span>Auto → {slotLabel}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 flex-wrap">
                {!guruId && (
                  <>
                    <span className="font-mono">{row.BankSoal?.kode_bank || '-'}</span>
                    {(ruangUjian || pengawas1Nama || proktorNama) && <span>•</span>}
                  </>
                )}
                {ruangUjian && (
                  <span className="text-slate-500 font-medium">{ruangUjian}</span>
                )}
                {(pengawas1Nama || proktorNama) && (
                  <>
                    {ruangUjian && <span>•</span>}
                    <span className="text-slate-500 truncate max-w-[220px]" title={`Pengawas: ${pengawas1Nama || '-'} | Proktor: ${proktorNama || '-'}`}>
                      Pengawas: {pengawas1Nama || proktorNama}
                    </span>
                  </>
                )}
              </div>
            </div>
          );
        },
      },
      ...(guruId
        ? [
            {
              key: 'kelas',
              title: 'Kelas',
              label: 'Kelas',
              className: 'w-[10%] text-center',
              render: (_val: unknown, row: CbtJadwalUjian) => {
                const cfg = (row.setting_keamanan as any) || {};
                let kelasLabel: string = cfg.rombel_nama || cfg.kelas_nama || '';
                if (!kelasLabel) {
                  // Ambil grup terakhir dalam kurung yang berisi nama kelas, mis. "(X AKL 1 - R.01)" -> "X AKL 1"
                  const matches = Array.from(String(row.nama_sesi || '').matchAll(/\(([^)]+)\)/g));
                  const lastMatch = matches.length > 0 ? matches[matches.length - 1][1] : '';
                  if (lastMatch) {
                    kelasLabel = lastMatch.split(/\s*-\s*/)[0].trim();
                  }
                }
                if (!kelasLabel && row.BankSoal?.tingkat) {
                  kelasLabel = `Kelas ${row.BankSoal.tingkat}`;
                }
                return kelasLabel ? (
                  <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-lg text-[11px] font-black bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700">
                    {kelasLabel}
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">-</span>
                );
              },
            },
          ]
        : [
            {
              key: 'mapel',
              title: 'Mata Pelajaran',
              label: 'Mata Pelajaran',
              className: 'min-w-[170px]',
              render: (_val: unknown, row: CbtJadwalUjian) => {
                const badge = row.kolaborasi_badge || row.BankSoal?.kolaborasi_badge;
                const unitNama = row.BankSoal?.UnitPengajaran?.nama_unit;
                const mapelLabel =
                  row.display_mapel ||
                  row.BankSoal?.display_mapel ||
                  row.BankSoal?.Mapel?.nama_mapel ||
                  '-';
                return (
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-xs text-indigo-600 dark:text-indigo-400 line-clamp-1">
                        {mapelLabel}
                      </span>
                      {badge && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                          {badge}
                        </span>
                      )}
                      {unitNama && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                          Unit
                        </span>
                      )}
                    </div>
                    {row.BankSoal?.tingkat && (
                      <span className="text-[10px] font-bold text-slate-400">
                        Kelas {row.BankSoal.tingkat}
                      </span>
                    )}
                  </div>
                );
              },
            },
          ]),
      {
        key: 'token',
        title: 'Token Masuk',
        label: 'Token Masuk',
        className: guruId ? 'w-[12%] text-center' : 'min-w-[130px] text-center',
        render: (_val: unknown, row: any) => {
          if (row._isChildRow && row.setting_keamanan?.tokenless) {
            return (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                <span>Bebas Token</span>
              </span>
            );
          }
          return (
            <div className="inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700">
              <span className="font-mono text-xs font-black tracking-widest text-indigo-700 dark:text-indigo-300">
                {row.token_ujian}
              </span>
              <button
                type="button"
                onClick={() => handleCopyToken(row.token_ujian)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors p-0.5 cursor-pointer"
                title="Salin Token"
                aria-label={`Salin token ${row.token_ujian}`}
              >
                {copiedToken === row.token_ujian ? (
                  <Check size={13} className="text-emerald-500" />
                ) : (
                  <Copy size={13} />
                )}
              </button>
            </div>
          );
        },
      },
      {
        key: 'status',
        title: 'Status Sesi',
        label: 'Status Sesi',
        className: guruId ? 'w-[13%] text-center' : 'min-w-[130px] text-center',
        render: (_val: unknown, row: CbtJadwalUjian) => {
          if (row.status === 'ACTIVE') {
            return (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping shrink-0" />
                <span>AKTIF (BERJALAN)</span>
              </span>
            );
          }
          if (row.status === 'PAUSED') {
            return (
              <Badge variant="warning" className="text-[10px] font-bold">
                DIJEDA
              </Badge>
            );
          }
          if (row.status === 'COMPLETED') {
            return (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 shadow-2xs">
                <CheckCircle size={11} className="stroke-[2.5] text-emerald-600 dark:text-emerald-400" />
                <span>SELESAI</span>
              </span>
            );
          }
          return (
            <Badge variant="outline" className="text-[10px] font-bold">
              DRAFT
            </Badge>
          );
        },
      },
      {
        key: 'waktu',
        title: 'Jadwal & Durasi',
        label: 'Jadwal & Durasi',
        className: guruId ? 'w-[14%]' : 'min-w-[190px]',
        render: (_val: unknown, row: CbtJadwalUjian) => {
          const tgl = new Date(row.tanggal_mulai);
          const tz = getTimezone();
          const tzLabel = getTimezoneLabel(tz);
          const jamMulai = formatLocalTimeFromISO(row.tanggal_mulai);
          const jamSelesai = formatLocalTimeFromISO(row.tanggal_selesai);
          return (
            <div className="space-y-0.5 text-xs">
              <div className="font-semibold text-slate-700 dark:text-slate-300">
                {tgl.toLocaleDateString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  timeZone: tz,
                })}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Clock size={11} className="shrink-0" />
                <span>
                  {jamMulai && jamSelesai ? `${jamMulai}–${jamSelesai} ${tzLabel} • ` : ''}
                  {row.durasi_menit} mnt
                </span>
              </div>
            </div>
          );
        },
      },
      {
        key: 'peserta',
        title: 'Peserta',
        label: 'Peserta',
        className: guruId ? 'w-[7%] text-center' : 'min-w-[110px] text-center',
        render: (_val: unknown, row: any) => {
          if (row._isChildRow && row.setting_keamanan?.target_siswa_ids) {
            return (
              <span className="font-semibold text-xs text-slate-700 dark:text-slate-300">
                {row.setting_keamanan.target_siswa_ids.length} Siswa
              </span>
            );
          }
          return (
            <span className="font-bold text-xs text-slate-700 dark:text-slate-300">
              {row._count?.Peserta || 0} Siswa
            </span>
          );
        },
      },
      {
        key: 'aksi',
        title: guruId ? 'Aksi' : 'Aksi & Proctor',
        label: guruId ? 'Aksi' : 'Aksi & Proctor',
        className: guruId ? 'w-[18%] text-right' : 'min-w-[260px] text-right',
        render: (_val: unknown, row: CbtJadwalUjian) => {
          const pesertaCount = row._count?.Peserta || 0;
          const sec = (row.setting_keamanan as any) || {};
          const p1Id = sec.pengawas_1_id || sec.pengawas_1_guru_id;
          const p2Id = sec.pengawas_2_id || sec.pengawas_2_guru_id;
          const proktorId = sec.proktor_id || sec.pengawas_guru_id;

          // Pengawas Ruang atau Proktor yang resmi diploting di sesi ini
          const isAssignedProctor = Boolean(
            (currentGuruId && (p1Id === currentGuruId || p2Id === currentGuruId || proktorId === currentGuruId)) ||
            (currentUserId && (p1Id === currentUserId || p2Id === currentUserId || proktorId === currentUserId))
          );

          // Guru Pengampu Mapel Pemilik Bank Soal / Kontributor / Pembuat Jadwal ini
          const isBankContributor = Boolean(
            currentGuruId &&
            (row.BankSoal?.Kontributor?.some((c) => c.guru_id === currentGuruId) ||
              row.BankSoal?.UnitPengajaran?.guru_id === currentGuruId)
          );
          const isSubjectTeacherOwner = Boolean(
            currentGuruId &&
            (row.BankSoal?.guru_id === currentGuruId ||
              isBankContributor ||
              sec.created_by_guru_id === currentGuruId ||
              sec.guru_mapel_id === currentGuruId)
          );
          const isTeacherContext = Boolean(guruId || currentGuruId);

          const isSessionUsed = row.status !== 'DRAFT' || pesertaCount > 0;

          // Live Monitoring: Panitia, Pengawas Ruang resmi, atau Guru Mapel pemilik soal (Mode Spectator)
          const canOpenMonitor = isPrivilegedPanitia || isAssignedProctor || isSubjectTeacherOwner || isSessionUsed;

          const upperSessionName = String(row.nama_sesi || '').toUpperCase();
          const isRemedialOrSusulanRow = Boolean(
            row._isChildRow ||
            (row.setting_keamanan as any)?.is_remedial ||
            (row.setting_keamanan as any)?.parent_jadwal_id ||
            upperSessionName.includes('REMEDIAL') ||
            upperSessionName.includes('SUSULAN')
          );

          // KONTROL OPERASIONAL SESI (JEDA, SELESAIKAN, AKTIFKAN, REGENERATE TOKEN):
          // - Pada Mode Orkestrasi Massal (sesi induk): HANYA Panitia CBT / Admin resmi di tingkat manajemen sekolah.
          // - Pada Mode Mandiri Harian (KBM Normal): Guru pengampu mapel pemilik soal berhak mengontrol sesi buatannya.
          // - Pada Sesi Remedial / Susulan: Guru pengampu mapel berhak penuh mengontrol sesi remedial buatannya
          //   (Aktifkan, Tunda/Jeda, Selesaikan, Regenerate Token).
          const canControlSession = !readOnly && (
            (isPrivilegedPanitia && !guruId) ||
            (isMandiri && isSubjectTeacherOwner) ||
            (isRemedialOrSusulanRow && (isSubjectTeacherOwner || isTeacherContext))
          );

          // Transfer Nilai ke Rapor: Guru Pengampu Mapel (Sesi Utama maupun Remedial/Susulan) atau Panitia, ketika sesi aktif/selesai & ada peserta
          const canTransferRapor = !readOnly && (isPrivilegedPanitia || isSubjectTeacherOwner || isTeacherContext) && isSessionUsed;

          // Penerbitan Remedial CBT:
          // Hak Prerogatif Guru Pengampu Mapel (atau Panitia) pada Sesi Utama (bukan anak remedial) yang aktif/selesai & ada peserta
          const canPublishRemedial =
            !readOnly &&
            !row._isChildRow &&
            !(row.setting_keamanan as any)?.is_remedial &&
            (isPrivilegedPanitia || isSubjectTeacherOwner || isTeacherContext) &&
            (row.status === 'ACTIVE' || row.status === 'COMPLETED') &&
            pesertaCount > 0;

          // Edit & Hapus Jadwal (Full Panitia Form):
          // - Panitia berhak mengedit/menghapus seluruh sesi
          // - Guru Mapel pembuat soal HANYA berhak jika sesi MASIH DRAFT MURNI (belum diaktifkan & belum ada peserta)
          const canEditSchedule = !readOnly && (
            isPrivilegedPanitia ||
            (isSubjectTeacherOwner && !isTeacherLocked && row.status === 'DRAFT' && pesertaCount === 0)
          );

          // Edit Sesi Remedial / Susulan (Khusus Guru Pengampu Mapel):
          // Sesi utama/orkestrasi tetap terkunci dari edit guru; khusus sesi remedial/susulan yang dibuat guru sendiri
          // diizinkan diedit (tanggal, jam, durasi, nama sesi, kebijakan nilai) meski status sudah ACTIVE/COMPLETED.
          const canEditRemedialSession =
            !readOnly &&
            !canEditSchedule &&
            isRemedialOrSusulanRow &&
            (isSubjectTeacherOwner || isTeacherContext);

          return (
            <div className="flex items-center justify-end gap-1 flex-nowrap" onClick={(e) => e.stopPropagation()}>
              {/* Live Monitoring Button: Tampil ketika sesi sudah diaktifkan/digunakan atau bagi Guru Pengawas/Proktor yang diploting */}
              {canOpenMonitor && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleOpenMonitor(row.id)}
                  className="text-xs h-7 px-2 text-indigo-600 border-indigo-200 dark:border-indigo-800 font-bold bg-indigo-50/50 hover:bg-indigo-100"
                  title="Monitoring Peserta & Token Ujian Real-time"
                >
                  <Activity size={13} className="mr-1" />
                  <span>Monitor</span>
                </Button>
              )}

              {/* Transfer Nilai ke e-Rapor (Hanya untuk Guru Pengampu Mapel / Admin ketika sesi aktif/selesai & ada peserta) */}
              {canTransferRapor && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedJadwal(row);
                    setIsTransferModalOpen(true);
                  }}
                  className="text-xs h-7 px-2 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 font-bold bg-indigo-50/60 hover:bg-indigo-100 cursor-pointer"
                  title="Transfer Nilai Hasil CBT ke Slot Rapor (SUM 1, SUM 2, SUM 3, SUM 4, SUM AKHIR)"
                >
                  <ArrowRightLeft size={12} className="mr-1" />
                  <span>Transfer Rapor</span>
                </Button>
              )}

              {/* Rekap Historis Before -> After khusus Sesi Remedial/Susulan */}
              {(row._isChildRow ||
                Boolean((row.setting_keamanan as any)?.is_remedial) ||
                row.nama_sesi?.toUpperCase().startsWith('[REMEDIAL')) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setHistoryRemedialId(row.id)}
                  className="text-xs font-semibold h-7 px-2 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                  title="Lihat Rekap Historis Nilai Before (Ujian Utama) -> After (Remedial)"
                >
                  <History size={12} className="mr-1" />
                  <span>Historis</span>
                </Button>
              )}

              {/* Edit & Hapus Sesi Remedial / Susulan khusus Guru Pembuat Sesi */}
              {canEditRemedialSession && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditRemedialJadwal(row)}
                    className="text-xs font-semibold h-7 px-2 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 bg-amber-50/70 hover:bg-amber-100 dark:bg-amber-950/40 cursor-pointer"
                    title="Edit Tanggal, Jam, Durasi & Pengaturan Sesi Remedial/Susulan"
                  >
                    <Edit2 size={12} className="mr-1" />
                    <span>Edit</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeleteJadwal(row, { remedialOnly: true })}
                    disabled={deleteMutation.isPending}
                    className="text-xs h-7 px-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    title="Hapus Sesi Remedial/Susulan"
                  >
                    <Trash2 size={12} />
                  </Button>
                </>
              )}

              {/* Penerbitan Sesi Remedial CBT (Khusus Guru Pengampu Mapel di Tab Sesi Binaan) */}
              {canPublishRemedial && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setRemedialJadwal(row);
                    setIsRemedialModalOpen(true);
                  }}
                  className="text-xs h-7 px-2 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700 font-bold bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 cursor-pointer"
                  title="Terbitkan Sesi Ujian Remedial CBT untuk Siswa Belum Tuntas"
                >
                  <Sparkles size={12} className="mr-1 text-amber-600 dark:text-amber-400" />
                  <span>Remedial</span>
                </Button>
              )}

              {/* Sesi Controls (Guru Pengampu / Kurikulum / Proktor yang Diploting) */}
              {canControlSession && (
                <>
                  {row.status === 'DRAFT' || row.status === 'PAUSED' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleActivate(row)}
                      className="text-xs h-7 px-2 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 font-bold"
                      title="Aktifkan Sesi Ujian"
                    >
                      <Play size={13} className="mr-1" />
                      <span>Aktifkan</span>
                    </Button>
                  ) : row.status === 'ACTIVE' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => pauseMutation.mutate(row.id)}
                      className="text-xs h-7 px-2 text-amber-600 hover:text-amber-700 hover:bg-amber-50"
                      title="Jeda Sesi Ujian"
                    >
                      <Pause size={13} className="mr-1" />
                      <span>Jeda</span>
                    </Button>
                  ) : null}

                  {row.status === 'ACTIVE' && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleComplete(row)}
                      className="text-xs h-7 px-2 text-slate-600 hover:text-slate-900"
                      title="Selesaikan Sesi Ujian"
                    >
                      <CheckCircle size={13} className="mr-1" />
                      <span>Selesai</span>
                    </Button>
                  )}

                  {/* Regenerate Token */}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => regenerateTokenMutation.mutate(row.id)}
                    className="text-xs h-7 px-1.5 text-slate-500 hover:text-slate-800"
                    title="Generate Ulang Token Ujian"
                  >
                    <RotateCw size={12} />
                  </Button>
                </>
              )}

              {/* Cetak Berita Acara (Tersedia bagi Pengampu, Pengawas Ruang, maupun Proktor) */}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedJadwal(row);
                  setIsPrintModalOpen(true);
                }}
                className="text-xs h-7 px-2 text-slate-600 hover:text-slate-900"
                title="Cetak Berita Acara Pelaksanaan Ujian"
              >
                <Printer size={13} />
              </Button>

              {canEditSchedule && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSelectedJadwal(row);
                      setIsFormModalOpen(true);
                    }}
                    className="text-xs h-7 px-1.5 text-slate-500 hover:text-slate-800"
                    title="Edit Jadwal"
                  >
                    <Edit2 size={12} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeleteJadwal(row)}
                    disabled={deleteMutation.isPending}
                    className="text-xs h-7 px-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Hapus Jadwal Ujian"
                  >
                    <Trash2 size={12} />
                  </Button>
                </>
              )}
            </div>
          );
        },
      },
    ],
    [
      copiedToken,
      readOnly,
      guruId,
      currentGuruId,
      currentUserId,
      isPrivilegedPanitia,
      isTeacherLocked,
      isMandiri,
      onNavigateMonitor,
    ]
  );

  // Jika pengguna mengklik tombol Monitor dan CbtJadwalView tidak menerima onNavigateMonitor eksternal,
  // tampilkan CbtProctorMonitoringView secara inline
  if (internalMonitorJadwalId) {
    return (
      <CbtProctorMonitoringView
        initialJadwalId={internalMonitorJadwalId}
        guruId={currentGuruId}
        allowTeacherTransfer={!readOnly && Boolean(currentGuruId || isPrivilegedPanitia)}
        onBack={() => setInternalMonitorJadwalId(null)}
      />
    );
  }

  if (isOrchestratorOpen) {
    return (
      <div className="space-y-3">
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsOrchestratorOpen(false)}
            className="text-xs h-8 px-3 font-bold"
          >
            ← Kembali ke Tabel Jadwal Ujian
          </Button>
        </div>
        <CbtPanitiaOrchestratorView />
      </div>
    );
  }

  return (
    <div className="space-y-4 w-full max-w-full min-w-0">
      <AcademicFilterToolbar
        {...filter.toolbarProps}
        extraActions={
          isPrivilegedPanitia && !readOnly ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsOrchestratorOpen(true)}
              className="text-xs h-9 px-3.5 font-bold text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 bg-indigo-50/70 hover:bg-indigo-100"
              title="Rangkai Jadwal Serentak & Ploting Pengawas Ruang Secara Massal"
            >
              <span>Orkestrasi &amp; Ploting Pengawas</span>
            </Button>
          ) : undefined
        }
        onAdd={
          !readOnly && !isTeacherLocked
            ? () => {
                setSelectedJadwal(null);
                setIsFormModalOpen(true);
              }
            : undefined
        }
        addLabel={isTeacherLocked ? undefined : "Jadwalkan Ujian"}
        className="shadow-2xs"
      />

      {/* Lock Notice jika Guru dibatasi dalam Mode Orkestrasi */}
      {isTeacherLocked && (
        <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-300 text-xs flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Lock size={14} className="text-indigo-600 shrink-0" />
            <span>
              <strong>Mode Orkestrasi Aktif ({eventName}):</strong> Pembuatan sesi baru dikelola terpusat oleh Panitia CBT.
            </span>
          </div>
          <Badge variant="outline" className="text-[10px] bg-indigo-100 text-indigo-700 border-indigo-300 font-bold">
            Jadwal Terpusat Panitia
          </Badge>
        </div>
      )}

      {/* Info Banner jika sedang berada dalam Mode Mandiri Harian (KBM Normal) */}
      {Boolean(guruId) && !isTeacherLocked && isMandiri && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              <strong>Mode Ujian Mandiri Harian Aktif ({eventName}):</strong> Anda dapat membuat bank soal dan menjadwalkan ujian harian/kuis untuk kelas binaan secara mandiri.
            </span>
          </div>
          <Badge variant="outline" className="text-[10px] bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 font-bold">
            KBM Normal • Bebas Jadwal
          </Badge>
        </div>
      )}

      {/* Filter Kategori: Sesi Utama vs Sesi Remedial Bertingkat */}
      {totalRemedialCount > 0 && (
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-2xl w-fit border border-slate-200/60 dark:border-slate-700/60 shadow-2xs">
          <button
            type="button"
            onClick={() => setSessionFilter('all')}
            className={cn(
              'px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5',
              sessionFilter === 'all'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            )}
          >
            <span>Semua Sesi</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 dark:bg-slate-700 font-bold">
              {items.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSessionFilter('main')}
            className={cn(
              'px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5',
              sessionFilter === 'main'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            )}
          >
            <span>Sesi Utama</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 dark:bg-slate-700 font-bold">
              {totalMainCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSessionFilter('remedial')}
            className={cn(
              'px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5',
              sessionFilter === 'remedial'
                ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-2xs font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            )}
          >
            <Sparkles size={12} className="text-amber-500" />
            <span>Sesi Remedial</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300 font-bold">
              {totalRemedialCount}
            </span>
          </button>
        </div>
      )}

      {isMobile ? (
        <MobileAcademicList
          title="Jadwal Ujian CBT"
          data={displayData}
          loading={isLoading}
          totalItems={pagination?.totalItems || 0}
          emptyMessage="Belum ada jadwal ujian dibuat"
          renderCard={(item: any) => {
            if (item._isChildRow) {
              const isSusulanChild = (item.nama_sesi || '').toLowerCase().includes('susulan');
              const targetCount = item.setting_keamanan?.target_siswa_ids?.length || (item as any)._count?.Peserta || 0;
              const childPesertaCount = (item as any)._count?.Peserta || 0;
              const canTransferChildRapor = !readOnly && (item.status !== 'DRAFT' || childPesertaCount > 0);
              return (
                <div
                  key={item.id}
                  onClick={() => handleOpenMonitor(item.id)}
                  className="ml-3 sm:ml-5 p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/90 dark:border-slate-800 border-l-2 border-l-indigo-500 shadow-2xs space-y-2 cursor-pointer transition-all active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/80">
                        <CornerDownRight size={9} />
                        <span>{isSusulanChild ? 'Remedial & Susulan' : 'Sesi Remedial'}</span>
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                        {targetCount} Siswa Terdaftar
                      </span>
                    </div>
                    <Badge
                      variant={item.status === 'ACTIVE' || item.status === 'COMPLETED' ? 'success' : item.status === 'PAUSED' ? 'warning' : 'outline'}
                      className="text-[10px] font-bold"
                    >
                      {item.status === 'COMPLETED' ? 'SELESAI' : item.status}
                    </Badge>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                      {item.nama_sesi}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.BankSoal?.judul || item.display_mapel} • {item.durasi_menit} Menit
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/60 dark:border-slate-800/50 text-[11px]">
                    <span className="text-slate-600 dark:text-slate-400 font-medium">
                      {item.setting_keamanan?.tokenless ? 'Bebas Token' : `Token: ${item.token_ujian}`}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                      {canTransferChildRapor && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedJadwal(item);
                            setIsTransferModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold text-[11px]"
                        >
                          <ArrowRightLeft size={11} />
                          <span>Transfer Rapor</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setHistoryRemedialId(item.id);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold text-[11px]"
                      >
                        <History size={11} />
                        <span>Historis</span>
                      </button>
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditRemedialJadwal(item);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 font-bold text-[11px]"
                          >
                            <Edit2 size={11} />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteJadwal(item, { remedialOnly: true });
                            }}
                            disabled={deleteMutation.isPending}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 font-bold text-[11px]"
                            title="Hapus Sesi Remedial"
                          >
                            <Trash2 size={11} />
                          </button>
                        </>
                      )}
                      <span className="text-indigo-600 dark:text-indigo-400 font-bold text-xs flex items-center gap-1">
                        Buka Monitor ➔
                      </span>
                    </div>
                  </div>
                </div>
              );
            }

            // ── REGULAR PARENT EXAM SESSION CARD (MOBILE) ──
            const pesertaCount = item._count?.Peserta || 0;
            const sec = (item.setting_keamanan as any) || {};
            const p1Id = sec.pengawas_1_id || sec.pengawas_1_guru_id;
            const p2Id = sec.pengawas_2_id || sec.pengawas_2_guru_id;
            const proktorId = sec.proktor_id || sec.pengawas_guru_id;

            const isAssignedProctor = Boolean(
              (currentGuruId && (p1Id === currentGuruId || p2Id === currentGuruId || proktorId === currentGuruId)) ||
              (currentUserId && (p1Id === currentUserId || p2Id === currentUserId || proktorId === currentUserId))
            );

            const isBankContributorMobile = Boolean(
              currentGuruId &&
              (item.BankSoal?.Kontributor?.some((c: any) => c.guru_id === currentGuruId) ||
                item.BankSoal?.UnitPengajaran?.guru_id === currentGuruId)
            );
            const isSubjectTeacherOwner = Boolean(
              currentGuruId &&
              (item.BankSoal?.guru_id === currentGuruId ||
                isBankContributorMobile ||
                sec.created_by_guru_id === currentGuruId ||
                sec.guru_mapel_id === currentGuruId)
            );
            const isTeacherContextMobile = Boolean(guruId || currentGuruId);

            const isRemedialOrSusulanMobile = Boolean(
              item._isChildRow ||
              sec.is_remedial ||
              sec.parent_jadwal_id ||
              String(item.nama_sesi || '').toUpperCase().includes('REMEDIAL') ||
              String(item.nama_sesi || '').toUpperCase().includes('SUSULAN')
            );

            const isSessionUsed = item.status !== 'DRAFT' || pesertaCount > 0;
            const canOpenMonitor = isPrivilegedPanitia || isAssignedProctor || isSubjectTeacherOwner || isSessionUsed;
            const canControlSession = !readOnly && (
              (isPrivilegedPanitia && !guruId) ||
              (isMandiri && isSubjectTeacherOwner) ||
              (isRemedialOrSusulanMobile && (isSubjectTeacherOwner || isTeacherContextMobile))
            );
            const canTransferRapor = !readOnly && (isPrivilegedPanitia || isSubjectTeacherOwner || isTeacherContextMobile) && isSessionUsed;
            const canPublishRemedial =
              !readOnly &&
              !item._isChildRow &&
              !(item.setting_keamanan as any)?.is_remedial &&
              (isPrivilegedPanitia || isSubjectTeacherOwner || isTeacherContextMobile) &&
              (item.status === 'ACTIVE' || item.status === 'COMPLETED') &&
              pesertaCount > 0;

            const tgl = new Date(item.tanggal_mulai);
            const tz = getTimezone();
            const tzLabel = getTimezoneLabel(tz);
            const jamMulai = formatLocalTimeFromISO(item.tanggal_mulai);
            const jamSelesai = formatLocalTimeFromISO(item.tanggal_selesai);
            const mapelLabel =
              item.BankSoal?.MataPelajaran?.nama_mapel ||
              item.display_mapel ||
              item.BankSoal?.display_mapel ||
              item.BankSoal?.Mapel?.nama_mapel ||
              '-';

            return (
              <div
                key={item.id}
                className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs space-y-3 transition-all"
              >
                {/* Header: Mapel & Status Badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="font-bold text-xs text-indigo-600 dark:text-indigo-400 line-clamp-1">
                      {mapelLabel}
                    </span>
                    <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 line-clamp-2 mt-0.5">
                      {item.nama_sesi}
                    </h4>
                    {item.deskripsi_ruang && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {item.deskripsi_ruang}
                      </p>
                    )}
                  </div>

                  {/* Status Badge */}
                  <div className="shrink-0">
                    {item.status === 'ACTIVE' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping shrink-0" />
                        <span>AKTIF</span>
                      </span>
                    ) : item.status === 'COMPLETED' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 shadow-2xs">
                        <CheckCircle size={10} className="stroke-[2.5] text-emerald-600 dark:text-emerald-400" />
                        <span>SELESAI</span>
                      </span>
                    ) : item.status === 'PAUSED' ? (
                      <Badge variant="warning" className="text-[10px] font-bold">
                        DIJEDA
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] font-bold">
                        DRAFT
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Meta Grid: Token, Peserta, Tanggal */}
                <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800/60 text-xs">
                  {/* Token Masuk */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">Token:</span>
                    <div className="inline-flex items-center gap-1">
                      <span className="font-mono text-xs font-black tracking-wider text-indigo-700 dark:text-indigo-300">
                        {item.token_ujian || '-'}
                      </span>
                      {item.token_ujian && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyToken(item.token_ujian);
                          }}
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-0.5 cursor-pointer"
                          title="Salin Token"
                        >
                          {copiedToken === item.token_ujian ? (
                            <Check size={12} className="text-emerald-500" />
                          ) : (
                            <Copy size={12} />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Peserta */}
                  <div className="flex items-center justify-end gap-1.5 text-slate-600 dark:text-slate-300">
                    <Users size={12} className="text-slate-400 shrink-0" />
                    <span className="font-bold">{pesertaCount} Siswa</span>
                  </div>

                  {/* Jadwal & Durasi */}
                  <div className="col-span-2 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/50 dark:border-slate-700/50">
                    <Clock size={11} className="shrink-0 text-slate-400" />
                    <span>
                      {tgl.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: tz })}
                      {jamMulai && jamSelesai ? ` • ${jamMulai}–${jamSelesai} ${tzLabel}` : ''} • {item.durasi_menit} mnt
                    </span>
                  </div>
                </div>

                {/* Sub-sesi Remedial / Susulan Expander */}
                {item._isParent && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleExpandParent(item.id);
                    }}
                    className={cn(
                      "w-full flex items-center justify-between p-2 rounded-xl text-xs font-bold cursor-pointer border transition-all",
                      item._isExpanded
                        ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      <GitBranch size={12} className="text-amber-600 dark:text-amber-400" />
                      <span>{item._childCount} Sesi Remedial</span>
                    </div>
                    {item._isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                )}

                {item._isParent && (item._childCount || 0) >= 2 && !readOnly && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const siblings = remedialChildrenMap.get(item.id) || [];
                      if (siblings.length >= 2) {
                        setMergeSessions(siblings);
                      }
                    }}
                    className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60"
                  >
                    <GitMerge size={12} />
                    <span>Gabungkan (Merge) Sesi Remedial Duplikat</span>
                  </button>
                )}

                {/* Action Buttons Footer */}
                <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100 dark:border-slate-800 flex-wrap">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedJadwal(item);
                        setIsPrintModalOpen(true);
                      }}
                      className="text-xs h-7 px-2 text-slate-600 hover:text-slate-900"
                      title="Cetak Berita Acara"
                    >
                      <Printer size={13} className="mr-1" />
                      <span>Cetak</span>
                    </Button>

                    {canControlSession && item.status === 'ACTIVE' && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleComplete(item)}
                        className="text-xs h-7 px-2 text-slate-600 hover:text-slate-900"
                      >
                        <CheckCircle size={13} className="mr-1" />
                        <span>Selesai</span>
                      </Button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto">
                    {canTransferRapor && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelectedJadwal(item);
                          setIsTransferModalOpen(true);
                        }}
                        className="text-xs h-7 px-2 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 font-bold bg-indigo-50/60 hover:bg-indigo-100"
                      >
                        <ArrowRightLeft size={12} className="mr-1" />
                        <span>Transfer Rapor</span>
                      </Button>
                    )}

                    {(item._isChildRow ||
                      Boolean((item.setting_keamanan as any)?.is_remedial) ||
                      item.nama_sesi?.toUpperCase().startsWith('[REMEDIAL')) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setHistoryRemedialId(item.id);
                        }}
                        className="text-xs h-7 px-2 font-bold border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 hover:bg-emerald-100"
                      >
                        <History size={12} className="mr-1" />
                        <span>Historis</span>
                      </Button>
                    )}

                    {!readOnly &&
                      (item._isChildRow ||
                        Boolean((item.setting_keamanan as any)?.is_remedial) ||
                        Boolean((item.setting_keamanan as any)?.parent_jadwal_id) ||
                        String(item.nama_sesi || '').toUpperCase().includes('REMEDIAL') ||
                        String(item.nama_sesi || '').toUpperCase().includes('SUSULAN')) &&
                      (isPrivilegedPanitia || isSubjectTeacherOwner || isTeacherContextMobile) && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditRemedialJadwal(item);
                          }}
                          className="text-xs h-7 px-2 font-bold border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 bg-amber-50/70 hover:bg-amber-100 dark:bg-amber-950/40"
                        >
                          <Edit2 size={12} className="mr-1" />
                          <span>Edit</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteJadwal(item, { remedialOnly: true });
                          }}
                          disabled={deleteMutation.isPending}
                          className="text-xs h-7 px-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Hapus Sesi Remedial/Susulan"
                        >
                          <Trash2 size={12} />
                        </Button>
                      </>
                    )}

                    {canPublishRemedial && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setRemedialJadwal(item);
                          setIsRemedialModalOpen(true);
                        }}
                        className="text-xs h-7 px-2 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700 font-bold bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40"
                      >
                        <Sparkles size={12} className="mr-1 text-amber-600 dark:text-amber-400" />
                        <span>Remedial</span>
                      </Button>
                    )}

                    {canOpenMonitor && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => handleOpenMonitor(item.id)}
                        className="text-xs h-7 px-2.5 font-bold"
                      >
                        <Activity size={12} className="mr-1" />
                        <span>Monitor</span>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          }}
          pagination={{
            currentPage: page,
            totalPages: pagination?.totalPages || 1,
            totalItems: pagination?.totalItems || 0,
            itemsPerPage: limit,
            onPageChange: setPage,
            onLimitChange: setLimit,
          }}
          onItemClick={(item) => handleOpenMonitor(item.id)}
        />
      ) : guruId && groupedDisplayData.length > 0 ? (
        <div className="space-y-4">
          {groupedDisplayData.map((group, groupIdx) => {
            const isCollapsed = collapsedMapels.has(group.mapelName);
            const MAPEL_THEMES = [
              {
                wrapper: 'border-indigo-200/90 dark:border-indigo-800/70 border-l-4 border-l-indigo-500',
                header: 'bg-indigo-50/75 dark:bg-indigo-950/35 border-indigo-200/70 dark:border-indigo-800/60 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/50',
                icon: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
                title: 'text-indigo-950 dark:text-indigo-100',
                badge: 'bg-white dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
              },
              {
                wrapper: 'border-emerald-200/90 dark:border-emerald-800/70 border-l-4 border-l-emerald-500',
                header: 'bg-emerald-50/75 dark:bg-emerald-950/35 border-emerald-200/70 dark:border-emerald-800/60 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50',
                icon: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
                title: 'text-emerald-950 dark:text-emerald-100',
                badge: 'bg-white dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
              },
              {
                wrapper: 'border-sky-200/90 dark:border-sky-800/70 border-l-4 border-l-sky-500',
                header: 'bg-sky-50/75 dark:bg-sky-950/35 border-sky-200/70 dark:border-sky-800/60 hover:bg-sky-100/70 dark:hover:bg-sky-950/50',
                icon: 'bg-sky-600 text-white border-sky-600 shadow-xs',
                title: 'text-sky-950 dark:text-sky-100',
                badge: 'bg-white dark:bg-sky-950/80 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
              },
              {
                wrapper: 'border-amber-200/90 dark:border-amber-800/70 border-l-4 border-l-amber-500',
                header: 'bg-amber-50/75 dark:bg-amber-950/35 border-amber-200/70 dark:border-amber-800/60 hover:bg-amber-100/70 dark:hover:bg-amber-950/50',
                icon: 'bg-amber-600 text-white border-amber-600 shadow-xs',
                title: 'text-amber-950 dark:text-amber-100',
                badge: 'bg-white dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
              },
              {
                wrapper: 'border-rose-200/90 dark:border-rose-800/70 border-l-4 border-l-rose-500',
                header: 'bg-rose-50/75 dark:bg-rose-950/35 border-rose-200/70 dark:border-rose-800/60 hover:bg-rose-100/70 dark:hover:bg-rose-950/50',
                icon: 'bg-rose-600 text-white border-rose-600 shadow-xs',
                title: 'text-rose-950 dark:text-rose-100',
                badge: 'bg-white dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
              },
              {
                wrapper: 'border-violet-200/90 dark:border-violet-800/70 border-l-4 border-l-violet-500',
                header: 'bg-violet-50/75 dark:bg-violet-950/35 border-violet-200/70 dark:border-violet-800/60 hover:bg-violet-100/70 dark:hover:bg-violet-950/50',
                icon: 'bg-violet-600 text-white border-violet-600 shadow-xs',
                title: 'text-violet-950 dark:text-violet-100',
                badge: 'bg-white dark:bg-violet-950/80 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800',
              },
            ];
            const theme = MAPEL_THEMES[groupIdx % MAPEL_THEMES.length];
            return (
              <div
                key={group.mapelName}
                className={cn(
                  'overflow-hidden rounded-xl border bg-white dark:bg-slate-900 shadow-2xs',
                  theme.wrapper
                )}
              >
                <button
                  type="button"
                  onClick={() => toggleMapelGroup(group.mapelName)}
                  className={cn(
                    'w-full px-4 py-2.5 border-b flex items-center justify-between gap-3 transition-colors cursor-pointer',
                    theme.header
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={cn('p-1.5 rounded-lg border shrink-0', theme.icon)}>
                      <BookOpen size={14} />
                    </span>
                    <span className={cn('text-xs sm:text-sm font-black truncate', theme.title)}>
                      {group.mapelName}
                    </span>
                    <Badge variant="outline" className={cn('text-[10px] font-bold px-2 py-0.5', theme.badge)}>
                      {group.rows.length} Sesi
                    </Badge>
                    {group.remedialCount > 0 && (
                      <Badge
                        variant="outline"
                        className="text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700 gap-1"
                      >
                        <Sparkles size={10} className="text-amber-600 dark:text-amber-400" />
                        <span>{group.remedialCount} Remedial</span>
                      </Badge>
                    )}
                  </div>
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">
                    {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                  </span>
                </button>
                {!isCollapsed && (
                  <Table
                    data={group.rows}
                    columns={columns}
                    loading={false}
                    hoverable={true}
                    className="[&_table]:table-fixed"
                    emptyMessage="Belum ada jadwal ujian pada mapel ini"
                    selectedRowKeys={isPrivilegedPanitia && !readOnly ? selectedRowKeys : undefined}
                    onSelectedRowKeysChange={isPrivilegedPanitia && !readOnly ? setSelectedRowKeys : undefined}
                    rowClassName={(row: any) => {
                      const upperName = String(row.nama_sesi || '').toUpperCase();
                      const isRemedialRow =
                        Boolean(row._isChildRow) ||
                        Boolean((row.setting_keamanan as any)?.is_remedial) ||
                        upperName.includes('REMEDIAL');
                      const isPureSusulanRow = upperName.includes('SUSULAN') && !upperName.includes('REMEDIAL');
                      if (isPureSusulanRow) {
                        return 'bg-sky-50/80 dark:bg-sky-950/30 hover:bg-sky-100/75 dark:hover:bg-sky-950/45 transition-colors border-l-4 border-l-sky-500';
                      }
                      if (isRemedialRow) {
                        return 'bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100/75 dark:hover:bg-amber-950/45 transition-colors border-l-4 border-l-amber-500';
                      }
                      if (row._isParent && row._isExpanded) {
                        return 'bg-indigo-50/30 dark:bg-indigo-950/15';
                      }
                      return '';
                    }}
                  />
                )}
              </div>
            );
          })}
          {pagination && (pagination.totalPages || 1) > 1 && (
            <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
              <Table
                data={[]}
                columns={[]}
                loading={false}
                pagination={{
                  currentPage: page,
                  totalPages: pagination?.totalPages || 1,
                  totalItems: pagination?.totalItems || 0,
                  itemsPerPage: limit,
                  onPageChange: (newPage) => setPage(newPage),
                  onLimitChange: (newLimit) => {
                    setLimit(newLimit);
                    setPage(1);
                  },
                }}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <Table
            data={displayData}
            columns={columns}
            loading={isLoading}
            hoverable={true}
            emptyMessage="Belum ada jadwal ujian dibuat"
            selectedRowKeys={isPrivilegedPanitia && !readOnly ? selectedRowKeys : undefined}
            onSelectedRowKeysChange={isPrivilegedPanitia && !readOnly ? setSelectedRowKeys : undefined}
            rowClassName={(row: any) => {
              const upperName = String(row.nama_sesi || '').toUpperCase();
              const isRemedialRow =
                Boolean(row._isChildRow) ||
                Boolean((row.setting_keamanan as any)?.is_remedial) ||
                upperName.includes('REMEDIAL');
              const isPureSusulanRow = upperName.includes('SUSULAN') && !upperName.includes('REMEDIAL');
              if (isPureSusulanRow) {
                return 'bg-sky-50/80 dark:bg-sky-950/30 hover:bg-sky-100/75 dark:hover:bg-sky-950/45 transition-colors border-l-4 border-l-sky-500';
              }
              if (isRemedialRow) {
                return 'bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100/75 dark:hover:bg-amber-950/45 transition-colors border-l-4 border-l-amber-500';
              }
              if (row._isParent && row._isExpanded) {
                return 'bg-indigo-50/30 dark:bg-indigo-950/15';
              }
              return '';
            }}
            pagination={{
              currentPage: page,
              totalPages: pagination?.totalPages || 1,
              totalItems: pagination?.totalItems || 0,
              itemsPerPage: limit,
              onPageChange: (newPage) => setPage(newPage),
              onLimitChange: (newLimit) => {
                setLimit(newLimit);
                setPage(1);
              },
            }}
          />
        </div>
      )}

      {/* Form Modal */}
      {isFormModalOpen && (
        <CbtJadwalFormModal
          isOpen={isFormModalOpen}
          onClose={() => {
            setIsFormModalOpen(false);
            setSelectedJadwal(null);
          }}
          jadwalToEdit={selectedJadwal}
          defaultGuruId={guruId}
          initialTahunPelajaranId={(filter.values.tahunPelajaranId as string) || undefined}
          initialSemesterId={(filter.values.semesterId as string) || undefined}
          onSuccess={async () => {
            setPage(1);
            await queryClient.invalidateQueries({
              queryKey: cbtQueryKeys.jadwal(),
              exact: false,
              refetchType: 'all',
            });
          }}
        />
      )}

      {/* Berita Acara Print Modal */}
      {isPrintModalOpen && selectedJadwal && (
        <CbtBeritaAcaraPrintModal
          isOpen={isPrintModalOpen}
          onClose={() => {
            setIsPrintModalOpen(false);
            setSelectedJadwal(null);
          }}
          jadwal={selectedJadwal}
        />
      )}

      {/* Transfer Nilai ke e-Rapor Modal */}
      {isTransferModalOpen && selectedJadwal && (
        <CbtTransferNilaiModal
          isOpen={isTransferModalOpen}
          onClose={() => {
            setIsTransferModalOpen(false);
            setSelectedJadwal(null);
          }}
          jadwal={selectedJadwal}
          defaultTpId={filter.values.tahunPelajaranId}
          defaultSemesterId={filter.values.semesterId}
        />
      )}

      {/* Modal Penerbitan Remedial CBT Khusus Guru Mapel */}
      {isRemedialModalOpen && remedialJadwal && (
        <CbtRemedialModal
          isOpen={isRemedialModalOpen}
          onClose={() => {
            setIsRemedialModalOpen(false);
            setRemedialJadwal(null);
          }}
          jadwal={remedialJadwal}
          onSuccess={async () => {
            await queryClient.invalidateQueries({
              queryKey: cbtQueryKeys.jadwal(),
              exact: false,
              refetchType: 'all',
            });
          }}
        />
      )}

      {mergeSessions && mergeSessions.length >= 2 && (
        <CbtMergeRemedialModal
          isOpen={Boolean(mergeSessions)}
          onClose={() => setMergeSessions(null)}
          sessions={mergeSessions}
          onMerged={async () => {
            await queryClient.invalidateQueries({
              queryKey: cbtQueryKeys.jadwal(),
              exact: false,
              refetchType: 'all',
            });
          }}
        />
      )}

      {historyRemedialId && (
        <CbtRemedialHistoryModal
          isOpen={Boolean(historyRemedialId)}
          onClose={() => setHistoryRemedialId(null)}
          remedialJadwalId={historyRemedialId}
        />
      )}

      {editRemedialJadwal && (
        <CbtEditRemedialModal
          isOpen={Boolean(editRemedialJadwal)}
          onClose={() => setEditRemedialJadwal(null)}
          jadwal={editRemedialJadwal}
        />
      )}

      {/* Floating Bulk Action Bar */}
      {selectedRowKeys.size > 0 && isPrivilegedPanitia && !readOnly && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 dark:bg-slate-800/95 backdrop-blur-md text-white px-5 py-3 rounded-2xl shadow-2xl border border-slate-700/60 flex items-center gap-4 animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-500 text-xs font-bold text-white">
              {selectedRowKeys.size}
            </span>
            <span className="text-sm font-semibold">Sesi Ujian Terpilih</span>
          </div>
          <div className="h-4 w-px bg-slate-700" />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setSelectedRowKeys(new Set())}
              className="text-xs text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              Batalkan
            </Button>
            <Button
              type="button"
              variant="danger"
              size="xs"
              disabled={bulkDeleteMutation.isPending}
              onClick={handleBulkDeleteSelected}
              className="text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 size={13} />
              <span>
                {bulkDeleteMutation.isPending ? 'Menghapus...' : `Hapus Terpilih (${selectedRowKeys.size})`}
              </span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
});

export default CbtJadwalView;
