import React, { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  classroomApi,
  type ClassroomStreamItem,
} from '@/api/classroom.api';
import { formatDateTime } from '@/utils/date.utils';
import { cn, resolveMediaUrl } from '@/lib/utils';

export interface ClassroomBookQuizModalProps {
  item: ClassroomStreamItem | null;
  isGuru: boolean;
  isArchiveMode?: boolean;
  onClose: () => void;
}

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'] as const;

export const ClassroomBookQuizModal: React.FC<ClassroomBookQuizModalProps> = ({
  item,
  isGuru,
  isArchiveMode = false,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const [fontScale, setFontScale] = useState<number>(1);
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const existing = item?.my_submission?.quiz_answers_json;
    return existing && typeof existing === 'object' ? { ...existing } : {};
  });

  const questions = useMemo(() => item?.quiz_questions || [], [item]);
  const imageAttachments = useMemo(
    () =>
      (item?.lampiran || []).filter(
        (a) => a.tipe === 'FILE' && /\.(png|jpe?g|webp|gif)$/i.test(String(a.url || '').split('?')[0])
      ),
    [item]
  );

  const alreadySubmitted = Boolean(!isGuru && item?.my_submission);
  const readOnly = isGuru || isArchiveMode || alreadySubmitted;

  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;

  const submitMutation = useMutation({
    mutationFn: () => classroomApi.submitAssignment(item!.id, { quiz_answers: answers }),
    onSuccess: (resp) => {
      const ag = resp?.data?.auto_grade;
      if (ag) {
        toast.success(`Jawaban terkumpul! Nilai otomatis: ${ag.score} (${ag.correct}/${ag.total} benar).`);
      } else {
        toast.success('Jawaban Pilihan Ganda berhasil dikumpulkan.');
      }
      queryClient.invalidateQueries({ queryKey: ['classroom-stream'] });
      queryClient.invalidateQueries({ queryKey: ['classroom-my-courses'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal mengumpulkan jawaban PG.');
    },
  });

  if (!item) return null;

  return (
    <div className="fixed inset-0 z-[155] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5">
      <div className="bg-[#fdfbf7] dark:bg-slate-900 w-full max-w-4xl max-h-[92vh] rounded-3xl shadow-2xl border border-amber-200/70 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Header Gaya Buku Bacaan / LKS */}
        <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-black uppercase">
                  Lembar Bacaan &amp; Latihan PG
                </span>
                <span className="text-[10.5px] font-bold text-slate-400">
                  {questions.length} Soal &bull; Skor Maks {item.skor_maksimal}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                {item.judul}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center bg-slate-100 dark:bg-slate-800 rounded-xl p-0.5 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setFontScale((s) => Math.max(0.85, Number((s - 0.1).toFixed(2))))}
                className="px-2 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                title="Perkecil huruf"
              >
                A-
              </button>
              <span className="px-1.5 text-[10px] font-mono font-bold text-slate-400">
                {Math.round(fontScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setFontScale((s) => Math.min(1.35, Number((s + 0.1).toFixed(2))))}
                className="px-2 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                title="Perbesar huruf"
              >
                A+
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Tutup lembar latihan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Konten Utama Gaya Halaman Buku */}
        <div
          className="flex-1 overflow-y-auto px-5 sm:px-9 py-6 space-y-6"
          style={{ fontSize: `${fontScale * 100}%` }}
        >
          {/* Banner Hasil Auto-Grade jika siswa sudah mengumpulkan */}
          {alreadySubmitted && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-sm font-black text-emerald-900 dark:text-emerald-200">
                    Latihan Selesai &amp; Dinilai Otomatis
                  </p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">
                    {item.my_submission?.feedback_guru || 'Jawaban Anda telah tersimpan di Classroom.'}
                  </p>
                </div>
              </div>
              <span className="px-4 py-1.5 rounded-2xl bg-emerald-600 text-white text-base font-black self-start sm:self-auto">
                Nilai: {item.my_submission?.nilai ?? 0}
              </span>
            </div>
          )}

          {/* Bagian 1: Teks Bacaan & Ilustrasi Foto (Gaya Buku) */}
          {(item.deskripsi || imageAttachments.length > 0) && (
            <article className="bg-white dark:bg-slate-900/90 rounded-3xl border border-amber-200/70 dark:border-slate-800 p-5 sm:p-7 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-amber-100 dark:border-slate-800 pb-2.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  Bahan Bacaan &amp; Petunjuk
                </span>
                {item.tenggat_waktu && (
                  <span className="text-[11px] font-bold text-slate-400">
                    Tenggat: {formatDateTime(item.tenggat_waktu)}
                  </span>
                )}
              </div>

              {item.deskripsi && (
                <div className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap font-serif">
                  {item.deskripsi}
                </div>
              )}

              {imageAttachments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {imageAttachments.map((img, i) => (
                    <figure
                      key={i}
                      className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    >
                      <img
                        src={resolveMediaUrl(img.url)}
                        alt={img.nama}
                        className="w-full max-h-72 object-contain"
                      />
                      <figcaption className="px-3 py-1.5 text-[10.5px] font-semibold text-slate-500 text-center border-t border-slate-100 dark:border-slate-800">
                        {img.nama}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </article>
          )}

          {/* Bagian 2: Soal Pilihan Ganda Bernomor */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-400 flex items-center gap-1.5">
                <ClipboardList className="w-4 h-4" />
                Latihan Pilihan Ganda ({questions.length} Soal)
              </h4>
              {!readOnly && (
                <span className="text-xs font-bold text-slate-500">
                  Terjawab: <strong className="text-indigo-600">{answeredCount}</strong> / {questions.length}
                </span>
              )}
            </div>

            {questions.map((q, idx) => {
              const chosen = alreadySubmitted
                ? item.my_submission?.quiz_answers_json?.[q.id] || answers[q.id]
                : answers[q.id];
              const showKey = isGuru || alreadySubmitted;
              const isCorrect = showKey && q.kunci && chosen === q.kunci;

              return (
                <div
                  key={q.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <span className="w-7 h-7 rounded-xl bg-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <p className="text-sm font-bold text-slate-900 dark:text-white leading-relaxed flex-1 whitespace-pre-wrap">
                      {q.pertanyaan}
                    </p>
                    {alreadySubmitted && (
                      isCorrect ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
                      )
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2 pl-0 sm:pl-10">
                    {OPTION_KEYS.map((key) => {
                      const optText = q.opsi?.[key];
                      if (!optText) return null;
                      const isSelected = chosen === key;
                      const isKeyOption = showKey && q.kunci === key;

                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={readOnly}
                          onClick={() => !readOnly && setAnswers((prev) => ({ ...prev, [q.id]: key }))}
                          className={cn(
                            'w-full text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-all flex items-start gap-2.5',
                            readOnly ? 'cursor-default' : 'cursor-pointer',
                            isKeyOption
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 text-emerald-900 dark:text-emerald-200 font-bold'
                              : isSelected && alreadySubmitted && !isKeyOption
                              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 text-rose-900 dark:text-rose-200 font-bold'
                              : isSelected
                              ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-500 text-indigo-900 dark:text-indigo-200 font-bold ring-1 ring-indigo-500/30'
                              : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-300'
                          )}
                        >
                          <span
                            className={cn(
                              'w-6 h-6 rounded-lg text-[11px] font-black flex items-center justify-center shrink-0',
                              isKeyOption
                                ? 'bg-emerald-600 text-white'
                                : isSelected && alreadySubmitted && !isKeyOption
                                ? 'bg-rose-600 text-white'
                                : isSelected
                                ? 'bg-indigo-600 text-white'
                                : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'
                            )}
                          >
                            {key}
                          </span>
                          <span className="flex-1 leading-relaxed">{optText}</span>
                        </button>
                      );
                    })}
                  </div>

                  {showKey && q.pembahasan && (
                    <div className="sm:ml-10 p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200">
                      <strong>Pembahasan:</strong> {q.pembahasan}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Sticky Footer Aksi */}
        <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs font-bold text-slate-500">
            {isGuru
              ? 'Pratinjau Lembar Bacaan & Kunci Jawaban (Mode Guru)'
              : alreadySubmitted
              ? `Nilai Anda: ${item.my_submission?.nilai ?? 0} / ${item.skor_maksimal}`
              : `${answeredCount} dari ${questions.length} soal terjawab`}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Tutup
            </button>
            {!readOnly && (
              <button
                type="button"
                disabled={submitMutation.isPending || answeredCount < questions.length}
                onClick={() => submitMutation.mutate()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Send className="w-3.5 h-3.5" />
                {submitMutation.isPending ? 'Menilai...' : 'Kumpulkan & Lihat Nilai'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
