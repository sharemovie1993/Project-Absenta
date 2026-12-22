import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Globe,
  Inbox,
  ListChecks,
  Loader2,
  Lock,
  MessageSquarePlus,
  Plus,
  Printer,
  QrCode,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  saranApi,
  type SaranKotakAdmin,
  type SaranMasukItem,
  type SaranPrioritas,
  type SaranStatus,
} from '@/api/saran.api';
import { resolveProfilePhotoUrl } from '@/lib/utils';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { formatSaranJawabanValue } from './saranCbtBuilderHelper';

const KotakEditorModal = lazy(() =>
  import('./KotakEditorModal').then((m) => ({ default: m.KotakEditorModal }))
);
const KotakQrModal = lazy(() =>
  import('./KotakQrModal').then((m) => ({ default: m.KotakQrModal }))
);
const SaranPkksPrintModal = lazy(() =>
  import('./SaranPkksPrintModal').then((m) => ({ default: m.SaranPkksPrintModal }))
);

export interface SaranManagePanelProps {
  isManager: boolean;
  tenantSlug?: string;
  schoolName?: string;
  readOnly?: boolean;
  defaultUnitFilter?: string[];
}

type ManageSubTab = 'dasbor' | 'inbox' | 'kelola';

const STATUS_BADGE: Record<SaranStatus, string> = {
  BARU: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  DITELAAH: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  DIPROSES: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  SELESAI: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  DITOLAK: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
};

const PRIORITAS_BADGE: Record<SaranPrioritas, string> = {
  RENDAH: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  NORMAL: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  TINGGI: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
};

