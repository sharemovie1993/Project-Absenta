import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { X, SwitchCamera, Camera, AlertCircle, CheckCircle2, QrCode, Sparkles, UserCheck, ShieldCheck, Vote } from 'lucide-react';
import { Button } from '@/components/ui';
import { sosialisasiApi, type RapatSosialisasiSession } from '@/api/academic/sosialisasi.api';
import { rapatApi, type RapatPollingItem } from '@/api/academic/rapat.api';
import toast from 'react-hot-toast';

export interface TeacherSosialisasiScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  guruId: string;
  guruNama: string;
  guruNip?: string;
  tenantId?: string;
  activeSession?: RapatSosialisasiSession | null;
  isAlreadyAttended?: boolean;
  waktuHadir?: string;
  onSuccess?: () => void;
}

export const TeacherSosialisasiScanModal: React.FC<TeacherSosialisasiScanModalProps> = ({
  isOpen,
  onClose,
  guruId,
  guruNama,
  guruNip,
  tenantId,
  activeSession,
  isAlreadyAttended = false,
  waktuHadir,
  onSuccess,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const isProcessingRef = useRef<boolean>(false);
  const lastAttemptRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasMultiCamera, setHasMultiCamera] = useState<boolean>(true);
  const [statusText, setStatusText] = useState<string>('Menginisialisasi kamera...');
  const [hasError, setHasError] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [votingIdLoading, setVotingIdLoading] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ nama: string; waktu: string } | null>(null);

  const isGlobalRapatSession = Boolean(activeSession?.qr_token?.toUpperCase().startsWith('RAPAT-'));

  const { data: pollings = [], refetch: refetchPollings } = useQuery<RapatPollingItem[]>({
    queryKey: ['rapat-modal-pollings', activeSession?.id],
    queryFn: () => rapatApi.getPollings(activeSession!.id),
    enabled: isOpen && isGlobalRapatSession && Boolean(activeSession?.id),
    refetchInterval: isOpen ? 5000 : false,
  });

  const openPollings = pollings.filter((p) => p.status === 'OPEN' || p.my_vote_option_id);

  const handleCastVote = async (pollingId: string, optionId: string) => {
    try {
      setVotingIdLoading(pollingId);
      const res = await rapatApi.castVote(pollingId, optionId);
      toast.success(res.message || 'Suara Anda berhasil dicatat!');
      refetchPollings();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err.message || 'Gagal mencatat suara');
    } finally {
      setVotingIdLoading(null);
    }
  };

  // Reset state saat modal ditutup
  useEffect(() => {
    if (!isOpen) {
      isProcessingRef.current = false;
      lastAttemptRef.current = { code: '', ts: 0 };
      setSuccessInfo(null);
      setHasError(false);
    }
  }, [isOpen]);

  const isGlobalRapatSession = Boolean(activeSession?.qr_token?.toUpperCase().startsWith('RAPAT-'));

  // Handler konfirmasi kehadiran (Dual-mode: RapatMaster & Sosialisasi)
  const handleProcessAttendance = useCallback(
    async (rawInput: string) => {
      const trimmed = rawInput.trim();
      if (!trimmed || isProcessingRef.current) return;

      const now = Date.now();
      if (lastAttemptRef.current.code === trimmed && now - lastAttemptRef.current.ts < 2500) {
        return;
      }
      lastAttemptRef.current = { code: trimmed, ts: now };

      let effectiveToken = trimmed;
      let extractedRapatId = '';
      let extractedTenantId = '';

      // Ekstrak token, rapatId, dan tenantId jika QR berupa URL penuh
      try {
        if (trimmed.includes('token=') || trimmed.includes('qrToken=') || trimmed.includes('rapatId=')) {
          const url = new URL(trimmed);
          effectiveToken = url.searchParams.get('token') || url.searchParams.get('qrToken') || trimmed;
          extractedRapatId = url.searchParams.get('rapatId') || '';
          extractedTenantId = url.searchParams.get('tenantId') || '';
        }
      } catch {
        const tokenMatch = trimmed.match(/(?:token|qrToken)=([^&]+)/i);
        if (tokenMatch) effectiveToken = decodeURIComponent(tokenMatch[1]);
        const rapatMatch = trimmed.match(/rapatId=([^&]+)/i);
        if (rapatMatch) extractedRapatId = decodeURIComponent(rapatMatch[1]);
        const tenantMatch = trimmed.match(/tenantId=([^&]+)/i);
        if (tenantMatch) extractedTenantId = decodeURIComponent(tenantMatch[1]);
      }

      const effectiveTenant = extractedTenantId || tenantId || activeSession?.tenant_id;
      const isGlobalRapatQr =
        Boolean(extractedRapatId) || effectiveToken.toUpperCase().startsWith('RAPAT-');

      isProcessingRef.current = true;
      setIsSubmitting(true);
      try {
        if (isGlobalRapatQr) {
          const res = await rapatApi.selfAttend({
            tenantId: effectiveTenant,
            rapatId: extractedRapatId || (isGlobalRapatSession ? activeSession?.id : undefined),
            qrToken: effectiveToken,
            nomorIdentitasOrId: guruId || guruNip || guruNama,
          });

          if (res.success) {
            toast.success(`Berhasil! Kehadiran ${res.peserta?.nama || guruNama} telah tercatat.`);
            setSuccessInfo({
              nama: res.peserta?.nama || guruNama,
              waktu: new Date(res.peserta?.waktuHadir || new Date().toISOString()).toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              }),
            });
            if (controlsRef.current) {
              controlsRef.current.stop();
              controlsRef.current = null;
            }
            if (onSuccess) onSuccess();
          } else {
            toast.error(res.message || 'Gagal mencatat kehadiran');
          }
        } else {
          const res = await sosialisasiApi.submitPublicSelfAttend({
            tenantId: effectiveTenant,
            qrToken: effectiveToken,
            guruIdOrNip: guruId || guruNip || '',
          });

          if (res.success) {
            toast.success(`Berhasil! Kehadiran ${guruNama} telah tercatat.`);
            setSuccessInfo({
              nama: res.guru.nama || guruNama,
              waktu: new Date(res.guru.waktuHadir).toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              }),
            });
            if (controlsRef.current) {
              controlsRef.current.stop();
              controlsRef.current = null;
            }
            if (onSuccess) onSuccess();
          } else {
            toast.error(res.message || 'Gagal mencatat kehadiran');
          }
        }
      } catch (error: any) {
        toast.error(
          error?.response?.data?.message ||
            error?.message ||
            'Kode QR tidak sesuai dengan sesi rapat aktif'
        );
      } finally {
        isProcessingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [tenantId, activeSession, guruId, guruNip, guruNama, onSuccess]
  );

  const handleProcessAttendanceRef = useRef(handleProcessAttendance);
  useEffect(() => {
    handleProcessAttendanceRef.current = handleProcessAttendance;
  }, [handleProcessAttendance]);

  // Streaming kamera dan decoding QR (utamakan kamera belakang via facingMode: environment)
  useEffect(() => {
    if (!isOpen || isAlreadyAttended || !videoRef.current || successInfo) return;

    let isSubscribed = true;
    const codeReader = new BrowserMultiFormatReader();

    async function startDecoding() {
      try {
        setHasError(false);
        setStatusText('Membuka kamera scanner...');

        if (controlsRef.current) {
          controlsRef.current.stop();
          controlsRef.current = null;
        }

        const handleDecoded = (result: any) => {
          if (!isSubscribed || !result) return;
          const text = result.getText().trim();
          if (text) {
            handleProcessAttendanceRef.current(text);
          }
        };

        let controls: IScannerControls;
        try {
          controls = await codeReader.decodeFromConstraints(
            {
              video: {
                facingMode: { ideal: facingMode },
              },
            },
            videoRef.current!,
            (result) => handleDecoded(result)
          );
        } catch {
          const videoInputDevices = await BrowserMultiFormatReader.listVideoInputDevices();
          if (!isSubscribed) return;
          if (videoInputDevices.length === 0) {
            setHasError(true);
            setStatusText('Kamera tidak ditemukan pada perangkat Anda.');
            return;
          }
          setHasMultiCamera(videoInputDevices.length > 1);
          controls = await codeReader.decodeFromVideoDevice(
            videoInputDevices[0].deviceId,
            videoRef.current!,
            (result) => handleDecoded(result)
          );
        }

        if (isSubscribed) {
          controlsRef.current = controls;
          setIsScanning(true);
          setStatusText('Arahkan kamera ke Lembar QR Cetak di depan/meja...');
          BrowserMultiFormatReader.listVideoInputDevices()
            .then((devs) => {
              if (isSubscribed) setHasMultiCamera(devs.length > 1);
            })
            .catch(() => {});
        } else {
          controls.stop();
        }
      } catch {
        if (isSubscribed) {
          setHasError(true);
          setStatusText('Izin akses kamera ditolak. Silakan izinkan kamera atau gunakan tombol konfirmasi langsung.');
          setIsScanning(false);
        }
      }
    }

    startDecoding();

    return () => {
      isSubscribed = false;
      if (controlsRef.current) {
        controlsRef.current.stop();
        controlsRef.current = null;
      }
    };
  }, [isOpen, isAlreadyAttended, facingMode, successInfo]);

  const handleToggleCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleDirectConfirm = () => {
    if (!activeSession?.qr_token) {
      toast.error('Token rapat tidak terdeteksi. Silakan scan lembar QR.');
      return;
    }
    handleProcessAttendance(activeSession.qr_token);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header Modal */}
        <div className="p-4 bg-gradient-to-r from-violet-600 via-indigo-600 to-purple-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center font-bold backdrop-blur-xs">
              <QrCode size={20} />
            </div>
            <div>
              <h3 className="text-sm font-bold leading-tight">
                {isGlobalRapatSession ? 'Presensi Rapat Sekolah' : 'Presensi Rapat Sosialisasi'}
              </h3>
              <p className="text-[11px] text-white/80 truncate max-w-[240px]">
                {activeSession?.nama_acara || 'Scan QR Kehadiran Rapat'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Identitas Guru Logged In */}
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-2xl flex items-center justify-between">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Peserta Rapat</span>
              <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                {guruNama}
              </h4>
              <p className="text-[11px] text-slate-500 font-mono">NIP: {guruNip || '-'}</p>
            </div>
            <div className="shrink-0 pl-2">
              <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                Akun Terverifikasi
              </span>
            </div>
          </div>

          {/* Kondisi 1: Sudah Hadir atau Sukses Baru Saja */}
          {isAlreadyAttended || successInfo ? (
            <div className="p-6 bg-gradient-to-b from-emerald-50/80 to-teal-50/40 dark:from-emerald-950/40 dark:to-teal-950/20 border border-emerald-300 dark:border-emerald-800 rounded-2xl text-center space-y-3">
              <div className="w-14 h-14 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto shadow-md shadow-emerald-500/20">
                <CheckCircle2 size={32} />
              </div>
              <div>
                <h4 className="text-base font-black text-emerald-900 dark:text-emerald-100">
                  Kehadiran Berhasil Diverifikasi!
                </h4>
                <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-1">
                  Terima kasih atas partisipasi Anda dalam{' '}
                  <strong>{activeSession?.nama_acara || 'rapat ini'}</strong>.
                </p>
              </div>
              <div className="pt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 border-t border-emerald-200 dark:border-emerald-800/60">
                Waktu Presensi:{' '}
                {successInfo?.waktu ||
                  (waktuHadir
                    ? new Date(waktuHadir).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
                    : 'Tercatat')}
              </div>
              <div className="pt-2">
                <Button variant="primary" onClick={onClose} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">
                  Selesai
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Kondisi 2: Kamera Scanner Belum Hadir */}
              <div className="relative aspect-square max-w-[280px] mx-auto rounded-2xl overflow-hidden bg-slate-950 border-2 border-indigo-500 shadow-inner flex items-center justify-center">
                <video
                  ref={videoRef}
                  className="w-full h-full object-cover"
                  playsInline
                  muted
                  autoPlay
                />

                {/* Reticle / Target Box Scanner */}
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-8">
                  <div className="w-full h-full border-2 border-dashed border-violet-400 rounded-xl relative animate-pulse flex items-center justify-center">
                    <span className="text-[10px] text-white/90 bg-slate-950/70 px-2 py-0.5 rounded-full font-bold">
                      Arahkan ke QR Cetak
                    </span>
                  </div>
                </div>

                {/* Tombol Ganti Kamera */}
                {hasMultiCamera && (
                  <button
                    onClick={handleToggleCamera}
                    className="absolute top-2 right-2 p-2 rounded-xl bg-slate-900/80 text-white hover:bg-slate-800 transition-colors cursor-pointer"
                    title="Ganti Kamera"
                  >
                    <SwitchCamera size={16} />
                  </button>
                )}
              </div>

              {/* Status Teks */}
              <p className="text-center text-xs text-slate-500 dark:text-slate-400 font-medium">
                {statusText}
              </p>

              {/* Opsi Cadangan: Konfirmasi 1-Klik Langsung */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="text-center text-[11px] text-slate-400">
                  Kendala scan kamera di ruangan?
                </div>
                <Button
                  variant="outline"
                  onClick={handleDirectConfirm}
                  disabled={isSubmitting}
                  className="w-full rounded-xl py-2.5 text-xs font-bold border-violet-300 dark:border-violet-800 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/50 flex items-center justify-center gap-2"
                >
                  <UserCheck size={16} />
                  <span>{isSubmitting ? 'Mencatat Kehadiran...' : 'Konfirmasi Kehadiran Saya Sekarang'}</span>
                </Button>
              </div>
            </>
          )}

          {/* Voting Rapat Aktif (Jika panitia membuka voting pada rapat ini) */}
          {isGlobalRapatSession && openPollings.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                <Vote size={15} />
                <span>Voting Rapat Aktif</span>
              </div>
              <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                {openPollings.map((poll) => {
                  const hasVoted = Boolean(poll.my_vote_option_id);
                  const isClosed = poll.status !== 'OPEN';
                  return (
                    <div
                      key={poll.id}
                      className="p-3 rounded-2xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/70 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {poll.judul_voting}
                        </p>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 shrink-0">
                          {poll.total_votes} Suara
                        </span>
                      </div>
                      {poll.deskripsi && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{poll.deskripsi}</p>
                      )}
                      <div className="space-y-1.5">
                        {poll.options.map((opt) => {
                          const isChosen = poll.my_vote_option_id === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={hasVoted || isClosed || votingIdLoading === poll.id}
                              onClick={() => handleCastVote(poll.id, opt.id)}
                              className={`w-full text-left p-2 rounded-xl border text-xs transition-all relative overflow-hidden ${
                                isChosen
                                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 font-bold text-emerald-800 dark:text-emerald-200'
                                  : hasVoted || isClosed
                                    ? 'border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300'
                                    : 'border-violet-200 dark:border-violet-800 bg-white dark:bg-slate-900 hover:border-violet-500 hover:bg-violet-50 cursor-pointer font-semibold text-slate-800 dark:text-slate-100'
                              }`}
                            >
                              {(hasVoted || isClosed) && (
                                <div
                                  className="absolute inset-y-0 left-0 bg-violet-500/10 pointer-events-none"
                                  style={{ width: `${opt.percentage}%` }}
                                />
                              )}
                              <div className="relative flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5">
                                  {isChosen && <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />}
                                  <span>{opt.label}</span>
                                </span>
                                {(hasVoted || isClosed) && (
                                  <span className="text-[11px] font-bold shrink-0">
                                    {opt.count} ({opt.percentage}%)
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default TeacherSosialisasiScanModal;
