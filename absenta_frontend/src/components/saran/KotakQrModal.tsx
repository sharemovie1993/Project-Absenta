import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, Printer, QrCode, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import type { SaranKotakAdmin } from '@/api/saran.api';

export interface KotakQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  kotak: SaranKotakAdmin | null;
  tenantSlug?: string;
  schoolName?: string;
}

export const KotakQrModal: React.FC<KotakQrModalProps> = ({
  isOpen,
  onClose,
  kotak,
  tenantSlug,
  schoolName,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const shareUrl = React.useMemo(() => {
    if (!kotak || typeof window === 'undefined') return '';
    const base = window.location.origin;
    const isPublicAudience = Array.isArray(kotak.audiens) ? kotak.audiens.includes('PUBLIK') : true;
    // Kotak khusus warga (tanpa audiens PUBLIK) memakai tautan inline di dalam Dashboard masing-masing
    if (!isPublicAudience) {
      const onlySiswa = Array.isArray(kotak.audiens) && kotak.audiens.length === 1 && kotak.audiens[0] === 'SISWA';
      const tabKey = onlySiswa ? 'kotak-saran' : 'kotak_saran';
      return `${base}/dashboard?tab=${tabKey}&kotak=${encodeURIComponent(kotak.slug)}`;
    }
    return tenantSlug
      ? `${base}/portal/${encodeURIComponent(tenantSlug)}/saran/${encodeURIComponent(kotak.slug)}`
      : `${base}/saran-publik/${encodeURIComponent(kotak.slug)}`;
  }, [kotak, tenantSlug]);

  useEffect(() => {
    if (!isOpen || !shareUrl) return;
    QRCode.toDataURL(shareUrl, { width: 480, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [isOpen, shareUrl]);

  if (!isOpen || !kotak) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Tautan kotak saran disalin!');
    } catch {
      toast.success(shareUrl);
    }
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `QR_Kotak_Saran_${kotak.slug}.png`;
    a.click();
  };

  const handlePrintPoster = () => {
    if (!qrDataUrl) return;
    const w = window.open('', '_blank', 'width=720,height=900');
    if (!w) return;
    w.document.write(`
      <html>
        <head>
          <title>Poster QR - ${kotak.nama}</title>
          <style>
            body { font-family: system-ui, sans-serif; margin: 0; padding: 36px; text-align: center; color: #0f172a; }
            .card { border: 3px solid #4f46e5; border-radius: 24px; padding: 36px 28px; max-width: 520px; margin: 0 auto; }
            .school { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #4f46e5; }
            h1 { font-size: 26px; margin: 10px 0 6px; }
            p { font-size: 14px; color: #475569; margin: 0 0 22px; }
            img { width: 280px; height: 280px; border: 1px solid #e2e8f0; border-radius: 16px; padding: 10px; }
            .url { font-family: monospace; font-size: 11px; color: #64748b; margin-top: 16px; word-break: break-all; }
            .foot { margin-top: 22px; font-size: 12px; font-weight: 600; color: #1e293b; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="school">${schoolName || 'Kotak Saran Digital Sekolah (PKKS)'}</div>
            <h1>${kotak.nama}</h1>
            <p>${kotak.deskripsi || 'Scan QR Code di bawah ini untuk menyampaikan saran dan aspirasi Anda.'}</p>
            <img src="${qrDataUrl}" alt="QR Kotak Saran" />
            <div class="foot">Scan dengan kamera HP Anda — Mudah, Cepat &amp; Terlindungi</div>
            <div class="url">${shareUrl}</div>
          </div>
          <script>window.onload = function(){ window.print(); };</script>
        </body>
      </html>
    `);
    w.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Tautan &amp; QR Code Kotak Saran
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-center">
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">{kotak.nama}</div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tempel poster QR ini di ruang publik sekolah agar mudah dipindai warga sekolah.
            </p>
          </div>

          {qrDataUrl && (
            <div className="inline-block p-3 rounded-2xl bg-white border border-slate-200 shadow-xs">
              <img src={qrDataUrl} alt={`QR ${kotak.nama}`} className="w-48 h-48 mx-auto" />
            </div>
          )}

          <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-left">
            <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate flex-1">
              {shareUrl}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Copy className="w-3 h-3" /> Salin
            </button>
          </div>

          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Unduh PNG
            </button>
            <button
              type="button"
              onClick={handlePrintPoster}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Cetak Poster QR
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
