import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { GitMerge, X, AlertTriangle, CheckCircle2, Loader2, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { cbtApi } from '@/api/cbt.api';
import type { CbtJadwalUjian } from '@/types/cbt.types';
import { formatLocalTimeFromISO, getTimezone, getTimezoneLabel } from '@/utils/attendance/time';

export interface CbtMergeRemedialModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: CbtJadwalUjian[];
  onMerged: () => void;
}

export const CbtMergeRemedialModal: React.FC<CbtMergeRemedialModalProps> = ({
  isOpen,
  onClose,
  sessions,
  onMerged,
}) => {
  const [targetId, setTargetId] = useState<string>('');
  const [sourceId, setSourceId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || sessions.length < 2) return;
    // Prioritaskan sesi dengan peserta terbanyak sebagai Target default
    const sorted = [...sessions].sort(
      (a, b) => (b._count?.Peserta ?? 0) - (a._count?.Peserta ?? 0)
    );
    setTargetId(sorted[0].id);
    setSourceId(sorted[1].id);
  }, [isOpen, sessions]);

  if (!isOpen || sessions.length < 2) return null;

  const tzLabel = getTimezoneLabel(getTimezone());

  const formatSessionSummary = (s: CbtJadwalUjian) => {
    const startTime = formatLocalTimeFromISO(s.tanggal_mulai);
    const peserta = s._count?.Peserta ?? 0;
    const selesai = (s as any)._pesertaStats?.finished ?? 0;
    return `${s.nama_sesi} • ${startTime} ${tzLabel} (${selesai}/${peserta} selesai • ${s.status})`;
  };

  const handleConfirmMerge = async () => {
    if (!targetId || !sourceId || targetId === sourceId) {
      toast.error('Pilih dua sesi remedial yang berbeda untuk digabungkan.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await cbtApi.mergeRemedialSessions(targetId, sourceId);
      toast.success(
        `Sesi berhasil digabungkan! ${res.moved_count} peserta dipindahkan, ${res.upgraded_count} nilai lebih tinggi dipakai. Total peserta sekarang: ${res.total_peserta_target}.`
      );
      onMerged();
      onClose();
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Gagal menggabungkan sesi remedial.';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[10000] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <GitMerge className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Gabungkan (Merge) Sesi Remedial Duplikat
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Satukan peserta &amp; hasil pengerjaan dari 2 sesi remedial kembar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                1. Sesi Tujuan (Dipertahankan)
              </label>
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 text-slate-900 dark:text-white font-medium"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatSessionSummary(s)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-center text-slate-400">
              <ArrowRight className="w-4 h-4 rotate-90" />
            </div>

            <div>
              <label className="block text-xs font-bold text-rose-700 dark:text-rose-400 mb-1">
                2. Sesi Duplikat (Digabung lalu Dihapus)
              </label>
              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/20 text-slate-900 dark:text-white font-medium"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatSessionSummary(s)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 space-y-1.5 text-[11px] text-indigo-900 dark:text-indigo-200">
            <div className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              Aturan Penggabungan Otomatis:
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-indigo-800/90 dark:text-indigo-300/90">
              <li>Siswa yang hanya mengerjakan di sesi duplikat akan dipindahkan utuh (beserta jawaban &amp; skor) ke sesi tujuan.</li>
              <li>Jika ada siswa yang mengerjakan di keduanya, sistem otomatis menyimpan <strong>status terbaik &amp; nilai tertinggi</strong>.</li>
              <li>Daftar kelas &amp; siswa terdaftar dari kedua sesi akan digabungkan, lalu sesi duplikat dihapus.</li>
            </ul>
          </div>

          {targetId === sourceId && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Sesi tujuan dan sesi duplikat tidak boleh sama.</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
            className="text-xs rounded-xl"
          >
            Batal
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirmMerge}
            disabled={isSubmitting || !targetId || !sourceId || targetId === sourceId}
            className="text-xs font-bold rounded-xl gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {isSubmitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <GitMerge className="w-3.5 h-3.5" />
            )}
            <span>Gabungkan Sesi</span>
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
};
