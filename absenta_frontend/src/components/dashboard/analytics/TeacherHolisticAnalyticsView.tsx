import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  UserCheck,
  Clock,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Minus,
  Search,
  RefreshCw,
  Award,
  BookOpen,
  Info,
  Layers,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  dashboardHolisticApi,
  type HolisticScope,
  type TeacherQuadrantCode,
} from '@/api/dashboard-holistic.api';
import { CompactSectionCard } from '@/components/dashboard/shared/CompactSectionCard';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export interface TeacherHolisticAnalyticsViewProps {
  defaultScope?: HolisticScope;
  fixedJurusanId?: string;
}

const SCOPE_OPTIONS: Array<{ value: HolisticScope; label: string }> = [
  { value: '1W', label: '1 Minggu' },
  { value: '1M', label: '1 Bulan' },
  { value: '1S', label: '1 Semester' },
  { value: '1Y', label: '1 Tahun' },
];

function DeltaPill({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400">
        <Minus className="w-3 h-3" /> —
      </span>
    );
  }
  if (value > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
        <TrendingUp className="w-3 h-3" /> +{value}%
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
        <TrendingDown className="w-3 h-3" /> {value}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400">
      <Minus className="w-3 h-3" /> 0%
    </span>
  );
}

export const TeacherHolisticAnalyticsView: React.FC<TeacherHolisticAnalyticsViewProps> = React.memo(({
  defaultScope = '1M',
  fixedJurusanId,
}) => {
  const [scope, setScope] = useState<HolisticScope>(defaultScope);
  const [quadFilter, setQuadFilter] = useState<'ALL' | 'SUPERVISI' | 'TERTUNDA'>('ALL');
  const [search, setSearch] = useState('');

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['holistic-teacher-analytics', scope, fixedJurusanId || ''],
    queryFn: () =>
      dashboardHolisticApi.getTeacherHolistic({
        scope,
        jurusan_id: fixedJurusanId,
      }),
    staleTime: 5 * 60 * 1000,
  });

  const analytics = res?.data;

  const filteredTeachers = useMemo(() => {
    const list = analytics?.teachers || [];
    return list.filter((t) => {
      if (quadFilter === 'SUPERVISI' && t.quadrant !== 'Q4_PRIORITAS_SUPERVISI') return false;
      if (quadFilter === 'TERTUNDA' && t.quadrant !== 'Q2_KBM_TERTUNDA') return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          t.nama_guru.toLowerCase().includes(q) ||
          (t.nip && t.nip.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [analytics?.teachers, quadFilter, search]);

  const quadrantCards: Array<{
    code: TeacherQuadrantCode;
    title: string;
    rule: string;
    action: string;
    cls: string;
  }> = [
    {
      code: 'Q3_RENTAN_SI',
      title: 'Q3 · Rentan Sakit/Izin',
      rule: 'KBM 75–89% · S/I ≥2×',
      action: 'Cek Beban JP & Kesehatan',
      cls: 'border-blue-200 bg-blue-50/70 text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200',
    },
    {
      code: 'Q1_KONSISTEN',
      title: 'Q1 · Konsisten / Teladan',
      rule: 'Realisasi KBM ≥90% · 0 Alpa',
      action: 'Apresiasi / Realisasi TPG Aman',
      cls: 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200',
    },
    {
      code: 'Q4_PRIORITAS_SUPERVISI',
      title: 'Q4 · Prioritas Supervisi',
      rule: 'Realisasi <75% / Alpa ≥3×',
      action: 'Supervisi Kurikulum & Kepsek',
      cls: 'border-rose-200 bg-rose-50/80 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200',
    },
    {
      code: 'Q2_KBM_TERTUNDA',
      title: 'Q2 · Hadir, KBM Tertunda',
      rule: 'Gerbang ≥85% · KBM <75%',
      action: 'Audit Jadwal & Delegasi Kelas',
      cls: 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header & Scope Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
        <div>
          <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Analitik Kondisi Guru (Realisasi KBM &amp; Kedisiplinan)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
            {analytics?.meta ? (
              <>
                <span>
                  Periode: <strong>{analytics.meta.start_date}</strong> s.d.{' '}
                  <strong>{analytics.meta.end_date}</strong> ({analytics.meta.total_teachers_evaluated} guru)
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                  <Info className="w-3 h-3 text-emerald-500" />
                  Live {analytics.punctuality.live_coverage_pct}% · Backfill {analytics.punctuality.backfill_coverage_pct}%
                </span>
              </>
            ) : (
              <span>Memuat cakupan data kehadiran guru...</span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200/70 dark:border-slate-700">
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setScope(opt.value)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer',
                  scope === opt.value
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-8 px-2.5 rounded-xl"
            title="Segarkan analitik guru"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 animate-pulse">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
          ))}
        </div>
      ) : (
        <>
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500">Realisasi JP KBM</span>
                <BookOpen className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-800 dark:text-slate-100">
                  {analytics?.kpi.realisasi_jp_pct !== null && analytics?.kpi.realisasi_jp_pct !== undefined
                    ? `${analytics.kpi.realisasi_jp_pct}%`
                    : '—'}
                </span>
                <DeltaPill value={analytics?.kpi.realisasi_jp_delta_pct} />
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                {analytics?.kpi.total_jp_terlaksana ?? 0} / {analytics?.kpi.total_jp_rencana ?? 0} JP terlaksana
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500">Kehadiran Sesi KBM</span>
                <UserCheck className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-800 dark:text-slate-100">
                  {analytics?.kpi.kbm_hadir_pct !== null && analytics?.kpi.kbm_hadir_pct !== undefined
                    ? `${analytics.kpi.kbm_hadir_pct}%`
                    : '—'}
                </span>
                <DeltaPill value={analytics?.kpi.kbm_delta_pct} />
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                S:{analytics?.absence_mix.sakit.count ?? 0} · I:{analytics?.absence_mix.izin.count ?? 0} · A:{analytics?.absence_mix.alpa.count ?? 0} · DL:{analytics?.absence_mix.dispen.count ?? 0}
              </p>
            </div>

            <div className="rounded-2xl border border-rose-200/70 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 p-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Dampak Jam Kosong</span>
                <AlertTriangle className="w-4 h-4 text-rose-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-black text-rose-700 dark:text-rose-300">
                  {analytics?.kpi.total_jp_missed ?? 0} JP
                </span>
              </div>
              <p className="text-[10px] text-rose-600/80 dark:text-rose-400 mt-1">
                {analytics?.kpi.affected_classes_count ?? 0} kelas terdampak ketidakhadiran guru
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500">Tepat Waktu (Live Only)</span>
                <Clock className="w-4 h-4 text-amber-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-800 dark:text-slate-100">
                  {analytics?.punctuality.on_time_pct !== null && analytics?.punctuality.on_time_pct !== undefined
                    ? `${analytics.punctuality.on_time_pct}%`
                    : 'N/A'}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Dari {analytics?.punctuality.live_records ?? 0} sesi live (non-backfill)
              </p>
            </div>
          </div>

          {/* Row 2: 4 Kuadran Guru + Tren Realisasi JP */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6">
              <CompactSectionCard
                title="Matriks 4 Kuadran Kondisi Guru"
                icon={Award}
                iconColor="emerald"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {quadrantCards.map((q) => (
                    <div key={q.code} className={cn('rounded-xl border p-3', q.cls)}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold">{q.title}</span>
                        <span className="text-lg font-black">
                          {analytics?.quadrants?.[q.code] ?? 0}
                        </span>
                      </div>
                      <p className="text-[10px] opacity-80 mt-0.5">{q.rule}</p>
                      <p className="text-[10px] font-bold mt-1.5 pt-1.5 border-t border-current/15">
                        Aksi: {q.action}
                      </p>
                    </div>
                  ))}
                </div>
              </CompactSectionCard>
            </div>

            <div className="lg:col-span-6">
              <CompactSectionCard
                title="Tren Realisasi JP KBM (Terlaksana vs Kosong)"
                icon={TrendingUp}
                iconColor="indigo"
              >
                <div className="h-48 pt-1">
                  {(analytics?.trend || []).length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart data={analytics?.trend}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                        <XAxis dataKey="bucket" tick={{ fontSize: 9 }} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '11px' }} />
                        <Legend wrapperStyle={{ fontSize: '10px' }} />
                        <Bar dataKey="jp_terlaksana" name="JP Terlaksana" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                        <Bar dataKey="jp_missed" name="JP Tidak Terisi" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      Belum ada data tren JP guru periode ini
                    </div>
                  )}
                </div>
              </CompactSectionCard>
            </div>
          </div>

          {/* Row 3: Daftar Prioritas Guru + Impact Map Jam Kosong */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7">
              <CompactSectionCard
                title="Daftar Prioritas Pembinaan & Supervisi Guru"
                icon={UserCheck}
                iconColor="blue"
              >
                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {[
                        { id: 'ALL', label: `Semua (${analytics?.teachers.length ?? 0})` },
                        { id: 'SUPERVISI', label: `Supervisi (${analytics?.quadrants.Q4_PRIORITAS_SUPERVISI ?? 0})` },
                        { id: 'TERTUNDA', label: `KBM Tertunda (${analytics?.quadrants.Q2_KBM_TERTUNDA ?? 0})` },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setQuadFilter(t.id as any)}
                          className={cn(
                            'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer',
                            quadFilter === t.id
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          )}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative flex-1 min-w-[160px] max-w-[220px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari nama guru / NIP..."
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-2.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500 sticky top-0">
                        <tr>
                          <th className="px-3 py-2">Guru</th>
                          <th className="px-2 py-2">Realisasi JP</th>
                          <th className="px-2 py-2">A / S / I / DL</th>
                          <th className="px-3 py-2">Rekomendasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredTeachers.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-3 py-8 text-center text-slate-400">
                              Tidak ada data guru pada filter ini.
                            </td>
                          </tr>
                        ) : (
                          filteredTeachers.slice(0, 30).map((g) => (
                            <tr key={g.guru_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                              <td className="px-3 py-2">
                                <p className="font-bold text-slate-800 dark:text-slate-100">{g.nama_guru}</p>
                                <p className="text-[10px] text-slate-500">NIP: {g.nip || '-'}</p>
                              </td>
                              <td className="px-2 py-2">
                                <span className="font-black text-slate-800 dark:text-slate-100">
                                  {g.realisasi_jp_pct}%
                                </span>
                                <p className="text-[10px] text-slate-400">
                                  {g.jp_terlaksana}/{g.jp_rencana} JP
                                </p>
                              </td>
                              <td className="px-2 py-2 text-[11px] font-semibold">
                                <span className="text-rose-600">{g.total_alpa}</span> /{' '}
                                <span className="text-amber-600">{g.total_sakit}</span> /{' '}
                                <span className="text-blue-600">{g.total_izin}</span> /{' '}
                                <span className="text-cyan-600">{g.total_dispen}</span>
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={cn(
                                    'inline-block rounded-md px-2 py-0.5 text-[10px] font-bold',
                                    g.quadrant === 'Q4_PRIORITAS_SUPERVISI'
                                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                                      : g.quadrant === 'Q2_KBM_TERTUNDA'
                                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                                      : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                                  )}
                                >
                                  {g.recommended_action}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </CompactSectionCard>
            </div>

            <div className="lg:col-span-5">
              <CompactSectionCard
                title="Impact Map — Kelas Terdampak Jam Kosong"
                icon={Layers}
                iconColor="rose"
              >
                <div className="space-y-2 pt-1">
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {(analytics?.impact_map || []).length === 0 ? (
                      <p className="text-xs text-slate-400 py-8 text-center">
                        Tidak ada jam kosong yang tercatat pada periode ini.
                      </p>
                    ) : (
                      analytics!.impact_map.map((item, idx) => (
                        <div
                          key={`${item.kelas_id}-${item.mapel_id}-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                              {item.kelas_nama}
                            </p>
                            <p className="text-[10px] text-slate-500 truncate">{item.mapel_nama}</p>
                          </div>
                          <span className="rounded-lg bg-rose-100 dark:bg-rose-950/70 px-2 py-1 text-[11px] font-black text-rose-700 dark:text-rose-300 shrink-0">
                            -{item.missed_jp} JP ({item.missed_sessions}×)
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  {(analytics?.day_risk || []).length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-500">Hari Rawan Jam Kosong:</span>
                      {analytics!.day_risk.slice(0, 3).map((d) => (
                        <span
                          key={d.day_of_week}
                          className="rounded-full bg-rose-100 dark:bg-rose-950/50 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300"
                        >
                          {d.day_name} ({d.non_hadir_pct}%)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </CompactSectionCard>
            </div>
          </div>
        </>
      )}
    </div>
  );
});

TeacherHolisticAnalyticsView.displayName = 'TeacherHolisticAnalyticsView';
