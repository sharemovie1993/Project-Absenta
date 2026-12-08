import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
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
  Building2,
  Users,
  Award,
  HeartHandshake,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  dashboardHolisticApi,
  type HolisticScope,
  type StudentEwsItem,
  type StudentQuadrantCode,
} from '@/api/dashboard-holistic.api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export interface StudentHolisticAnalyticsViewProps {
  defaultScope?: HolisticScope;
  fixedJurusanId?: string;
  fixedKelasId?: string;
  compact?: boolean;
  /** Mode khusus dashboard: 'bpbk' mengaktifkan filter Belum BK, Sakit/Izin berulang, & aksi langsung Bimbing */
  mode?: 'default' | 'bpbk';
  /** Callback aksi langsung Guru BK dari baris EWS (membuka EwsBimbinganModal / Profil BK) */
  onOpenBkStudent?: (student: StudentEwsItem) => void;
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

export const StudentHolisticAnalyticsView: React.FC<StudentHolisticAnalyticsViewProps> = React.memo(({
  defaultScope = '1M',
  fixedJurusanId,
  fixedKelasId,
  mode = 'default',
  onOpenBkStudent,
}) => {
  const [, setSearchParams] = useSearchParams();
  const isClassScoped = Boolean(fixedKelasId);
  const isBpbkMode = mode === 'bpbk';
  const [scope, setScope] = useState<HolisticScope>(defaultScope);
  const [detailTab, setDetailTab] = useState<'ews' | 'unit'>('ews');
  const [ewsFilter, setEwsFilter] = useState<
    'ALL' | 'AT_RISK' | 'STREAK' | 'BOLOS' | 'MAPEL_MERAH' | 'PELANGGARAN' | 'BK_AKTIF' | 'BELUM_BK' | 'SAKIT_IZIN'
  >('ALL');
  const [disparityMode, setDisparityMode] = useState<'kelas' | 'jurusan'>('kelas');
  const [ewsSearch, setEwsSearch] = useState('');

  const handleQuickRujukBk = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', 'binaan');
        next.set('subtab', 'disiplin');
        return next;
      },
      { replace: true }
    );
  };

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

  const kbmPct = analytics?.kpi.kbm_hadir_pct ?? 0;
  const nonKbmPct = analytics?.kpi.non_kbm_hadir_pct ?? 0;
  const overallPct =
    analytics?.kpi.kbm_hadir_pct != null && analytics?.kpi.non_kbm_hadir_pct != null
      ? Math.round(((kbmPct + nonKbmPct) / 2) * 10) / 10
      : kbmPct || nonKbmPct;
  const isOnTarget = overallPct >= 85;
  const isWarning = overallPct >= 75 && overallPct < 85;

  // Sorotan Cepat ala Ketarunaan (Terbaik vs Perlu Perhatian) + Ringkasan 360° EWS
  const highlights = useMemo(() => {
    const kelasList = [...(analytics?.disparity.by_kelas || [])].filter((k) => k.total_records > 0);
    const byHadirDesc = [...kelasList].sort((a, b) => b.hadir_pct - a.hadir_pct);
    const bestClass = byHadirDesc[0] || null;
    const worstClass = kelasList[0] || null; // sudah diurutkan Alpa tertinggi
    const worstMapel = analytics?.mapel_risk?.[0] || null;
    const worstDay = analytics?.day_risk?.[0] || null;

    const ewsList = analytics?.ews || [];
    const h360 = analytics?.holistic_360;
    const totalPelanggaranStudents =
      h360?.pelanggaran_students ?? ewsList.filter((s) => (s.pelanggaran_poin || 0) > 0).length;
    const activeBkStudents =
      h360?.bk_active_students ?? ewsList.filter((s) => (s.bk_active_count || 0) > 0).length;
    const unhandledHighRiskBk = ewsList.filter(
      (s) => s.risk_level === 'HIGH' && (s.bk_total_count || 0) === 0
    ).length;
    const mapelMerahStudents =
      h360?.mapel_merah_students ?? ewsList.filter((s) => (s.mapel_merah_count || 0) > 0).length;
    const hasPartialTrailingBucket = Boolean(analytics?.trend?.some((t) => t.is_partial));

    return {
      bestClass,
      worstClass,
      worstMapel,
      worstDay,
      totalPelanggaranStudents,
      activeBkStudents,
      unhandledHighRiskBk,
      mapelMerahStudents,
      hasPartialTrailingBucket,
    };
  }, [analytics]);

  const filteredEws = useMemo(() => {
    const list = analytics?.ews || [];
    return list.filter((item) => {
      if (ewsFilter === 'AT_RISK' && item.quadrant !== 'Q4_AT_RISK') return false;
      if (ewsFilter === 'STREAK' && item.alpa_streak < 2) return false;
      if (ewsFilter === 'BOLOS' && item.quadrant !== 'Q3_INDIKASI_BOLOS') return false;
      if (ewsFilter === 'MAPEL_MERAH' && (item.mapel_merah_count || 0) === 0) return false;
      if (ewsFilter === 'PELANGGARAN' && (item.pelanggaran_poin || 0) === 0) return false;
      if (ewsFilter === 'BK_AKTIF' && (item.bk_active_count || 0) === 0) return false;
      if (ewsFilter === 'BELUM_BK' && (item.bk_active_count || 0) > 0) return false;
      if (ewsFilter === 'SAKIT_IZIN' && (item.total_sakit + item.total_izin) < 4) return false;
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

  const quadrantRows: Array<{
    code: StudentQuadrantCode;
    label: string;
    sub: string;
    barColor: string;
    textCls: string;
    clickFilter?: 'AT_RISK' | 'BOLOS';
  }> = [
    {
      code: 'Q1_TELADAN',
      label: 'Q1 · Teladan',
      sub: 'KBM ≥85% & Non-KBM ≥85%',
      barColor: 'bg-emerald-500',
      textCls: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      code: 'Q2_AKADEMIK_KUAT',
      label: 'Q2 · Hadir KBM Kuat',
      sub: 'Hadir KBM ≥85% · Non-KBM <85%',
      barColor: 'bg-blue-500',
      textCls: 'text-blue-600 dark:text-blue-400',
    },
    {
      code: 'Q3_INDIKASI_BOLOS',
      label: 'Q3 · Indikasi Bolos',
      sub: 'KBM <85% · Non-KBM ≥85%',
      barColor: 'bg-amber-500',
      textCls: 'text-amber-600 dark:text-amber-400',
      clickFilter: 'BOLOS',
    },
    {
      code: 'Q4_AT_RISK',
      label: 'Q4 · Berisiko (At-Risk)',
      sub: 'KBM <85% & Non-KBM <85%',
      barColor: 'bg-rose-500',
      textCls: 'text-rose-600 dark:text-rose-400',
      clickFilter: 'AT_RISK',
    },
  ];

  const totalStudents = Math.max(1, analytics?.meta.total_students_evaluated || 0);
  const mix = analytics?.absence_mix;
  const disparityRows =
    disparityMode === 'kelas'
      ? analytics?.disparity.by_kelas || []
      : analytics?.disparity.by_jurusan || [];

  return (
    <div className="space-y-4">
      {/* ── COMPACT FILTER BAR (GAYA KETARUNAAN — ZERO NOISE, 1-GLANCE) ── */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200 mr-1">
              <Calendar className="w-3.5 h-3.5 text-indigo-600" />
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
                      ? 'bg-indigo-600 text-white shadow-2xs'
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

          <div className="flex items-center gap-2">
            {analytics?.punctuality && (
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                Live {analytics.punctuality.live_coverage_pct}% &bull; Backfill {analytics.punctuality.backfill_coverage_pct}%
              </span>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => refetch()}
              disabled={isFetching}
              className="h-7 px-2 rounded-lg"
              title="Segarkan data"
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
            {/* Panel Kiri (7 Kolom): 3 Angka Kesehatan Utama Sekilas */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-indigo-500" />
                  Ringkasan Kesehatan Siswa
                </span>
                <Badge
                  variant={isOnTarget ? 'success' : isWarning ? 'warning' : 'error'}
                  className="text-[10px] font-black"
                >
                  {isOnTarget ? 'SESUAI TARGET (≥85%)' : isWarning ? 'PERLU PENINGKATAN' : 'DI BAWAH TARGET'}
                </Badge>
              </div>

              <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800">
                {/* 1. Hadir Akademik (KBM) */}
                <div className="pr-3">
                  <span className="text-[11px] font-bold text-slate-400 block">Akademik (KBM)</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                    <span className={`text-2xl sm:text-3xl font-black ${kbmPct >= 85 ? 'text-emerald-600' : kbmPct >= 75 ? 'text-amber-600' : 'text-rose-600'}`}>
                      {analytics?.kpi.kbm_hadir_pct != null ? `${kbmPct}%` : '—'}
                    </span>
                    {deltaBadge(analytics?.kpi.kbm_delta_pct)}
                  </div>
                  <span className="text-[10px] text-slate-400 font-medium block mt-0.5">
                    Target sekolah: ≥85%
                  </span>
                </div>

                {/* 2. Hadir Non-Akademik + Sub-Breakdown 3 Pilar */}
                <div className="px-3">
                  <span className="text-[11px] font-bold text-slate-400 block">Non-Akademik</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                    <span className={`text-2xl sm:text-3xl font-black ${nonKbmPct >= 85 ? 'text-blue-600 dark:text-blue-400' : nonKbmPct >= 75 ? 'text-amber-600' : 'text-rose-600'}`}>
                      {analytics?.kpi.non_kbm_hadir_pct != null ? `${nonKbmPct}%` : '—'}
                    </span>
                    {deltaBadge(analytics?.kpi.non_kbm_delta_pct)}
                  </div>
                  {(() => {
                    const nb = analytics?.non_kbm_breakdown;
                    const pills = [
                      nb?.ketarunaan?.total ? { label: 'Taruna', pct: nb.ketarunaan.pct } : null,
                      nb?.ekskul?.total ? { label: 'Ekskul', pct: nb.ekskul.pct } : null,
                      nb?.pembiasaan?.total ? { label: 'Dhuha', pct: nb.pembiasaan.pct } : null,
                    ].filter(Boolean) as Array<{ label: string; pct: number | null }>;

                    if (pills.length === 0) {
                      return (
                        <span className="text-[10px] text-slate-500 font-semibold block mt-0.5">
                          Ketarunaan, Ekskul, Duha
                        </span>
                      );
                    }
                    return (
                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        {pills.map((p) => (
                          <span
                            key={p.label}
                            className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[9.5px] font-bold text-slate-600 dark:text-slate-300"
                          >
                            {p.label} {p.pct != null ? `${p.pct}%` : '—'}
                          </span>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* 3. Terlambat (Live Only) & Siswa Dievaluasi */}
                <div className="pl-3">
                  <span className="text-[11px] font-bold text-slate-400 block">Telat (Live Only)</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                    <span className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-slate-100">
                      {analytics?.punctuality.late_pct != null ? `${analytics.punctuality.late_pct}%` : 'N/A'}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-semibold block mt-0.5">
                    {(analytics?.meta.total_students_evaluated ?? 0).toLocaleString()} Siswa &bull; {analytics?.punctuality.live_records ?? 0} Live
                  </span>
                </div>
              </div>
            </div>

            {/* Panel Kanan (5 Kolom): Sorotan Cepat & Fokus Pembinaan */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                Sorotan Cepat &amp; Fokus Pembinaan
              </span>

              <div className="space-y-2 text-xs">
                {/* Baris 1: Rombel Terbaik vs Perlu Perhatian (atau Sinyal 360° jika Wali Kelas / BPBK) */}
                {isClassScoped || isBpbkMode ? (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                    <span className="text-slate-500 font-semibold shrink-0">
                      {isBpbkMode ? 'Radar 360° BK:' : 'Radar 360°:'}
                    </span>
                    <div className="flex items-center gap-1.5 font-bold text-[11px] truncate">
                      <span className="text-amber-600 shrink-0">{highlights.totalPelanggaranStudents} Pelanggaran</span>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailTab('ews');
                          setEwsFilter('BELUM_BK');
                        }}
                        className="text-rose-600 hover:underline shrink-0 cursor-pointer"
                      >
                        {highlights.unhandledHighRiskBk} Belum BK
                      </button>
                      <span className="text-slate-300">|</span>
                      <span className="text-indigo-600 shrink-0">{highlights.mapelMerahStudents} Merah</span>
                    </div>
                  </div>
                ) : (
                  highlights.bestClass && highlights.worstClass && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                      <span className="text-slate-500 font-semibold shrink-0">Rombel:</span>
                      <div className="flex items-center gap-2 font-bold truncate">
                        <span className="text-emerald-600 truncate">
                          ★ {highlights.bestClass.unit_nama} ({highlights.bestClass.hadir_pct}%)
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="text-rose-600 truncate">
                          ! {highlights.worstClass.unit_nama} ({highlights.worstClass.hadir_pct}%)
                        </span>
                      </div>
                    </div>
                  )
                )}

                {/* Baris 2: Mapel Rawan & Indikasi Bolos */}
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <span className="text-slate-500 font-semibold shrink-0">Mapel Rawan:</span>
                  <div className="flex items-center gap-2 font-bold truncate">
                    <span className="text-amber-600 truncate">
                      {highlights.worstMapel ? `${highlights.worstMapel.mapel_nama} (A ${highlights.worstMapel.alpa_pct}%)` : '—'}
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="text-indigo-600 shrink-0">
                      {analytics?.kpi.bolos_indication_count ?? 0} Bolos
                    </span>
                  </div>
                </div>

                {/* Baris 2b: Sinyal Holistik 360° Lintas-Modul (Nilai Rapor, Pelanggaran, BK) */}
                {!isClassScoped && !isBpbkMode && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                    <span className="text-slate-500 font-semibold shrink-0">Sinyal 360°:</span>
                    <div className="flex items-center gap-1.5 font-bold text-[11px] truncate">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailTab('ews');
                          setEwsFilter('MAPEL_MERAH');
                        }}
                        className="text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
                        title="Siswa dengan nilai rapor < 75 pada semester aktif"
                      >
                        {highlights.mapelMerahStudents} Merah
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailTab('ews');
                          setEwsFilter('PELANGGARAN');
                        }}
                        className="text-amber-600 hover:underline shrink-0 cursor-pointer"
                        title="Siswa tercatat poin pelanggaran pada periode ini"
                      >
                        {highlights.totalPelanggaranStudents} Pelanggaran
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailTab('ews');
                          setEwsFilter(highlights.activeBkStudents > 0 ? 'BK_AKTIF' : 'BELUM_BK');
                        }}
                        className="text-emerald-600 dark:text-emerald-400 hover:underline shrink-0 cursor-pointer"
                        title="Siswa dalam pembinaan BK aktif"
                      >
                        {highlights.activeBkStudents} BK Aktif
                      </button>
                    </div>
                  </div>
                )}

                {/* Baris 3: Hari Rawan & Radar At-Risk */}
                <button
                  type="button"
                  onClick={() => {
                    setDetailTab('ews');
                    setEwsFilter('AT_RISK');
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/40 hover:border-rose-300 transition-colors cursor-pointer"
                >
                  <span className="text-rose-700 dark:text-rose-300 font-bold flex items-center gap-1 shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Perlu Tindakan:
                  </span>
                  <div className="flex items-center gap-2 font-extrabold">
                    {highlights.worstDay && (
                      <span className="text-slate-700 dark:text-slate-200 hidden sm:inline">
                        {highlights.worstDay.day_name} (A {highlights.worstDay.alpa_pct}%)
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px]">
                      {analytics?.kpi.at_risk_count ?? 0} Siswa At-Risk
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          {/* [WIDGET 2 & 3] GRAFIK TREN (8 KOLOM) & KUADRAN + KOMPOSISI (4 KOLOM)        */}
          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Grafik Tren Kehadiran (8 Kolom) */}
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-tight flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-indigo-500" />
                  Tren Kehadiran Siswa (Akademik vs Non-Akademik)
                </h4>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 font-semibold">
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-indigo-600 inline-block rounded-full" /> KBM
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-emerald-500 inline-block rounded-full" /> Non-KBM
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-amber-500 inline-block rounded-full" /> Target 85%
                  </span>
                </div>
              </div>

              <div className="h-60 sm:h-64 w-full">
                {(analytics?.trend || []).length > 0 ? (
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <AreaChart data={analytics?.trend} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" opacity={0.6} />
                      <XAxis dataKey="bucket" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                      <YAxis domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                      <Tooltip
                        formatter={(v: unknown) => (v !== null && v !== undefined ? [`${String(v)}%`, undefined] : ['Data berjalan (parsial)', undefined])}
                        contentStyle={{ borderRadius: '10px', fontSize: '11px' }}
                      />
                      <ReferenceLine y={85} stroke="#f59e0b" strokeDasharray="4 4" />
                      <Area type="monotone" dataKey="kbm_pct" name="Akademik (KBM)" stroke="#4f46e5" fill="#4f46e5" fillOpacity={0.12} strokeWidth={2} connectNulls />
                      <Area type="monotone" dataKey="non_kbm_pct" name="Non-Akademik" stroke="#10b981" fill="#10b981" fillOpacity={0.1} strokeWidth={2} connectNulls />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    Belum ada data tren periode ini
                  </div>
                )}
              </div>
              {highlights.hasPartialTrailingBucket && (
                <p className="text-[10.5px] text-slate-400 font-medium">
                  * Titik periode berjalan yang datanya belum lengkap disembunyikan agar grafik tidak turun semu ke 0%.
                </p>
              )}
            </div>

            {/* 4 Kuadran Ringkas + Komposisi S/I/A/D (4 Kolom) */}
            <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <h4 className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-tight flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-indigo-500" />
                  Peta 4 Kuadran Siswa
                </h4>
                <div className="space-y-2">
                  {quadrantRows.map((q) => {
                    const count = analytics?.quadrants?.[q.code] ?? 0;
                    const pct = Math.round((count / totalStudents) * 100);
                    return (
                      <div
                        key={q.code}
                        onClick={() => {
                          if (q.clickFilter) {
                            setDetailTab('ews');
                            setEwsFilter(q.clickFilter);
                          }
                        }}
                        className={cn(
                          'space-y-1 rounded-xl p-1.5 transition-colors',
                          q.clickFilter && 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        )}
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

              {mix && mix.total_non_hadir > 0 && (
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-4 gap-1.5 text-center">
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 py-1.5">
                    <span className="block text-[10px] font-bold text-amber-700 dark:text-amber-300">Sakit</span>
                    <span className="text-xs font-black text-amber-800 dark:text-amber-200">{mix.sakit.pct}%</span>
                  </div>
                  <div className="rounded-lg bg-blue-50 dark:bg-blue-950/40 py-1.5">
                    <span className="block text-[10px] font-bold text-blue-700 dark:text-blue-300">Izin</span>
                    <span className="text-xs font-black text-blue-800 dark:text-blue-200">{mix.izin.pct}%</span>
                  </div>
                  <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 py-1.5">
                    <span className="block text-[10px] font-bold text-rose-700 dark:text-rose-300">Alpa</span>
                    <span className="text-xs font-black text-rose-800 dark:text-rose-200">{mix.alpa.pct}%</span>
                  </div>
                  <div className="rounded-lg bg-cyan-50 dark:bg-cyan-950/40 py-1.5">
                    <span className="block text-[10px] font-bold text-cyan-700 dark:text-cyan-300">Dispen</span>
                    <span className="text-xs font-black text-cyan-800 dark:text-cyan-200">{mix.dispen.pct}%</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          {/* [WIDGET 4] DETAIL AKSI: SWITCHER TAB RINGKAS (EWS vs DISPARITAS UNIT)       */}
          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDetailTab('ews')}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all',
                    detailTab === 'ews'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  )}
                >
                  <Users className="w-3.5 h-3.5" />
                  Prioritas Tindakan EWS ({analytics?.ews.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('unit')}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all',
                    detailTab === 'unit'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  )}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  {isClassScoped ? 'Mapel & Hari Rawan Kelas Ini' : 'Peringkat Kelas, Jurusan & Mapel'}
                </button>
              </div>

              {detailTab === 'ews' ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: 'Semua' },
                      { id: 'AT_RISK', label: 'At-Risk' },
                      { id: 'STREAK', label: 'Streak ≥2h' },
                      { id: 'BOLOS', label: 'Bolos' },
                      { id: 'MAPEL_MERAH', label: 'Nilai Merah' },
                      { id: 'PELANGGARAN', label: 'Pelanggaran' },
                      { id: 'BK_AKTIF', label: 'BK Aktif' },
                      ...(isBpbkMode
                        ? [
                            { id: 'BELUM_BK', label: 'Belum BK' },
                            { id: 'SAKIT_IZIN', label: 'Sakit/Izin ≥4×' },
                          ]
                        : []),
                    ] as const
                  )?.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setEwsFilter(f.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer',
                        ewsFilter === f.id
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
                      value={ewsSearch}
                      onChange={(e) => setEwsSearch(e.target.value)}
                      placeholder="Cari siswa..."
                      className="w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-7 pr-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              ) : !isClassScoped ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDisparityMode('kelas')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer',
                      disparityMode === 'kelas'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    Per Kelas
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisparityMode('jurusan')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer',
                      disparityMode === 'jurusan'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    Per Jurusan
                  </button>
                </div>
              ) : null}
            </div>

            {detailTab === 'ews' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[10px] uppercase text-slate-400 border-b border-slate-100 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-3">Siswa &amp; Kelas</th>
                      <th className="py-2 px-2">KBM</th>
                      <th className="py-2 px-2">Non-KBM</th>
                      <th className="py-2 px-2">Alpa</th>
                      <th className="py-2 px-2">Streak</th>
                      <th className="py-2 px-2">Skor &amp; Sinyal 360°</th>
                      <th className="py-2 pl-2">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredEws.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400">
                          Tidak ada siswa yang masuk kategori peringatan.
                        </td>
                      </tr>
                    ) : (
                      filteredEws.slice(0, 25).map((s) => (
                        <tr key={s.siswa_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2 pr-3">
                            <span className="font-bold text-slate-800 dark:text-slate-100">{s.nama_siswa}</span>
                            {!isClassScoped && (
                              <span className="ml-2 text-[11px] text-slate-400">{s.kelas_nama}</span>
                            )}
                          </td>
                          <td className="py-2 px-2 font-bold">{s.kbm_pct != null ? `${s.kbm_pct}%` : '—'}</td>
                          <td className="py-2 px-2 font-bold">{s.non_kbm_pct != null ? `${s.non_kbm_pct}%` : '—'}</td>
                          <td className="py-2 px-2 font-black text-rose-600">{s.total_alpa}×</td>
                          <td className="py-2 px-2">
                            {s.alpa_streak >= 2 ? (
                              <span className="rounded bg-rose-100 dark:bg-rose-950 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                                {s.alpa_streak} hr
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex flex-wrap items-center gap-1">
                              {typeof s.risk_score === 'number' && s.risk_score > 0 && (
                                <span
                                  className={cn(
                                    'rounded px-1.5 py-0.5 text-[10px] font-black',
                                    s.risk_score >= 50
                                      ? 'bg-rose-600 text-white'
                                      : s.risk_score >= 25
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                                  )}
                                  title={
                                    s.risk_factors && s.risk_factors.length > 0
                                      ? `Faktor risiko: ${s.risk_factors.join(' • ')}`
                                      : 'Skor risiko holistik (0-100)'
                                  }
                                >
                                  {s.risk_score}/100
                                </span>
                              )}
                              {(s.pelanggaran_poin || 0) > 0 && (
                                <span
                                  className="rounded bg-amber-100 dark:bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300"
                                  title={`${s.pelanggaran_count || 0} catatan pelanggaran pada periode ini`}
                                >
                                  {s.pelanggaran_poin} pt
                                </span>
                              )}
                              {(s.bk_active_count || 0) > 0 ? (
                                <span className="rounded bg-emerald-100 dark:bg-emerald-950/70 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                  BK Aktif
                                </span>
                              ) : s.risk_level === 'HIGH' && (s.bk_total_count || 0) === 0 ? (
                                <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                  Belum BK
                                </span>
                              ) : null}
                              {(s.mapel_merah_count || 0) > 0 && (
                                <span
                                  className="rounded bg-rose-100 dark:bg-rose-950/70 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300"
                                  title="Jumlah mapel dengan nilai di bawah 75 pada semester aktif"
                                >
                                  {s.mapel_merah_count} Merah
                                </span>
                              )}
                              {(s.pelanggaran_poin || 0) === 0 &&
                                (s.bk_active_count || 0) === 0 &&
                                (s.mapel_merah_count || 0) === 0 &&
                                !(s.risk_level === 'HIGH' && (s.bk_total_count || 0) === 0) && (
                                  <span className="text-slate-300 dark:text-slate-600">—</span>
                                )}
                            </div>
                          </td>
                          <td className="py-2 pl-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={cn(
                                  'rounded-md px-2 py-0.5 text-[10px] font-bold',
                                  s.risk_level === 'HIGH'
                                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                                    : 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                                )}
                              >
                                {s.recommended_action}
                              </span>
                              {isBpbkMode && onOpenBkStudent ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenBkStudent(s)}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer"
                                  title="Tindak lanjuti bimbingan konseling atau buka profil BK siswa"
                                >
                                  <HeartHandshake className="w-3 h-3" />
                                  Bimbing
                                </button>
                              ) : isClassScoped && s.risk_level === 'HIGH' && (s.bk_active_count || 0) === 0 ? (
                                <button
                                  type="button"
                                  onClick={handleQuickRujukBk}
                                  className="inline-flex items-center gap-1 rounded-md bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer"
                                  title="Buka tab Disiplin & Rujukan BK Kelas"
                                >
                                  <HeartHandshake className="w-3 h-3" />
                                  Rujuk BK
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : isClassScoped ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 space-y-2">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Mapel Paling Rawan Alpa di Kelas Ini
                  </p>
                  {(analytics?.mapel_risk || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">Belum ada data kerawanan mapel pada periode ini.</p>
                  ) : (
                    (analytics?.mapel_risk || []).slice(0, 8).map((m) => (
                      <div key={m.mapel_id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate pr-2">
                            {m.mapel_nama}
                          </span>
                          <span className="font-bold shrink-0">
                            <span className="text-emerald-600">{m.hadir_pct}% Hadir</span>
                            <span className="text-slate-300 mx-1.5">|</span>
                            <span className="text-rose-600">{m.alpa_pct}% Alpa</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.min(100, m.hadir_pct)}%` }} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="lg:col-span-5 space-y-2 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800 pt-3 lg:pt-0 lg:pl-5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Hari Paling Rawan Alpa
                  </p>
                  {(analytics?.day_risk || []).map((d) => (
                    <div key={d.day_of_week} className="flex items-center justify-between text-xs py-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{d.day_name}</span>
                      <span className="font-black text-rose-600 shrink-0">
                        Alpa {d.alpa_pct}% <span className="text-[10px] font-normal text-slate-400">({d.alpa_count}×)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 space-y-2.5">
                  {disparityRows.slice(0, 10).map((u) => (
                    <div key={u.unit_id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 dark:text-slate-200">{u.unit_nama}</span>
                        <span className="font-bold">
                          <span className="text-emerald-600">{u.hadir_pct}% Hadir</span>
                          <span className="text-slate-300 mx-1.5">|</span>
                          <span className="text-rose-600">{u.alpa_pct}% Alpa</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, u.hadir_pct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="lg:col-span-5 space-y-2 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800 pt-3 lg:pt-0 lg:pl-5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Mapel Paling Rawan Alpa
                  </p>
                  {(analytics?.mapel_risk || []).slice(0, 6).map((m) => (
                    <div key={m.mapel_id} className="flex items-center justify-between text-xs py-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate pr-2">
                        {m.mapel_nama}
                      </span>
                      <span className="font-black text-rose-600 shrink-0">Alpa {m.alpa_pct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
});

StudentHolisticAnalyticsView.displayName = 'StudentHolisticAnalyticsView';
