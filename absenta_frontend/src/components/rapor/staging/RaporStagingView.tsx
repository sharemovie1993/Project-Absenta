import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  FileSpreadsheet,
  Link as LinkIcon,
  RefreshCw,
  Eye,
  Trash2,
  CheckCircle2,
  Clock,
  BookOpen,
  ExternalLink,
  Search,
  Check,
  FolderTree,
  Layers,
  GraduationCap,
  Calendar,
  Database,
  Table as TableIcon,
  LayoutGrid,
  CheckSquare,
  RotateCcw,
} from 'lucide-react';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { AnalyticsCard } from '@/components/ui/AnalyticsCard';
import { SectionCard } from '@/components/ui/SectionCard';
import { TabSwitcher, TabOption } from '@/components/ui/TabSwitcher';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Loader } from '@/components/ui/Loader';
import { toast } from 'react-hot-toast';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/date.utils';
import {
  raporApi,
  RaporStagingItem,
  RaporStagingDetail,
  RaporPreSyncReport,
  RaporBulkPreSyncReport,
  RaporBulkSyncResponseData,
} from '@/api/rapor.api';
import { useConfirm } from '@/providers/ConfirmProvider';

// ── Lazy Loading Komponen Berat (Pilar 11 / Hardening Guard) ──
const RaporStagingFetchModal = lazy(() =>
  import('@/components/rapor/staging/RaporStagingFetchModal').then((m) => ({
    default: m.RaporStagingFetchModal,
  }))
);

const RaporStagingDetailModal = lazy(() =>
  import('@/components/rapor/staging/RaporStagingDetailModal').then((m) => ({
    default: m.RaporStagingDetailModal,
  }))
);

const RaporStagingPreSyncModal = lazy(() =>
  import('@/components/rapor/staging/RaporStagingPreSyncModal').then((m) => ({
    default: m.RaporStagingPreSyncModal,
  }))
);

const RaporStagingBackfillMasterModal = lazy(() =>
  import('@/components/rapor/staging/RaporStagingBackfillMasterModal').then((m) => ({
    default: m.RaporStagingBackfillMasterModal,
  }))
);

const RaporStagingBulkPreSyncModal = lazy(() =>
  import('@/components/rapor/staging/RaporStagingBulkPreSyncModal').then((m) => ({
    default: m.RaporStagingBulkPreSyncModal,
  }))
);

// ── Zod Schema Validation Guard (Pilar 25 / Form Security) ──
const fetchUrlsSchema = z.object({
  urls: z.array(z.string().min(10, 'Tautan tidak valid')).min(1, 'Minimal satu tautan diperlukan'),
});

// Helper penentu Tingkat Kelas dari nama rombel (X, XI, XII)
function extractTingkatKelas(namaKelas: string): string {
  const upper = (namaKelas || '').trim().toUpperCase();
  if (upper.startsWith('XII') || upper.includes('KELAS 12') || upper.includes('KELAS XII')) return 'Kelas XII';
  if (upper.startsWith('XI') || upper.includes('KELAS 11') || upper.includes('KELAS XI')) return 'Kelas XI';
  if (upper.startsWith('X') || upper.includes('KELAS 10') || upper.includes('KELAS X')) return 'Kelas X';
  return 'Lainnya';
}

// ── Kontrak Props Universal Role-Ready View (DRY Standard) ──
export interface UniversalRaporStagingViewProps {
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string;
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  onClose?: () => void;
}

