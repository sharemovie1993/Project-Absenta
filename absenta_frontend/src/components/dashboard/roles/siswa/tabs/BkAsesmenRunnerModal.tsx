import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import toast from 'react-hot-toast';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Clock,
  Save,
  Send,
  X,
  LayoutGrid,
  Sparkles,
  Check,
  AlertCircle,
} from 'lucide-react';
import {
  bkAsesmenDigitalApi,
  type StudentAttemptPayload,
  type SubmitAttemptResponse,
} from '@/api/bkAsesmenDigital.api';

interface BkAsesmenRunnerModalProps {
  isOpen: boolean;
  onClose: () => void;
  sesiId: string;
  attemptData: StudentAttemptPayload;
  onSubmitted: () => void;
}

const LIKERT_4_LABELS = [
  { value: 1, label: 'Sangat Tidak Sesuai' },
  { value: 2, label: 'Kurang Sesuai' },
  { value: 3, label: 'Sesuai' },
  { value: 4, label: 'Sangat Sesuai' },
];

const LIKERT_5_LABELS = [
  { value: 1, label: 'Sangat Tidak Setuju' },
  { value: 2, label: 'Tidak Setuju' },
  { value: 3, label: 'Netral / Ragu' },
  { value: 4, label: 'Setuju' },
  { value: 5, label: 'Sangat Setuju' },
];

