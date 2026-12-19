import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  Coins,
  FileSpreadsheet,
  Loader2,
  Plus,
  Printer,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { cn } from '@/lib/utils';
import { useJenjang } from '@/hooks/useJenjang';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { Button, Loader, Modal } from '@/components/ui';
import {
  perencanaanApi,
  SNP_LABELS,
  PBD_INDIKATOR_OPTIONS,
  SUMBER_DANA_LABELS,
  type SnpCode,
  type SumberDanaCode,
  type RkjmProgramItem,
  type RktKegiatanItem,
  type RkasAnggaranItem,
} from '@/api/perencanaan.api';

const PerencanaanSekolahPrintModal = lazy(
  () => import('./PerencanaanSekolahPrintModal')
);

export interface UniversalPerencanaanSekolahViewProps {
  tahunPelajaranId?: string;
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  autoOpenPrint?: boolean;
  onClose?: () => void;
}

type ActiveSubTab = 'rkjm' | 'rkt' | 'rkas';

const formatRupiah = (val: number): string =>
  `Rp ${Math.round(val || 0).toLocaleString('id-ID')}`;

export const PerencanaanSekolahView: React.FC<UniversalPerencanaanSekolahViewProps> = React.memo(
  ({
    tahunPelajaranId,
    isModal = false,
    hideLayout = false,
    readOnly = false,
    autoOpenPrint = false,
  }) => {
    const queryClient = useQueryClient();
    const { jenjang, config: jenjangConfig } = useJenjang();
    const filter = useAcademicFilter({ enableTp: true });
    const effectiveTpId = tahunPelajaranId || filter.values.tahunPelajaranId || undefined;

    const [activeTab, setActiveTab] = useState<ActiveSubTab>('rkjm');
    const [printOpen, setPrintOpen] = useState(false);
    const [showForm, setShowForm] = useState(false);
    const [presetModalOpen, setPresetModalOpen] = useState(false);

    // Form states — RKJM
    const currentYear = new Date().getFullYear();
    const [rkjmMulai, setRkjmMulai] = useState(currentYear);
    const [rkjmSelesai, setRkjmSelesai] = useState(currentYear + 4);
    const [rkjmSnp, setRkjmSnp] = useState<SnpCode>('PROSES');
    const [rkjmPbd, setRkjmPbd] = useState('D1');
    const [rkjmNama, setRkjmNama] = useState('');
    const [rkjmSasaran, setRkjmSasaran] = useState('');
    const [rkjmPj, setRkjmPj] = useState('Wakasek Kurikulum');

    // Form states — RKT
    const [rktRkjmId, setRktRkjmId] = useState('');
    const [rktSnp, setRktSnp] = useState<SnpCode>('PROSES');
    const [rktPbd, setRktPbd] = useState('D1');
    const [rktNama, setRktNama] = useState('');
    const [rktIndikator, setRktIndikator] = useState('');
    const [rktPj, setRktPj] = useState('Wakasek Kurikulum');

    // Form states — RKAS
    const [rkasRktId, setRkasRktId] = useState('');
    const [rkasUraian, setRkasUraian] = useState('');
    const [rkasSumber, setRkasSumber] = useState<SumberDanaCode>('BOS_REGULER');
    const [rkasVol, setRkasVol] = useState(1);
    const [rkasSatuan, setRkasSatuan] = useState('Paket');
    const [rkasHarga, setRkasHarga] = useState(0);

    const { data: workspace, isLoading } = useQuery({
      queryKey: ['perencanaan-workspace', effectiveTpId],
      queryFn: () => perencanaanApi.getWorkspace({ tahunPelajaranId: effectiveTpId }),
      staleTime: 60 * 1000,
    });

    useEffect(() => {
      if (autoOpenPrint && workspace) {
        setPrintOpen(true);
      }
    }, [autoOpenPrint, workspace]);

    const invalidateAll = () => {
      void queryClient.invalidateQueries({ queryKey: ['perencanaan-workspace'] });
      void queryClient.invalidateQueries({ queryKey: ['pkks-workspace'] });
    };

    const applyPresetMut = useMutation({
      mutationFn: (mode: 'RKJM_ONLY' | 'RKT_ONLY' | 'FULL_BUNDLE') =>
        perencanaanApi.applyPreset({
          mode,
          tahun_pelajaran_id: effectiveTpId,
        }),
      onSuccess: (res) => {
        const parts: string[] = [];
        if (res.created_rkjm > 0) parts.push(`${res.created_rkjm} RKJM`);
        if (res.created_rkt > 0) parts.push(`${res.created_rkt} RKT`);
        if (res.created_rkas > 0) parts.push(`${res.created_rkas} RKAS`);
        if (parts.length > 0) {
          toast.success(`Preset ${res.jenjang} (${res.periode}) diterapkan: +${parts.join(', ')}`);
        } else {
          toast.success('Seluruh item preset sudah tersedia (tidak ada duplikat dibuat)');
        }
        setPresetModalOpen(false);
        void queryClient.invalidateQueries({ queryKey: ['perencanaan-workspace'] });
        void queryClient.invalidateQueries({ queryKey: ['bendahara-bku-workspace'] });
        void queryClient.invalidateQueries({ queryKey: ['pkks-workspace'] });
      },
      onError: () => toast.error('Gagal menerapkan preset perencanaan sekolah'),
    });

    const createRkjmMut = useMutation({
      mutationFn: (payload: Partial<RkjmProgramItem>) => perencanaanApi.createRkjm(payload),
      onSuccess: () => {
        toast.success('Program RKJM berhasil ditambahkan');
        setRkjmNama('');
        setRkjmSasaran('');
        setShowForm(false);
        invalidateAll();
      },
      onError: () => toast.error('Gagal menambahkan program RKJM'),
    });

    const deleteRkjmMut = useMutation({
      mutationFn: (id: string) => perencanaanApi.deleteRkjm(id),
      onSuccess: () => {
        toast.success('Program RKJM dihapus');
        invalidateAll();
      },
    });

    const createRktMut = useMutation({
      mutationFn: (payload: Partial<RktKegiatanItem>) => perencanaanApi.createRkt(payload),
      onSuccess: () => {
        toast.success('Kegiatan RKT berhasil ditambahkan');
        setRktNama('');
        setRktIndikator('');
        setShowForm(false);
        invalidateAll();
      },
      onError: () => toast.error('Gagal menambahkan kegiatan RKT'),
    });

    const updateRktStatusMut = useMutation({
      mutationFn: ({ id, status }: { id: string; status: RktKegiatanItem['status'] }) =>
        perencanaanApi.updateRkt(id, { status }),
      onSuccess: () => invalidateAll(),
    });

    const deleteRktMut = useMutation({
      mutationFn: (id: string) => perencanaanApi.deleteRkt(id),
      onSuccess: () => {
        toast.success('Kegiatan RKT dihapus');
        invalidateAll();
      },
    });

    const createRkasMut = useMutation({
      mutationFn: (payload: Partial<RkasAnggaranItem>) => perencanaanApi.createRkas(payload),
      onSuccess: () => {
        toast.success('Rincian RKAS berhasil ditambahkan');
        setRkasUraian('');
        setRkasVol(1);
        setRkasHarga(0);
        setShowForm(false);
        invalidateAll();
      },
      onError: () => toast.error('Gagal menambahkan rincian RKAS'),
    });

    const deleteRkasMut = useMutation({
      mutationFn: (id: string) => perencanaanApi.deleteRkas(id),
      onSuccess: () => {
        toast.success('Rincian RKAS dihapus');
        invalidateAll();
      },
    });

    const canEdit = Boolean(workspace?.can_manage) && !readOnly;
    const tpId = workspace?.tahun_pelajaran?.id || effectiveTpId || '';
    const tpNama = workspace?.tahun_pelajaran?.tahun || '';

    const handleSubmitRkjm = (e: React.FormEvent) => {
      e.preventDefault();
      if (!rkjmNama.trim()) {
        toast.error('Nama program RKJM wajib diisi');
        return;
      }
      createRkjmMut.mutate({
        periode_mulai: rkjmMulai,
        periode_selesai: rkjmSelesai,
        kode_snp: rkjmSnp,
        indikator_pbd: rkjmPbd || null,
        nama_program: rkjmNama.trim(),
        sasaran: rkjmSasaran.trim() || null,
        penanggung_jawab: rkjmPj.trim() || null,
      });
    };

    const handleSubmitRkt = (e: React.FormEvent) => {
      e.preventDefault();
      if (!tpId) {
        toast.error('Tahun pelajaran aktif belum terpilih');
        return;
      }
      if (!rktNama.trim()) {
        toast.error('Nama kegiatan RKT wajib diisi');
        return;
      }
      createRktMut.mutate({
        tahun_pelajaran_id: tpId,
        rkjm_program_id: rktRkjmId || null,
        kode_snp: rktSnp,
        indikator_pbd: rktPbd || null,
        nama_kegiatan: rktNama.trim(),
        indikator_keberhasilan: rktIndikator.trim() || null,
        penanggung_jawab: rktPj.trim() || null,
      });
    };

    const handleSubmitRkas = (e: React.FormEvent) => {
      e.preventDefault();
      if (!tpId || !rkasRktId) {
        toast.error('Pilih kegiatan RKT induk terlebih dahulu');
        return;
      }
      if (!rkasUraian.trim()) {
        toast.error('Uraian belanja wajib diisi');
        return;
      }
      createRkasMut.mutate({
        tahun_pelajaran_id: tpId,
        rkt_kegiatan_id: rkasRktId,
        uraian: rkasUraian.trim(),
        sumber_dana: rkasSumber,
        volume: rkasVol,
        satuan: rkasSatuan.trim() || 'Paket',
        harga_satuan: rkasHarga,
      });
    };

    if (isLoading || !workspace) {
      return (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <Loader text="Memuat Perencanaan Sekolah (RKJM / RKT / RKAS)..." />
        </div>
      );
    }

    return (
      <div className={cn('space-y-4 w-full max-w-full min-w-0', isModal && 'p-1 sm:p-2')}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                Perencanaan Sekolah (RKJM • RKT • RKAS)
              </h2>
              <p className="text-xs text-slate-500 truncate">
                SSOT Pilar 2 PKKS • TP {tpNama || 'Aktif'} • Berbasis 8 SNP &amp; Rapor Pendidikan (PBD)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => setPresetModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Preset Siap Pakai</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPrintOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak / PDF</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {activeTab === 'rkjm'
                    ? 'Tambah RKJM'
                    : activeTab === 'rkt'
                      ? 'Tambah RKT'
                      : 'Tambah RKAS'}
                </span>
              </button>
            )}
          </div>
        </div>

        {!tahunPelajaranId && !hideLayout && <AcademicFilterToolbar {...filter.toolbarProps} />}

        {/* 4 Summary Cards (Mobile-first responsive grid) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-bold text-slate-500">Program RKJM (4 Tahunan)</div>
            <div className="text-xl font-black text-slate-900 dark:text-white mt-1">
              {workspace.summary.total_rkjm} Program
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-bold text-slate-500">Kegiatan RKT (TP {tpNama})</div>
            <div className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
              {workspace.summary.rkt_terlaksana}/{workspace.summary.total_rkt} Terlaksana
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-bold text-slate-500">Total Anggaran RKAS</div>
            <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1 truncate">
              {formatRupiah(workspace.summary.total_anggaran)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-bold text-slate-500">Item Rincian RKAS</div>
            <div className="text-xl font-black text-slate-900 dark:text-white mt-1">
              {workspace.summary.total_rkas_items} Komponen
            </div>
          </div>
        </div>

        {/* Sub-Tabs (Touch-Friendly Horizontal Scroll) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-nowrap bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800">
          {(
            [
              { id: 'rkjm' as const, label: `1. RKJM (${workspace.rkjm.length})`, icon: CalendarRange },
              { id: 'rkt' as const, label: `2. RKT (${workspace.rkt.length})`, icon: ClipboardList },
              { id: 'rkas' as const, label: `3. RKAS (${workspace.rkas.length})`, icon: Coins },
            ]
          )?.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  setShowForm(false);
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors',
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* MODAL PRESET RKJM / RKT / RKAS SIAP PAKAI (8 SNP) */}
        <Modal
          isOpen={canEdit && presetModalOpen}
          onClose={() => !applyPresetMut.isPending && setPresetModalOpen(false)}
          title="Terapkan Preset Perencanaan Sekolah (8 SNP)"
          size="2xl"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
              <span className="text-[11px] font-bold text-indigo-800 dark:text-indigo-200">
                Jenjang Terdeteksi Otomatis: <strong>{jenjang.toUpperCase()}</strong> ({jenjangConfig.label})
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 text-[10px] font-black text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                Adaptif 8 SNP
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Pilih paket template standar nasional (8 SNP &amp; PBD) yang otomatis menyesuaikan karakteristik jenjang <strong>{jenjang.toUpperCase()}</strong> (redaksi kurikulum, program unggulan, penanggung jawab, hingga sumber dana). Aman dijalankan berulang kali karena sistem <strong>anti-duplikat</strong>, dan seluruh isian tetap bebas diedit atau dihapus.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-black uppercase">
                    4 Tahunan • 8 Program
                  </span>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    Preset RKJM Saja
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Mengisi 8 Program Strategis 4 Tahunan lengkap mencakup seluruh 8 SNP. Cocok bila ingin menyusun RKT &amp; RKAS sendiri.
                  </p>
                </div>
                <Button
                  type="button"
                  disabled={applyPresetMut.isPending}
                  onClick={() => applyPresetMut.mutate('RKJM_ONLY')}
                  className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  {applyPresetMut.isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Terapkan RKJM</span>
                </Button>
              </div>

              <div className="p-4 rounded-2xl border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/20 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-900 text-sky-800 dark:text-sky-200 text-[10px] font-black uppercase">
                    Tahunan • 8 Kegiatan
                  </span>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    Preset RKT Saja
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    Mengisi 8 Kegiatan RKT TP {tpNama} lengkap dengan jadwal bulan pelaksanaan dan otomatis tertaut ke Program RKJM per SNP.
                  </p>
                </div>
                <Button
                  type="button"
                  disabled={applyPresetMut.isPending}
                  onClick={() => applyPresetMut.mutate('RKT_ONLY')}
                  className="w-full rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  {applyPresetMut.isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Terapkan RKT</span>
                </Button>
              </div>

              <div className="p-4 rounded-2xl border-2 border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/20 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 text-[10px] font-black uppercase">
                    Siap Pakai Lengkap
                  </span>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    RKJM + RKT + RKAS
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    Mengisi 8 RKJM, 8 RKT TP {tpNama}, dan 9 Template Pos Belanja RKAS lengkap dengan kode rekening &amp; jadwal triwulan.
                  </p>
                </div>
                <Button
                  type="button"
                  disabled={applyPresetMut.isPending}
                  onClick={() => applyPresetMut.mutate('FULL_BUNDLE')}
                  className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  {applyPresetMut.isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Terapkan Lengkap</span>
                </Button>
              </div>
            </div>
          </div>
        </Modal>

        {/* MODAL CRUD: TAMBAH RKJM / RKT / RKAS */}
        <Modal
          isOpen={canEdit && showForm}
          onClose={() => setShowForm(false)}
          title={
            activeTab === 'rkjm'
              ? 'Tambah Program Strategis RKJM (4 Tahunan)'
              : activeTab === 'rkt'
                ? `Tambah Kegiatan RKT (TP ${tpNama})`
                : `Tambah Rincian Anggaran RKAS (TP ${tpNama})`
          }
          size="2xl"
        >
          {activeTab === 'rkjm' && (
            <form onSubmit={handleSubmitRkjm} className="space-y-3.5 max-h-[80vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Standar (8 SNP)
                  </label>
                  <select
                    value={rkjmSnp}
                    onChange={(e) => setRkjmSnp(e.target.value as SnpCode)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    {Object.entries(SNP_LABELS)?.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Indikator Rapor Pendidikan
                  </label>
                  <select
                    value={rkjmPbd}
                    onChange={(e) => setRkjmPbd(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    <option value="">-- Opsional --</option>
                    {PBD_INDIKATOR_OPTIONS?.map((o) => (
                      <option key={o.kode} value={o.kode}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Tahun Mulai – Selesai
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      value={rkjmMulai}
                      onChange={(e) => {
                        const y = Number(e.target.value) || currentYear;
                        setRkjmMulai(y);
                        setRkjmSelesai(y + 4);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <span className="text-xs text-slate-400">–</span>
                    <input
                      type="number"
                      value={rkjmSelesai}
                      onChange={(e) => setRkjmSelesai(Number(e.target.value) || rkjmMulai + 4)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Penanggung Jawab
                  </label>
                  <input
                    type="text"
                    value={rkjmPj}
                    onChange={(e) => setRkjmPj(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Nama Program Strategis
                </label>
                <input
                  type="text"
                  value={rkjmNama}
                  onChange={(e) => setRkjmNama(e.target.value)}
                  placeholder="Misal: Penguatan Pembelajaran Berbasis Proyek (TeFa) & Literasi Numerasi"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Sasaran / Target Capaian
                </label>
                <input
                  type="text"
                  value={rkjmSasaran}
                  onChange={(e) => setRkjmSasaran(e.target.value)}
                  placeholder="Misal: 100% guru menerapkan pembelajaran terdiferensiasi & asesmen formatif"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)} className="rounded-xl text-xs font-bold">
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={createRkjmMut.isPending}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {createRkjmMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>Simpan Program RKJM</span>
                </Button>
              </div>
            </form>
          )}

          {activeTab === 'rkt' && (
            <form onSubmit={handleSubmitRkt} className="space-y-3.5 max-h-[80vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Turunan Program RKJM (Opsional)
                  </label>
                  <select
                    value={rktRkjmId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setRktRkjmId(id);
                      const found = workspace.rkjm.find((r) => r.id === id);
                      if (found) {
                        setRktSnp(found.kode_snp);
                        if (found.indikator_pbd) setRktPbd(found.indikator_pbd);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    <option value="">-- Kegiatan Mandiri / Prioritas --</option>
                    {workspace.rkjm?.map((r) => (
                      <option key={r.id} value={r.id}>{r.nama_program}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Standar (8 SNP)
                  </label>
                  <select
                    value={rktSnp}
                    onChange={(e) => setRktSnp(e.target.value as SnpCode)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    {Object.entries(SNP_LABELS)?.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Penanggung Jawab
                  </label>
                  <input
                    type="text"
                    value={rktPj}
                    onChange={(e) => setRktPj(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Nama Kegiatan Tahunan
                </label>
                <input
                  type="text"
                  value={rktNama}
                  onChange={(e) => setRktNama(e.target.value)}
                  placeholder="Misal: In-House Training Penyusunan Modul Ajar & Asesmen Kurikulum Merdeka"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Indikator Keberhasilan
                </label>
                <input
                  type="text"
                  value={rktIndikator}
                  onChange={(e) => setRktIndikator(e.target.value)}
                  placeholder="Misal: Tersusunnya modul ajar lengkap seluruh mapel sebelum awal semester"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)} className="rounded-xl text-xs font-bold">
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={createRktMut.isPending}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {createRktMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>Simpan Kegiatan RKT</span>
                </Button>
              </div>
            </form>
          )}

          {activeTab === 'rkas' && (
            <form onSubmit={handleSubmitRkas} className="space-y-3.5 max-h-[80vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Kegiatan RKT Induk
                  </label>
                  <select
                    value={rkasRktId}
                    onChange={(e) => setRkasRktId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    <option value="">-- Pilih Kegiatan RKT --</option>
                    {workspace.rkt?.map((k) => (
                      <option key={k.id} value={k.id}>{k.nama_kegiatan}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Sumber Dana
                  </label>
                  <select
                    value={rkasSumber}
                    onChange={(e) => setRkasSumber(e.target.value as SumberDanaCode)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    {Object.entries(SUMBER_DANA_LABELS)?.map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Uraian Komponen Belanja
                </label>
                <input
                  type="text"
                  value={rkasUraian}
                  onChange={(e) => setRkasUraian(e.target.value)}
                  placeholder="Misal: Honor Narasumber & Konsumsi Workshop Kurikulum"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Volume &amp; Satuan
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={1}
                      value={rkasVol}
                      onChange={(e) => setRkasVol(Number(e.target.value) || 1)}
                      className="w-20 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <input
                      type="text"
                      value={rkasSatuan}
                      onChange={(e) => setRkasSatuan(e.target.value)}
                      placeholder="Paket/Org"
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Harga Satuan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={rkasHarga}
                    onChange={(e) => setRkasHarga(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Estimasi Total: {formatRupiah(rkasVol * rkasHarga)}
                </span>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={() => setShowForm(false)} className="rounded-xl text-xs font-bold">
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={createRkasMut.isPending}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    {createRkasMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>Simpan Rincian RKAS</span>
                  </Button>
                </div>
              </div>
            </form>
          )}
        </Modal>

        {/* TAB CONTENT LISTS */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          {activeTab === 'rkjm' && (
            <>
              {workspace.rkjm.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">
                  Belum ada program RKJM (4 Tahunan). Klik &ldquo;Tambah RKJM&rdquo; untuk memulai perencanaan jangka menengah.
                </p>
              ) : (
                workspace.rkjm?.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                          {SNP_LABELS[item.kode_snp] || item.kode_snp}
                        </span>
                        {item.indikator_pbd && (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            PBD {item.indikator_pbd}
                          </span>
                        )}
                        <span className="text-[10px] font-semibold text-slate-400">
                          {item.periode_mulai}–{item.periode_selesai} • {item._count?.RktKegiatan || 0} RKT
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">{item.nama_program}</div>
                      {item.sasaran && <p className="text-[11px] text-slate-500">{item.sasaran}</p>}
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => deleteRkjmMut.mutate(item.id)}
                        aria-label="Hapus RKJM"
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer self-end sm:self-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </>
          )}

          {activeTab === 'rkt' && (
            <>
              {workspace.rkt.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">
                  Belum ada kegiatan RKT pada TP {tpNama}. Klik &ldquo;Tambah RKT&rdquo; untuk menurunkan program RKJM menjadi rencana tahunan.
                </p>
              ) : (
                workspace.rkt?.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                          {SNP_LABELS[item.kode_snp] || item.kode_snp}
                        </span>
                        {item.penanggung_jawab && (
                          <span className="text-[10px] text-slate-500 font-semibold">
                            PJ: {item.penanggung_jawab}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400">
                          • {item._count?.RkasAnggaran || 0} Rincian RKAS
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">{item.nama_kegiatan}</div>
                      {item.indikator_keberhasilan && (
                        <p className="text-[11px] text-slate-500">Indikator: {item.indikator_keberhasilan}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {canEdit ? (
                        <select
                          value={item.status}
                          onChange={(e) =>
                            updateRktStatusMut.mutate({
                              id: item.id,
                              status: e.target.value as RktKegiatanItem['status'],
                            })
                          }
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-bold"
                        >
                          <option value="RENCANA">RENCANA</option>
                          <option value="BERJALAN">BERJALAN</option>
                          <option value="TERLAKSANA">TERLAKSANA</option>
                          <option value="DITUNDA">DITUNDA</option>
                        </select>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          {item.status}
                        </span>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => deleteRktMut.mutate(item.id)}
                          aria-label="Hapus RKT"
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {activeTab === 'rkas' && (
            <>
              {workspace.rkas.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">
                  Belum ada rincian anggaran RKAS pada TP {tpNama}. Pastikan sudah membuat Kegiatan RKT terlebih dahulu lalu klik &ldquo;Tambah RKAS&rdquo;.
                </p>
              ) : (
                workspace.rkas?.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                          {SUMBER_DANA_LABELS[item.sumber_dana] || item.sumber_dana}
                        </span>
                        {item.RktKegiatan?.nama_kegiatan && (
                          <span className="text-[10px] text-slate-500 truncate max-w-[320px]">
                            RKT: {item.RktKegiatan.nama_kegiatan}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">{item.uraian}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.volume} {item.satuan} × {formatRupiah(item.harga_satuan)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-black font-mono text-emerald-700 dark:text-emerald-300">
                        {formatRupiah(item.total_anggaran)}
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => deleteRkasMut.mutate(item.id)}
                          aria-label="Hapus RKAS"
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>

        {/* Universal Document Printing Modal (Lazy-loaded) */}
        {printOpen && (
          <Suspense fallback={<Loader text="Menyiapkan Pratinjau Cetak RKJM/RKT/RKAS..." />}>
            <PerencanaanSekolahPrintModal
              isOpen={printOpen}
              onClose={() => setPrintOpen(false)}
              workspace={workspace}
            />
          </Suspense>
        )}
      </div>
    );
  }
);

PerencanaanSekolahView.displayName = 'PerencanaanSekolahView';
export default PerencanaanSekolahView;
