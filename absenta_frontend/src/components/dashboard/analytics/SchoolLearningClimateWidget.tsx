import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock, MessageSquareHeart, ShieldCheck, Sparkles } from 'lucide-react';
import {
  refleksiKelasApi,
  type HolisticScope,
} from '@/api/dashboard-holistic.api';

export interface SchoolLearningClimateWidgetProps {
  scope: HolisticScope;
  fixedJurusanId?: string;
}

export const SchoolLearningClimateWidget: React.FC<SchoolLearningClimateWidgetProps> = React.memo(({
  scope,
  fixedJurusanId,
}) => {
  const { data: res, isLoading } = useQuery({
    queryKey: ['school-learning-climate', scope, fixedJurusanId || ''],
    queryFn: () =>
      refleksiKelasApi.getSchoolClimate({
        scope,
        jurusan_id: fixedJurusanId,
      }),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  if (isLoading) return null;
  const data = res?.data;
  if (!data) return null;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <MessageSquareHeart className="w-4 h-4 text-emerald-600" />
            Indeks Iklim Pembelajaran {fixedJurusanId ? 'Jurusan' : 'Sekolah'} (Agregat)
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-[10px] font-bold text-emerald-700 dark:text-emerald-300"
            title="Murni angka agregat sekolah/jurusan. Tidak menampilkan nama guru maupun komentar teks mentah."
          >
            <ShieldCheck className="w-3 h-3" />
            Tanpa Identitas Guru &amp; Siswa
          </span>
        </div>

        <span className="text-[11px] font-bold text-slate-500">
          Budaya Refleksi: <strong className="text-slate-800 dark:text-slate-100">{data.active_teachers_count}/{data.total_teachers_count} Guru</strong> ({data.adoption_pct}%) &bull; {data.total_responses} Responden
        </span>
      </div>

      {!data.is_unlocked || !data.breakdown ? (
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-500">
          <Lock className="w-4 h-4 shrink-0 text-slate-400" />
          <span>
            {data.total_responses === 0
              ? 'Belum ada sesi refleksi kelas yang diisi siswa pada periode ini. Ajak guru mengaktifkan Refleksi Kelas di Meja Kelas KBM.'
              : `Terkumpul ${data.total_responses}/${data.min_respondents} responden. Indeks agregat otomatis tampil setelah minimal ${data.min_respondents} siswa mengisi.`}
          </span>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/40">
              <span className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300 block">
                Pemahaman Materi
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-xl font-black text-emerald-700 dark:text-emerald-300">
                  {data.breakdown.pemahaman.paham_pct}%
                </span>
                <span className="text-[10.5px] font-semibold text-slate-500">
                  Paham &bull; {data.breakdown.pemahaman.cukup_pct}% Cukup &bull; {data.breakdown.pemahaman.bingung_pct}% Bingung
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40">
              <span className="text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 block">
                Ritme Penyampaian
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-xl font-black text-indigo-700 dark:text-indigo-300">
                  {data.breakdown.ritme.pas_pct}%
                </span>
                <span className="text-[10.5px] font-semibold text-slate-500">
                  Pas &bull; {data.breakdown.ritme.butuh_contoh_pct}% Butuh Contoh &bull; {data.breakdown.ritme.cepat_pct}% Cepat
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40">
              <span className="text-[10.5px] font-bold text-blue-700 dark:text-blue-300 block">
                Suasana Belajar
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-xl font-black text-blue-700 dark:text-blue-300">
                  {data.breakdown.suasana.nyaman_pct}%
                </span>
                <span className="text-[10.5px] font-semibold text-slate-500">
                  Nyaman &bull; {data.breakdown.suasana.cukup_pct}% Cukup &bull; {data.breakdown.suasana.tegang_pct}% Tegang
                </span>
              </div>
            </div>
          </div>

          {data.recommended_iht_focus && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{data.recommended_iht_focus}</span>
            </div>
          )}

          {!fixedJurusanId && data.by_jurusan.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
              {data.by_jurusan.map((j) => (
                <span
                  key={j.jurusan_id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                >
                  <strong className="font-bold">{j.jurusan_nama}</strong>
                  <span className="text-emerald-600">Paham {j.paham_pct}%</span>
                  <span className="text-slate-300">|</span>
                  <span className="text-blue-600">Nyaman {j.nyaman_pct}%</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

SchoolLearningClimateWidget.displayName = 'SchoolLearningClimateWidget';
