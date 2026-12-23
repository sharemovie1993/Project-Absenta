import React, { useEffect, useState, useRef } from 'react';
import {
  Newspaper,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  ArrowRight,
  Calendar,
  User,
  X,
  ExternalLink,
  Loader2,
  Eye,
} from 'lucide-react';
import {
  publicPortalApi,
  type PublicArticleDetail,
  type PublicArticleSummary,
} from '../../../api/public-portal.api';
import { resolveProfilePhotoUrl, normalizeHtmlMediaUrls } from '../../../lib/utils';

interface PublicPortalNewsSliderProps {
  articles: PublicArticleSummary[];
  tenantSlug: string;
  schoolName: string;
  onSelectArticle: (slug: string) => void;
  onViewAllClick: () => void;
}

const DIVISION_LABELS: Record<string, string> = {
  HUMAS: 'Humas',
  HUBIN: 'Hubin & BKK',
  KURIKULUM: 'Kurikulum',
  KESISWAAN: 'Kesiswaan',
  SARPRAS: 'Sarpras',
  BPBK: 'BP / BK',
  KAPROG: 'Program Keahlian',
  EKSKUL: 'Ekskul & Jurnalistik',
  TU: 'Tata Usaha',
  KEPSEK: 'Kepala Sekolah',
};

