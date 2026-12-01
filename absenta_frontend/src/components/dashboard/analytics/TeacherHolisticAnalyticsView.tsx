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
  Layers,
  Calendar,
  ArrowRight,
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
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export interface TeacherHolisticAnalyticsViewProps {
  defaultScope?: HolisticScope;
  fixedJurusanId?: string;
}

type TeacherSectionTab = 'ringkasan' | 'guru' | 'impact';

const SCOPE_OPTIONS: Array<{ value: HolisticScope; label: string }> = [
  { value: '1W', label: '1 Minggu' },
  { value: '1M', label: '1 Bulan' },
  { value: '1S', label: '1 Semester' },
  { value: '1Y', label: '1 Tahun' },
];

function DeltaBadge({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return null;
  if (value > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
        <TrendingUp className="w-3 h-3" /> +{value}%
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
        <TrendingDown className="w-3 h-3" /> {value}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
      <Minus className="w-3 h-3" /> 0%
    </span>
  );
}

export const TeacherHolisticAnalyticsView: React.FC<TeacherHolisticAnalyticsViewProps> = React.memo(({
  defaultScope = '1M',
  fixedJurusanId,
}) => {
  const [scope, setScope] = useState<HolisticScope>(defaultScope);
  const [section, setSection] = useState<TeacherSectionTab>('ringkasan');
  const [quadFilter, setQuadFilter] = useState<'ALL' | 'SUPERVISI' | 'TERTUNDA' | 'RENTAN_SI'>('ALL');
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
      if (quadFilter === 'RENTAN_SI' && t.quadrant !== 'Q3_RENTAN_SI') return false;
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
    targetFilter?: 'SUPERVISI' | 'TERTUNDA' | 'RENTAN_SI' | 'ALL';
    accent: string;
    numCls: string;
  }> = [
    {
      code: 'Q1_KONSISTEN',
      title: 'Q1 · Konsisten',
      rule: 'Realisasi KBM ≥90% · 0 Alpa',
      action: 'Apresiasi / TPG Aman',
      targetFilter: 'ALL',
      accent: 'border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20 hover:border-emerald-400 cursor-pointer',
      numCls: 'text-emerald-700 dark:text-emerald-300',
    },
    {
      code: 'Q3_RENTAN_SI',
      title: 'Q3 · Rentan S/I',
      rule: 'KBM 75–89% · S/I ≥2×',
      action: 'Cek Beban JP & Kesehatan',
      targetFilter: 'RENTAN_SI',
      accent: 'border-blue-200/80 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-950/20 hover:border-blue-400 cursor-pointer',
      numCls: 'text-blue-700 dark:text-blue-300',
    },
    {
      code: 'Q2_KBM_TERTUNDA',
      title: 'Q2 · KBM Tertunda',
      rule: 'Gerbang ≥85% · KBM <75%',
      action: 'Audit Jadwal / Delegasi',
      targetFilter: 'TERTUNDA',
      accent: 'border-amber-200/80 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20 hover:border-amber-400 cursor-pointer',
      numCls: 'text-amber-700 dark:text-amber-300',
    },
    {
      code: 'Q4_PRIORITAS_SUPERVISI',
      title: 'Q4 · Prioritas Supervisi',
      rule: 'Realisasi <75% / Alpa ≥3×',
      action: 'Supervisi Kurikulum',
      targetFilter: 'SUPERVISI',
      accent: 'border-rose-200/80 bg-rose-50/60 dark:border-rose-900/50 dark:bg-rose-950/20 hover:border-rose-400 cursor-pointer',
      numCls: 'text-rose-700 dark:text-rose-300',
    },
  ];

  return (
    <div className="space-y-5">
      {/* ── BAR 1: FILTER PERIODE & NAVIGASI FOKUS (GAYA KETARUNAAN — ZERO NOISE) ── */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200">
              <Calendar className="w-4 h-4 text-emerald-600" />
              Periode:
            </span>
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setScope(opt.value)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer',
                  scope === opt.value
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                )}
              >
                {opt.label}
              </button>
            ))}
            {analytics?.meta && (
              <span className="text-xs font-medium text-slate-400 hidden md:inline ml-1">
                {analytics.meta.start_date} – {analytics.meta.end_date} · {analytics.meta.total_teachers_evaluated} guru
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {analytics?.punctuality && (
              <span className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Live {analytics.punctuality.live_coverage_pct}% · Backfill {analytics.punctuality.backfill_coverage_pct}%
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
              className="h-8 px-2.5 rounded-xl"
              title="Segarkan data guru"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            </Button>
          </div>
        </div>

        {/* Sub-Tab Fokus */}
        <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
          {[
            { id: 'ringkasan', label: 'Ringkasan & Tren JP', icon: TrendingUp },
            {
              id: 'guru',
              label: 'Daftar Prioritas Guru',
              badge: analytics?.quadrants.Q4_PRIORITAS_SUPERVISI ?? 0,
              icon: UserCheck,
            },
            {
              id: 'impact',
              label: 'Impact Map Jam Kosong',
              badge: analytics?.kpi.affected_classes_count ?? 0,
              icon: Layers,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id as TeacherSectionTab)}
                className={cn(
                  'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-black',
                      active ? 'bg-rose-500 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                    )}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
          ))}
        </div>
      ) : (
        <>
          {/* ── SECTION 1: RINGKASAN & TREN JP ── */}
          {section === 'ringkasan' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold">Realisasi JP KBM</span>
                    <BookOpen className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="mt-2 flex items-center gap-2.5">
                    <span className="text-3xl font-black text-slate-900 dark:text-white">
                      {analytics?.kpi.realisasi_jp_pct !== null && analytics?.kpi.realisasi_jp_pct !== undefined
                        ? `${analytics.kpi.realisasi_jp_pct}%`
                        : '—'}
                    </span>
                    <DeltaBadge value={analytics?.kpi.realisasi_jp_delta_pct} />
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5">
                    {analytics?.kpi.total_jp_terlaksana ?? 0} / {analytics?.kpi.total_jp_rencana ?? 0} JP terlaksana
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold">Kehadiran Sesi KBM</span>
                    <UserCheck className="w-4 h-4 text-indigo-500" />
                  </div>
                  <div className="mt-2 flex items-center gap-2.5">
                    <span className="text-3xl font-black text-slate-900 dark:text-white">
                      {analytics?.kpi.kbm_hadir_pct !== null && analytics?.kpi.kbm_hadir_pct !== undefined
                        ? `${analytics.kpi.kbm_hadir_pct}%`
                        : '—'}
                    </span>
                    <DeltaBadge value={analytics?.kpi.kbm_delta_pct} />
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5">
                    S:{analytics?.absence_mix.sakit.count ?? 0} · I:{analytics?.absence_mix.izin.count ?? 0} · A:{analytics?.absence_mix.alpa.count ?? 0} · DL:{analytics?.absence_mix.dispen.count ?? 0}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSection('impact')}
                  className="text-left rounded-2xl border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 p-5 shadow-2xs hover:border-rose-400 transition-all cursor-pointer"
                >
                  <div className="flex items-center justify-between text-rose-700 dark:text-rose-300">
                    <span className="text-xs font-bold">Dampak Jam Kosong</span>
                    <AlertTriangle className="w-4 h-4 text-rose-500" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2.5">
                    <span className="text-3xl font-black text-rose-700 dark:text-rose-300">
                      {analytics?.kpi.total_jp_missed ?? 0} JP
                    </span>
                  </div>
                  <p className="text-xs text-rose-600/80 mt-1.5 inline-flex items-center gap-1 font-semibold">
                    {analytics?.kpi.affected_classes_count ?? 0} kelas terdampak <ArrowRight className="w-3 h-3" />
                  </p>
                </button>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold">Tepat Waktu (Live Only)</span>
                    <Clock className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2.5">
                    <span className="text-3xl font-black text-slate-900 dark:text-white">
                      {analytics?.punctuality.on_time_pct !== null && analytics?.punctuality.on_time_pct !== undefined
                        ? `${analytics.punctuality.on_time_pct}%`
                        : 'N/A'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5">
                    Dari {analytics?.punctuality.live_records ?? 0} sesi live
                  </p>
                </div>
              </div>

              {/* 4 Kuadran Guru dalam 1 baris lega */}
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    <Award className="w-4 h-4 text-emerald-600" />
                    Segmentasi 4 Kuadran Kondisi Guru
                  </h4>
                  <span className="text-xs text-slate-400 hidden sm:inline">
                    Klik kuadran untuk langsung melihat daftar guru
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {quadrantCards.map((q) => (
                    <div
                      key={q.code}
                      onClick={() => {
                        if (q.targetFilter) {
                          setQuadFilter(q.targetFilter);
                          setSection('guru');
                        }
                      }}
                      className={cn('rounded-2xl border p-4 transition-all', q.accent)}
                    >
                      <p className="text-xs font-extrabold text-slate-700 dark:text-slate-200">{q.title}</p>
                      <p className={cn('text-3xl font-black mt-1.5', q.numCls)}>
                        {analytics?.quadrants?.[q.code] ?? 0}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{q.rule}</p>
                      <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/50 flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        <span>{q.action}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Grafik Tren Realisasi JP Full-Width */}
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3">
                <div>
                  <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                    Tren Realisasi JP KBM (Terlaksana vs Tidak Terisi)
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Periode PKL &amp; NON-KBM otomatis dikecualikan dari perhitungan jam kosong
                  </p>
                </div>
                <div className="h-64 w-full">
                  {(analytics?.trend || []).length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart data={analytics?.trend}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                        <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={{ borderRadius: '12px', fontSize: '12px' }} />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="jp_terlaksana" name="JP Terlaksana" stackId="a" fill="#10b981" />
                        <Bar dataKey="jp_missed" name="JP Tidak Terisi" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-sm text-slate-400">
                      Belum ada data tren JP guru periode ini
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── SECTION 2: DAFTAR PRIORITAS GURU (FULL-WIDTH LEGA) ── */}
          {section === 'guru' && (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'ALL', label: `Semua Guru (${analytics?.teachers.length ?? 0})` },
                    { id: 'SUPERVISI', label: `Supervisi (${analytics?.quadrants.Q4_PRIORITAS_SUPERVISI ?? 0})` },
                    { id: 'TERTUNDA', label: `KBM Tertunda (${analytics?.quadrants.Q2_KBM_TERTUNDA ?? 0})` },
                    { id: 'RENTAN_SI', label: `Rentan S/I (${analytics?.quadrants.Q3_RENTAN_SI ?? 0})` },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setQuadFilter(t.id as any)}
                      className={cn(
                        'px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer',
                        quadFilter === t.id
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full md:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama guru atau NIP..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Nama Guru &amp; NIP</th>
                      <th className="px-3 py-3">Realisasi JP</th>
                      <th className="px-3 py-3">A / S / I / DL</th>
                      <th className="px-4 py-3">Rekomendasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredTeachers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-12 text-center text-sm text-slate-400">
                          Tidak ada data guru pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredTeachers.slice(0, 60).map((g) => (
                        <tr key={g.guru_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-800 dark:text-slate-100 text-sm">{g.nama_guru}</p>
                            <p className="text-xs text-slate-500">NIP: {g.nip || '-'}</p>
                          </td>
                          <td className="px-3 py-3">
                            <span className="font-black text-slate-800 dark:text-slate-100 text-sm">
                              {g.realisasi_jp_pct}%
                            </span>
                            <p className="text-xs text-slate-400">
                              {g.jp_terlaksana} / {g.jp_rencana} JP
                            </p>
                          </td>
                          <td className="px-3 py-3 text-xs font-bold">
                            <span className="text-rose-600">{g.total_alpa}</span> /{' '}
                            <span className="text-amber-600">{g.total_sakit}</span> /{' '}
                            <span className="text-blue-600">{g.total_izin}</span> /{' '}
                            <span className="text-cyan-600">{g.total_dispen}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={cn(
                                'inline-block rounded-lg px-2.5 py-1 text-xs font-bold',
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
          )}

          {/* ── SECTION 3: IMPACT MAP JAM KOSONG & POLA HARI ── */}
          {section === 'impact' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3.5">
                <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                  Kelas &amp; Mapel Terdampak Jam Kosong
                </h4>
                {(analytics?.impact_map || []).length === 0 ? (
                  <p className="text-sm text-slate-400 py-10 text-center">
                    Tidak ada jam kosong yang tercatat pada periode ini.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {analytics!.impact_map.map((item, idx) => (
                      <div
                        key={`${item.kelas_id}-${item.mapel_id}-${idx}`}
                        className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 px-4 py-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 dark:text-slate-100 text-sm truncate">
                            {item.kelas_nama}
                          </p>
                          <p className="text-xs text-slate-500 truncate">{item.mapel_nama}</p>
                        </div>
                        <span className="rounded-lg bg-rose-100 dark:bg-rose-950/70 px-2.5 py-1 text-xs font-black text-rose-700 dark:text-rose-300 shrink-0">
                          -{item.missed_jp} JP ({item.missed_sessions}×)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3.5">
                <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                  Pola Hari Rawan Jam Kosong
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {(analytics?.day_risk || []).map((d) => (
                    <div
                      key={d.day_of_week}
                      className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 text-center"
                    >
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300">{d.day_name}</p>
                      <p className="text-lg font-black text-rose-600 mt-0.5">{d.non_hadir_pct}%</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
});

TeacherHolisticAnalyticsView.displayName = 'TeacherHolisticAnalyticsView';
