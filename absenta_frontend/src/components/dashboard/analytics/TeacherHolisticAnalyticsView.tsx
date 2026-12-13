import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  TrendingUp,
  TrendingDown,
  Minus,
  Flame,
  Sparkles,
  AlertTriangle,
  Search,
  RefreshCw,
  UserCheck,
  Layers,
  Award,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  dashboardHolisticApi,
  type HolisticScope,
  type TeacherQuadrantCode,
} from '@/api/dashboard-holistic.api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { SchoolLearningClimateWidget } from './SchoolLearningClimateWidget';
import { useGerbangEnabled } from '@/hooks/useGerbangEnabled';

export interface TeacherHolisticAnalyticsViewProps {
  defaultScope?: HolisticScope;
  fixedJurusanId?: string;
  publicView?: boolean;
}

const SCOPE_OPTIONS: Array<{ value: HolisticScope; label: string }> = [
  { value: '1W', label: '1 Minggu' },
  { value: '1M', label: '1 Bulan' },
  { value: '1S', label: '1 Semester' },
  { value: '1Y', label: '1 Tahun' },
];

function deltaBadge(v?: number | null) {
  if (v === undefined || v === null) return null;
  if (v === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-400">
        <Minus className="w-3 h-3" /> 0%
      </span>
    );
  }
  if (v > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-black text-emerald-600 dark:text-emerald-400">
        <TrendingUp className="w-3 h-3" /> +{v}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[11px] font-black text-rose-600 dark:text-rose-400">
      <TrendingDown className="w-3 h-3" /> {v}%
    </span>
  );
}

