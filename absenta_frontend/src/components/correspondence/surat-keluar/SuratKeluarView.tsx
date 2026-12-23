import React, { useState, useCallback, useMemo, lazy, Suspense, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Card } from '@/components/ui/Card';
import { Table, type Column } from '@/components/ui/Table';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { DebouncedSearchInput } from '@/components/ui/DebouncedSearchInput';
import { Label } from '@/components/ui/Label';
import { Loader } from '@/components/ui/Loader';
import { Badge } from '@/components/ui/Badge';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { correspondenceApi, type SuratKeluar } from '@/api/correspondence.api';
import { SuratKeluarTemplatePicker } from './SuratKeluarTemplatePicker';
import type { SuratKeluarPrintDocument } from './SuratKeluarPrintModal';
import { SuratKeluarGuruPicker, applyGuruVariablesToHtml } from './SuratKeluarGuruPicker';
import {
  SURAT_KELUAR_KATEGORI_OPTIONS,
  SURAT_KELUAR_TUJUAN_PRESETS,
} from './suratKeluarConstants';
import type { Guru } from '@/types/academic';
import useConfirm from '@/hooks/useConfirm';
import { useIsMobile } from '@/hooks/useIsMobile';
import { MobileAcademicList } from '@/components/academic/shared/MobileAcademicList';
import toast from 'react-hot-toast';
import { Editor } from '@tinymce/tinymce-react';
import { PrintHeader } from '@/components/ui/PrintHeader';
import { Plus, Edit2, Trash2, Send, CheckSquare, Clock, Award, ShieldAlert, Printer, X, FileText, Settings2 } from 'lucide-react';

const Modal = lazy(() => import('@/components/ui/Modal').then((m) => ({ default: m.Modal })));
const WordEditorModal = lazy(() =>
  import('@/components/common/WordEditorModal').then((m) => ({ default: m.WordEditorModal }))
);
const SmartStudentPicker = lazy(() =>
  import('@/components/common/SmartStudentPicker').then((m) => ({ default: m.SmartStudentPicker }))
);
const SuratKeluarPrintModal = lazy(() =>
  import('./SuratKeluarPrintModal').then((m) => ({ default: m.SuratKeluarPrintModal }))
);
const SuratKeluarTemplateManagerModal = lazy(() =>
  import('./SuratKeluarTemplateManagerModal').then((m) => ({
    default: m.SuratKeluarTemplateManagerModal,
  }))
);

const suratKeluarSchema = z.object({
  nomor_surat: z.string().min(1, 'Nomor surat wajib diisi'),
  perihal: z.string().min(1, 'Perihal surat wajib diisi'),
  tujuan: z.string().min(1, 'Tujuan surat wajib diisi'),
  kategori_surat: z.string().min(1, 'Kategori surat wajib diisi'),
});

export interface UniversalSuratKeluarViewProps {
  hideLayout?: boolean;
  readOnly?: boolean;
  isModal?: boolean;
  onClose?: () => void;
}

