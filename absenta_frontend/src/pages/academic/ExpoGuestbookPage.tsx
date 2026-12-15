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
  RefreshCw,
  Trash2,
  Search,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { expoApi } from '@/api/expo.api';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import { SectionCard, Button } from '@/components/ui';
import { cn } from '@/lib/utils';

const StandQrCard: React.FC<{
  title: string;
  subtitle?: string;
  url: string;
}> = ({ title, subtitle, url }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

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

  return (
    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col items-center text-center gap-3 shadow-xs">
      <div>
        <h4 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">{title}</h4>
        {subtitle && <p className="text-[10.5px] text-slate-400">{subtitle}</p>}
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
          className="flex-1 h-8 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-[11px] font-bold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Download className="w-3 h-3" />
          <span>Unduh QR</span>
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
    </div>
  );
};

export const ExpoGuestbookPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'qr' | 'guests'>('qr');
  const [selectedJurusanId, setSelectedJurusanId] = useState<string>('');
  const [search, setSearch] = useState('');

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['expo-dashboard', selectedJurusanId, search],
    queryFn: () =>
      expoApi.getDashboard({
        jurusan_id: selectedJurusanId || undefined,
        search: search.trim() || undefined,
      }),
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

  return (
    <AcademicPageLayout
      title="Expo Sekolah & Buku Tamu Stand Jurusan"
      description="Cetak QR Code per stand jurusan untuk menjaring tamu, otomatis disambut WA Gateway, dan kumpulkan feedback interaktif via Chatbot."
      breadcrumbs={[
        { label: 'Akademik', path: '/academic/tahun-pelajaran' },
        { label: 'Expo Stand Jurusan' },
      ]}
    >
      <div className="space-y-4">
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
              <StandQrCard
                title="Stand Utama Expo"
                subtitle="Umum / Semua Jurusan"
                url={`${origin}/expo/${tenantSlug}/umum`}
              />
              {(dashboard?.jurusan_list || []).map((jur) => {
                const key = jur.kode || jur.singkatan || jur.id;
                return (
                  <StandQrCard
                    key={jur.id}
                    title={jur.singkatan ? `${jur.nama} (${jur.singkatan})` : jur.nama}
                    subtitle={jur.kode ? `Kode: ${jur.kode}` : undefined}
                    url={`${origin}/expo/${tenantSlug}/${encodeURIComponent(key)}`}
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
                            <div className="font-bold text-slate-900 dark:text-slate-100">{g.nama_pengunjung}</div>
                            <div className="text-[11px] font-mono text-slate-500">{g.no_hp}</div>
                            {g.asal_instansi && (
                              <div className="text-[10.5px] text-slate-400">{g.asal_instansi}</div>
                            )}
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
                            <button
                              type="button"
                              onClick={() => deleteMutation.mutate(g.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
      </div>
    </AcademicPageLayout>
  );
};

export default ExpoGuestbookPage;
