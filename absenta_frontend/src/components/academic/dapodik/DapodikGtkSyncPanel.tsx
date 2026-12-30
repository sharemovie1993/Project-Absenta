import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  UserPlus,
  Users,
  Search,
  Download,
  HardDrive,
  Server,
  Clock,
  Key,
  CheckSquare,
  SlidersHorizontal,
  GitMerge,
  ArrowRight,
  X,
  Info,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, DebouncedSearchInput } from '@/components/ui';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import {
  getDapodikGtkComparison,
  syncDapodikGtk,
  type ReconciledGtk,
  type StudentReconciliationStatus,
} from '@/api/dapodik.api';
import {
  DapodikGtkFieldSyncModal,
  type DapodikGtkSyncProgress,
} from './DapodikGtkFieldSyncModal';

interface DapodikGtkSyncPanelProps {
  sourceMode: 'LIVE' | 'STAGING';
  onSourceModeChange: (mode: 'LIVE' | 'STAGING') => void;
  onOpenConnectionModal: () => void;
}

const GTK_UPDATE_FIELDS: Array<{ key: string; label: string; defaultChecked: boolean }> = [
  { key: 'nip', label: 'NIP', defaultChecked: true },
  { key: 'nuptk', label: 'NUPTK', defaultChecked: true },
  { key: 'nik', label: 'NIK', defaultChecked: true },
  { key: 'jenis_kelamin', label: 'Jenis Kelamin', defaultChecked: true },
  { key: 'tempat_lahir', label: 'Tempat Lahir', defaultChecked: true },
  { key: 'tanggal_lahir', label: 'Tanggal Lahir', defaultChecked: true },
  { key: 'status_kepegawaian', label: 'Status Kepegawaian', defaultChecked: true },
  { key: 'jenis_ptk', label: 'Jenis PTK (Pendidik/Tendik)', defaultChecked: true },
  { key: 'jabatan', label: 'Jabatan (jika kosong)', defaultChecked: true },
  { key: 'agama', label: 'Agama', defaultChecked: true },
  { key: 'no_hp', label: 'No. HP', defaultChecked: false },
  { key: 'alamat', label: 'Alamat', defaultChecked: false },
  { key: 'pendidikan_terakhir', label: 'Pendidikan Terakhir', defaultChecked: true },
  { key: 'pangkat_golongan', label: 'Pangkat / Golongan', defaultChecked: true },
  { key: 'nama_ibu_kandung', label: 'Nama Ibu Kandung', defaultChecked: true },
];