export const SuratKeluarView: React.FC<UniversalSuratKeluarViewProps> = React.memo(({
  hideLayout = false,
  readOnly = false,
  isModal = false,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');

  // Reset pagination saat search berubah
  useEffect(() => {
    setPage(1);
  }, [search]);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [statusFilter, setStatusFilter] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [isWordFullscreenOpen, setIsWordFullscreenOpen] = useState(false);
  const [templateManagerOpen, setTemplateManagerOpen] = useState(false);
  const [printPreviewDoc, setPrintPreviewDoc] = useState<SuratKeluarPrintDocument | null>(null);
  const [signModalOpen, setSignModalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [selectedGuru, setSelectedGuru] = useState<Guru | null>(null);

  const confirm = useConfirm();

  const [formData, setFormData] = useState({
    nomor_surat: '',
    judul: '',
    tujuan_surat: '',
    tanggal_surat: new Date().toISOString().split('T')[0],
    isi_ringkas: '',
    kategori_surat: 'Dinas',
    siswa_id: '',
  });

  const resetForm = useCallback(() => {
    setFormData({
      nomor_surat: '',
      judul: '',
      tujuan_surat: '',
      tanggal_surat: new Date().toISOString().split('T')[0],
      isi_ringkas: '',
      kategori_surat: 'Dinas',
      siswa_id: '',
    });
    setSelectedStudent(null);
    setSelectedGuru(null);
    setSelectedId(null);
  }, []);

  const suratKeluarQuery = useQuery({
    queryKey: ['surat-keluar-list', page, limit, search, statusFilter, kategoriFilter],
    queryFn: async () => {
      const res = await correspondenceApi.getSuratKeluar({
        page,
        limit,
        search,
        status: statusFilter || undefined,
        kategori_surat: kategoriFilter || undefined,
      });
      return {
        list: res.data?.list || [],
        totalPages: res.data?.pagination?.totalPages || 1,
        totalItems: res.data?.pagination?.total || res.data?.pagination?.totalItems || 0,
      };
    },
    staleTime: 5 * 60 * 1000,
  });

  const data = suratKeluarQuery.data?.list || [];
  const totalPages = suratKeluarQuery.data?.totalPages || 1;
  const totalItems = suratKeluarQuery.data?.totalItems || 0;
  const loading = suratKeluarQuery.isLoading;

  const fetchData = useCallback(async () => {
    await suratKeluarQuery.refetch();
  }, [suratKeluarQuery]);

  const deleteSuratKeluarMutation = useMutation({
    mutationFn: (id: string) => correspondenceApi.deleteSuratKeluar(id),
    onSuccess: () => {
      toast.success('Surat keluar berhasil dihapus');
      queryClient.invalidateQueries({ queryKey: ['surat-keluar-list'] });
    },
    onError: (err: unknown) => {
      toast.error((err as Error).message || 'Gagal menghapus surat keluar');
    },
  });

  const handleDelete = useCallback(
    async (id: string) => {
      if (readOnly) return;
      const ok = await confirm({
        title: 'Hapus Surat Keluar',
        description: 'Apakah Anda yakin ingin menghapus surat keluar ini? Tindakan ini tidak bisa dibatalkan.',
        confirmText: 'Ya, Hapus',
        cancelText: 'Batal',
        style: 'danger',
      });
      if (!ok) return;
      await deleteSuratKeluarMutation.mutateAsync(id);
    },
    [confirm, deleteSuratKeluarMutation, readOnly]
  );

  const handleEdit = useCallback(
    (item: any) => {
      if (readOnly) return;
      setSelectedId(item.id);
      setFormData({
        nomor_surat: item.nomor_surat || '',
        judul: item.judul || '',
        tujuan_surat: item.tujuan_surat || item.tujuan || '',
        tanggal_surat: item.tanggal_surat ? item.tanggal_surat.split('T')[0] : new Date().toISOString().split('T')[0],
        isi_ringkas: item.isi_ringkas || item.ringkasan || '',
        kategori_surat: item.kategori_surat || 'Dinas',
        siswa_id: item.siswa_id || '',
      });
      setModalOpen(true);
    },
    [readOnly]
  );

  const handleOpenSign = useCallback(
    (item: any) => {
      if (readOnly) return;
      setSelectedId(item.id);
      setSignModalOpen(true);
    },
    [readOnly]
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const validation = suratKeluarSchema.safeParse({
        nomor_surat: formData.nomor_surat || 'AUTO',
        perihal: formData.judul,
        tujuan: formData.tujuan_surat,
        kategori_surat: formData.kategori_surat,
      });
      if (!validation.success) {
        const firstIssue = validation.error.issues?.[0]?.message;
        toast.error(firstIssue || 'Periksa kembali formulir Anda');
        return;
      }

      const cleanPayload = {
        ...formData,
        siswa_id: formData.siswa_id?.trim() ? formData.siswa_id.trim() : undefined,
      };

      try {
        if (selectedId) {
          await correspondenceApi.updateSuratKeluar(selectedId, cleanPayload);
          toast.success('Surat keluar berhasil diperbarui');
        } else {
          await correspondenceApi.createSuratKeluar(cleanPayload);
          toast.success('Draft surat keluar berhasil dibuat');
        }
        setModalOpen(false);
        resetForm();
        queryClient.invalidateQueries({ queryKey: ['surat-keluar-list'] });
      } catch (err: any) {
        const msg = err?.response?.data?.message || err?.message || 'Gagal menyimpan surat keluar';
        toast.error(msg);
      }
    },
    [selectedId, formData, resetForm, queryClient]
  );

  const handleSignAction = useCallback(
    async (status: 'DIKIRIM' | 'DITOLAK') => {
      if (!selectedId) return;
      try {
        await correspondenceApi.signSuratKeluar(selectedId, { status });
        toast.success(status === 'DIKIRIM' ? 'Surat berhasil disetujui & ditandatangani' : 'Surat telah ditolak');
        setSignModalOpen(false);
        setSelectedId(null);
        fetchData();
      } catch (err: unknown) {
        toast.error((err as Error).message || 'Gagal memproses persetujuan');
      }
    },
    [selectedId, fetchData]
  );

  const handlePrintPdf = useCallback((item: SuratKeluar) => {
    setPrintPreviewDoc({
      id: item.id,
      nomor_surat: item.nomor_surat,
      judul: item.judul,
      tujuan_surat: item.tujuan_surat,
      tanggal_surat: item.tanggal_surat,
      kategori_surat: item.kategori_surat,
      isi_ringkas: item.isi_ringkas,
      status: item.status,
    });
  }, []);

  const statusBadge = (status: string) => {
    switch (status) {
      case 'DRAFT':
        return <Badge variant="secondary">Draft</Badge>;
      case 'MENUNGGU_TTD':
        return <Badge variant="warning">Menunggu TTD</Badge>;
      case 'DIKIRIM':
        return <Badge variant="success">Telah Dikirim</Badge>;
      case 'DITOLAK':
        return <Badge variant="destructive">Ditolak</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const columns: Column[] = useMemo(
    () => [
      {
        key: 'nomor_surat',
        label: 'Nomor Surat / Kategori',
        render: (_, item: SuratKeluar) => (
          <div>
            <div className="font-bold text-slate-800 dark:text-white text-xs">{item.nomor_surat}</div>
            <span className="text-[9px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold uppercase tracking-wider">
              {item.kategori_surat}
            </span>
          </div>
        ),
      },
      {
        key: 'judul',
        label: 'Perihal & Penerima',
        render: (_, item: SuratKeluar) => (
          <div className="max-w-md">
            <div className="font-bold text-slate-700 dark:text-slate-300 text-xs">{item.judul}</div>
            <div className="text-[10px] text-slate-400 font-medium mt-0.5">Tujuan: {item.tujuan_surat || '-'}</div>
          </div>
        ),
      },
      {
        key: 'tanggal_surat',
        label: 'Tanggal Surat',
        render: (val: string) => (
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            {new Date(val).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        render: (val: string) => statusBadge(val),
      },
      {
        key: 'siswa',
        label: 'Kaitan Siswa',
        render: (_, item: SuratKeluar) => (
          <div>
            {item.Siswa ? (
              <div>
                <div className="font-bold text-slate-800 dark:text-white text-[10px]">{item.Siswa.nama_siswa}</div>
                <div className="text-[9px] text-slate-400">{item.Siswa.Kelas?.nama_kelas || '-'}</div>
              </div>
            ) : (
              <span className="text-[10px] text-slate-400">-</span>
            )}
          </div>
        ),
      },
      {
        key: 'actions',
        label: 'Aksi',
        render: (_, item: SuratKeluar) => (
          <div className="flex gap-1 justify-end">
            {!readOnly && (item.status === 'DRAFT' || item.status === 'MENUNGGU_TTD') && (
              <Button
                variant="ghost"
                size="icon"
                title="Persetujuan & TTD"
                onClick={() => handleOpenSign(item)}
                className="w-7 h-7 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
              >
                <Award size={13} />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => handlePrintPdf(item)}
              className="w-7 h-7 text-teal-600 hover:text-teal-700 hover:bg-teal-50"
              title="Lihat / Cetak PDF Surat"
            >
              <Printer size={13} />
            </Button>
            {!readOnly && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleEdit(item)}
                  className="w-7 h-7 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50"
                >
                  <Edit2 size={13} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDelete(item.id)}
                  className="w-7 h-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 size={13} />
                </Button>
              </>
            )}
          </div>
        ),
      },
    ],
    [handleEdit, handleDelete, handleOpenSign, handlePrintPdf, readOnly]
  );

  const isMobile = useIsMobile();

  const renderMobileSuratKeluarCard = useCallback(
    (item: SuratKeluar) => {
      return (
        <div
          key={item.id}
          className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-mono font-bold text-slate-500 block truncate">{item.nomor_surat}</span>
              <h4 className="font-bold text-xs text-slate-800 dark:text-slate-100 mt-0.5">{item.judul}</h4>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <Badge variant="outline" className="text-[9px] font-black uppercase">
                {item.kategori_surat}
              </Badge>
              {statusBadge(item.status)}
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-[10px] text-slate-400 block font-medium">Tujuan / Penerima</span>
              <span className="font-semibold text-slate-700 dark:text-slate-200">{item.tujuan_surat}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block font-medium">Tanggal Surat</span>
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {new Date(item.tanggal_surat).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            </div>
            {item.Siswa && (
              <div className="col-span-2">
                <span className="text-[10px] text-slate-400 block font-medium">Kaitan Siswa</span>
                <span className="font-semibold text-slate-700 dark:text-slate-200 text-xs">
                  {item.Siswa.nama_siswa} ({item.Siswa.Kelas?.nama_kelas || '-'})
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            {!readOnly && (item.status === 'DRAFT' || item.status === 'MENUNGGU_TTD') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleOpenSign(item)}
                className="text-xs text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 font-bold"
              >
                <Award size={13} className="mr-1" /> TTD Digital
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handlePrintPdf(item)}
              className="text-xs text-teal-600 hover:text-teal-700 hover:bg-teal-50 dark:hover:bg-teal-950/20 font-bold"
            >
              <Printer size={13} className="mr-1" /> Cetak PDF
            </Button>
            {!readOnly && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleEdit(item)}
                  className="text-xs text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/20 font-bold"
                >
                  <Edit2 size={13} className="mr-1" /> Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(item.id)}
                  className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/20 font-bold"
                >
                  <Trash2 size={13} className="mr-1" /> Hapus
                </Button>
              </>
            )}
          </div>
        </div>
      );
    },
    [handleEdit, handleDelete, handleOpenSign, handlePrintPdf, readOnly]
  );

  return (
    <div className="w-full space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-4 flex items-center justify-between border-slate-200/60 dark:border-slate-800 bg-white/50 dark:bg-slate-900/50">
          <div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Total Surat Keluar</div>
            <div className="text-xl font-black text-slate-800 dark:text-white mt-1">{totalItems}</div>
          </div>
          <div className="p-3 bg-slate-100 dark:bg-slate-800 text-slate-500 rounded-xl">
            <Send size={18} />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between border-slate-200/60 dark:border-slate-800 bg-white/50 dark:bg-slate-900/50">
          <div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Menunggu Persetujuan</div>
            <div className="text-xl font-black text-amber-500 mt-1">
              {data.filter((d) => d.status === 'DRAFT' || d.status === 'MENUNGGU_TTD').length}
            </div>
          </div>
          <div className="p-3 bg-amber-50 dark:bg-amber-950/20 text-amber-500 rounded-xl">
            <Clock size={18} />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between border-slate-200/60 dark:border-slate-800 bg-white/50 dark:bg-slate-900/50">
          <div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Surat Dikirim / Resmi</div>
            <div className="text-xl font-black text-emerald-500 mt-1">
              {data.filter((d) => d.status === 'DIKIRIM').length}
            </div>
          </div>
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-500 rounded-xl">
            <CheckSquare size={18} />
          </div>
        </Card>
      </div>

      {/* Main Table / Data Card */}
      <Card className="border border-slate-200/50 dark:border-slate-800/50 bg-white/50 dark:bg-slate-900/50 p-4 sm:p-6 rounded-2xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3 flex-1">
            <div className="max-w-sm flex-1">
              <DebouncedSearchInput
                placeholder="Cari nomor, perihal, atau tujuan..."
                value={search}
                onChange={setSearch}
                size="md"
                isLoading={suratKeluarQuery.isLoading || suratKeluarQuery.isFetching}
                className="w-full"
                inputClassName="h-10 text-xs border-slate-200/60 dark:border-slate-800 rounded-xl"
              />
            </div>
            <SearchableSelect
              id="status_filter"
              aria-label="Filter Status"
              value={statusFilter}
              onValueChange={setStatusFilter}
              options={[
                { value: '', label: 'Semua Status' },
                { value: 'DRAFT', label: 'Draft' },
                { value: 'MENUNGGU_TTD', label: 'Menunggu TTD' },
                { value: 'DISETUJUI', label: 'Disetujui' },
                { value: 'DITOLAK', label: 'Ditolak' },
                { value: 'DIKIRIM', label: 'Dikirim' },
              ]}
              placeholder="Pilih Status..."
              triggerClassName="w-44 h-9"
            />
            <SearchableSelect
              id="kategori_filter"
              aria-label="Filter Kategori"
              value={kategoriFilter}
              onValueChange={setKategoriFilter}
              options={[
                { value: '', label: 'Semua Kategori' },
                ...SURAT_KELUAR_KATEGORI_OPTIONS,
              ]}
              placeholder="Pilih Kategori..."
              triggerClassName="w-44 h-9"
            />
          </div>
          {!readOnly && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="toolbar"
                onClick={() => setTemplateManagerOpen(true)}
              >
                <Settings2 className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                Kelola Template
              </Button>
              <Button
                variant="toolbarPrimary"
                size="toolbar"
                onClick={() => {
                  resetForm();
                  setModalOpen(true);
                }}
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Buat Draft Surat
              </Button>
            </div>
          )}
        </div>

        {loading && data.length === 0 ? (
          <div className="py-20 flex flex-col items-center justify-center">
            <Loader className="mb-4" />
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest animate-pulse">
              Menghubungkan Server Surat...
            </p>
          </div>
        ) : isMobile ? (
          <MobileAcademicList
            title="Daftar Surat Keluar"
            data={data}
            loading={loading}
            totalItems={totalItems}
            emptyMessage="Belum ada surat keluar yang tercatat."
            pagination={{
              currentPage: page,
              itemsPerPage: limit,
              totalItems: totalItems,
              totalPages,
              onPageChange: setPage,
              onLimitChange: (limitVal) => {
                setLimit(limitVal);
                setPage(1);
              },
            }}
            renderCard={renderMobileSuratKeluarCard}
          />
        ) : (
          <Table
            columns={columns}
            data={data}
            pagination={{
              currentPage: page,
              itemsPerPage: limit,
              totalItems: totalItems,
              totalPages,
              onPageChange: setPage,
              onLimitChange: (limitVal) => {
                setLimit(limitVal);
                setPage(1);
              },
            }}
          />
        )}
      </Card>

      {/* Full-Page Inline Word-Style Editor Workspace */}
      {modalOpen && (
        <form
          onSubmit={handleSubmit}
          className="fixed inset-0 z-50 bg-slate-200 dark:bg-slate-950 flex flex-col overflow-hidden animate-in fade-in duration-150"
        >
          {/* Top Word Ribbon / Action Bar */}
          <header className="px-4 sm:px-6 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 shadow-xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                  {selectedId ? 'Edit Surat Keluar' : 'Buat Draft Surat Keluar Baru'}
                </h2>
                <p className="text-[11px] text-slate-500 truncate">
                  Editor Dokumen Ala Microsoft Word • {formData.judul || 'Belum ada perihal'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setPrintPreviewDoc({
                    id: selectedId || undefined,
                    nomor_surat: formData.nomor_surat,
                    judul: formData.judul || 'Pratinjau Surat Keluar',
                    tujuan_surat: formData.tujuan_surat,
                    tanggal_surat: formData.tanggal_surat,
                    kategori_surat: formData.kategori_surat,
                    isi_ringkas: formData.isi_ringkas,
                    guru: selectedGuru,
                  })
                }
                className="hidden sm:flex items-center gap-1.5 text-xs font-bold text-emerald-700 border-emerald-200 hover:bg-emerald-50 rounded-xl"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Pratinjau Cetak (Kop Resmi)</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalOpen(false)}
                className="rounded-xl flex items-center gap-1"
              >
                <X className="w-4 h-4" />
                <span>Tutup</span>
              </Button>
              <Button type="submit" variant="primary" size="sm" className="rounded-xl font-bold px-4">
                Simpan Draft
              </Button>
            </div>
          </header>

          {/* 2-Column Word Workspace Body */}
          <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
            {/* Left Metadata Sidebar */}
            <aside className="w-full lg:w-[360px] xl:w-[390px] bg-white dark:bg-slate-900 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-4 sm:p-5 overflow-y-auto space-y-4 shrink-0 max-h-[42vh] lg:max-h-none">
              <SuratKeluarTemplatePicker
                onApplyTemplate={(tmpl, renderedContent) => {
                  const withGuru = selectedGuru
                    ? applyGuruVariablesToHtml(renderedContent, selectedGuru)
                    : renderedContent;
                  setFormData((prev) => ({
                    ...prev,
                    judul: prev.judul || tmpl.nama_template,
                    kategori_surat: tmpl.kategori || prev.kategori_surat,
                    isi_ringkas: withGuru,
                  }));
                }}
                onManageTemplates={() => setTemplateManagerOpen(true)}
                nomorSurat={formData.nomor_surat}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Nomor Surat (Otomatis)
                  </Label>
                  <Input
                    placeholder="Kosongkan untuk otomatisasi nomor"
                    value={formData.nomor_surat}
                    onChange={(e) => {
                      const nextNomor = e.target.value;
                      setFormData((prev) => {
                        const prevNomor = prev.nomor_surat;
                        let nextHtml = prev.isi_ringkas || '';
                        if (nextHtml) {
                          const displayNext = nextNomor.trim() || '[Nomor Surat]';
                          nextHtml = nextHtml.replace(/\{\{\s*nomor_surat\s*\}\}|\[Nomor\s+Surat\]/gi, displayNext);
                          if (prevNomor.trim() && prevNomor.trim() !== displayNext) {
                            const escapedPrev = prevNomor.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                            nextHtml = nextHtml.replace(new RegExp(escapedPrev, 'g'), displayNext);
                          }
                        }
                        return { ...prev, nomor_surat: nextNomor, isi_ringkas: nextHtml };
                      });
                    }}
                    className="h-9 text-xs border-slate-200/80 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-800"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Kategori Surat</Label>
                  <SearchableSelect
                    id="form_kategori_surat"
                    aria-label="Kategori Surat"
                    value={formData.kategori_surat}
                    onValueChange={(val) => setFormData((prev) => ({ ...prev, kategori_surat: val }))}
                    options={SURAT_KELUAR_KATEGORI_OPTIONS}
                    placeholder="Pilih Kategori..."
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Tujuan Surat / Penerima
                  </Label>
                  <Input
                    list="surat-keluar-tujuan-presets"
                    placeholder="Ketik bebas atau pilih saran tujuan..."
                    value={formData.tujuan_surat}
                    onChange={(e) => setFormData((prev) => ({ ...prev, tujuan_surat: e.target.value }))}
                    className="h-9 text-xs border-slate-200/80 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-800"
                  />
                  <datalist id="surat-keluar-tujuan-presets">
                    {SURAT_KELUAR_TUJUAN_PRESETS.map((preset) => (
                      <option key={preset} value={preset} />
                    ))}
                  </datalist>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {SURAT_KELUAR_TUJUAN_PRESETS.slice(0, 6).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, tujuan_surat: preset }))}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition cursor-pointer ${
                          formData.tujuan_surat === preset
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:text-blue-600'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Tanggal Surat
                  </Label>
                  <Input
                    type="date"
                    value={formData.tanggal_surat}
                    onChange={(e) => setFormData((prev) => ({ ...prev, tanggal_surat: e.target.value }))}
                    className="h-9 text-xs border-slate-200/80 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-800"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Perihal / Hal Surat
                  </Label>
                  <Input
                    placeholder="Contoh: Surat Panggilan Orang Tua Tahap I"
                    value={formData.judul}
                    onChange={(e) => setFormData((prev) => ({ ...prev, judul: e.target.value }))}
                    className="h-9 text-xs border-slate-200/80 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Kaitkan ke Siswa (Auto-Isi Variabel)
                </Label>
                {selectedStudent ? (
                  <div className="flex items-center justify-between p-2.5 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-900 rounded-xl">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-white truncate">{selectedStudent.nama_siswa}</div>
                      <div className="text-[10px] text-slate-500">
                        {selectedStudent.Kelas?.nama_kelas || '-'} • NIS: {selectedStudent.nis}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedStudent(null);
                        setFormData((prev) => ({ ...prev, siswa_id: '' }));
                      }}
                      className="text-xs font-bold text-rose-500 hover:bg-rose-50"
                    >
                      Batal
                    </Button>
                  </div>
                ) : (
                  <Suspense fallback={<div className="h-10 bg-slate-100 animate-pulse rounded-xl" />}>
                    <SmartStudentPicker
                      scope="piket"
                      onSelect={(s) => {
                        setSelectedStudent(s);
                        const kelasNama = s.Kelas?.nama_kelas || '';
                        setFormData((prev) => {
                          let updatedHtml = prev.isi_ringkas || '';
                          updatedHtml = updatedHtml
                            .replace(/\{\{\s*nama_siswa\s*\}\}/gi, s.nama_siswa || '')
                            .replace(/\{\{\s*nis\s*\}\}/gi, s.nis || '')
                            .replace(/\{\{\s*kelas\s*\}\}/gi, kelasNama);
                          return { ...prev, siswa_id: s.id, isi_ringkas: updatedHtml };
                        });
                      }}
                      mode="siswa"
                      placeholder="Ketik nama siswa..."
                    />
                  </Suspense>
                )}
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Kaitkan ke Guru / Penerima Kuasa (Auto-Isi)
                </Label>
                <SuratKeluarGuruPicker
                  selectedGuru={selectedGuru}
                  onSelectGuru={(guru) => {
                    setSelectedGuru(guru);
                    setFormData((prev) => ({
                      ...prev,
                      isi_ringkas: applyGuruVariablesToHtml(prev.isi_ringkas || '', guru),
                    }));
                    toast.success(`Data ${guru.nama_guru} otomatis diisi ke redaksi surat.`);
                  }}
                  onClearGuru={() => setSelectedGuru(null)}
                />
              </div>
            </aside>

            {/* Right Full-Height Live A4 Word Canvas (Kop Surat + Body WYSIWYG) */}
            <section className="flex-1 overflow-y-auto bg-slate-300/80 dark:bg-slate-950 p-4 sm:p-6">
              <div className="w-full max-w-[210mm] min-h-[297mm] mx-auto bg-white text-slate-900 shadow-2xl rounded-sm overflow-hidden flex flex-col">
                {/* Live Kop Surat Bawaan Universal Document Printing */}
                <div className="px-6 sm:px-[22mm] pt-6 sm:pt-[15mm] pb-2 bg-white select-none">
                  <PrintHeader variant="portrait" />
                </div>

                {/* Seamless Body Editor */}
                <div className="flex-1">
                  <Editor
                    tinymceScriptSrc="https://cdnjs.cloudflare.com/ajax/libs/tinymce/6.8.2/tinymce.min.js"
                    value={formData.isi_ringkas}
                    onEditorChange={(content) => setFormData((prev) => ({ ...prev, isi_ringkas: content }))}
                    init={{
                      min_height: 720,
                      menubar: true,
                      promotion: false,
                      branding: false,
                      resize: false,
                      statusbar: true,
                      plugins: [
                        'advlist', 'autolink', 'lists', 'link', 'image', 'charmap', 'preview',
                        'searchreplace', 'visualblocks', 'code', 'fullscreen', 'table', 'wordcount', 'pagebreak',
                      ],
                      toolbar:
                        'undo redo | blocks fontfamily fontsize | bold italic underline strikethrough forecolor backcolor | alignleft aligncenter alignright alignjustify | bullist numlist outdent indent | table | pagebreak fullscreen removeformat',
                      content_style: `
                        html, body {
                          background-color: #ffffff;
                          margin: 0 !important;
                          padding: 6mm 22mm 20mm 22mm !important;
                          font-family: 'Times New Roman', Times, serif;
                          font-size: 12pt;
                          line-height: 1.5;
                          color: #0f172a;
                          box-sizing: border-box;
                        }
                        table { width: 100%; border-collapse: collapse; margin: 8px 0; }
                        table:not(.surat-kv-table):not(.surat-ttd-table):not([data-borderless="true"]) th,
                        table:not(.surat-kv-table):not(.surat-ttd-table):not([data-borderless="true"]) td { border: 1px solid #334155; padding: 6px 8px; vertical-align: top; }
                        table.surat-kv-table, table.surat-kv-table td,
                        table.surat-ttd-table, table.surat-ttd-table td,
                        table[data-borderless="true"], table[data-borderless="true"] td { border: none !important; vertical-align: top; }
                        @media (max-width: 900px) {
                          html, body { padding: 12px 16px !important; }
                        }
                      `,
                    }}
                  />
                </div>
              </div>
            </section>
          </div>
        </form>
      )}

      {/* Modals */}
      <Suspense fallback={null}>

        <Modal
          isOpen={signModalOpen}
          onClose={() => setSignModalOpen(false)}
          title="Persetujuan & Tanda Tangan Digital"
          size="md"
        >
          <div className="space-y-6 p-4">
            <div className="flex items-center gap-4 p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-xl">
              <ShieldAlert className="text-amber-500 shrink-0" size={24} />
              <div>
                <h4 className="font-black text-xs text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                  Verifikasi Kepala Sekolah
                </h4>
                <p className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                  Persetujuan ini akan menyematkan Tanda Tangan Digital & QR-Validation Code pada surat resmi sekolah.
                </p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-800 border border-slate-200/50 rounded-xl text-center space-y-4">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Preview E-Signature</div>
              <div className="inline-block border-2 border-dashed border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-900 rounded-xl">
                <div className="w-32 h-32 flex flex-col items-center justify-center border border-indigo-500/20 rounded bg-indigo-50/10">
                  <div className="text-[8px] font-black text-indigo-500 uppercase tracking-wider">
                    SECURE DIGITAL SIGNATURE
                  </div>
                  <div className="my-2 border-2 border-indigo-500 p-1 rounded-lg">
                    <div className="w-12 h-12 bg-slate-200 dark:bg-slate-800 flex items-center justify-center font-bold text-xs text-slate-600 dark:text-slate-300 rounded border">
                      QR
                    </div>
                  </div>
                  <div className="text-[7px] text-slate-400">ID: SECURE-ABSENTA-SIG</div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="text-rose-500 border-rose-200 hover:bg-rose-50"
                onClick={() => handleSignAction('DITOLAK')}
              >
                Tolak Surat
              </Button>
              <Button
                type="button"
                variant="primary"
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => handleSignAction('DIKIRIM')}
              >
                Approve & Sign
              </Button>
            </div>
          </div>
        </Modal>

        {isWordFullscreenOpen && (
          <WordEditorModal
            isOpen={isWordFullscreenOpen}
            onClose={() => setIsWordFullscreenOpen(false)}
            title={formData.judul || 'Editor Surat Resmi A4'}
            printTitle={formData.judul || 'Surat Keluar Resmi'}
            initialPages={[
              {
                label: 'Halaman 1',
                html: formData.isi_ringkas || '<p>Mulai mengetik isi surat resmi...</p>',
              },
            ]}
            saveButtonLabel="Terapkan ke Surat"
            onSave={(pages) => {
              const combinedHtml = pages?.map((p) => p.html).join('<hr/>') || '';
              setFormData((prev) => ({ ...prev, isi_ringkas: combinedHtml }));
              setIsWordFullscreenOpen(false);
              toast.success('Isi surat dari Editor Word A4 diterapkan.');
            }}
          />
        )}
      </Suspense>

      {/* Universal Document Printing Modal (Kop Bawaan + Redaksi Hasil Edit + PDF WYSIWYG) */}
      {Boolean(printPreviewDoc) && (
        <Suspense fallback={null}>
          <SuratKeluarPrintModal
            isOpen={Boolean(printPreviewDoc)}
            onClose={() => setPrintPreviewDoc(null)}
            document={printPreviewDoc}
            onEdit={
              !readOnly && printPreviewDoc?.id && !modalOpen
                ? () => {
                    const target = data.find((d: any) => d.id === printPreviewDoc.id);
                    setPrintPreviewDoc(null);
                    if (target) handleEdit(target);
                  }
                : undefined
            }
          />
        </Suspense>
      )}

      {/* Manager & Editor Redaksi Bank Template Surat */}
      {templateManagerOpen && (
        <Suspense fallback={null}>
          <SuratKeluarTemplateManagerModal
            isOpen={templateManagerOpen}
            onClose={() => setTemplateManagerOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
});

SuratKeluarView.displayName = 'SuratKeluarView';