export const SaranManagePanel: React.FC<SaranManagePanelProps> = React.memo(
  ({ isManager, tenantSlug, schoolName, readOnly = false, defaultUnitFilter }) => {
    const queryClient = useQueryClient();
    const [subTab, setSubTab] = useState<ManageSubTab>('inbox');
    const [filterKotakId, setFilterKotakId] = useState<string>('');
    const [filterStatus, setFilterStatus] = useState<string>('');
    const [filterPrioritas, setFilterPrioritas] = useState<string>('');
    const [filterTahunPelajaran, setFilterTahunPelajaran] = useState<string>('');
    const [filterOverdue, setFilterOverdue] = useState(false);
    const [filterModerasi, setFilterModerasi] = useState(false);
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
    const [scopeToUnit, setScopeToUnit] = useState<boolean>(Boolean(defaultUnitFilter && defaultUnitFilter.length > 0));
    const activeUnitParam = scopeToUnit && defaultUnitFilter && defaultUnitFilter.length > 0
      ? defaultUnitFilter.join(',')
      : undefined;
    const [exportingCsv, setExportingCsv] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);

    useEffect(() => {
      const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
      return () => window.clearTimeout(t);
    }, [searchQuery]);

    const [replyText, setReplyText] = useState('');
    const [replyInternal, setReplyInternal] = useState(false);
    const [sendingReply, setSendingReply] = useState(false);
    const [updatingItem, setUpdatingItem] = useState(false);

    const [editorOpen, setEditorOpen] = useState(false);
    const [editingKotakId, setEditingKotakId] = useState<string | null>(null);
    const [qrKotak, setQrKotak] = useState<SaranKotakAdmin | null>(null);
    const [printOpen, setPrintOpen] = useState(false);
    const [presetFase, setPresetFase] = useState<'UMUM' | 'MIDLINE' | 'ENDLINE'>('UMUM');
    const [installingPresetCode, setInstallingPresetCode] = useState<string | null>(null);
    const [presetBankOpen, setPresetBankOpen] = useState(false);

    const { data: pkksPresets = [], refetch: refetchPresets } = useQuery({
      queryKey: ['saran-pkks-presets'],
      queryFn: () => saranApi.listPkksPresets(),
      enabled: isManager,
      staleTime: 5 * 60 * 1000,
    });

    const { data: manageKotaks = [], isLoading: loadingKotaks } = useQuery({
      queryKey: ['saran-manage-kotak'],
      queryFn: () => saranApi.listManageKotak(),
      enabled: isManager,
      staleTime: 60 * 1000,
    });

    const { data: petugasOptions = [] } = useQuery({
      queryKey: ['saran-petugas-options'],
      queryFn: () => saranApi.getPetugasOptions(),
      enabled: isManager,
      staleTime: 5 * 60 * 1000,
    });

    const { data: statsData, isLoading: loadingStats } = useQuery({
      queryKey: ['saran-inbox-stats', filterKotakId, activeUnitParam],
      queryFn: () => saranApi.getInboxStats(filterKotakId || undefined, activeUnitParam),
      staleTime: 60 * 1000,
    });

    const { data: inboxData, isLoading: loadingInbox } = useQuery({
      queryKey: [
        'saran-inbox',
        filterKotakId,
        activeUnitParam,
        filterStatus,
        filterPrioritas,
        filterTahunPelajaran,
        filterOverdue,
        filterModerasi,
        debouncedSearch,
      ],
      queryFn: () =>
        saranApi.listInbox({
          kotak_id: filterKotakId || undefined,
          unit_tujuan: activeUnitParam,
          status: filterStatus || undefined,
          prioritas: filterPrioritas || undefined,
          tahun_pelajaran: filterTahunPelajaran.trim() || undefined,
          overdue: filterOverdue ? '1' : undefined,
          moderasi: filterModerasi ? '1' : undefined,
          search: debouncedSearch || undefined,
          limit: 50,
        }),
      staleTime: 30 * 1000,
    });

    const { data: detailItem, isLoading: loadingDetail } = useQuery({
      queryKey: ['saran-inbox-detail', selectedId],
      queryFn: () => saranApi.getInboxDetail(selectedId!),
      enabled: Boolean(selectedId),
      staleTime: 30 * 1000,
    });

    const inboxItems = inboxData?.items || [];

    const invalidateAll = () => {
      void queryClient.invalidateQueries({ queryKey: ['saran-manage-kotak'] });
      void queryClient.invalidateQueries({ queryKey: ['saran-inbox'] });
      void queryClient.invalidateQueries({ queryKey: ['saran-inbox-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['saran-kotak-tersedia'] });
      void queryClient.invalidateQueries({ queryKey: ['saran-pkks-presets'] });
      void queryClient.invalidateQueries({ queryKey: ['saran-saya'] });
      if (selectedId) {
        void queryClient.invalidateQueries({ queryKey: ['saran-inbox-detail', selectedId] });
      }
    };

    const handleUpdateItem = async (
      patch: Parameters<typeof saranApi.updateInboxItem>[1],
      successMsg = 'Status diperbarui.'
    ) => {
      if (!selectedId || readOnly) return;
      setUpdatingItem(true);
      try {
        await saranApi.updateInboxItem(selectedId, patch);
        toast.success(successMsg);
        invalidateAll();
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          'Gagal memperbarui saran.';
        toast.error(msg);
      } finally {
        setUpdatingItem(false);
      }
    };

    const handleSendReply = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!selectedId || !replyText.trim() || readOnly) return;
      setSendingReply(true);
      try {
        await saranApi.addTanggapan(selectedId, {
          isi: replyText.trim(),
          is_internal: replyInternal,
        });
        setReplyText('');
        toast.success(replyInternal ? 'Catatan internal disimpan.' : 'Tanggapan resmi dikirim.');
        invalidateAll();
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          'Gagal mengirim tanggapan.';
        toast.error(msg);
      } finally {
        setSendingReply(false);
      }
    };

    const handleExportExcel = async () => {
      const XLSX = await import('xlsx');
      const rows = inboxItems?.map((it, i) => {
        const schema = it.Kotak?.form_schema || [];
        const jawabanSummary =
          it.jawaban && Object.keys(it.jawaban).length > 0
            ? Object.entries(it.jawaban)
                ?.map(([k, v]) => {
                  const label = schema.find((f) => f.key === k)?.label || k;
                  return `${label}: ${formatSaranJawabanValue(v)}`;
                })
                .join(' | ')
            : '-';
        const isOpen = ['BARU', 'DITELAAH', 'DIPROSES'].includes(it.status);
        const lewatSla = isOpen && it.sla_due_at ? new Date(it.sla_due_at).getTime() < Date.now() : false;
        return {
          No: i + 1,
          'Kode Tiket': it.kode_tiket,
          Tanggal: new Date(it.created_at).toLocaleDateString('id-ID'),
          'Kotak Saran': it.Kotak?.nama || '-',
          Kategori: it.Kategori?.nama || '-',
          'Tahun Pelajaran': it.tahun_pelajaran || '-',
          Semester: it.semester_nama || '-',
          Pengirim: it.is_anonim ? 'Anonim' : it.nama_pengirim || it.tipe_pengirim,
          Peran: it.tipe_pengirim,
          Judul: it.judul || '-',
          Isi: it.isi,
          'Jawaban Kuesioner': jawabanSummary,
          'Unit Tujuan': it.unit_tujuan || '-',
          Prioritas: it.prioritas,
          Status: it.status,
          'Batas SLA': it.sla_due_at ? new Date(it.sla_due_at).toLocaleString('id-ID') : '-',
          'Lewat SLA': lewatSla ? 'Ya' : 'Tidak',
          'Perlu Moderasi': it.flag_moderasi ? `Ya (${it.flag_alasan || '-'})` : 'Tidak',
        };
      });
      const ws = XLSX.utils.json_to_sheet(rows || []);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Kotak Saran PKKS');
      XLSX.writeFile(wb, `Rekap_Kotak_Saran_PKKS_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success('File Excel berhasil diunduh!');
    };

    const handleExportCsv = async () => {
      setExportingCsv(true);
      try {
        const blob = await saranApi.exportInboxCsv({
          kotak_id: filterKotakId || undefined,
          status: filterStatus || undefined,
          prioritas: filterPrioritas || undefined,
          tahun_pelajaran: filterTahunPelajaran.trim() || undefined,
          overdue: filterOverdue ? '1' : undefined,
          moderasi: filterModerasi ? '1' : undefined,
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Rekap_Kotak_Saran_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast.success('Rekap CSV (lengkap dari server) berhasil diunduh!');
      } catch {
        toast.error('Gagal mengunduh CSV.');
      } finally {
        setExportingCsv(false);
      }
    };

    const handleToggleKotakActive = async (k: SaranKotakAdmin) => {
      try {
        await saranApi.updateKotak(k.id, { is_active: !k.is_active });
        toast.success(k.is_active ? 'Kotak dinonaktifkan.' : 'Kotak diaktifkan.');
        invalidateAll();
      } catch {
        toast.error('Gagal mengubah status kotak.');
      }
    };

    const handleDuplicateKotak = async (k: SaranKotakAdmin) => {
      try {
        await saranApi.duplicateKotak(k.id);
        toast.success('Kotak berhasil diduplikat.');
        invalidateAll();
      } catch {
        toast.error('Gagal menduplikat kotak.');
      }
    };

    const handleDeleteKotak = async (k: SaranKotakAdmin) => {
      try {
        const res = await saranApi.deleteKotak(k.id);
        toast.success(res.message);
        invalidateAll();
      } catch {
        toast.error('Gagal menghapus kotak.');
      }
    };

    const handleInstallPkksPreset = async (code: string) => {
      setInstallingPresetCode(code);
      try {
        const created = await saranApi.instantiatePkksPreset(code, presetFase);
        toast.success(`Survei "${created.nama}" berhasil dipasang!`);
        invalidateAll();
        void refetchPresets();
      } catch {
        toast.error('Gagal memasang preset survei PKKS.');
      } finally {
        setInstallingPresetCode(null);
      }
    };

    const activeKotakName =
      manageKotaks.find((k) => k.id === filterKotakId)?.nama || 'Semua Kotak Saran';
    const baruCount = statsData?.per_status?.find((s) => s.status === 'BARU')?.jumlah || 0;
    const installedPresetCount = pkksPresets.filter(
      (p) =>
        Boolean(p.existing_kotak_id) ||
        manageKotaks.some((k) => k.slug.startsWith(p.preset_saran.slug_base))
    ).length;

    const tabs: Array<{
      id: ManageSubTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
    }> = [
      { id: 'inbox', label: 'Inbox & Tindak Lanjut', icon: Inbox, badge: baruCount > 0 ? baruCount : undefined },
      { id: 'dasbor', label: 'Dasbor Akuntabilitas PKKS', icon: BarChart3 },
      ...(isManager ? [{ id: 'kelola' as ManageSubTab, label: 'Kelola Kotak Saran', icon: SlidersHorizontal }] : []),
    ];

    return (
      <div className="space-y-3.5">
        {/* Sub-tab switcher & Kontekstual Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white dark:bg-slate-900 px-3 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {tabs?.map((t) => {
              const Icon = t.icon;
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                  {t.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                        active ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
            {defaultUnitFilter && defaultUnitFilter.length > 0 && (
              <button
                type="button"
                onClick={() => isManager && setScopeToUnit((v) => !v)}
                disabled={!isManager}
                title={isManager ? 'Klik untuk beralih antara Unit Dashboard ini dan Semua Unit' : 'Inbox difilter khusus unit ini'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                  scopeToUnit
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                } ${isManager ? 'cursor-pointer hover:opacity-90' : 'cursor-default'}`}
              >
                <span>{scopeToUnit ? `Unit: ${defaultUnitFilter[0]}` : 'Semua Unit'}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subTab === 'kelola' && isManager && !readOnly ? (
              <button
                type="button"
                onClick={() => {
                  setEditingKotakId(null);
                  setEditorOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Buat Kotak Baru</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={exportingCsv}
                  onClick={() => void handleExportCsv()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer disabled:opacity-50"
                  title="Unduh seluruh data sesuai filter langsung dari server (hingga 5.000 baris)"
                >
                  {exportingCsv ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Bukti PKKS</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 1. DASBOR AKUNTABILITAS PKKS */}
        {subTab === 'dasbor' && (
          <div className="space-y-4">
            {isManager && manageKotaks.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Cakupan Statistik: <strong className="text-slate-900 dark:text-white">{activeKotakName}</strong>
                </span>
                <select
                  value={filterKotakId}
                  onChange={(e) => setFilterKotakId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                >
                  <option value="">Semua Kotak Saran ({manageKotaks.length})</option>
                  {manageKotaks?.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {loadingStats || !statsData ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> Memuat statistik PKKS...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500">Total Saran Masuk</div>
                    <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">{statsData.total}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500">Selesai Ditindaklanjuti</div>
                    <div className="text-2xl font-black text-emerald-600 mt-1">{statsData.selesai}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500">Persentase Tuntas</div>
                    <div className="text-2xl font-black text-indigo-600 mt-1">{statsData.persen_selesai}%</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500">Rata-rata Respon</div>
                    <div className="text-2xl font-black text-amber-600 mt-1">
                      {statsData.rata_rata_jam_tindak_lanjut !== null
                        ? `${statsData.rata_rata_jam_tindak_lanjut} jam`
                        : '-'}
                    </div>
                  </div>
                </div>

                {statsData.rata_rating_per_field && statsData.rata_rating_per_field.length > 0 && (
                  <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-900/50 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                          <Star className="w-3.5 h-3.5 text-amber-500" /> Indeks Refleksi Perilaku Warga Sekolah (Skala 1–5)
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Agregat skor otomatis dari kuesioner refleksi D3 yang diisi guru, siswa, tendik, maupun orang tua.
                        </p>
                      </div>
                      {statsData.indeks_rata_rata !== null && statsData.indeks_rata_rata !== undefined && (
                        <div className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 text-xs font-black">
                          Indeks Total: {statsData.indeks_rata_rata} / 5.00
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {statsData.rata_rating_per_field?.map((rf, idx) => (
                        <div
                          key={`${rf.key}-${idx}`}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {rf.label}
                            </div>
                            <div className="text-[10px] text-slate-500">{rf.jumlah_responden} responden</div>
                          </div>
                          <div className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-black">
                            {rf.rata_rata} / 5
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {statsData.distribusi_pilihan_per_field &&
                  statsData.distribusi_pilihan_per_field.length > 0 && (
                    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                          <ListChecks className="w-3.5 h-3.5 text-indigo-600" /> Distribusi Jawaban Pilihan Ganda &amp; Multi-Pilihan
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Rekapitulasi persentase jawaban responden pada setiap butir pilihan formulir kuesioner.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {statsData.distribusi_pilihan_per_field?.map((cf, cIdx) => (
                          <div
                            key={`${cf.key}-${cIdx}`}
                            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-snug">
                                {cf.label}
                              </div>
                              <span className="shrink-0 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                                {cf.jumlah_responden} resp.
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {cf.opsi?.map((o) => (
                                <div key={o.nilai} className="space-y-0.5">
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span className="font-medium text-slate-700 dark:text-slate-200 break-words">
                                      {o.nilai}
                                    </span>
                                    <span className="shrink-0 font-mono text-slate-500">
                                      {o.jumlah} ({o.persen}%)
                                    </span>
                                  </div>
                                  <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full bg-indigo-600 rounded-full"
                                      style={{ width: `${Math.min(100, o.persen)}%` }}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Sebaran per Kategori
                    </h4>
                    {statsData.per_kategori.length === 0 ? (
                      <p className="text-xs text-slate-400">Belum ada data.</p>
                    ) : (
                      <div className="space-y-2">
                        {statsData.per_kategori?.map((row) => {
                          const pct = statsData.total > 0 ? Math.round((row.jumlah / statsData.total) * 100) : 0;
                          return (
                            <div key={row.kategori} className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="font-semibold text-slate-700 dark:text-slate-200">{row.kategori}</span>
                                <span className="font-mono text-slate-500">{row.jumlah} ({pct}%)</span>
                              </div>
                              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Sebaran per Kotak &amp; Status
                    </h4>
                    {statsData.per_kotak.length === 0 && statsData.per_status.length === 0 ? (
                      <p className="text-xs text-slate-400">Belum ada data sebaran kotak &amp; status.</p>
                    ) : (
                      <>
                        <div className="space-y-2">
                          {statsData.per_kotak?.map((row) => (
                            <div key={row.kotak} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">{row.kotak}</span>
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-bold">
                                {row.jumlah}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-2 pt-2">
                          {statsData.per_status?.map((s) => (
                            <span
                              key={s.status}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                STATUS_BADGE[s.status as SaranStatus] || 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {s.status}: {s.jumlah}
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* 2. INBOX & TINDAK LANJUT */}
        {subTab === 'inbox' && (
          <div className="space-y-3">
            {/* Filter bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari kode tiket atau isi saran..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              {isManager && (
                <select
                  value={filterKotakId}
                  onChange={(e) => setFilterKotakId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                >
                  <option value="">Semua Kotak Saran</option>
                  {manageKotaks?.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              >
                <option value="">Semua Status</option>
                <option value="BARU">BARU</option>
                <option value="DITELAAH">DITELAAH</option>
                <option value="DIPROSES">DIPROSES</option>
                <option value="SELESAI">SELESAI</option>
                <option value="DITOLAK">DITOLAK</option>
              </select>
              <button
                type="button"
                onClick={() => setShowAdvancedFilters((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                  showAdvancedFilters || filterPrioritas || filterTahunPelajaran || filterOverdue || filterModerasi
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filter Lanjutan</span>
              </button>
            </div>
            {(showAdvancedFilters || filterPrioritas || filterTahunPelajaran || filterOverdue || filterModerasi) && (
              <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 px-3 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <select
                  value={filterPrioritas}
                  onChange={(e) => setFilterPrioritas(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                >
                  <option value="">Semua Prioritas</option>
                  <option value="TINGGI">TINGGI</option>
                  <option value="NORMAL">NORMAL</option>
                  <option value="RENDAH">RENDAH</option>
                </select>
                <input
                  type="text"
                  value={filterTahunPelajaran}
                  onChange={(e) => setFilterTahunPelajaran(e.target.value)}
                  placeholder="TP (mis. 2026/2027)"
                  className="w-36 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setFilterOverdue((v) => !v)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    filterOverdue
                      ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Lewat SLA</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterModerasi((v) => !v)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    filterModerasi
                      ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Perlu Moderasi</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Daftar Saran */}
              <div className="lg:col-span-5 space-y-2 max-h-[640px] overflow-y-auto pr-1">
                {loadingInbox ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> Memuat inbox saran...
                  </div>
                ) : inboxItems.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2.5">
                    <Inbox className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      Belum ada saran masuk yang sesuai filter.
                    </div>
                    {isManager && (
                      <button
                        type="button"
                        onClick={() => setSubTab('kelola')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold cursor-pointer hover:bg-indigo-100"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Bagikan QR / Tautan Kotak Saran</span>
                      </button>
                    )}
                  </div>
                ) : (
                  inboxItems?.map((item: SaranMasukItem) => {
                    const active = selectedId === item.id;
                    const isOverdue =
                      ['BARU', 'DITELAAH', 'DIPROSES'].includes(item.status) &&
                      Boolean(item.sla_due_at) &&
                      new Date(item.sla_due_at as string).getTime() < Date.now();
                    const cleanIsi = item.isi && item.isi.trim() !== '(lihat jawaban formulir)' ? item.isi : '';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                          active
                            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 shadow-xs'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {item.is_anonim ? (
                              <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                                <Lock className="w-3.5 h-3.5 text-slate-500" />
                              </div>
                            ) : (
                              <PersonPhoto
                                variant="circle"
                                size="sm"
                                name={item.nama_pengirim || item.tipe_pengirim}
                                foto={item.pengirim_foto}
                              />
                            )}
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                                {item.is_anonim ? `Anonim (${item.tipe_pengirim})` : (item.nama_pengirim || item.tipe_pengirim)}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400 truncate">
                                {item.kode_tiket}
                              </div>
                            </div>
                          </div>
                          <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_BADGE[item.status]}`}>
                            {item.status}
                          </span>
                        </div>

                        <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                          {item.judul || item.Kotak?.nama || 'Saran Masuk'}
                        </div>
                        {cleanIsi && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                            {cleanIsi}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5 text-[10px] text-slate-400">
                          <span className="truncate max-w-[65%]">
                            {item.Kategori?.nama || item.Kotak?.nama}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {item.prioritas === 'TINGGI' && (
                              <span className={`px-1.5 py-0.5 rounded font-bold ${PRIORITAS_BADGE.TINGGI}`}>
                                TINGGI
                              </span>
                            )}
                            {isOverdue && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 font-bold">
                                <Clock className="w-2.5 h-2.5" /> SLA
                              </span>
                            )}
                            {item.flag_moderasi && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-bold">
                                <AlertTriangle className="w-2.5 h-2.5" /> Moderasi
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Panel Detail & Tanggapan */}
              <div className="lg:col-span-7">
                {!selectedId ? (
                  <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
                    Pilih salah satu saran di sebelah kiri untuk melihat detail dan menindaklanjuti.
                  </div>
                ) : loadingDetail || !detailItem ? (
                  <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> Memuat detail saran...
                  </div>
                ) : (
                  <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-indigo-600">
                            {detailItem.kode_tiket}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_BADGE[detailItem.status]}`}>
                            {detailItem.status}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                          {detailItem.judul || detailItem.Kotak?.nama}
                        </h4>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[10.5px] text-slate-500">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200">
                            {detailItem.Kotak?.nama}
                          </span>
                          {detailItem.Kategori?.nama && (
                            <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold">
                              {detailItem.Kategori.nama}
                            </span>
                          )}
                          <span>• {new Date(detailItem.created_at).toLocaleString('id-ID')}</span>
                          {detailItem.sla_due_at && (
                            <span>• SLA {new Date(detailItem.sla_due_at).toLocaleDateString('id-ID')}</span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0">
                        {detailItem.is_anonim ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                            <Lock className="w-3 h-3" /> Anonim ({detailItem.tipe_pengirim})
                          </span>
                        ) : (
                          <PersonPhoto
                            variant="circle"
                            size="md"
                            showName
                            name={detailItem.nama_pengirim || detailItem.tipe_pengirim}
                            foto={detailItem.pengirim_foto}
                            subtitle={detailItem.kontak_pengirim || detailItem.tipe_pengirim}
                          />
                        )}
                      </div>
                    </div>

                    {/* Banner Moderasi Antispam */}
                    {detailItem.flag_moderasi && (
                      <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold">Ditandai Perlu Moderasi</div>
                            <div className="text-[11px] opacity-85">
                              Alasan: {detailItem.flag_alasan || 'Terdeteksi aturan antispam'}. Saran ini tidak dapat ditayangkan ke portal sebelum disetujui.
                            </div>
                          </div>
                        </div>
                        {!readOnly && (
                          <button
                            type="button"
                            disabled={updatingItem}
                            onClick={() =>
                              void handleUpdateItem(
                                { flag_moderasi: false },
                                'Tanda moderasi dibersihkan. Saran dinyatakan layak.'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Setujui &amp; Bersihkan Tanda
                          </button>
                        )}
                      </div>
                    )}

                    {/* Isi Saran (sembunyikan placeholder '(lihat jawaban formulir)' bila ada kuesioner) */}
                    {!(
                      detailItem.isi?.trim() === '(lihat jawaban formulir)' &&
                      detailItem.jawaban &&
                      Object.keys(detailItem.jawaban).length > 0
                    ) && (
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {detailItem.isi}
                      </div>
                    )}

                    {/* Jawaban Form Dinamis */}
                    {detailItem.jawaban && Object.keys(detailItem.jawaban).length > 0 && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                          Jawaban Pertanyaan Kuesioner
                        </div>
                        {Object.entries(detailItem.jawaban)?.map(([k, v], ansIdx) => {
                          const fieldMeta = detailItem.Kotak?.form_schema?.find((f) => f.key === k);
                          return (
                            <div
                              key={k}
                              className="py-1.5 border-t border-slate-100 dark:border-slate-800 first:border-t-0 space-y-1"
                            >
                              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                #{ansIdx + 1}. {fieldMeta?.label || k}
                              </div>
                              {Array.isArray(v) ? (
                                <div className="flex flex-wrap gap-1">
                                  {v?.map((chip) => (
                                    <span
                                      key={chip}
                                      className="px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 text-xs font-bold"
                                    >
                                      {chip}
                                    </span>
                                  ))}
                                </div>
                              ) : fieldMeta?.type === 'RATING' ? (
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-xs font-black">
                                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                  <span>{String(v)} / 5</span>
                                </div>
                              ) : (
                                <div className="text-xs font-semibold text-slate-900 dark:text-white whitespace-pre-wrap break-words">
                                  {formatSaranJawabanValue(v)}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Lampiran Foto */}
                    {detailItem.lampiran_url && (
                      <div>
                        <div className="text-[11px] font-bold text-slate-500 mb-1">Lampiran Foto</div>
                        <a
                          href={resolveProfilePhotoUrl(detailItem.lampiran_url)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700"
                        >
                          <img
                            src={resolveProfilePhotoUrl(detailItem.lampiran_url)}
                            alt="Lampiran saran"
                            className="max-h-48 object-contain"
                          />
                        </a>
                      </div>
                    )}

                    {/* Kontrol Status, Prioritas, Disposisi & Tayang Portal */}
                    {!readOnly && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">Status</label>
                          <select
                            disabled={updatingItem}
                            value={detailItem.status}
                            onChange={(e) => void handleUpdateItem({ status: e.target.value as SaranStatus })}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                          >
                            <option value="BARU">BARU</option>
                            <option value="DITELAAH">DITELAAH</option>
                            <option value="DIPROSES">DIPROSES</option>
                            <option value="SELESAI">SELESAI</option>
                            <option value="DITOLAK">DITOLAK</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">Prioritas</label>
                          <select
                            disabled={updatingItem}
                            value={detailItem.prioritas}
                            onChange={(e) => void handleUpdateItem({ prioritas: e.target.value as SaranPrioritas })}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                          >
                            <option value="RENDAH">RENDAH</option>
                            <option value="NORMAL">NORMAL</option>
                            <option value="TINGGI">TINGGI</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">Unit Tujuan</label>
                          <select
                            disabled={updatingItem}
                            value={detailItem.unit_tujuan || ''}
                            onChange={(e) =>
                              void handleUpdateItem(
                                { unit_tujuan: e.target.value || null },
                                'Unit tujuan disposisi diperbarui.'
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                          >
                            <option value="">-- Belum Ditentukan --</option>
                            <option value="HUMAS">HUMAS (Humas &amp; Publik)</option>
                            <option value="KURIKULUM">KURIKULUM (Akademik)</option>
                            <option value="KESISWAAN">KESISWAAN (Pembinaan)</option>
                            <option value="SARPRAS">SARPRAS (Sarana Prasarana)</option>
                            <option value="TU">TU (Tata Usaha)</option>
                            <option value="HUBIN">HUBIN (Industri &amp; PKL)</option>
                            <option value="BKK">BKK (Bursa Kerja &amp; Alumni)</option>
                            <option value="BPBK">BPBK (Bimbingan Konseling)</option>
                            <option value="BPBK_SRA">BPBK_SRA (Satgas SRA/Bullying)</option>
                            <option value="KAPROG">KAPROG (Bengkel / Jurusan)</option>
                            <option value="TU_IT">TU_IT (IT, WiFi &amp; CBT)</option>
                            <option value="TU_PERPUSTAKAAN">TU_PERPUSTAKAAN (Pustaka)</option>
                            <option value="KOPERASI">KOPERASI (Kantin &amp; Koperasi)</option>
                            <option value="TU_KEUANGAN">TU_KEUANGAN (Keuangan)</option>
                            <option value="GERBANG">GERBANG (Keamanan &amp; Parkir)</option>
                            <option value="KEPALA_SEKOLAH">KEPALA_SEKOLAH (Pimpinan)</option>
                            {detailItem.unit_tujuan &&
                              ![
                                'HUMAS', 'KURIKULUM', 'KESISWAAN', 'SARPRAS', 'TU', 'HUBIN',
                                'BKK', 'BPBK', 'BPBK_SRA', 'KAPROG', 'TU_IT', 'TU_PERPUSTAKAAN',
                                'KOPERASI', 'TU_KEUANGAN', 'GERBANG', 'KEPALA_SEKOLAH',
                              ].includes(detailItem.unit_tujuan) && (
                                <option value={detailItem.unit_tujuan}>{detailItem.unit_tujuan}</option>
                              )}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">Disposisi ke Petugas</label>
                          <select
                            disabled={updatingItem || !isManager}
                            value={detailItem.ditugaskan_ke || ''}
                            onChange={(e) =>
                              void handleUpdateItem(
                                { ditugaskan_ke: e.target.value || null },
                                'Petugas penindak lanjut diperbarui.'
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold disabled:opacity-60"
                          >
                            <option value="">-- Otomatis Unit --</option>
                            {petugasOptions?.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nama} ({p.role})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            disabled={updatingItem}
                            onClick={() =>
                              void handleUpdateItem(
                                { unit_tujuan: 'BPBK_SRA', prioritas: 'TINGGI', status: 'DIPROSES' },
                                'Saran didisposisikan ke Satgas SRA / BK.'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-bold cursor-pointer"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" /> Disposisi ke BP/BK (Satgas SRA)
                          </button>

                          {detailItem.status === 'SELESAI' && (
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={detailItem.tayang_portal}
                                onChange={(e) =>
                                  void handleUpdateItem(
                                    { tayang_portal: e.target.checked },
                                    e.target.checked ? 'Ditayangkan di portal publik.' : 'Ditarik dari portal publik.'
                                  )
                                }
                                className="w-3.5 h-3.5 rounded text-emerald-600"
                              />
                              <Globe className="w-3.5 h-3.5" />
                              <span>Tayangkan di Portal Tindak Lanjut</span>
                            </label>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Riwayat Tanggapan */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Tanggapan &amp; Catatan Tindak Lanjut
                      </div>
                      {(detailItem.Tanggapan || []).length === 0 ? (
                        <p className="text-xs text-slate-400">Belum ada tanggapan.</p>
                      ) : (
                        <div className="space-y-2">
                          {detailItem.Tanggapan?.map((t) => (
                            <div
                              key={t.id}
                              className={`p-3 rounded-xl border text-xs ${
                                t.is_internal
                                  ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/50'
                                  : 'bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800/50'
                              }`}
                            >
                              <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                                <span className="font-bold">
                                  {t.oleh_nama || 'Pengelola'}{' '}
                                  {t.is_internal ? '(Catatan Internal — Tidak Tampil ke Pengirim)' : '(Tanggapan Resmi)'}
                                </span>
                                <span>{new Date(t.created_at).toLocaleString('id-ID')}</span>
                              </div>
                              <div className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">{t.isi}</div>
                            </div>
                          ))}
                        </div>
                      )}

                      {!readOnly && (
                        <form onSubmit={handleSendReply} className="space-y-2 pt-2">
                          <textarea
                            rows={2}
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="Tulis tanggapan resmi atau catatan internal..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={replyInternal}
                                onChange={(e) => setReplyInternal(e.target.checked)}
                                className="w-3.5 h-3.5 rounded text-amber-600"
                              />
                              <span>Catatan internal saja (tersembunyi dari pelacak tiket)</span>
                            </label>
                            <button
                              type="submit"
                              disabled={sendingReply || !replyText.trim()}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                            >
                              {sendingReply ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                              <span>Kirim</span>
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 3. KELOLA KOTAK SARAN */}
        {subTab === 'kelola' && isManager && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Daftar Kotak Saran Dinamis
                </h3>
                <p className="text-xs text-slate-500">
                  Buat kotak berbeda untuk survei PKKS, pengaduan sarpras, aspirasi siswa, atau masukan orang tua.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingKotakId(null);
                  setEditorOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shadow-sm"
              >
                <Plus className="w-4 h-4" /> Buat Kotak Baru
              </button>
            </div>

            {loadingKotaks ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> Memuat daftar kotak...
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {manageKotaks?.map((k) => (
                  <div
                    key={k.id}
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                            style={{ backgroundColor: k.warna || '#6366f1' }}
                          >
                            <MessageSquarePlus className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">{k.nama}</div>
                            <div className="text-[11px] font-mono text-slate-400">/{k.slug}</div>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            k.sedang_buka
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {k.sedang_buka ? 'BUKA' : k.is_active ? 'TERJADWAL/TUTUP' : 'NONAKTIF'}
                        </span>
                      </div>

                      {k.deskripsi && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{k.deskripsi}</p>
                      )}

                      <div className="flex flex-wrap gap-1">
                        {k.audiens?.map((a) => (
                          <span
                            key={a}
                            className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold"
                          >
                            {a}
                          </span>
                        ))}
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                          {k.mode_anonim}
                        </span>
                      </div>

                      <div className="flex items-center gap-4 text-[11px] text-slate-500 pt-1">
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          Total: <strong>{k.total_masuk ?? 0}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-blue-500" />
                          Baru: <strong>{k.total_baru ?? 0}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKotakId(k.id);
                            setEditorOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
                        >
                          <Settings2 className="w-3.5 h-3.5" /> Atur
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrKotak(k)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" /> QR &amp; Link
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicateKotak(k)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                          title="Duplikat kotak"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleKotakActive(k)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          {k.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteKotak(k)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          title="Hapus / Arsipkan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Bank Preset Survei Refleksi 8 Sub-Indikator D3 PKKS Kemendikdasmen (Collapsible) */}
            {pkksPresets.length > 0 && (
              <div className="mt-4 rounded-2xl bg-gradient-to-br from-indigo-50/80 to-slate-50 dark:from-indigo-950/30 dark:to-slate-900 border border-indigo-200/80 dark:border-indigo-900/50 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setPresetBankOpen((v) => !v)}
                  className="w-full p-4 flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer hover:bg-indigo-50/50 dark:hover:bg-indigo-950/40 transition-colors"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-xs sm:text-sm font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        Bank Preset Survei Refleksi PKKS Kemendikdasmen (8 Sub-Indikator D3)
                      </h4>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                        {installedPresetCount}/{pkksPresets.length} terpasang
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Pasang kuesioner refleksi kepemimpinan pembelajaran 1-klik (skala 1–5) siap sebar ke Guru/Siswa/Ortu.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-950 border border-indigo-200 dark:border-indigo-800 text-xs font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                    {presetBankOpen ? (
                      <>
                        <span>Tutup Bank Preset</span>
                        <ChevronUp className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        <span>Lihat Bank Preset</span>
                        <ChevronDown className="w-3.5 h-3.5" />
                      </>
                    )}
                  </span>
                </button>

                {presetBankOpen && (
                  <div className="px-4 pb-4 space-y-3 border-t border-indigo-200/60 dark:border-indigo-900/40 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Pilih fase survei yang ingin dipasang:
                      </span>
                      <div className="flex items-center gap-1.5 bg-white dark:bg-slate-950 p-1 rounded-xl border border-indigo-200 dark:border-indigo-800">
                        {(['UMUM', 'MIDLINE', 'ENDLINE'] as const)?.map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setPresetFase(f)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                              presetFase === f
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {f === 'UMUM' ? 'Umum' : f === 'MIDLINE' ? 'Pelaksanaan' : 'Refleksi'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {pkksPresets?.map((p) => {
                        const expectedSlug =
                          presetFase === 'UMUM'
                            ? p.preset_saran.slug_base
                            : `${p.preset_saran.slug_base}-${presetFase.toLowerCase()}`;
                        const isInstalled = manageKotaks.some((k) => k.slug === expectedSlug);

                        return (
                          <div
                            key={p.kode}
                            className={`p-3 rounded-xl bg-white dark:bg-slate-950 border flex items-start justify-between gap-3 ${
                              isInstalled
                                ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/20 dark:bg-emerald-950/10'
                                : 'border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-black">
                                  {p.kode.replace('_', '.')}
                                </span>
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {p.judul}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 line-clamp-2">{p.deskripsi}</p>
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {p.preset_saran.audiens?.map((a) => (
                                  <span
                                    key={a}
                                    className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[9.5px] font-semibold text-slate-600 dark:text-slate-300"
                                  >
                                    {a}
                                  </span>
                                ))}
                              </div>
                            </div>

                            {isInstalled ? (
                              <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Terpasang</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={installingPresetCode === p.kode}
                                onClick={() => void handleInstallPkksPreset(p.kode)}
                                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                              >
                                {installingPresetCode === p.kode ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5" />
                                )}
                                <span>Pasang</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {editorOpen && (
          <Suspense fallback={null}>
            <KotakEditorModal
              isOpen={editorOpen}
              onClose={() => setEditorOpen(false)}
              kotakId={editingKotakId}
              petugasOptions={petugasOptions}
              onSaved={invalidateAll}
            />
          </Suspense>
        )}

        {Boolean(qrKotak) && (
          <Suspense fallback={null}>
            <KotakQrModal
              isOpen={Boolean(qrKotak)}
              onClose={() => setQrKotak(null)}
              kotak={qrKotak}
              tenantSlug={tenantSlug}
              schoolName={schoolName}
            />
          </Suspense>
        )}

        {printOpen && (
          <Suspense fallback={null}>
            <SaranPkksPrintModal
              isOpen={printOpen}
              onClose={() => setPrintOpen(false)}
              stats={statsData || null}
              items={inboxItems}
              kotakLabel={activeKotakName}
            />
          </Suspense>
        )}
      </div>
    );
  }
);

SaranManagePanel.displayName = 'SaranManagePanel';
