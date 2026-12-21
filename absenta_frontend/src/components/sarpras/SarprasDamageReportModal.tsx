import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  QrCode,
  Search,
  Send,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { sarprasApi } from '@/api/sarpras.api';
import { saranApi } from '@/api/saran.api';
import { resolveProfilePhotoUrl } from '@/lib/utils';

export interface SarprasDamageReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCode?: string;
  onReported?: () => void;
}

interface LookupResult {
  asset: {
    id: string;
    nama: string;
    kode: string | null;
    brand: string | null;
    serial_number: string | null;
    kondisi: string;
    location_nama: string;
    category_nama: string;
  };
  already_reported: boolean;
  active_repair: {
    id: string;
    status: string;
    tanggal_mulai: string;
    deskripsi: string | null;
    foto_kerusakan: string | null;
    teknisi: string | null;
  } | null;
}

export const SarprasDamageReportModal: React.FC<SarprasDamageReportModalProps> = ({
  isOpen,
  onClose,
  initialCode = '',
  onReported,
}) => {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [searching, setSearching] = useState(false);
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerControlsRef = useRef<{ stop: () => void } | null>(null);

  const [deskripsi, setDeskripsi] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedDone, setSubmittedDone] = useState(false);

  const stopScanner = () => {
    try {
      scannerControlsRef.current?.stop();
    } catch {
      // ignore
    }
    scannerControlsRef.current = null;
    setScanning(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopScanner();
      return;
    }
    setSubmittedDone(false);
    if (initialCode) {
      setCodeInput(initialCode);
      void performLookup(initialCode);
    } else {
      setLookup(null);
      setLookupError(null);
      setDeskripsi('');
      setFotoUrl('');
    }
  }, [isOpen, initialCode]);

  useEffect(() => () => stopScanner(), []);

  const performLookup = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) {
      toast.error('Masukkan atau scan ID/Kode Barang terlebih dahulu.');
      return;
    }
    setSearching(true);
    setLookupError(null);
    setLookup(null);
    setSubmittedDone(false);
    try {
      const res = await sarprasApi.lookupAssetForReport(clean);
      const payload = res?.data ?? res;
      if (payload?.asset) {
        setLookup(payload);
      } else {
        setLookupError('Barang tidak ditemukan.');
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        `Barang dengan ID "${clean}" tidak ditemukan.`;
      setLookupError(msg);
    } finally {
      setSearching(false);
    }
  };

  const startScanner = async () => {
    if (scanning) {
      stopScanner();
      return;
    }
    setScanning(true);
    try {
      const { BrowserQRCodeReader } = await import('@zxing/browser');
      const reader = new BrowserQRCodeReader();
      await new Promise((r) => setTimeout(r, 80));
      if (!videoRef.current) {
        setScanning(false);
        return;
      }
      const controls = await reader.decodeFromVideoDevice(
        undefined,
        videoRef.current,
        (result) => {
          if (result) {
            const text = result.getText().trim();
            stopScanner();
            setCodeInput(text);
            void performLookup(text);
          }
        }
      );
      scannerControlsRef.current = controls;
    } catch {
      setScanning(false);
      toast.error('Kamera tidak tersedia atau izin kamera ditolak. Gunakan input ID Barang manual.');
    }
  };

  const handleUploadFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await saranApi.uploadLampiran(file);
      setFotoUrl(res.url);
      toast.success('Foto kerusakan berhasil diunggah.');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Gagal mengunggah foto.';
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookup || lookup.already_reported) return;
    if (deskripsi.trim().length < 5) {
      toast.error('Tuliskan deskripsi kerusakan minimal 5 karakter.');
      return;
    }
    setSubmitting(true);
    try {
      await sarprasApi.reportDamageByCode({
        code: lookup.asset.kode || lookup.asset.id,
        deskripsi: deskripsi.trim(),
        foto_kerusakan: fotoUrl || null,
      });
      toast.success('Laporan kerusakan berhasil dikirim ke tim Sarpras!');
      setSubmittedDone(true);
      onReported?.();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Gagal mengirim laporan.';
      toast.error(msg);
      if ((err as { response?: { status?: number } })?.response?.status === 409 && lookup) {
        void performLookup(lookup.asset.kode || lookup.asset.id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center">
              <Wrench className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Lapor Kerusakan Sarpras (Scan ID Barang)
              </h3>
              <p className="text-[11px] text-slate-500">
                Scan QR label barang atau masukkan ID Barang untuk cek status &amp; laporkan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { stopScanner(); onClose(); }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Search / Scan Bar */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <QrCode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void performLookup(codeInput); } }}
                placeholder="Scan QR / Ketik ID Barang (mis. INV-001)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
              />
            </div>
            <button
              type="button"
              onClick={() => void performLookup(codeInput)}
              disabled={searching}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              <span>Cek</span>
            </button>
            <button
              type="button"
              onClick={() => void startScanner()}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                scanning
                  ? 'border-rose-500 bg-rose-50 text-rose-700'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{scanning ? 'Stop' : 'Scan'}</span>
            </button>
          </div>

          {scanning && (
            <div className="rounded-xl overflow-hidden border border-indigo-300 bg-black aspect-video relative">
              <video ref={videoRef} className="w-full h-full object-cover" />
              <div className="absolute bottom-2 inset-x-0 text-center text-[11px] text-white/90 bg-black/50 py-1">
                Arahkan kamera ke stiker QR pada barang / ruangan
              </div>
            </div>
          )}

          {lookupError && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
              {lookupError}
            </div>
          )}

          {lookup && (
            <div className="space-y-4">
              {/* Identitas Barang */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Package className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      {lookup.asset.nama}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                    {lookup.asset.kondisi}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                  <span className="font-mono">ID: {lookup.asset.kode || lookup.asset.id}</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {lookup.asset.location_nama}
                  </span>
                  <span>Kategori: {lookup.asset.category_nama}</span>
                </div>
              </div>

              {/* Anti-Duplikat Guard */}
              {lookup.already_reported ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2">
                  <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-extrabold">
                        Barang Ini Sudah Dilaporkan &amp; Sedang Ditangani
                      </div>
                      <p className="text-[11px] opacity-90 mt-0.5">
                        Anda tidak perlu melaporkan ulang. Tim Sarpras sedang memproses perbaikan barang ini.
                      </p>
                    </div>
                  </div>
                  {lookup.active_repair && (
                    <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-amber-200 dark:border-amber-900 text-[11px] space-y-1">
                      <div>
                        Status: <strong>{lookup.active_repair.status}</strong> • Dilaporkan:{' '}
                        <strong>{new Date(lookup.active_repair.tanggal_mulai).toLocaleString('id-ID')}</strong>
                      </div>
                      {lookup.active_repair.deskripsi && (
                        <div className="text-slate-600 dark:text-slate-300">
                          Keterangan: {lookup.active_repair.deskripsi}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : submittedDone ? (
                <div className="p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                  <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                    Laporan Kerusakan Terkirim ke Sarpras!
                  </div>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    ID Barang kini berstatus dalam penanganan sehingga tidak akan dilaporkan ganda.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Deskripsi Kerusakan <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={deskripsi}
                      onChange={(e) => setDeskripsi(e.target.value)}
                      placeholder="Jelaskan kondisi kerusakan secara singkat (mis. proyektor tidak menyala / kabel HDMI putus)..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Foto Kondisi (Opsional)
                    </label>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold cursor-pointer">
                        {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>{uploading ? 'Mengunggah...' : 'Unggah Foto'}</span>
                        <input type="file" accept="image/*" onChange={handleUploadFoto} className="hidden" />
                      </label>
                      {fotoUrl && (
                        <img
                          src={resolveProfilePhotoUrl(fotoUrl)}
                          alt="Foto kerusakan"
                          className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                        />
                      )}
                    </div>
                  </div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      <span>Kirim Laporan ke Sarpras</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