function formatCountdown(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const BkAsesmenRunnerModal: React.FC<BkAsesmenRunnerModalProps> = ({
  isOpen,
  onClose,
  sesiId,
  attemptData,
  onSubmitted,
}) => {
  const questions = useMemo(() => attemptData.questions || [], [attemptData.questions]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | number | boolean>>(
    () => (attemptData.attempt.answers_json || {}) as Record<string, string | number | boolean>
  );
  const [savingState, setSavingState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [showNavDrawer, setShowNavDrawer] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<SubmitAttemptResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(attemptData.remaining_seconds);

  const pendingPatchRef = useRef<Record<string, string | number | boolean>>({});
  const debounceTimerRef = useRef<number | null>(null);
  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setAnswers((attemptData.attempt.answers_json || {}) as Record<string, string | number | boolean>);
    setCurrentIndex(0);
    setSubmittedResult(null);
    setSecondsLeft(attemptData.remaining_seconds);
    autoSubmittedRef.current = false;
  }, [isOpen, attemptData]);

  const flushPendingSave = useCallback(async () => {
    const patch = { ...pendingPatchRef.current };
    if (Object.keys(patch).length === 0) return;
    pendingPatchRef.current = {};
    setSavingState('saving');
    try {
      await bkAsesmenDigitalApi.saveAnswers(sesiId, patch);
      setSavingState('saved');
    } catch {
      // Restore patch on network hiccup so next save retries
      pendingPatchRef.current = { ...patch, ...pendingPatchRef.current };
      setSavingState('error');
    }
  }, [sesiId]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleSelectAnswer = (questionId: string, value: string | number | boolean) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    pendingPatchRef.current[questionId] = value;
    setSavingState('saving');

    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      flushPendingSave();
    }, 350);
  };

  const handleFinalSubmit = useCallback(async () => {
    if (submitting || submittedResult) return;
    setSubmitting(true);
    try {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      pendingPatchRef.current = {};
      const res = await bkAsesmenDigitalApi.submitAttempt(sesiId, answers);
      setSubmittedResult(res.data);
      setConfirmSubmitOpen(false);
      onSubmitted();
      toast.success('Asesmen BK berhasil diselesaikan!');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengumpulkan asesmen');
    } finally {
      setSubmitting(false);
    }
  }, [submitting, submittedResult, sesiId, answers, onSubmitted]);

  // Countdown timer opsional (jika durasi_menit diset)
  useEffect(() => {
    if (!isOpen || submittedResult || secondsLeft === null) return;
    if (secondsLeft <= 0) {
      if (!autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        handleFinalSubmit();
      }
      return;
    }
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [isOpen, submittedResult, secondsLeft, handleFinalSubmit]);

  const handleSafeExit = async () => {
    await flushPendingSave();
    onClose();
  };

  const answeredCount = useMemo(() => {
    return questions.filter((q) => {
      const val = answers[q.id];
      return val !== undefined && val !== null && String(val).trim() !== '';
    }).length;
  }, [questions, answers]);

  const currentQuestion = questions[currentIndex];
  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  if (!isOpen) return null;

  const content = (
    <div className="fixed inset-0 z-[120] bg-slate-50 dark:bg-slate-950 flex flex-col overflow-hidden">
      {/* Top Runner Header */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0 shadow-2xs">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-[10px] font-black text-indigo-600 border-indigo-200 shrink-0">
              {attemptData.instrumen.singkatan || attemptData.instrumen.nama}
            </Badge>
            <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
              {attemptData.sesi.judul}
            </h2>
          </div>
          {!submittedResult && (
            <div className="flex items-center gap-3 mt-1.5">
              <div className="w-32 sm:w-48 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${progressPct}%` }} />
              </div>
              <span className="text-[11px] font-bold text-slate-500">
                {answeredCount}/{questions.length} terjawab ({progressPct}%)
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                <Save className="w-3 h-3" />
                {savingState === 'saving'
                  ? 'Menyimpan...'
                  : savingState === 'error'
                  ? 'Gagal simpan sementara'
                  : 'Tersimpan otomatis'}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!submittedResult && secondsLeft !== null && (
            <div
              className={`px-2.5 py-1.5 rounded-xl font-mono text-xs font-black flex items-center gap-1.5 border ${
                secondsLeft <= 120
                  ? 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {formatCountdown(secondsLeft)}
            </div>
          )}

          {!submittedResult && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowNavDrawer((v) => !v)}
              className="lg:hidden h-8 px-2.5 text-xs"
            >
              <LayoutGrid className="w-3.5 h-3.5 mr-1" /> Nomor
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleSafeExit}
            className="h-8 px-2.5 text-xs"
          >
            <X className="w-3.5 h-3.5 sm:mr-1" />
            <span className="hidden sm:inline">{submittedResult ? 'Tutup' : 'Simpan & Keluar'}</span>
          </Button>
        </div>
      </header>

      {/* Main Content */}
      {submittedResult ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 flex items-start justify-center">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-8 space-y-5 shadow-sm my-auto">
            <div className="text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                Terima Kasih! Asesmen Telah Selesai
              </h3>
              <p className="text-xs text-slate-500">
                Jawaban Anda sudah tersimpan dengan aman dan dikirimkan ke Guru Bimbingan &amp; Konseling.
              </p>
            </div>

            {submittedResult.show_result_to_student && submittedResult.skor_detail_json ? (
              <div className="space-y-4 pt-2">
                <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> Ringkasan Profil Anda
                  </span>
                  <div className="text-base sm:text-lg font-black text-indigo-950 dark:text-indigo-100">
                    {submittedResult.hasil_ringkas}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 block">
                    Rincian Skor Per Aspek:
                  </span>
                  {submittedResult.skor_detail_json.dimensions.map((dim) => (
                    <div key={dim.kode} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{dim.label}</span>
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{dim.pct}%</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${dim.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-950 dark:text-emerald-200 space-y-1">
                  <span className="font-black uppercase tracking-wider text-[10px] text-emerald-700 dark:text-emerald-400 block">
                    Saran &amp; Rekomendasi
                  </span>
                  <p className="leading-relaxed">{submittedResult.skor_detail_json.recommendation}</p>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 text-center">
                Hasil analisis asesmen ini bersifat konfidensial dan akan ditindaklanjuti langsung oleh Guru BK sekolah Anda.
              </div>
            )}

            <div className="flex justify-center pt-2">
              <Button onClick={onClose} className="px-8 rounded-xl">
                Kembali ke Daftar Asesmen BK
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-hidden flex flex-col lg:flex-row max-w-6xl w-full mx-auto">
          {/* Question Workspace */}
          <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-5">
            {attemptData.sesi.instruksi && currentIndex === 0 && (
              <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800 text-xs text-indigo-900 dark:text-indigo-200">
                <strong className="font-extrabold">Petunjuk:</strong> {attemptData.sesi.instruksi}
              </div>
            )}

            {currentQuestion && (
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-7 space-y-6 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="text-xs font-mono font-black px-2.5 py-1">
                    Soal {currentIndex + 1} dari {questions.length}
                  </Badge>
                  {answers[currentQuestion.id] !== undefined && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                      <Check className="w-3.5 h-3.5" /> Sudah dijawab
                    </span>
                  )}
                </div>

                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-relaxed">
                  {currentQuestion.teks}
                </p>

                {/* Options */}
                <div className="space-y-2.5">
                  {currentQuestion.tipe === 'SINGLE_CHOICE' &&
                    (currentQuestion.options || []).map((opt) => {
                      const active = String(answers[currentQuestion.id] ?? '').toUpperCase() === String(opt.value).toUpperCase();
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleSelectAnswer(currentQuestion.id, opt.value)}
                          className={`w-full p-4 rounded-2xl border-2 text-left flex items-start gap-3 transition-all cursor-pointer ${
                            active
                              ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-100 shadow-xs'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-indigo-300 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-xl text-xs font-black flex items-center justify-center shrink-0 mt-0.5 ${
                              active ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {opt.value}
                          </span>
                          <span className="text-sm font-semibold leading-snug pt-0.5">{opt.label}</span>
                        </button>
                      );
                    })}

                  {currentQuestion.tipe === 'YES_NO' &&
                    [
                      { value: 'YA', label: 'Ya, sesuai / pernah saya alami' },
                      { value: 'TIDAK', label: 'Tidak, bukan kendala bagi saya' },
                    ].map((opt) => {
                      const active = String(answers[currentQuestion.id] ?? '').toUpperCase() === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleSelectAnswer(currentQuestion.id, opt.value)}
                          className={`w-full p-4 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                            active
                              ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-100'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-indigo-300 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <span className="text-sm font-bold">{opt.label}</span>
                          {active && <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0" />}
                        </button>
                      );
                    })}

                  {(currentQuestion.tipe === 'LIKERT_4' || currentQuestion.tipe === 'LIKERT_5') &&
                    (currentQuestion.tipe === 'LIKERT_5' ? LIKERT_5_LABELS : LIKERT_4_LABELS).map((opt) => {
                      const active = Number(answers[currentQuestion.id]) === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleSelectAnswer(currentQuestion.id, opt.value)}
                          className={`w-full p-3.5 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                            active
                              ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-100'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-indigo-300 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`w-7 h-7 rounded-xl text-xs font-black flex items-center justify-center shrink-0 ${
                                active ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600'
                              }`}
                            >
                              {opt.value}
                            </span>
                            <span className="text-sm font-semibold">{opt.label}</span>
                          </div>
                          {active && <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0" />}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Navigation Footer Controls */}
            <div className="flex items-center justify-between gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="rounded-xl px-4"
              >
                <ChevronLeft className="w-4 h-4 mr-1" /> Sebelumnya
              </Button>

              {currentIndex < questions.length - 1 ? (
                <Button
                  type="button"
                  onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                  className="rounded-xl px-5 bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  Berikutnya <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(true)}
                  className="rounded-xl px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  <Send className="w-4 h-4 mr-1.5" /> Selesai &amp; Kumpulkan
                </Button>
              )}
            </div>
          </main>

          {/* Desktop Question Number Sidebar / Mobile Overlay Drawer */}
          <aside
            className={`${
              showNavDrawer
                ? 'fixed inset-0 z-30 bg-black/40 flex justify-end lg:static lg:bg-transparent lg:block'
                : 'hidden lg:block'
            } lg:w-72 lg:p-6 lg:pl-0 shrink-0`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowNavDrawer(false);
            }}
          >
            <div className="w-72 max-w-[85vw] h-full lg:h-auto bg-white dark:bg-slate-900 lg:rounded-3xl border-l lg:border border-slate-200 dark:border-slate-800 p-4 space-y-4 flex flex-col">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Navigasi Nomor Soal
                </span>
                <button
                  type="button"
                  onClick={() => setShowNavDrawer(false)}
                  className="lg:hidden p-1 text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-5 gap-2 overflow-y-auto max-h-[55vh] pr-1">
                {questions.map((q, idx) => {
                  const isAnswered = answers[q.id] !== undefined && answers[q.id] !== null && String(answers[q.id]).trim() !== '';
                  const isCurrent = idx === currentIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        setCurrentIndex(idx);
                        setShowNavDrawer(false);
                      }}
                      className={`h-9 rounded-xl text-xs font-black transition-all cursor-pointer border ${
                        isCurrent
                          ? 'bg-indigo-600 text-white border-indigo-600 ring-2 ring-indigo-400/40'
                          : isAnswered
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-800 hover:border-indigo-300'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 mt-auto">
                <Button
                  type="button"
                  onClick={() => {
                    setShowNavDrawer(false);
                    setConfirmSubmitOpen(true);
                  }}
                  className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                >
                  <Send className="w-3.5 h-3.5 mr-1.5" /> Selesai &amp; Kumpulkan
                </Button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Modal Konfirmasi Kumpulkan */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center shrink-0">
                {answeredCount < questions.length ? <AlertCircle className="w-5 h-5 text-amber-600" /> : <CheckCircle2 className="w-5 h-5" />}
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-black text-slate-900 dark:text-white">
                  Kumpulkan Asesmen Sekarang?
                </h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {answeredCount < questions.length
                    ? `Masih ada ${questions.length - answeredCount} soal yang belum terjawab (${answeredCount}/${questions.length} terjawab). Anda dapat kembali mengisi atau tetap mengumpulkan.`
                    : `Semua ${questions.length} soal telah Anda jawab. Setelah dikumpulkan, jawaban tidak dapat diubah lagi.`}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => setConfirmSubmitOpen(false)}
              >
                Periksa Kembali
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={handleFinalSubmit}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {submitting ? 'Memproses Hasil...' : 'Ya, Kumpulkan'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(content, document.body);
};