export const TeacherHolisticAnalyticsView: React.FC<TeacherHolisticAnalyticsViewProps> = React.memo(({
  defaultScope = '1M',
  fixedJurusanId,
  publicView = false,
}) => {
  const [scope, setScope] = useState<HolisticScope>(defaultScope);
  const [detailTab, setDetailTab] = useState<'guru' | 'impact'>('guru');
  const [quadFilter, setQuadFilter] = useState<'ALL' | 'SUPERVISI' | 'TERTUNDA' | 'RENTAN_SI'>('ALL');
  const [search, setSearch] = useState('');
  const { isGerbangEnabled: hookGerbangEnabled } = useGerbangEnabled();

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['holistic-teacher-analytics', scope, fixedJurusanId || '', publicView ? 'public' : 'scoped'],
    queryFn: () =>
      dashboardHolisticApi.getTeacherHolistic({
        scope,
        jurusan_id: fixedJurusanId,
        ...(publicView ? { public_view: true } : {}),
      }),
    staleTime: 5 * 60 * 1000,
  });

  const analytics = res?.data;
  const isGerbangEnabled = hookGerbangEnabled && analytics?.meta?.gerbang_enabled !== false;
  const effectiveQuadFilter = !isGerbangEnabled && quadFilter === 'TERTUNDA' ? 'ALL' : quadFilter;
  const realisasiPct = analytics?.kpi.realisasi_jp_pct ?? 0;
  const isOnTarget = realisasiPct >= 85;
  const isWarning = realisasiPct >= 75 && realisasiPct < 85;

  const filteredTeachers = useMemo(() => {
    const list = analytics?.teachers || [];
    return list.filter((t) => {
      if (effectiveQuadFilter === 'SUPERVISI' && t.quadrant !== 'Q4_PRIORITAS_SUPERVISI') return false;
      if (effectiveQuadFilter === 'TERTUNDA' && t.quadrant !== 'Q2_KBM_TERTUNDA') return false;
      if (effectiveQuadFilter === 'RENTAN_SI' && t.quadrant !== 'Q3_RENTAN_SI') return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          t.nama_guru.toLowerCase().includes(q) ||
          (t.nip && t.nip.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [analytics?.teachers, effectiveQuadFilter, search]);

  const topImpact = analytics?.impact_map?.[0] || null;
  const worstDay = analytics?.day_risk?.[0] || null;
  const totalTeachers = Math.max(1, analytics?.meta.total_teachers_evaluated || 0);

  const quadrantRows: Array<{
    code: TeacherQuadrantCode;
    label: string;
    barColor: string;
    textCls: string;
    clickFilter: 'ALL' | 'SUPERVISI' | 'TERTUNDA' | 'RENTAN_SI';
  }> = [
    { code: 'Q1_KONSISTEN', label: 'Q1 · Konsisten (≥90%)', barColor: 'bg-emerald-500', textCls: 'text-emerald-600 dark:text-emerald-400', clickFilter: 'ALL' },
    { code: 'Q3_RENTAN_SI', label: 'Q3 · Rentan S/I', barColor: 'bg-blue-500', textCls: 'text-blue-600 dark:text-blue-400', clickFilter: 'RENTAN_SI' },
    ...(isGerbangEnabled
      ? [{ code: 'Q2_KBM_TERTUNDA' as TeacherQuadrantCode, label: 'Q2 · KBM Tertunda', barColor: 'bg-amber-500', textCls: 'text-amber-600 dark:text-amber-400', clickFilter: 'TERTUNDA' as const }]
      : []),
    { code: 'Q4_PRIORITAS_SUPERVISI', label: 'Q4 · Prioritas Supervisi', barColor: 'bg-rose-500', textCls: 'text-rose-600 dark:text-rose-400', clickFilter: 'SUPERVISI' },
  ];

  const mix = analytics?.absence_mix;

  return (
    <div className="space-y-4">
      {/* ── COMPACT FILTER BAR (GAYA KETARUNAAN — ZERO NOISE) ── */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200 mr-1">
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              Periode:
            </span>
            {SCOPE_OPTIONS.map((p) => {
              const isActive = scope === p.value;
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setScope(p.value)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
            {analytics?.meta && (
              <span className="text-[11px] font-semibold text-slate-400 hidden sm:inline ml-1">
                ({analytics.meta.start_date} – {analytics.meta.end_date})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {analytics?.punctuality && (
              <span
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300"
                title="Live: sesi langsung • Backfill Siswa: melekat ke backfill presensi siswa oleh guru • Backfill Kurikulum: catatan manual keberadaan guru oleh Kurikulum"
              >
                Live {analytics.punctuality.live_coverage_pct}% &bull; Backfill Siswa{' '}
                {analytics.punctuality.backfill_siswa_pct ?? analytics.punctuality.backfill_coverage_pct}% &bull; Backfill Kurikulum{' '}
                {analytics.punctuality.backfill_kurikulum_pct ?? 0}%
              </span>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => refetch()}
              disabled={isFetching}
              className="h-7 px-2 rounded-lg"
              title="Segarkan data guru"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            </Button>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 animate-pulse">
          <div className="lg:col-span-7 h-32 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
          <div className="lg:col-span-5 h-32 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        </div>
      ) : (
        <>
          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          {/* [PAPAN INFORMASI 3-DETIK] EXECUTIVE GLANCE BOARD (IDENTIK KETARUNAAN)       */}
          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            {/* Panel Kiri (7 Kolom): 3 Angka Kesehatan KBM Guru Sekilas */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-emerald-500" />
                  Ringkasan Keterlaksanaan KBM Guru
                </span>
                <Badge
                  variant={isOnTarget ? 'success' : isWarning ? 'warning' : 'error'}
                  className="text-[10px] font-black"
                >
                  {isOnTarget ? 'SESUAI TARGET (≥85%)' : isWarning ? 'PERLU PENINGKATAN' : 'DI BAWAH TARGET'}
                </Badge>
              </div>

              <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800">
                <div className="pr-3">
                  <span className="text-[11px] font-bold text-slate-400 block">Realisasi JP</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                    <span className={`text-2xl sm:text-3xl font-black ${isOnTarget ? 'text-emerald-600' : isWarning ? 'text-amber-600' : 'text-rose-600'}`}>
                      {analytics?.kpi.realisasi_jp_pct != null ? `${realisasiPct}%` : '—'}
                    </span>
                    {deltaBadge(analytics?.kpi.realisasi_jp_delta_pct)}
                  </div>
                  <span className="text-[10px] text-slate-500 font-semibold block mt-0.5">
                    {analytics?.kpi.total_jp_terlaksana ?? 0} / {analytics?.kpi.total_jp_rencana ?? 0} JP
                  </span>
                </div>

                <div className="px-3">
                  <span className="text-[11px] font-bold text-slate-400 block">Hadir Sesi KBM</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                    <span className="text-2xl sm:text-3xl font-black text-blue-600 dark:text-blue-400">
                      {analytics?.kpi.kbm_hadir_pct != null ? `${analytics.kpi.kbm_hadir_pct}%` : '—'}
                    </span>
                    {deltaBadge(analytics?.kpi.kbm_delta_pct)}
                  </div>
                  <span className="text-[10px] text-slate-500 font-semibold block mt-0.5">
                    {analytics?.meta.total_teachers_evaluated ?? 0} Guru Dipantau
                  </span>
                </div>

                <div className="pl-3">
                  <span className="text-[11px] font-bold text-slate-400 block">Tepat Waktu (Live)</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                    <span className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-slate-100">
                      {analytics?.punctuality.on_time_pct != null ? `${analytics.punctuality.on_time_pct}%` : 'N/A'}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-semibold block mt-0.5">
                    {analytics?.punctuality.live_records ?? 0} Sesi Live
                  </span>
                </div>
              </div>
            </div>

            {/* Panel Kanan (5 Kolom): Sorotan Cepat & Fokus Supervisi */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                Sorotan Cepat &amp; Fokus Supervisi
              </span>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-slate-500 font-semibold shrink-0">Kinerja Guru:</span>
                  <div className="flex items-center gap-2 font-bold">
                    <span className="text-emerald-600">
                      ★ {analytics?.quadrants.Q1_KONSISTEN ?? 0} Konsisten
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="text-rose-600">
                      ! {analytics?.quadrants.Q4_PRIORITAS_SUPERVISI ?? 0} Supervisi
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-slate-500 font-semibold shrink-0">Dampak Kelas:</span>
                  <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                    {topImpact ? `${topImpact.kelas_nama} (-${topImpact.missed_jp} JP)` : '0 Kelas Terdampak Jam Kosong'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setDetailTab('impact')}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/40 hover:border-rose-300 transition-colors cursor-pointer"
                >
                  <span className="text-rose-700 dark:text-rose-300 font-bold flex items-center gap-1 shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Jam Kosong:
                  </span>
                  <div className="flex items-center gap-2 font-extrabold">
                    {worstDay && (analytics?.kpi.total_jp_missed ?? 0) > 0 && (
                      <span className="text-slate-700 dark:text-slate-200 hidden sm:inline">
                        {worstDay.day_name} ({worstDay.non_hadir_pct}%)
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px]">
                      {analytics?.kpi.total_jp_missed ?? 0} JP ({analytics?.kpi.affected_classes_count ?? 0} Kls)
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          {/* [WIDGET 2 & 3] GRAFIK TREN JP (8 KOLOM) & 4 KUADRAN GURU (4 KOLOM)          */}
          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-tight flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                  Tren Realisasi JP Mengajar (PKL/Non-KBM Dikecualikan)
                </h4>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 font-semibold">
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 bg-emerald-500 inline-block rounded-xs" /> JP Terlaksana
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 bg-rose-500 inline-block rounded-xs" /> JP Kosong
                  </span>
                </div>
              </div>

              <div className="h-60 sm:h-64 w-full">
                {(analytics?.trend || []).length > 0 ? (
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <BarChart data={analytics?.trend} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" opacity={0.6} />
                      <XAxis dataKey="bucket" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '11px' }} />
                      <Bar dataKey="jp_terlaksana" name="JP Terlaksana" stackId="a" fill="#10b981" />
                      <Bar dataKey="jp_missed" name="JP Kosong" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    Belum ada data tren JP periode ini
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <h4 className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-tight flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-emerald-500" />
                  Peta 4 Kuadran Guru
                </h4>
                <div className="space-y-2">
                  {quadrantRows.map((q) => {
                    const count = analytics?.quadrants?.[q.code] ?? 0;
                    const pct = Math.round((count / totalTeachers) * 100);
                    return (
                      <div
                        key={q.code}
                        onClick={() => {
                          setDetailTab('guru');
                          setQuadFilter(q.clickFilter);
                        }}
                        className="space-y-1 rounded-xl p-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-700 dark:text-slate-200">{q.label}</span>
                          <span className={cn('font-black', q.textCls)}>
                            {count} <span className="text-[10px] font-semibold text-slate-400">({pct}%)</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className={cn('h-full rounded-full', q.barColor)} style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {mix && (
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-4 gap-1.5 text-center">
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 py-1.5">
                    <span className="block text-[10px] font-bold text-amber-700 dark:text-amber-300">Sakit</span>
                    <span className="text-xs font-black text-amber-800 dark:text-amber-200">{mix.sakit.count}</span>
                  </div>
                  <div className="rounded-lg bg-blue-50 dark:bg-blue-950/40 py-1.5">
                    <span className="block text-[10px] font-bold text-blue-700 dark:text-blue-300">Izin</span>
                    <span className="text-xs font-black text-blue-800 dark:text-blue-200">{mix.izin.count}</span>
                  </div>
                  <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 py-1.5">
                    <span className="block text-[10px] font-bold text-rose-700 dark:text-rose-300">Alpa</span>
                    <span className="text-xs font-black text-rose-800 dark:text-rose-200">{mix.alpa.count}</span>
                  </div>
                  <div className="rounded-lg bg-cyan-50 dark:bg-cyan-950/40 py-1.5">
                    <span className="block text-[10px] font-bold text-cyan-700 dark:text-cyan-300">DL</span>
                    <span className="text-xs font-black text-cyan-800 dark:text-cyan-200">{mix.dispen.count}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          {/* [WIDGET 4] DETAIL AKSI: DAFTAR GURU vs IMPACT MAP JAM KOSONG                */}
          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDetailTab('guru')}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all',
                    detailTab === 'guru'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  )}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Daftar Prioritas Guru ({analytics?.teachers.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('impact')}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all',
                    detailTab === 'impact'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  )}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Impact Map Jam Kosong ({analytics?.impact_map.length ?? 0})
                </button>
              </div>

              {detailTab === 'guru' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'ALL', label: 'Semua' },
                    { id: 'SUPERVISI', label: 'Supervisi' },
                    ...(isGerbangEnabled ? [{ id: 'TERTUNDA', label: 'Tertunda' }] : []),
                    { id: 'RENTAN_SI', label: 'Rentan S/I' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setQuadFilter(f.id as any)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer',
                        effectiveQuadFilter === f.id
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Cari guru..."
                      className="w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-7 pr-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              )}
            </div>

            {detailTab === 'guru' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[10px] uppercase text-slate-400 border-b border-slate-100 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-3">Guru &amp; NIP</th>
                      <th className="py-2 px-2">Realisasi JP</th>
                      <th className="py-2 px-2">A / S / I / DL</th>
                      <th className="py-2 pl-2">Rekomendasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredTeachers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400">
                          Tidak ada data guru pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredTeachers.slice(0, 30).map((g) => (
                        <tr key={g.guru_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2 pr-3">
                            <span className="font-bold text-slate-800 dark:text-slate-100">{g.nama_guru}</span>
                            <span className="ml-2 text-[11px] text-slate-400">{g.nip || ''}</span>
                          </td>
                          <td className="py-2 px-2 font-bold">
                            {g.realisasi_jp_pct}%{' '}
                            <span className="text-[10px] font-medium text-slate-400">
                              ({g.jp_terlaksana}/{g.jp_rencana} JP)
                            </span>
                          </td>
                          <td className="py-2 px-2 font-bold">
                            <span className="text-rose-600">{g.total_alpa}</span> /{' '}
                            <span className="text-amber-600">{g.total_sakit}</span> /{' '}
                            <span className="text-blue-600">{g.total_izin}</span> /{' '}
                            <span className="text-cyan-600">{g.total_dispen}</span>
                          </td>
                          <td className="py-2 pl-2">
                            <span
                              className={cn(
                                'rounded-md px-2 py-0.5 text-[10px] font-bold',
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
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(analytics?.impact_map || []).length === 0 ? (
                  <p className="col-span-full py-8 text-center text-xs text-slate-400">
                    Tidak ada kelas terdampak jam kosong pada periode ini.
                  </p>
                ) : (
                  analytics!.impact_map.map((item, idx) => (
                    <div
                      key={`${item.kelas_id}-${item.mapel_id}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 dark:text-slate-100 truncate">{item.kelas_nama}</p>
                        <p className="text-[11px] text-slate-500 truncate">{item.mapel_nama}</p>
                      </div>
                      <span className="rounded-md bg-rose-100 dark:bg-rose-950/70 px-2 py-0.5 text-[11px] font-black text-rose-700 dark:text-rose-300 shrink-0">
                        -{item.missed_jp} JP
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* ── INDEKS IKLIM PEMBELAJARAN AGREGAT (TANPA IDENTITAS GURU & SISWA) ── */}
          <SchoolLearningClimateWidget scope={scope} fixedJurusanId={fixedJurusanId} />
        </>
      )}
    </div>
  );
});

TeacherHolisticAnalyticsView.displayName = 'TeacherHolisticAnalyticsView';
