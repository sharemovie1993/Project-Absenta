import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal, Button, Loader } from '@/components/ui';
import {
  CheckCircle2,
  Clock,
  FileText,
  PenTool,
  Save,
  Sparkles,
  AlertCircle,
  ChevronRight,
} from 'lucide-react';
import { cbtApi, cbtQueryKeys } from '@/api/cbt.api';
import { CbtContentRenderer } from '../common/CbtContentRenderer';
import toast from 'react-hot-toast';
import { cn } from '@/lib/utils';

export interface CbtEssayGradingModalProps {
  isOpen: boolean;
  onClose: () => void;
  jadwalId: string;
  siswaId: string;
  pendingSiblings?: Array<{ siswaId: string; nama: string }>;
  onSelectStudent?: (nextSiswaId: string) => void;
}

interface DraftEssayScore {
  skor: string;
  catatan: string;
}

const QUICK_PERCENTS = [
  { label: '0%', ratio: 0 },
  { label: '25%', ratio: 0.25 },
  { label: '50%', ratio: 0.5 },
  { label: '75%', ratio: 0.75 },
  { label: '100%', ratio: 1 },
];

export const CbtEssayGradingModal: React.FC<CbtEssayGradingModalProps> = ({
  isOpen,
  onClose,
  jadwalId,
  siswaId,
  pendingSiblings = [],
  onSelectStudent,
}) => {
  const queryClient = useQueryClient();
  const [draftScores, setDraftScores] = useState<Record<string, DraftEssayScore>>({});

  const {
    data: detail,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['cbt-essay-grading', jadwalId, siswaId],
    queryFn: () => cbtApi.getEssayGradingDetail(jadwalId, siswaId),
    enabled: Boolean(isOpen && jadwalId && siswaId),
  });

  useEffect(() => {
    if (!detail?.essay_items) return;
    const init: Record<string, DraftEssayScore> = {};
    detail.essay_items.forEach((item) => {
      const defaultScore =
        item.skor_manual !== null && item.skor_manual !== undefined
          ? String(item.skor_manual)
          : !item.jawaban_siswa?.trim()
            ? '0'
            : String(item.bobot_maksimal);
      init[item.soal_id] = {
        skor: defaultScore,
        catatan: item.catatan_guru || '',
      };
    });
    setDraftScores(init);
  }, [detail]);

  // Hitung simulasi nilai akhir secara live saat guru mengubah skor esai
  const liveProjection = useMemo(() => {
    if (!detail) {
      return { essayEarned: 0, essayMax: 0, projectedNilai: 0, nonEssayEarned: 0, totalBobot: 0 };
    }
    const totalBobot = detail.bobot_total || 0;
    const currentTotalEarned = detail.bobot_diperoleh || 0;

    let oldEssayEarned = 0;
    let newEssayEarned = 0;
    let essayMax = 0;

    detail.essay_items.forEach((e) => {
      essayMax += Number(e.bobot_maksimal) || 0;
      oldEssayEarned += Number(e.skor_manual || 0);
      const rawDraft = parseFloat(draftScores[e.soal_id]?.skor ?? '0');
      const clamped = Number.isFinite(rawDraft)
        ? Math.min(Math.max(0, rawDraft), e.bobot_maksimal)
        : 0;
      newEssayEarned += clamped;
    });

    const nonEssayEarned = Math.max(0, currentTotalEarned - oldEssayEarned);
    const projectedEarned = nonEssayEarned + newEssayEarned;
    const projectedNilai =
      totalBobot > 0 ? Math.round(((projectedEarned / totalBobot) * 100 + Number.EPSILON) * 100) / 100 : 0;

    return {
      essayEarned: Math.round((newEssayEarned + Number.EPSILON) * 100) / 100,
      essayMax: Math.round((essayMax + Number.EPSILON) * 100) / 100,
      nonEssayEarned: Math.round((nonEssayEarned + Number.EPSILON) * 100) / 100,
      totalBobot: Math.round((totalBobot + Number.EPSILON) * 100) / 100,
      projectedNilai,
    };
  }, [detail, draftScores]);

  const nextPendingStudent = useMemo(() => {
    return pendingSiblings.find((s) => s.siswaId !== siswaId) || null;
  }, [pendingSiblings, siswaId]);

  const saveMutation = useMutation({
    mutationFn: async (moveNextAfterSave: boolean) => {
      if (!detail) throw new Error('Data esai belum siap');
      const grades =
        detail.essay_items?.map((item) => {
          const parsed = parseFloat(draftScores[item.soal_id]?.skor ?? '0');
          const safeSkor = Number.isFinite(parsed)
            ? Math.min(Math.max(0, parsed), item.bobot_maksimal)
            : 0;
          const catatan = (draftScores[item.soal_id]?.catatan || '').trim();
          return {
            soal_id: item.soal_id,
            skor_manual: safeSkor,
            catatan_guru: catatan || null,
          };
        }) || [];

      const res = await cbtApi.gradeEssayAnswers(jadwalId, siswaId, grades);
      return { res, moveNextAfterSave };
    },
    onSuccess: async ({ res, moveNextAfterSave }) => {
      toast.success(
        `Nilai esai tersimpan! Nilai Akhir: ${Number(res.nilai_akhir).toFixed(1)}`
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: cbtQueryKeys.pesertaList(jadwalId),
          exact: false,
          refetchType: 'all',
        }),
        queryClient.invalidateQueries({
          queryKey: cbtQueryKeys.jadwalDetail(jadwalId),
          exact: false,
        }),
        queryClient.invalidateQueries({
          queryKey: ['cbt-essay-grading', jadwalId, siswaId],
        }),
      ]);

      if (moveNextAfterSave && nextPendingStudent && onSelectStudent) {
        onSelectStudent(nextPendingStudent.siswaId);
      } else {
        onClose();
      }
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan skor esai');
    },
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="4xl"
      title="Panel Koreksi Soal Uraian / Esai Siswa"
    >
      <div className="flex flex-col max-h-[84vh] overflow-hidden text-slate-800 dark:text-slate-100">
        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <Loader size="lg" className="text-indigo-600" />
            <p className="text-xs font-bold text-slate-500">Memuat lembar jawaban uraian siswa...</p>
          </div>
        ) : isError || !detail ? (
          <div className="py-12 px-6 text-center space-y-3">
            <AlertCircle size={32} className="mx-auto text-rose-500" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Gagal memuat data jawaban esai peserta.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => refetch()}
              className="text-xs font-bold"
            >
              Coba Lagi
            </Button>
          </div>
        ) : (
          <>
            {/* ── HEADER RINGKASAN SISWA & PROYEKSI NILAI REAL-TIME ── */}
            <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-black text-slate-900 dark:text-white truncate">
                    {detail.siswa?.nama_lengkap || 'Peserta Ujian'}
                  </span>
                  {detail.siswa?.nama_kelas && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      {detail.siswa.nama_kelas}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  NIS: {detail.siswa?.nis || '-'} • {detail.nama_sesi} ({detail.essay_items.length} Butir Uraian)
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                <div className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Skor Objektif + Esai
                  </span>
                  <span className="font-mono font-black text-slate-800 dark:text-slate-100">
                    {liveProjection.nonEssayEarned} + {liveProjection.essayEarned} / {liveProjection.totalBobot} Poin
                  </span>
                </div>

                <div className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white shadow-xs text-right">
                  <span className="text-[10px] font-bold text-indigo-100 block uppercase">
                    Proyeksi Nilai Murni
                  </span>
                  <span className="font-mono text-base font-black leading-tight">
                    {liveProjection.projectedNilai.toFixed(1)}
                  </span>
                </div>
              </div>
            </div>

            {/* ── DAFTAR BUTIR SOAL URAIAN ── */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 bg-slate-100/60 dark:bg-slate-950/60">
              {detail.essay_items.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                  Tidak ada butir soal bertipe Uraian / Esai pada bank soal sesi ini.
                </div>
              ) : (
                detail.essay_items?.map((item) => {
                  const draft = draftScores[item.soal_id] || { skor: '0', catatan: '' };
                  const numericDraft = parseFloat(draft.skor);
                  const hasAnswer = Boolean(item.jawaban_siswa && item.jawaban_siswa.trim().length > 0);
                  const wordCount = hasAnswer
                    ? item.jawaban_siswa.trim().split(/\s+/).filter(Boolean).length
                    : 0;

                  return (
                    <div
                      key={item.soal_id}
                      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3.5 shadow-2xs"
                    >
                      {/* Header Nomor & Status Koreksi */}
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-lg bg-indigo-600 text-white text-xs font-black">
                            Soal #{item.nomor_urut}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                            Uraian / Esai
                          </span>
                          {item.skor_manual !== null && item.skor_manual !== undefined ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                              <CheckCircle2 size={11} /> Sudah Dinilai
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-800">
                              <Clock size={11} /> Menunggu Koreksi
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300">
                          Bobot Maksimal: <strong>{item.bobot_maksimal}</strong> Poin
                        </span>
                      </div>

                      {/* Pertanyaan */}
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
                        <CbtContentRenderer
                          content={item.konten_pertanyaan}
                          imageUrl={item.gambar_stimulus_url}
                          imageAlt={`Stimulus Soal ${item.nomor_urut}`}
                          className="text-xs sm:text-sm text-slate-800 dark:text-slate-200"
                        />
                      </div>

                      {/* Rubrik / Pedoman Penskoran Guru */}
                      {item.pedoman_penskoran && item.pedoman_penskoran !== '-' && (
                        <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/70 space-y-1">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                            <Sparkles size={12} />
                            <span>Pedoman Penskoran / Rubrik Kunci Guru:</span>
                          </div>
                          <p className="text-xs text-emerald-950 dark:text-emerald-100 whitespace-pre-wrap leading-relaxed">
                            {item.pedoman_penskoran}
                          </p>
                        </div>
                      )}

                      {/* Jawaban Uraian Siswa */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                            <FileText size={13} />
                            <span>Jawaban Siswa:</span>
                          </span>
                          {hasAnswer && (
                            <span className="text-slate-400 font-mono text-[10px]">
                              {wordCount} kata • {item.jawaban_siswa.length} karakter
                            </span>
                          )}
                        </div>

                        {hasAnswer ? (
                          <div className="p-3.5 rounded-xl bg-indigo-50/40 dark:bg-indigo-950/20 border-2 border-indigo-200/80 dark:border-indigo-800/60 text-xs sm:text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words leading-relaxed">
                            {item.jawaban_siswa}
                          </div>
                        ) : (
                          <div className="p-3 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-dashed border-rose-300 dark:border-rose-800 text-xs italic text-rose-600 dark:text-rose-400">
                            Siswa tidak menuliskan jawaban pada butir soal uraian ini (Kosong — otomatis bernilai 0).
                          </div>
                        )}
                      </div>

                      {/* Input Skor Guru & Tombol Cepat Persentase */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                        <div className="md:col-span-7 space-y-1.5">
                          <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                            <PenTool size={12} className="text-indigo-600" />
                            <span>Skor Diberikan (0 s.d. {item.bobot_maksimal} Poin):</span>
                          </label>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <input
                              type="number"
                              min={0}
                              max={item.bobot_maksimal}
                              step="0.25"
                              value={draft.skor}
                              onChange={(e) =>
                                setDraftScores((prev) => ({
                                  ...prev,
                                  [item.soal_id]: {
                                    ...draft,
                                    skor: e.target.value,
                                  },
                                }))
                              }
                              className="w-24 px-3 py-1.5 rounded-xl border-2 border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 font-mono text-sm font-black text-indigo-700 dark:text-indigo-300 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                            />
                            {QUICK_PERCENTS?.map((qp) => {
                              const targetVal =
                                Math.round((item.bobot_maksimal * qp.ratio + Number.EPSILON) * 100) /
                                100;
                              const isActive =
                                Number.isFinite(numericDraft) &&
                                Math.abs(numericDraft - targetVal) < 0.01;
                              return (
                                <button
                                  key={qp.label}
                                  type="button"
                                  onClick={() =>
                                    setDraftScores((prev) => ({
                                      ...prev,
                                      [item.soal_id]: {
                                        ...draft,
                                        skor: String(targetVal),
                                      },
                                    }))
                                  }
                                  className={cn(
                                    'px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer',
                                    isActive
                                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                  )}
                                >
                                  {qp.label} ({targetVal})
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="md:col-span-5 space-y-1.5">
                          <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                            Catatan Koreksi Guru (Opsional):
                          </label>
                          <input
                            type="text"
                            value={draft.catatan}
                            onChange={(e) =>
                              setDraftScores((prev) => ({
                                ...prev,
                                [item.soal_id]: {
                                  ...draft,
                                  catatan: e.target.value,
                                },
                              }))
                            }
                            placeholder="Catatan umpan balik singkat..."
                            className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* ── FOOTER SIMPAN & LANJUT KE SISWA BERIKUTNYA ── */}
            <div className="p-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="text-[11px] text-slate-500">
                {pendingSiblings.length > 1 ? (
                  <span>
                    Tersisa <strong className="text-amber-600">{pendingSiblings.length}</strong> siswa dengan esai menunggu koreksi pada sesi ini.
                  </span>
                ) : (
                  <span>Nilai akhir CBT otomatis dikalkulasi ulang secara proporsional berbobot.</span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={saveMutation.isPending}
                  className="text-xs font-bold rounded-xl cursor-pointer"
                >
                  Tutup
                </Button>

                {nextPendingStudent && onSelectStudent && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saveMutation.isPending}
                    onClick={() => saveMutation.mutate(true)}
                    className="border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/30 hover:bg-indigo-100 text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                  >
                    <Save size={13} />
                    <span>Simpan &amp; Lanjut ({nextPendingStudent.nama.split(' ')[0]})</span>
                    <ChevronRight size={14} />
                  </Button>
                )}

                <Button
                  type="button"
                  disabled={saveMutation.isPending}
                  onClick={() => saveMutation.mutate(false)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 rounded-xl cursor-pointer flex items-center gap-1.5"
                >
                  <Save size={14} />
                  <span>{saveMutation.isPending ? 'Menyimpan...' : 'Simpan Nilai Esai'}</span>
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
