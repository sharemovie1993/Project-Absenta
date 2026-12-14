import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import QRCode from 'qrcode';
import {
  X,
  Radio,
  Users,
  CheckCircle2,
  Clock,
  RefreshCw,
  MapPin,
  Calendar,
  ExternalLink,
  FileText,
  Sparkles,
  Maximize2,
  Minimize2,
  Vote,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { rapatApi, rapatQueryKeys, type RapatMasterItem } from '@/api/academic/rapat.api';
import { usePrintHeaderData } from '@/components/ui/PrintHeader';

export interface RapatLiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  rapat: RapatMasterItem | null;
  onCompleteRapat?: (rapatId: string) => void;
}

export const RapatLiveModal: React.FC<RapatLiveModalProps> = ({
  isOpen,
  onClose,
  rapat,
  onCompleteRapat,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const modalContainerRef = useRef<HTMLDivElement>(null);
  const { tenantInfo } = usePrintHeaderData();

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (modalContainerRef.current?.requestFullscreen) {
          await modalContainerRef.current.requestFullscreen();
        } else {
          setIsFullscreen(true);
        }
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  };

  const { data: liveDetail, isFetching, refetch } = useQuery({
    queryKey: [...rapatQueryKeys.detail(rapat?.id || ''), 'live-monitor'],
    queryFn: () => rapatApi.getRapatDetail(rapat!.id),
    enabled: isOpen && Boolean(rapat?.id),
    refetchInterval: isOpen ? 5000 : false,
    initialData: rapat || undefined,
  });

  const activeRapat = liveDetail || rapat;

  const publicPortalUrl = useMemo(() => {
    if (!activeRapat) return '';
    const origin = window.location.origin;
    const tId = tenantInfo?.id || activeRapat.tenant_id;
    return `${origin}/portal/sosialisasi-presensi?tenantId=${tId}&token=${activeRapat.qr_token}&rapatId=${activeRapat.id}`;
  }, [activeRapat, tenantInfo]);

  useEffect(() => {
    if (!isOpen || !publicPortalUrl) return;
    let active = true;
    QRCode.toDataURL(publicPortalUrl, {
      width: 720,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, publicPortalUrl]);

  const stats = useMemo(() => {
    const list = activeRapat?.PesertaRapat || [];
    const total = activeRapat?.stats?.totalPeserta ?? list.length;
    const hadir = activeRapat?.stats?.hadirCount ?? list.filter((p) => p.is_hadir).length;
    const izinSakit =
      (activeRapat?.stats?.izinCount ?? 0) + (activeRapat?.stats?.sakitCount ?? 0) ||
      list.filter((p) => p.metode_kehadiran === 'IZIN' || p.metode_kehadiran === 'SAKIT').length;
    const belum = Math.max(0, total - hadir - izinSakit);
    const pct = total > 0 ? Math.round((hadir / total) * 100) : 0;
    return { total, hadir, izinSakit, belum, pct };
  }, [activeRapat]);

  const recentPresent = useMemo(() => {
    const list = activeRapat?.PesertaRapat || [];
    return [...list]
      .filter((p) => p.is_hadir)
      .sort((a, b) => {
        const ta = a.waktu_hadir ? new Date(a.waktu_hadir).getTime() : 0;
        const tb = b.waktu_hadir ? new Date(b.waktu_hadir).getTime() : 0;
        return tb - ta;
      })
      .slice(0, 20);
  }, [activeRapat]);

  if (!isOpen || !activeRapat) return null;

  const lampiranList = Array.isArray(activeRapat.file_lampiran) ? activeRapat.file_lampiran : [];

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150 ${
        isFullscreen ? 'p-0' : 'p-3 sm:p-5'
      }`}
    >
      <div
        ref={modalContainerRef}
        className={`bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-800 w-full flex flex-col overflow-hidden ${
          isFullscreen
            ? 'h-screen w-screen max-w-none max-h-none rounded-none'
            : 'rounded-2xl max-w-5xl max-h-[94vh]'
        }`}
      >
        {/* Header Live Rapat */}
        <div className="px-6 py-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-600 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-xs text-[11px] font-extrabold uppercase tracking-wider">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                <span>Live Rapat</span>
              </span>
              <span className="text-xs font-semibold text-white/85">
                Auto-refresh setiap 5 detik
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-extrabold truncate">{activeRapat.judul_rapat}</h3>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/90">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {new Date(activeRapat.tanggal_rapat).toLocaleDateString('id-ID', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}{' '}
                • {activeRapat.jam_mulai}
                {activeRapat.jam_selesai ? `–${activeRapat.jam_selesai}` : ''}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {activeRapat.tempat}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={toggleFullscreen}
              className="bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs h-8"
              title={isFullscreen ? 'Keluar dari Layar Penuh' : 'Perbesar QR ke Layar Penuh (Proyektor)'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 mr-1" />
                  Normal
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 mr-1" />
                  Layar Penuh
                </>
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
              className="bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs h-8"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isFetching ? 'animate-spin' : ''}`} />
              Muat Ulang
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body: QR Besar (Kiri) + Statistik Kehadiran Live (Kanan) */}
        <div
          className={`flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6 bg-slate-50/70 dark:bg-slate-950/50 ${
            isFullscreen ? 'p-6 sm:p-8 items-center' : 'p-5 sm:p-6'
          }`}
        >
          {/* Kolom Kiri: QR Code */}
          <div
            className={`${
              isFullscreen ? 'lg:col-span-6 h-full' : 'lg:col-span-5'
            } bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col items-center justify-center text-center shadow-2xs space-y-4`}
          >
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Scan QR Presensi Mandiri</span>
            </div>

            <div
              className={`bg-white rounded-3xl border-2 border-indigo-100 shadow-md ${
                isFullscreen ? 'p-6' : 'p-3'
              }`}
            >
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Presensi Rapat"
                  className={`object-contain ${
                    isFullscreen
                      ? 'w-[54vmin] h-[54vmin] max-w-[540px] max-h-[540px]'
                      : 'w-60 h-60 sm:w-64 sm:h-64'
                  }`}
                />
              ) : (
                <div className="w-60 h-60 flex items-center justify-center text-xs text-slate-400">
                  Menyiapkan QR Code...
                </div>
              )}
            </div>

            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Arahkan kamera HP atau fitur Scan di Dashboard Absenta
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Token: <span className="font-mono font-semibold">{activeRapat.qr_token}</span>
              </p>
            </div>

            {lampiranList.length > 0 && (
              <div className="w-full pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                {lampiranList.map((url, idx) => (
                  <a
                    key={`${url}-${idx}`}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Buka Undangan Resmi (PDF {lampiranList.length > 1 ? idx + 1 : ''})</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Kolom Kanan: Statistik & Live Feed */}
          <div className={`${isFullscreen ? 'lg:col-span-6 h-full' : 'lg:col-span-7'} flex flex-col gap-4 min-w-0`}>
            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="text-[10.5px] font-bold uppercase text-slate-400">Diundang</div>
                <div className="text-2xl font-black text-slate-800 dark:text-slate-100 mt-1">{stats.total}</div>
              </div>
              <div className="bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800/60 p-3.5">
                <div className="text-[10.5px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Hadir</div>
                <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{stats.hadir}</div>
              </div>
              <div className="bg-amber-50/70 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-800/60 p-3.5">
                <div className="text-[10.5px] font-bold uppercase text-amber-700 dark:text-amber-300">Belum Hadir</div>
                <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{stats.belum}</div>
              </div>
              <div className="bg-indigo-50/70 dark:bg-indigo-950/30 rounded-xl border border-indigo-200 dark:border-indigo-800/60 p-3.5">
                <div className="text-[10.5px] font-bold uppercase text-indigo-700 dark:text-indigo-300">Persentase</div>
                <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">{stats.pct}%</div>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-indigo-600" />
                  Tingkat Kehadiran Real-time
                </span>
                <span className="text-emerald-600 font-black">
                  {stats.hadir} / {stats.total} Peserta ({stats.pct}%)
                </span>
              </div>
              <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(0, stats.pct))}%` }}
                />
              </div>
            </div>

            {/* Live Voting Rapat (Jika ada polling aktif/selesai) */}
            {Array.isArray(activeRapat.Pollings) && activeRapat.Pollings.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-violet-200 dark:border-violet-800/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                    <Vote className="w-4 h-4" />
                    Hasil Voting Live
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {activeRapat.Pollings.filter((p) => p.status === 'OPEN').length} aktif
                  </span>
                </div>
                <div className="space-y-3 max-h-[200px] overflow-y-auto pr-1">
                  {activeRapat.Pollings.slice(0, 3).map((poll) => (
                    <div key={poll.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {poll.judul_voting}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 shrink-0">
                          {poll.total_votes} Suara
                        </span>
                      </div>
                      <div className="space-y-1">
                        {poll.options.map((opt) => (
                          <div key={opt.id} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{opt.label}</span>
                              <span className="font-bold text-slate-800 dark:text-slate-100 shrink-0">
                                {opt.count} ({opt.percentage}%)
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all duration-500"
                                style={{ width: `${opt.percentage}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Feed Peserta Hadir */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 flex-1 flex flex-col overflow-hidden min-h-[220px]">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Peserta Baru Hadir
                </span>
                <span className="text-[11px] font-semibold text-slate-400">
                  {recentPresent.length} tercatat hadir
                </span>
              </div>

              {recentPresent.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-400 space-y-1">
                  <Clock className="w-7 h-7 text-slate-300" />
                  <p className="font-semibold text-slate-500">Belum ada peserta yang scan kehadiran.</p>
                  <p>Daftar hadir akan muncul otomatis di sini saat peserta melakukan scan QR.</p>
                </div>
              ) : (
                <div className={`divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto ${isFullscreen ? 'flex-1 max-h-[48vh]' : 'max-h-[260px]'}`}>
                  {recentPresent.map((p) => (
                    <div key={p.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <PersonPhoto
                          name={p.nama_peserta}
                          foto={p.foto_url}
                          variant="circle"
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {p.nama_peserta}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {p.jabatan_keterangan || p.tipe_peserta}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-[10px] font-bold">
                          {p.waktu_hadir
                            ? new Date(p.waktu_hadir).toLocaleTimeString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Hadir'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            Tampilkan layar ini di proyektor agar peserta dapat langsung melakukan scan QR presensi.
          </span>
          <div className="flex items-center gap-2">
            {onCompleteRapat && activeRapat.status === 'BERLANGSUNG' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onCompleteRapat(activeRapat.id);
                  onClose();
                }}
                className="text-xs border-slate-300 text-slate-700"
              >
                Tutup / Selesaikan Rapat
              </Button>
            )}
            <Button type="button" size="sm" onClick={onClose} className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs">
              Tutup Tampilan Live
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