export const RaporStagingView: React.FC<UniversalRaporStagingViewProps> = React.memo(function RaporStagingView({
  tahunPelajaranId: initialTpId,
  semesterId: initialSemesterId,
  kelasId: initialKelasId,
  isModal = false,
  hideLayout = false,
  readOnly = false,
  onClose,
}) {
  const queryClient = useQueryClient();
  const { confirm } = useConfirm();

  // Konteks Akademik Terpusat Terstandar
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
    enableSearch: true,
    searchDebounceMs: 300,
    initialTahunPelajaranId: initialTpId,
    initialSemesterId: initialSemesterId,
    initialKelasId: initialKelasId,
  });

  // Search & Navigation Hierarchy State
  const [localSearchQuery, setLocalSearchQuery] = useState('');
  const [selectedTahunAjaranTab, setSelectedTahunAjaranTab] = useState<string>('ALL');
  const [selectedTingkatTab, setSelectedTingkatTab] = useState<string>('ALL');
  const [selectedSemesterTab, setSelectedSemesterTab] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Modals State
  const [isFetchModalOpen, setIsFetchModalOpen] = useState(false);
  const [isBackfillMasterModalOpen, setIsBackfillMasterModalOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [preSyncTargetId, setPreSyncTargetId] = useState<string | null>(null);
  const [bulkPreSyncIds, setBulkPreSyncIds] = useState<string[] | null>(null);
  const [isRollingBack, setIsRollingBack] = useState(false);

  // ── Query: Daftar Staging Sheets dengan Caching Berstandar Industri (Pilar 31) ──
  const { data: sheets = [], isLoading } = useQuery<RaporStagingItem[]>({
    queryKey: ['rapor-staging-sheets'],
    queryFn: async () => {
      const res = await raporApi.getStagedSheets();
      return (res?.data || []) as RaporStagingItem[];
    },
    staleTime: 5 * 60 * 1000, // 5 menit fresh cache
    gcTime: 10 * 60 * 1000,
  });

  // ── Query: Detail Preview Staging Sheet ──
  const { data: previewData, isLoading: isLoadingPreview } = useQuery<RaporStagingDetail>({
    queryKey: ['rapor-staging-detail', previewId],
    queryFn: async () => {
      if (!previewId) throw new Error('ID lembar staging belum dipilih');
      const res = await raporApi.getStagedSheetDetail(previewId);
      return res?.data as RaporStagingDetail;
    },
    enabled: !!previewId,
    staleTime: 5 * 60 * 1000,
  });

  // ── Query: Laporan Kesiapan Pre-Sync Slot ──
  const { data: preSyncReport, isLoading: isLoadingPreSync } = useQuery<RaporPreSyncReport>({
    queryKey: ['rapor-staging-pre-sync', preSyncTargetId],
    queryFn: async () => {
      if (!preSyncTargetId) throw new Error('Target pre-sync belum dipilih');
      const res = await raporApi.checkPreSyncReadiness(preSyncTargetId);
      return res?.data as RaporPreSyncReport;
    },
    enabled: !!preSyncTargetId,
    staleTime: 2 * 60 * 1000,
  });

  // ── Query: Laporan Audit Mapel & Kesiapan Bulk Pre-Sync ──
  const { data: bulkPreSyncReport, isLoading: isLoadingBulkPreSync } = useQuery<RaporBulkPreSyncReport>({
    queryKey: ['rapor-staging-bulk-pre-sync', bulkPreSyncIds],
    queryFn: async () => {
      if (!bulkPreSyncIds || bulkPreSyncIds.length === 0) throw new Error('Target bulk pre-sync kosong');
      const res = await raporApi.checkBulkPreSyncReadiness(bulkPreSyncIds);
      return res?.data as RaporBulkPreSyncReport;
    },
    enabled: !!bulkPreSyncIds && bulkPreSyncIds.length > 0,
    staleTime: 60 * 1000,
  });

  // ── Mutation: Fetch & Stage Sheets ──
  const fetchMutation = useMutation({
    mutationFn: async (payload: { urls: string[]; classMappings?: Record<string, string> } | string[]) => {
      const urls = Array.isArray(payload) ? payload : payload.urls;
      const classMappings = Array.isArray(payload) ? undefined : payload.classMappings;

      const validation = fetchUrlsSchema.safeParse({ urls });
      if (!validation.success) {
        throw new Error(validation.error.errors[0]?.message || 'Validasi tautan gagal');
      }
      return await raporApi.fetchAndStageGoogleSheets(urls, classMappings);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['rapor-staging-sheets'] });
      const results = res?.data?.results || [];
      const errors = res?.data?.errors || [];

      if (results.length > 0) {
        setIsFetchModalOpen(false);
        const meta = res?.data?.meta;
        const createdCount = meta?.created ?? results.filter((r: { is_updated?: boolean }) => !r.is_updated).length;
        const updatedCount = meta?.updated ?? results.filter((r: { is_updated?: boolean }) => r.is_updated).length;

        if (updatedCount > 0 && createdCount > 0) {
          toast.success(
            `Selesai: ${createdCount} berkas baru ditambahkan, ${updatedCount} berkas diperbarui secara idempoten.`
          );
        } else if (updatedCount > 0) {
          toast.success(
            `Selesai: ${updatedCount} berkas di wadah diperbarui secara idempoten (tanpa duplikasi).`
          );
        } else {
          toast.success(`Berhasil menambahkan ${createdCount} berkas Google Sheet baru ke wadah.`);
        }
      }

      if (errors.length > 0) {
        errors?.forEach((errItem: { url: string; error: string }) => {
          toast.error(errItem.error, { duration: 9000 });
        });
      }
    },
    onError: (err: unknown) => {
      const errorMsg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        (err as Error)?.message ||
        'Gagal memproses tautan Google Sheet';
      toast.error(errorMsg);
    },
  });

  // ── Mutation: Sync Staging ke e-Rapor ──
  const syncMutation = useMutation({
    mutationFn: async ({
      id,
      autoProvisionStudents,
      customMapelMapping,
      sumberNilaiRapor,
      customKelasId,
    }: {
      id: string;
      autoProvisionStudents?: boolean;
      customMapelMapping?: Record<string, string>;
      sumberNilaiRapor?: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';
      customKelasId?: string;
    }) => {
      return await raporApi.syncStagingToRapor(id, {
        autoProvisionStudents,
        customMapelMapping,
        sumberNilaiRapor,
        customKelasId,
      });
    },
    onSuccess: (res) => {
      // Invalidate staging sheets
      queryClient.invalidateQueries({ queryKey: ['rapor-staging-sheets'] });
      // Invalidate Leger & Cetak Rapor & Pengaturan Rapor
      queryClient.invalidateQueries({ queryKey: ['leger'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-leger-list'] });
      queryClient.invalidateQueries({ queryKey: ['class-subject-progress'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-settings'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-settings-summary'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-settings-signers'] });
      queryClient.invalidateQueries({ queryKey: ['sekolah-profile-signers'] });
      // Invalidate Lembar Input Nilai & Monitoring
      queryClient.invalidateQueries({ queryKey: ['grades'] });
      queryClient.invalidateQueries({ queryKey: ['class-subject-progress-input'] });
      queryClient.invalidateQueries({ queryKey: ['school-teacher-progress'] });
      queryClient.invalidateQueries({ queryKey: ['school-teacher-monitoring'] });
      queryClient.invalidateQueries({ queryKey: ['teacher-progress'] });
      queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
      queryClient.invalidateQueries({ queryKey: ['siswa-options-list'] });
      queryClient.invalidateQueries({ queryKey: ['kelas-options-list'] });
      queryClient.invalidateQueries({ queryKey: ['waliKelasList'] });
      queryClient.invalidateQueries({ queryKey: ['wali-kelas-options-list'] });
      setPreSyncTargetId(null);
      const { totalNilaiSynced, totalRaporSynced, autoProvisionedCount, unmappedStudents } = res?.data || {};

      let msg = `Sinkronisasi atomik berhasil! ${totalNilaiSynced || 0} nilai & ${totalRaporSynced || 0} rapor diperbarui.`;
      if ((autoProvisionedCount || 0) > 0) {
        msg += ` (${autoProvisionedCount} siswa baru otomatis didaftarkan)`;
      }
      if ((unmappedStudents?.length || 0) > 0) {
        msg += ` (${unmappedStudents.length} siswa dilewati)`;
      }
      toast.success(msg, { duration: 6000 });
    },
    onError: (err: unknown) => {
      const errorMsg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        (err as Error)?.message ||
        'Gagal menyinkronkan data ke e-Rapor';
      toast.error(errorMsg);
    },
  });

  // ── Mutation: Delete Staged Sheet ──
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return await raporApi.deleteStagedSheet(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rapor-staging-sheets'] });
      toast.success('Lembar staging berhasil dihapus dari penampung');
    },
    onError: (err: unknown) => {
      const errorMsg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        (err as Error)?.message ||
        'Gagal menghapus data staging';
      toast.error(errorMsg);
    },
  });

  // ── Mutation: Bulk Delete Staged Sheets ──
  const bulkDeleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      return await raporApi.bulkDeleteStagedSheets(ids);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['rapor-staging-sheets'] });
      setSelectedIds(new Set());
      const count = res?.data?.count || 0;
      toast.success(`${count} lembar staging berhasil dihapus dari wadah`);
    },
    onError: (err: unknown) => {
      const errorMsg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        (err as Error)?.message ||
        'Gagal menghapus beberapa data staging';
      toast.error(errorMsg);
    },
  });

  // ── Mutation: Bulk Sync Staged Sheets ke e-Rapor ──
  const bulkSyncMutation = useMutation({
    mutationFn: async (payload: {
      ids: string[];
      autoProvisionStudents?: boolean;
      customMapelMappings?: Record<string, Record<string, string>>;
    }) => {
      return await raporApi.bulkSyncStagedSheets(payload.ids, {
        autoProvisionStudents: payload.autoProvisionStudents,
        customMapelMappings: payload.customMapelMappings,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['rapor-staging-sheets'] });
      queryClient.invalidateQueries({ queryKey: ['leger'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-leger-list'] });
      queryClient.invalidateQueries({ queryKey: ['class-subject-progress'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-settings'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-settings-summary'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-settings-signers'] });
      queryClient.invalidateQueries({ queryKey: ['sekolah-profile-signers'] });
      queryClient.invalidateQueries({ queryKey: ['grades'] });
      queryClient.invalidateQueries({ queryKey: ['class-subject-progress-input'] });
      queryClient.invalidateQueries({ queryKey: ['school-teacher-progress'] });
      queryClient.invalidateQueries({ queryKey: ['school-teacher-monitoring'] });
      queryClient.invalidateQueries({ queryKey: ['teacher-progress'] });
      queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
      queryClient.invalidateQueries({ queryKey: ['siswa-options-list'] });
      queryClient.invalidateQueries({ queryKey: ['kelas-options-list'] });
      queryClient.invalidateQueries({ queryKey: ['waliKelasList'] });
      queryClient.invalidateQueries({ queryKey: ['wali-kelas-options-list'] });
      setSelectedIds(new Set());
      setBulkPreSyncIds(null);

      const data = (res?.data || {}) as Partial<RaporBulkSyncResponseData>;
      const syncedCount = data.syncedCount ?? 0;
      const failedCount = data.failedCount ?? 0;
      const totalNilaiSynced = data.totalNilaiSynced ?? 0;
      const totalRaporSynced = data.totalRaporSynced ?? 0;
      const totalUnmappedSubjects = data.totalUnmappedSubjects ?? 0;
      const unmappedBySheet = data.unmappedBySheet || [];
      const totalUnmappedStudents = data.totalUnmappedStudents ?? 0;
      const unmappedStudentsBySheet = data.unmappedStudentsBySheet || [];
      const secs = typeof data.durationMs === 'number' ? ` (${(data.durationMs / 1000).toFixed(1)}d)` : '';

      let msg = `Bulk Sync selesai! ${syncedCount} rombel (${totalNilaiSynced} nilai & ${totalRaporSynced} rapor) tersinkron${secs}.`;
      if (failedCount > 0 || totalUnmappedSubjects > 0 || totalUnmappedStudents > 0) {
        if (failedCount > 0) {
          msg += ` ${failedCount} rombel gagal — periksa pre-sync slot rombel tersebut.`;
        }
        if (totalUnmappedSubjects > 0) {
          const sample = unmappedBySheet
            .slice(0, 2)
            .map((s) => `${s.namaKelas}: ${s.unmappedSubjects.join(', ')}`)
            .join('; ');
          msg += ` ${totalUnmappedSubjects} mapel belum terpetakan dilewati (${sample}${
            unmappedBySheet.length > 2 ? ', ...' : ''
          }).`;
        }
        if (totalUnmappedStudents > 0) {
          const sampleStudents = unmappedStudentsBySheet
            .slice(0, 2)
            .map((s) => `${s.namaKelas}: ${s.unmappedStudents.length} siswa`)
            .join('; ');
          msg += ` ${totalUnmappedStudents} siswa belum ada di master dan dilewati (${sampleStudents}). Aktifkan auto-provision siswa baru agar ikut tersinkron.`;
        }
        toast(msg, { icon: '⚠️', duration: 9000 });
      } else {
        toast.success(msg, { duration: 6000 });
      }
    },
    onError: (err: unknown) => {
      const errorMsg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        (err as Error)?.message ||
        'Gagal menyinkronkan rombel terpilih';
      toast.error(errorMsg);
    },
  });

  // ── Handlers Seleksi Checkbox Rombel (Bulk Actions) ──
  const handleToggleSelectOne = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleToggleSelectGroup = useCallback((groupItems: RaporStagingItem[]) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const isAllGroupSelected = groupItems.length > 0 && groupItems.every((item) => next.has(item.id));
      if (isAllGroupSelected) {
        groupItems.forEach((item) => next.delete(item.id));
      } else {
        groupItems.forEach((item) => next.add(item.id));
      }
      return next;
    });
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const handleBulkDelete = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    const confirmed = await confirm({
      title: 'Hapus Massal Lembar Staging?',
      message: `Apakah Anda yakin ingin menghapus ${count} rombel rapor terpilih dari wadah penampung? Tindakan ini hanya menghapus data penampung staging dan tidak mempengaruhi e-Rapor yang sudah tersinkronkan.`,
      confirmText: `Ya, Hapus ${count} Rombel`,
      cancelText: 'Batal',
      variant: 'danger',
    });

    if (confirmed) {
      bulkDeleteMutation.mutate(Array.from(selectedIds));
    }
  }, [selectedIds, confirm, bulkDeleteMutation]);

  const handleBulkSync = useCallback(() => {
    if (selectedIds.size === 0) return;
    setBulkPreSyncIds(Array.from(selectedIds));
  }, [selectedIds]);

  const handleCloseBulkPreSync = useCallback(() => {
    setBulkPreSyncIds(null);
  }, []);

  const handleRepairMapel = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    try {
      const preview = await raporApi.repairMisplacedMapel(ids, false);
      const data = preview?.data as {
        totalMoved: number;
        totalDeleted: number;
        sheets: Array<{ namaKelas: string; status: string; reason?: string; repairs: Array<{ fromMapel: string; toMapel: string; rowsToMove: number; rowsToDeleteDuplicate: number }> }>;
      };
      if (!data || (data.totalMoved === 0 && data.totalDeleted === 0)) {
        const skipped = (data?.sheets || []).filter((s) => s.status === 'SKIPPED');
        toast.success(
          skipped.length > 0
            ? `Tidak ada nilai salah mapel terdeteksi (${skipped.length} rombel dilewati: ${skipped[0].reason || '-'}).`
            : 'Tidak ada nilai salah mapel terdeteksi pada rombel terpilih.'
        );
        return;
      }
      const detail = data.sheets
        .filter((s) => s.repairs.length > 0)
        .map((s) => `${s.namaKelas}: ${s.repairs.map((r) => `${r.fromMapel} → ${r.toMapel} (${r.rowsToMove} dipindah, ${r.rowsToDeleteDuplicate} duplikat dihapus)`).join('; ')}`)
        .join('\n');
      const confirmed = await confirm({
        title: 'Perbaiki Nilai Salah Mapel?',
        message: `${data.totalMoved} nilai akan dipindah ke mapel yang benar dan ${data.totalDeleted} baris duplikat akan dihapus.\n\n${detail}`,
        confirmText: 'Ya, Perbaiki',
        cancelText: 'Batal',
        variant: 'danger',
      });
      if (!confirmed) return;
      const applied = await raporApi.repairMisplacedMapel(ids, true);
      queryClient.invalidateQueries({ queryKey: ['leger'] });
      queryClient.invalidateQueries({ queryKey: ['grades'] });
      toast.success(applied?.message || 'Perbaikan mapel selesai');
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          (err as Error)?.message ||
          'Gagal memperbaiki mapel'
      );
    }
  }, [selectedIds, confirm, queryClient]);

  const handleRollbackSync = useCallback(async () => {
    if (selectedIds.size === 0 || isRollingBack) return;
    const ids = Array.from(selectedIds);
    try {
      setIsRollingBack(true);
      const previewRes = await raporApi.rollbackStagedSheets(ids, false, true);
      const data = previewRes?.data as {
        rolledBackSheetsCount: number;
        skippedSheetsCount: number;
        totalNilai: number;
        totalRapor: number;
        totalSiswaAkademik: number;
        totalOrphanStudents: number;
        orphanStudents: Array<{ id: string; nama: string; nis: string; status: string }>;
        sheets: Array<{
          stagingId: string;
          namaKelas: string;
          tahunPelajaran: string;
          semester: string;
          status: string;
          reason?: string;
          nilaiCount: number;
          raporCount: number;
          siswaAkademikCount: number;
        }>;
      };

      if (!data || data.rolledBackSheetsCount === 0) {
        const skipped = (data?.sheets || []).filter((s) => s.status === 'SKIPPED');
        toast.error(
          skipped.length > 0
            ? `Tidak ada rombel yang dapat di-rollback (${skipped[0]?.reason || '-'})`
            : 'Tidak ada data sinkronisasi pada rombel terpilih.'
        );
        return;
      }

      const validSheets = (data.sheets || []).filter((s) => s.status === 'OK');
      const sheetLines = validSheets
        .slice(0, 8)
        ?.map(
          (s) =>
            `• ${s.namaKelas} (${s.tahunPelajaran} ${s.semester}): ${s.nilaiCount} nilai, ${s.raporCount} rapor, ${s.siswaAkademikCount} histori`
        )
        .join('\n');
      const extraSheetsNote =
        validSheets.length > 8 ? `\n...dan ${validSheets.length - 8} rombel lainnya.` : '';

      const orphanLines =
        (data.orphanStudents || []).length > 0
          ? `\n\nSiswa Auto-Create Yatim yang akan ikut dibersihkan (${data.totalOrphanStudents} siswa — non-aktif & tidak punya riwayat di tahun lain):\n` +
            (data.orphanStudents || [])
              .slice(0, 10)
              ?.map((o) => `• ${o.nama} (NIS: ${o.nis}) [${o.status}]`)
              .join('\n') +
            (data.totalOrphanStudents > 10
              ? `\n...dan ${data.totalOrphanStudents - 10} siswa yatim lainnya.`
              : '')
          : '\n\nTidak ada siswa auto-create yatim yang perlu dihapus (siswa aktif & alumni tahun lain tetap aman).';

      const confirmed = await confirm({
        title: `Rollback Hasil Sync ${data.rolledBackSheetsCount} Rombel?`,
        message:
          `Tindakan ini akan mengembalikan status rombel terpilih menjadi Siap Sinkron (READY) (lembar Google Sheet di penampung TIDAK dihapus) serta membersihkan data produksi khusus periode rombel tersebut:\n\n` +
          `• Nilai Rapor (NilaiSiswa): ${data.totalNilai}\n` +
          `• Catatan Rapor (RaporSiswa): ${data.totalRapor}\n` +
          `• Histori Rombel (SiswaAkademik): ${data.totalSiswaAkademik}\n` +
          `• Siswa Auto-Create Yatim: ${data.totalOrphanStudents}\n\n` +
          `Rincian Rombel:\n${sheetLines}${extraSheetsNote}${orphanLines}\n\n` +
          `Catatan: Siswa AKTIF tahun berjalan atau siswa yang punya riwayat di tahun pelajaran lain TIDAK akan dihapus.`,
        confirmText: 'Ya, Rollback Sekarang',
        cancelText: 'Batal',
        variant: 'danger',
      });

      if (!confirmed) return;

      const execRes = await raporApi.rollbackStagedSheets(ids, true, true);
      const execData = execRes?.data as {
        rolledBackSheetsCount?: number;
        totalNilai?: number;
        deletedOrphanStudentsCount?: number;
      };

      queryClient.invalidateQueries({ queryKey: ['rapor-staging-sheets'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-staging-detail'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-staging-bulk-pre-sync'] });
      queryClient.invalidateQueries({ queryKey: ['leger'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-leger-list'] });
      queryClient.invalidateQueries({ queryKey: ['class-subject-progress'] });
      queryClient.invalidateQueries({ queryKey: ['grades'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-detail'] });
      queryClient.invalidateQueries({ queryKey: ['tahun-pelajaran'] });
      queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
      queryClient.invalidateQueries({ queryKey: ['siswa-options-list'] });
      setSelectedIds(new Set());

      toast.success(
        execRes?.message ||
          `Rollback berhasil: ${execData?.rolledBackSheetsCount || 0} rombel kembali ke Siap Sinkron (${execData?.totalNilai || 0} nilai & ${execData?.deletedOrphanStudentsCount || 0} siswa yatim dibersihkan).`,
        { duration: 6000 }
      );
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          (err as Error)?.message ||
          'Gagal melakukan rollback sinkronisasi'
      );
    } finally {
      setIsRollingBack(false);
    }
  }, [selectedIds, isRollingBack, confirm, queryClient]);

  const handleConfirmBulkSync = useCallback(
    (payload: {
      ids: string[];
      autoProvisionStudents: boolean;
      customMapelMappings: Record<string, Record<string, string>>;
    }) => {
      bulkSyncMutation.mutate(payload);
    },
    [bulkSyncMutation]
  );

  // ── Event Handlers dengan useCallback (Pilar 3) ──
  const handleOpenFetchModal = useCallback(() => {
    setIsFetchModalOpen(true);
  }, []);

  const handleCloseFetchModal = useCallback(() => {
    setIsFetchModalOpen(false);
  }, []);

  const handleOpenBackfillMasterModal = useCallback(() => {
    setIsBackfillMasterModalOpen(true);
  }, []);

  const handleCloseBackfillMasterModal = useCallback(() => {
    setIsBackfillMasterModalOpen(false);
  }, []);

  const handleFetchSubmit = useCallback(
    (urls: string[], classMappings?: Record<string, string>) => {
      fetchMutation.mutate({ urls, classMappings });
    },
    [fetchMutation]
  );

  const handleOpenPreview = useCallback((id: string) => {
    setPreviewId(id);
  }, []);

  const handleClosePreview = useCallback(() => {
    setPreviewId(null);
  }, []);

  const handleTriggerSync = useCallback((id: string) => {
    setPreSyncTargetId(id);
  }, []);

  const handleClosePreSync = useCallback(() => {
    setPreSyncTargetId(null);
  }, []);

  const handleConfirmPreSync = useCallback(
    (
      autoProvision: boolean,
      customMapping?: Record<string, string>,
      sumberNilaiRapor?: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL',
      customKelasId?: string
    ) => {
      if (!preSyncTargetId) return;
      syncMutation.mutate({
        id: preSyncTargetId,
        autoProvisionStudents: autoProvision,
        customMapelMapping: customMapping,
        sumberNilaiRapor,
        customKelasId,
      });
    },
    [preSyncTargetId, syncMutation]
  );

  const handleDeleteSheet = useCallback(
    async (item: RaporStagingItem) => {
      const confirmed = await confirm({
        title: 'Hapus Lembar Staging',
        message: `Yakin ingin menghapus lembar penampung kelas ${item.nama_kelas} (${item.tahun_pelajaran_nama} - ${item.semester})?`,
        confirmText: 'Hapus Lembar',
        cancelText: 'Batal',
        variant: 'danger',
      });

      if (confirmed) {
        deleteMutation.mutate(item.id);
      }
    },
    [confirm, deleteMutation]
  );

  // ── Ekstraksi Pilihan Hirarki Tab Bertingkat (Cascading Filter: Tahun -> Tingkat -> Semester) ──

  // Level 1: Opsi Tahun Pelajaran
  const tahunAjaranOptions: TabOption[] = useMemo(() => {
    const rawSet = new Set<string>();
    sheets?.forEach((s) => {
      if (s.tahun_pelajaran_nama) rawSet.add(s.tahun_pelajaran_nama.trim());
    });
    const sorted = Array.from(rawSet).sort();
    return [
      { id: 'ALL', label: `Semua Tahun (${sheets.length})` },
      ...(sorted?.map((tp) => {
        const count = sheets.filter((s) => s.tahun_pelajaran_nama?.trim() === tp).length;
        return { id: tp, label: `${tp} (${count})` };
      }) || []),
    ];
  }, [sheets]);

  // Dataset terfilter oleh Level 1 (Tahun Pelajaran yang sedang dipilih)
  const sheetsForYear = useMemo(() => {
    if (selectedTahunAjaranTab === 'ALL') return sheets || [];
    return (sheets || []).filter((s) => s.tahun_pelajaran_nama?.trim() === selectedTahunAjaranTab);
  }, [sheets, selectedTahunAjaranTab]);

  // Level 2: Opsi Tingkat Kelas (Scoped secara bertingkat ke Tahun Pelajaran aktif)
  const tingkatOptions: TabOption[] = useMemo(() => {
    const counts: Record<string, number> = { 'Kelas X': 0, 'Kelas XI': 0, 'Kelas XII': 0, Lainnya: 0 };
    sheetsForYear?.forEach((s) => {
      const t = extractTingkatKelas(s.nama_kelas);
      counts[t] = (counts[t] || 0) + 1;
    });

    const items: TabOption[] = [
      { id: 'ALL', label: `Semua Tingkat (${sheetsForYear.length})` },
      { id: 'Kelas X', label: `Kelas X (${counts['Kelas X'] || 0})` },
      { id: 'Kelas XI', label: `Kelas XI (${counts['Kelas XI'] || 0})` },
      { id: 'Kelas XII', label: `Kelas XII (${counts['Kelas XII'] || 0})` },
    ];
    if (counts['Lainnya'] > 0) {
      items.push({ id: 'Lainnya', label: `Lainnya (${counts['Lainnya']})` });
    }
    return items;
  }, [sheetsForYear]);

  // Dataset terfilter oleh Level 1 & Level 2 (Tahun Pelajaran DAN Tingkat Kelas yang aktif)
  const sheetsForTingkat = useMemo(() => {
    if (selectedTingkatTab === 'ALL') return sheetsForYear;
    return (sheetsForYear || []).filter((s) => extractTingkatKelas(s.nama_kelas) === selectedTingkatTab);
  }, [sheetsForYear, selectedTingkatTab]);

  // Level 3: Opsi Semester (Scoped secara bertingkat ke Tahun Pelajaran DAN Tingkat Kelas aktif)
  const semesterFilterOptions: TabOption[] = useMemo(() => {
    const ganjilCount = sheetsForTingkat?.filter((s) => s.semester?.toLowerCase().includes('ganjil')).length || 0;
    const genapCount = sheetsForTingkat?.filter((s) => s.semester?.toLowerCase().includes('genap')).length || 0;
    return [
      { id: 'ALL', label: `Semua Semester (${sheetsForTingkat.length})` },
      { id: 'Ganjil', label: `Semester Ganjil (${ganjilCount})` },
      { id: 'Genap', label: `Semester Genap (${genapCount})` },
    ];
  }, [sheetsForTingkat]);

  // Auto-correct: Jika pengguna berpindah Tahun dan Tingkat yang sebelumnya dipilih tidak ada rombelnya di tahun baru, reset ke 'ALL'
  useEffect(() => {
    if (selectedTingkatTab !== 'ALL') {
      const hasTingkat = sheetsForYear?.some(
        (s) => extractTingkatKelas(s.nama_kelas) === selectedTingkatTab
      );
      if (!hasTingkat) {
        setSelectedTingkatTab('ALL');
      }
    }
  }, [sheetsForYear, selectedTingkatTab]);

  // Auto-correct: Jika pengguna berpindah Tingkat/Tahun dan Semester yang sebelumnya dipilih tidak ada rombelnya, reset ke 'ALL'
  useEffect(() => {
    if (selectedSemesterTab !== 'ALL') {
      const hasSemester = sheetsForTingkat?.some((s) =>
        s.semester?.toLowerCase().includes(selectedSemesterTab.toLowerCase())
      );
      if (!hasSemester) {
        setSelectedSemesterTab('ALL');
      }
    }
  }, [sheetsForTingkat, selectedSemesterTab]);

  // ── Memoized Filtered List & Metrics (Terhubung ke Search & Filter Terpadu) ──
  const activeSearchTerm = academicFilter.debouncedSearchQuery || localSearchQuery;

  const filteredSheets = useMemo(() => {
    return (sheetsForTingkat || []).filter((s) => {
      const q = activeSearchTerm.toLowerCase();
      const matchSearch =
        !q ||
        s.nama_kelas?.toLowerCase()?.includes(q) ||
        s.tahun_pelajaran_nama?.toLowerCase()?.includes(q) ||
        s.wali_kelas_nama?.toLowerCase()?.includes(q) ||
        s.jurusan_nama?.toLowerCase()?.includes(q);

      const matchSemester =
        selectedSemesterTab === 'ALL' ||
        s.semester?.toLowerCase().includes(selectedSemesterTab.toLowerCase());

      return matchSearch && matchSemester;
    });
  }, [sheetsForTingkat, activeSearchTerm, selectedSemesterTab]);

  // Pengelompokan Hirarkis Otomatis (Tingkat Kelas -> Rombel)
  const groupedByTingkat = useMemo(() => {
    const groups: Record<string, RaporStagingItem[]> = {};
    filteredSheets?.forEach((item) => {
      const tingkat = extractTingkatKelas(item.nama_kelas);
      if (!groups[tingkat]) groups[tingkat] = [];
      groups[tingkat].push(item);
    });
    return groups;
  }, [filteredSheets]);

  const metrics = useMemo(() => {
    const list = filteredSheets || [];
    const totalSheets = list.length;
    const syncedSheets = list.filter((s) => s.status === 'SYNCED').length;
    const readySheets = list.filter((s) => s.status === 'READY').length;
    const totalStudents = list.reduce((acc, curr) => acc + (curr.total_siswa || 0), 0);
    return { totalSheets, syncedSheets, readySheets, totalStudents };
  }, [filteredSheets]);

  return (
    <div className={cn('space-y-6 w-full max-w-full min-w-0', isModal && 'p-2')}>
      {/* ── Kontainer Utama (Pilar 16 / SectionCard Standard) ── */}
      <SectionCard fullWidth className="flex flex-col w-full min-w-0 shadow-2xs">
        {/* Header Action Bar Terpadu */}
        {!hideLayout && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 bg-slate-50/70 dark:bg-slate-900/40 border-b border-slate-200/80 dark:border-slate-800 rounded-t-2xl">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <AcademicFilterToolbar
                {...academicFilter.toolbarProps}
                variant="compact"
              />
            </div>
            {!readOnly && (
              <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
                <Button
                  type="button"
                  onClick={handleOpenBackfillMasterModal}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs gap-1.5 h-9 w-full sm:w-auto"
                  size="sm"
                  aria-label="Buka dialog backfill data master rapor"
                >
                  <Database size={14} aria-hidden="true" />
                  <span>Backfill Data Master Rapor</span>
                </Button>
                <Button
                  type="button"
                  onClick={handleOpenFetchModal}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl shadow-xs gap-1.5 h-9 w-full sm:w-auto"
                  size="sm"
                  aria-label="Buka dialog hubungkan Google Sheet baru"
                >
                  <LinkIcon size={14} aria-hidden="true" />
                  <span>+ Hubungkan Google Sheet</span>
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="p-4 sm:p-5 space-y-5">
          {/* ── 4 Metrics Cards (Pilar 30 / Responsive Compact Premium) ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 w-full">
            <AnalyticsCard
              title="Sheet Terfilter"
              value={`${metrics.totalSheets} Rombel`}
              icon={<FileSpreadsheet size={18} aria-hidden="true" />}
              gradient="from-sky-500 to-sky-700 text-white"
              subtitle={`${metrics.totalStudents} Siswa Terdaftar`}
              mobileCompact={true}
            />
            <AnalyticsCard
              title="Siap Disinkronkan"
              value={`${metrics.readySheets} Rombel`}
              icon={<Clock size={18} aria-hidden="true" />}
              gradient="from-amber-500 to-amber-700 text-white"
              subtitle="Menunggu 1-Click Sync"
              mobileCompact={true}
            />
            <AnalyticsCard
              title="Tersinkron ke e-Rapor"
              value={`${metrics.syncedSheets} Rombel`}
              icon={<CheckCircle2 size={18} aria-hidden="true" />}
              gradient="from-emerald-500 to-emerald-700 text-white"
              subtitle="Masuk ke Nilai & Leger"
              mobileCompact={true}
            />
            <AnalyticsCard
              title="Rata-rata Mapel"
              value="17 Mapel"
              icon={<BookOpen size={18} aria-hidden="true" />}
              gradient="from-purple-500 to-purple-700 text-white"
              subtitle="Kurikulum Merdeka SMK"
              mobileCompact={true}
            />
          </div>

          {/* ── STRUKTUR HIRARKI ORGANISIR FOLDER GOOGLE DRIVE (Pilar 27 & Responsif) ── */}
          <div className="bg-slate-50/70 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
              <FolderTree size={16} className="text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <span>Pengorganisasian Struktur Berkas Google Drive:</span>
            </div>

            {/* Tingkat 1: Tahun Pelajaran Folder */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Calendar size={13} aria-hidden="true" />
                <span>1. Folder Tahun Pelajaran:</span>
              </div>
              <div className="w-full overflow-x-auto no-scrollbar flex-nowrap">
                <TabSwitcher
                  options={tahunAjaranOptions}
                  activeTab={selectedTahunAjaranTab}
                  onChange={setSelectedTahunAjaranTab}
                />
              </div>
            </div>

            {/* Tingkat 2 & 3: Tingkat Kelas & Semester */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 border-t border-slate-200/60 dark:border-slate-800">
              {/* Tingkat Kelas (X, XI, XII) */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <GraduationCap size={13} aria-hidden="true" />
                  <span>2. Sub-Folder Tingkat Kelas:</span>
                </div>
                <div className="w-full overflow-x-auto no-scrollbar flex-nowrap">
                  <TabSwitcher
                    options={tingkatOptions}
                    activeTab={selectedTingkatTab}
                    onChange={setSelectedTingkatTab}
                  />
                </div>
              </div>

              {/* Semester (Ganjil / Genap) */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <Layers size={13} aria-hidden="true" />
                  <span>3. Sub-Folder Semester:</span>
                </div>
                <div className="w-full overflow-x-auto no-scrollbar flex-nowrap">
                  <TabSwitcher
                    options={semesterFilterOptions}
                    activeTab={selectedSemesterTab}
                    onChange={setSelectedSemesterTab}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* ── Search & Counter Bar (Pilar 10 / A11y Form Guard) ── */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs w-full">
            <div className="relative w-full sm:w-80 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} aria-hidden="true" />
              <label htmlFor="search-staging-kelas" className="sr-only">
                Cari kelas, tahun ajaran, atau wali kelas
              </label>
              <Input
                id="search-staging-kelas"
                placeholder="Cari kelas, jurusan, walas..."
                value={localSearchQuery}
                onChange={(e) => setLocalSearchQuery(e.target.value)}
                className="pl-9 h-9 text-xs rounded-xl w-full"
                aria-label="Cari kelas, tahun ajaran, atau wali kelas"
              />
            </div>
            <div className="flex items-center gap-3 self-end sm:self-auto shrink-0 flex-wrap">
              {/* View Switcher: Tabel (Default) vs Kartu */}
              <div className="flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                    viewMode === 'table'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  )}
                  title="Tampilan Tabel (Default)"
                  aria-label="Tampilan Tabel"
                >
                  <TableIcon size={14} />
                  <span>Tabel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                    viewMode === 'grid'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  )}
                  title="Tampilan Kartu"
                  aria-label="Tampilan Kartu"
                >
                  <LayoutGrid size={14} />
                  <span>Kartu</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="hidden sm:inline">Status Tampilan:</span>
                <span>
                  Menampilkan <strong>{filteredSheets?.length || 0}</strong> dari <strong>{sheets?.length || 0}</strong> rombel terdaftar
                </span>
              </div>

              {/* Tombol Aksi Cepat Bulk Delete di Toolbar */}
              {selectedIds.size > 0 && !readOnly && (
                <div className="flex items-center gap-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 py-1 px-2.5 rounded-xl animate-in fade-in duration-200">
                  <span className="font-bold text-xs text-rose-700 dark:text-rose-400">
                    {selectedIds.size} Terpilih
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    disabled={bulkDeleteMutation.isPending}
                    onClick={handleBulkDelete}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs h-6.5 px-2.5 rounded-lg gap-1 shadow-2xs cursor-pointer"
                    title="Hapus seluruh rombel terpilih dari penampung"
                    aria-label={`Hapus ${selectedIds.size} rombel terpilih dari penampung`}
                  >
                    <Trash2 size={12} className={cn(bulkDeleteMutation.isPending && 'animate-spin')} />
                    <span>Hapus ({selectedIds.size})</span>
                  </Button>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline cursor-pointer"
                    aria-label="Batal seleksi rombel"
                  >
                    Batal
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* ── Daftar Berkas Rombel Menurut Hirarki Tingkat ── */}
          {isLoading ? (
            <div className="p-12 text-center text-slate-500 dark:text-slate-400">
              <RefreshCw className="animate-spin mx-auto mb-3 text-indigo-500" size={24} aria-hidden="true" />
              <p className="text-sm font-medium">Memuat wadah penampung nilai rapor...</p>
            </div>
          ) : (filteredSheets?.length || 0) === 0 ? (
            <div className="bg-slate-50/60 dark:bg-slate-900/40 border border-dashed border-slate-300 dark:border-slate-800 rounded-3xl p-8 sm:p-12 text-center space-y-4">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto shadow-inner">
                <FileSpreadsheet size={28} aria-hidden="true" />
              </div>
              <div className="max-w-md mx-auto space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base">
                  Tidak Ditemukan Lembar Rapor pada Filter Ini
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Ubah filter tahun ajaran, tingkat kelas, atau semester di atas, atau klik tombol di bawah untuk menghubungkan Google Sheet baru.
                </p>
              </div>
              {!readOnly && (
                <Button
                  type="button"
                  onClick={handleOpenFetchModal}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl shadow-xs gap-1.5"
                  aria-label="Hubungkan Google Sheet sekarang"
                >
                  <LinkIcon size={14} aria-hidden="true" />
                  <span>Hubungkan Google Sheet Sekarang</span>
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {Object.entries(groupedByTingkat)?.map(([tingkatLabel, classItems]) => (
                <div key={tingkatLabel} className="space-y-3">
                  {/* Header Kelompok Tingkat Kelas */}
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/80 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                        {tingkatLabel}
                      </h3>
                      <Badge variant="outline" className="text-[10px] font-semibold text-slate-500">
                        {classItems.length} Rombel
                      </Badge>
                    </div>
                  </div>

                  {/* Tampilan Tabel (Default / Requested) */}
                  {viewMode === 'table' ? (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                          <tr>
                            <th className="py-3 px-3.5 w-10 text-center">
                              <input
                                type="checkbox"
                                checked={classItems.length > 0 && classItems.every((item) => selectedIds.has(item.id))}
                                onChange={() => handleToggleSelectGroup(classItems)}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                                title={`Pilih semua rombel ${tingkatLabel}`}
                                aria-label={`Pilih semua rombel ${tingkatLabel}`}
                              />
                            </th>
                            <th className="py-3 px-3.5 w-12 text-center">No</th>
                            <th className="py-3 px-3.5 min-w-44">Kelas Rombel</th>
                            <th className="py-3 px-3.5 min-w-36">Konsentrasi / Jurusan</th>
                            <th className="py-3 px-3.5 min-w-44">Wali Kelas</th>
                            <th className="py-3 px-3.5 min-w-36">Kelengkapan Data</th>
                            <th className="py-3 px-3.5 min-w-36">Status Sinkron</th>
                            <th className="py-3 px-3.5 text-right min-w-56">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {classItems?.map((item, idx) => {
                            const isChecked = selectedIds.has(item.id);
                            const isSyncing = syncMutation.isPending && syncMutation.variables?.id === item.id;
                            const isDeleting = deleteMutation.isPending && deleteMutation.variables === item.id;

                            return (
                              <tr
                                key={item.id}
                                className={cn(
                                  'transition-colors',
                                  isChecked
                                    ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                                    : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                                )}
                              >
                                {/* Checkbox Rombel */}
                                <td className="py-3 px-3.5 text-center">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => handleToggleSelectOne(item.id)}
                                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                                    aria-label={`Pilih rombel ${item.nama_kelas}`}
                                  />
                                </td>

                                <td className="py-3 px-3.5 text-center text-slate-400 font-mono">
                                  {idx + 1}
                                </td>

                                {/* Kelas Rombel */}
                                <td className="py-3 px-3.5">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-slate-900 dark:text-slate-100 text-sm tracking-tight">
                                      {item.nama_kelas}
                                    </span>
                                    <a
                                      href={item.source_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      title="Buka Google Sheet asli di tab baru"
                                      className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center"
                                      aria-label={`Buka Google Sheet kelas ${item.nama_kelas}`}
                                    >
                                      <ExternalLink size={13} />
                                    </a>
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {item.tahun_pelajaran_nama} • Semester {item.semester}
                                  </div>
                                </td>

                                {/* Jurusan */}
                                <td className="py-3 px-3.5">
                                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                                    {item.jurusan_nama || 'Umum'}
                                  </span>
                                </td>

                                {/* Wali Kelas */}
                                <td className="py-3 px-3.5">
                                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                                    {item.wali_kelas_nama || (
                                      <span className="text-slate-400 italic">Belum terisi</span>
                                    )}
                                  </span>
                                </td>

                                {/* Kelengkapan Data */}
                                <td className="py-3 px-3.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200"
                                    >
                                      {item.total_siswa} Siswa
                                    </Badge>
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] font-semibold bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200"
                                    >
                                      {item.total_mapel} Mapel
                                    </Badge>
                                  </div>
                                </td>

                                {/* Status Sinkron */}
                                <td className="py-3 px-3.5">
                                  <Badge
                                    variant="secondary"
                                    className={cn(
                                      'text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full inline-block',
                                      item.status === 'SYNCED'
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200/60'
                                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 border border-amber-200/60'
                                    )}
                                  >
                                    {item.status === 'SYNCED' ? 'Tersinkron' : 'Siap Sinkron'}
                                  </Badge>
                                  {item.last_synced_at && (
                                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1">
                                      <Check size={11} />
                                      <span className="truncate">
                                        {formatDateTime(item.last_synced_at)}
                                      </span>
                                    </div>
                                  )}
                                  {item.sync_logs?.rolledBackAt && (
                                    <div
                                      className="text-[10px] text-violet-600 dark:text-violet-400 mt-1 flex items-center gap-1"
                                      title={`Riwayat Rollback terakhir: ${formatDateTime(item.sync_logs.rolledBackAt)}${item.sync_logs.rolledBackBy ? ` oleh ${item.sync_logs.rolledBackBy}` : ''}${item.sync_logs.lastRollbackSummary ? ` (${item.sync_logs.lastRollbackSummary.nilaiCount ?? 0} nilai, ${item.sync_logs.lastRollbackSummary.raporCount ?? 0} rapor)` : ''}`}
                                    >
                                      <RotateCcw size={10} className="shrink-0" />
                                      <span className="truncate">
                                        Rollback · {formatDateTime(item.sync_logs.rolledBackAt)}
                                        {(item.sync_logs.rollbackHistory?.length || 0) > 1
                                          ? ` (${item.sync_logs.rollbackHistory?.length}x)`
                                          : ''}
                                      </span>
                                    </div>
                                  )}
                                </td>

                                {/* Aksi */}
                                <td className="py-3 px-3.5 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      type="button"
                                      onClick={() => handleOpenPreview(item.id)}
                                      className="text-xs h-7.5 px-2.5 gap-1 rounded-lg text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                      aria-label={`Pratinjau data kelas ${item.nama_kelas}`}
                                    >
                                      <Eye size={12} />
                                      <span>Pratinjau</span>
                                    </Button>

                                    {!readOnly && (
                                      <>
                                        <Button
                                          size="sm"
                                          type="button"
                                          disabled={isSyncing}
                                          onClick={() => handleTriggerSync(item.id)}
                                          className={cn(
                                            'text-xs h-7.5 px-2.5 gap-1 rounded-lg font-semibold shadow-2xs',
                                            item.status === 'SYNCED'
                                              ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                              : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                          )}
                                          aria-label={`Sinkronkan data kelas ${item.nama_kelas} ke e-Rapor`}
                                        >
                                          <RefreshCw size={11} className={cn(isSyncing && 'animate-spin')} />
                                          <span>{item.status === 'SYNCED' ? 'Sinkron Ulang' : '1-Click Sync'}</span>
                                        </Button>

                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          type="button"
                                          disabled={isDeleting}
                                          onClick={() => handleDeleteSheet(item)}
                                          className="h-7.5 w-7.5 p-0 text-slate-400 hover:text-rose-600 rounded-lg"
                                          aria-label={`Hapus lembar penampung kelas ${item.nama_kelas}`}
                                          title="Hapus dari Hub"
                                        >
                                          <Trash2 size={13} />
                                        </Button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    /* Grid Kartu Rombel (Mode Kartu Alternatif) */
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 w-full">
                      {classItems?.map((item) => {
                        const isSyncing = syncMutation.isPending && syncMutation.variables?.id === item.id;
                        const isDeleting = deleteMutation.isPending && deleteMutation.variables === item.id;
                        const isChecked = selectedIds.has(item.id);

                        return (
                          <div
                            key={item.id}
                            className={cn(
                              'rounded-2xl border shadow-2xs hover:shadow-md transition-all p-4 sm:p-5 flex flex-col justify-between space-y-4 min-w-0',
                              isChecked
                                ? 'bg-indigo-50/20 dark:bg-indigo-950/20 border-indigo-500 ring-2 ring-indigo-500/20'
                                : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
                            )}
                          >
                            <div className="space-y-3 min-w-0">
                              {/* Header Card */}
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() => handleToggleSelectOne(item.id)}
                                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer shrink-0"
                                      aria-label={`Pilih rombel ${item.nama_kelas}`}
                                    />
                                    <h4 className="font-bold text-slate-900 dark:text-slate-100 text-lg tracking-tight truncate">
                                      {item.nama_kelas}
                                    </h4>
                                    <Badge
                                      variant="secondary"
                                      className={cn(
                                        'text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full',
                                        item.status === 'SYNCED'
                                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200/60'
                                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 border border-amber-200/60'
                                      )}
                                    >
                                      {item.status === 'SYNCED' ? 'Tersinkron' : 'Siap Sinkron'}
                                    </Badge>
                                  </div>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                    {item.tahun_pelajaran_nama} • Semester {item.semester}
                                  </p>
                                  {item.sync_logs?.rolledBackAt && (
                                    <div
                                      className="text-[10px] text-violet-600 dark:text-violet-400 mt-1 flex items-center gap-1"
                                      title={`Riwayat Rollback terakhir: ${formatDateTime(item.sync_logs.rolledBackAt)}${item.sync_logs.rolledBackBy ? ` oleh ${item.sync_logs.rolledBackBy}` : ''}`}
                                    >
                                      <RotateCcw size={10} className="shrink-0" />
                                      <span className="truncate">
                                        Pernah Rollback · {formatDateTime(item.sync_logs.rolledBackAt)}
                                        {(item.sync_logs.rollbackHistory?.length || 0) > 1
                                          ? ` (${item.sync_logs.rollbackHistory?.length}x)`
                                          : ''}
                                      </span>
                                    </div>
                                  )}
                                </div>

                                <a
                                  href={item.source_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Buka Google Sheet asli di tab baru"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                                  aria-label={`Buka Google Sheet kelas ${item.nama_kelas}`}
                                >
                                  <ExternalLink size={16} aria-hidden="true" />
                                </a>
                              </div>

                              {/* Metadata Specs - Grid Responsive */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-xs">
                                <div className="min-w-0">
                                  <span className="text-[10px] font-medium text-slate-400 block uppercase">Wali Kelas</span>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200 truncate block">
                                    {item.wali_kelas_nama || 'Belum terisi'}
                                  </span>
                                </div>
                                <div className="min-w-0">
                                  <span className="text-[10px] font-medium text-slate-400 block uppercase">Konsentrasi</span>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200 truncate block">
                                    {item.jurusan_nama || 'Umum'}
                                  </span>
                                </div>
                                <div className="mt-1">
                                  <span className="text-[10px] font-medium text-slate-400 block uppercase">Daftar Siswa</span>
                                  <span className="font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                                    {item.total_siswa} Siswa
                                  </span>
                                </div>
                                <div className="mt-1">
                                  <span className="text-[10px] font-medium text-slate-400 block uppercase">Mata Pelajaran</span>
                                  <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                                    {item.total_mapel} Mapel
                                  </span>
                                </div>
                              </div>

                              {/* Status Sync Timestamp Menggunakan Timezone & Date Standard */}
                              {item.last_synced_at && (
                                <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                                  <Check size={12} aria-hidden="true" />
                                  <span className="truncate">
                                    Terakhir disinkronkan: {formatDateTime(item.last_synced_at)}
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Action Buttons */}
                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                type="button"
                                onClick={() => handleOpenPreview(item.id)}
                                className="text-xs h-8 gap-1.5 rounded-xl text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                                aria-label={`Pratinjau data kelas ${item.nama_kelas}`}
                              >
                                <Eye size={13} aria-hidden="true" />
                                <span>Pratinjau Data</span>
                              </Button>

                              {!readOnly && (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Button
                                    size="sm"
                                    type="button"
                                    disabled={isSyncing}
                                    onClick={() => handleTriggerSync(item.id)}
                                    className={cn(
                                      'text-xs h-8 gap-1.5 rounded-xl font-semibold shadow-2xs',
                                      item.status === 'SYNCED'
                                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                        : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                    )}
                                    aria-label={`Sinkronkan data kelas ${item.nama_kelas} ke e-Rapor`}
                                  >
                                    <RefreshCw size={12} className={cn(isSyncing && 'animate-spin')} aria-hidden="true" />
                                    <span>{item.status === 'SYNCED' ? 'Sinkron Ulang' : '1-Click Sync'}</span>
                                  </Button>

                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() => handleDeleteSheet(item)}
                                    className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 rounded-xl"
                                    aria-label={`Hapus lembar penampung kelas ${item.nama_kelas}`}
                                    title="Hapus dari Hub"
                                  >
                                    <Trash2 size={14} aria-hidden="true" />
                                  </Button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </SectionCard>

      {/* ── BAR AKSI BULK DELETE MELAYANG (Floating Action Bar) ── */}
      {selectedIds.size > 0 && !readOnly && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 dark:bg-slate-800/95 backdrop-blur-md text-white px-5 py-3 rounded-2xl shadow-2xl border border-slate-700/80 flex items-center gap-4 animate-in fade-in slide-in-from-bottom-4 duration-200 max-w-[90vw]">
          <div className="flex items-center gap-2">
            <CheckSquare size={18} className="text-indigo-400 shrink-0" />
            <span className="text-xs font-semibold whitespace-nowrap">
              <strong>{selectedIds.size}</strong> Rombel Terpilih
            </span>
          </div>
          <div className="h-4 w-px bg-slate-700 shrink-0" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearSelection}
              className="text-xs text-slate-400 hover:text-white transition-colors cursor-pointer px-2 py-1 whitespace-nowrap"
              aria-label="Batal seleksi rombel"
            >
              Batal
            </button>
            <Button
              type="button"
              size="sm"
              disabled={bulkSyncMutation.isPending || bulkDeleteMutation.isPending}
              onClick={handleBulkSync}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs h-8 px-3.5 rounded-xl gap-1.5 shadow-sm whitespace-nowrap cursor-pointer"
              aria-label={`Sinkronkan ${selectedIds.size} rombel terpilih ke e-Rapor`}
            >
              <RefreshCw size={13} className={cn(bulkSyncMutation.isPending && 'animate-spin')} />
              <span>{bulkSyncMutation.isPending ? 'Menyinkronkan...' : `Sinkronkan (${selectedIds.size})`}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRepairMapel}
              className="bg-transparent border-slate-600 text-slate-200 hover:bg-slate-700 font-semibold text-xs h-8 px-3 rounded-xl whitespace-nowrap cursor-pointer"
              aria-label="Perbaiki nilai salah mapel pada rombel terpilih"
            >
              <span>Perbaiki Mapel</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isRollingBack || bulkSyncMutation.isPending || bulkDeleteMutation.isPending}
              onClick={handleRollbackSync}
              className="bg-transparent border-amber-500/60 text-amber-300 hover:bg-amber-950/50 font-semibold text-xs h-8 px-3 rounded-xl gap-1.5 whitespace-nowrap cursor-pointer"
              aria-label="Rollback hasil sinkronisasi pada rombel terpilih"
            >
              <RotateCcw size={13} className={cn(isRollingBack && 'animate-spin')} />
              <span>{isRollingBack ? 'Memproses...' : 'Rollback Sync'}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={bulkDeleteMutation.isPending || bulkSyncMutation.isPending}
              onClick={handleBulkDelete}
              className="bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs h-8 px-3.5 rounded-xl gap-1.5 shadow-sm whitespace-nowrap cursor-pointer"
              aria-label={`Hapus ${selectedIds.size} rombel terpilih`}
            >
              <Trash2 size={13} className={cn(bulkDeleteMutation.isPending && 'animate-spin')} />
              <span>Hapus ({selectedIds.size})</span>
            </Button>
          </div>
        </div>
      )}

      {/* ── MODAL 1: HUBUNGKAN GOOGLE SHEET (Suspense & Lazy Loaded) ── */}
      <Suspense fallback={<div className="p-4 text-center"><Loader /></div>}>
        {isFetchModalOpen && (
          <RaporStagingFetchModal
            isOpen={isFetchModalOpen}
            onClose={handleCloseFetchModal}
            onSubmit={handleFetchSubmit}
            isPending={fetchMutation.isPending}
          />
        )}
      </Suspense>

      {/* ── MODAL 2: PRATINJAU INTERAKTIF (Suspense & Lazy Loaded) ── */}
      <Suspense fallback={<div className="p-4 text-center"><Loader /></div>}>
        {previewId && (
          <RaporStagingDetailModal
            isOpen={!!previewId}
            onClose={handleClosePreview}
            previewData={previewData}
            isLoading={isLoadingPreview}
            onSync={handleTriggerSync}
          />
        )}
      </Suspense>

      {/* ── MODAL 3: PEMERIKSAAN KESIAPAN SLOT (PRE-SYNC) ── */}
      <Suspense fallback={<div className="p-4 text-center"><Loader /></div>}>
        {preSyncTargetId && (
          <RaporStagingPreSyncModal
            isOpen={!!preSyncTargetId}
            onClose={handleClosePreSync}
            report={preSyncReport || null}
            isLoading={isLoadingPreSync}
            onConfirmSync={handleConfirmPreSync}
            isSyncing={syncMutation.isPending}
          />
        )}
      </Suspense>

      {/* ── MODAL 4: BACKFILL DATA MASTER RAPOR (WALI KELAS & SETTING RAPOR) ── */}
      <Suspense fallback={<div className="p-4 text-center"><Loader /></div>}>
        {isBackfillMasterModalOpen && (
          <RaporStagingBackfillMasterModal
            isOpen={isBackfillMasterModalOpen}
            onClose={handleCloseBackfillMasterModal}
          />
        )}
      </Suspense>

      {/* ── MODAL 5: PEMERIKSAAN PEMETAAN MAPEL & BULK PRE-SYNC ── */}
      <Suspense fallback={<div className="p-4 text-center"><Loader /></div>}>
        {bulkPreSyncIds && bulkPreSyncIds.length > 0 && (
          <RaporStagingBulkPreSyncModal
            isOpen={!!bulkPreSyncIds && bulkPreSyncIds.length > 0}
            onClose={handleCloseBulkPreSync}
            report={bulkPreSyncReport || null}
            isLoading={isLoadingBulkPreSync}
            isSyncing={bulkSyncMutation.isPending}
            onConfirmBulkSync={handleConfirmBulkSync}
          />
        )}
      </Suspense>
    </div>
  );
});
