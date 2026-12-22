import React, { useState, useMemo, useEffect, Suspense, lazy } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ClipboardList,
  Plus,
  Printer,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  FileEdit,
  Edit3,
  Trash2,
  Search,
  AlertTriangle,
  Building2,
  ShieldCheck,
  TrendingUp,
  Sparkles,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  prokerDivisiApi,
  type ProkerApprovalStatus,
  type ProkerDivisionCode,
  type ProkerDivisiItem,
  type ProkerExecutionStatus,
} from '@/api/proker-divisi.api';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';
import type { ProkerPresetItem } from './prokerPresets';

const ProkerDivisiPrintModal = lazy(() =>
  import('./ProkerDivisiPrintModal').then((m) => ({ default: m.ProkerDivisiPrintModal }))
);
const ProkerPresetPickerModal = lazy(() =>
  import('./ProkerPresetPickerModal').then((m) => ({ default: m.ProkerPresetPickerModal }))
);

export const PROKER_DIVISION_META: Record<
  ProkerDivisionCode,
  { label: string; roleTitle: string; badgeClass: string }
> = {
  KURIKULUM: {
    label: 'Bidang Kurikulum',
    roleTitle: 'Wakil Kepala Sekolah Bid. Kurikulum',
    badgeClass: 'bg-blue-100 text-blue-700 border-blue-200',
  },
  KESISWAAN: {
    label: 'Bidang Kesiswaan',
    roleTitle: 'Wakil Kepala Sekolah Bid. Kesiswaan',
    badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  },
  HUBIN: {
    label: 'Bidang Hubin & Humas',
    roleTitle: 'Wakil Kepala Sekolah Bid. Hubin / Humas',
    badgeClass: 'bg-cyan-100 text-cyan-700 border-cyan-200',
  },
  SARPRAS: {
    label: 'Bidang Sarana & Prasarana',
    roleTitle: 'Wakil Kepala Sekolah Bid. Sarpras',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  BPBK: {
    label: 'Bimbingan & Konseling (BP/BK)',
    roleTitle: 'Koordinator Bimbingan & Konseling',
    badgeClass: 'bg-violet-100 text-violet-700 border-violet-200',
  },
  KAPROG: {
    label: 'Program Keahlian (Kaprog)',
    roleTitle: 'Ketua Program Keahlian',
    badgeClass: 'bg-teal-100 text-teal-700 border-teal-200',
  },
  TU: {
    label: 'Tata Usaha Sekolah',
    roleTitle: 'Kepala Tenaga Administrasi Sekolah',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  KEPSEK: {
    label: 'Kepala Sekolah & Manajemen',
    roleTitle: 'Kepala Sekolah',
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-200',
  },
  BKK: {
    label: 'Bursa Kerja Khusus (BKK)',
    roleTitle: 'Ketua Bursa Kerja Khusus (BKK)',
    badgeClass: 'bg-sky-100 text-sky-700 border-sky-200',
  },
  BENDAHARA: {
    label: 'Bendahara & Keuangan Sekolah',
    roleTitle: 'Bendahara Sekolah',
    badgeClass: 'bg-lime-100 text-lime-800 border-lime-200',
  },
  TOOLMAN: {
    label: 'Toolman / Bengkel & Lab',
    roleTitle: 'Kepala Bengkel / Toolman',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200',
  },
  WALIKELAS: {
    label: 'Wali Kelas',
    roleTitle: 'Wali Kelas',
    badgeClass: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  },
  KOPERASI: {
    label: 'Koperasi Sekolah',
    roleTitle: 'Pengurus Koperasi Sekolah',
    badgeClass: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  },
  KETARUNAAN: {
    label: 'Ketarunaan & Kedisiplinan',
    roleTitle: 'Koordinator Ketarunaan',
    badgeClass: 'bg-red-100 text-red-700 border-red-200',
  },
  EKOLOGI: {
    label: 'Ekologi & Adiwiyata',
    roleTitle: 'Koordinator Ekologi & Adiwiyata',
    badgeClass: 'bg-green-100 text-green-800 border-green-200',
  },
  DHUHA: {
    label: 'Pembiasaan Dhuha & Keagamaan',
    roleTitle: 'Koordinator Pembiasaan & Keagamaan',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
};

const ACADEMIC_MONTHS = [
  { num: 7, label: 'Jul' },
  { num: 8, label: 'Agt' },
  { num: 9, label: 'Sep' },
  { num: 10, label: 'Okt' },
  { num: 11, label: 'Nov' },
  { num: 12, label: 'Des' },
  { num: 1, label: 'Jan' },
  { num: 2, label: 'Feb' },
  { num: 3, label: 'Mar' },
  { num: 4, label: 'Apr' },
  { num: 5, label: 'Mei' },
  { num: 6, label: 'Jun' },
];

const APPROVAL_META: Record<
  ProkerApprovalStatus,
  { label: string; badgeClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  DRAFT: { label: 'Draft', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', icon: FileEdit },
  PENDING_APPROVAL: { label: 'Menunggu ACC Kepsek', badgeClass: 'bg-amber-100 text-amber-800 border-amber-300', icon: Clock },
  APPROVED: { label: 'Disahkan (ACC)', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300', icon: CheckCircle2 },
  REJECTED: { label: 'Perlu Revisi', badgeClass: 'bg-rose-100 text-rose-800 border-rose-300', icon: XCircle },
};

export interface UniversalProkerDivisiViewProps {
  divisionScope?: ProkerDivisionCode | 'ALL';
  isApprover?: boolean;
  tahunPelajaranId?: string;
  tahunAjaranLabel?: string;
  unitId?: string;
  unitLabel?: string;
  hideLayout?: boolean;
  isModal?: boolean;
  readOnly?: boolean;
}

export const ProkerDivisiView: React.FC<UniversalProkerDivisiViewProps> = React.memo(
  ({
    divisionScope = 'ALL',
    isApprover = false,
    tahunPelajaranId,
    tahunAjaranLabel,
    unitId,
    unitLabel,
    hideLayout = false,
    isModal = false,
    readOnly = false,
  }) => {
    const queryClient = useQueryClient();
    const { user } = useAuthStore();

    const [approvalFilter, setApprovalFilter] = useState<'ALL' | ProkerApprovalStatus>('ALL');
    const [divisionFilter, setDivisionFilter] = useState<'ALL' | ProkerDivisionCode>(
      divisionScope === 'ALL' ? 'ALL' : divisionScope
    );
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [printOpen, setPrintOpen] = useState(false);
    const [presetOpen, setPresetOpen] = useState(false);

    useEffect(() => {
      const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
      return () => window.clearTimeout(t);
    }, [searchQuery]);

    // Form Modal State
    const [modalOpen, setModalOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<ProkerDivisiItem | null>(null);
    const [formDiv, setFormDiv] = useState<ProkerDivisionCode>(
      divisionScope === 'ALL' ? 'KURIKULUM' : divisionScope
    );
    const [namaProgram, setNamaProgram] = useState('');
    const [kategori, setKategori] = useState('RUTIN');
    const [semester, setSemester] = useState('TAHUNAN');
    const [tujuan, setTujuan] = useState('');
    const [sasaran, setSasaran] = useState('');
    const [indikator, setIndikator] = useState('');
    const [pj, setPj] = useState('');
    const [selectedMonths, setSelectedMonths] = useState<number[]>([7, 8, 9]);
    const [anggaran, setAnggaran] = useState('0');
    const [sumberDana, setSumberDana] = useState('BOS_REGULER');
    const [progres, setProgres] = useState('0');
    const [statusPelaksanaan, setStatusPelaksanaan] = useState<ProkerExecutionStatus>('BELUM_MULAI');
    const [catatanRealisasi, setCatatanRealisasi] = useState('');

    // Reject Modal State
    const [rejectTarget, setRejectTarget] = useState<ProkerDivisiItem | null>(null);
    const [rejectNote, setRejectNote] = useState('');

    const effectiveDivisionParam =
      divisionScope !== 'ALL' ? divisionScope : divisionFilter !== 'ALL' ? divisionFilter : undefined;

    const { data: res, isLoading } = useQuery({
      queryKey: [
        'proker-divisi-list',
        divisionScope,
        effectiveDivisionParam || 'ALL',
        tahunPelajaranId || 'ALL',
        unitId || 'ALL',
        approvalFilter,
        debouncedSearch,
      ],
      queryFn: () =>
        prokerDivisiApi.getList({
          division_code: effectiveDivisionParam,
          tahun_pelajaran_id: tahunPelajaranId || undefined,
          unit_id: unitId || undefined,
          approval_status: approvalFilter !== 'ALL' ? approvalFilter : undefined,
          search: debouncedSearch || undefined,
        }),
      staleTime: 60_000,
    });

    const items = res?.data || [];
    const summary = res?.summary || {
      total: 0,
      draft: 0,
      pending_approval: 0,
      approved: 0,
      rejected: 0,
      selesai: 0,
      avg_progres: 0,
      total_anggaran: 0,
    };
    const canApprove = Boolean(isApprover || res?.actor?.can_approve);
    const isDivisionLocked = divisionScope !== 'ALL';

    const invalidateAll = () => {
      queryClient.invalidateQueries({ queryKey: ['proker-divisi-list'] });
    };

    const saveMutation = useMutation({
      mutationFn: async (submitAction: 'DRAFT' | 'SUBMIT' | 'APPROVE') => {
        if (!namaProgram.trim()) throw new Error('Nama program kerja wajib diisi');
        const payload = {
          tahun_pelajaran_id: tahunPelajaranId || null,
          semester,
          division_code: isDivisionLocked ? divisionScope : formDiv,
          unit_id: unitId || null,
          unit_label: unitLabel || null,
          nama_program: namaProgram.trim(),
          kategori,
          tujuan: tujuan.trim() || null,
          sasaran: sasaran.trim() || null,
          indikator_keberhasilan: indikator.trim() || null,
          penanggung_jawab: pj.trim() || (user as any)?.full_name || null,
          bulan_pelaksanaan: selectedMonths.join(','),
          estimasi_anggaran: Number(anggaran || 0),
          sumber_dana: sumberDana,
          progres_persen: Math.min(100, Math.max(0, Number(progres || 0))),
          status_pelaksanaan: statusPelaksanaan,
          catatan_realisasi: catatanRealisasi.trim() || null,
          submit_action: submitAction,
        };
        if (editingItem) return prokerDivisiApi.update(editingItem.id, payload);
        return prokerDivisiApi.create(payload);
      },
      onSuccess: (r) => {
        toast.success(r?.message || 'Program kerja tersimpan');
        setModalOpen(false);
        invalidateAll();
      },
      onError: (err: any) => toast.error(err?.message || 'Gagal menyimpan program kerja'),
    });

    const submitMutation = useMutation({
      mutationFn: (id: string) => prokerDivisiApi.submitForApproval(id),
      onSuccess: (r) => {
        toast.success(r?.message || 'Program kerja diajukan ke Kepala Sekolah');
        invalidateAll();
      },
      onError: (err: any) => toast.error(err?.message || 'Gagal mengajukan program kerja'),
    });

    const reviewMutation = useMutation({
      mutationFn: ({ id, action, rejection_note }: { id: string; action: 'APPROVE' | 'REJECT'; rejection_note?: string }) =>
        prokerDivisiApi.review(id, { action, rejection_note }),
      onSuccess: (r) => {
        toast.success(r?.message || 'Status pengesahan diperbarui');
        setRejectTarget(null);
        setRejectNote('');
        invalidateAll();
      },
      onError: (err: any) => toast.error(err?.message || 'Gagal memproses pengesahan'),
    });

    const deleteMutation = useMutation({
      mutationFn: (id: string) => prokerDivisiApi.remove(id),
      onSuccess: () => {
        toast.success('Program kerja dihapus');
        invalidateAll();
      },
      onError: (err: any) => toast.error(err?.message || 'Gagal menghapus program kerja'),
    });

    const handleApplyPresets = async (presets: ProkerPresetItem[]) => {
      try {
        const itemsPayload = presets.map((p) => ({
          tahun_pelajaran_id: tahunPelajaranId || null,
          semester: p.semester,
          division_code: isDivisionLocked ? divisionScope : p.division_code,
          unit_id: unitId || null,
          unit_label: unitLabel || null,
          nama_program: p.nama_program,
          kategori: p.kategori,
          tujuan: p.tujuan,
          sasaran: p.sasaran,
          indikator_keberhasilan: p.indikator_keberhasilan,
          penanggung_jawab: (user as any)?.full_name || null,
          bulan_pelaksanaan: p.bulan_pelaksanaan,
          estimasi_anggaran: 0,
          sumber_dana: p.sumber_dana,
        }));
        const resBatch = await prokerDivisiApi.createBatch(itemsPayload);
        toast.success(resBatch?.message || 'Preset program kerja berhasil ditambahkan ke Draft!');
        invalidateAll();
      } catch (err: any) {
        toast.error(err?.message || 'Gagal menambahkan preset program kerja');
      }
    };

    const handleOpenCreate = () => {
      setEditingItem(null);
      setFormDiv(divisionScope === 'ALL' ? 'KURIKULUM' : divisionScope);
      setNamaProgram('');
      setKategori('RUTIN');
      setSemester('TAHUNAN');
      setTujuan('');
      setSasaran('');
      setIndikator('');
      setPj((user as any)?.full_name || '');
      setSelectedMonths([7, 8, 9]);
      setAnggaran('0');
      setSumberDana('BOS_REGULER');
      setProgres('0');
      setStatusPelaksanaan('BELUM_MULAI');
      setCatatanRealisasi('');
      setModalOpen(true);
    };

    const handleOpenEdit = (item: ProkerDivisiItem) => {
      setEditingItem(item);
      setFormDiv(item.division_code);
      setNamaProgram(item.nama_program);
      setKategori(item.kategori || 'RUTIN');
      setSemester(item.semester || 'TAHUNAN');
      setTujuan(item.tujuan || '');
      setSasaran(item.sasaran || '');
      setIndikator(item.indikator_keberhasilan || '');
      setPj(item.penanggung_jawab || '');
      setSelectedMonths(
        (item.bulan_pelaksanaan || '')
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => !Number.isNaN(n) && n >= 1 && n <= 12)
      );
      setAnggaran(String(item.estimasi_anggaran || 0));
      setSumberDana(item.sumber_dana || 'BOS_REGULER');
      setProgres(String(item.progres_persen || 0));
      setStatusPelaksanaan(item.status_pelaksanaan || 'BELUM_MULAI');
      setCatatanRealisasi(item.catatan_realisasi || '');
      setModalOpen(true);
    };

    const toggleMonth = (num: number) => {
      setSelectedMonths((prev) =>
        prev.includes(num) ? prev.filter((m) => m !== num) : [...prev, num]
      );
    };

    const activeDivisionLabel = useMemo(() => {
      if (unitLabel) return unitLabel;
      if (divisionScope !== 'ALL') return PROKER_DIVISION_META[divisionScope]?.label || divisionScope;
      if (divisionFilter !== 'ALL') return PROKER_DIVISION_META[divisionFilter]?.label || divisionFilter;
      return 'Seluruh Divisi Sekolah';
    }, [divisionScope, divisionFilter, unitLabel]);

    const activeRoleTitle = useMemo(() => {
      if (divisionScope !== 'ALL') return PROKER_DIVISION_META[divisionScope]?.roleTitle || 'Ketua Divisi';
      if (divisionFilter !== 'ALL') return PROKER_DIVISION_META[divisionFilter]?.roleTitle || 'Ketua Divisi';
      return 'Wakil Kepala Sekolah / Koordinator';
    }, [divisionScope, divisionFilter]);

    return (
      <div className={cn('space-y-4', isModal && 'p-2 sm:p-4', !hideLayout && 'p-1')}>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                  <ClipboardList className="w-4 h-4" />
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Program Kerja — {activeDivisionLabel}
                </h3>
                {canApprove && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    <ShieldCheck className="w-3 h-3" />
                    Pengesahan Kepsek (ACC)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Susun matriks program kerja tahunan/semesteran, pantau progres realisasi, ajukan pengesahan Kepala Sekolah, dan cetak dokumen resmi.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                disabled={items.length === 0}
                onClick={() => setPrintOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Matriks</span>
              </button>
              {!readOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => setPresetOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ambil dari Preset</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Program Kerja</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
            {(
              [
                { id: 'ALL', label: 'Semua', count: summary.total, active: 'bg-slate-900 text-white border-slate-900' },
                { id: 'PENDING_APPROVAL', label: 'Menunggu ACC', count: summary.pending_approval, active: 'bg-amber-500 text-white border-amber-500' },
                { id: 'DRAFT', label: 'Draft', count: summary.draft, active: 'bg-slate-600 text-white border-slate-600' },
                { id: 'APPROVED', label: 'Disahkan', count: summary.approved, active: 'bg-emerald-600 text-white border-emerald-600' },
                { id: 'REJECTED', label: 'Revisi', count: summary.rejected, active: 'bg-rose-600 text-white border-rose-600' },
              ] as const
            ).map((chip) => {
              const isSelected = approvalFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setApprovalFilter(chip.id)}
                  className={cn(
                    'px-3 py-2 rounded-xl border text-left transition cursor-pointer flex items-center justify-between',
                    isSelected
                      ? chip.active
                      : 'bg-slate-50/70 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-300'
                  )}
                >
                  <span className="text-[11px] font-bold truncate">{chip.label}</span>
                  <span
                    className={cn(
                      'px-1.5 py-0.5 rounded-md text-[11px] font-extrabold',
                      isSelected ? 'bg-white/20 text-white' : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100'
                    )}
                  >
                    {chip.count}
                  </span>
                </button>
              );
            })}

            <div className="px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/30 flex items-center justify-between">
              <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                Realisasi
              </span>
              <span className="text-xs font-extrabold text-indigo-900 dark:text-indigo-100">
                {summary.avg_progres}%
              </span>
            </div>
          </div>

          {/* Search & Division Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama program kerja, sasaran, atau penanggung jawab..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            {!isDivisionLocked && (
              <div className="flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                <select
                  value={divisionFilter}
                  onChange={(e) => setDivisionFilter(e.target.value as 'ALL' | ProkerDivisionCode)}
                  className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="ALL">Semua Divisi</option>
                  {(Object.keys(PROKER_DIVISION_META) as ProkerDivisionCode[]).map((key) => (
                    <option key={key} value={key}>
                      {PROKER_DIVISION_META[key].label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* List Items */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading && (
              <div className="py-10 text-center text-xs text-slate-400">Memuat daftar program kerja...</div>
            )}

            {!isLoading &&
              items.map((item) => {
                const stMeta = APPROVAL_META[item.approval_status] || APPROVAL_META.DRAFT;
                const StIcon = stMeta.icon;
                const divMeta = PROKER_DIVISION_META[item.division_code] || PROKER_DIVISION_META.KURIKULUM;
                const monthLabels = (item.bulan_pelaksanaan || '')
                  .split(',')
                  .map((n) => ACADEMIC_MONTHS.find((m) => m.num === Number(n.trim()))?.label)
                  .filter(Boolean)
                  .join(', ');

                return (
                  <div key={item.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border', stMeta.badgeClass)}>
                          <StIcon className="w-3 h-3" />
                          {stMeta.label}
                        </span>
                        <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold border', divMeta.badgeClass)}>
                          {item.unit_label || divMeta.label}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {item.kategori} • {item.semester}
                        </span>
                        {monthLabels && (
                          <span className="text-[11px] text-slate-500">Jadwal: {monthLabels}</span>
                        )}
                      </div>

                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">{item.nama_program}</h4>
                      {(item.tujuan || item.indikator_keberhasilan) && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {item.tujuan || item.indikator_keberhasilan}
                        </p>
                      )}

                      <div className="flex items-center gap-4 flex-wrap text-[11px] text-slate-500 pt-0.5">
                        <span>PJ: <strong>{item.penanggung_jawab || '-'}</strong></span>
                        {item.estimasi_anggaran > 0 && (
                          <span>
                            Anggaran: <strong>Rp {item.estimasi_anggaran.toLocaleString('id-ID')}</strong> ({item.sumber_dana || 'BOS'})
                          </span>
                        )}
                        <div className="flex items-center gap-2 min-w-[140px]">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full transition-all"
                              style={{ width: `${item.progres_persen || 0}%` }}
                            />
                          </div>
                          <span className="font-bold text-slate-700 dark:text-slate-200">{item.progres_persen || 0}%</span>
                        </div>
                      </div>

                      {item.approval_status === 'REJECTED' && item.rejection_note && (
                        <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-[11px] text-rose-700 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span><strong>Catatan Kepsek:</strong> {item.rejection_note}</span>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {!readOnly && canApprove && (item.approval_status === 'PENDING_APPROVAL' || item.approval_status === 'DRAFT') && (
                        <>
                          <button
                            type="button"
                            disabled={reviewMutation.isPending}
                            onClick={() => reviewMutation.mutate({ id: item.id, action: 'APPROVE' })}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            ACC Kepsek
                          </button>
                          {item.approval_status === 'PENDING_APPROVAL' && (
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(item);
                                setRejectNote('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Revisi
                            </button>
                          )}
                        </>
                      )}

                      {!readOnly && !canApprove && (item.approval_status === 'DRAFT' || item.approval_status === 'REJECTED') && (
                        <button
                          type="button"
                          disabled={submitMutation.isPending}
                          onClick={() => submitMutation.mutate(item.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Ajukan ACC
                        </button>
                      )}

                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            title="Edit / Update Progres"
                            className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Hapus program kerja "${item.nama_program}"?`)) {
                                deleteMutation.mutate(item.id);
                              }
                            }}
                            title="Hapus"
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

            {!isLoading && items.length === 0 && (
              <div className="py-12 text-center text-slate-400 space-y-2">
                <ClipboardList className="w-8 h-8 mx-auto opacity-50" />
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Belum Ada Program Kerja Tersusun
                </p>
                <p className="text-[11px]">
                  Klik &quot;Tambah Program Kerja&quot; untuk mulai menyusun matriks program kerja divisi Anda.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Form Modal */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-sm">
            <div className="w-full max-w-2xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                <h3 className="text-sm font-bold">
                  {editingItem ? 'Edit Program Kerja & Realisasi' : 'Tambah Program Kerja Divisi'}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  Tutup
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
                <div className="space-y-1">
                  <label className="font-bold text-slate-600">Nama Program Kerja *</label>
                  <input
                    type="text"
                    value={namaProgram}
                    onChange={(e) => setNamaProgram(e.target.value)}
                    placeholder="Contoh: Penyusunan Jadwal KBM & Supervisi Akademik Semester Ganjil"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {!isDivisionLocked && (
                    <div className="space-y-1">
                      <label className="font-bold text-slate-600">Divisi</label>
                      <select
                        value={formDiv}
                        onChange={(e) => setFormDiv(e.target.value as ProkerDivisionCode)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        {(Object.keys(PROKER_DIVISION_META) as ProkerDivisionCode[]).map((k) => (
                          <option key={k} value={k}>{PROKER_DIVISION_META[k].label}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="font-bold text-slate-600">Kategori</label>
                    <select
                      value={kategori}
                      onChange={(e) => setKategori(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="RUTIN">Program Rutin</option>
                      <option value="UNGGULAN">Program Unggulan</option>
                      <option value="PENGEMBANGAN">Pengembangan Mutu</option>
                      <option value="INSIDENTAL">Insidental / Event</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-600">Periode</label>
                    <select
                      value={semester}
                      onChange={(e) => setSemester(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="TAHUNAN">Tahunan (Jul–Jun)</option>
                      <option value="GANJIL">Semester Ganjil</option>
                      <option value="GENAP">Semester Genap</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-600">Tujuan Program</label>
                    <textarea
                      rows={2}
                      value={tujuan}
                      onChange={(e) => setTujuan(e.target.value)}
                      placeholder="Apa tujuan utama kegiatan ini?"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-600">Indikator Keberhasilan</label>
                    <textarea
                      rows={2}
                      value={indikator}
                      onChange={(e) => setIndikator(e.target.value)}
                      placeholder="Contoh: 100% guru menyusun perangkat ajar tepat waktu"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-600">Sasaran</label>
                    <input
                      type="text"
                      value={sasaran}
                      onChange={(e) => setSasaran(e.target.value)}
                      placeholder="Contoh: Seluruh Guru & Siswa Kelas X–XII"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-600">Penanggung Jawab</label>
                    <input
                      type="text"
                      value={pj}
                      onChange={(e) => setPj(e.target.value)}
                      placeholder="Nama penanggung jawab program"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                </div>

                {/* Matriks Bulan */}
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-600">Jadwal Bulan Pelaksanaan (Tahun Pelajaran)</label>
                  <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                    {ACADEMIC_MONTHS.map((m) => {
                      const active = selectedMonths.includes(m.num);
                      return (
                        <button
                          key={m.num}
                          type="button"
                          onClick={() => toggleMonth(m.num)}
                          className={cn(
                            'py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer',
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 border-slate-200 dark:border-slate-700'
                          )}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-600">Estimasi Anggaran (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={anggaran}
                      onChange={(e) => setAnggaran(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-600">Sumber Dana</label>
                    <select
                      value={sumberDana}
                      onChange={(e) => setSumberDana(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="BOS_REGULER">BOS Reguler</option>
                      <option value="BOPD">BOPD</option>
                      <option value="KOMITE">Komite / Sumbangan</option>
                      <option value="NON_BUDGET">Non-Anggaran (Rp 0)</option>
                      <option value="LAINNYA">Lainnya</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-600">Progres Realisasi ({progres}%)</label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={progres}
                      onChange={(e) => {
                        const val = e.target.value;
                        setProgres(val);
                        const num = Number(val);
                        setStatusPelaksanaan(num >= 100 ? 'SELESAI' : num > 0 ? 'BERJALAN' : 'BELUM_MULAI');
                      }}
                      className="w-full accent-emerald-600 mt-2"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-600">Catatan Realisasi / Evaluasi</label>
                  <textarea
                    rows={2}
                    value={catatanRealisasi}
                    onChange={(e) => setCatatanRealisasi(e.target.value)}
                    placeholder="Opsional — kendala, capaian, atau tindak lanjut pelaksanaan..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-center justify-end gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saveMutation.isPending}
                  onClick={() => saveMutation.mutate('DRAFT')}
                  className="px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold cursor-pointer"
                >
                  Simpan Draft
                </button>
                {canApprove ? (
                  <button
                    type="button"
                    disabled={saveMutation.isPending}
                    onClick={() => saveMutation.mutate('APPROVE')}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Simpan &amp; Sahkan (ACC)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saveMutation.isPending}
                    onClick={() => saveMutation.mutate('SUBMIT')}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Ajukan ACC Kepsek
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Reject Modal */}
        {rejectTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">Kembalikan Program Kerja untuk Revisi</h4>
                <p className="text-xs text-slate-500 mt-0.5">{rejectTarget.nama_program}</p>
              </div>
              <textarea
                rows={3}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Tuliskan catatan revisi dari Kepala Sekolah..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={reviewMutation.isPending}
                  onClick={() =>
                    reviewMutation.mutate({
                      id: rejectTarget.id,
                      action: 'REJECT',
                      rejection_note: rejectNote,
                    })
                  }
                  className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  Kirim Catatan Revisi
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Print Modal (Universal Document Printing - Lazy Chunk) */}
        {printOpen && (
          <Suspense fallback={null}>
            <ProkerDivisiPrintModal
              isOpen={printOpen}
              onClose={() => setPrintOpen(false)}
              divisionLabel={activeDivisionLabel}
              unitRoleTitle={activeRoleTitle}
              tahunAjaranLabel={tahunAjaranLabel}
              items={items}
            />
          </Suspense>
        )}

        {/* Bank Preset Modal (Lazy Chunk) */}
        {presetOpen && (
          <Suspense fallback={null}>
            <ProkerPresetPickerModal
              isOpen={presetOpen}
              onClose={() => setPresetOpen(false)}
              divisionScope={divisionScope}
              existingItems={items}
              onApplyPresets={handleApplyPresets}
            />
          </Suspense>
        )}
      </div>
    );
  }
);

ProkerDivisiView.displayName = 'ProkerDivisiView';
