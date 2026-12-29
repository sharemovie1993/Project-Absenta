import React, { useState, useMemo, useCallback } from 'react';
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
  Building2,
  Users,
  Award,
  HeartHandshake,
  BookOpen,
  ShieldAlert,
  Briefcase,
  Clock,
  Trophy,
  Settings2,
  MessageCircle,
  ClipboardCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  LabelList,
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
import { EwsPolicyConfigModal } from './EwsPolicyConfigModal';
import { WalasEwsActionModal, type WalasEwsActionMode } from './WalasEwsActionModal';
import { SiswaDetailModal } from '@/components/academic/siswa/SiswaDetailModal';

export interface StudentHolisticAnalyticsViewProps {
  defaultScope?: HolisticScope;
  fixedJurusanId?: string;
  fixedKelasId?: string;
  compact?: boolean;
  /** Mode khusus dashboard: 'bpbk' mengaktifkan filter Belum BK, Sakit/Izin berulang, & aksi langsung Bimbing */
  mode?: 'default' | 'bpbk';
  /** Callback aksi langsung Guru BK dari baris EWS (membuka EwsBimbinganModal / Profil BK) */
  onOpenBkStudent?: (student: StudentEwsItem) => void;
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

export const StudentHolisticAnalyticsView: React.FC<StudentHolisticAnalyticsViewProps> = React.memo(({
  defaultScope = '1M',
  fixedJurusanId,
  fixedKelasId,
  mode = 'default',
  onOpenBkStudent,
  publicView = false,
}) => {
  const isClassScoped = Boolean(fixedKelasId);
  const isBpbkMode = mode === 'bpbk';
  const [scope, setScope] = useState<HolisticScope>(defaultScope);
  const [detailTab, setDetailTab] = useState<'ews' | 'unit'>('ews');
  const [ewsFilter, setEwsFilter] = useState<
    'ALL' | 'AT_RISK' | 'STREAK' | 'BOLOS' | 'MAPEL_MERAH' | 'PELANGGARAN' | 'BK_AKTIF' | 'BELUM_BK' | 'SAKIT_IZIN'
  >('ALL');
  const [disparityMode, setDisparityMode] = useState<'kelas' | 'jurusan'>('kelas');
  const [ewsSearch, setEwsSearch] = useState('');
  const [ewsPage, setEwsPage] = useState(1);
  const EWS_PAGE_SIZE = 15;
  const [isEwsPolicyOpen, setIsEwsPolicyOpen] = useState(false);
  const [selectedProfileSiswaId, setSelectedProfileSiswaId] = useState<string | null>(null);
  const [walasActionModal, setWalasActionModal] = useState<{
    isOpen: boolean;
    mode: WalasEwsActionMode;
    student: StudentEwsItem | null;
  }>({ isOpen: false, mode: 'pembinaan', student: null });

  const handleOpenWalasAction = useCallback((mode: WalasEwsActionMode, student: StudentEwsItem) => {
    setWalasActionModal({ isOpen: true, mode, student });
  }, []);

  const handleWhatsAppParent = useCallback((student: StudentEwsItem) => {
    const issues: string[] = [];
    if (student.total_alpa > 0) issues.push(`Alpa ${student.total_alpa} hari`);
    if (student.alpa_streak >= 2) issues.push(`Alpa berturut-turut ${student.alpa_streak} hari`);
    if ((student.mapel_merah_count || 0) > 0) issues.push(`${student.mapel_merah_count} mapel di bawah KKM`);
    if ((student.pelanggaran_poin || 0) > 0) issues.push(`Pelanggaran ${student.pelanggaran_poin} poin`);

    const msg =
      `Assalamu'alaikum Wr. Wb. Bapak/Ibu Orang Tua/Wali dari *${student.nama_siswa}* (${student.kelas_nama}).\n\n` +
      `Saya selaku Wali Kelas ingin menyampaikan pemantauan perkembangan Ananda di sekolah:\n` +
      (issues.length > 0 ? issues.map((i) => `• ${i}`).join('\n') : '• Memerlukan perhatian kehadiran & belajar') +
      `\n\nMohon kerja sama dan konfirmasi Bapak/Ibu agar kita dapat membina Ananda bersama. Terima kasih.`;

    const rawPhone = (student.parent_phone || '').replace(/\D/g, '');
    if (!rawPhone) {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(msg).catch(() => {});
      }
      toast.info(
        `Nomor HP orang tua ${student.nama_siswa} belum tercatat. Draf pesan WA sudah disalin ke clipboard.`
      );
      return;
    }

    const waPhone = rawPhone.startsWith('0') ? `62${rawPhone.slice(1)}` : rawPhone.startsWith('62') ? rawPhone : `62${rawPhone}`;
    window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  }, []);

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['holistic-student-analytics', scope, fixedJurusanId || '', fixedKelasId || '', publicView ? 'public' : 'scoped'],
    queryFn: () =>
      dashboardHolisticApi.getStudentHolistic({
        scope,
        jurusan_id: fixedJurusanId,
        kelas_id: fixedKelasId,
        ...(publicView ? { public_view: true } : {}),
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

  // Pangkas titik ekor paling kanan yang keduanya null (is_partial) agar sumbu-X tidak menyisakan ruang kosong
  const chartTrendData = useMemo(() => {
    const raw = analytics?.trend || [];
    if (raw.length <= 2) return raw;
    let endIdx = raw.length - 1;
    while (endIdx >= 2 && raw[endIdx]?.kbm_pct == null && raw[endIdx]?.non_kbm_pct == null) {
      endIdx--;
    }
    return raw.slice(0, endIdx + 1);
  }, [analytics?.trend]);

  const formatTrendBucketLabel = (bucket: string): string => {
    const match = String(bucket || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return bucket;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const mIdx = Number(match[2]) - 1;
    const day = Number(match[3]);
    return `${day} ${months[mIdx] || match[2]}`;
  };

  const trendMeta = useMemo(() => {
    const vals: number[] = [];
    let latestKbmPct: number | null = null;
    let latestNonKbmPct: number | null = null;
    for (const pt of chartTrendData) {
      if (pt.kbm_pct !== null && pt.kbm_pct !== undefined && !isNaN(Number(pt.kbm_pct))) {
        const v = Number(pt.kbm_pct);
        vals.push(v);
        latestKbmPct = Math.round(v * 10) / 10;
      }
      if (pt.non_kbm_pct !== null && pt.non_kbm_pct !== undefined && !isNaN(Number(pt.non_kbm_pct))) {
        const v = Number(pt.non_kbm_pct);
        vals.push(v);
        latestNonKbmPct = Math.round(v * 10) / 10;
      }
    }
    const yMin =
      vals.length > 0
        ? Math.max(0, Math.min(70, Math.floor((Math.min(...vals, 85) - 8) / 10) * 10))
        : 0;
    return { yMin, latestKbmPct, latestNonKbmPct };
  }, [chartTrendData]);

  // Urutan kronologis Senin..Sabtu untuk grafik batang Pola Kerawanan Hari
  const dayRiskChartData = useMemo(() => {
    const list = [...(analytics?.day_risk || [])];
    const maxAlpa = Math.max(0.1, ...(list?.map((d) => d.alpa_pct) || []));
    return (
      list
        .sort((a, b) => {
          const da = a.day_of_week === 0 ? 7 : a.day_of_week;
          const db = b.day_of_week === 0 ? 7 : b.day_of_week;
          return da - db;
        })
        ?.map((d) => ({
          ...d,
          short_day: d.day_name.slice(0, 3),
          fill:
            d.alpa_pct >= maxAlpa * 0.85 && d.alpa_pct > 0
              ? '#f43f5e'
              : d.alpa_pct >= maxAlpa * 0.5 && d.alpa_pct > 0
              ? '#f59e0b'
              : '#6366f1',
        })) || []
    );
  }, [analytics?.day_risk]);

  // Data Donut Komposisi Ketidakhadiran (Sakit / Izin / Alpa / Dispen)
  const absenceDonutData = useMemo(() => {
    if (!mix || mix.total_non_hadir <= 0) return [];
    return [
      { name: 'Sakit', value: mix.sakit.count, pct: mix.sakit.pct, color: '#f59e0b' },
      { name: 'Izin', value: mix.izin.count, pct: mix.izin.pct, color: '#3b82f6' },
      { name: 'Alpa', value: mix.alpa.count, pct: mix.alpa.pct, color: '#f43f5e' },
      { name: 'Dispen', value: mix.dispen.count, pct: mix.dispen.pct, color: '#06b6d4' },
    ].filter((d) => d.value > 0);
  }, [mix]);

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
            {SCOPE_OPTIONS?.map((p) => {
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
                {/* 1. Hadir Akademik (KBM) */}
                <div className="sm:pr-3 flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-400 block">Akademik (KBM)</span>
                    <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                      <span className={`text-2xl sm:text-3xl font-black leading-none ${kbmPct >= 85 ? 'text-emerald-600' : kbmPct >= 75 ? 'text-amber-600' : 'text-rose-600'}`}>
                        {analytics?.kpi.kbm_hadir_pct != null ? `${kbmPct}%` : '—'}
                      </span>
                      {deltaBadge(analytics?.kpi.kbm_delta_pct)}
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium block mt-1">
                      Target sekolah: ≥85%
                    </span>
                  </div>
                </div>

                {/* 2. Hadir Non-Akademik + Sub-Breakdown 3 Pilar */}
                <div className="sm:px-3 flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Flame className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-400 block">Non-Akademik</span>
                    <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                      <span className={`text-2xl sm:text-3xl font-black leading-none ${nonKbmPct >= 85 ? 'text-blue-600 dark:text-blue-400' : nonKbmPct >= 75 ? 'text-amber-600' : 'text-rose-600'}`}>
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
                          <span className="text-[10px] text-slate-500 font-semibold block mt-1">
                            Ketarunaan, Ekskul, Duha
                          </span>
                        );
                      }
                      return (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {pills?.map((p) => (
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
                </div>

                {/* 3. Terlambat (Live Only) & Siswa Dievaluasi */}
                <div className="sm:pl-3 flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-400 block">Telat (Live Only)</span>
                    <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                      <span className="text-2xl sm:text-3xl font-black leading-none text-slate-800 dark:text-slate-100">
                        {analytics?.punctuality.late_pct != null ? `${analytics.punctuality.late_pct}%` : 'N/A'}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 font-semibold block mt-1">
                      {(analytics?.meta.total_students_evaluated ?? 0).toLocaleString()} Siswa &bull; {analytics?.punctuality.live_records ?? 0} Live
                    </span>
                  </div>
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
          {/* [PILAR HOLISTIK 360°] DONUT & BAR CHARTS: RAPOR · KARAKTER · VOKASI SMK     */}
          {/* ═══════════════════════════════════════════════════════════════════════════ */}
          {analytics?.pillars && (() => {
            const ac = analytics.pillars.academic;
            const ch = analytics.pillars.character;
            const vc = analytics.pillars.vocational;
            const showVocational =
              vc.is_vocational_school ||
              vc.pkl_total > 0 ||
              vc.ukk_certified_students > 0 ||
              vc.tracer_filled > 0 ||
              vc.alumni_total > 0;
            const distTotal = Math.max(1, ac.distribution.total_entries);
            const unggulPct = Math.round((ac.distribution.unggul / distTotal) * 100);
            const baikPct = Math.round((ac.distribution.baik / distTotal) * 100);
            const tuntasPct = Math.round((ac.distribution.tuntas / distTotal) * 100);
            const merahPct = Math.max(0, 100 - unggulPct - baikPct - tuntasPct);
            const displayPassRatePct =
              ac.distribution.total_entries > 0 ? Math.max(0, 100 - merahPct) : null;

            const academicDonutData =
              ac.distribution.total_entries > 0
                ? [
                    { name: 'Unggul (≥90)', value: ac.distribution.unggul, color: '#10b981' },
                    { name: 'Baik (80-89)', value: ac.distribution.baik, color: '#6366f1' },
                    { name: 'Cukup Tuntas', value: ac.distribution.tuntas, color: '#38bdf8' },
                    { name: 'Di Bawah KKTP', value: ac.distribution.belum_tuntas, color: '#f43f5e' },
                  ].filter((d) => d.value > 0)
                : [{ name: 'Belum ada nilai', value: 1, color: '#e2e8f0' }];

            const pklCompletionPct =
              vc.pkl_total > 0 ? Math.round((vc.pkl_selesai / vc.pkl_total) * 100) : 0;
            const pklOther = Math.max(0, vc.pkl_total - vc.pkl_selesai - vc.pkl_aktif);

            const vocationalDonutMode: 'tracer' | 'pkl' | 'empty' =
              vc.tracer_filled > 0 ? 'tracer' : vc.pkl_total > 0 ? 'pkl' : 'empty';

            const vocationalDonutData =
              vocationalDonutMode === 'tracer'
                ? [
                    { name: 'Bekerja', value: vc.bekerja_count, color: '#10b981' },
                    { name: 'Kuliah', value: vc.kuliah_count, color: '#6366f1' },
                    { name: 'Wirausaha', value: vc.wirausaha_count, color: '#f59e0b' },
                    { name: 'Mencari/Lainnya', value: vc.mencari_count, color: '#94a3b8' },
                  ].filter((d) => d.value > 0)
                : vocationalDonutMode === 'pkl'
                ? [
                    { name: 'PKL Tuntas', value: vc.pkl_selesai, color: '#10b981' },
                    { name: 'PKL Aktif', value: vc.pkl_aktif, color: '#06b6d4' },
                    { name: 'Persiapan/Lainnya', value: pklOther, color: '#cbd5e1' },
                  ].filter((d) => d.value > 0)
                : [{ name: 'Belum ada data', value: 1, color: '#e2e8f0' }];

            const subjectFocusList =
              ac.lowest_subjects.length > 0 ? ac.lowest_subjects.slice(0, 3) : ac.highest_subjects.slice(0, 3);

            return (
              <div
                className={cn(
                  'grid grid-cols-1 gap-3.5',
                  showVocational ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
                )}
              >
                {/* ── PILAR 1: CAPAIAN AKADEMIK (DONUT KKTP + BAR MAPEL) ── */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        Capaian Akademik (Rapor)
                      </span>
                      {ac.period_label ? (
                        <span
                          className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 truncate"
                          title={
                            ac.is_fallback_period
                              ? 'Menampilkan periode terakhir yang sudah memiliki nilai rapor'
                              : 'Periode akademik aktif'
                          }
                        >
                          {ac.period_label}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-semibold">Belum ada nilai</span>
                      )}
                    </div>

                    {/* Donut Sebaran Ketuntasan KKTP + Ringkasan Nilai */}
                    <div className="flex items-center gap-3.5">
                      <div className="relative w-24 h-24 shrink-0">
                        <ResponsiveContainer minWidth={0} width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={academicDonutData}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              innerRadius={30}
                              outerRadius={44}
                              paddingAngle={academicDonutData.length > 1 ? 2 : 0}
                              stroke="none"
                            >
                              {academicDonutData?.map((entry) => (
                                <Cell key={entry.name} fill={entry.color} />
                              ))}
                            </Pie>
                            {ac.distribution.total_entries > 0 && (
                              <Tooltip
                                formatter={(v: unknown, name: unknown) => [
                                  `${Number(v || 0).toLocaleString()} nilai`,
                                  String(name || ''),
                                ]}
                                contentStyle={{ borderRadius: '10px', fontSize: '11px' }}
                              />
                            )}
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                          <span className="text-sm font-black text-slate-800 dark:text-slate-100 leading-none">
                            {displayPassRatePct != null ? `${displayPassRatePct}%` : '—'}
                          </span>
                          <span className="text-[8.5px] font-bold text-slate-400 mt-0.5">Nilai Tuntas</span>
                        </div>
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold text-slate-400 block">Rata-rata Rapor</span>
                            <span className="text-lg font-black text-indigo-600 dark:text-indigo-400 leading-tight">
                              {ac.avg_score != null ? ac.avg_score : '—'}
                            </span>
                            <span className="text-[9.5px] text-slate-400 ml-1">(KKTP {ac.default_kkm})</span>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] font-bold text-slate-400 block">Tuntas Penuh</span>
                            <span className="text-sm font-black text-slate-800 dark:text-slate-100">
                              {ac.students_fully_passed.toLocaleString()}
                            </span>
                            <span className="text-[9.5px] text-slate-400">
                              /{ac.students_graded.toLocaleString()} siswa
                            </span>
                          </div>
                        </div>

                        {ac.distribution.total_entries > 0 && (
                          <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-bold pt-0.5">
                            <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300 truncate">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                              ≥90: {unggulPct}%
                            </span>
                            <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300 truncate">
                              <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                              80-89: {baikPct}%
                            </span>
                            <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300 truncate">
                              <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                              Tuntas: {tuntasPct}%
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setDetailTab('ews');
                                setEwsFilter('MAPEL_MERAH');
                              }}
                              className="flex items-center gap-1 text-rose-600 hover:underline truncate cursor-pointer text-left"
                              title={`${ac.students_with_red} siswa memiliki nilai di bawah KKTP`}
                            >
                              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                              &lt;KKTP: {merahPct}% ({ac.students_with_red} siswa)
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bar Horizontal Mapel Perlu Penguatan */}
                  {subjectFocusList.length > 0 ? (
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-extrabold uppercase tracking-wider text-slate-400">
                          Mapel Perlu Penguatan (Rata² Terendah)
                        </span>
                        <span className="font-bold text-slate-400">
                          {ac.distribution.total_entries.toLocaleString()} nilai
                        </span>
                      </div>
                      {subjectFocusList?.map((m) => {
                        const isBelowKkm = m.avg_score < ac.default_kkm;
                        return (
                          <div key={m.mapel_id} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-slate-700 dark:text-slate-200 truncate pr-2">
                                {m.mapel_nama}
                              </span>
                              <span className="font-bold shrink-0">
                                <span className={isBelowKkm ? 'text-rose-600' : 'text-indigo-600 dark:text-indigo-400'}>
                                  {m.avg_score}
                                </span>
                                {m.red_count > 0 && (
                                  <span className="text-[10px] text-rose-500 ml-1">({m.red_count} merah)</span>
                                )}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={cn(
                                  'h-full rounded-full transition-all',
                                  m.avg_score < 65
                                    ? 'bg-rose-500'
                                    : isBelowKkm
                                    ? 'bg-amber-500'
                                    : 'bg-indigo-500'
                                )}
                                style={{ width: `${Math.min(100, Math.max(8, m.avg_score))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                      Nilai rapor belum tersedia untuk filter saat ini.
                    </p>
                  )}
                </div>

                {/* ── PILAR 2: KARAKTER, DISIPLIN, BK & GRAFIK BATANG KERAWANAN HARI ── */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        Karakter, Disiplin, BK &amp; Prestasi
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        {analytics.meta.label}
                      </span>
                    </div>

                    {/* 3 Tinted Mini KPI Tiles */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-100/80 dark:border-amber-900/40 px-2.5 py-2">
                        <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                          <ShieldAlert className="w-2.5 h-2.5" /> Disiplin
                        </span>
                        <span
                          className={cn(
                            'text-lg font-black leading-tight block tabular-nums',
                            ch.pelanggaran_cases === 0
                              ? 'text-slate-400 dark:text-slate-500'
                              : 'text-amber-600 dark:text-amber-400'
                          )}
                        >
                          {ch.pelanggaran_cases}
                        </span>
                        <span className="text-[9px] text-slate-500 dark:text-slate-400 block truncate">
                          {ch.pelanggaran_students} siswa &bull; {ch.pelanggaran_total_poin} poin
                        </span>
                      </div>

                      <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100/80 dark:border-blue-900/40 px-2.5 py-2">
                        <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1">
                          <HeartHandshake className="w-2.5 h-2.5" /> Konseling BK
                        </span>
                        <span
                          className={cn(
                            'text-lg font-black leading-tight block tabular-nums',
                            ch.bk_total_sessions === 0
                              ? 'text-slate-400 dark:text-slate-500'
                              : 'text-blue-600 dark:text-blue-400'
                          )}
                        >
                          {ch.bk_total_sessions}
                        </span>
                        <span className="text-[9px] text-slate-500 dark:text-slate-400 block truncate">
                          {ch.bk_resolved_cases} tuntas &bull; {ch.bk_active_cases} aktif
                        </span>
                      </div>

                      <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100/80 dark:border-emerald-900/40 px-2.5 py-2">
                        <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                          <Trophy className="w-2.5 h-2.5" /> Prestasi
                        </span>
                        <span
                          className={cn(
                            'text-lg font-black leading-tight block tabular-nums',
                            ch.prestasi_count === 0
                              ? 'text-slate-400 dark:text-slate-500'
                              : 'text-emerald-600 dark:text-emerald-400'
                          )}
                        >
                          {ch.prestasi_count}
                        </span>
                        <span className="text-[9px] text-slate-500 dark:text-slate-400 block truncate">
                          {ch.prestasi_students} siswa juara
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Grafik Batang: Top Pelanggaran ATAU Pola Kerawanan Alpa per Hari (Senin-Sabtu) */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-extrabold uppercase tracking-wider text-slate-400 truncate">
                        {ch.top_pelanggaran_types.length >= 2
                          ? 'Distribusi Jenis Pelanggaran'
                          : 'Grafik Kerawanan Alpa per Hari'}
                      </span>
                      {highlights.unhandledHighRiskBk > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailTab('ews');
                            setEwsFilter('AT_RISK');
                          }}
                          title="Lihat siswa High-Risk yang belum ditangani BK"
                          className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200/70 dark:border-rose-800/60 font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors shrink-0 cursor-pointer"
                        >
                          {highlights.unhandledHighRiskBk} Belum BK
                        </button>
                      ) : ch.bk_resolution_pct != null ? (
                        <span className="font-bold text-emerald-600 shrink-0">
                          BK Tuntas {ch.bk_resolution_pct}%
                        </span>
                      ) : null}
                    </div>

                    {ch.top_pelanggaran_types.length >= 2 ? (
                      <div className="h-24 w-full">
                        <ResponsiveContainer minWidth={0} width="100%" height="100%">
                          <BarChart
                            data={ch.top_pelanggaran_types.slice(0, 4)}
                            layout="vertical"
                            margin={{ top: 2, right: 12, left: 0, bottom: 0 }}
                          >
                            <XAxis type="number" hide />
                            <YAxis
                              type="category"
                              dataKey="jenis"
                              width={92}
                              tickLine={false}
                              axisLine={false}
                              tick={{ fontSize: 10, fill: '#64748b' }}
                            />
                            <Tooltip
                              formatter={(v: unknown) => [`${Number(v || 0)} kasus`, 'Pelanggaran']}
                              contentStyle={{ borderRadius: '10px', fontSize: '11px' }}
                            />
                            <Bar dataKey="count" fill="#f59e0b" radius={[0, 6, 6, 0]} barSize={12} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : dayRiskChartData.length > 0 ? (
                      <div className="h-28 w-full">
                        <ResponsiveContainer minWidth={0} width="100%" height="100%">
                          <BarChart data={dayRiskChartData} margin={{ top: 16, right: 4, left: -26, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" opacity={0.5} />
                            <XAxis
                              dataKey="short_day"
                              tickLine={false}
                              axisLine={false}
                              tick={{ fontSize: 10, fill: '#64748b', fontWeight: 700 }}
                            />
                            <YAxis
                              tickLine={false}
                              axisLine={false}
                              tick={{ fontSize: 9, fill: '#94a3b8' }}
                              unit="%"
                            />
                            <Tooltip
                              formatter={(v: unknown, _n: unknown, item: { payload?: { alpa_count?: number; day_name?: string } }) => [
                                `${String(v)}% (${item?.payload?.alpa_count ?? 0}× Alpa)`,
                                item?.payload?.day_name || 'Alpa',
                              ]}
                              contentStyle={{ borderRadius: '10px', fontSize: '11px' }}
                            />
                            <Bar dataKey="alpa_pct" radius={[5, 5, 0, 0]} maxBarSize={24}>
                              <LabelList
                                dataKey="alpa_pct"
                                position="top"
                                formatter={(v: unknown) => `${String(v)}%`}
                                style={{ fontSize: 9, fontWeight: 700, fill: '#64748b' }}
                              />
                              {dayRiskChartData?.map((entry) => (
                                <Cell key={entry.day_of_week} fill={entry.fill} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400 py-3">
                        Nihil pelanggaran &amp; belum ada data kerawanan harian pada periode ini.
                      </p>
                    )}

                    {ch.recent_prestasi.length > 0 && (
                      <div className="flex items-center justify-between text-[10.5px] bg-emerald-50/70 dark:bg-emerald-950/30 rounded-lg px-2 py-1">
                        <span className="font-bold text-emerald-700 dark:text-emerald-300 truncate pr-2">
                          ★ {ch.recent_prestasi[0]?.nama_prestasi}
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                          {ch.recent_prestasi[0]?.nama_siswa}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* ── PILAR 3: VOKASI SMK (DONUT PKL / TRACER + PROGRES BAR) ── */}
                {showVocational && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                          Vokasi, UKK &amp; Jejak Alumni
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-cyan-50 dark:bg-cyan-950/60 text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
                          {vc.alumni_total.toLocaleString()} Alumni
                        </span>
                      </div>

                      {/* Donut Vokasi (Otomatis Tracer Alumni jika terisi, atau Realisasi PKL Industri) */}
                      <div className="flex items-center gap-3.5">
                        <div className="relative w-24 h-24 shrink-0">
                          <ResponsiveContainer minWidth={0} width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={vocationalDonutData}
                                dataKey="value"
                                nameKey="name"
                                cx="50%"
                                cy="50%"
                                innerRadius={30}
                                outerRadius={44}
                                paddingAngle={vocationalDonutData.length > 1 ? 2 : 0}
                                stroke="none"
                              >
                                {vocationalDonutData?.map((entry) => (
                                  <Cell key={entry.name} fill={entry.color} />
                                ))}
                              </Pie>
                              {vocationalDonutMode !== 'empty' && (
                                <Tooltip
                                  formatter={(v: unknown, name: unknown) => [
                                    `${Number(v || 0).toLocaleString()} siswa`,
                                    String(name || ''),
                                  ]}
                                  contentStyle={{ borderRadius: '10px', fontSize: '11px' }}
                                />
                              )}
                            </PieChart>
                          </ResponsiveContainer>
                          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                            <span className="text-sm font-black text-slate-800 dark:text-slate-100 leading-none">
                              {vocationalDonutMode === 'tracer'
                                ? `${vc.absorption_pct ?? 0}%`
                                : vocationalDonutMode === 'pkl'
                                ? `${pklCompletionPct}%`
                                : '—'}
                            </span>
                            <span className="text-[9px] font-bold text-slate-400 mt-0.5">
                              {vocationalDonutMode === 'tracer' ? 'Terserap' : 'PKL Tuntas'}
                            </span>
                          </div>
                        </div>

                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[10.5px] font-bold text-slate-500">PKL Industri</span>
                            <span className="font-black text-cyan-600 dark:text-cyan-400">
                              {vc.pkl_total.toLocaleString()}{' '}
                              <span className="text-[9.5px] font-semibold text-slate-400">({vc.pkl_mitra_count} DUDI)</span>
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[10.5px] font-bold text-slate-500">Sertifikasi UKK</span>
                            <span className="font-black text-indigo-600 dark:text-indigo-400">
                              {vc.ukk_certified_students.toLocaleString()}{' '}
                              <span className="text-[9.5px] font-semibold text-slate-400">
                                {vc.ukk_avg_score != null ? `(Rata² ${vc.ukk_avg_score})` : '(Belum uji)'}
                              </span>
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[10.5px] font-bold text-slate-500">Tracer Study</span>
                            <span className="font-black text-emerald-600 dark:text-emerald-400">
                              {vc.tracer_filled.toLocaleString()}{' '}
                              <span className="text-[9.5px] font-semibold text-slate-400">
                                ({vc.alumni_total > 0 ? `${Math.round((vc.tracer_filled / vc.alumni_total) * 100)}%` : '0%'})
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Visual Breakdown Bar Vokasi */}
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      {vc.tracer_filled > 0 ? (
                        <>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                            Sebaran Jejak Lulusan (Tracer Study)
                          </span>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10.5px] font-bold">
                            <span className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                              <span className="flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Bekerja
                              </span>
                              <span className="text-emerald-600">{vc.bekerja_count}</span>
                            </span>
                            <span className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                              <span className="flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-indigo-500" /> Kuliah
                              </span>
                              <span className="text-indigo-600">{vc.kuliah_count}</span>
                            </span>
                            <span className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                              <span className="flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-amber-500" /> Wirausaha
                              </span>
                              <span className="text-amber-600">{vc.wirausaha_count}</span>
                            </span>
                            <span className="flex items-center justify-between text-slate-500">
                              <span className="flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-slate-400" /> Lainnya
                              </span>
                              <span>{vc.mencari_count}</span>
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center justify-between text-[10px] font-bold">
                            <span className="uppercase tracking-wider text-slate-400">Progres Penempatan PKL</span>
                            <span className="text-cyan-700 dark:text-cyan-300">
                              {vc.pkl_selesai} Tuntas &bull; {vc.pkl_aktif} Aktif
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                            {vc.pkl_total > 0 && (
                              <>
                                <div
                                  className="h-full bg-emerald-500 transition-all"
                                  style={{ width: `${pklCompletionPct}%` }}
                                  title={`PKL Tuntas: ${vc.pkl_selesai} siswa`}
                                />
                                <div
                                  className="h-full bg-cyan-500 transition-all"
                                  style={{ width: `${Math.round((vc.pkl_aktif / vc.pkl_total) * 100)}%` }}
                                  title={`PKL Aktif: ${vc.pkl_aktif} siswa`}
                                />
                              </>
                            )}
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400">
                            <span className="flex items-center gap-1">
                              <span className="w-2 h-2 rounded-full bg-emerald-500" /> Tuntas ({vc.pkl_selesai})
                            </span>
                            <span className="flex items-center gap-1">
                              <span className="w-2 h-2 rounded-full bg-cyan-500" /> Sedang PKL ({vc.pkl_aktif})
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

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
                    <span className="w-2.5 h-0.5 bg-indigo-600 inline-block rounded-full" />
                    <span>KBM</span>
                    {trendMeta.latestKbmPct != null && (
                      <strong className="text-indigo-600 dark:text-indigo-400 tabular-nums">
                        {trendMeta.latestKbmPct}%
                      </strong>
                    )}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-emerald-500 inline-block rounded-full" />
                    <span>Non-KBM</span>
                    {trendMeta.latestNonKbmPct != null && (
                      <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {trendMeta.latestNonKbmPct}%
                      </strong>
                    )}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-0.5 bg-amber-500 inline-block rounded-full" /> Target 85%
                  </span>
                </div>
              </div>

              <div className="h-60 sm:h-64 w-full">
                {chartTrendData.length > 0 ? (
                  <ResponsiveContainer minWidth={0} width="100%" height="100%">
                    <AreaChart data={chartTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="holisticKbmGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.26} />
                          <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="holisticNonKbmGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.24} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" opacity={0.65} />
                      <XAxis
                        dataKey="bucket"
                        tickFormatter={formatTrendBucketLabel}
                        minTickGap={20}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 10, fill: '#94a3b8' }}
                      />
                      <YAxis
                        domain={[trendMeta.yMin, 100]}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 10, fill: '#94a3b8' }}
                        unit="%"
                      />
                      <Tooltip
                        labelFormatter={(label: unknown) => formatTrendBucketLabel(String(label || ''))}
                        formatter={(v: unknown) => (v !== null && v !== undefined ? [`${String(v)}%`, undefined] : ['Data berjalan (parsial)', undefined])}
                        contentStyle={{ borderRadius: '10px', fontSize: '11px' }}
                      />
                      <ReferenceLine y={85} stroke="#f59e0b" strokeDasharray="4 4" />
                      <Area
                        type="monotone"
                        dataKey="kbm_pct"
                        name="Akademik (KBM)"
                        stroke="#4f46e5"
                        fill="url(#holisticKbmGrad)"
                        strokeWidth={2.5}
                        dot={{ r: 3, strokeWidth: 1.5, stroke: '#4f46e5', fill: '#ffffff' }}
                        activeDot={{ r: 5, strokeWidth: 2 }}
                        connectNulls
                      />
                      <Area
                        type="monotone"
                        dataKey="non_kbm_pct"
                        name="Non-Akademik"
                        stroke="#10b981"
                        fill="url(#holisticNonKbmGrad)"
                        strokeWidth={2.5}
                        dot={{ r: 3, strokeWidth: 1.5, stroke: '#10b981', fill: '#ffffff' }}
                        activeDot={{ r: 5, strokeWidth: 2 }}
                        connectNulls
                      />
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
                  {quadrantRows?.map((q) => {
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
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className={cn('h-full rounded-full transition-all', q.barColor)} style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {mix && mix.total_non_hadir > 0 && (
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3">
                  <div className="relative w-20 h-20 shrink-0">
                    <ResponsiveContainer minWidth={0} width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={absenceDonutData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={24}
                          outerRadius={37}
                          paddingAngle={absenceDonutData.length > 1 ? 2 : 0}
                          stroke="none"
                        >
                          {absenceDonutData?.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(v: unknown, name: unknown) => [
                            `${Number(v || 0).toLocaleString()} sesi`,
                            String(name || ''),
                          ]}
                          contentStyle={{ borderRadius: '10px', fontSize: '11px' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-[9px] font-extrabold uppercase text-slate-400 leading-none">Absen</span>
                      <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 mt-0.5">
                        {mix.total_non_hadir > 999 ? `${(mix.total_non_hadir / 1000).toFixed(1)}k` : mix.total_non_hadir}
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 grid grid-cols-2 gap-1.5 text-left">
                    <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 px-2 py-1">
                      <span className="flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Sakit
                      </span>
                      <span className="text-xs font-black text-amber-800 dark:text-amber-200">{mix.sakit.pct}%</span>
                    </div>
                    <div className="rounded-lg bg-blue-50 dark:bg-blue-950/40 px-2 py-1">
                      <span className="flex items-center gap-1 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500" /> Izin
                      </span>
                      <span className="text-xs font-black text-blue-800 dark:text-blue-200">{mix.izin.pct}%</span>
                    </div>
                    <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 px-2 py-1">
                      <span className="flex items-center gap-1 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Alpa
                      </span>
                      <span className="text-xs font-black text-rose-800 dark:text-rose-200">{mix.alpa.pct}%</span>
                    </div>
                    <div className="rounded-lg bg-cyan-50 dark:bg-cyan-950/40 px-2 py-1">
                      <span className="flex items-center gap-1 text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-500" /> Dispen
                      </span>
                      <span className="text-xs font-black text-cyan-800 dark:text-cyan-200">{mix.dispen.pct}%</span>
                    </div>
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
                      onClick={() => {
                        setEwsFilter(f.id);
                        setEwsPage(1);
                      }}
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
                      onChange={(e) => {
                        setEwsSearch(e.target.value);
                        setEwsPage(1);
                      }}
                      placeholder="Cari siswa..."
                      className="w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-7 pr-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEwsPolicyOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-[11px] font-bold cursor-pointer transition-colors"
                    title="Atur Preset & Bobot Skor Prioritas Tindakan EWS Sekolah"
                  >
                    <Settings2 className="w-3 h-3" />
                    <span>Bobot EWS ({analytics?.ews_policy?.preset || 'STANDAR'})</span>
                  </button>
                </div>
              ) : null}
            </div>

            {detailTab === 'ews' ? (
              (() => {
                const ewsTotalPages = Math.max(1, Math.ceil(filteredEws.length / EWS_PAGE_SIZE));
                const safeEwsPage = Math.min(ewsPage, ewsTotalPages);
                const startIdx = (safeEwsPage - 1) * EWS_PAGE_SIZE;
                const paginatedEws = filteredEws.slice(startIdx, startIdx + EWS_PAGE_SIZE);

                return (
                  <div className="space-y-3">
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
                            paginatedEws?.map((s) => (
                              <tr key={s.siswa_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2 pr-3">
                            {!publicView ? (
                              <button
                                type="button"
                                onClick={() => setSelectedProfileSiswaId(s.siswa_id)}
                                className="font-bold text-slate-800 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline text-left cursor-pointer"
                                title="Klik untuk melihat Profil 360° & Timeline Siswa"
                              >
                                {s.nama_siswa}
                              </button>
                            ) : (
                              <span className="font-bold text-slate-800 dark:text-slate-100">{s.nama_siswa}</span>
                            )}
                            {!isClassScoped && (
                              <span className="ml-2 text-[11px] text-slate-400">{s.kelas_nama}</span>
                            )}
                          </td>
                          <td className="py-2 px-2 font-bold">{s.kbm_pct != null ? `${s.kbm_pct}%` : '—'}</td>
                          <td className="py-2 px-2 font-bold">{s.non_kbm_pct != null ? `${s.non_kbm_pct}%` : '—'}</td>
                          <td className="py-2 px-2">
                            <div className="font-black text-rose-600">{s.total_alpa} hr</div>
                            {typeof s.alpa_sessions === 'number' && s.alpa_sessions > s.total_alpa && (
                              <div className="text-[10px] text-slate-400 font-medium">{s.alpa_sessions} sesi</div>
                            )}
                          </td>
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
                              {(s.walas_pembinaan_count || 0) > 0 && (
                                <span
                                  className="rounded bg-blue-100 dark:bg-blue-950/70 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300"
                                  title={`${s.walas_pembinaan_count} catatan pembinaan Wali Kelas pada periode ini`}
                                >
                                  Dibina Walas
                                </span>
                              )}
                              {(s.bk_active_count || 0) > 0 ? (
                                <span className="rounded bg-emerald-100 dark:bg-emerald-950/70 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                  BK Aktif
                                </span>
                              ) : (s.bk_referral_pending_count || 0) > 0 ? (
                                <span className="rounded bg-sky-100 dark:bg-sky-950/70 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                  Dirujuk BK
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
                                  s.recommended_action?.includes('SP2/SP3') || s.recommended_action?.includes('Kritis')
                                    ? 'bg-rose-600 text-white shadow-2xs'
                                    : s.recommended_action?.includes('SP1')
                                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60'
                                    : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60'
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
                              ) : isClassScoped && !publicView ? (
                                <div className="inline-flex items-center gap-1 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => handleWhatsAppParent(s)}
                                    className="inline-flex items-center gap-1 rounded-md bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50 px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer"
                                    title={s.parent_phone ? `Hubungi Ortu via WA (${s.parent_phone})` : 'Salin draf pesan WA untuk Orang Tua'}
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    WA Ortu
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenWalasAction('pembinaan', s)}
                                    className="inline-flex items-center gap-1 rounded-md bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/50 px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer"
                                    title="Catat pembinaan awal tingkat Wali Kelas (Tier 1)"
                                  >
                                    <ClipboardCheck className="w-3 h-3" />
                                    Bina
                                  </button>
                                  {(s.bk_active_count || 0) === 0 && (s.bk_referral_pending_count || 0) === 0 && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenWalasAction('rujuk_bk', s)}
                                      className="inline-flex items-center gap-1 rounded-md bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/50 px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer"
                                      title="Kirim rujukan kasus ke Tim BP/BK (Tier 2–3)"
                                    >
                                      <HeartHandshake className="w-3 h-3" />
                                      Rujuk BK
                                    </button>
                                  )}
                                </div>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {filteredEws.length > EWS_PAGE_SIZE && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
                  <span>
                    Menampilkan <strong className="text-slate-700 dark:text-slate-200">{startIdx + 1}–{Math.min(startIdx + EWS_PAGE_SIZE, filteredEws.length)}</strong> dari{' '}
                    <strong className="text-slate-700 dark:text-slate-200">{filteredEws.length}</strong> siswa
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeEwsPage <= 1}
                      onClick={() => setEwsPage((p) => Math.max(1, p - 1))}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed hover:bg-slate-50"
                    >
                      Sebelumnya
                    </button>
                    <span className="px-2 font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                      Hal {safeEwsPage} / {ewsTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeEwsPage >= ewsTotalPages}
                      onClick={() => setEwsPage((p) => Math.min(ewsTotalPages, p + 1))}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed hover:bg-slate-50"
                    >
                      Berikutnya
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()
      ) : isClassScoped ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 space-y-2">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Grafik Mapel Paling Rawan Alpa di Kelas Ini
                  </p>
                  {(analytics?.mapel_risk || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">Belum ada data kerawanan mapel pada periode ini.</p>
                  ) : (
                    <div className="h-64 w-full">
                      <ResponsiveContainer minWidth={0} width="100%" height="100%">
                        <BarChart
                          data={(analytics?.mapel_risk || []).slice(0, 8)}
                          layout="vertical"
                          margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" opacity={0.5} />
                          <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                          <YAxis
                            type="category"
                            dataKey="mapel_nama"
                            width={130}
                            tickLine={false}
                            axisLine={false}
                            tick={{ fontSize: 10.5, fill: '#475569', fontWeight: 600 }}
                          />
                          <Tooltip
                            formatter={(v: unknown, name: unknown) => [`${String(v)}%`, String(name || '')]}
                            contentStyle={{ borderRadius: '10px', fontSize: '11px' }}
                          />
                          <Bar dataKey="hadir_pct" name="Hadir" fill="#10b981" radius={[0, 5, 5, 0]} barSize={10} />
                          <Bar dataKey="alpa_pct" name="Alpa" fill="#f43f5e" radius={[0, 5, 5, 0]} barSize={10} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
                <div className="lg:col-span-5 space-y-2 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800 pt-3 lg:pt-0 lg:pl-5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Grafik Hari Paling Rawan Alpa
                  </p>
                  {dayRiskChartData.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">Belum ada data harian.</p>
                  ) : (
                    <div className="h-64 w-full">
                      <ResponsiveContainer minWidth={0} width="100%" height="100%">
                        <BarChart data={dayRiskChartData} margin={{ top: 8, right: 8, left: -20, bottom: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" opacity={0.5} />
                          <XAxis dataKey="short_day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#475569', fontWeight: 700 }} />
                          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
                          <Tooltip
                            formatter={(v: unknown, _n: unknown, item: { payload?: { alpa_count?: number; day_name?: string } }) => [
                              `${String(v)}% (${item?.payload?.alpa_count ?? 0}× Alpa)`,
                              item?.payload?.day_name || 'Alpa',
                            ]}
                            contentStyle={{ borderRadius: '10px', fontSize: '11px' }}
                          />
                          <Bar dataKey="alpa_pct" name="% Alpa" radius={[6, 6, 0, 0]} maxBarSize={32}>
                            {dayRiskChartData?.map((entry) => (
                              <Cell key={entry.day_of_week} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              (() => {
                const topDisparity = disparityRows?.slice(0, 10) || [];
                const maxDisparityAlpa = Math.max(
                  10,
                  ...(topDisparity?.map((r) => Number(r.alpa_pct) || 0) || [0])
                );
                const topMapel = analytics?.mapel_risk?.slice(0, 7) || [];
                const maxMapelAlpa = Math.max(
                  10,
                  ...(topMapel?.map((m) => Number(m.alpa_pct) || 0) || [0])
                );

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    {/* PANEL KIRI: Peringkat Kelas / Jurusan */}
                    <div className="lg:col-span-7 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                            {disparityMode === 'kelas'
                              ? 'Top 10 Kelas Paling Perlu Perhatian'
                              : 'Peringkat Jurusan Paling Perlu Perhatian'}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            Diurutkan dari persentase Alpa tertinggi (fokus masalah kehadiran)
                          </p>
                        </div>
                        <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() => setDisparityMode('kelas')}
                            className={cn(
                              'px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer',
                              disparityMode === 'kelas'
                                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                            )}
                          >
                            Per Kelas
                          </button>
                          <button
                            type="button"
                            onClick={() => setDisparityMode('jurusan')}
                            className={cn(
                              'px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer',
                              disparityMode === 'jurusan'
                                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                            )}
                          >
                            Per Jurusan
                          </button>
                        </div>
                      </div>

                      {topDisparity.length === 0 ? (
                        <p className="text-xs text-slate-400 py-8 text-center">Belum ada data perbandingan unit.</p>
                      ) : (
                        <div className="space-y-2">
                          {topDisparity?.map((row, idx) => {
                            const alpaPct = Number(row.alpa_pct) || 0;
                            const barWidth = Math.min(100, Math.max(4, (alpaPct / maxDisparityAlpa) * 100));
                            const isCritical = alpaPct >= 10;
                            const isWarn = alpaPct >= 5 && alpaPct < 10;
                            const barColor = isCritical
                              ? 'bg-rose-500'
                              : isWarn
                              ? 'bg-amber-500'
                              : 'bg-indigo-500';
                            const textColor = isCritical
                              ? 'text-rose-600 dark:text-rose-400'
                              : isWarn
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-indigo-600 dark:text-indigo-400';

                            return (
                              <div
                                key={row.unit_id || row.unit_nama}
                                className="p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors"
                              >
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={cn(
                                        'inline-flex items-center justify-center w-5 h-5 rounded-md text-[10px] font-black shrink-0',
                                        idx < 3
                                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                                          : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                                      )}
                                    >
                                      #{idx + 1}
                                    </span>
                                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                      {row.unit_nama}
                                    </span>
                                    <span className="hidden sm:inline-block text-[10px] text-slate-400 font-medium shrink-0">
                                      S: {row.sakit_count} hr • I: {row.izin_count} hr • A: {row.alpa_count} hr
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2.5 shrink-0 text-[11px]">
                                    <span className={cn('font-black tabular-nums', textColor)}>
                                      {alpaPct}% Alpa
                                    </span>
                                    <span className="text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                                      Hadir {row.hadir_pct}%
                                    </span>
                                  </div>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-700/70 overflow-hidden">
                                  <div
                                    className={cn('h-full rounded-full transition-all duration-300', barColor)}
                                    style={{ width: `${barWidth}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* PANEL KANAN: Mapel Paling Rawan Alpa */}
                    <div className="lg:col-span-5 space-y-3 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800 pt-3 lg:pt-0 lg:pl-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                            Mapel Paling Rawan Alpa
                          </p>
                          <p className="text-[10px] text-slate-400">Persentase ketidakhadiran tanpa keterangan</p>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-rose-500" /> ≥10% Kritis
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-amber-500" /> 5–9% Waspada
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-indigo-500" /> &lt;5% Pantau
                          </span>
                        </div>
                      </div>

                      {topMapel.length === 0 ? (
                        <p className="text-xs text-slate-400 py-8 text-center">Belum ada data kerawanan mapel.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {topMapel?.map((entry, idx) => {
                            const alpaPct = Number(entry.alpa_pct) || 0;
                            const barWidth = Math.min(100, Math.max(4, (alpaPct / maxMapelAlpa) * 100));
                            const isCritical = alpaPct >= 10;
                            const isWarn = alpaPct >= 5 && alpaPct < 10;
                            const barColor = isCritical
                              ? 'bg-rose-500'
                              : isWarn
                              ? 'bg-amber-500'
                              : 'bg-indigo-500';
                            const textColor = isCritical
                              ? 'text-rose-600 dark:text-rose-400'
                              : isWarn
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-indigo-600 dark:text-indigo-400';

                            return (
                              <div
                                key={entry.mapel_id || entry.mapel_nama}
                                className="p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30"
                              >
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-[10px] font-black text-slate-400 w-4 shrink-0">
                                      #{idx + 1}
                                    </span>
                                    <span
                                      title={entry.mapel_nama}
                                      className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate"
                                    >
                                      {entry.mapel_nama}
                                    </span>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className={cn('text-xs font-black tabular-nums', textColor)}>
                                      {alpaPct}%
                                    </span>
                                    <span className="text-[10px] text-slate-400 ml-1.5 tabular-nums">
                                      ({entry.alpa_count} alpa • Hadir {entry.hadir_pct}%)
                                    </span>
                                  </div>
                                </div>
                                <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-700/70 overflow-hidden">
                                  <div
                                    className={cn('h-full rounded-full transition-all duration-300', barColor)}
                                    style={{ width: `${barWidth}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </>
      )}
      <EwsPolicyConfigModal
        isOpen={isEwsPolicyOpen}
        onClose={() => setIsEwsPolicyOpen(false)}
        onSaved={() => {
          refetch();
        }}
      />
      <WalasEwsActionModal
        isOpen={walasActionModal.isOpen}
        mode={walasActionModal.mode}
        student={walasActionModal.student}
        onClose={() => setWalasActionModal((prev) => ({ ...prev, isOpen: false }))}
        onSuccess={() => {
          refetch();
        }}
      />
      <SiswaDetailModal
        isOpen={Boolean(selectedProfileSiswaId)}
        siswaId={selectedProfileSiswaId}
        onClose={() => setSelectedProfileSiswaId(null)}
        canEdit={false}
      />
    </div>
  );
});

StudentHolisticAnalyticsView.displayName = 'StudentHolisticAnalyticsView';
