import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, KeyRound, Loader2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { pkksApi, type PkksSiklusData } from '@/api/pkks.api';

export interface PkksVisitasiShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  siklus: PkksSiklusData;
  onUpdated: () => void;
}

export const PkksVisitasiShareModal: React.FC<PkksVisitasiShareModalProps> = ({
  isOpen,
  onClose,
  siklus,
  onUpdated,
}) => {
  const [enabled, setEnabled] = useState(Boolean(siklus.visitasi_enabled));
  const [kodeAkses, setKodeAkses] = useState(siklus.visitasi_kode_akses || '');
  const [expiresDays, setExpiresDays] = useState<string>('14');
  const [token, setToken] = useState(siklus.visitasi_token || '');
  const [saving, setSaving] = useState(false);
  const [qrUrl, setQrUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setEnabled(Boolean(siklus.visitasi_enabled));
    setKodeAkses(siklus.visitasi_kode_akses || '');
    setToken(siklus.visitasi_token || '');
  }, [isOpen, siklus]);

  const publicUrl =
    typeof window !== 'undefined' && token ? `${window.location.origin}/visitasi-pkks/${token}` : '';

  useEffect(() => {
    if (!publicUrl) {
      setQrUrl('');
      return;
    }
    QRCode.toDataURL(publicUrl, { width: 220, margin: 1 })
      .then((u) => setQrUrl(u))
      .catch(() => setQrUrl(''));
  }, [publicUrl]);

  if (!isOpen) return null;

  const handleSave = async (regenerate = false) => {
    setSaving(true);
    try {
      const days = expiresDays === '0' ? null : Number(expiresDays) || 14;
      const res = await pkksApi.configureVisitasiToken(siklus.id, {
        enabled,
        regenerate,
        kode_akses: kodeAkses.trim() || null,
        expires_in_days: days,
      });
      setToken(res.visitasi_token || '');
      setEnabled(res.visitasi_enabled);
      toast.success(regenerate ? 'Token visitasi baru berhasil dibuat!' : 'Pengaturan visitasi pengawas disimpan!');
      onUpdated();
    } catch {
      toast.error('Gagal menyimpan pengaturan tautan visitasi.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = () => {
    if (!publicUrl) return;
    navigator.clipboard
      .writeText(publicUrl)
      .then(() => {
        setCopied(true);
        toast.success('Tautan visitasi disalin!');
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => toast.error('Gagal menyalin tautan.'));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Mode Visitasi Pengawas (Read-Only)
              </h3>
              <p className="text-[11px] text-slate-500">
                Bagikan tautan/QR aman untuk Pengawas Sekolah atau Tim Kinerja Dinas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">Aktifkan Akses Visitasi</div>
              <div className="text-[11px] text-slate-500">
                Pengawas dapat melihat portofolio, mengunduh bukti, dan menulis catatan visitasi.
              </div>
            </div>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 rounded text-emerald-600"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                <KeyRound className="w-3.5 h-3.5 text-amber-500" /> Kode Akses / PIN (Opsional)
              </label>
              <input
                type="text"
                value={kodeAkses}
                onChange={(e) => setKodeAkses(e.target.value)}
                placeholder="Kosongkan jika tanpa PIN"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Masa Berlaku Tautan
              </label>
              <select
                value={expiresDays}
                onChange={(e) => setExpiresDays(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="7">7 Hari</option>
                <option value="14">14 Hari</option>
                <option value="30">30 Hari</option>
                <option value="0">Tanpa Batas Waktu</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Simpan Pengaturan</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Buat Token Baru
            </button>
          </div>

          {enabled && publicUrl && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
              {qrUrl && (
                <div className="flex justify-center">
                  <img src={qrUrl} alt="QR Visitasi PKKS" className="w-40 h-40 rounded-xl border border-slate-200 bg-white p-1.5" />
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={publicUrl}
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Salin</span>
                </button>
                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  title="Buka di tab baru"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
