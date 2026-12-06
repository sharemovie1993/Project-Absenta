import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareHeart, Send, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  refleksiKelasApi,
  type RefleksiKelasStudentPrompt,
} from '@/api/dashboard-holistic.api';
import { cn } from '@/lib/utils';

type PemahamanVal = 'PAHAM' | 'CUKUP' | 'BINGUNG';
type RitmeVal = 'PAS' | 'CEPAT' | 'BUTUH_CONTOH';
type SuasanaVal = 'NYAMAN' | 'CUKUP' | 'TEGANG';

export const StudentRefleksiKelasCard: React.FC = React.memo(() => {
  const queryClient = useQueryClient();
  const [activePromptId, setActivePromptId] = useState<string | null>(null);
  const [pemahaman, setPemahaman] = useState<PemahamanVal>('PAHAM');
  const [ritme, setRitme] = useState<RitmeVal>('PAS');
  const [suasana, setSuasana] = useState<SuasanaVal>('NYAMAN');
  const [saran, setSaran] = useState('');

  const { data: res } = useQuery({
    queryKey: ['student-refleksi-kelas-pending'],
    queryFn: () => refleksiKelasApi.getStudentPending(),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const submitMutation = useMutation({
    mutationFn: (promptId: string) =>
      refleksiKelasApi.submitResponse({
        prompt_id: promptId,
        pemahaman,
        ritme,
        suasana,
        saran_teks: saran.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Terima kasih! Refleksi anonim Anda sudah terkirim.');
      setActivePromptId(null);
      setSaran('');
      queryClient.invalidateQueries({ queryKey: ['student-refleksi-kelas-pending'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengirim refleksi.');
    },
  });

  const prompts: RefleksiKelasStudentPrompt[] = res?.data || [];
  if (prompts.length === 0) return null;

  const currentPrompt = prompts.find((p) => p.id === activePromptId) || prompts[0];
  const isFormOpen = activePromptId === currentPrompt.id;

  return (
    <div className="mb-4 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/60 to-white dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 p-3.5 sm:p-4 shadow-2xs space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <MessageSquareHeart className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100">
                Refleksi Pembelajaran: {currentPrompt.nama_mapel}
              </h4>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                <ShieldCheck className="w-3 h-3" />
                100% Anonim
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {currentPrompt.nama_guru}
              {currentPrompt.topik ? ` • Topik: ${currentPrompt.topik}` : ''} — Identitas Anda tidak disimpan dan tidak pernah terlihat oleh guru.
            </p>
          </div>
        </div>

        {!isFormOpen && (
          <button
            type="button"
            onClick={() => setActivePromptId(currentPrompt.id)}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
          >
            Isi Refleksi (15 detik)
          </button>
        )}
      </div>

      {isFormOpen && (
        <div className="pt-2.5 border-t border-emerald-200/60 dark:border-emerald-900/50 space-y-3">
          {/* 1. Pemahaman */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block">
              1. Bagaimana pemahamanmu terhadap materi hari ini?
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { v: 'PAHAM', label: 'Paham Sepenuhnya' },
                  { v: 'CUKUP', label: 'Cukup Paham' },
                  { v: 'BINGUNG', label: 'Masih Bingung' },
                ] as Array<{ v: PemahamanVal; label: string }>
              ).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setPemahaman(opt.v)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors',
                    pemahaman === opt.v
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Ritme */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block">
              2. Bagaimana kecepatan &amp; cara penyampaian materi?
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { v: 'PAS', label: 'Sudah Pas' },
                  { v: 'CEPAT', label: 'Terlalu Cepat' },
                  { v: 'BUTUH_CONTOH', label: 'Butuh Lebih Banyak Contoh/Praktik' },
                ] as Array<{ v: RitmeVal; label: string }>
              ).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setRitme(opt.v)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors',
                    ritme === opt.v
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Suasana */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block">
              3. Bagaimana suasana belajar di kelas?
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { v: 'NYAMAN', label: 'Nyaman & Menyenangkan' },
                  { v: 'CUKUP', label: 'Cukup Nyaman' },
                  { v: 'TEGANG', label: 'Agak Tegang' },
                ] as Array<{ v: SuasanaVal; label: string }>
              ).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setSuasana(opt.v)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors',
                    suasana === opt.v
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Saran Opsional */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block">
              4. Bagian mana yang ingin diulang pertemuan berikutnya? (Opsional &amp; sopan)
            </label>
            <input
              type="text"
              value={saran}
              onChange={(e) => setSaran(e.target.value)}
              maxLength={300}
              placeholder="Contoh: Boleh ditambah contoh latihan soal sebelum kuis..."
              className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setActivePromptId(null)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Nanti Saja
            </button>
            <button
              type="button"
              onClick={() => submitMutation.mutate(currentPrompt.id)}
              disabled={submitMutation.isPending}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Kirim Anonim
            </button>
          </div>
        </div>
      )}
    </div>
  );
});

StudentRefleksiKelasCard.displayName = 'StudentRefleksiKelasCard';
