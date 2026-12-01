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
  Calendar,
  ArrowRight,
  PieChart as PieIcon,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  dashboardHolisticApi,
  type HolisticScope,
  type StudentQuadrantCode,
} from '@/api/dashboard-holistic.api';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export interface StudentHolisticAnalyticsViewProps {
  defaultScope?: HolisticScope;
  fixedJurusanId?: string;
  fixedKelasId?: string;
  compact?: boolean;
}

type StudentSectionTab = 'ringkasan' | 'ews' | 'disparitas';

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

export const StudentHolisticAnalyticsView: React.FC<StudentHolisticAnalyticsViewProps> = React.memo(({
  defaultScope = '1M',
  fixedJurusanId,
  fixedKelasId,
}) => {
  const [scope, setScope] = useState<HolisticScope>(defaultScope);
  const [section, setSection] = useState<StudentSectionTab>('ringkasan');
  const [ewsFilter, setEwsFilter] = useState<'ALL' | 'STREAK' | 'BOLOS' | 'AT_RISK'>('ALL');
  const [disparityMode, setDisparityMode] = useState<'kelas' | 'jurusan'>('kelas');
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
      if (ewsFilter === 'STREAK' && item.alpa_streak < 2) return false;
      if (ewsFilter === 'BOLOS' && item.quadrant !== 'Q3_INDIKASI_BOLOS') return false;
      if (ewsFilter === 'AT_RISK' && item.quadrant !== 'Q4_AT_RISK') return false;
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
  }, [analytics?.ews, ewsFilter, ewsSearch]);

  const quadrantCards: Array<{
    code: StudentQuadrantCode;
    title: string;
    rule: string;
    action: string;
    targetFilter?: 'AT_RISK' | 'BOLOS' | 'ALL';
    accent: string;
    numCls: string;
  }> = [
    {
      code: 'Q1_TELADAN',
      title: 'Q1 · Teladan',
      rule: 'KBM ≥85% & Non-KBM ≥85%',
      action: 'Apresiasi / Beasiswa',
      accent: 'border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20',
      numCls: 'text-emerald-700 dark:text-emerald-300',
    },
    {
      code: 'Q2_AKADEMIK_KUAT',
      title: 'Q2 · Akademik Kuat',
      rule: 'KBM ≥85% · Non-KBM <85%',
      action: 'Pembinaan Taruna',
      accent: 'border-blue-200/80 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-950/20',
      numCls: 'text-blue-700 dark:text-blue-300',
    },
    {
      code: 'Q3_INDIKASI_BOLOS',
      title: 'Q3 · Indikasi Bolos',
      rule: 'KBM <85% · Non-KBM ≥85%',
      action: 'Sidak Piket KBM',
      targetFilter: 'BOLOS',
      accent: 'border-amber-200/80 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20 hover:border-amber-400 cursor-pointer',
      numCls: 'text-amber-700 dark:text-amber-300',
    },
    {
      code: 'Q4_AT_RISK',
      title: 'Q4 · Berisiko (At-Risk)',
      rule: 'KBM <85% & Non-KBM <85%',
      action: 'Prioritas BK / Home Visit',
      targetFilter: 'AT_RISK',
      accent: 'border-rose-200/80 bg-rose-50/60 dark:border-rose-900/50 dark:bg-rose-950/20 hover:border-rose-400 cursor-pointer',
      numCls: 'text-rose-700 dark:text-rose-300',
    },
  ];

  const disparityRows =
    disparityMode === 'kelas'
      ? analytics?.disparity.by_kelas || []
      : analytics?.disparity.by_jurusan || [];

  const mix = analytics?.absence_mix;

  return (
    <div className="space-y-5">
      {/* ── BAR 1: FILTER PERIODE & NAVIGASI FOKUS (GAYA KETARUNAAN — ZERO NOISE) ── */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200">
              <Calendar className="w-4 h-4 text-indigo-600" />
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
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                )}
              >
                {opt.label}
              </button>
            ))}
            {analytics?.meta && (
              <span className="text-xs font-medium text-slate-400 hidden md:inline ml-1">
                {analytics.meta.start_date} – {analytics.meta.end_date} · {analytics.meta.total_students_evaluated} siswa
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
              title="Segarkan data"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            </Button>
          </div>
        </div>

        {/* Sub-Tab Fokus: 1 Layar = 1 Fokus Utama */}
        <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
          {[
            { id: 'ringkasan', label: 'Ringkasan & Tren', icon: TrendingUp },
            {
              id: 'ews',
              label: `Prioritas Tindakan (EWS)`,
              badge: analytics?.ews.length ?? 0,
              icon: Flame,
            },
            { id: 'disparitas', label: 'Peta Kelas, Jurusan & Mapel', icon: Building2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id as StudentSectionTab)}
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
          {/* ── SECTION 1: RINGKASAN & TREN (LEGA & CLEAN) ── */}
          {section === 'ringkasan' && (
            <div className="space-y-5">
              {/* 4 KPI Cards dengan padding lega */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold">Hadir Akademik (KBM)</span>
                    <BookOpen className="w-4 h-4 text-indigo-500" />
                  </div>
                  <div className="mt-2 flex items-center gap-2.5">
                    <span className="text-3xl font-black text-slate-900 dark:text-white">
                      {analytics?.kpi.kbm_hadir_pct !== null && analytics?.kpi.kbm_hadir_pct !== undefined
                        ? `${analytics.kpi.kbm_hadir_pct}%`
                        : '—'}
                    </span>
                    <DeltaBadge value={analytics?.kpi.kbm_delta_pct} />
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5">Kehadiran jam pelajaran</p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold">Hadir Non-Akademik</span>
                    <Shield className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="mt-2 flex items-center gap-2.5">
                    <span className="text-3xl font-black text-slate-900 dark:text-white">
                      {analytics?.kpi.non_kbm_hadir_pct !== null && analytics?.kpi.non_kbm_hadir_pct !== undefined
                        ? `${analytics.kpi.non_kbm_hadir_pct}%`
                        : '—'}
                    </span>
                    <DeltaBadge value={analytics?.kpi.non_kbm_delta_pct} />
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5">Ketarunaan, Upacara, Duha, Apel</p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEwsFilter('AT_RISK');
                    setSection('ews');
                  }}
                  className="text-left rounded-2xl border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 p-5 shadow-2xs hover:border-rose-400 transition-all cursor-pointer"
                >
                  <div className="flex items-center justify-between text-rose-700 dark:text-rose-300">
                    <span className="text-xs font-bold">Siswa Berisiko (At-Risk)</span>
                    <AlertTriangle className="w-4 h-4 text-rose-500" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2.5">
                    <span className="text-3xl font-black text-rose-700 dark:text-rose-300">
                      {analytics?.kpi.at_risk_count ?? 0}
                    </span>
                    <span className="text-xs font-bold text-rose-600/80">
                      {analytics?.kpi.streak_alert_count ?? 0} streak ≥3h
                    </span>
                  </div>
                  <p className="text-xs text-rose-600/80 mt-1.5 inline-flex items-center gap-1 font-semibold">
                    Lihat daftar tindakan <ArrowRight className="w-3 h-3" />
                  </p>
                </button>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold">Terlambat (Live Only)</span>
                    <Clock className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2.5">
                    <span className="text-3xl font-black text-slate-900 dark:text-white">
                      {analytics?.punctuality.late_pct !== null && analytics?.punctuality.late_pct !== undefined
                        ? `${analytics.punctuality.late_pct}%`
                        : 'N/A'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5">
                    Dari {analytics?.punctuality.live_records ?? 0} tap live (non-backfill)
                  </p>
                </div>
              </div>

              {/* 4 Kuadran dalam 1 baris lega (4 kolom di desktop) */}
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    <Award className="w-4 h-4 text-indigo-600" />
                    Segmentasi 4 Kuadran Siswa (Akademik vs Non-Akademik)
                  </h4>
                  <span className="text-xs text-slate-400 hidden sm:inline">
                    Klik kuadran berisiko untuk langsung buka daftar nama
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {quadrantCards.map((q) => {
                    const count = analytics?.quadrants?.[q.code] ?? 0;
                    const clickable = Boolean(q.targetFilter);
                    return (
                      <div
                        key={q.code}
                        onClick={() => {
                          if (q.targetFilter) {
                            setEwsFilter(q.targetFilter);
                            setSection('ews');
                          }
                        }}
                        className={cn('rounded-2xl border p-4 transition-all', q.accent)}
                      >
                        <p className="text-xs font-extrabold text-slate-700 dark:text-slate-200">{q.title}</p>
                        <p className={cn('text-3xl font-black mt-1.5', q.numCls)}>{count}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{q.rule}</p>
                        <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/50 flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          <span>{q.action}</span>
                          {clickable && <ArrowRight className="w-3.5 h-3.5" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Grafik Tren Full-Width + Bar Komposisi Non-Hadir yang Ringkas */}
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                      Tren Kehadiran Akademik (KBM) vs Non-Akademik
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Perbandingan persentase kehadiran siswa sepanjang periode terpilih
                    </p>
                  </div>

                  {/* Komposisi Ketidakhadiran sebagai horizontal pill bar yang bersih */}
                  {mix && mix.total_non_hadir > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span className="inline-flex items-center gap-1 text-slate-400 font-semibold">
                        <PieIcon className="w-3.5 h-3.5" /> Komposisi Non-Hadir:
                      </span>
                      <span className="rounded-lg bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1 text-amber-700 dark:text-amber-300">
                        Sakit {mix.sakit.pct}%
                      </span>
                      <span className="rounded-lg bg-blue-50 dark:bg-blue-950/50 px-2.5 py-1 text-blue-700 dark:text-blue-300">
                        Izin {mix.izin.pct}%
                      </span>
                      <span className="rounded-lg bg-rose-50 dark:bg-rose-950/50 px-2.5 py-1 text-rose-700 dark:text-rose-300">
                        Alpa {mix.alpa.pct}%
                      </span>
                      <span className="rounded-lg bg-cyan-50 dark:bg-cyan-950/50 px-2.5 py-1 text-cyan-700 dark:text-cyan-300">
                        Dispen {mix.dispen.pct}%
                      </span>
                    </div>
                  )}
                </div>

                <div className="h-64 w-full">
                  {(analytics?.trend || []).length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <AreaChart data={analytics?.trend}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                        <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                        <Tooltip
                          formatter={(v: any) => (v !== null ? [`${v}%`, undefined] : ['-', undefined])}
                          contentStyle={{ borderRadius: '12px', fontSize: '12px' }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Area type="monotone" dataKey="kbm_pct" name="Akademik (KBM)" stroke="#4f46e5" fill="#4f46e5" fillOpacity={0.14} strokeWidth={2.5} connectNulls />
                        <Area type="monotone" dataKey="non_kbm_pct" name="Non-Akademik" stroke="#10b981" fill="#10b981" fillOpacity={0.12} strokeWidth={2.5} connectNulls />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-sm text-slate-400">
                      Belum ada data tren periode ini
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── SECTION 2: PRIORITAS TINDAKAN / EWS (FULL-WIDTH LEGA) ── */}
          {section === 'ews' && (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'ALL', label: `Semua Prioritas (${analytics?.ews.length ?? 0})` },
                    { id: 'AT_RISK', label: 'Q4 At-Risk' },
                    { id: 'STREAK', label: 'Alpa Streak ≥2 Hari' },
                    { id: 'BOLOS', label: 'Q3 Indikasi Bolos KBM' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setEwsFilter(t.id as any)}
                      className={cn(
                        'px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer',
                        ewsFilter === t.id
                          ? 'bg-rose-600 text-white shadow-2xs'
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
                    value={ewsSearch}
                    onChange={(e) => setEwsSearch(e.target.value)}
                    placeholder="Cari nama siswa, NIS, atau kelas..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Siswa &amp; Kelas</th>
                      <th className="px-3 py-3">KBM</th>
                      <th className="px-3 py-3">Non-KBM</th>
                      <th className="px-3 py-3">Total Alpa</th>
                      <th className="px-3 py-3">Streak</th>
                      <th className="px-4 py-3">Rekomendasi Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredEws.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-400">
                          Tidak ada siswa yang masuk kategori peringatan pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredEws.slice(0, 50).map((s) => (
                        <tr key={s.siswa_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-800 dark:text-slate-100 text-sm">{s.nama_siswa}</p>
                            <p className="text-xs text-slate-500">
                              {s.kelas_nama} {s.nis ? `· NIS ${s.nis}` : ''}
                            </p>
                          </td>
                          <td className="px-3 py-3 font-bold text-sm">
                            {s.kbm_pct !== null ? `${s.kbm_pct}%` : '—'}
                          </td>
                          <td className="px-3 py-3 font-bold text-sm">
                            {s.non_kbm_pct !== null ? `${s.non_kbm_pct}%` : '—'}
                          </td>
                          <td className="px-3 py-3 font-black text-rose-600 text-sm">{s.total_alpa}×</td>
                          <td className="px-3 py-3">
                            {s.alpa_streak >= 2 ? (
                              <span className="rounded-lg bg-rose-100 dark:bg-rose-950 px-2 py-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                                {s.alpa_streak} hari
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={cn(
                                'inline-block rounded-lg px-2.5 py-1 text-xs font-bold',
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
          )}

          {/* ── SECTION 3: PETA DISPARITAS KELAS/JURUSAN & MAPEL RAWAN (LAPANG) ── */}
          {section === 'disparitas' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                    Disparitas Kehadiran &amp; Alpa per Unit
                  </h4>
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setDisparityMode('kelas')}
                      className={cn(
                        'px-3 py-1 rounded-lg text-xs font-bold cursor-pointer',
                        disparityMode === 'kelas'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      )}
                    >
                      Per Kelas
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisparityMode('jurusan')}
                      className={cn(
                        'px-3 py-1 rounded-lg text-xs font-bold cursor-pointer',
                        disparityMode === 'jurusan'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      )}
                    >
                      Per Jurusan
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {disparityRows.length === 0 ? (
                    <p className="text-sm text-slate-400 py-8 text-center">Belum ada data unit.</p>
                  ) : (
                    disparityRows.slice(0, 12).map((u) => (
                      <div key={u.unit_id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-800 dark:text-slate-100">{u.unit_nama}</span>
                          <div className="flex items-center gap-3">
                            <span className="font-semibold text-emerald-600">Hadir {u.hadir_pct}%</span>
                            <span className="font-bold text-rose-600">Alpa {u.alpa_pct}%</span>
                          </div>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all"
                            style={{ width: `${Math.min(100, u.hadir_pct)}%` }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 space-y-5">
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3.5">
                  <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                    Mapel Paling Rawan Alpa
                  </h4>
                  {(analytics?.mapel_risk || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">Belum ada data mapel KBM.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {analytics!.mapel_risk.slice(0, 6).map((m) => (
                        <div key={m.mapel_id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {m.mapel_nama}
                          </span>
                          <span className="rounded-lg bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 font-black text-rose-700 dark:text-rose-300 shrink-0">
                            Alpa {m.alpa_pct}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3.5">
                  <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                    Pola Hari Rawan Alpa
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {(analytics?.day_risk || []).map((d) => (
                      <div
                        key={d.day_of_week}
                        className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 text-center"
                      >
                        <p className="text-xs font-bold text-slate-600 dark:text-slate-300">{d.day_name}</p>
                        <p className="text-lg font-black text-rose-600 mt-0.5">{d.alpa_pct}%</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
});

StudentHolisticAnalyticsView.displayName = 'StudentHolisticAnalyticsView';
