import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  MessageSquareHeart,
  Search,
  Send,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  saranApi,
  type SaranKotakPublic,
  type SaranPublishedItem,
  type SaranTrackResult,
} from '@/api/saran.api';
import { DynamicSaranForm } from '@/components/saran/DynamicSaranForm';
import { resolveProfilePhotoUrl } from '@/lib/utils';

type PublicTab = 'kirim' | 'lacak' | 'tayang';

export const PublicKotakSaranPage: React.FC = () => {
  const { tenantSlug, boxSlug } = useParams<{ tenantSlug?: string; boxSlug?: string }>();
  const [tab, setTab] = useState<PublicTab>('kirim');
  const [kotaks, setKotaks] = useState<SaranKotakPublic[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>(boxSlug || '');
  const [loading, setLoading] = useState(true);
  const [lockedNotFound, setLockedNotFound] = useState(false);

  const [trackCode, setTrackCode] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackResult, setTrackResult] = useState<SaranTrackResult | null>(null);

  const [published, setPublished] = useState<SaranPublishedItem[]>([]);
  const [loadingPublished, setLoadingPublished] = useState(false);
  const [branding, setBranding] = useState<{ name: string; logo_url: string | null; alamat: string | null } | null>(null);

  useEffect(() => {
    saranApi
      .publicGetBranding(tenantSlug)
      .then(setBranding)
      .catch(() => setBranding(null));
  }, [tenantSlug]);

  useEffect(() => {
    setLoading(true);
    setLockedNotFound(false);
    saranApi
      .publicListKotak(tenantSlug)
      .then((list) => {
        if (boxSlug) {
          // Isolasi: tautan kotak spesifik HANYA membuka kotak tersebut (tanpa fallback ke kotak umum)
          const matched = list.filter((k) => k.slug === boxSlug);
          setKotaks(matched);
          setSelectedSlug(boxSlug);
          setLockedNotFound(matched.length === 0);
          return;
        }
        setKotaks(list);
        if (list.length > 0) setSelectedSlug(list[0].slug);
      })
      .catch(() => setKotaks([]))
      .finally(() => setLoading(false));
  }, [tenantSlug, boxSlug]);

  useEffect(() => {
    if (tab !== 'tayang') return;
    setLoadingPublished(true);
    saranApi
      .publicListPublished(tenantSlug)
      .then(setPublished)
      .catch(() => setPublished([]))
      .finally(() => setLoadingPublished(false));
  }, [tab, tenantSlug]);

  const activeKotak = kotaks.find((k) => k.slug === selectedSlug) || kotaks[0];

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackCode.trim()) return;
    setTracking(true);
    setTrackResult(null);
    try {
      const res = await saranApi.publicTrackKode(trackCode.trim(), tenantSlug);
      setTrackResult(res);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Nomor tiket tidak ditemukan.';
      toast.error(msg);
    } finally {
      setTracking(false);
    }
  };

  const backPortalPath = tenantSlug ? `/portal/${encodeURIComponent(tenantSlug)}` : '/portal';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 text-white">
        <div className="max-w-5xl mx-auto px-4 py-6 space-y-4">
          <Link
            to={backPortalPath}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-200 hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Portal Sekolah
          </Link>

          <div className="flex items-center gap-3.5">
            {branding?.logo_url ? (
              <img
                src={resolveProfilePhotoUrl(branding.logo_url)}
                alt={branding.name || 'Logo Sekolah'}
                className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-white p-1.5 object-contain shadow-md border border-white/30 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
                <MessageSquareHeart className="w-6 h-6 text-indigo-200" />
              </div>
            )}
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 block truncate">
                {branding?.name ? `${branding.name} • Layanan Aspirasi Publik` : 'Layanan Aspirasi Publik & PKKS'}
              </span>
              <h1 className="text-xl sm:text-2xl font-extrabold truncate">Kotak Saran Digital Sekolah</h1>
              <p className="text-xs text-indigo-100/80">
                {branding?.alamat
                  ? `${branding.alamat} — Sampaikan masukan, apresiasi, atau saran perbaikan layanan.`
                  : 'Sampaikan masukan, apresiasi, atau saran perbaikan layanan secara terbuka maupun anonim.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setTab('kirim')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                tab === 'kirim' ? 'bg-white text-indigo-950' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Send className="w-3.5 h-3.5" /> Kirim Saran
            </button>
            <button
              type="button"
              onClick={() => setTab('lacak')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                tab === 'lacak' ? 'bg-white text-indigo-950' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Search className="w-3.5 h-3.5" /> Lacak Tiket
            </button>
            <button
              type="button"
              onClick={() => setTab('tayang')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                tab === 'tayang' ? 'bg-white text-indigo-950' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Globe className="w-3.5 h-3.5" /> Tindak Lanjut Publik
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6">
        {tab === 'kirim' && (
          <>
            {loading ? (
              <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-indigo-600" /> Memuat kotak saran...
              </div>
            ) : lockedNotFound ? (
              <div className="p-8 rounded-2xl bg-white border border-amber-200 text-center space-y-3">
                <p className="text-sm font-bold text-slate-900">Kotak saran ini tidak tersedia untuk umum</p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Kotak saran ini khusus warga sekolah (siswa, guru, tendik, orang tua, atau alumni), sedang
                  ditutup, atau tautannya sudah tidak berlaku. Silakan masuk dengan akun Absenta Anda.
                </p>
                <Link
                  to={`/kotak-saran?kotak=${encodeURIComponent(boxSlug || '')}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                >
                  Masuk untuk membuka kotak ini
                </Link>
              </div>
            ) : kotaks.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center text-xs text-slate-500">
                Saat ini belum ada kotak saran publik yang dibuka.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {kotaks.length > 1 && (
                  <div className="lg:col-span-4 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Pilih Kotak Saran
                    </div>
                    {kotaks?.map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => setSelectedSlug(k.slug)}
                        className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                          k.slug === activeKotak?.slug
                            ? 'border-indigo-500 bg-indigo-50 shadow-xs'
                            : 'border-slate-200 bg-white hover:border-indigo-300'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900">{k.nama}</div>
                        {k.deskripsi && <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{k.deskripsi}</p>}
                      </button>
                    ))}
                  </div>
                )}

                <div className={kotaks.length > 1 ? 'lg:col-span-8' : 'lg:col-span-12'}>
                  {activeKotak && (
                    <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4">
                      <div className="border-b border-slate-100 pb-3">
                        <h2 className="text-base font-extrabold text-slate-900">{activeKotak.nama}</h2>
                        {activeKotak.deskripsi && (
                          <p className="text-xs text-slate-500 mt-0.5">{activeKotak.deskripsi}</p>
                        )}
                      </div>
                      <DynamicSaranForm kotak={activeKotak} mode="public" tenantSlug={tenantSlug} />
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'lacak' && (
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4">
            <form onSubmit={handleTrack} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder="Masukkan nomor tiket (contoh: SRN-20261218-XXXXXX)"
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono uppercase"
              />
              <button
                type="submit"
                disabled={tracking || !trackCode.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {tracking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>Lacak Tiket</span>
              </button>
            </form>

            {trackResult && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-indigo-600">{trackResult.kode_tiket}</span>
                    <div className="text-xs font-bold text-slate-900 mt-0.5">
                      {trackResult.kotak} {trackResult.kategori ? `• ${trackResult.kategori}` : ''}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                    {trackResult.status === 'SELESAI' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    {trackResult.status}
                  </span>
                </div>

                <div className="space-y-2 border-t border-slate-200 pt-2">
                  <div className="text-[11px] font-bold text-slate-500">Tanggapan Pengelola</div>
                  {trackResult.tanggapan.length === 0 ? (
                    <p className="text-xs text-slate-400">Belum ada tanggapan resmi.</p>
                  ) : (
                    trackResult.tanggapan?.map((t, idx) => (
                      <div key={idx} className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs">
                        <div className="text-[10px] text-slate-400 mb-0.5">
                          <strong>{t.oleh}</strong> • {new Date(t.waktu).toLocaleString('id-ID')}
                        </div>
                        <div>{t.isi}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'tayang' && (
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200">
              <h2 className="text-sm font-extrabold text-indigo-950">
                Anda Menyarankan, Kami Menindaklanjuti
              </h2>
              <p className="text-xs text-indigo-800/80 mt-0.5">
                Daftar masukan warga sekolah yang telah selesai ditindaklanjuti dan dipublikasikan sebagai bentuk transparansi mutu sekolah.
              </p>
            </div>

            {loadingPublished ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> Memuat daftar tindak lanjut...
              </div>
            ) : published.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center text-xs text-slate-500">
                Belum ada tindak lanjut saran yang dipublikasikan.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {published?.map((p) => (
                  <div key={p.kode_tiket} className="p-4 rounded-2xl bg-white border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-bold text-indigo-600">{p.kode_tiket}</span>
                      {p.kategori && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                          {p.kategori}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-slate-800">&ldquo;{p.saran}&rdquo;</div>
                    {p.tindak_lanjut && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                        <div className="text-[10px] font-bold uppercase text-emerald-700 mb-0.5">
                          Tindak Lanjut Sekolah
                        </div>
                        {p.tindak_lanjut}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default PublicKotakSaranPage;
