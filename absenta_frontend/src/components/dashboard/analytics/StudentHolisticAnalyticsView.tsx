import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  Shield,
  AlertTriangle,
  Clock,
  TrendingUp,
  TrendingDown,
  Minus,
  Search,
  RefreshCw,
  BookOpen,
  Award,
  Flame,
  Building2,
  Info,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  dashboardHolisticApi,
  type HolisticScope,
  type StudentQuadrantCode,
} from '@/api/dashboard-holistic.api';
import { CompactSectionCard } from '@/components/dashboard/shared/CompactSectionCard';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export interface StudentHolisticAnalyticsViewProps {
  defaultScope?: HolisticScope;
  fixedJurusanId?: string;
  fixedKelasId?: string;
  compact?: boolean;
}

const SCOPE_OPTIONS: Array<{ value: HolisticScope; label: string }> = [
  { value: '1W', label: '1 Minggu' },
  { value: '1M', label: '1 Bulan' },
  { value: '1S', label: '1 Semester' },
  { value: '1Y', label: '1 Tahun' },
];

const MIX_COLORS = ['#f59e0b', '#3b82f6', '#ef4444', '#06b6d4']; // S, I, A, D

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

export const StudentHolisticAnalyticsView: React.FC<StudentHolisticAnalyticsViewProps> = React.memo(({
  defaultScope = '1M',
  fixedJurusanId,
  fixedKelasId,
}) => {
  const [scope, setScope] = useState<HolisticScope>(defaultScope);
  const [ewsTab, setEwsTab] = useState<'ALL' | 'STREAK' | 'BOLOS'>('ALL');
  const [disparityTab, setDisparityTab] = useState<'kelas' | 'jurusan'>('kelas');
  const [ewsSearch, setEwsSearch] = useState('');

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['holistic-student-analytics', scope, fixedJurusanId || '', fixedKelasId || ''],
    queryFn: () =>
      dashboardHolisticApi.getStudentHolistic({
        scope,
        jurusan_id: fixedJurusanId,
        kelas_id: fixedKelasId,
      }),
    staleTime: 5 * 60 * 1000,
  });

  const analytics = res?.data;

  const filteredEws = useMemo(() => {
    const list = analytics?.ews || [];
    return list.filter((item) => {
      if (ewsTab === 'STREAK' && item.alpa_streak < 2) return false;
      if (ewsTab === 'BOLOS' && item.quadrant !== 'Q3_INDIKASI_BOLOS') return false;
      if (ewsSearch.trim()) {
        const q = ewsSearch.toLowerCase();
        return (
          item.nama_siswa.toLowerCase().includes(q) ||
          (item.nis && item.nis.toLowerCase().includes(q)) ||
          item.kelas_nama.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [analytics?.ews, ewsTab, ewsSearch]);

  const mixPieData = useMemo(() => {
    const mix = analytics?.absence_mix;
    if (!mix || mix.total_non_hadir === 0) return [];
    return [
      { name: 'Sakit', value: mix.sakit.count, pct: mix.sakit.pct },
      { name: 'Izin', value: mix.izin.count, pct: mix.izin.pct },
      { name: 'Alpa', value: mix.alpa.count, pct: mix.alpa.pct },
      { name: 'Dispen', value: mix.dispen.count, pct: mix.dispen.pct },
    ].filter((d) => d.value > 0);
  }, [analytics?.absence_mix]);

  const quadrantCards: Array<{
    code: StudentQuadrantCode;
    title: string;
    rule: string;
    action: string;
    cls: string;
  }> = [
    {
      code: 'Q2_AKADEMIK_KUAT',
      title: 'Q2 · Akademik Kuat',
      rule: 'KBM ≥85% · Non-KBM <85%',
      action: 'Pembinaan Karakter / Taruna',
      cls: 'border-blue-200 bg-blue-50/70 text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200',
    },
    {
      code: 'Q1_TELADAN',
      title: 'Q1 · Siswa Teladan',
      rule: 'KBM ≥85% · Non-KBM ≥85%',
      action: 'Apresiasi / Beasiswa / OSIS',
      cls: 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200',
    },
    {
      code: 'Q4_AT_RISK',
      title: 'Q4 · Berisiko Tinggi (At-Risk)',
      rule: 'KBM <85% · Non-KBM <85%',
      action: 'Prioritas BK / Home Visit',
      cls: 'border-rose-200 bg-rose-50/80 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200',
    },
    {
      code: 'Q3_INDIKASI_BOLOS',
      title: 'Q3 · Indikasi Bolos KBM',
      rule: 'KBM <85% · Non-KBM ≥85%',
      action: 'Sidak Piket Jam Pelajaran',
      cls: 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200',
    },
  ];

  const disparityRows =
    disparityTab === 'kelas'
      ? analytics?.disparity.by_kelas || []
      : analytics?.disparity.by_jurusan || [];

  return (
    <div className="space-y-4">
      {/* Header & Scope Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
        <div>
          <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            Analitik Kondisi Siswa (Akademik KBM &amp; Non-Akademik)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
            {analytics?.meta ? (
              <>
                <span>
                  Periode: <strong>{analytics.meta.start_date}</strong> s.d.{' '}
                  <strong>{analytics.meta.end_date}</strong> ({analytics.meta.total_students_evaluated} siswa)
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                  <Info className="w-3 h-3 text-indigo-500" />
                  Live {analytics.punctuality.live_coverage_pct}% · Backfill {analytics.punctuality.backfill_coverage_pct}%
                </span>
              </>
            ) : (
              <span>Memuat cakupan data presensi...</span>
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
                    ? 'bg-indigo-600 text-white shadow-xs'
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
            title="Segarkan analitik"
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
                <span className="text-[11px] font-bold text-slate-500">Hadir Akademik (KBM)</span>
                <BookOpen className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-800 dark:text-slate-100">
                  {analytics?.kpi.kbm_hadir_pct !== null && analytics?.kpi.kbm_hadir_pct !== undefined
                    ? `${analytics.kpi.kbm_hadir_pct}%`
                    : '—'}
                </span>
                <DeltaPill value={analytics?.kpi.kbm_delta_pct} />
              </div>
              <p className="text-[10px] text-slate-400 mt-1">Berbasis Live + Backfill KBM</p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500">Hadir Non-Akademik</span>
                <Shield className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-800 dark:text-slate-100">
                  {analytics?.kpi.non_kbm_hadir_pct !== null && analytics?.kpi.non_kbm_hadir_pct !== undefined
                    ? `${analytics.kpi.non_kbm_hadir_pct}%`
                    : '—'}
                </span>
                <DeltaPill value={analytics?.kpi.non_kbm_delta_pct} />
              </div>
              <p className="text-[10px] text-slate-400 mt-1">Ketarunaan, Upacara, Duha, Apel</p>
            </div>

            <div className="rounded-2xl border border-rose-200/70 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 p-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Siswa Berisiko (EWS)</span>
                <AlertTriangle className="w-4 h-4 text-rose-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-black text-rose-700 dark:text-rose-300">
                  {analytics?.kpi.at_risk_count ?? 0}
                </span>
                <span className="text-[10px] font-bold text-rose-600/80 dark:text-rose-400">
                  {analytics?.kpi.streak_alert_count ?? 0} Streak ≥3h
                </span>
              </div>
              <p className="text-[10px] text-rose-600/70 dark:text-rose-400/80 mt-1">
                +{analytics?.kpi.bolos_indication_count ?? 0} indikasi bolos KBM
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500">Terlambat (Live Only)</span>
                <Clock className="w-4 h-4 text-amber-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-800 dark:text-slate-100">
                  {analytics?.punctuality.late_pct !== null && analytics?.punctuality.late_pct !== undefined
                    ? `${analytics.punctuality.late_pct}%`
                    : 'N/A'}
                </span>
                {analytics?.punctuality.avg_late_minutes !== null &&
                  analytics?.punctuality.avg_late_minutes !== undefined && (
                    <span className="text-[10px] font-semibold text-amber-600">
                      ~{analytics.punctuality.avg_late_minutes} mnt
                    </span>
                  )}
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Dari {analytics?.punctuality.live_records ?? 0} tap live (non-backfill)
              </p>
            </div>
          </div>

          {/* Row 2: 4 Kuadran + Tren & Komposisi */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6">
              <CompactSectionCard
                title="Matriks 4 Kuadran Kondisi Siswa (Akademik vs Non-Akademik)"
                icon={Award}
                iconColor="indigo"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {quadrantCards.map((q) => (
                    <div key={q.code} className={cn('rounded-xl border p-3 transition-all', q.cls)}>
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
                title="Tren Kehadiran (KBM vs Non-KBM) & Komposisi Non-Hadir"
                icon={TrendingUp}
                iconColor="blue"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center pt-1">
                  <div className="sm:col-span-7 h-44">
                    {(analytics?.trend || []).length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <AreaChart data={analytics?.trend}>
                          <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                          <XAxis dataKey="bucket" tick={{ fontSize: 9 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 9 }} unit="%" />
                          <Tooltip
                            formatter={(v: any) => (v !== null ? [`${v}%`, undefined] : ['-', undefined])}
                            contentStyle={{ borderRadius: '10px', fontSize: '11px' }}
                          />
                          <Legend wrapperStyle={{ fontSize: '10px' }} />
                          <Area type="monotone" dataKey="kbm_pct" name="KBM" stroke="#4f46e5" fill="#4f46e5" fillOpacity={0.15} strokeWidth={2} connectNulls />
                          <Area type="monotone" dataKey="non_kbm_pct" name="Non-KBM" stroke="#10b981" fill="#10b981" fillOpacity={0.12} strokeWidth={2} connectNulls />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400">
                        Belum ada data tren periode ini
                      </div>
                    )}
                  </div>

                  <div className="sm:col-span-5 flex flex-col items-center">
                    <div className="h-32 w-full">
                      {mixPieData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                          <PieChart>
                            <Pie data={mixPieData} dataKey="value" nameKey="name" innerRadius={28} outerRadius={48} paddingAngle={2}>
                              {mixPieData.map((_, idx) => (
                                <Cell key={idx} fill={MIX_COLORS[idx % MIX_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '11px' }} />
                          </PieChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full flex items-center justify-center text-[11px] text-slate-400">
                          0 Ketidakhadiran
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap justify-center gap-x-2 gap-y-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      <span>S: {analytics?.absence_mix.sakit.pct ?? 0}%</span>
                      <span>I: {analytics?.absence_mix.izin.pct ?? 0}%</span>
                      <span className="text-rose-600">A: {analytics?.absence_mix.alpa.pct ?? 0}%</span>
                      <span>D: {analytics?.absence_mix.dispen.pct ?? 0}%</span>
                    </div>
                  </div>
                </div>
              </CompactSectionCard>
            </div>
          </div>

          {/* Row 3: EWS Table + Disparitas Unit & Mapel Rawan */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7">
              <CompactSectionCard
                title="Early Warning System (EWS) — Daftar Prioritas Tindakan"
                icon={Flame}
                iconColor="rose"
              >
                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {[
                        { id: 'ALL', label: `Semua EWS (${analytics?.ews.length ?? 0})` },
                        { id: 'STREAK', label: 'Alpa Streak ≥2h' },
                        { id: 'BOLOS', label: 'Indikasi Bolos KBM' },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setEwsTab(t.id as any)}
                          className={cn(
                            'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer',
                            ewsTab === t.id
                              ? 'bg-rose-600 text-white'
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
                        value={ewsSearch}
                        onChange={(e) => setEwsSearch(e.target.value)}
                        placeholder="Cari siswa / kelas..."
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-2.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500 sticky top-0">
                        <tr>
                          <th className="px-3 py-2">Siswa</th>
                          <th className="px-2 py-2">KBM</th>
                          <th className="px-2 py-2">Non-KBM</th>
                          <th className="px-2 py-2">Alpa</th>
                          <th className="px-2 py-2">Streak</th>
                          <th className="px-3 py-2">Rekomendasi Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredEws.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-3 py-8 text-center text-slate-400">
                              Tidak ada siswa yang masuk kategori peringatan pada filter ini.
                            </td>
                          </tr>
                        ) : (
                          filteredEws.slice(0, 30).map((s) => (
                            <tr key={s.siswa_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                              <td className="px-3 py-2">
                                <p className="font-bold text-slate-800 dark:text-slate-100">{s.nama_siswa}</p>
                                <p className="text-[10px] text-slate-500">
                                  {s.kelas_nama} {s.nis ? `· ${s.nis}` : ''}
                                </p>
                              </td>
                              <td className="px-2 py-2 font-bold">
                                {s.kbm_pct !== null ? `${s.kbm_pct}%` : '—'}
                              </td>
                              <td className="px-2 py-2 font-bold">
                                {s.non_kbm_pct !== null ? `${s.non_kbm_pct}%` : '—'}
                              </td>
                              <td className="px-2 py-2 font-black text-rose-600">{s.total_alpa}×</td>
                              <td className="px-2 py-2 font-bold">
                                {s.alpa_streak >= 2 ? (
                                  <span className="rounded bg-rose-100 dark:bg-rose-950 px-1.5 py-0.5 text-[10px] text-rose-700 dark:text-rose-300">
                                    {s.alpa_streak} hr
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={cn(
                                    'inline-block rounded-md px-2 py-0.5 text-[10px] font-bold',
                                    s.risk_level === 'HIGH'
                                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                                      : 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                                  )}
                                >
                                  {s.recommended_action}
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

            <div className="lg:col-span-5 space-y-4">
              <CompactSectionCard
                title="Disparitas Alpa Unit & Mapel Rawan"
                icon={Building2}
                iconColor="amber"
              >
                <div className="space-y-3 pt-1">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDisparityTab('kelas')}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer',
                        disparityTab === 'kelas'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      )}
                    >
                      Per Kelas
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisparityTab('jurusan')}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer',
                        disparityTab === 'jurusan'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      )}
                    >
                      Per Jurusan
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {disparityRows.length === 0 ? (
                      <p className="text-xs text-slate-400 py-4 text-center">Belum ada data unit.</p>
                    ) : (
                      disparityRows.slice(0, 8).map((u) => (
                        <div
                          key={u.unit_id}
                          className="flex items-center justify-between text-xs rounded-lg bg-slate-50 dark:bg-slate-800/50 px-2.5 py-1.5"
                        >
                          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {u.unit_nama}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] font-semibold text-emerald-600">
                              Hadir {u.hadir_pct}%
                            </span>
                            <span className="rounded bg-rose-100 dark:bg-rose-950/60 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                              Alpa {u.alpa_pct}%
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Mapel Paling Rawan & Hari Rawan */}
                  {(analytics?.mapel_risk || []).length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                        Mapel dengan Alpa Tertinggi:
                      </p>
                      <div className="space-y-1">
                        {analytics!.mapel_risk.slice(0, 4).map((m) => (
                          <div key={m.mapel_id} className="flex items-center justify-between text-[11px]">
                            <span className="truncate text-slate-700 dark:text-slate-300">{m.mapel_nama}</span>
                            <span className="font-bold text-rose-600 shrink-0">Alpa {m.alpa_pct}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(analytics?.day_risk || []).length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-500">Hari Rawan Alpa:</span>
                      {analytics!.day_risk.slice(0, 3).map((d) => (
                        <span
                          key={d.day_of_week}
                          className="rounded-full bg-amber-100 dark:bg-amber-950/50 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300"
                        >
                          {d.day_name} ({d.alpa_pct}%)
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

StudentHolisticAnalyticsView.displayName = 'StudentHolisticAnalyticsView';