const STATUS_BADGE: Record<StudentReconciliationStatus, { label: string; cls: string }> = {
  MATCH: {
    label: 'Sinkron',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  },
  MISMATCH: {
    label: 'Selisih Data',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  },
  DAPODIK_ONLY: {
    label: 'Belum di Absenta',
    cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  },
  ABSENTA_ONLY: {
    label: 'Hanya di Absenta',
    cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

const normalizeGtkName = (name: string): string =>
  (name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Hitung kemiripan nama (0..100) berbasis bigram Dice agar kandidat merge paling mirip otomatis berada di urutan teratas */
const computeNameSimilarity = (a: string, b: string): number => {
  const s1 = normalizeGtkName(a);
  const s2 = normalizeGtkName(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 100;
  if (s1.length < 2 || s2.length < 2) return 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) || 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const count = bigrams.get(bg) || 0;
    if (count > 0) {
      bigrams.set(bg, count - 1);
      intersection++;
    }
  }
  return Math.round((2 * intersection * 100) / (s1.length - 1 + (s2.length - 1)));
};

export const DapodikGtkSyncPanel: React.FC<DapodikGtkSyncPanelProps> = ({
  sourceMode,
  onSourceModeChange,
  onOpenConnectionModal,
}) => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StudentReconciliationStatus>('ALL');
  const [ptkFilter, setPtkFilter] = useState<'ALL' | 'PENDIDIK' | 'TENAGA_KEPENDIDIKAN'>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showFieldPicker, setShowFieldPicker] = useState(false);
  const [selectedFields, setSelectedFields] = useState<string[]>(
    GTK_UPDATE_FIELDS.filter((f) => f.defaultChecked).map((f) => f.key)
  );
  const [isFetchingFresh, setIsFetchingFresh] = useState(false);
  const [isGtkFieldSyncModalOpen, setIsGtkFieldSyncModalOpen] = useState(false);
  const [gtkFieldSyncTargets, setGtkFieldSyncTargets] = useState<ReconciledGtk[]>([]);
  const [gtkFieldSyncProgress, setGtkFieldSyncProgress] = useState<DapodikGtkSyncProgress | null>(null);

  // State Modal Gabung (Merge) GTK Dapodik <-> GTK Absenta (anti duplikasi saat NUPTK/NIK belum terisi & ejaan nama sedikit beda)
  const [mergeSourceDapodik, setMergeSourceDapodik] = useState<ReconciledGtk | null>(null);
  const [mergeTargetAbsentaId, setMergeTargetAbsentaId] = useState<string>('');
  const [mergeSyncName, setMergeSyncName] = useState<boolean>(false);
  const [isMerging, setIsMerging] = useState<boolean>(false);

  const { data: res, isLoading, isError, error } = useQuery({
    queryKey: ['dapodik-gtk-comparison', sourceMode],
    queryFn: () => getDapodikGtkComparison(false, sourceMode),
    staleTime: 60_000,
    retry: 1,
  });

  const report = res?.data;
  const gtkList = report?.gtkList || [];
  const summary = report?.summary;
  const cacheInfo = report?.cacheInfo;

  const dapodikOnlyGtks = useMemo(
    () => gtkList.filter((g) => g.status === 'DAPODIK_ONLY'),
    [gtkList]
  );
  const absentaOnlyGtks = useMemo(
    () => gtkList.filter((g) => g.status === 'ABSENTA_ONLY'),
    [gtkList]
  );

  // Urutkan kandidat GTK Absenta berdasarkan kemiripan nama dengan GTK Dapodik yang sedang digabung
  const mergeAbsentaCandidates = useMemo(() => {
    if (!mergeSourceDapodik) return [];
    return absentaOnlyGtks
      .map((g) => ({
        gtk: g,
        similarity: computeNameSimilarity(mergeSourceDapodik.nama, g.nama),
      }))
      .sort((a, b) => b.similarity - a.similarity || a.gtk.nama.localeCompare(b.gtk.nama, 'id'));
  }, [mergeSourceDapodik, absentaOnlyGtks]);

  const selectedMergeTargetAbsenta = useMemo(
    () => absentaOnlyGtks.find((g) => (g.absentaRaw?.id || g.id) === mergeTargetAbsentaId) || null,
    [absentaOnlyGtks, mergeTargetAbsentaId]
  );

  const handleOpenMergeFromDapodik = (dapodikItem: ReconciledGtk) => {
    setMergeSourceDapodik(dapodikItem);
    setMergeSyncName(false);
    // Otomatis pilih kandidat Absenta dengan kemiripan nama tertinggi (>= 55%)
    const best = absentaOnlyGtks
      .map((g) => ({ id: g.absentaRaw?.id || g.id, score: computeNameSimilarity(dapodikItem.nama, g.nama) }))
      .sort((a, b) => b.score - a.score)[0];
    setMergeTargetAbsentaId(best && best.score >= 55 ? best.id : '');
  };

  const handleOpenMergeFromAbsenta = (absentaItem: ReconciledGtk) => {
    setMergeSyncName(false);
    setMergeTargetAbsentaId(absentaItem.absentaRaw?.id || absentaItem.id);
    // Cari kandidat Dapodik paling mirip
    const best = dapodikOnlyGtks
      .map((g) => ({ item: g, score: computeNameSimilarity(absentaItem.nama, g.nama) }))
      .sort((a, b) => b.score - a.score)[0];
    setMergeSourceDapodik(best?.item || dapodikOnlyGtks[0] || null);
  };

  const handleConfirmMerge = async () => {
    if (!mergeSourceDapodik || !selectedMergeTargetAbsenta) {
      toast.warning('Pilih pasangan GTK Dapodik dan GTK Absenta terlebih dahulu.');
      return;
    }
    const targetAbsentaId = selectedMergeTargetAbsenta.absentaRaw?.id || selectedMergeTargetAbsenta.id;
    const fieldsToMerge = [
      ...(mergeSyncName ? ['nama'] : []),
      'nuptk',
      'nik',
      'nip',
      'jenis_kelamin',
      'tempat_lahir',
      'tanggal_lahir',
      'status_kepegawaian',
      'jenis_ptk',
      'jabatan',
      'tmt_guru',
      'agama',
      'pendidikan_terakhir',
      'pangkat_golongan',
      'nama_ibu_kandung',
    ];

    try {
      setIsMerging(true);
      await syncDapodikGtk({
        action: 'UPDATE_SELECTED',
        fields_to_update: fieldsToMerge,
        gtkList: [
          {
            absentaId: targetAbsentaId,
            nama: mergeSourceDapodik.nama,
            nip: mergeSourceDapodik.nip,
            nuptk: mergeSourceDapodik.nuptk,
            nik: mergeSourceDapodik.nik,
            jenis_kelamin: mergeSourceDapodik.jenis_kelamin,
            tempat_lahir: mergeSourceDapodik.tempat_lahir,
            tanggal_lahir: mergeSourceDapodik.tanggal_lahir,
            status_kepegawaian: mergeSourceDapodik.status_kepegawaian,
            jenis_ptk: mergeSourceDapodik.jenis_ptk_dapodik || mergeSourceDapodik.jenis_ptk,
            jabatan:
              mergeSourceDapodik.jabatan ||
              mergeSourceDapodik.dapodikRaw?.jabatan_ptk_id_str ||
              mergeSourceDapodik.jenis_ptk_dapodik,
            tmt_guru: mergeSourceDapodik.tmt_guru || mergeSourceDapodik.dapodikRaw?.tanggal_surat_tugas || null,
            agama: mergeSourceDapodik.agama,
            no_hp: mergeSourceDapodik.no_hp,
            email: mergeSourceDapodik.email,
            alamat: mergeSourceDapodik.alamat,
            pendidikan_terakhir: mergeSourceDapodik.pendidikan_terakhir,
            pangkat_golongan: mergeSourceDapodik.pangkat_golongan,
            nama_ibu_kandung: mergeSourceDapodik.nama_ibu_kandung,
          },
        ],
      });
      toast.success(
        `Berhasil menggabungkan & menautkan "${mergeSourceDapodik.nama}" (Dapodik) ke akun "${selectedMergeTargetAbsenta.nama}" (Absenta).`
      );
      setMergeSourceDapodik(null);
      setMergeTargetAbsentaId('');
      queryClient.invalidateQueries({ queryKey: ['dapodik-gtk-comparison'] });
      queryClient.invalidateQueries({ queryKey: ['guru'] });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menggabungkan data GTK.');
    } finally {
      setIsMerging(false);
    }
  };

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gtkList.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (ptkFilter !== 'ALL' && item.jenis_ptk !== ptkFilter) return false;
      if (q) {
        const hay = `${item.nama} ${item.nip || ''} ${item.nuptk || ''} ${item.nik || ''} ${item.status_kepegawaian || ''} ${item.jenis_ptk_dapodik || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [gtkList, statusFilter, ptkFilter, search]);

  const handleFetchFresh = async () => {
    setIsFetchingFresh(true);
    try {
      const fresh = await getDapodikGtkComparison(true, 'LIVE');
      queryClient.setQueryData(['dapodik-gtk-comparison', sourceMode], fresh);
      queryClient.setQueryData(['dapodik-gtk-comparison', 'LIVE'], fresh);
      queryClient.setQueryData(['dapodik-gtk-comparison', 'STAGING'], fresh);
      toast.success(`Berhasil menarik ${fresh.data.summary.totalDapodik} data GTK terbaru dari Dapodik (/WebService/getGtk)`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menarik data GTK dari Dapodik');
    } finally {
      setIsFetchingFresh(false);
    }
  };

  const syncMutation = useMutation({
    mutationFn: (params: { action: 'UPDATE_SELECTED' | 'IMPORT_SELECTED'; items: ReconciledGtk[] }) =>
      syncDapodikGtk({
        action: params.action,
        fields_to_update: params.action === 'UPDATE_SELECTED' ? selectedFields : undefined,
        gtkList: params.items.map((item) => ({
          absentaId: item.absentaRaw?.id || (item.status !== 'DAPODIK_ONLY' ? item.id : undefined),
          nama: item.nama,
          nip: item.nip,
          nuptk: item.nuptk,
          nik: item.nik,
          jenis_kelamin: item.jenis_kelamin,
          tempat_lahir: item.tempat_lahir,
          tanggal_lahir: item.tanggal_lahir,
          status_kepegawaian: item.status_kepegawaian,
          jenis_ptk: item.jenis_ptk_dapodik || item.jenis_ptk,
          jabatan: item.jabatan || item.dapodikRaw?.jabatan_ptk_id_str || item.jenis_ptk_dapodik,
          tmt_guru: item.tmt_guru || item.dapodikRaw?.tanggal_surat_tugas || null,
          agama: item.agama,
          no_hp: item.no_hp,
          email: item.email,
          alamat: item.alamat,
          pendidikan_terakhir: item.pendidikan_terakhir,
          pangkat_golongan: item.pangkat_golongan,
          nama_ibu_kandung: item.nama_ibu_kandung,
        })),
      }),
    onSuccess: (data) => {
      if (data.errors && data.errors.length > 0) {
        toast.warning(`${data.message} — Cek detail: ${data.errors[0]}`);
      } else {
        toast.success(data.message);
      }
      setSelectedIds([]);
      queryClient.invalidateQueries({ queryKey: ['dapodik-gtk-comparison'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-global-action-hub'] });
      queryClient.invalidateQueries({ queryKey: ['my-action-hub'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyinkronkan data GTK');
    },
  });

  const selectedItems = useMemo(
    () => gtkList.filter((g) => selectedIds.includes(g.id)),
    [gtkList, selectedIds]
  );
  const selectedUpdatable = useMemo(
    () => selectedItems.filter((g) => g.status === 'MISMATCH' || g.status === 'MATCH'),
    [selectedItems]
  );
  const selectedImportable = useMemo(
    () => selectedItems.filter((g) => g.status === 'DAPODIK_ONLY'),
    [selectedItems]
  );

  const handleOpenGtkFieldSync = (targets: ReconciledGtk[]) => {
    if (!targets || targets.length === 0) {
      toast.warning('Pilih setidaknya 1 GTK / Guru untuk diperbarui.');
      return;
    }
    setGtkFieldSyncTargets(targets);
    setGtkFieldSyncProgress(null);
    setIsGtkFieldSyncModalOpen(true);
  };

  const handleExecuteGtkFieldSync = async (fieldsToUpdate: string[]) => {
    if (!gtkFieldSyncTargets || gtkFieldSyncTargets.length === 0) return;

    const BATCH_SIZE = 25;
    const totalBatches = Math.ceil(gtkFieldSyncTargets.length / BATCH_SIZE);
    let processed = 0;
    let successCount = 0;
    let failedCount = 0;
    let lastError = '';

    setGtkFieldSyncProgress({
      processed: 0,
      total: gtkFieldSyncTargets.length,
      successCount: 0,
      failedCount: 0,
      currentBatch: 1,
      totalBatches,
      status: 'RUNNING',
    });

    for (let i = 0; i < totalBatches; i++) {
      const batch = gtkFieldSyncTargets.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE);
      setGtkFieldSyncProgress((prev) => (prev ? { ...prev, currentBatch: i + 1 } : prev));
      try {
        const res = await syncDapodikGtk({
          action: 'UPDATE_SELECTED',
          fields_to_update: fieldsToUpdate,
          gtkList: batch.map((item) => ({
            absentaId: item.absentaId || item.absentaRaw?.id || item.id,
            nama: item.nama,
            nip: item.nip,
            nuptk: item.nuptk,
            nik: item.nik,
            jenis_kelamin: item.jenis_kelamin,
            tempat_lahir: item.tempat_lahir,
            tanggal_lahir: item.tanggal_lahir,
            status_kepegawaian: item.status_kepegawaian,
            jenis_ptk: item.jenis_ptk_dapodik || item.jenis_ptk,
            jabatan: item.jabatan || item.dapodikRaw?.jabatan_ptk_id_str || item.jenis_ptk_dapodik,
            tmt_guru: item.tmt_guru || item.dapodikRaw?.tanggal_surat_tugas || null,
            agama: item.agama,
            no_hp: item.no_hp,
            email: item.email,
            alamat: item.alamat,
            pendidikan_terakhir: item.pendidikan_terakhir,
            pangkat_golongan: item.pangkat_golongan,
            nama_ibu_kandung: item.nama_ibu_kandung,
          })),
        });
        const errLen = Array.isArray(res?.errors) ? res.errors.length : 0;
        const okInBatch = Math.max(0, batch.length - errLen);
        successCount += okInBatch;
        failedCount += errLen;
        if (errLen > 0) lastError = res.errors[0];
      } catch (err: any) {
        failedCount += batch.length;
        lastError = err?.response?.data?.message || err?.message || 'Gagal menyinkronkan batch GTK';
      }
      processed += batch.length;
      setGtkFieldSyncProgress({
        processed,
        total: gtkFieldSyncTargets.length,
        successCount,
        failedCount,
        currentBatch: i + 1,
        totalBatches,
        status:
          processed >= gtkFieldSyncTargets.length
            ? failedCount > 0 && successCount === 0
              ? 'ERROR'
              : 'DONE'
            : 'RUNNING',
        errorMessage: lastError || undefined,
      });
    }

    setSelectedIds([]);
    queryClient.invalidateQueries({ queryKey: ['dapodik-gtk-comparison'] });
    queryClient.invalidateQueries({ queryKey: ['guru'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-global-action-hub'] });
    queryClient.invalidateQueries({ queryKey: ['my-action-hub'] });

    if (successCount > 0) {
      toast.success(`Berhasil memperbarui ${successCount} dari ${gtkFieldSyncTargets.length} GTK dari Dapodik.`);
    } else if (lastError) {
      toast.error(lastError);
    }
  };

  const toggleSelectAll = () => {
    const actionableIds = filteredList
      .filter((g) => g.status !== 'ABSENTA_ONLY')
      .map((g) => g.id);
    if (actionableIds.length > 0 && actionableIds.every((id) => selectedIds.includes(id))) {
      setSelectedIds([]);
    } else {
      setSelectedIds(actionableIds);
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleField = (key: string) => {
    setSelectedFields((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Toolbar GTK */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-200/70 dark:border-emerald-800/60">
            <Users className="w-3.5 h-3.5" />
            WebService/getGtk (Guru &amp; Tendik)
          </span>
          {cacheInfo?.cachedAt && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
              <Clock className="w-3 h-3" />
              Snapshot: <strong>{new Date(cacheInfo.cachedAt).toLocaleString('id-ID')}</strong>
              <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                ({cacheInfo.sourceMode === 'LIVE' ? 'Live Port 5774' : 'Staging Platform'})
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px]">
            <button
              type="button"
              onClick={() => onSourceModeChange('STAGING')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                sourceMode === 'STAGING'
                  ? 'bg-amber-500 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <HardDrive className="w-3 h-3" />
              Staging
            </button>
            <button
              type="button"
              onClick={() => onSourceModeChange('LIVE')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                sourceMode === 'LIVE'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Server className="w-3 h-3" />
              Live
            </button>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowFieldPicker((p) => !p)}
            className="h-7 px-2.5 text-[11px] font-semibold gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
            Kolom Update ({selectedFields.length})
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={onOpenConnectionModal}
            className="h-7 px-2.5 text-[11px] font-semibold gap-1.5"
          >
            <Key className="w-3.5 h-3.5 text-indigo-500" />
            Koneksi
          </Button>

          <Button
            size="sm"
            variant="primary"
            onClick={handleFetchFresh}
            disabled={isFetchingFresh || isLoading}
            className="h-7 px-2.5 text-[11px] font-semibold gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetchingFresh ? 'animate-spin' : ''}`} />
            {isFetchingFresh ? 'Menarik GTK...' : 'Tarik GTK Baru'}
          </Button>
        </div>
      </div>

      {/* Picker Kolom Pembaruan */}
      {showFieldPicker && (
        <div className="p-3.5 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/70 dark:border-indigo-900/50 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
              Pilih Kolom yang Akan Diperbarui Saat Sinkronisasi GTK (Akun Login &amp; Password Tidak Diubah):
            </p>
            <button
              type="button"
              onClick={() => setShowFieldPicker(false)}
              className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
            >
              Tutup
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {GTK_UPDATE_FIELDS.map((f) => {
              const checked = selectedFields.includes(f.key);
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => toggleField(f.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                    checked
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {checked ? '✓ ' : ''}
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {cacheInfo?.fallbackReason && (
        <div className="px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Mode Live tidak terjangkau, menampilkan Snapshot Staging GTK: {cacheInfo.fallbackReason}</span>
        </div>
      )}

      {/* KPI Strip */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { label: 'GTK Dapodik', val: summary.totalDapodik, cls: 'text-indigo-600 dark:text-indigo-400', filter: 'ALL' as const },
            { label: 'GTK Absenta', val: summary.totalAbsenta, cls: 'text-slate-800 dark:text-slate-100', filter: 'ALL' as const },
            { label: 'Sinkron', val: summary.matchCount, cls: 'text-emerald-600 dark:text-emerald-400', filter: 'MATCH' as const },
            { label: 'Selisih Data', val: summary.mismatchCount, cls: 'text-amber-600 dark:text-amber-400', filter: 'MISMATCH' as const },
            { label: 'Belum di Absenta', val: summary.dapodikOnlyCount, cls: 'text-blue-600 dark:text-blue-400', filter: 'DAPODIK_ONLY' as const },
            { label: 'Hanya di Absenta', val: summary.absentaOnlyCount, cls: 'text-slate-500 dark:text-slate-400', filter: 'ABSENTA_ONLY' as const },
          ].map((k) => (
            <button
              key={k.label}
              type="button"
              onClick={() => setStatusFilter(k.filter)}
              className={`p-3 rounded-xl bg-white dark:bg-slate-900 border text-left transition cursor-pointer ${
                statusFilter === k.filter && k.filter !== 'ALL'
                  ? 'border-blue-500 ring-1 ring-blue-500/30'
                  : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{k.label}</div>
              <div className={`text-xl font-black mt-0.5 ${k.cls}`}>{k.val}</div>
            </button>
          ))}
        </div>
      )}

      {/* Filter & Bulk Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="w-full sm:w-64">
            <DebouncedSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Cari nama, NIP, NUPTK, NIK..."
              size="sm"
            />
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {(
              [
                { id: 'ALL', label: 'Semua' },
                { id: 'MISMATCH', label: 'Selisih' },
                { id: 'DAPODIK_ONLY', label: 'Belum di Absenta' },
                { id: 'MATCH', label: 'Sinkron' },
                { id: 'ABSENTA_ONLY', label: 'Hanya Absenta' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            value={ptkFilter}
            onChange={(e) => setPtkFilter(e.target.value as any)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">Semua PTK</option>
            <option value="PENDIDIK">Pendidik (Guru)</option>
            <option value="TENAGA_KEPENDIDIKAN">Tenaga Kependidikan (TU/Staf)</option>
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {selectedUpdatable.length > 0 && (
            <Button
              size="sm"
              variant="primary"
              disabled={syncMutation.isPending || gtkFieldSyncProgress?.status === 'RUNNING'}
              onClick={() => handleOpenGtkFieldSync(selectedUpdatable)}
              className="h-8 px-3 text-[11px] font-bold gap-1.5"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Perbarui Biodata GTK ({selectedUpdatable.length})
            </Button>
          )}
          {selectedImportable.length > 0 && (
            <Button
              size="sm"
              variant="primary"
              disabled={syncMutation.isPending}
              onClick={() => syncMutation.mutate({ action: 'IMPORT_SELECTED', items: selectedImportable })}
              className="h-8 px-3 text-[11px] font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Impor Baru ({selectedImportable.length})
            </Button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="py-12 text-center text-xs text-slate-400">
            Menjalankan komparasi data Guru &amp; Tendik (GTK) Dapodik...
          </div>
        ) : isError ? (
          <div className="p-8 text-center space-y-2">
            <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Gagal Memuat Data GTK dari Dapodik
            </p>
            <p className="text-[11px] text-slate-500 max-w-md mx-auto">
              {(error as any)?.response?.data?.message || (error as any)?.message || 'Pastikan Web Service Dapodik aktif di port 5774.'}
            </p>
            <Button size="sm" variant="outline" onClick={handleFetchFresh} className="mt-2 text-xs">
              Coba Tarik Ulang
            </Button>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 flex flex-col items-center gap-1.5">
            <Search className="w-6 h-6 opacity-40" />
            <span>Tidak ada data GTK yang sesuai filter.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="p-3 w-9">
                    <input
                      type="checkbox"
                      onChange={toggleSelectAll}
                      checked={
                        filteredList.filter((g) => g.status !== 'ABSENTA_ONLY').length > 0 &&
                        filteredList
                          .filter((g) => g.status !== 'ABSENTA_ONLY')
                          .every((g) => selectedIds.includes(g.id))
                      }
                      className="w-3.5 h-3.5 accent-blue-600 cursor-pointer"
                    />
                  </th>
                  <th className="p-3">Nama GTK &amp; Jenis PTK</th>
                  <th className="p-3">NIP / NUPTK / NIK</th>
                  <th className="p-3">Kepegawaian</th>
                  <th className="p-3">Status &amp; Selisih Data</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredList.map((item) => {
                  const st = STATUS_BADGE[item.status];
                  const canSelect = item.status !== 'ABSENTA_ONLY';
                  return (
                    <tr key={`${item.status}-${item.id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="p-3 align-top">
                        {canSelect && (
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(item.id)}
                            onChange={() => toggleSelectOne(item.id)}
                            className="w-3.5 h-3.5 accent-blue-600 cursor-pointer mt-0.5"
                          />
                        )}
                      </td>
                      <td className="p-3 align-top">
                        <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                          <span>{item.nama}</span>
                          {item.matchedBy && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[9px] font-bold text-slate-500">
                              Cocok via {item.matchedBy}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {item.jenis_ptk_dapodik || (item.jenis_ptk === 'TENAGA_KEPENDIDIKAN' ? 'Tenaga Kependidikan' : 'Pendidik')}
                          {item.jenis_kelamin ? ` • ${item.jenis_kelamin}` : ''}
                        </div>
                      </td>
                      <td className="p-3 align-top font-mono text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                        {item.nip && <div>NIP: {item.nip}</div>}
                        {item.nuptk && <div>NUPTK: {item.nuptk}</div>}
                        {item.nik && <div>NIK: {item.nik}</div>}
                        {!item.nip && !item.nuptk && !item.nik && <span className="text-slate-400 italic">-</span>}
                      </td>
                      <td className="p-3 align-top text-[11px] text-slate-600 dark:text-slate-300">
                        <div className="font-semibold">{item.status_kepegawaian || '-'}</div>
                        {item.pangkat_golongan && (
                          <div className="text-[10px] text-slate-400">{item.pangkat_golongan}</div>
                        )}
                      </td>
                      <td className="p-3 align-top space-y-1.5">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.cls}`}>
                          {item.status === 'MATCH' && <CheckCircle2 className="w-3 h-3" />}
                          {st.label}
                        </span>
                        {item.diffs.length > 0 && (
                          <div className="space-y-0.5 text-[10px]">
                            {item.diffs.map((d) => (
                              <div key={d.field} className="text-slate-600 dark:text-slate-300">
                                <span className="font-bold">{d.label}:</span>{' '}
                                <span className="line-through text-rose-500">{d.absentaValue || '(kosong)'}</span>{' '}
                                → <span className="font-semibold text-emerald-600 dark:text-emerald-400">{d.dapodikValue}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="p-3 align-top text-right whitespace-nowrap">
                        {item.status === 'DAPODIK_ONLY' && (
                          <div className="inline-flex items-center gap-1.5">
                            {absentaOnlyGtks.length > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={syncMutation.isPending || isMerging}
                                onClick={() => handleOpenMergeFromDapodik(item)}
                                className="h-7 px-2.5 text-[11px] font-bold gap-1 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                                title="Tautkan & gabungkan ke GTK Absenta yang sudah ada tanpa membuat duplikat"
                              >
                                <GitMerge className="w-3 h-3" />
                                Gabung
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={syncMutation.isPending || isMerging}
                              onClick={() => syncMutation.mutate({ action: 'IMPORT_SELECTED', items: [item] })}
                              className="h-7 px-2.5 text-[11px] font-bold gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                            >
                              <Download className="w-3 h-3" />
                              Impor
                            </Button>
                          </div>
                        )}
                        {item.status === 'ABSENTA_ONLY' && dapodikOnlyGtks.length > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={syncMutation.isPending || isMerging}
                            onClick={() => handleOpenMergeFromAbsenta(item)}
                            className="h-7 px-2.5 text-[11px] font-bold gap-1 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                            title="Tautkan GTK Absenta ini dengan data GTK Dapodik yang belum terdaftar"
                          >
                            <GitMerge className="w-3 h-3" />
                            Gabung Dapodik
                          </Button>
                        )}
                        {(item.status === 'MISMATCH' || item.status === 'MATCH') && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={syncMutation.isPending || gtkFieldSyncProgress?.status === 'RUNNING'}
                            onClick={() => handleOpenGtkFieldSync([item])}
                            className="h-7 px-2.5 text-[11px] font-bold gap-1 text-blue-700 border-blue-200 hover:bg-blue-50"
                          >
                            <RefreshCw className="w-3 h-3" />
                            {item.status === 'MISMATCH' ? 'Mutakhirkan' : 'Lengkapi'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Granular Kolom & Progress Real-Time GTK Dapodik */}
      <DapodikGtkFieldSyncModal
        isOpen={isGtkFieldSyncModalOpen}
        onClose={() => {
          if (gtkFieldSyncProgress?.status === 'RUNNING') return;
          setIsGtkFieldSyncModalOpen(false);
          setGtkFieldSyncProgress(null);
        }}
        targetGtks={gtkFieldSyncTargets}
        onConfirm={handleExecuteGtkFieldSync}
        isLoading={syncMutation.isPending || gtkFieldSyncProgress?.status === 'RUNNING'}
        progress={gtkFieldSyncProgress}
      />

      {/* Modal Gabung / Tautkan GTK Dapodik <-> GTK Absenta (Anti Duplikasi) */}
      {mergeSourceDapodik && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => !isMerging && setMergeSourceDapodik(null)}
        >
          <div
            className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-indigo-50/70 dark:bg-indigo-950/30">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                  <GitMerge className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                    Gabung &amp; Tautkan GTK Dapodik ke Absenta
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Menyuntikkan NUPTK, NIK &amp; biodata Dapodik ke akun GTK Absenta eksisting tanpa membuat duplikat.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isMerging}
                onClick={() => setMergeSourceDapodik(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {/* Pilih Sumber Dapodik (bisa diganti jika ada >1) */}
              {dapodikOnlyGtks.length > 1 && (
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Sumber Data Dapodik (Belum di Absenta)
                  </label>
                  <SearchableSelect
                    value={mergeSourceDapodik.id}
                    onValueChange={(id) => {
                      const found = dapodikOnlyGtks.find((g) => g.id === id);
                      if (found) handleOpenMergeFromDapodik(found);
                    }}
                    options={dapodikOnlyGtks.map((g) => ({
                      value: g.id,
                      label: `${g.nama}${g.nuptk ? ` • NUPTK ${g.nuptk}` : ''}`,
                    }))}
                    placeholder="Pilih GTK Dapodik..."
                  />
                </div>
              )}

              {/* Pilih Target GTK Absenta */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Target Akun GTK di Absenta (Hanya di Absenta)
                </label>
                <SearchableSelect
                  value={mergeTargetAbsentaId}
                  onValueChange={setMergeTargetAbsentaId}
                  options={mergeAbsentaCandidates.map(({ gtk, similarity }) => ({
                    value: gtk.absentaRaw?.id || gtk.id,
                    label: `${gtk.nama}${gtk.nip ? ` (NIP: ${gtk.nip})` : ''}${similarity >= 50 ? ` — Mirip ${similarity}%` : ''}`,
                  }))}
                  placeholder="Pilih GTK Absenta yang sama..."
                  searchPlaceholder="Cari nama atau NIP GTK Absenta..."
                />
              </div>

              {/* Pratinjau Side-by-Side */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                <div className="space-y-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase text-blue-600 dark:text-blue-400">
                    Dari Dapodik
                  </span>
                  <div className="font-bold text-slate-900 dark:text-white truncate">
                    {mergeSourceDapodik.nama}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono space-y-0.5">
                    <div>NUPTK: {mergeSourceDapodik.nuptk || '-'}</div>
                    <div>NIK: {mergeSourceDapodik.nik || '-'}</div>
                    <div>NIP: {mergeSourceDapodik.nip || '-'}</div>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {mergeSourceDapodik.status_kepegawaian || '-'}
                  </div>
                </div>

                <div className="flex justify-center text-indigo-500">
                  <ArrowRight className="w-5 h-5 rotate-90 sm:rotate-0" />
                </div>

                <div className="space-y-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">
                    Ke Akun Absenta
                  </span>
                  {selectedMergeTargetAbsenta ? (
                    <>
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {selectedMergeTargetAbsenta.nama}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono space-y-0.5">
                        <div>NUPTK: {selectedMergeTargetAbsenta.nuptk || '(kosong)'}</div>
                        <div>NIK: {selectedMergeTargetAbsenta.nik || '(kosong)'}</div>
                        <div>NIP: {selectedMergeTargetAbsenta.nip || '(kosong)'}</div>
                      </div>
                      <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                        Akun login, jadwal &amp; riwayat tetap utuh
                      </div>
                    </>
                  ) : (
                    <div className="text-[11px] text-slate-400 italic">
                      Pilih target GTK Absenta di atas
                    </div>
                  )}
                </div>
              </div>

              {/* Opsi Ejaan Nama */}
              <label className="flex items-start gap-2 cursor-pointer select-none p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                <input
                  type="checkbox"
                  checked={mergeSyncName}
                  onChange={(e) => setMergeSyncName(e.target.checked)}
                  className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
                />
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-100 block">
                    Ikut ubah nama di Absenta mengikuti ejaan Dapodik ({mergeSourceDapodik.nama})
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Biarkan tidak dicentang jika nama/gelar di Absenta sudah lebih lengkap.
                  </span>
                </div>
              </label>

              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span>
                  Setelah digabung, keduanya otomatis tertaut lewat NUPTK/NIK dan berubah menjadi status <strong>Sinkron</strong>.
                </span>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-slate-800/40">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isMerging}
                onClick={() => setMergeSourceDapodik(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isMerging || !selectedMergeTargetAbsenta}
                onClick={handleConfirmMerge}
                className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>{isMerging ? 'Menggabungkan...' : 'Gabungkan & Tautkan'}</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
