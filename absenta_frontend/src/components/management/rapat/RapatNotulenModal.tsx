import React, { useEffect, useState } from 'react';
import { X, NotebookPen, Save, Sparkles, Printer, CheckCircle2, Calendar, MapPin, User } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import type { RapatMasterItem } from '@/api/academic/rapat.api';

interface RapatNotulenModalProps {
  isOpen: boolean;
  onClose: () => void;
  rapat: RapatMasterItem;
  isSaving?: boolean;
  onSave: (payload: { notulis?: string; notulen_hasil: string }, openBeritaAcaraAfter?: boolean) => Promise<void>;
}

const NOTULEN_TEMPLATE = `I. PEMBUKAAN
- Rapat dibuka oleh pimpinan rapat pada pukul ... WIB dengan membaca doa bersama.

II. POKOK BAHASAN & PEMAPARAN
1. ...
2. ...

III. HASIL KEPUTUSAN & TINDAK LANJUT
1. ... (PIC: ..., Target: ...)
2. ... (PIC: ..., Target: ...)

IV. PENUTUP
- Rapat ditutup pada pukul ... WIB dalam keadaan tertib dan lancar.`;

export const RapatNotulenModal: React.FC<RapatNotulenModalProps> = ({
  isOpen,
  onClose,
  rapat,
  isSaving = false,
  onSave,
}) => {
  const [notulis, setNotulis] = useState(rapat.notulis || '');
  const [notulenHasil, setNotulenHasil] = useState(rapat.notulen_hasil || '');

  useEffect(() => {
    if (isOpen) {
      setNotulis(rapat.notulis || '');
      setNotulenHasil(rapat.notulen_hasil || '');
    }
  }, [isOpen, rapat.id, rapat.notulis, rapat.notulen_hasil]);

  if (!isOpen) return null;

  const formattedDate = rapat.tanggal_rapat
    ? new Date(rapat.tanggal_rapat).toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '-';

  const handleInsertTemplate = () => {
    if (notulenHasil.trim().length > 0) {
      setNotulenHasil((prev) => `${prev.trim()}\n\n${NOTULEN_TEMPLATE}`);
    } else {
      setNotulenHasil(NOTULEN_TEMPLATE);
    }
  };

  const handleSubmit = async (openBap = false) => {
    await onSave(
      {
        notulis: notulis.trim() || undefined,
        notulen_hasil: notulenHasil.trim(),
      },
      openBap
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-amber-50 via-white to-emerald-50 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
              <NotebookPen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900">Notulasi & Hasil Keputusan Rapat</h3>
                {rapat.notulen_hasil?.trim() && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3" />
                    Tersimpan
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-slate-700 mt-0.5 line-clamp-1">{rapat.judul_rapat}</p>
              <div className="flex items-center flex-wrap gap-3 text-[11px] text-slate-500 mt-1">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {formattedDate}
                </span>
                {rapat.tempat && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {rapat.tempat}
                  </span>
                )}
                {rapat.pimpinan_rapat && (
                  <span className="inline-flex items-center gap-1">
                    <User className="w-3 h-3" />
                    Pimpinan: {rapat.pimpinan_rapat}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            title="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">Nama Notulis Rapat</label>
            <Input
              value={notulis}
              onChange={(e) => setNotulis(e.target.value)}
              placeholder="Contoh: Nama Guru / Sekretaris / Staf Notulis"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Isi Notulen & Keputusan Rapat
              </label>
              <button
                type="button"
                onClick={handleInsertTemplate}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[11px] font-semibold transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Sisipkan Kerangka Notulen</span>
              </button>
            </div>
            <textarea
              value={notulenHasil}
              onChange={(e) => setNotulenHasil(e.target.value)}
              rows={12}
              placeholder="Tuliskan jalannya rapat, pokok pembahasan, keputusan penting, serta rencana tindak lanjut di sini...&#10;&#10;Hasil notulasi ini otomatis tampil pada dokumen Berita Acara Rapat & Radar Bukti Dukung PKKS."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 leading-relaxed resize-y"
            />
            <div className="flex items-center justify-between mt-1.5 text-[11px] text-slate-400">
              <span>Otomatis tersinkron ke Berita Acara PDF & Portofolio PKKS.</span>
              <span>{notulenHasil.length} karakter</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
            Batal
          </Button>
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleSubmit(true)}
              disabled={isSaving}
              className="border-indigo-200 text-indigo-700 hover:bg-indigo-50"
            >
              <Printer className="w-4 h-4 mr-1.5" />
              Simpan & Cetak Berita Acara
            </Button>
            <Button
              type="button"
              onClick={() => void handleSubmit(false)}
              disabled={isSaving}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Save className="w-4 h-4 mr-1.5" />
              {isSaving ? 'Menyimpan...' : 'Simpan Notulasi'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
