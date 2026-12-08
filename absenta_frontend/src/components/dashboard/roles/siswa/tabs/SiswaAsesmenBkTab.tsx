import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import toast from 'react-hot-toast';
import {
  ClipboardList,
  Play,
  RotateCcw,
  CheckCircle2,
  Clock,
  KeyRound,
  Eye,
  Sparkles,
  Lock,
} from 'lucide-react';
import {
  bkAsesmenDigitalApi,
  bkAsesmenDigitalQueryKeys,
  type StudentBkSessionItem,
  type StudentAttemptPayload,
} from '@/api/bkAsesmenDigital.api';
import { BkAsesmenRunnerModal } from './BkAsesmenRunnerModal';

export const SiswaAsesmenBkTab: React.FC = () => {
  const queryClient = useQueryClient();
  const [tokenPromptSession, setTokenPromptSession] = useState<StudentBkSessionItem | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [startingSesiId, setStartingSesiId] = useState<string | null>(null);

  const [runnerSessionId, setRunnerSessionId] = useState<string | null>(null);
  const [runnerData, setRunnerData] = useState<StudentAttemptPayload | null>(null);
  const [previewResultSession, setPreviewResultSession] = useState<StudentBkSessionItem | null>(null);

  const { data: res, isLoading, refetch } = useQuery({
    queryKey: bkAsesmenDigitalQueryKeys.studentSessions(),
    queryFn: () => bkAsesmenDigitalApi.getStudentSessions(),
    staleTime: 30 * 1000,
  });

  const sessions = res?.data || [];

  const handleLaunchSession = async (sesi: StudentBkSessionItem, providedToken?: string) => {
    if (sesi.wajib_token && !sesi.attempt && !providedToken) {
      setTokenInput('');
      setTokenPromptSession(sesi);
      return;
    }

    setStartingSesiId(sesi.id);
    try {
      const result = await bkAsesmenDigitalApi.startOrResumeAttempt(sesi.id, providedToken);
      setTokenPromptSession(null);
      setRunnerSessionId(sesi.id);
      setRunnerData(result.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal membuka asesmen BK');
    } finally {
      setStartingSesiId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              Asesmen Digital Bimbingan &amp; Konseling
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Isi instrumen gaya belajar, minat karir, atau angket kebutuhan siswa secara nyaman. Jawaban tersimpan otomatis.
            </p>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-400">Memuat daftar asesmen BK...</div>
      ) : sessions.length === 0 ? (
        <Card className="p-8 text-center rounded-2xl border-dashed border-slate-200 dark:border-slate-800 space-y-2">
          <ClipboardList className="w-8 h-8 text-indigo-500/50 mx-auto" />
          <h4 className="text-sm font-bold text-slate-800 dark:text-white">
            Belum Ada Asesmen BK Terjadwal
          </h4>
          <p className="text-xs text-slate-500">
            Saat Guru BK membuka angket atau asesmen untuk kelas Anda, tugasnya akan muncul di halaman ini.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {sessions.map((sesi) => {
            const isSubmitted = sesi.attempt?.status === 'SUBMITTED';
            const isInProgress = sesi.attempt?.status === 'IN_PROGRESS';
            const isDisabledBySchedule = !sesi.attempt && (sesi.schedule_state !== 'OPEN' || sesi.status !== 'ACTIVE');

            return (
              <Card
                key={sesi.id}
                className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge variant="outline" className="text-[10px] font-black text-indigo-600 border-indigo-200">
                        {sesi.instrumen.singkatan || sesi.instrumen.nama}
                      </Badge>
                      {isSubmitted ? (
                        <Badge variant="success" className="text-[10px] font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Selesai
                        </Badge>
                      ) : isInProgress ? (
                        <Badge variant="warning" className="text-[10px] font-bold">Sedang Diisi</Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] font-bold text-slate-500">Belum Diisi</Badge>
                      )}
                      {sesi.wajib_token && !sesi.attempt && (
                        <Badge variant="outline" className="text-[10px] font-bold text-amber-600 border-amber-200 flex items-center gap-0.5">
                          <KeyRound className="w-2.5 h-2.5" /> Pakai Token
                        </Badge>
                      )}
                    </div>
                    <span className="text-[11px] font-mono font-bold text-slate-400 shrink-0">
                      {sesi.instrumen.total_questions} Soal
                    </span>
                  </div>

                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                      {sesi.judul}
                    </h4>
                    {sesi.instrumen.deskripsi && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                        {sesi.instrumen.deskripsi}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-slate-500 flex-wrap">
                    {sesi.durasi_menit && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> Durasi {sesi.durasi_menit} menit
                      </span>
                    )}
                    {isInProgress && sesi.attempt && (
                      <span className="font-semibold text-amber-600">
                        Progres: {sesi.attempt.answered_count}/{sesi.attempt.total_questions} soal
                      </span>
                    )}
                  </div>

                  {isSubmitted && sesi.attempt?.hasil_ringkas && (
                    <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 font-semibold">
                      Hasil Anda: {sesi.attempt.hasil_ringkas}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                  {isSubmitted ? (
                    sesi.show_result_to_student && sesi.attempt?.skor_detail_json ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewResultSession(sesi)}
                        className="rounded-xl text-xs font-bold"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1.5" /> Lihat Rincian Hasil
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                        <Lock className="w-3 h-3" /> Hasil diterima oleh Guru BK
                      </span>
                    )
                  ) : isDisabledBySchedule ? (
                    <span className="text-[11px] font-semibold text-slate-400">
                      {sesi.schedule_state === 'UPCOMING' ? 'Belum memasuki jadwal mulai' : 'Sesi telah berakhir'}
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      disabled={startingSesiId === sesi.id}
                      onClick={() => handleLaunchSession(sesi)}
                      className="rounded-xl px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs"
                    >
                      {isInProgress ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Lanjutkan Mengisi
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 mr-1.5" /> Mulai Kerjakan
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Input Token Sesi Opsional */}
      <Modal
        isOpen={Boolean(tokenPromptSession)}
        onClose={() => setTokenPromptSession(null)}
        size="sm"
        title="Masukkan Token Sesi Asesmen BK"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!tokenPromptSession) return;
            handleLaunchSession(tokenPromptSession, tokenInput);
          }}
          className="p-4 sm:p-5 space-y-4"
        >
          <p className="text-xs text-slate-500 leading-relaxed">
            Sesi <strong>{tokenPromptSession?.judul}</strong> memerlukan kode token dari Guru BK sebelum memulai.
          </p>
          <Input
            autoFocus
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
            placeholder="KETIK TOKEN SESI"
            className="text-center font-mono font-black tracking-widest uppercase text-base"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setTokenPromptSession(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={!tokenInput.trim() || Boolean(startingSesiId)}>
              {startingSesiId ? 'Memverifikasi...' : 'Mulai Asesmen'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Detail Hasil untuk Siswa (bila show_result_to_student = true) */}
      <Modal
        isOpen={Boolean(previewResultSession)}
        onClose={() => setPreviewResultSession(null)}
        size="md"
        title={previewResultSession?.judul || 'Hasil Asesmen BK'}
      >
        {previewResultSession?.attempt?.skor_detail_json && (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 space-y-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> Ringkasan Profil Anda
              </span>
              <div className="text-base font-black text-indigo-950 dark:text-indigo-100">
                {previewResultSession.attempt.hasil_ringkas}
              </div>
            </div>

            <div className="space-y-2">
              {previewResultSession.attempt.skor_detail_json.dimensions.map((d) => (
                <div key={d.kode} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold">{d.label}</span>
                    <span className="font-mono font-bold text-indigo-600">{d.pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-indigo-600" style={{ width: `${d.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-950 dark:text-emerald-200">
              <span className="font-black block mb-1 uppercase text-[10px] text-emerald-700 dark:text-emerald-400">
                Rekomendasi
              </span>
              {previewResultSession.attempt.skor_detail_json.recommendation}
            </div>

            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setPreviewResultSession(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Runner Modal Fullscreen Ala CBT */}
      {runnerSessionId && runnerData && (
        <BkAsesmenRunnerModal
          isOpen={Boolean(runnerSessionId && runnerData)}
          onClose={() => {
            setRunnerSessionId(null);
            setRunnerData(null);
            refetch();
            queryClient.invalidateQueries({ queryKey: bkAsesmenDigitalQueryKeys.studentSessions() });
          }}
          sesiId={runnerSessionId}
          attemptData={runnerData}
          onSubmitted={() => {
            refetch();
            queryClient.invalidateQueries({ queryKey: bkAsesmenDigitalQueryKeys.studentSessions() });
          }}
        />
      )}
    </div>
  );
};