function sanitizeArticleHtml(html: string): string {
  return (html || '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

export const PublicPortalNewsSlider: React.FC<PublicPortalNewsSliderProps> = ({
  articles,
  tenantSlug,
  schoolName,
  onSelectArticle,
  onViewAllClick,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);
  const [expandedDetail, setExpandedDetail] = useState<PublicArticleDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const items = articles || [];
  const total = items.length;

  // Auto-slide ke kiri setiap 4.5 detik (berhenti otomatis saat hover atau saat diperluas)
  useEffect(() => {
    if (total <= 1 || isPaused || expandedSlug) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [total, isPaused, expandedSlug]);

  // Sinkronkan scroll horizontal kartu saat activeIndex berubah
  useEffect(() => {
    const el = trackRef.current;
    if (!el || total === 0) return;
    const card = el.children[activeIndex] as HTMLElement | undefined;
    if (card) {
      el.scrollTo({
        left: card.offsetLeft,
        behavior: 'smooth',
      });
    }
  }, [activeIndex, total]);

  const handleOpenExpand = async (art: PublicArticleSummary) => {
    setExpandedSlug(art.slug);
    setExpandedDetail(null);
    setLoadingDetail(true);
    try {
      const res = await publicPortalApi.getArticleDetail(tenantSlug, art.slug);
      if (res?.success && res.data) {
        setExpandedDetail(res.data);
      } else {
        setExpandedDetail({ ...art, content: art.excerpt || '' });
      }
    } catch {
      setExpandedDetail({ ...art, content: art.excerpt || '' });
    } finally {
      setLoadingDetail(false);
    }
  };

  if (total === 0) return null;

  const handlePrev = () => setActiveIndex((prev) => (prev - 1 + total) % total);
  const handleNext = () => setActiveIndex((prev) => (prev + 1) % total);

  return (
    <section
      id="berita-unggulan"
      className="py-10 sm:py-12 bg-gradient-to-b from-white via-slate-50/70 to-slate-50 border-b border-slate-200/80"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-100 text-blue-700 text-[11px] font-bold">
              <Newspaper className="w-3.5 h-3.5" />
              <span>Kabar &amp; Warta Terbaru</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Sorotan Berita {schoolName}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {total > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Berita sebelumnya"
                  className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition cursor-pointer shadow-xs"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Berita berikutnya"
                  className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition cursor-pointer shadow-xs"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onViewAllClick}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <span>Semua Warta</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Horizontal Auto-Slide News Cards */}
        <div
          ref={trackRef}
          className="flex gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((art, idx) => {
            const coverSrc = art.cover_image ? resolveProfilePhotoUrl(art.cover_image) : null;
            const divLabel =
              (art.source_division && DIVISION_LABELS[art.source_division]) || art.source_division || 'Humas';
            const isCurrent = idx === activeIndex;

            return (
              <article
                key={art.id}
                onClick={() => handleOpenExpand(art)}
                className={`snap-start shrink-0 w-[86vw] sm:w-[360px] lg:w-[390px] bg-white rounded-2xl border overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 cursor-pointer flex flex-col group ${
                  isCurrent ? 'border-blue-300 ring-2 ring-blue-500/15' : 'border-slate-200/90'
                }`}
              >
                {/* Cover Image */}
                <div className="relative h-44 bg-slate-100 overflow-hidden">
                  {coverSrc ? (
                    <img
                      src={coverSrc}
                      alt={art.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-slate-800 via-blue-900 to-indigo-900 flex items-center justify-center text-white/30">
                      <Newspaper className="w-12 h-12" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white shadow-xs">
                      {art.category}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/90 text-slate-800 backdrop-blur-xs shadow-xs">
                      {divLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenExpand(art);
                    }}
                    title="Perluas & Baca Cepat"
                    className="absolute top-3 right-3 p-1.5 rounded-lg bg-slate-950/60 hover:bg-blue-600 text-white backdrop-blur-xs transition cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-white/90">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {new Date(art.published_at).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="w-3 h-3" />
                      {art.views_count || 0}
                    </span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-blue-600 transition-colors line-clamp-2 leading-snug">
                      {art.title}
                    </h3>
                    <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                      {art.excerpt || 'Klik kartu untuk memperluas dan membaca berita selengkapnya.'}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1 text-slate-500 font-medium truncate max-w-[60%]">
                      <User className="w-3 h-3 shrink-0" />
                      <span className="truncate">{art.author_name}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-blue-600 group-hover:translate-x-0.5 transition-transform">
                      Perluas <Maximize2 className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Slide Indicator Dots */}
        {total > 1 && (
          <div className="flex items-center justify-center gap-1.5 pt-1">
            {items.map((art, idx) => (
              <button
                key={art.id}
                type="button"
                aria-label={`Slide ${idx + 1}`}
                onClick={() => setActiveIndex(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === activeIndex ? 'w-7 bg-blue-600' : 'w-2 bg-slate-300 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Quick-Expand Modal Berita */}
      {expandedSlug && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 backdrop-blur-sm animate-in fade-in"
          onClick={() => setExpandedSlug(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Top Bar */}
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Newspaper className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="text-xs font-bold truncate">
                  {expandedDetail?.title || 'Memuat Berita...'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const slug = expandedSlug;
                    setExpandedSlug(null);
                    onSelectArticle(slug);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>Halaman Penuh</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedSlug(null)}
                  className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
              {loadingDetail ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400">
                  <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
                  <span className="text-xs">Memuat naskah lengkap...</span>
                </div>
              ) : expandedDetail ? (
                <>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="px-2.5 py-0.5 rounded-full font-bold bg-blue-100 text-blue-700">
                        {expandedDetail.category}
                      </span>
                      {expandedDetail.source_division && (
                        <span className="px-2.5 py-0.5 rounded-full font-bold bg-slate-100 text-slate-700">
                          {DIVISION_LABELS[expandedDetail.source_division] || expandedDetail.source_division}
                        </span>
                      )}
                      <span className="text-slate-400">
                        {expandedDetail.author_name} •{' '}
                        {new Date(expandedDetail.published_at).toLocaleDateString('id-ID', {
                          dateStyle: 'long',
                        })}
                      </span>
                    </div>
                    <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">
                      {expandedDetail.title}
                    </h3>
                  </div>

                  {expandedDetail.cover_image && (
                    <img
                      src={resolveProfilePhotoUrl(expandedDetail.cover_image)}
                      alt={expandedDetail.title}
                      className="w-full max-h-[360px] object-cover rounded-2xl border border-slate-200"
                    />
                  )}

                  <div
                    className="prose prose-sm sm:prose-base max-w-none text-slate-700 leading-relaxed [&_img]:rounded-xl [&_img]:my-4 [&_img]:max-w-full [&_img]:h-auto"
                    dangerouslySetInnerHTML={{
                      __html: normalizeHtmlMediaUrls(
                        sanitizeArticleHtml(expandedDetail.content || expandedDetail.excerpt || '')
                      ),
                    }}
                  />
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
