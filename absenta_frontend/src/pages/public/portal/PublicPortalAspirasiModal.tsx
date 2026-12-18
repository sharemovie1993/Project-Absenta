import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, HeartHandshake, Loader2, ExternalLink } from 'lucide-react';
import { saranApi, type SaranKotakPublic } from '../../../api/saran.api';
import { DynamicSaranForm } from '../../../components/saran/DynamicSaranForm';

interface PublicPortalAspirasiModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantSlug: string;
  schoolName: string;
}

export const PublicPortalAspirasiModal: React.FC<PublicPortalAspirasiModalProps> = ({
  isOpen,
  onClose,
  tenantSlug,
  schoolName,
}) => {
  const [kotaks, setKotaks] = useState<SaranKotakPublic[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    saranApi
      .publicListKotak(tenantSlug)
      .then((list) => {
        setKotaks(list);
        if (list.length > 0) setSelectedSlug(list[0].slug);
      })
      .catch(() => setKotaks([]))
      .finally(() => setLoading(false));
  }, [isOpen, tenantSlug]);

  if (!isOpen) return null;

  const activeKotak = kotaks.find((k) => k.slug === selectedSlug) || kotaks[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
      <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-950 via-purple-950 to-slate-900 p-6 text-white relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-purple-400/20 border border-purple-300/30 flex items-center justify-center text-purple-300 shrink-0">
              <HeartHandshake className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-purple-300">
                Kotak Saran Digital (PKKS) &amp; Satgas SRA
              </span>
              <h3 className="text-lg font-extrabold text-white leading-snug">
                Kotak Aspirasi &amp; Saran Masyarakat
              </h3>
              <p className="text-xs text-purple-200/80">{schoolName}</p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 max-h-[78vh] overflow-y-auto space-y-4">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-600" /> Memuat kotak saran aktif...
            </div>
          ) : kotaks.length === 0 || !activeKotak ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Saat ini belum ada kotak saran publik yang dibuka oleh sekolah.
            </div>
          ) : (
            <>
              {kotaks.length > 1 && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Pilih Kotak Saran
                  </label>
                  <select
                    value={activeKotak.slug}
                    onChange={(e) => setSelectedSlug(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900"
                  >
                    {kotaks?.map((k) => (
                      <option key={k.id} value={k.slug}>
                        {k.nama}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <DynamicSaranForm kotak={activeKotak} mode="public" tenantSlug={tenantSlug} />
            </>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Sudah punya nomor tiket atau ingin melihat tindak lanjut publik?</span>
            <Link
              to={`/portal/${encodeURIComponent(tenantSlug)}/saran`}
              onClick={onClose}
              className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline"
            >
              <span>Buka Halaman Penuh</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
