import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CheckCircle2, ExternalLink, RefreshCw, Save, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { classroomApi, type ClassroomSubmissionRosterRow } from '@/api/classroom.api';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { formatDateTime } from '@/utils/date.utils';
import { cn } from '@/lib/utils';

export interface ClassroomGradingDrawerProps {
  itemId: string | null;
  onClose: () => void;
}

export const ClassroomGradingDrawer: React.FC<ClassroomGradingDrawerProps> = ({ itemId, onClose }) => {
  const queryClient = useQueryClient();
  const [selectedSiswaId, setSelectedSiswaId] = useState<string | null>(null);
  const [scoreInput, setScoreInput] = useState('');
  const [feedbackInput, setFeedbackInput] = useState('');
  const [syncSlot, setSyncSlot] = useState<number>(1);

  const { data: res, isLoading } = useQuery({
    queryKey: ['classroom-submissions', itemId],
    queryFn: () => classroomApi.getItemSubmissions(itemId!),
    enabled: Boolean(itemId),
  });

  const data = res?.data;
  const roster = data?.roster || [];
  const activeRow: ClassroomSubmissionRosterRow | null =
    roster.find((r) => r.siswa_id === selectedSiswaId) ||
    roster.find((r) => r.submission_id) ||
    roster[0] ||
    null;

  const selectRow = (r: ClassroomSubmissionRosterRow) => {
    setSelectedSiswaId(r.siswa_id);
    setScoreInput(r.nilai != null ? String(r.nilai) : '');
    setFeedbackInput(r.feedback_guru || '');
  };

  const gradeMutation = useMutation({
    mutationFn: (payload: { submissionId: string; status: 'DINILAI' | 'DIKEMBALIKAN' }) =>
      classroomApi.gradeSubmission(payload.submissionId, {
        nilai: scoreInput !== '' ? Number(scoreInput) : null,
        feedback_guru: feedbackInput,
        status: payload.status,
      }),
    onSuccess: () => {
      toast.success('Nilai & catatan berhasil disimpan.');
      queryClient.invalidateQueries({ queryKey: ['classroom-submissions', itemId] });
      queryClient.invalidateQueries({ queryKey: ['classroom-stream'] });
      queryClient.invalidateQueries({ queryKey: ['classroom-my-courses'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan nilai.');
    },
  });

  const syncMutation = useMutation({
    mutationFn: () => classroomApi.syncItemToRapor(itemId!, syncSlot),
    onSuccess: (resp) => {
      const cnt = resp?.data?.synced_count || 0;
      toast.success(`${cnt} nilai siswa berhasil disinkronkan ke Sumatif ${syncSlot} Buku Nilai.`);
      queryClient.invalidateQueries({ queryKey: ['classroom-submissions', itemId] });
      queryClient.invalidateQueries({ queryKey: ['classroom-stream'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyinkronkan ke Buku Nilai.');
    },
  });

  const remindMutation = useMutation({
    mutationFn: () => classroomApi.remindUnsubmitted(itemId!, 'BOTH'),
    onSuccess: (resp) => {
      const d = resp?.data;
      if (!d || d.total_unsubmitted === 0) {
        toast.success('Seluruh siswa sudah mengumpulkan tugas ini.');
        return;
      }
      toast.success(
        `Pengingat WA dijadwalkan untuk ${d.queued_count} nomor (${d.total_unsubmitted} siswa belum kumpul${
          d.skipped_no_phone > 0 ? `, ${d.skipped_no_phone} tanpa nomor HP` : ''
        }).`
      );
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal mengirim pengingat WA.');
    },
  });

  if (!itemId) return null;

  const unsubmittedCount = data?.summary
    ? Math.max(0, data.summary.total_siswa - data.summary.submitted)
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-6xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
              Penilaian Tugas: {data?.item.judul || 'Memuat...'}
            </h3>
            {data?.summary && (
              <p className="text-[11px] text-slate-500">
                Terkumpul {data.summary.submitted}/{data.summary.total_siswa} &bull; Dinilai {data.summary.graded} &bull; Terlambat {data.summary.late}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {unsubmittedCount > 0 && (
              <button
                type="button"
                disabled={remindMutation.isPending}
                onClick={() => remindMutation.mutate()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                title="Kirim notifikasi pengingat WA ke siswa & orang tua yang belum mengumpulkan"
              >
                <BellRing className="w-3 h-3" />
                {remindMutation.isPending ? 'Mengirim...' : `Ingatkan (${unsubmittedCount})`}
              </button>
            )}
            <select
              value={syncSlot}
              onChange={(e) => setSyncSlot(Number(e.target.value))}
              className="text-[11px] font-bold px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value={1}>SUM 1</option>
              <option value={2}>SUM 2</option>
              <option value={3}>SUM 3</option>
              <option value={4}>SUM 4</option>
            </select>
            <button
              type="button"
              disabled={syncMutation.isPending || (data?.summary.graded || 0) === 0}
              onClick={() => syncMutation.mutate()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-40"
              title="Salin seluruh nilai yang sudah dinilai ke Buku Nilai Rapor"
            >
              <RefreshCw className={cn('w-3 h-3', syncMutation.isPending && 'animate-spin')} />
              Sinkron ke Rapor
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-400">Memuat daftar pengumpulan...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-0 overflow-y-auto md:overflow-hidden">
            {/* Left Roster */}
            <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-slate-100 dark:border-slate-800 overflow-y-auto max-h-52 md:max-h-none divide-y divide-slate-100 dark:divide-slate-800">
              {roster.map((r) => {
                const isSelected = activeRow?.siswa_id === r.siswa_id;
                return (
                  <button
                    key={r.siswa_id}
                    type="button"
                    onClick={() => selectRow(r)}
                    className={cn(
                      'w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-indigo-50/80 dark:bg-indigo-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <PersonPhoto name={r.nama_siswa} foto={r.foto} variant="circle" size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {r.nama_siswa}
                        </p>
                        <p className="text-[10px] text-slate-400">{r.nis || '-'}</p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0',
                        r.status === 'DINILAI'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : r.status === 'DISERAHKAN'
                          ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                          : r.status === 'TERLAMBAT'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                      )}
                    >
                      {r.status === 'DINILAI' && r.nilai != null
                        ? `${r.nilai}`
                        : r.status === 'BELUM_KUMPUL'
                        ? 'Belum'
                        : r.status}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Right Inspector & Grading Form */}
            <div className="md:col-span-7 p-4 overflow-y-auto space-y-4">
              {!activeRow ? (
                <p className="text-xs text-slate-400">Pilih siswa di daftar sebelah kiri.</p>
              ) : !activeRow.submission_id ? (
                <div className="py-10 text-center space-y-1">
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{activeRow.nama_siswa}</p>
                  <p className="text-xs text-slate-400">Siswa ini belum mengumpulkan tugas.</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PersonPhoto name={activeRow.nama_siswa} foto={activeRow.foto} variant="circle" size="md" />
                      <div className="min-w-0">
                        <h4 className="text-sm font-black text-slate-800 dark:text-slate-100 truncate">
                          {activeRow.nama_siswa}
                        </h4>
                        <p className="text-[11px] text-slate-400">
                          Dikumpulkan: {activeRow.submitted_at ? formatDateTime(activeRow.submitted_at) : '-'}
                        </p>
                      </div>
                    </div>
                    {activeRow.status === 'DINILAI' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                        <CheckCircle2 className="w-3 h-3" /> Sudah Dinilai
                      </span>
                    )}
                  </div>

                  {activeRow.jawaban_teks && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                      {activeRow.jawaban_teks}
                    </div>
                  )}

                  {activeRow.lampiran.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-slate-500 uppercase">Lampiran Jawaban:</span>
                      <div className="flex flex-wrap gap-2">
                        {activeRow.lampiran.map((att, idx) => (
                          <a
                            key={idx}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{att.nama}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Form Nilai */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <div className="w-32">
                        <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                          Nilai (0–{data?.item.skor_maksimal || 100})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={data?.item.skor_maksimal || 100}
                          value={scoreInput}
                          onChange={(e) => setScoreInput(e.target.value)}
                          placeholder="85"
                          className="w-full text-sm font-black px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                        />
                      </div>
                      <div className="flex-1">
                        <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                          Catatan / Feedback Guru
                        </label>
                        <input
                          type="text"
                          value={feedbackInput}
                          onChange={(e) => setFeedbackInput(e.target.value)}
                          placeholder="Bagus, pertahankan kerapian langkah kerja..."
                          className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={gradeMutation.isPending}
                        onClick={() =>
                          gradeMutation.mutate({ submissionId: activeRow.submission_id!, status: 'DIKEMBALIKAN' })
                        }
                        className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-bold cursor-pointer"
                      >
                        Minta Revisi
                      </button>
                      <button
                        type="button"
                        disabled={gradeMutation.isPending}
                        onClick={() =>
                          gradeMutation.mutate({ submissionId: activeRow.submission_id!, status: 'DINILAI' })
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Simpan Nilai
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
