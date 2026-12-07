import React from 'react';
import { Award, CheckCircle2, Leaf, Recycle, Sprout, Trophy, Users } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { EKOLOGI_SAMPAH_LABELS, type EkologiOverviewResponse } from '@/api/kesiswaan/ekologi.api';

interface EkologiOverviewSectionProps {
  overview?: EkologiOverviewResponse;
  isLoading: boolean;
  onJumpToAksi?: () => void;
  canInputInspeksi?: boolean;
  isSingleClassScope?: boolean;
}

export const EkologiOverviewSection: React.FC<EkologiOverviewSectionProps> = ({
  overview,
  isLoading,
  onJumpToAksi,
  canInputInspeksi = true,
  isSingleClassScope = false,
}) => {
  if (isLoading && !overview) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
        ))}
      </div>
    );
  }

  const kpi = overview?.kpi || {
    total_siswa_aktif: 0,
    total_kader: 0,
    rasio_kader_persen: 0,
    total_sampah_kg: 0,
    total_poin_sampah: 0,
    total_nilai_sampah_rp: 0,
    total_tanaman: 0,
    tanaman_sehat: 0,
    total_aksi_verified: 0,
    total_aksi_pending: 0,
    total_aksi_rejected: 0,
    rata_skor_zona: 0,
    total_inspeksi: 0,
    total_zona_aktif: 0,
  };

  const maxPrlh = Math.max(1, ...(overview?.breakdown_prlh || []).map((p) => p.jumlah_aksi));

  return (
    <div className="space-y-3">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Card noPadding className="p-3 rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
              Kader Adiwiyata
            </span>
            <Users className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-slate-900 dark:text-white">{kpi.total_kader}</span>
            <Badge className="bg-emerald-600 text-white text-[10px]">{kpi.rasio_kader_persen}% siswa</Badge>
          </div>
          <p className="text-[10.5px] text-slate-500 mt-0.5">Dari {kpi.total_siswa_aktif} siswa aktif</p>
        </Card>

        <Card noPadding className="p-3 rounded-xl border border-teal-200/70 dark:border-teal-900/50 bg-teal-50/50 dark:bg-teal-950/20">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase text-teal-700 dark:text-teal-300">
              Bank Sampah 3R
            </span>
            <Recycle className="w-3.5 h-3.5 text-teal-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-slate-900 dark:text-white">{kpi.total_sampah_kg}</span>
            <span className="text-xs font-bold text-slate-500">kg</span>
          </div>
          <p className="text-[10.5px] text-slate-500 mt-0.5">
            {kpi.total_poin_sampah.toLocaleString('id-ID')} poin · Rp {kpi.total_nilai_sampah_rp.toLocaleString('id-ID')}
          </p>
        </Card>

        <Card noPadding className="p-3 rounded-xl border border-lime-200/70 dark:border-lime-900/50 bg-lime-50/50 dark:bg-lime-950/20">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase text-lime-700 dark:text-lime-300">
              Pohon &amp; Kebun Asuh
            </span>
            <Sprout className="w-3.5 h-3.5 text-lime-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-slate-900 dark:text-white">{kpi.tanaman_sehat}</span>
            <span className="text-xs font-bold text-slate-500">/ {kpi.total_tanaman} sehat</span>
          </div>
          <p className="text-[10.5px] text-slate-500 mt-0.5">{kpi.total_zona_aktif} zona rawat aktif</p>
        </Card>

        <Card noPadding className="p-3 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
              Skor Green Class &amp; Aksi
            </span>
            <Award className="w-3.5 h-3.5 text-indigo-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-slate-900 dark:text-white">{kpi.rata_skor_zona}</span>
            <span className="text-xs font-bold text-slate-500">/ 100</span>
          </div>
          <div className="flex items-center justify-between mt-0.5 text-[10.5px]">
            <span className="text-slate-500">{kpi.total_aksi_verified} aksi sah</span>
            {kpi.total_aksi_pending > 0 && onJumpToAksi && (
              <button
                type="button"
                onClick={onJumpToAksi}
                className="font-bold text-amber-600 hover:underline cursor-pointer"
              >
                {kpi.total_aksi_pending} menunggu verifikasi →
              </button>
            )}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* 6 Aspek PRLH Progress */}
        <Card noPadding className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Leaf className="w-4 h-4 text-emerald-600" />
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                Capaian 6 Aspek PRLH (PermenLHK P.52/2019)
              </h4>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">{kpi.total_aksi_verified} aksi verified</span>
          </div>

          <div className="space-y-2.5">
            {(overview?.breakdown_prlh || []).map((item) => {
              const widthPct = item.jumlah_aksi > 0 ? Math.max(8, Math.round((item.jumlah_aksi / maxPrlh) * 100)) : 0;
              return (
                <div key={item.aspek} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{item.label}</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">{item.jumlah_aksi} aksi</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {(overview?.breakdown_sampah || []).length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-[11px] font-bold uppercase text-slate-500">Komposisi Bank Sampah 3R</p>
              <div className="flex flex-wrap gap-1.5">
                {overview!.breakdown_sampah.map((s) => (
                  <span
                    key={s.jenis_sampah}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/40 border border-teal-200/70 dark:border-teal-800 text-[11px] font-bold text-teal-800 dark:text-teal-200"
                  >
                    {EKOLOGI_SAMPAH_LABELS[s.jenis_sampah] || s.jenis_sampah}: {s.berat_kg} kg
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Leaderboard Green Class */}
        <Card noPadding className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" />
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                {isSingleClassScope
                  ? 'Skor Kebersihan & Energi Kelas (Green Class)'
                  : 'Peringkat Green Class (Kebersihan & Energi)'}
              </h4>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">{kpi.total_inspeksi} inspeksi</span>
          </div>

          {(overview?.leaderboard_green_class || []).length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              {canInputInspeksi ? (
                <>
                  Belum ada data inspeksi zona pada semester ini. Buka tab <strong>Zona &amp; Inspeksi</strong> untuk mulai menilai.
                </>
              ) : (
                <>
                  Belum ada data inspeksi zona pada semester ini. Penilaian dilakukan secara berkala oleh <strong>Tim Ekologi &amp; Sarpras</strong>.
                </>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-500">
                    <th className="py-1.5 pr-2">#</th>
                    <th className="py-1.5 pr-2">Kelas / Zona</th>
                    <th className="py-1.5 px-1 text-center">Kebersihan</th>
                    <th className="py-1.5 px-1 text-center">Sanitasi</th>
                    <th className="py-1.5 px-1 text-center">Air</th>
                    <th className="py-1.5 px-1 text-center">Energi</th>
                    <th className="py-1.5 pl-2 text-right">Rata Skor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overview!.leaderboard_green_class.slice(0, 10).map((row, idx) => (
                    <tr key={row.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-1.5 pr-2 font-black text-slate-500">
                        {idx < 3 ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-100 text-amber-700 text-[10px]">
                            {idx + 1}
                          </span>
                        ) : (
                          idx + 1
                        )}
                      </td>
                      <td className="py-1.5 pr-2 font-bold text-slate-800 dark:text-slate-100">{row.label}</td>
                      <td className="py-1.5 px-1 text-center font-mono text-slate-600 dark:text-slate-300">{row.rata_kebersihan}</td>
                      <td className="py-1.5 px-1 text-center font-mono text-slate-600 dark:text-slate-300">{row.rata_sanitasi}</td>
                      <td className="py-1.5 px-1 text-center font-mono text-slate-600 dark:text-slate-300">{row.rata_air}</td>
                      <td className="py-1.5 px-1 text-center font-mono text-slate-600 dark:text-slate-300">{row.rata_energi}</td>
                      <td className="py-1.5 pl-2 text-right">
                        <span className="inline-flex items-center gap-1 font-black text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3 h-3" />
                          {row.rata_skor}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
