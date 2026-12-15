import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import {
  QrCode,
  Users,
  Star,
  MessageSquare,
  GraduationCap,
  Copy,
  Download,
  Printer,
  RefreshCw,
  Trash2,
  Search,
  ExternalLink,
  CheckCircle2,
  FileUp,
  FileText,
  X,
  Camera,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { expoApi } from '@/api/expo.api';
import { resolvePublicApiBaseUrl } from '@/lib/axiosInstance';
import { SectionCard, Button } from '@/components/ui';
import { Modal, ConfirmModal } from '@/components/ui/Modal';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
} from '@/components/ui/PrintHeader';
import { cn } from '@/lib/utils';

export interface ExpoGuestbookViewProps {
  jurusanId?: string;
  hideLayout?: boolean;
}

const StandQrCard: React.FC<{
  title: string;
  subtitle?: string;
  url: string;
  jurusanId?: string;
  logoUrl?: string | null;
  brochures?: Array<{ id: string; title: string; filename: string }>;
  originUrl?: string;
  onPrintPoster: (poster: { title: string; subtitle?: string; url: string; qrDataUrl: string; logoUrl?: string | null }) => void;
  onBrochureChanged?: () => void;
}> = ({ title, subtitle, url, jurusanId, logoUrl, brochures = [], originUrl = '', onPrintPoster, onBrochureChanged }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isUploadingBrochure, setIsUploadingBrochure] = useState(false);
  const [brochureTitleInput, setBrochureTitleInput] = useState('');
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    QRCode.toDataURL(url, { width: 260, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [url]);

  const handleCopy = () => {
    navigator.clipboard.writeText(url);
    toast.success(`Link QR ${title} disalin!`);
  };

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `QR-Expo-${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    a.click();
  };

  const handlePrintPoster = () => {
    if (!qrDataUrl) return;
    onPrintPoster({ title, subtitle, url, qrDataUrl, logoUrl });
  };

  const handleBrochureFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !jurusanId) return;
    setIsUploadingBrochure(true);
    try {
      await expoApi.uploadBrochure(jurusanId, file, brochureTitleInput);
      setBrochureTitleInput('');
      toast.success(`Brosur ${title} berhasil ditambahkan!`);
      onBrochureChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal mengunggah brosur');
    } finally {
      setIsUploadingBrochure(false);
    }
  };

  const handleDeleteBrochure = async (brochureId: string) => {
    setIsUploadingBrochure(true);
    try {
      await expoApi.deleteBrochure(brochureId);
      toast.success('Brosur dihapus');
      onBrochureChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal menghapus brosur');
    } finally {
      setIsUploadingBrochure(false);
    }
  };

  return (
    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col items-center text-center gap-3 shadow-xs">
      <div className="flex flex-col items-center gap-1.5">
        {logoUrl && (
          <img
            src={logoUrl}
            alt={`Logo ${title}`}
            className="w-10 h-10 object-contain rounded-xl bg-slate-50 border border-slate-100 p-1"
          />
        )}
        <div>
          <h4 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">{title}</h4>
          {subtitle && <p className="text-[10.5px] text-slate-400">{subtitle}</p>}
        </div>
      </div>
      {qrDataUrl ? (
        <img
          src={qrDataUrl}
          alt={`QR ${title}`}
          className="w-40 h-40 rounded-xl border border-slate-100 dark:border-slate-800 bg-white p-1"
        />
      ) : (
        <div className="w-40 h-40 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
      )}
      <div className="flex items-center gap-1.5 w-full">
        <button
          type="button"
          onClick={handleCopy}
          className="flex-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Copy className="w-3 h-3" />
          <span>Salin</span>
        </button>
        <button
          type="button"
          onClick={handleDownload}
          className="flex-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Download className="w-3 h-3" />
          <span>PNG</span>
        </button>
        <button
          type="button"
          onClick={handlePrintPoster}
          className="flex-1 h-8 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-[11px] font-bold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Printer className="w-3 h-3" />
          <span>Cetak</span>
        </button>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          title="Buka halaman form"
          className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 inline-flex items-center justify-center"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Manajemen Multi-Brosur Dinamis (PDF / Gambar untuk Menu 4 WA Chatbot) */}
      {jurusanId && (
        <div className="w-full pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-left">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleBrochureFileChange}
          />
          {brochures.length > 0 && (
            <div className="space-y-1">
              {brochures.map((b, i) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-[10.5px]"
                >
                  <a
                    href={`${originUrl}/api/public/expo/brochure-file/${b.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 truncate hover:underline"
                    title={b.filename}
                  >
                    <FileText className="w-3 h-3 shrink-0" />
                    <span className="truncate">{i + 1}. {b.title}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDeleteBrochure(b.id)}
                    disabled={isUploadingBrochure}
                    title="Hapus brosur"
                    className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1">
            <input
              type="text"
              value={brochureTitleInput}
              onChange={(e) => setBrochureTitleInput(e.target.value)}
              placeholder="Judul brosur (opsional)..."
              className="flex-1 min-w-0 h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px]"
            />
            <button
              type="button"
              disabled={isUploadingBrochure}
              onClick={() => fileInputRef.current?.click()}
              className="h-7 px-2 rounded-lg border border-dashed border-indigo-300 dark:border-indigo-700 text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-1 shrink-0 cursor-pointer"
              title="Tambah brosur PDF/Gambar"
            >
              <FileUp className="w-3 h-3" />
              <span>{isUploadingBrochure ? '...' : '+ Brosur'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const ExpoGuestbookView: React.FC<ExpoGuestbookViewProps> = ({
  jurusanId: lockedJurusanId,
  hideLayout = false,
}) => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'qr' | 'guests'>('qr');
  const [selectedJurusanId, setSelectedJurusanId] = useState<string>(lockedJurusanId || '');
  const [search, setSearch] = useState('');
  const [printPoster, setPrintPoster] = useState<{
    title: string;
    subtitle?: string;
    url: string;
    qrDataUrl: string;
    logoUrl?: string | null;
  } | null>(null);
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);
  const [previewSelfie, setPreviewSelfie] = useState<{
    nama: string;
    stand: string;
    url: string;
  } | null>(null);
  const [guestToDelete, setGuestToDelete] = useState<{
    id: string;
    nama: string;
  } | null>(null);

  useEffect(() => {
    if (lockedJurusanId !== undefined) {
      setSelectedJurusanId(lockedJurusanId);
    }
  }, [lockedJurusanId]);

  const effectiveJurusanId = lockedJurusanId || selectedJurusanId || undefined;

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['expo-dashboard', effectiveJurusanId, search],
    queryFn: () =>
      expoApi.getDashboard({
        jurusan_id: effectiveJurusanId,
        search: search.trim() || undefined,
      }),
    staleTime: 30 * 1000,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => expoApi.deleteGuest(id),
    onSuccess: () => {
      toast.success('Data tamu dihapus');
      queryClient.invalidateQueries({ queryKey: ['expo-dashboard'] });
    },
  });

  const dashboard = res?.data;
  const origin = window.location.origin;
  const tenantSlug = dashboard?.tenant_slug || 'smkn1pld';

  const displayedJurusanList = lockedJurusanId
    ? (dashboard?.jurusan_list || []).filter((j) => j.id === lockedJurusanId)
    : dashboard?.jurusan_list || [];

  return (
    <div className={cn('space-y-4', hideLayout && 'p-1')}>
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-semibold">Total Pengunjung</p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white">
              {dashboard?.stats.total_guests ?? 0}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center">
            <Star className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-semibold">Rata-rata Rating</p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white">
              {dashboard?.stats.avg_rating ?? 0} / 5{' '}
              <span className="text-[11px] font-medium text-slate-400">
                ({dashboard?.stats.total_rated ?? 0})
              </span>
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-semibold">Minat Info PPDB</p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white">
              {dashboard?.stats.total_ppdb_interest ?? 0}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 flex items-center justify-center">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-semibold">Kritik &amp; Saran</p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white">
              {dashboard?.stats.total_feedback ?? 0}
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <SectionCard fullWidth className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('qr')}
              className={cn(
                'h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                activeTab === 'qr'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              )}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>QR Code Stand Jurusan</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guests')}
              className={cn(
                'h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                activeTab === 'guests'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              )}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Daftar Tamu &amp; Feedback ({dashboard?.guests.length ?? 0})</span>
            </button>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={cn('w-3.5 h-3.5 mr-1', isFetching && 'animate-spin')} />
            Segarkan
          </Button>
        </div>

        {activeTab === 'qr' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {!lockedJurusanId && (
              <StandQrCard
                title="Stand Utama Expo"
                subtitle="Umum / Semua Jurusan"
                url={`${origin}/expo/${tenantSlug}/umum`}
                jurusanId="umum"
                brochures={(dashboard?.brochures || []).filter((b) => b.jurusan_id === null)}
                originUrl={origin}
                onPrintPoster={setPrintPoster}
                onBrochureChanged={() => queryClient.invalidateQueries({ queryKey: ['expo-dashboard'] })}
              />
            )}
            {displayedJurusanList.map((jur) => {
              const key = jur.kode || jur.singkatan || jur.id;
              const jurBrochures = (dashboard?.brochures || []).filter((b) => b.jurusan_id === jur.id);
              return (
                <StandQrCard
                  key={jur.id}
                  title={jur.singkatan ? `${jur.nama} (${jur.singkatan})` : jur.nama}
                  subtitle={jur.kode ? `Kode: ${jur.kode}` : undefined}
                  url={`${origin}/expo/${tenantSlug}/${encodeURIComponent(key)}`}
                  jurusanId={jur.id}
                  logoUrl={jur.logo_url}
                  brochures={jurBrochures}
                  originUrl={origin}
                  onPrintPoster={setPrintPoster}
                  onBrochureChanged={() => queryClient.invalidateQueries({ queryKey: ['expo-dashboard'] })}
                />
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama tamu, nomor HP, asal sekolah, atau feedback..."
                  className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              {!lockedJurusanId && (
                <select
                  value={selectedJurusanId}
                  onChange={(e) => setSelectedJurusanId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="">Semua Stand Jurusan</option>
                  {(dashboard?.jurusan_list || []).map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.nama}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {isLoading ? (
              <div className="py-10 text-center text-xs text-slate-400">Memuat data pengunjung...</div>
            ) : (dashboard?.guests || []).length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Belum ada tamu yang mengisi buku tamu QR Expo.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 uppercase">
                      <th className="py-2.5 px-3">Pengunjung</th>
                      <th className="py-2.5 px-3">Stand Jurusan</th>
                      <th className="py-2.5 px-3">Rating</th>
                      <th className="py-2.5 px-3">Feedback / Saran</th>
                      <th className="py-2.5 px-3">Minat &amp; Status WA</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(dashboard?.guests || []).map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2.5">
                            {g.photo_url ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewSelfie({
                                    nama: g.nama_pengunjung,
                                    stand: g.stand_name,
                                    url: `${resolvePublicApiBaseUrl()}/public/expo/guest-photo/${g.id}`,
                                  })
                                }
                                className="relative group shrink-0 cursor-pointer"
                                title="Lihat foto selfie"
                              >
                                <img
                                  src={`${resolvePublicApiBaseUrl()}/public/expo/guest-photo/${g.id}`}
                                  alt={`Selfie ${g.nama_pengunjung}`}
                                  className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 group-hover:ring-2 group-hover:ring-indigo-500 transition-all"
                                />
                                <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow">
                                  <Camera className="w-2.5 h-2.5" />
                                </span>
                              </button>
                            ) : null}
                            <div>
                              <div className="font-bold text-slate-900 dark:text-slate-100">{g.nama_pengunjung}</div>
                              <div className="text-[11px] font-mono text-slate-500">{g.no_hp}</div>
                              {g.asal_instansi && (
                                <div className="text-[10.5px] text-slate-400">{g.asal_instansi}</div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-700 dark:text-slate-300">
                          {g.stand_name}
                        </td>
                        <td className="py-2.5 px-3">
                          {g.rating ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold text-[11px]">
                              ⭐ {g.rating}/5
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 max-w-xs">
                          {g.feedback_text ? (
                            <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line">
                              {g.feedback_text}
                            </p>
                          ) : (
                            <span className="text-slate-400 italic">Belum ada saran</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 space-y-1">
                          <div className="flex flex-wrap gap-1">
                            {g.welcome_sent && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                                <CheckCircle2 className="w-2.5 h-2.5" /> WA Terkirim
                              </span>
                            )}
                            {g.is_interested_ppdb && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                                Minat PPDB
                              </span>
                            )}
                            {g.requested_brochure && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 text-[10px] font-bold">
                                Minta Brosur
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            {g.photo_url && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewSelfie({
                                    nama: g.nama_pengunjung,
                                    stand: g.stand_name,
                                    url: `${resolvePublicApiBaseUrl()}/public/expo/guest-photo/${g.id}`,
                                  })
                                }
                                className="h-7 px-2 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                title="Lihat Foto Selfie"
                              >
                                <Camera className="w-3 h-3" />
                                Selfie
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setGuestToDelete({ id: g.id, nama: g.nama_pengunjung })}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* Modal Pratinjau Cetak Poster QR Berstandar Universal Document Printing */}
      <UniversalDocumentModal
        isOpen={Boolean(printPoster)}
        onClose={() => setPrintPoster(null)}
        title={`Cetak Poster QR — ${printPoster?.title || ''}`}
        subtitle="Pratinjau A4 berstandar Universal Document Printing (Kop Sekolah & True WYSIWYG)"
        size="5xl"
        allowLogoToggles={true}
        showLogoDaerah={showLogoDaerah}
        showLogoSekolah={showLogoSekolah}
        onToggleLogoDaerah={setShowLogoDaerah}
        onToggleLogoSekolah={setShowLogoSekolah}
      >
        {printPoster && (
          <PrintDocumentSheet orientation="portrait" footerText={`Buku Tamu Digital Expo • ${printPoster.title}`}>
            <PrintHeader
              showLogoDaerah={showLogoDaerah}
              showLogoSekolah={showLogoSekolah}
            />
            <div className="mt-6 border-2 border-indigo-600 rounded-2xl p-8 text-center space-y-5">
              <div className="inline-block px-4 py-1.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-extrabold uppercase tracking-widest">
                Buku Tamu Digital • Expo Stand Jurusan
              </div>
              {printPoster.logoUrl && (
                <div>
                  <img
                    src={printPoster.logoUrl}
                    alt={`Logo ${printPoster.title}`}
                    className="w-20 h-20 object-contain mx-auto rounded-2xl border border-slate-200 bg-white p-1.5"
                  />
                </div>
              )}
              <div>
                <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight">
                  {printPoster.title}
                </h2>
                {printPoster.subtitle && (
                  <p className="text-xs font-semibold text-slate-500 mt-1">{printPoster.subtitle}</p>
                )}
              </div>
              <div className="inline-block p-4 border-2 border-dashed border-slate-400 rounded-2xl bg-white">
                <img
                  src={printPoster.qrDataUrl}
                  alt={`QR ${printPoster.title}`}
                  className="w-64 h-64 mx-auto"
                />
              </div>
              <p className="text-base font-extrabold text-slate-900">
                Scan QR Code di Atas untuk Check-In Pengunjung
              </p>
              <div className="grid grid-cols-3 gap-3 text-left">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  <div className="font-extrabold text-indigo-600 uppercase text-[11px] mb-1">1. Scan QR</div>
                  Arahkan kamera HP atau Google Lens ke QR ini.
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  <div className="font-extrabold text-indigo-600 uppercase text-[11px] mb-1">2. Isi Data</div>
                  Masukkan Nama &amp; Nomor WhatsApp aktif Anda.
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  <div className="font-extrabold text-indigo-600 uppercase text-[11px] mb-1">3. Cek WhatsApp</div>
                  Dapatkan sambutan, brosur jurusan &amp; menu feedback.
                </div>
              </div>
              <p className="text-[10px] font-mono text-slate-500 break-all">{printPoster.url}</p>
            </div>
          </PrintDocumentSheet>
        )}
      </UniversalDocumentModal>

      <Modal
        isOpen={Boolean(previewSelfie)}
        onClose={() => setPreviewSelfie(null)}
        title={previewSelfie ? `Foto Selfie — ${previewSelfie.nama}` : 'Foto Selfie Pengunjung'}
        description={previewSelfie?.stand}
        size="lg"
      >
        {previewSelfie && (
          <div className="p-4 flex flex-col items-center gap-4">
            <img
              src={previewSelfie.url}
              alt={`Selfie ${previewSelfie.nama}`}
              className="max-h-[65vh] w-auto rounded-2xl object-contain border border-slate-200 dark:border-slate-800 shadow-sm"
            />
            <div className="flex items-center justify-end w-full gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <a
                href={`${previewSelfie.url}?download=1`}
                download={`Selfie-${previewSelfie.nama.replace(/[^a-zA-Z0-9_-]/g, '_')}.jpg`}
                className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download Foto Asli (Original)
              </a>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        isOpen={Boolean(guestToDelete)}
        onClose={() => setGuestToDelete(null)}
        onConfirm={() => {
          if (guestToDelete) {
            deleteMutation.mutate(guestToDelete.id);
          }
        }}
        title="Hapus Data Pengunjung"
        message={`Apakah Anda yakin ingin menghapus data kunjungan atas nama "${guestToDelete?.nama || ''}"? Foto selfie terkait juga akan ikut dihapus.`}
        confirmText="Hapus"
        cancelText="Batal"
        variant="danger"
      />
    </div>
  );
};
