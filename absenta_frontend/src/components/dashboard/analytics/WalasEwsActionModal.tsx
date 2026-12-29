import React, { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  HeartHandshake,
  ClipboardCheck,
  AlertTriangle,
  CheckCircle2,
  Send,
  X,
  Info,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { bpbkApi } from '@/api/bpbk.api';
import type { StudentEwsItem } from '@/api/dashboard-holistic.api';

export type WalasEwsActionMode = 'pembinaan' | 'rujuk_bk';

export interface WalasEwsActionModalProps {
  isOpen: boolean;
  mode: WalasEwsActionMode;
  student: StudentEwsItem | null;
  onClose: () => void;
  onSuccess?: () => void;
}

const PEMBINAAN_TEMPLATES = [
  'Konfirmasi & edukasi orang tua via WhatsApp/telepon terkait ketidakhadiran.',
  'Pembinaan & teguran lisan langsung oleh Wali Kelas di sekolah.',
  'Koordinasi dengan guru mapel terkait remedial nilai di bawah KKM.',
  'Pembuatan surat komitmen perbaikan kehadiran & belajar bersama siswa.',
];

function buildEwsSummaryText(student: StudentEwsItem): string {
  const parts: string[] = [];
  if (student.kbm_pct != null) parts.push(`Kehadiran KBM ${student.kbm_pct}%`);
  if (student.total_alpa > 0) parts.push(`Alpa ${student.total_alpa} hari`);
  if (student.alpa_streak >= 2) parts.push(`Streak alpa ${student.alpa_streak} hari berturut-turut`);
  if ((student.mapel_merah_count || 0) > 0) parts.push(`${student.mapel_merah_count} mapel merah`);
  if ((student.pelanggaran_poin || 0) > 0) parts.push(`Pelanggaran ${student.pelanggaran_poin} poin`);
  if (typeof student.risk_score === 'number') parts.push(`Skor EWS ${student.risk_score}/100`);
  return parts.join(' • ');
}

export const WalasEwsActionModal: React.FC<WalasEwsActionModalProps> = ({
  isOpen,
  mode,
  student,
  onClose,
  onSuccess,
}) => {
  const queryClient = useQueryClient();
  const [rujukanKe, setRujukanKe] = useState('Tim BP/BK Sekolah');
  const [alasan, setAlasan] = useState('');

  useEffect(() => {
    if (!isOpen || !student) return;
    const summary = buildEwsSummaryText(student);
    if (mode === 'pembinaan') {
      setRujukanKe('Pembinaan Wali Kelas (Tier 1)');
      setAlasan(
        `[Pembinaan Wali Kelas] Tindak lanjut awal untuk ${student.nama_siswa} (${student.kelas_nama}). ` +
        `Indikator EWS: ${summary || 'Pemantauan rutin'}.\nHasil pembinaan / komitmen: `
      );
    } else {
      setRujukanKe('Tim BP/BK Sekolah');
      setAlasan(
        `[Rujukan EWS Wali Kelas] Mohon pendampingan konseling untuk ${student.nama_siswa} (${student.kelas_nama}). ` +
        `Indikator EWS: ${summary || 'Risiko tinggi'}. ` +
        `Rekomendasi sistem: ${student.recommended_action || '-'}.`
      );
    }
  }, [isOpen, mode, student]);

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!student) throw new Error('Siswa tidak ditemukan');
      return bpbkApi.createRujukan({
        siswa_id: student.siswa_id,
        tanggal: new Date().toISOString(),
        rujukan_ke: mode === 'pembinaan' ? 'Pembinaan Wali Kelas (Tier 1)' : rujukanKe.trim() || 'Tim BP/BK Sekolah',
        alasan: alasan.trim(),
        status: mode === 'pembinaan' ? 'SELESAI' : 'DIUSULKAN',
        visibility: 'LIMITED',
      });
    },
    onSuccess: () => {
      toast.success(
        mode === 'pembinaan'
          ? `Catatan pembinaan Wali Kelas untuk ${student?.nama_siswa} berhasil disimpan.`
          : `Rujukan BK untuk ${student?.nama_siswa} berhasil dikirim ke Tim BP/BK.`
      );
      queryClient.invalidateQueries({ queryKey: ['holistic-student-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['walas-bpbk-cases'] });
      queryClient.invalidateQueries({ queryKey: ['walas-dashboard-stats'] });
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          (mode === 'pembinaan' ? 'Gagal menyimpan catatan pembinaan.' : 'Gagal mengirim rujukan ke BK.')
      );
    },
  });

  if (!isOpen || !student) return null;

  const isPembinaan = mode === 'pembinaan';
  const summaryText = buildEwsSummaryText(student);
  const hasTier1Done = (student.walas_pembinaan_count || 0) > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!alasan.trim()) {
      toast.warning(isPembinaan ? 'Isi catatan pembinaan terlebih dahulu.' : 'Isi alasan rujukan terlebih dahulu.');
      return;
    }
    submitMutation.mutate();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={cn(
            'px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between',
            isPembinaan
              ? 'bg-blue-50/70 dark:bg-blue-950/30'
              : 'bg-indigo-50/70 dark:bg-indigo-950/30'
          )}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={cn(
                'p-2 rounded-xl border',
                isPembinaan
                  ? 'bg-blue-100/80 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 border-blue-200/70 dark:border-blue-800'
                  : 'bg-indigo-100/80 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border-indigo-200/70 dark:border-indigo-800'
              )}
            >
              {isPembinaan ? <ClipboardCheck className="w-5 h-5" /> : <HeartHandshake className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                {isPembinaan ? 'Catat Pembinaan Wali Kelas (Tier 1)' : 'Rujuk Siswa ke Tim BP/BK (Tier 2–3)'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {student.nama_siswa} • {student.kelas_nama}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitMutation.isPending}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Ringkasan Sinyal EWS */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-700 dark:text-slate-200">Ringkasan Sinyal EWS 360°</span>
              {typeof student.risk_score === 'number' && (
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-black',
                    student.risk_score >= 50
                      ? 'bg-rose-600 text-white'
                      : student.risk_score >= 25
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  )}
                >
                  Skor {student.risk_score}/100
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {summaryText || 'Pemantauan indikator kehadiran & akademik'}
            </p>
          </div>

          {/* Info Berjenjang */}
          {!isPembinaan && !hasTier1Done && student.risk_level !== 'HIGH' && (
            <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Siswa ini belum tercatat memiliki <strong>Pembinaan Wali Kelas (Tier 1)</strong>. Anda tetap bisa merujuk ke BK jika diperlukan, atau catat pembinaan awal terlebih dahulu.
              </span>
            </div>
          )}

          {!isPembinaan && hasTier1Done && (
            <div className="p-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 flex items-start gap-2 text-[11px] text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>
                Sudah ada <strong>{student.walas_pembinaan_count} catatan pembinaan Wali Kelas</strong> pada periode ini. Eskalasi ke Tim BP/BK sudah sesuai prosedur berjenjang.
              </span>
            </div>
          )}

          {/* Quick Templates untuk Pembinaan Tier 1 */}
          {isPembinaan && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                Template Aksi Cepat Pembinaan:
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PEMBINAAN_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() =>
                      setAlasan((prev) =>
                        prev.includes(tpl) ? prev : `${prev.trim()}${prev.trim().endsWith(':') ? ' ' : '\n- '}${tpl}`
                      )
                    }
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-blue-950/50 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer text-left"
                  >
                    + {tpl.split('.')[0]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Tujuan Rujukan (Khusus Mode Rujuk BK) */}
          {!isPembinaan && (
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
                Tujuan Rujukan
              </label>
              <input
                type="text"
                value={rujukanKe}
                onChange={(e) => setRujukanKe(e.target.value)}
                placeholder="Contoh: Tim BP/BK Sekolah"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          )}

          {/* Catatan / Alasan */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
              {isPembinaan ? 'Catatan Hasil Pembinaan Wali Kelas' : 'Alasan & Konteks Rujukan ke BK'}
            </label>
            <textarea
              rows={4}
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              placeholder={
                isPembinaan
                  ? 'Tuliskan tindak lanjut yang dilakukan Wali Kelas dan respons siswa/orang tua...'
                  : 'Jelaskan masalah utama dan latar belakang rujukan untuk Guru BK...'
              }
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 leading-relaxed"
            />
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span>
              {isPembinaan
                ? 'Tercatat otomatis pada Timeline Profil 360° Siswa & memunculkan badge Dibina Walas.'
                : 'Terkirim langsung ke antrean Rujukan Tim BP/BK. Catatan konseling lanjutan tetap rahasia milik Guru BK.'}
            </span>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitMutation.isPending}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={submitMutation.isPending}
              className={cn(
                'gap-1.5 text-white font-bold',
                isPembinaan ? 'bg-blue-600 hover:bg-blue-700' : 'bg-indigo-600 hover:bg-indigo-700'
              )}
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {submitMutation.isPending
                  ? 'Menyimpan...'
                  : isPembinaan
                  ? 'Simpan Pembinaan'
                  : 'Kirim Rujukan ke BK'}
              </span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
