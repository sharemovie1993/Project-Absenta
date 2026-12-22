import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  FileText,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ShieldCheck,
  Trash2,
  Edit3,
  Send,
  ExternalLink,
  Download,
  Building2,
  Scale,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  ppidApi,
  type PpidDocumentItem,
  type PpidRequestItem,
  type PpidKlasifikasi,
  type PpidKategoriBidang,
  type PpidRequestStatus,
} from '@/api/ppid.api';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal, ConfirmModal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';

export interface PpidManagementViewProps {
  roleContext?: 'HUBIN' | 'TU' | 'KEPSEK' | 'ADMIN' | 'KURIKULUM' | 'KESISWAAN' | 'SARPRAS';
  mode?: 'manager' | 'proposer';
  compact?: boolean;
}

const KLASIFIKASI_OPTIONS: { value: PpidKlasifikasi; label: string; desc: string }[] = [
  { value: 'BERKALA', label: 'Informasi Berkala', desc: 'Wajib diumumkan rutin (Profil, Program, Keuangan BOS)' },
  { value: 'SERTA_MERTA', label: 'Informasi Serta Merta', desc: 'Informasi mendesak / darurat publik' },
  { value: 'SETIAP_SAAT', label: 'Informasi Setiap Saat', desc: 'Tersedia setiap saat bila diminta masyarakat' },
  { value: 'DIKECUALIKAN', label: 'Informasi Dikecualikan', desc: 'Rahasia negara / data pribadi siswa & guru' },
];

const BIDANG_OPTIONS: { value: PpidKategoriBidang; label: string }[] = [
  { value: 'PROFIL_SEKOLAH', label: 'Profil & Kelembagaan' },
  { value: 'KEUANGAN_BOS', label: 'Keuangan & BOS/BOP' },
  { value: 'AKADEMIK', label: 'Kurikulum & Akademik' },
  { value: 'KEPEGAWAIAN', label: 'Kepegawaian & GTK' },
  { value: 'SARPRAS', label: 'Sarana & Prasarana' },
  { value: 'PPDB', label: 'SPMB / PPDB' },
  { value: 'LAINNYA', label: 'Lainnya' },
];

const STATUS_BADGE: Record<string, string> = {
  MENUNGGU: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  DIPROSES: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  SELESAI: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  DITOLAK: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
  KEBERATAN: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300',
};

