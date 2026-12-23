import React, { useState, useMemo, useEffect, Suspense, lazy } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Editor } from '@tinymce/tinymce-react';
import {
  Newspaper,
  Plus,
  Eye,
  Trash2,
  Edit3,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  FileEdit,
  Search,
  AlertTriangle,
  Globe,
  ShieldCheck,
  Building2,
  Share2,
  Upload,
  Loader2,
  X,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
const WebSekolahSocialAutoPostModal = lazy(() =>
  import('./WebSekolahSocialAutoPostModal').then((m) => ({ default: m.WebSekolahSocialAutoPostModal }))
);
import {
  publicPortalApi,
  type ArticleApprovalStatus,
  type ArticleDivisionSource,
  type PublicArticleDetail,
} from '@/api/public-portal.api';
import { useAuthStore } from '@/store/authStore';
import { cn, resolveProfilePhotoUrl, normalizeHtmlMediaUrls } from '@/lib/utils';

export const DIVISION_META: Record<
  ArticleDivisionSource,
  { label: string; defaultAuthor: string; badgeClass: string }
> = {
  HUMAS: {
    label: 'Humas & Publikasi',
    defaultAuthor: 'Humas Sekolah',
    badgeClass: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  },
  HUBIN: {
    label: 'Hubin & BKK',
    defaultAuthor: 'Tim Hubin & BKK',
    badgeClass: 'bg-cyan-100 text-cyan-700 border-cyan-200',
  },
  KURIKULUM: {
    label: 'Kurikulum',
    defaultAuthor: 'Bidang Kurikulum',
    badgeClass: 'bg-blue-100 text-blue-700 border-blue-200',
  },
  KESISWAAN: {
    label: 'Kesiswaan',
    defaultAuthor: 'Bidang Kesiswaan',
    badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  },
  SARPRAS: {
    label: 'Sarana & Prasarana',
    defaultAuthor: 'Bidang Sarpras',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  BPBK: {
    label: 'BP / BK',
    defaultAuthor: 'Tim Bimbingan Konseling',
    badgeClass: 'bg-violet-100 text-violet-700 border-violet-200',
  },
  KAPROG: {
    label: 'Program Keahlian',
    defaultAuthor: 'Ketua Program Keahlian',
    badgeClass: 'bg-teal-100 text-teal-700 border-teal-200',
  },
  EKSKUL: {
    label: 'Ekstrakurikuler & Jurnalistik',
    defaultAuthor: 'Pembina Ekstrakurikuler',
    badgeClass: 'bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200',
  },
  TU: {
    label: 'Tata Usaha',
    defaultAuthor: 'Tata Usaha Sekolah',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  KEPSEK: {
    label: 'Kepala Sekolah',
    defaultAuthor: 'Kepala Sekolah',
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-200',
  },
};

const STATUS_META: Record<
  ArticleApprovalStatus,
  { label: string; badgeClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  DRAFT: {
    label: 'Draft',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: FileEdit,
  },
  PENDING_REVIEW: {
    label: 'Menunggu ACC Humas',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    icon: Clock,
  },
  APPROVED: {
    label: 'Tayang di Web',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    icon: CheckCircle2,
  },
  REJECTED: {
    label: 'Perlu Revisi',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    icon: XCircle,
  },
};

export interface UniversalWebSekolahBeritaViewProps {
  /** Scope divisi terkunci (mis. 'HUBIN', 'KURIKULUM', dll.) atau 'ALL' untuk Moderator Humas/Admin */
  divisionScope?: ArticleDivisionSource | 'ALL';
  /** True untuk Humas / Admin / Kepala Sekolah yang berwenang ACC publikasi */
  isModerator?: boolean;
  /** Opsional nama jurusan/unit untuk memperkaya default penulis (mis. Kaprog) */
  unitLabel?: string;
  hideLayout?: boolean;
  isModal?: boolean;
  readOnly?: boolean;
  onClose?: () => void;
}

export const WebSekolahBeritaView: React.FC<UniversalWebSekolahBeritaViewProps> = React.memo(
  ({
    divisionScope = 'ALL',
    isModerator = false,
    unitLabel,
    hideLayout = false,
    isModal = false,
    readOnly = false,
  }) => {
    const queryClient = useQueryClient();
    const { user } = useAuthStore();
    const tenantSlug = (user as any)?.tenant_slug || (user as any)?.tenantSlug || 'smkn1pld';

    const [statusFilter, setStatusFilter] = useState<'ALL' | ArticleApprovalStatus>('ALL');
    const [divisionFilter, setDivisionFilter] = useState<'ALL' | ArticleDivisionSource>(
      divisionScope === 'ALL' ? 'ALL' : divisionScope
    );
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');

    useEffect(() => {
      const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
      return () => window.clearTimeout(t);
    }, [searchQuery]);

    // Editor Modal State
    const [modalOpen, setModalOpen] = useState(false);
    const [editingArticle, setEditingArticle] = useState<PublicArticleDetail | null>(null);
    const [title, setTitle] = useState('');
    const [category, setCategory] = useState('BERITA');
    const [sourceDivision, setSourceDivision] = useState<ArticleDivisionSource>(
      divisionScope === 'ALL' ? 'HUMAS' : divisionScope
    );
    const [cover, setCover] = useState('');
    const [excerpt, setExcerpt] = useState('');
    const [content, setContent] = useState('');
    const [author, setAuthor] = useState('');

    // Reject Modal State
    const [rejectTarget, setRejectTarget] = useState<PublicArticleDetail | null>(null);
    const [rejectNote, setRejectNote] = useState('');
    const [socialModalOpen, setSocialModalOpen] = useState(false);
    const [socialPublishDialog, setSocialPublishDialog] = useState<{
      article: PublicArticleDetail;
      phase: 'confirm_repost' | 'loading' | 'done';
      status?: 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'SKIPPED';
      fb_post_id?: string | null;
      fb_post_url?: string | null;
      ig_media_id?: string | null;
      ig_post_url?: string | null;
      logs?: string[];
      message?: string;
    } | null>(null);
    const [uploadingCover, setUploadingCover] = useState(false);

    const handleUploadCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        toast.error('File sampul harus berupa gambar (JPG, PNG, WebP)');
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        toast.error('Ukuran gambar maksimal 15 MB');
        return;
      }
      setUploadingCover(true);
      try {
        const uploadedUrl = await publicPortalApi.uploadArticleImage(file, file.name);
        setCover(uploadedUrl);
        toast.success('Foto sampul otomatis dikompres & diunggah ke Storage Server');
      } catch (err: any) {
        toast.error(err?.message || 'Gagal mengunggah foto sampul');
      } finally {
        setUploadingCover(false);
      }
    };

    const effectiveDivisionParam =
      divisionScope !== 'ALL' ? divisionScope : divisionFilter !== 'ALL' ? divisionFilter : undefined;

    const { data: res, isLoading } = useQuery({
      queryKey: [
        'web-sekolah-manage-articles',
        divisionScope,
        effectiveDivisionParam || 'ALL',
        statusFilter,
        debouncedSearch,
      ],
      queryFn: () =>
        publicPortalApi.getManageArticles({
          source_division: effectiveDivisionParam,
          approval_status: statusFilter !== 'ALL' ? statusFilter : undefined,
          search: debouncedSearch || undefined,
          limit: 50,
        }),
      staleTime: 60_000,
    });

    const articles: PublicArticleDetail[] = res?.data || [];
    const summary = res?.summary || { total: 0, draft: 0, pending_review: 0, approved: 0, rejected: 0 };
    const canApprove = Boolean(isModerator || res?.actor?.can_approve);
    const isDivisionLocked = divisionScope !== 'ALL';

    const defaultAuthorName = useMemo(() => {
      if (unitLabel) return unitLabel;
      if (divisionScope !== 'ALL' && DIVISION_META[divisionScope]) {
        return DIVISION_META[divisionScope].defaultAuthor;
      }
      return (user as any)?.full_name || 'Humas Sekolah';
    }, [divisionScope, unitLabel, user]);

    const invalidateAll = () => {
      queryClient.invalidateQueries({ queryKey: ['web-sekolah-manage-articles'] });
    };

    const saveMutation = useMutation({
      mutationFn: async (submitAction: 'DRAFT' | 'SUBMIT_REVIEW' | 'PUBLISH') => {
        const plainContent = content
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/gi, ' ')
          .replace(/&amp;/gi, '&')
          .replace(/&quot;/gi, '"')
          .replace(/&#39;/gi, "'")
          .replace(/\s+/g, ' ')
          .trim();
        if (!title.trim() || !plainContent) {
          throw new Error('Judul dan isi berita wajib diisi');
        }
        const payload = {
          title: title.trim(),
          category,
          source_division: isDivisionLocked ? divisionScope : sourceDivision,
          cover_image: cover.trim() || null,
          excerpt: excerpt.trim() || plainContent.substring(0, 160),
          content,
          author_name: author.trim() || defaultAuthorName,
          submit_action: submitAction,
        };
        if (editingArticle) {
          return publicPortalApi.updateArticle(editingArticle.id, payload);
        }
        return publicPortalApi.createArticle(payload);
      },
      onSuccess: (response) => {
        toast.success(response?.message || 'Berita berhasil disimpan');
        setModalOpen(false);
        invalidateAll();
      },
      onError: (err: any) => {
        toast.error(err?.message || 'Gagal menyimpan berita');
      },
    });

    const submitReviewMutation = useMutation({
      mutationFn: (id: string) => publicPortalApi.submitArticleForReview(id),
      onSuccess: (response) => {
        toast.success(response?.message || 'Draft berhasil diajukan ke Humas');
        invalidateAll();
      },
      onError: (err: any) => toast.error(err?.message || 'Gagal mengajukan berita'),
    });

    const reviewMutation = useMutation({
      mutationFn: ({
        id,
        action,
        rejection_note,
      }: {
        id: string;
        action: 'APPROVE' | 'REJECT';
        rejection_note?: string;
      }) => publicPortalApi.reviewArticle(id, { action, rejection_note }),
      onSuccess: (response) => {
        toast.success(response?.message || 'Status publikasi diperbarui');
        setRejectTarget(null);
        setRejectNote('');
        invalidateAll();
      },
      onError: (err: any) => toast.error(err?.message || 'Gagal memproses persetujuan'),
    });

    const deleteMutation = useMutation({
      mutationFn: (id: string) => publicPortalApi.deleteArticle(id),
      onSuccess: () => {
        toast.success('Berita telah dihapus');
        invalidateAll();
      },
      onError: (err: any) => toast.error(err?.message || 'Gagal menghapus berita'),
    });

    const socialPostMutation = useMutation({
      mutationFn: (id: string) => publicPortalApi.postArticleToSocial(id),
      onSuccess: (response) => {
        const resData = (response as any)?.data || {};
        const status = resData.status || (response?.success ? 'SUCCESS' : 'FAILED');
        const logs: string[] = Array.isArray(resData.logs) ? resData.logs : [];
        const msg =
          response?.message ||
          resData.message ||
          (response?.success ? 'Berhasil dibagikan ke Facebook & Instagram' : 'Gagal membagikan ke media sosial');

        setSocialPublishDialog((prev) =>
          prev
            ? {
                ...prev,
                phase: 'done',
                status,
                fb_post_id: resData.fb_post_id ?? null,
                fb_post_url: resData.fb_post_url ?? (resData.fb_post_id ? `https://www.facebook.com/${resData.fb_post_id}` : null),
                ig_media_id: resData.ig_media_id ?? null,
                ig_post_url: resData.ig_post_url ?? null,
                logs,
                message: msg,
              }
            : null
        );

        if (status === 'SUCCESS') {
          toast.success(msg);
        } else if (status === 'PARTIAL') {
          toast(msg, { icon: '⚠️' });
        } else {
          toast.error(msg);
        }
        invalidateAll();
      },
      onError: (err: any) => {
        const errMsg = err?.response?.data?.message || err?.message || 'Gagal memposting ke Facebook/Instagram';
        setSocialPublishDialog((prev) =>
          prev
            ? {
                ...prev,
                phase: 'done',
                status: 'FAILED',
                logs: [errMsg],
                message: errMsg,
              }
            : null
        );
        toast.error(errMsg);
      },
    });

    const handleTriggerSocialPost = (art: PublicArticleDetail) => {
      if (socialPostMutation.isPending) return;
      if (art.social_post_status === 'SUCCESS' || art.fb_post_id || art.ig_media_id) {
        setSocialPublishDialog({ article: art, phase: 'confirm_repost' });
        return;
      }
      setSocialPublishDialog({ article: art, phase: 'loading' });
      socialPostMutation.mutate(art.id);
    };

    const handleConfirmSocialRepost = () => {
      if (!socialPublishDialog || socialPostMutation.isPending) return;
      const targetId = socialPublishDialog.article.id;
      setSocialPublishDialog((prev) => (prev ? { ...prev, phase: 'loading' } : null));
      socialPostMutation.mutate(targetId);
    };

    const handleOpenCreate = () => {
      setEditingArticle(null);
      setTitle('');
      setCategory('BERITA');
      setSourceDivision(divisionScope === 'ALL' ? 'HUMAS' : divisionScope);
      setCover('');
      setExcerpt('');
      setContent('');
      setAuthor(defaultAuthorName);
      setModalOpen(true);
    };

    const handleOpenEdit = (art: PublicArticleDetail) => {
      setEditingArticle(art);
      setTitle(art.title || '');
      setCategory(art.category || 'BERITA');
      setSourceDivision(
        ((art.source_division || (divisionScope === 'ALL' ? 'HUMAS' : divisionScope)) as ArticleDivisionSource)
      );
      setCover(art.cover_image || '');
      setExcerpt(art.excerpt || '');
      setContent(normalizeHtmlMediaUrls(art.content || ''));
      setAuthor(art.author_name || defaultAuthorName);
      setModalOpen(true);
    };

    const divisionTitle =
      divisionScope !== 'ALL'
        ? `Pengelola Berita Web Sekolah — ${DIVISION_META[divisionScope]?.label || divisionScope}`
        : 'Pusat Moderasi & Pengelola Berita Web Sekolah';

    return (
      <div className={cn('space-y-4', isModal && 'p-2 sm:p-4', !hideLayout && 'p-1')}>
        {/* Header & Info Alur */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
                  <Newspaper className="w-4 h-4" />
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{divisionTitle}</h3>
                {canApprove && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    <ShieldCheck className="w-3 h-3" />
                    Moderator Humas (ACC)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {canApprove
                  ? 'Kelola dan tinjau (ACC / Revisi) kiriman berita dari seluruh divisi sebelum tayang di website publik sekolah.'
                  : 'Tulis berita kegiatan divisi Anda sebagai Draft lalu ajukan ke Humas untuk disetujui (ACC) & ditayangkan ke website sekolah.'}
              </p>
            </div>

            {!readOnly && (
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {canApprove && (
                  <button
                    type="button"
                    onClick={() => setSocialModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Auto-Post FB/IG</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tulis Berita Baru</span>
                </button>
              </div>
            )}
          </div>

          {/* Ringkasan Status / Filter Chips */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {(
              [
                { id: 'ALL', label: 'Semua', count: summary.total, active: 'bg-slate-900 text-white border-slate-900' },
                { id: 'PENDING_REVIEW', label: 'Menunggu ACC', count: summary.pending_review, active: 'bg-amber-500 text-white border-amber-500' },
                { id: 'DRAFT', label: 'Draft', count: summary.draft, active: 'bg-slate-600 text-white border-slate-600' },
                { id: 'APPROVED', label: 'Tayang', count: summary.approved, active: 'bg-emerald-600 text-white border-emerald-600' },
                { id: 'REJECTED', label: 'Revisi', count: summary.rejected, active: 'bg-rose-600 text-white border-rose-600' },
              ] as const
            ).map((chip) => {
              const isSelected = statusFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setStatusFilter(chip.id)}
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
          </div>

          {/* Search & Filter Divisi */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul berita, ringkasan, atau penulis..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            {!isDivisionLocked && (
              <div className="flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                <select
                  value={divisionFilter}
                  onChange={(e) => setDivisionFilter(e.target.value as 'ALL' | ArticleDivisionSource)}
                  className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white"
                >
                  <option value="ALL">Semua Sumber Divisi</option>
                  {(Object.keys(DIVISION_META) as ArticleDivisionSource[]).map((key) => (
                    <option key={key} value={key}>
                      {DIVISION_META[key].label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Daftar Artikel */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading && (
              <div className="py-10 text-center text-xs text-slate-400">Memuat daftar berita...</div>
            )}

            {!isLoading &&
              articles.map((art) => {
                const statusKey: ArticleApprovalStatus = art.approval_status || (art.is_published ? 'APPROVED' : 'DRAFT');
                const stMeta = STATUS_META[statusKey] || STATUS_META.DRAFT;
                const StatusIcon = stMeta.icon;
                const divKey = (art.source_division || 'HUMAS') as ArticleDivisionSource;
                const divMeta = DIVISION_META[divKey] || DIVISION_META.HUMAS;

                return (
                  <div
                    key={art.id}
                    className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      {art.cover_image ? (
                        <img
                          src={resolveProfilePhotoUrl(art.cover_image)}
                          alt={art.title}
                          className="w-20 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-14 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                          <Newspaper className="w-6 h-6" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border',
                              stMeta.badgeClass
                            )}
                          >
                            <StatusIcon className="w-3 h-3" />
                            {stMeta.label}
                          </span>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                              divMeta.badgeClass
                            )}
                          >
                            {divMeta.label}
                          </span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {art.category}
                          </span>
                          {art.fb_post_id && (() => {
                            const fbLogMatch = (art.social_post_log || '').match(/\[FB_URL:(https?:\/\/[^\]]+)\]/i);
                            const fbHref = fbLogMatch?.[1] || `https://www.facebook.com/${art.fb_post_id}`;
                            return (
                              <a
                                href={fbHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Buka postingan di Facebook (ID: ${art.fb_post_id})`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 hover:bg-blue-200 text-blue-800 border border-blue-200 transition"
                              >
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                <span>FB Terposting</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            );
                          })()}
                          {art.ig_media_id && (() => {
                            const igLogMatch = (art.social_post_log || '').match(/\[IG_URL:(https?:\/\/[^\]]+)\]/i);
                            const igHref = igLogMatch?.[1] || null;
                            return igHref ? (
                              <a
                                href={igHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Buka postingan di Instagram (Media ID: ${art.ig_media_id})`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-fuchsia-100 hover:bg-fuchsia-200 text-fuchsia-800 border border-fuchsia-200 transition"
                              >
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                <span>IG Terposting</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            ) : (
                              <span
                                title={`Instagram Media ID: ${art.ig_media_id}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200"
                              >
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                IG Terposting
                              </span>
                            );
                          })()}
                          {art.social_post_status === 'SUCCESS' && !art.fb_post_id && !art.ig_media_id && (
                            <span
                              title={art.social_post_log || 'Terkirim ke FB & IG'}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200"
                            >
                              <Share2 className="w-2.5 h-2.5" />
                              FB/IG Terposting
                            </span>
                          )}
                          {(art.social_post_status === 'PARTIAL' || art.social_post_status === 'FAILED') && (
                            <span
                              title={art.social_post_log || 'Perlu kirim ulang'}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200"
                            >
                              <Share2 className="w-2.5 h-2.5" />
                              {art.social_post_status === 'PARTIAL' ? 'Sosmed Parsial' : 'Sosmed Gagal'}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-400">
                            {art.author_name} • {new Date(art.updated_at || art.published_at).toLocaleDateString('id-ID')}
                          </span>
                        </div>

                        <h4 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                          {art.title}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                          {(art.excerpt || 'Tanpa ringkasan')
                            .replace(/&nbsp;/gi, ' ')
                            .replace(/&amp;/gi, '&')
                            .replace(/&quot;/gi, '"')
                            .replace(/&#39;/gi, "'")}
                        </p>

                        {statusKey === 'REJECTED' && art.rejection_note && (
                          <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-[11px] text-rose-700 dark:text-rose-300 flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              <strong>Catatan Humas:</strong> {art.rejection_note}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {/* Tombol ACC & Tolak khusus Moderator Humas */}
                      {!readOnly && canApprove && (statusKey === 'PENDING_REVIEW' || statusKey === 'DRAFT') && (
                        <>
                          <button
                            type="button"
                            disabled={reviewMutation.isPending}
                            onClick={() => reviewMutation.mutate({ id: art.id, action: 'APPROVE' })}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            ACC &amp; Tayangkan
                          </button>
                          {statusKey === 'PENDING_REVIEW' && (
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(art);
                                setRejectNote('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Revisi
                            </button>
                          )}
                        </>
                      )}

                      {/* Tombol Ajukan ACC untuk Divisi pada Draft / Rejected */}
                      {!readOnly && !canApprove && (statusKey === 'DRAFT' || statusKey === 'REJECTED') && (
                        <button
                          type="button"
                          disabled={submitReviewMutation.isPending}
                          onClick={() => submitReviewMutation.mutate(art.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Ajukan ke Humas
                        </button>
                      )}

                      {statusKey === 'APPROVED' && (
                        <>
                          {!readOnly && canApprove && (
                            <button
                              type="button"
                              disabled={socialPostMutation.isPending}
                              onClick={() => handleTriggerSocialPost(art)}
                              title="Bagikan / Posting ke Facebook Page & Instagram Business"
                              className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 disabled:opacity-50 disabled:cursor-not-allowed text-sky-700 border border-sky-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                            >
                              {socialPostMutation.isPending && socialPublishDialog?.article.id === art.id ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  Memposting...
                                </>
                              ) : (
                                <>
                                  <Share2 className="w-3.5 h-3.5" />
                                  {art.social_post_status === 'SUCCESS' || art.fb_post_id || art.ig_media_id
                                    ? 'Post Ulang FB/IG'
                                    : 'Post FB/IG'}
                                </>
                              )}
                            </button>
                          )}
                          <a
                            href={`/portal/${tenantSlug}/berita/${art.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Lihat di Website Sekolah"
                            className="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </a>
                        </>
                      )}

                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(art)}
                            title="Edit Berita"
                            className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Hapus berita "${art.title}" secara permanen?`)) {
                                deleteMutation.mutate(art.id);
                              }
                            }}
                            title="Hapus Berita"
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

            {!isLoading && articles.length === 0 && (
              <div className="py-12 text-center text-slate-400 space-y-2">
                <Newspaper className="w-8 h-8 mx-auto opacity-50" />
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Belum Ada Berita pada Filter Ini
                </p>
                <p className="text-[11px] text-slate-400">
                  Klik &quot;Tulis Berita Baru&quot; untuk membuat draft berita divisi Anda.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Modal Editor Berita */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-3 bg-slate-950/75 backdrop-blur-sm">
            <div className="relative w-full h-full max-w-none bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
              {/* Top Action Bar */}
              <div className="bg-slate-900 text-white px-5 py-3 flex items-center justify-between gap-3 shrink-0 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Newspaper className="w-4 h-4 text-blue-400 shrink-0" />
                  <h3 className="text-sm font-bold truncate">
                    {editingArticle ? 'Edit Berita Web Sekolah' : 'Tulis Berita Baru'}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-blue-200">
                    Sumber: {DIVISION_META[isDivisionLocked ? divisionScope : sourceDivision]?.label}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={saveMutation.isPending}
                    onClick={() => saveMutation.mutate('DRAFT')}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Simpan Draft
                  </button>
                  {canApprove ? (
                    <button
                      type="button"
                      disabled={saveMutation.isPending}
                      onClick={() => saveMutation.mutate('PUBLISH')}
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer shadow-sm flex items-center gap-1.5"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      Terbitkan Langsung
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saveMutation.isPending}
                      onClick={() => saveMutation.mutate('SUBMIT_REVIEW')}
                      className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer shadow-sm flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Ajukan ke Humas (ACC)
                    </button>
                  )}
                </div>
              </div>

              {/* Editor Body */}
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
                <div className="lg:col-span-9 flex flex-col min-h-0 p-4 gap-3 overflow-y-auto bg-white dark:bg-slate-900">
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ketik judul berita / pengumuman di sini..."
                    className="w-full px-4 py-2.5 text-lg font-bold text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <div className="flex-1 min-h-[460px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                    <Editor
                      tinymceScriptSrc="https://cdnjs.cloudflare.com/ajax/libs/tinymce/6.8.2/tinymce.min.js"
                      value={content}
                      onEditorChange={(val) => setContent(val)}
                      init={{
                        height: 460,
                        min_height: 460,
                        menubar: false,
                        promotion: false,
                        branding: false,
                        resize: true,
                        plugins: ['advlist', 'autolink', 'lists', 'link', 'image', 'table', 'wordcount', 'code', 'preview'],
                        toolbar:
                          'undo redo | blocks | bold italic underline | alignleft aligncenter alignright alignjustify | bullist numlist | link image table | removeformat',
                        automatic_uploads: true,
                        relative_urls: false,
                        remove_script_host: false,
                        convert_urls: false,
                        file_picker_types: 'image',
                        images_upload_handler: async (blobInfo: any) => {
                          const blob = blobInfo.blob();
                          const filename = blobInfo.filename?.() || `berita-${Date.now()}.jpg`;
                          return publicPortalApi.uploadArticleImage(blob, filename);
                        },
                        content_style:
                          'body { font-family: "Plus Jakarta Sans", Inter, sans-serif; font-size: 14px; line-height: 1.65; padding: 14px; color: #0f172a; }',
                      }}
                    />
                  </div>
                </div>

                {/* Right Metadata Sidebar */}
                <div className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 p-4 bg-slate-50/70 dark:bg-slate-950/40 overflow-y-auto space-y-4">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Kategori Berita
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="BERITA">Berita Sekolah</option>
                      <option value="PENGUMUMAN">Pengumuman</option>
                      <option value="AGENDA">Agenda Kegiatan</option>
                      <option value="PRESTASI">Prestasi</option>
                      <option value="ARTIKEL">Artikel &amp; Opini</option>
                    </select>
                  </div>

                  {!isDivisionLocked && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Sumber Divisi
                      </label>
                      <select
                        value={sourceDivision}
                        onChange={(e) => setSourceDivision(e.target.value as ArticleDivisionSource)}
                        className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        {(Object.keys(DIVISION_META) as ArticleDivisionSource[]).map((key) => (
                          <option key={key} value={key}>
                            {DIVISION_META[key].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Nama Penulis / Kontributor
                    </label>
                    <input
                      type="text"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder={defaultAuthorName}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Foto Sampul (Storage / URL)
                      </label>
                      <label
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold cursor-pointer transition',
                          uploadingCover && 'opacity-60 pointer-events-none'
                        )}
                      >
                        <Upload className="w-3 h-3" />
                        <span>{uploadingCover ? 'Mengunggah...' : 'Upload Foto'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleUploadCoverFile}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <input
                      type="text"
                      value={cover}
                      onChange={(e) => setCover(e.target.value)}
                      placeholder="Upload langsung atau tempel URL https://..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    {cover.trim() && (
                      <img
                        src={resolveProfilePhotoUrl(cover)}
                        alt="Pratinjau sampul"
                        className="mt-2 w-full h-28 object-cover rounded-xl border border-slate-200"
                      />
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Ringkasan Singkat (Excerpt)
                    </label>
                    <textarea
                      rows={3}
                      value={excerpt}
                      onChange={(e) => setExcerpt(e.target.value)}
                      placeholder="Otomatis diambil dari paragraf awal jika dikosongkan..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>

                  {!canApprove && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-[11px] text-amber-800 dark:text-amber-300 space-y-1">
                      <p className="font-bold">Alur Publikasi Berita</p>
                      <p>
                        Berita dari divisi Anda akan disimpan sebagai <strong>Draft</strong> atau dikirim ke{' '}
                        <strong>Humas</strong> untuk di-ACC sebelum tampil di website resmi sekolah.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modal Catatan Revisi (Humas) */}
        {rejectTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Kembalikan Berita untuk Revisi
                </h4>
                <p className="text-xs text-slate-500 line-clamp-2">{rejectTarget.title}</p>
              </div>
              <textarea
                rows={3}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Tuliskan catatan revisi untuk divisi pengirim (mis. lengkapi foto kegiatan atau perbaiki tanggal)..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <div className="flex items-center justify-end gap-2">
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
        {/* Modal Progres & Hasil Posting Facebook / Instagram (Foreground — Anti Klik Ganda) */}
        {socialPublishDialog && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-sky-400" />
                  <h3 className="text-sm font-bold">Publikasi ke Facebook &amp; Instagram</h3>
                </div>
                {socialPublishDialog.phase !== 'loading' && (
                  <button
                    type="button"
                    onClick={() => setSocialPublishDialog(null)}
                    className="p-1 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="p-5 space-y-4">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Berita Dipilih</div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 mt-0.5">
                    {socialPublishDialog.article.title}
                  </div>
                </div>

                {socialPublishDialog.phase === 'confirm_repost' && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">Berita ini sudah pernah diposting ke Media Sosial.</p>
                        <p className="text-[11px] mt-0.5">
                          Posting ulang akan membuat postingan baru lagi di Facebook Page / Instagram sekolah. Yakin ingin melanjutkan?
                        </p>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setSocialPublishDialog(null)}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmSocialRepost}
                        className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Ya, Posting Ulang
                      </button>
                    </div>
                  </div>
                )}

                {socialPublishDialog.phase === 'loading' && (
                  <div className="py-5 text-center space-y-3">
                    <Loader2 className="w-10 h-10 text-sky-600 animate-spin mx-auto" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        Sedang Mengirim ke Facebook &amp; Instagram...
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Mohon tunggu 3–8 detik hingga Meta Graph API selesai memproses foto &amp; caption. Jangan tutup jendela ini.
                      </p>
                    </div>
                  </div>
                )}

                {socialPublishDialog.phase === 'done' && (
                  <div className="space-y-3.5">
                    <div
                      className={cn(
                        'p-3.5 rounded-xl border flex items-start gap-2.5 text-xs',
                        socialPublishDialog.status === 'SUCCESS'
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                          : socialPublishDialog.status === 'PARTIAL'
                            ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                            : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                      )}
                    >
                      {socialPublishDialog.status === 'SUCCESS' ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : socialPublishDialog.status === 'PARTIAL' ? (
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-1 min-w-0">
                        <p className="font-bold">
                          {socialPublishDialog.status === 'SUCCESS'
                            ? 'Berhasil Terposting ke Media Sosial!'
                            : socialPublishDialog.status === 'PARTIAL'
                              ? 'Sebagian Platform Berhasil Terposting'
                              : 'Gagal Memposting ke Media Sosial'}
                        </p>
                        {socialPublishDialog.logs && socialPublishDialog.logs.length > 0 ? (
                          <ul className="space-y-1 text-[11px] pt-1">
                            {socialPublishDialog.logs.map((line, i) => (
                              <li key={i} className="leading-snug">
                                • {line.replace(/\s*\[(FB_URL|IG_URL):[^\]]+\]/gi, '')}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-[11px]">{socialPublishDialog.message}</p>
                        )}
                      </div>
                    </div>

                    {(socialPublishDialog.fb_post_url || socialPublishDialog.ig_post_url) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {socialPublishDialog.fb_post_url && (
                          <a
                            href={socialPublishDialog.fb_post_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-w-[140px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition"
                          >
                            <span>Lihat di Facebook</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {socialPublishDialog.ig_post_url && (
                          <a
                            href={socialPublishDialog.ig_post_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-w-[140px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:opacity-95 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition"
                          >
                            <span>Lihat di Instagram</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setSocialPublishDialog(null)}
                        className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white text-xs font-bold cursor-pointer"
                      >
                        Selesai &amp; Tutup
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        {/* Modal Pengaturan Auto-Post FB/IG (Lazy Chunk) */}
        {socialModalOpen && (
          <Suspense fallback={null}>
            <WebSekolahSocialAutoPostModal
              isOpen={socialModalOpen}
              onClose={() => setSocialModalOpen(false)}
            />
          </Suspense>
        )}
      </div>
    );
  }
);

WebSekolahBeritaView.displayName = 'WebSekolahBeritaView';
