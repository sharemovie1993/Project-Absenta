import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Lock,
  MessageSquareHeart,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  refleksiKelasApi,
} from '@/api/dashboard-holistic.api';
import { cn } from '@/lib/utils';

export interface RefleksiClassOption {
  kelas_id: string;
  nama_kelas: string;
  mapel_id: string;
  nama_mapel: string;
}

export interface TeacherRefleksiKelasCardProps {
  guruId?: string;
  classOptions?: RefleksiClassOption[];
}

export const TeacherRefleksiKelasCard: React.FC<TeacherRefleksiKelasCardProps> = React.memo(({
  guruId,
  classOptions = [],
}) => {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [selectedPairKey, setSelectedPairKey] = useState<string>('');
  const [topik, setTopik] = useState('');

  const { data: res, isLoading } = useQuery({
    queryKey: ['teacher-refleksi-kelas-summary', guruId || ''],
    queryFn: () => refleksiKelasApi.getTeacherSummary(guruId ? { guru_id: guruId } : undefined),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const createMutation = useMutation({
    mutationFn: (payload: { kelas_id: string; mapel_id: string; topik?: string }) =>
      refleksiKelasApi.createPrompt({ ...payload, guru_id: guruId }),
    onSuccess: (resp) => {
      if (resp?.data?.already_open) {
        toast.info('Permintaan refleksi untuk kelas & mapel ini masih aktif.');
      } else {
        toast.success('Permintaan Refleksi Kelas dibuka (berlaku 24 jam di beranda siswa).');
      }
      setShowCreate(false);
      setTopik('');
      queryClient.invalidateQueries({ queryKey: ['teacher-refleksi-kelas-summary'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal membuka refleksi kelas.');
    },
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const pairKey = selectedPairKey || (classOptions[0] ? `${classOptions[0].kelas_id}::${classOptions[0].mapel_id}` : '');
    if (!pairKey) {
      toast.error('Pilih kelas & mapel terlebih dahulu.');
      return;
    }
    const [kelas_id, mapel_id] = pairKey.split('::');
    createMutation.mutate({ kelas_id, mapel_id, topik: topik.trim() || undefined });
  };

  const prompts = res?.data?.prompts || [];
  const minRespondents = res?.data?.min_respondents ?? 5;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
            <MessageSquareHeart className="w-3.5 h-3.5 text-emerald-600" />
            Cermin Refleksi Kelas (Anonim &amp; Privat)
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md">
            <ShieldCheck className="w-3 h-3" />
            K-Anonymity min. {minRespondents} siswa
          </span>
        </div>

        {classOptions.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            Minta Refleksi Kelas
          </button>
        )}
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <select
            value={selectedPairKey || (classOptions[0] ? `${classOptions[0].kelas_id}::${classOptions[0].mapel_id}` : '')}
            onChange={(e) => setSelectedPairKey(e.target.value)}
            className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
          >
            {classOptions.map((c) => (
              <option key={`${c.kelas_id}::${c.mapel_id}`} value={`${c.kelas_id}::${c.mapel_id}`}>
                {c.nama_kelas} — {c.nama_mapel}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={topik}
            onChange={(e) => setTopik(e.target.value)}
            placeholder="Topik materi (opsional, misal: Persamaan Kuadrat)"
            maxLength={200}
            className="flex-1 text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            Buka 24 Jam
          </button>
        </form>
      )}

      {!isLoading && prompts.length === 0 ? (
        <p className="text-[11px] text-slate-400">
          Belum ada sesi refleksi kelas. Klik <strong>Minta Refleksi Kelas</strong> untuk menerima masukan anonim siswa setelah mengajar.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {prompts.slice(0, 4).map((p) => (
            <div
              key={p.id}
              className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                    {p.nama_kelas} &bull; {p.nama_mapel}
                  </p>
                  {p.topik && (
                    <p className="text-[10.5px] text-slate-500 truncate">Topik: {p.topik}</p>
                  )}
                </div>
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0',
                    p.is_active
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                  )}
                >
                  {p.total_responses} Responden
                </span>
              </div>

              {!p.is_unlocked || !p.breakdown ? (
                <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40 text-[11px] text-amber-800 dark:text-amber-300">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Terkunci ({p.total_responses}/{minRespondents} siswa). Hasil otomatis terbuka setelah minimal {minRespondents} siswa mengisi agar identitas tetap anonim.
                  </span>
                </div>
              ) : (
                <div className="space-y-1.5 text-[11px]">
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded-lg bg-white dark:bg-slate-900 p-1.5 border border-slate-100 dark:border-slate-800">
                      <span className="block text-[9.5px] text-slate-400 font-bold">Paham</span>
                      <span className="font-black text-emerald-600">{p.breakdown.pemahaman.paham_pct}%</span>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-slate-900 p-1.5 border border-slate-100 dark:border-slate-800">
                      <span className="block text-[9.5px] text-slate-400 font-bold">Ritme Pas</span>
                      <span className="font-black text-indigo-600">{p.breakdown.ritme.pas_pct}%</span>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-slate-900 p-1.5 border border-slate-100 dark:border-slate-800">
                      <span className="block text-[9.5px] text-slate-400 font-bold">Nyaman</span>
                      <span className="font-black text-blue-600">{p.breakdown.suasana.nyaman_pct}%</span>
                    </div>
                  </div>
                  {(p.breakdown.pemahaman.bingung_pct >= 20 || p.breakdown.ritme.butuh_contoh_pct >= 25) && (
                    <p className="text-[10.5px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 shrink-0" />
                      {p.breakdown.ritme.butuh_contoh_pct >= 25
                        ? `${p.breakdown.ritme.butuh_contoh_pct}% siswa berharap lebih banyak contoh praktik.`
                        : `${p.breakdown.pemahaman.bingung_pct}% siswa masih bingung di beberapa bagian.`}
                    </p>
                  )}
                  {p.saran_list.length > 0 && (
                    <div className="pt-1 space-y-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Saran Anonim:</span>
                      {p.saran_list.slice(0, 3).map((saran, i) => (
                        <p
                          key={i}
                          className="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-2 py-1 rounded-lg border border-slate-100 dark:border-slate-800 italic"
                        >
                          &ldquo;{saran}&rdquo;
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

TeacherRefleksiKelasCard.displayName = 'TeacherRefleksiKelasCard';