export const PpidManagementView: React.FC<PpidManagementViewProps> = React.memo(({
  roleContext = 'HUBIN',
  mode = 'manager',
}) => {
  const isProposerOnly = mode === 'proposer';
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'dip' | 'requests' | 'profile'>('dip');

  // DIP Filters
  const [klasifikasiFilter, setKlasifikasiFilter] = useState<string>('ALL');
  const [workflowFilter, setWorkflowFilter] = useState<string>('ALL');
  const [docSearch, setDocSearch] = useState('');
  const [debouncedDocSearch, setDebouncedDocSearch] = useState('');

  // Request Filters
  const [reqStatusFilter, setReqStatusFilter] = useState<string>('ALL');
  const [reqSearch, setReqSearch] = useState('');
  const [debouncedReqSearch, setDebouncedReqSearch] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedDocSearch(docSearch.trim()), 300);
    return () => window.clearTimeout(t);
  }, [docSearch]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedReqSearch(reqSearch.trim()), 300);
    return () => window.clearTimeout(t);
  }, [reqSearch]);

  // Modals
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<PpidDocumentItem | null>(null);
  const [docForm, setDocForm] = useState({
    nomor_dokumen: '',
    judul: '',
    ringkasan: '',
    klasifikasi: 'BERKALA' as PpidKlasifikasi,
    kategori_bidang: 'PROFIL_SEKOLAH' as PpidKategoriBidang,
    tahun: new Date().getFullYear(),
    penanggung_jawab: '',
    file_url: '',
    is_published: true,
  });

  const [processingReq, setProcessingReq] = useState<PpidRequestItem | null>(null);
  const [processForm, setProcessForm] = useState({
    status: 'DIPROSES' as PpidRequestStatus,
    tanggapan_admin: '',
    dokumen_balasan_url: '',
    tanggapan_atasan: '',
    notify_wa: true,
  });

  const [deleteTarget, setDeleteTarget] = useState<{ type: 'doc' | 'req'; id: string; label: string } | null>(null);
  const [verifyingDoc, setVerifyingDoc] = useState<PpidDocumentItem | null>(null);
  const [verifyForm, setVerifyForm] = useState({
    workflow_status: 'DISETUJUI' as 'DISETUJUI' | 'DITOLAK',
    klasifikasi: 'BERKALA' as PpidKlasifikasi,
    is_published: true,
    catatan_verifikasi: '',
  });
  const [isUploadingDocFile, setIsUploadingDocFile] = useState(false);
  const [isUploadingReplyFile, setIsUploadingReplyFile] = useState(false);

  // Queries
  const { data: docsRes, isLoading: loadingDocs } = useQuery({
    queryKey: ['ppid-documents', klasifikasiFilter, workflowFilter, debouncedDocSearch],
    queryFn: () =>
      ppidApi.listDocuments({
        klasifikasi: klasifikasiFilter,
        workflow_status: workflowFilter,
        search: debouncedDocSearch || undefined,
      }),
    staleTime: 60 * 1000,
  });

  const { data: reqsRes, isLoading: loadingReqs } = useQuery({
    queryKey: ['ppid-requests', reqStatusFilter, debouncedReqSearch],
    queryFn: () =>
      ppidApi.listRequests({
        status: reqStatusFilter,
        search: debouncedReqSearch || undefined,
      }),
    enabled: !isProposerOnly,
    staleTime: 60 * 1000,
  });

  const { data: profileRes } = useQuery({
    queryKey: ['ppid-profile'],
    queryFn: () => ppidApi.getProfile(),
    staleTime: 5 * 60 * 1000,
  });

  const [profileDraft, setProfileDraft] = useState<Record<string, string> | null>(null);
  const effectiveProfile = useMemo(() => {
    const base = profileRes?.data || {};
    return {
      nomor_sk: profileDraft?.nomor_sk ?? base.nomor_sk ?? '',
      atasan_ppid_nama: profileDraft?.atasan_ppid_nama ?? base.atasan_ppid_nama ?? '',
      ketua_ppid_nama: profileDraft?.ketua_ppid_nama ?? base.ketua_ppid_nama ?? '',
      ketua_ppid_jabatan: profileDraft?.ketua_ppid_jabatan ?? base.ketua_ppid_jabatan ?? '',
      jam_layanan: profileDraft?.jam_layanan ?? base.jam_layanan ?? '',
      no_wa_ppid: profileDraft?.no_wa_ppid ?? base.no_wa_ppid ?? '',
      email_ppid: profileDraft?.email_ppid ?? base.email_ppid ?? '',
      alamat_layanan: profileDraft?.alamat_layanan ?? base.alamat_layanan ?? '',
      maklumat_pelayanan: profileDraft?.maklumat_pelayanan ?? base.maklumat_pelayanan ?? '',
    };
  }, [profileRes?.data, profileDraft]);

  // Mutations
  const saveDocMutation = useMutation({
    mutationFn: () => {
      if (editingDoc) return ppidApi.updateDocument(editingDoc.id, docForm);
      if (isProposerOnly) {
        return ppidApi.proposeDocument({
          ...docForm,
          unit_pengusul: roleContext,
        });
      }
      return ppidApi.createDocument(docForm);
    },
    onSuccess: (res) => {
      toast.success(res.message || 'Dokumen PPID tersimpan.');
      setIsDocModalOpen(false);
      setEditingDoc(null);
      queryClient.invalidateQueries({ queryKey: ['ppid-documents'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal menyimpan dokumen.';
      toast.error(msg);
    },
  });

  const verifyDocMutation = useMutation({
    mutationFn: () => {
      if (!verifyingDoc) throw new Error('Dokumen tidak valid');
      return ppidApi.verifyDocument(verifyingDoc.id, verifyForm);
    },
    onSuccess: (res) => {
      toast.success(res.message || 'Dokumen berhasil diverifikasi.');
      setVerifyingDoc(null);
      queryClient.invalidateQueries({ queryKey: ['ppid-documents'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal memverifikasi dokumen.';
      toast.error(msg);
    },
  });

  const processReqMutation = useMutation({
    mutationFn: () => {
      if (!processingReq) throw new Error('Tiket tidak valid');
      return ppidApi.processRequest(processingReq.id, processForm);
    },
    onSuccess: (res) => {
      toast.success(res.message || 'Permohonan berhasil diproses.');
      setProcessingReq(null);
      queryClient.invalidateQueries({ queryKey: ['ppid-requests'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal memproses tiket.';
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) return;
      if (deleteTarget.type === 'doc') return ppidApi.deleteDocument(deleteTarget.id);
      return ppidApi.deleteRequest(deleteTarget.id);
    },
    onSuccess: () => {
      toast.success('Data berhasil dihapus.');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['ppid-documents'] });
      queryClient.invalidateQueries({ queryKey: ['ppid-requests'] });
    },
    onError: () => toast.error('Gagal menghapus data.'),
  });

  const saveProfileMutation = useMutation({
    mutationFn: () => ppidApi.updateProfile(effectiveProfile),
    onSuccess: () => {
      toast.success('Profil & Maklumat PPID berhasil disimpan.');
      setProfileDraft(null);
      queryClient.invalidateQueries({ queryKey: ['ppid-profile'] });
    },
    onError: () => toast.error('Gagal menyimpan profil PPID.'),
  });

  const openCreateDoc = () => {
    setEditingDoc(null);
    const defaultBidang: PpidKategoriBidang =
      roleContext === 'KURIKULUM'
        ? 'AKADEMIK'
        : roleContext === 'SARPRAS'
        ? 'SARPRAS'
        : 'PROFIL_SEKOLAH';
    setDocForm({
      nomor_dokumen: `PPID/${new Date().getFullYear()}/001`,
      judul: '',
      ringkasan: '',
      klasifikasi: 'BERKALA',
      kategori_bidang: defaultBidang,
      tahun: new Date().getFullYear(),
      penanggung_jawab: roleContext === 'HUBIN' ? 'Waka Hubin / Humas' : roleContext,
      file_url: '',
      is_published: !isProposerOnly,
    });
    setIsDocModalOpen(true);
  };

  const openVerifyDoc = (doc: PpidDocumentItem) => {
    setVerifyingDoc(doc);
    setVerifyForm({
      workflow_status: 'DISETUJUI',
      klasifikasi: (doc.klasifikasi as PpidKlasifikasi) || 'BERKALA',
      is_published: doc.klasifikasi !== 'DIKECUALIKAN',
      catatan_verifikasi: doc.catatan_verifikasi || '',
    });
  };

  const openEditDoc = (doc: PpidDocumentItem) => {
    setEditingDoc(doc);
    setDocForm({
      nomor_dokumen: doc.nomor_dokumen,
      judul: doc.judul,
      ringkasan: doc.ringkasan || '',
      klasifikasi: (doc.klasifikasi as PpidKlasifikasi) || 'BERKALA',
      kategori_bidang: (doc.kategori_bidang as PpidKategoriBidang) || 'PROFIL_SEKOLAH',
      tahun: doc.tahun,
      penanggung_jawab: doc.penanggung_jawab || '',
      file_url: doc.file_url || '',
      is_published: doc.is_published,
    });
    setIsDocModalOpen(true);
  };

  const openProcessReq = (req: PpidRequestItem) => {
    setProcessingReq(req);
    setProcessForm({
      status: (req.status as PpidRequestStatus) || 'DIPROSES',
      tanggapan_admin: req.tanggapan_admin || '',
      dokumen_balasan_url: req.dokumen_balasan_url || '',
      tanggapan_atasan: req.tanggapan_atasan || '',
      notify_wa: true,
    });
  };

  const handleUploadDocFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingDocFile(true);
    try {
      const url = await ppidApi.uploadFile(file);
      setDocForm((prev) => ({ ...prev, file_url: url }));
      toast.success(`File "${file.name}" berhasil diunggah ke storage.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengunggah file.';
      toast.error(msg);
    } finally {
      setIsUploadingDocFile(false);
      e.target.value = '';
    }
  };

  const handleUploadReplyFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingReplyFile(true);
    try {
      const url = await ppidApi.uploadFile(file);
      setProcessForm((prev) => ({ ...prev, dokumen_balasan_url: url }));
      toast.success(`Lampiran "${file.name}" berhasil diunggah ke storage.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengunggah lampiran.';
      toast.error(msg);
    } finally {
      setIsUploadingReplyFile(false);
      e.target.value = '';
    }
  };

  const documents = docsRes?.data || [];
  const pendingVerificationCount = docsRes?.pendingVerificationCount || 0;
  const requests = reqsRes?.data || [];
  const summary = reqsRes?.summary || { total: 0, MENUNGGU: 0, DIPROSES: 0, SELESAI: 0, DITOLAK: 0, KEBERATAN: 0 };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-teal-700 via-emerald-700 to-slate-900 p-5 text-white shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/25 flex items-center justify-center shrink-0">
            <Scale className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-black tracking-tight">
                {isProposerOnly ? 'Setor / Usulan Dokumen ke PPID' : 'PPID Sekolah (Keterbukaan Informasi Publik)'}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/20 text-white uppercase">
                UU No. 14/2008
              </span>
            </div>
            <p className="text-xs text-emerald-100 mt-0.5">
              {isProposerOnly
                ? `Unit ${roleContext}: Unggah dokumen resmi bidang Anda agar diverifikasi dan diklasifikasikan oleh Tim PPID.`
                : 'Pengelolaan Daftar Informasi Publik (DIP), verifikasi usulan unit kerja, permohonan informasi, dan keberatan atasan PPID.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="primary"
            size="sm"
            onClick={openCreateDoc}
            className="bg-white text-emerald-900 hover:bg-emerald-50 font-bold rounded-xl shadow-xs flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>{isProposerOnly ? 'Usulkan Dokumen ke PPID' : 'Tambah Dokumen DIP'}</span>
          </Button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      {!isProposerOnly && (
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500">Dokumen DIP</span>
            <div className="text-2xl font-black text-slate-900 dark:text-white mt-0.5">{documents.length}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-cyan-200/80 dark:border-cyan-900/40">
            <span className="text-[11px] font-semibold text-cyan-600">Usulan Unit</span>
            <div className="text-2xl font-black text-cyan-600 mt-0.5">{pendingVerificationCount}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900/40">
            <span className="text-[11px] font-semibold text-amber-600">Menunggu Tiket</span>
            <div className="text-2xl font-black text-amber-600 mt-0.5">{summary.MENUNGGU}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-900/40">
            <span className="text-[11px] font-semibold text-blue-600">Sedang Diproses</span>
            <div className="text-2xl font-black text-blue-600 mt-0.5">{summary.DIPROSES}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900/40">
            <span className="text-[11px] font-semibold text-emerald-600">Selesai Dijawab</span>
            <div className="text-2xl font-black text-emerald-600 mt-0.5">{summary.SELESAI}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-purple-200/80 dark:border-purple-900/40">
            <span className="text-[11px] font-semibold text-purple-600">Keberatan Atasan</span>
            <div className="text-2xl font-black text-purple-600 mt-0.5">{summary.KEBERATAN}</div>
          </div>
        </div>
      )}

      {/* Tab Navigation */}
      {!isProposerOnly && (
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('dip')}
            className={cn(
              'px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap',
              activeTab === 'dip'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
            )}
          >
            <FileText className="w-4 h-4" />
            <span>Daftar Informasi Publik (DIP)</span>
            {pendingVerificationCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-cyan-500 text-white text-[10px] font-black">
                {pendingVerificationCount} Usulan
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={cn(
              'px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap',
              activeTab === 'requests'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
            )}
          >
            <Clock className="w-4 h-4" />
            <span>Permohonan &amp; Keberatan ({summary.total})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={cn(
              'px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap',
              activeTab === 'profile'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
            )}
          >
            <Building2 className="w-4 h-4" />
            <span>Profil &amp; Maklumat PPID</span>
          </button>
        </div>
      )}

      {/* TAB 1: DAFTAR INFORMASI PUBLIK (DIP) */}
      {(activeTab === 'dip' || isProposerOnly) && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {['ALL', 'BERKALA', 'SERTA_MERTA', 'SETIAP_SAAT', 'DIKECUALIKAN']?.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKlasifikasiFilter(k)}
                    className={cn(
                      'px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors',
                      klasifikasiFilter === k
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    {k === 'ALL' ? 'Semua Klasifikasi' : k.replace('_', ' ')}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Cari nomor, judul, unit..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl bg-slate-100 dark:bg-slate-800 border-none text-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-slate-100 dark:border-slate-800">
              {(['ALL', 'MENUNGGU_VERIFIKASI', 'DISETUJUI', 'DITOLAK'] as const)?.map((wf) => (
                <button
                  key={wf}
                  type="button"
                  onClick={() => setWorkflowFilter(wf)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors',
                    workflowFilter === wf
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  )}
                >
                  {wf === 'ALL'
                    ? 'Semua Status Verifikasi'
                    : wf === 'MENUNGGU_VERIFIKASI'
                    ? `Menunggu Verifikasi (${pendingVerificationCount})`
                    : wf === 'DISETUJUI'
                    ? 'Disetujui'
                    : 'Ditolak'}
                </button>
              ))}
            </div>
          </div>

          {loadingDocs ? (
            <div className="p-8 text-center text-xs text-slate-400">Memuat Daftar Informasi Publik...</div>
          ) : documents.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Belum ada dokumen DIP</p>
              <p className="text-xs text-slate-400">Klik "Tambah Dokumen DIP" untuk mempublikasikan informasi berkala/setiap saat sekolah.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {documents?.map((doc) => (
                <div
                  key={doc.id}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge variant={doc.klasifikasi === 'DIKECUALIKAN' ? 'danger' : 'success'}>
                          {doc.klasifikasi.replace('_', ' ')}
                        </Badge>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          {doc.tahun}
                        </span>
                        {doc.unit_pengusul && (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                            Unit: {doc.unit_pengusul}
                          </span>
                        )}
                        {doc.workflow_status === 'MENUNGGU_VERIFIKASI' && (
                          <span className="px-2 py-0.5 rounded-md bg-cyan-100 text-cyan-800 text-[10px] font-bold">
                            Menunggu Verifikasi PPID
                          </span>
                        )}
                        {doc.workflow_status === 'DITOLAK' && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-bold">
                            Ditolak PPID
                          </span>
                        )}
                        {!doc.is_published && doc.workflow_status === 'DISETUJUI' && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                            Draft Internal
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">{doc.nomor_dokumen}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-2">{doc.judul}</h3>
                    {doc.ringkasan && <p className="text-xs text-slate-500 mt-1 line-clamp-2">{doc.ringkasan}</p>}
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-400 flex items-center gap-1">
                      <Download className="w-3.5 h-3.5" />
                      {doc.download_count} unduhan
                    </span>
                    <div className="flex items-center gap-1.5">
                      {!isProposerOnly && doc.workflow_status === 'MENUNGGU_VERIFIKASI' && (
                        <button
                          type="button"
                          onClick={() => openVerifyDoc(doc)}
                          className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Verifikasi
                        </button>
                      )}
                      {doc.file_url && (
                        <a
                          href={doc.file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-emerald-600"
                          title="Buka File"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {!isProposerOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditDoc(doc)}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-blue-600 cursor-pointer"
                            title="Edit Dokumen"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'doc', id: doc.id, label: doc.judul })}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer"
                            title="Hapus Dokumen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PERMOHONAN & KEBERATAN */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {['ALL', 'MENUNGGU', 'DIPROSES', 'SELESAI', 'DITOLAK', 'KEBERATAN']?.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setReqStatusFilter(st)}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer',
                    reqStatusFilter === st
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  )}
                >
                  {st === 'ALL' ? 'Semua Status' : st}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={reqSearch}
                onChange={(e) => setReqSearch(e.target.value)}
                placeholder="Cari no. registrasi / pemohon..."
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl bg-slate-100 dark:bg-slate-800 border-none text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {loadingReqs ? (
            <div className="p-8 text-center text-xs text-slate-400">Memuat antrean permohonan...</div>
          ) : requests.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Belum ada permohonan informasi</p>
              <p className="text-xs text-slate-400">Permohonan publik dari Portal Sekolah akan otomatis masuk ke daftar ini.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {requests?.map((req) => {
                const isOverdue =
                  req.status !== 'SELESAI' && req.status !== 'DITOLAK' && new Date(req.sla_deadline).getTime() < Date.now();
                return (
                  <div
                    key={req.id}
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {req.nomor_registrasi}
                        </span>
                        <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold', STATUS_BADGE[req.status] || 'bg-slate-100 text-slate-700')}>
                          {req.status}
                        </span>
                        {isOverdue && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Lewat SLA
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {req.nama_pemohon} {req.instansi_pemohon ? `(${req.instansi_pemohon})` : ''} • {req.no_hp}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{req.rincian_informasi}</p>
                      <div className="text-[11px] text-slate-400">
                        Batas SLA: {new Date(req.sla_deadline).toLocaleDateString('id-ID', { dateStyle: 'medium' })} • Cara: {req.cara_memperoleh}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button variant="primary" size="sm" onClick={() => openProcessReq(req)} className="rounded-xl text-xs font-bold">
                        Proses &amp; Balas
                      </Button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ type: 'req', id: req.id, label: req.nomor_registrasi })}
                        className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-rose-600 cursor-pointer"
                        title="Hapus Tiket"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PROFIL & MAKLUMAT PPID */}
      {activeTab === 'profile' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Nomor SK Tim PPID</label>
              <input
                type="text"
                value={effectiveProfile.nomor_sk}
                onChange={(e) => setProfileDraft({ ...effectiveProfile, nomor_sk: e.target.value })}
                placeholder="Contoh: 421.5/SK-PPID/2026"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Atasan PPID (Kepala Sekolah)</label>
              <input
                type="text"
                value={effectiveProfile.atasan_ppid_nama}
                onChange={(e) => setProfileDraft({ ...effectiveProfile, atasan_ppid_nama: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Ketua Pelaksana PPID</label>
              <input
                type="text"
                value={effectiveProfile.ketua_ppid_nama}
                onChange={(e) => setProfileDraft({ ...effectiveProfile, ketua_ppid_nama: e.target.value })}
                placeholder="Nama Waka Hubin/Humas atau Kepala TU"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Jabatan Pelaksana PPID</label>
              <input
                type="text"
                value={effectiveProfile.ketua_ppid_jabatan}
                onChange={(e) => setProfileDraft({ ...effectiveProfile, ketua_ppid_jabatan: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Jam Layanan PPID</label>
              <input
                type="text"
                value={effectiveProfile.jam_layanan}
                onChange={(e) => setProfileDraft({ ...effectiveProfile, jam_layanan: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">No. WhatsApp Layanan PPID</label>
              <input
                type="text"
                value={effectiveProfile.no_wa_ppid}
                onChange={(e) => setProfileDraft({ ...effectiveProfile, no_wa_ppid: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Maklumat Pelayanan Informasi Publik</label>
            <textarea
              rows={3}
              value={effectiveProfile.maklumat_pelayanan}
              onChange={(e) => setProfileDraft({ ...effectiveProfile, maklumat_pelayanan: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div className="flex justify-end">
            <Button
              variant="primary"
              size="sm"
              disabled={saveProfileMutation.isPending}
              onClick={() => saveProfileMutation.mutate()}
              className="rounded-xl font-bold flex items-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{saveProfileMutation.isPending ? 'Menyimpan...' : 'Simpan Profil PPID'}</span>
            </Button>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT DOKUMEN DIP */}
      <Modal
        isOpen={isDocModalOpen}
        onClose={() => setIsDocModalOpen(false)}
        title={editingDoc ? 'Edit Dokumen DIP PPID' : 'Tambah Dokumen Daftar Informasi Publik'}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1">Nomor Dokumen *</label>
              <input
                type="text"
                value={docForm.nomor_dokumen}
                onChange={(e) => setDocForm({ ...docForm, nomor_dokumen: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Tahun</label>
              <input
                type="number"
                value={docForm.tahun}
                onChange={(e) => setDocForm({ ...docForm, tahun: Number(e.target.value) || new Date().getFullYear() })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Judul Informasi / Dokumen *</label>
            <input
              type="text"
              value={docForm.judul}
              onChange={(e) => setDocForm({ ...docForm, judul: e.target.value })}
              placeholder="Contoh: Laporan Realisasi Dana BOS Tahun 2026"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1">Klasifikasi UU KIP</label>
              <select
                value={docForm.klasifikasi}
                onChange={(e) => setDocForm({ ...docForm, klasifikasi: e.target.value as PpidKlasifikasi })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {KLASIFIKASI_OPTIONS?.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Bidang / Kategori</label>
              <select
                value={docForm.kategori_bidang}
                onChange={(e) => setDocForm({ ...docForm, kategori_bidang: e.target.value as PpidKategoriBidang })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {BIDANG_OPTIONS?.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Upload File PDF / Dokumen ke Storage</label>
            <div className="flex items-center gap-2">
              <label className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-emerald-400 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer hover:bg-emerald-50 transition-colors">
                <Upload className="w-4 h-4 shrink-0" />
                <span>{isUploadingDocFile ? 'Mengunggah ke Storage...' : 'Pilih File PDF / Gambar'}</span>
                <input
                  type="file"
                  accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
                  disabled={isUploadingDocFile}
                  onChange={handleUploadDocFile}
                  className="hidden"
                />
              </label>
              {docForm.file_url && (
                <a
                  href={docForm.file_url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-emerald-600 flex items-center gap-1 shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Lihat</span>
                </a>
              )}
            </div>
            <input
              type="text"
              value={docForm.file_url}
              onChange={(e) => setDocForm({ ...docForm, file_url: e.target.value })}
              placeholder="Atau tempel URL dokumen eksternal (otomatis terisi setelah upload)"
              className="w-full mt-2 px-3 py-1.5 text-[11px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Ringkasan Isi Informasi</label>
            <textarea
              rows={2}
              value={docForm.ringkasan}
              onChange={(e) => setDocForm({ ...docForm, ringkasan: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={docForm.is_published}
              onChange={(e) => setDocForm({ ...docForm, is_published: e.target.checked })}
            />
            <span>Publikasikan ke Portal Publik Sekolah</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setIsDocModalOpen(false)}>Batal</Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!docForm.judul || !docForm.nomor_dokumen || saveDocMutation.isPending}
              onClick={() => saveDocMutation.mutate()}
            >
              {saveDocMutation.isPending ? 'Menyimpan...' : 'Simpan Dokumen'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* MODAL PROSES PERMOHONAN & KEBERATAN */}
      <Modal
        isOpen={Boolean(processingReq)}
        onClose={() => setProcessingReq(null)}
        title={`Proses Tiket ${processingReq?.nomor_registrasi || ''}`}
      >
        {processingReq && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-xs space-y-1">
              <div className="font-bold text-slate-900 dark:text-white">{processingReq.nama_pemohon} ({processingReq.no_hp})</div>
              <div className="text-slate-600 dark:text-slate-300"><strong>Permintaan:</strong> {processingReq.rincian_informasi}</div>
              <div className="text-slate-500"><strong>Tujuan:</strong> {processingReq.tujuan_penggunaan}</div>
              {processingReq.alasan_keberatan && (
                <div className="text-purple-600 dark:text-purple-300 font-semibold mt-1">
                  <strong>Alasan Keberatan:</strong> {processingReq.alasan_keberatan}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Status Permohonan</label>
              <select
                value={processForm.status}
                onChange={(e) => setProcessForm({ ...processForm, status: e.target.value as PpidRequestStatus })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="MENUNGGU">MENUNGGU</option>
                <option value="DIPROSES">DIPROSES</option>
                <option value="SELESAI">SELESAI (Diberikan)</option>
                <option value="DITOLAK">DITOLAK (Dikecualikan)</option>
                <option value="KEBERATAN">KEBERATAN</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Tanggapan Resmi PPID</label>
              <textarea
                rows={3}
                value={processForm.tanggapan_admin}
                onChange={(e) => setProcessForm({ ...processForm, tanggapan_admin: e.target.value })}
                placeholder="Tuliskan penjelasan atau keputusan resmi PPID..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Upload PDF / Link Dokumen Jawaban (Opsional)</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={processForm.dokumen_balasan_url}
                  onChange={(e) => setProcessForm({ ...processForm, dokumen_balasan_url: e.target.value })}
                  placeholder="Upload PDF atau tempel URL..."
                  className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <label className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5 shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploadingReplyFile ? '...' : 'Upload'}</span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
                    disabled={isUploadingReplyFile}
                    onChange={handleUploadReplyFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {(roleContext === 'KEPSEK' || processingReq.status === 'KEBERATAN') && (
              <div>
                <label className="block text-xs font-bold mb-1 text-purple-600">Tanggapan Atasan PPID (Kepala Sekolah)</label>
                <textarea
                  rows={2}
                  value={processForm.tanggapan_atasan}
                  onChange={(e) => setProcessForm({ ...processForm, tanggapan_atasan: e.target.value })}
                  placeholder="Keputusan Atasan PPID atas pengajuan keberatan..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/40 dark:bg-slate-800"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={processForm.notify_wa}
                onChange={(e) => setProcessForm({ ...processForm, notify_wa: e.target.checked })}
              />
              <span>Kirim notifikasi pembaruan status ke WhatsApp pemohon</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setProcessingReq(null)}>Batal</Button>
              <Button
                variant="primary"
                size="sm"
                disabled={processReqMutation.isPending}
                onClick={() => processReqMutation.mutate()}
                className="flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{processReqMutation.isPending ? 'Menyimpan...' : 'Simpan & Kirim'}</span>
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* KONFIRMASI HAPUS */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteMutation.mutate()}
        title="Konfirmasi Hapus"
        message={`Apakah Anda yakin ingin menghapus "${deleteTarget?.label || ''}"? Tindakan ini tidak dapat dibatalkan.`}
        confirmText="Hapus"
        variant="danger"
      />

      {/* MODAL VERIFIKASI & UJI KLASIFIKASI TIM PPID */}
      <Modal
        isOpen={Boolean(verifyingDoc)}
        onClose={() => setVerifyingDoc(null)}
        title="Verifikasi & Uji Klasifikasi Usulan DIP"
      >
        {verifyingDoc && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-xs space-y-1">
              <div className="font-bold text-slate-900 dark:text-white">{verifyingDoc.judul}</div>
              <div className="text-slate-500">
                Unit Pengusul: <strong>{verifyingDoc.unit_pengusul || 'UNIT_KERJA'}</strong> • No: {verifyingDoc.nomor_dokumen}
              </div>
              {verifyingDoc.file_url && (
                <a href={verifyingDoc.file_url} target="_blank" rel="noreferrer" className="text-emerald-600 font-bold inline-flex items-center gap-1">
                  <ExternalLink className="w-3.5 h-3.5" /> Periksa Dokumen Lampiran
                </a>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Keputusan Tim PPID</label>
              <select
                value={verifyForm.workflow_status}
                onChange={(e) => setVerifyForm({ ...verifyForm, workflow_status: e.target.value as 'DISETUJUI' | 'DITOLAK' })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="DISETUJUI">Setujui &amp; Masukkan ke DIP</option>
                <option value="DITOLAK">Tolak Usulan</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Uji Klasifikasi UU KIP</label>
              <select
                value={verifyForm.klasifikasi}
                onChange={(e) => {
                  const k = e.target.value as PpidKlasifikasi;
                  setVerifyForm({ ...verifyForm, klasifikasi: k, is_published: k !== 'DIKECUALIKAN' });
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {KLASIFIKASI_OPTIONS?.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>

            {verifyForm.workflow_status === 'DISETUJUI' && verifyForm.klasifikasi !== 'DIKECUALIKAN' && (
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifyForm.is_published}
                  onChange={(e) => setVerifyForm({ ...verifyForm, is_published: e.target.checked })}
                />
                <span>Langsung publikasikan ke Portal Publik Sekolah</span>
              </label>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">Catatan Verifikasi PPID</label>
              <textarea
                rows={2}
                value={verifyForm.catatan_verifikasi}
                onChange={(e) => setVerifyForm({ ...verifyForm, catatan_verifikasi: e.target.value })}
                placeholder="Catatan hasil uji konsekuensi atau alasan penolakan..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setVerifyingDoc(null)}>Batal</Button>
              <Button
                variant="primary"
                size="sm"
                disabled={verifyDocMutation.isPending}
                onClick={() => verifyDocMutation.mutate()}
              >
                {verifyDocMutation.isPending ? 'Memproses...' : 'Simpan Verifikasi'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
});

PpidManagementView.displayName = 'PpidManagementView';
