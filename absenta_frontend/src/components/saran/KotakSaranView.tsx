import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  History,
  Loader2,
  Lock,
  MessageSquareHeart,
  QrCode,
  Search,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  saranApi,
  type SaranKotakPublic,
  type SaranMasukItem,
  type SaranTrackResult,
} from '@/api/saran.api';
import { useAuthStore } from '@/store/authStore';
import { DynamicSaranForm } from './DynamicSaranForm';

const SaranManagePanel = lazy(() =>
  import('./SaranManagePanel').then((m) => ({ default: m.SaranManagePanel }))
);
const SarprasDamageReportModal = lazy(() =>
  import('@/components/sarpras/SarprasDamageReportModal').then((m) => ({
    default: m.SarprasDamageReportModal,
  }))
);

export interface UniversalKotakSaranViewProps {
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  defaultMode?: 'warga' | 'kelola';
  defaultUnitFilter?: string[];
  parentMode?: boolean;
  onClose?: () => void;
}

type WargaTab = 'kirim' | 'riwayat' | 'lacak';

export const KotakSaranView: React.FC<UniversalKotakSaranViewProps> = React.memo(
  ({
    isModal = false,
    hideLayout = false,
    readOnly = false,
    defaultMode = 'warga',
    defaultUnitFilter,
    parentMode = false,
  }) => {
    const queryClient = useQueryClient();
    const { user } = useAuthStore();
    const tenantMeta = (user as { tenant?: { subdomain?: string; name?: string } } | null)?.tenant;
    const tenantSlug = tenantMeta?.subdomain;
    const schoolName = tenantMeta?.name;

    const [searchParams] = useSearchParams();
    const lockedSlug = searchParams.get('kotak') || '';
    const [mode, setMode] = useState<'warga' | 'kelola'>(defaultMode);
    const [wargaTab, setWargaTab] = useState<WargaTab>('kirim');
    const [selectedSlug, setSelectedSlug] = useState<string>('');

    const [trackCode, setTrackCode] = useState('');
    const [tracking, setTracking] = useState(false);
    const [trackResult, setTrackResult] = useState<SaranTrackResult | null>(null);
    const [damageModalOpen, setDamageModalOpen] = useState(false);
    const lastAutoTabKotakIdRef = useRef<string | null>(null);

    const { data: access } = useQuery({
      queryKey: ['saran-inbox-access'],
      queryFn: () => saranApi.getInboxAccess(),
      enabled: !parentMode,
      retry: false,
      staleTime: 60 * 1000,
    });

    const canManageOrInbox = !parentMode && Boolean(access?.is_manager || access?.can_access_inbox);

    useEffect(() => {
      if (defaultMode === 'kelola' && canManageOrInbox) {
        setMode('kelola');
      } else if (mode === 'kelola' && access && !canManageOrInbox) {
        setMode('warga');
      }
    }, [defaultMode, canManageOrInbox, access, mode]);

    const { data: allKotaks = [], isLoading: loadingKotaks } = useQuery({
      queryKey: ['saran-kotak-tersedia', parentMode ? 'parent' : 'auth'],
      queryFn: () =>
        parentMode ? saranApi.parentGetAvailableKotak() : saranApi.getAvailableKotak(),
      staleTime: 60 * 1000,
    });

    // Isolasi tautan: jika dibuka via ?kotak=slug, hanya kotak tersebut yang ditampilkan
    const lockedKotakMissing = Boolean(
      lockedSlug && !loadingKotaks && !allKotaks.some((k) => k.slug === lockedSlug)
    );
    const kotaks = lockedSlug ? allKotaks.filter((k) => k.slug === lockedSlug) : allKotaks;

    const { data: mySaranList = [], isLoading: loadingMySaran, isFetched: fetchedMySaran } = useQuery({
      queryKey: ['saran-saya', parentMode ? 'parent' : 'auth'],
      queryFn: () => (parentMode ? saranApi.parentGetMySaran() : saranApi.getMySaran()),
      enabled: mode === 'warga',
      staleTime: 60 * 1000,
    });

    useEffect(() => {
      if (kotaks.length > 0 && !kotaks.some((k) => k.slug === selectedSlug)) {
        setSelectedSlug(kotaks[0].slug);
      }
    }, [kotaks, selectedSlug]);

    const activeKotak: SaranKotakPublic | undefined = kotaks.find((k) => k.slug === selectedSlug) || kotaks[0];

    useEffect(() => {
      if (mode !== 'warga' || !activeKotak?.id || !fetchedMySaran) return;
      if (lastAutoTabKotakIdRef.current === activeKotak.id) return;
      lastAutoTabKotakIdRef.current = activeKotak.id;
      const hasSubmittedToActiveKotak = mySaranList.some((s) => s.kotak_id === activeKotak.id);
      setWargaTab(hasSubmittedToActiveKotak ? 'riwayat' : 'kirim');
    }, [mode, activeKotak?.id, fetchedMySaran, mySaranList]);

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

    return (
      <div className={`space-y-4 ${isModal ? 'p-3 sm:p-5' : hideLayout ? '' : 'max-w-6xl mx-auto p-4 sm:p-6'}`}>
        {/* Header: ramping 1 baris saat berada di dalam tab Dashboard (hideLayout) */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs ${
            hideLayout ? 'px-3.5 py-2.5' : 'p-4'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 ${
                hideLayout ? 'w-8 h-8' : 'w-10 h-10 rounded-2xl'
              }`}
            >
              <MessageSquareHeart className={hideLayout ? 'w-4 h-4' : 'w-5 h-5'} />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
                Kotak Saran Digital
              </h2>
              {!hideLayout && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Saluran aspirasi, masukan layanan, dan tindak lanjut terukur untuk kemajuan sekolah.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!parentMode && (
              <button
                type="button"
                onClick={() => setDamageModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-bold cursor-pointer hover:bg-amber-100"
              >
                <QrCode className="w-3.5 h-3.5" /> Lapor Sarpras (Scan ID)
              </button>
            )}
            {canManageOrInbox && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMode('warga')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  mode === 'warga'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Send className="w-3.5 h-3.5" /> Kirim Saran
              </button>
              <button
                type="button"
                onClick={() => setMode('kelola')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  mode === 'kelola'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> Kelola &amp; Inbox
              </button>
            </div>
            )}
          </div>
        </div>

        {mode === 'kelola' && canManageOrInbox ? (
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-sm">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Memuat panel pengelola...</span>
              </div>
            }
          >
            <SaranManagePanel
              isManager={Boolean(access?.is_manager)}
              tenantSlug={tenantSlug}
              schoolName={schoolName}
              readOnly={readOnly}
              defaultUnitFilter={defaultUnitFilter}
            />
          </Suspense>
        ) : (
          <div className="space-y-4">
            {/* Warga Sub-tabs */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWargaTab('kirim')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  wargaTab === 'kirim'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Send className="w-3.5 h-3.5" /> Isi Kotak Saran
              </button>
              <button
                type="button"
                onClick={() => setWargaTab('riwayat')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  wargaTab === 'riwayat'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <History className="w-3.5 h-3.5" /> Riwayat Saya
              </button>
              <button
                type="button"
                onClick={() => setWargaTab('lacak')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  wargaTab === 'lacak'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Search className="w-3.5 h-3.5" /> Lacak Tiket
              </button>
            </div>

            {wargaTab === 'kirim' && (
              <>
                {loadingKotaks ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> Memuat kotak saran...
                  </div>
                ) : kotaks.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                    {lockedKotakMissing
                      ? 'Kotak saran pada tautan ini tidak tersedia untuk akun Anda (bukan audiens kotak ini, sedang ditutup, atau tautan sudah tidak berlaku).'
                      : 'Belum ada kotak saran aktif yang dibuka untuk peran Anda saat ini.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    {kotaks.length > 1 && (
                      <div className="lg:col-span-4 space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                          Pilih Kotak Saran
                        </div>
                        {kotaks?.map((k) => {
                          const active = k.slug === activeKotak?.slug;
                          return (
                            <button
                              key={k.id}
                              type="button"
                              onClick={() => setSelectedSlug(k.slug)}
                              className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                                active
                                  ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 shadow-xs'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: k.warna || '#6366f1' }}
                                />
                                <span className="text-xs font-bold text-slate-900 dark:text-white">{k.nama}</span>
                              </div>
                              {k.deskripsi && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                                  {k.deskripsi}
                                </p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className={kotaks.length > 1 ? 'lg:col-span-8' : 'lg:col-span-12'}>
                      {activeKotak && (
                        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                          <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {activeKotak.nama}
                            </h3>
                            {activeKotak.deskripsi && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {activeKotak.deskripsi}
                              </p>
                            )}
                          </div>

                          <DynamicSaranForm
                            kotak={activeKotak}
                            mode={parentMode ? 'parent' : 'auth'}
                            tenantSlug={tenantSlug}
                            onSubmitted={() => {
                              void queryClient.invalidateQueries({ queryKey: ['saran-saya'] });
                              void queryClient.invalidateQueries({ queryKey: ['saran-inbox'] });
                              void queryClient.invalidateQueries({ queryKey: ['saran-inbox-stats'] });
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {wargaTab === 'riwayat' && (
              <div className="space-y-2">
                <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>
                    Riwayat ini menampilkan saran yang dikirim dengan identitas Anda. Saran <strong>anonim</strong> tidak terikat ke akun sehingga dapat dipantau lewat tab <strong>Lacak Tiket</strong>.
                  </span>
                </div>
                {loadingMySaran ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> Memuat riwayat...
                  </div>
                ) : mySaranList.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                    Belum ada saran beridentitas yang pernah Anda kirim.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {mySaranList?.map((it: SaranMasukItem) => (
                      <div
                        key={it.id}
                        className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-indigo-600">{it.kode_tiket}</span>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300">
                            {it.status}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {it.judul || it.Kotak?.nama || 'Saran'}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">{it.isi}</p>
                        <div className="text-[10px] text-slate-400">
                          {it.Kotak?.nama} {it.Kategori?.nama ? `• ${it.Kategori.nama}` : ''} •{' '}
                          {new Date(it.created_at).toLocaleDateString('id-ID')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {wargaTab === 'lacak' && (
              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                <form onSubmit={handleTrack} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={trackCode}
                    onChange={(e) => setTrackCode(e.target.value)}
                    placeholder="Masukkan nomor tiket (contoh: SRN-20261218-XXXXXX)"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono uppercase"
                  />
                  <button
                    type="submit"
                    disabled={tracking || !trackCode.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {tracking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                    <span>Lacak Status</span>
                  </button>
                </form>

                {trackResult && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-indigo-600">{trackResult.kode_tiket}</span>
                        <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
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

                    <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-2">
                      <div className="text-[11px] font-bold text-slate-500">Tanggapan Pengelola</div>
                      {trackResult.tanggapan.length === 0 ? (
                        <p className="text-xs text-slate-400">Belum ada tanggapan resmi.</p>
                      ) : (
                        trackResult.tanggapan?.map((t, idx) => (
                          <div key={idx} className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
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
          </div>
        )}
        {damageModalOpen && (
          <Suspense fallback={null}>
            <SarprasDamageReportModal
              isOpen={damageModalOpen}
              onClose={() => setDamageModalOpen(false)}
            />
          </Suspense>
        )}
      </div>
    );
  }
);

KotakSaranView.displayName = 'KotakSaranView';
